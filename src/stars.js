import { githubError, githubSession } from './github-session.js';
import { atomic } from './library.js';
import { repoUrl } from './repository-url.js';
import { readStarBrief } from './star-content.js';

const accountPattern = /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i;
const day = 86_400_000;
function normalize(batch, signedIn) {
  const rows = new Map();
  for (const { repo, starred_at: starred } of batch) {
    if (
      !repo ||
      !Number.isSafeInteger(repo.id) ||
      !Number.isFinite(Date.parse(starred)) ||
      typeof repo.full_name !== 'string' ||
      typeof repo.private !== 'boolean'
    )
      throw new Error('Incomplete GitHub response.');
    if (repo.private && !signedIn) continue;
    const url = repoUrl(repo.full_name);

    rows.set(repo.id, {
      id: repo.id,
      name: repo.full_name,
      private: repo.private,
      url,
      starred,
      description: (repo.description || '').slice(0, 900),
      topics: repo.topics || [],
      language: repo.language,
      stars: repo.stargazers_count,
      archived: !!repo.archived,
      created: repo.created_at,
      pushed: repo.pushed_at,
      license: repo.license?.spdx_id,
    });
  }
  return [...rows.values()];
}

async function fetchPublicStars(login, since, get) {
  const path = '/users/' + login + '/starred';
  const rows = new Map();
  for (let page = 1; ; page++) {
    const response = await get(
      'https://api.github.com' + path + '?sort=created&direction=desc&per_page=100&page=' + page,
      {
        headers: { Accept: 'application/vnd.github.star+json', 'User-Agent': 'IsItWorth2Use' },
        signal: AbortSignal.timeout(30000),
        redirect: 'error',
      },
    );
    if (!response.ok) throw githubError(response);
    const batch = await response.json().catch(() => {
      throw new Error('Unexpected GitHub response.');
    });
    if (!Array.isArray(batch)) throw new Error('Unexpected GitHub response.');
    let known = false;
    for (const row of normalize(batch, false)) {
      if (since && row.starred < since) known = true;
      rows.set(row.id, row);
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
    CREATE TABLE IF NOT EXISTS star_connection (
    singleton INTEGER PRIMARY KEY CHECK(singleton=1), login TEXT NOT NULL, github_id INTEGER NOT NULL,
    request_limit INTEGER, remaining INTEGER);
    CREATE TABLE IF NOT EXISTS star_content (
      login TEXT, github_id INTEGER, pushed TEXT, content TEXT NOT NULL,
      PRIMARY KEY(login,github_id),
      FOREIGN KEY(login,github_id) REFERENCES github_stars(login,github_id) ON DELETE CASCADE);
    CREATE UNIQUE INDEX IF NOT EXISTS one_star_account ON star_sync(active) WHERE active=1;`);
  const q = (sql) => db.prepare(sql);
  const account = () => q('SELECT login,synced,full_sync AS fullSync FROM star_sync WHERE active=1').get();
  const connection = () => q('SELECT * FROM star_connection WHERE singleton=1').get();
  const purgePrivate = () => q("DELETE FROM github_stars WHERE json_extract(data,'$.private')=1").run();
  let pending,
    error = '';
  function status() {
    const info = account();
    const auth = connection();
    const { total, privateCount } = q(`SELECT COUNT(*) AS total,
      coalesce(sum(json_extract(data,'$.private')),0) AS privateCount
      FROM github_stars WHERE login=? AND present=1`).get(info?.login || '');
    return {
      ...info,
      total,
      privateCount,
      connected: !!auth,
      syncing: !!pending,
      error,
      quota: auth?.request_limit ? { limit: auth.request_limit, remaining: auth.remaining } : undefined,
    };
  }
  function list() {
    return q(`SELECT data,dismissed,content FROM github_stars LEFT JOIN star_content USING(login,github_id)
      WHERE login=? AND present=1
      ORDER BY starred DESC,github_id DESC`)
      .all(account()?.login || '')
      .map((row) => ({
        ...JSON.parse(row.data),
        dismissed: !!row.dismissed,
        ...(row.content && { content: JSON.parse(row.content) }),
      }));
  }
  async function brief(login, id, read = readStarBrief) {
    const select = q(`SELECT data,content FROM github_stars JOIN star_sync USING(login)
      LEFT JOIN star_content USING(login,github_id)
      WHERE active=1 AND login=? AND github_id=? AND present=1`);
    const stored = select.get(login, id);
    if (!stored) throw new Error('Star not found. Reload the inbox.');
    const auth = connection();
    const row = JSON.parse(stored.data);
    if (stored.content) row.content = JSON.parse(stored.content);
    const result = await read(row, auth);
    if (connection()?.github_id !== auth?.github_id || select.get(login, id)?.data !== stored.data)
      throw new Error('Star or account changed. Reload the inbox.');
    return result;
  }
  function saveContent(auth, entries, quota) {
    const current = connection();
    if (!current || current.github_id !== auth.github_id || current.login !== auth.login)
      throw new Error('GitHub connection changed. Analysis stopped.');
    return atomic(db, () => {
      if (quota)
        q('UPDATE star_connection SET request_limit=?, remaining=?').run(quota.limit, quota.remaining);
      const insert = q(`INSERT OR REPLACE INTO star_content(login,github_id,pushed,content)
        SELECT login,github_id,json_extract(data,'$.pushed'),? FROM github_stars
        WHERE login=? AND github_id=? AND present=1 AND json_extract(data,'$.private')=?
        AND json_extract(data,'$.pushed') IS ? AND json_extract(data,'$.name')=?`);
      let count = 0;
      for (const { row, content } of entries)
        count += insert.run(
          JSON.stringify(content),
          auth.login,
          row.id,
          +row.private,
          row.pushed ?? null,
          row.name,
        ).changes;
      return count;
    });
  }
  async function sync(name, { full = false, get = fetch, connect = false, authorize = githubSession } = {}) {
    let login = String(name || '')
      .trim()
      .toLowerCase();
    if (!connect && !accountPattern.test(login)) throw new Error('Enter a valid GitHub username.');
    if (pending) throw new Error('A sync is already in progress.');
    const previous = account();
    const auth = connection();
    if (auth && !connect && auth.login !== login)
      throw new Error('Disconnect GitHub before changing accounts.');
    error = '';
    pending = true;
    try {
      let refresh =
        connect || full || previous?.login !== login || Date.now() - Date.parse(previous.fullSync) >= day;
      let rows, session;
      if (connect || auth) {
        const personal = async (all) => {
          const account = await authorize(all);
          if (!accountPattern.test(account.login) || !Number.isSafeInteger(account.id))
            throw new Error('Invalid GitHub identity.');
          if (auth && (auth.github_id !== account.id || auth.login !== account.login))
            throw new Error(
              'GitHub CLI is using a different account. Disconnect in Settings before switching.',
            );
          return account;
        };
        session = await personal(refresh);
        // Reconcile removals and large batches immediately, without paging the whole account on each poll.
        if (!session.complete && !refresh) {
          const known = new Set(
            q('SELECT github_id FROM github_stars WHERE login=? AND present=1')
              .all(login)
              .map((r) => r.github_id),
          );
          const added = session.items.filter((x) => !known.has(x.repo.id)).length;
          if (known.size + added !== session.total || added === session.items.length)
            session = await personal(true);
        }
        if (refresh && !session.complete) throw new Error('Incomplete GitHub response.');
        refresh = session.complete;
        login = session.login;
        rows = normalize(session.items, true);
      } else {
        const since =
          !refresh &&
          q('SELECT max(starred) AS latest FROM github_stars WHERE login=? AND present=1').get(login).latest;
        rows = await fetchPublicStars(login, since, get);
      }
      const now = new Date().toISOString();
      atomic(db, () => {
        if (refresh) q('UPDATE github_stars SET present=0 WHERE login=?').run(login);
        const insert = q(`INSERT INTO github_stars(login,github_id,starred,data) VALUES(?,?,?,?)
          ON CONFLICT(login,github_id) DO UPDATE SET present=1,starred=excluded.starred,data=excluded.data`);
        for (const row of rows) insert.run(login, row.id, row.starred, JSON.stringify(row));
        if (session) {
          q('INSERT OR REPLACE INTO star_connection VALUES(1,?,?,?,?)').run(
            login,
            session.id,
            session.quota?.limit ?? null,
            session.quota?.remaining ?? null,
          );
          if (refresh)
            q("DELETE FROM github_stars WHERE present=0 AND json_extract(data,'$.private')=1").run();
        }
        q(`DELETE FROM star_content WHERE login=? AND NOT EXISTS (
          SELECT 1 FROM github_stars g WHERE g.login=star_content.login AND g.github_id=star_content.github_id
          AND g.present=1 AND json_extract(g.data,'$.pushed') IS star_content.pushed)`).run(login);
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
  function disconnect() {
    if (pending) throw new Error('A sync is already in progress.');
    atomic(db, () => {
      purgePrivate();
      q('DELETE FROM star_connection').run();
    });
    error = '';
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
  return { sync, list, status, dismiss, disconnect, connection, saveContent, brief };
}
