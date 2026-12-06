import { atomic } from './library.js';
import { repoUrl } from './repository-url.js';

const accountPattern = /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i;
const day = 86_400_000;
export async function fetchStars(login, since, get = fetch) {
  const rows = new Map();
  for (let page = 1; ; page++) {
    const response = await get(
      'https://api.github.com/users/' +
        login +
        '/starred?sort=created&direction=desc&per_page=100&page=' +
        page,
      {
        headers: { Accept: 'application/vnd.github.star+json', 'User-Agent': 'ItIsWorth2Use' },
        signal: AbortSignal.timeout(30000),
        redirect: 'error',
      },
    );
    if (!response.ok) {
      if ([403, 429].includes(response.status))
        throw new Error('GitHub rate limit reached. Try again later.');
      if (response.status === 404) throw new Error('GitHub account not found.');
      throw new Error('GitHub returned HTTP ' + response.status + '.');
    }
    const batch = await response.json();
    if (!Array.isArray(batch)) throw new Error('Unexpected GitHub response.');
    let known = false;
    for (const { repo, starred_at: starred } of batch) {
      if (
        !repo ||
        !Number.isSafeInteger(repo.id) ||
        !Number.isFinite(Date.parse(starred)) ||
        typeof repo.full_name !== 'string' ||
        typeof repo.private !== 'boolean'
      )
        throw new Error('Incomplete GitHub response.');
      if (repo.private) continue;
      const url = repoUrl(repo.full_name);
      if (since && starred < since) known = true;
      rows.set(repo.id, {
        id: repo.id,
        name: repo.full_name,
        url,
        starred,
        description: (repo.description || '').slice(0, 900),
        topics: repo.topics || [],
        language: repo.language,
        stars: repo.stargazers_count,
        archived: !!repo.archived,
        pushed: repo.pushed_at,
        license: repo.license?.spdx_id,
      });
    }
    if (known || !/rel="next"/.test(response.headers.get('link') || '')) break;
    if (!batch.length) throw new Error('Incomplete GitHub pagination.');
  }
  return [...rows.values()];
}

export function createStars(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS github_stars (
    login TEXT, github_id INTEGER, starred TEXT, data TEXT NOT NULL, present INTEGER NOT NULL DEFAULT 1,
    dismissed INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(login, github_id));
    CREATE TABLE IF NOT EXISTS star_sync (
    login TEXT PRIMARY KEY, synced TEXT NOT NULL, full_sync TEXT NOT NULL, active INTEGER NOT NULL);
    CREATE UNIQUE INDEX IF NOT EXISTS one_star_account ON star_sync(active) WHERE active=1;`);
  const q = (sql) => db.prepare(sql);
  const account = () => q('SELECT login,synced,full_sync AS fullSync FROM star_sync WHERE active=1').get();
  let pending,
    error = '';
  function status() {
    const info = account();
    const { total } = q('SELECT COUNT(*) AS total FROM github_stars WHERE login=? AND present=1').get(
      info?.login || '',
    );
    return { ...info, total, syncing: !!pending, error };
  }
  function list() {
    return q(`SELECT data,dismissed FROM github_stars WHERE login=? AND present=1
      ORDER BY starred DESC,github_id DESC`)
      .all(account()?.login || '')
      .map((row) => ({ ...JSON.parse(row.data), dismissed: !!row.dismissed }));
  }
  async function sync(name, { full = false, get = fetch } = {}) {
    const login = String(name || '')
      .trim()
      .toLowerCase();
    if (!accountPattern.test(login)) throw new Error('Enter a valid GitHub username.');
    if (pending) throw new Error('A sync is already in progress.');
    const previous = account();
    const refresh = full || previous?.login !== login || Date.now() - Date.parse(previous.fullSync) >= day;
    const since =
      !refresh &&
      q('SELECT max(starred) AS latest FROM github_stars WHERE login=? AND present=1').get(login).latest;
    error = '';
    pending = fetchStars(login, since, get);
    try {
      const rows = await pending;
      const now = new Date().toISOString();
      atomic(db, () => {
        if (refresh) q('UPDATE github_stars SET present=0 WHERE login=?').run(login);
        const insert = q(`INSERT INTO github_stars(login,github_id,starred,data) VALUES(?,?,?,?)
          ON CONFLICT(login,github_id) DO UPDATE SET present=1,starred=excluded.starred,data=excluded.data`);
        for (const row of rows) insert.run(login, row.id, row.starred, JSON.stringify(row));
        q('UPDATE star_sync SET active=0 WHERE active=1').run();
        q('INSERT OR REPLACE INTO star_sync(login,synced,full_sync,active) VALUES(?,?,?,1)').run(
          login,
          now,
          refresh ? now : previous.fullSync,
        );
      });
    } catch (cause) {
      error = cause.message;
      throw cause;
    } finally {
      pending = undefined;
    }
    return status();
  }
  function dismiss(login, id, value) {
    if (
      login !== account()?.login ||
      typeof value !== 'boolean' ||
      !q('UPDATE github_stars SET dismissed=? WHERE login=? AND github_id=? AND present=1').run(
        +value,
        login,
        id,
      ).changes
    )
      throw new Error('Star not found.');
    return { dismissed: value };
  }
  return { sync, list, status, dismiss };
}
