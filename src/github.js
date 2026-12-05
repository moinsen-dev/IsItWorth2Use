const freshMs = 15 * 60_000;
const retryMs = 60_000;
const apiRoot = 'https://api.github.com';
async function github(path) {
  const response = await fetch(apiRoot + path, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'ItIsWorth2Use' },
    signal: AbortSignal.timeout(8500),
  });
  if (!response.ok) {
    if (response.status === 403 || response.status === 429)
      throw new Error('GitHub begrenzt den Abruf. Bitte später erneut versuchen.');
    if ([404, 409, 422].includes(response.status))
      throw Object.assign(new Error('Repository oder Vergleichsstand ist auf GitHub nicht erreichbar.'), {
        status: response.status,
      });
    throw new Error('GitHub antwortete mit HTTP ' + response.status + '.');
  }
  return { data: await response.json(), more: /rel="next"/.test(response.headers.get('link') || '') };
}

function cleanRelease(item, repoUrl) {
  const tag = item.tag_name;
  return {
    tag,
    title: item.name || tag,
    published: item.published_at,
    preview: Boolean(item.prerelease),
    notes: (item.body || '').slice(0, 1600),
    url: repoUrl + '/releases/tag/' + encodeURIComponent(tag),
  };
}

export async function inspectGithub(repo, get = github) {
  const path = '/repos/' + new URL(repo.url).pathname.slice(1);
  const { data: meta } = await get(path);
  const baseline = repo.baseline;
  const since = baseline && (baseline.finished || baseline.created);
  const releasePage = (page) => get(path + '/releases?per_page=30&page=' + page);
  const [headResult, first] = await Promise.all([
    get(path + '/commits?per_page=1&sha=' + encodeURIComponent(meta.default_branch)),
    releasePage(1),
  ]);
  const head = headResult.data[0]?.sha;
  if (!/^[a-f0-9]{40}$/i.test(head)) throw new Error('GitHub lieferte keinen gültigen Commit.');
  let page = 1,
    batch = first;
  const releases = [];
  // Publication dates can differ from tag creation order. Do not stop at the first old release.
  while (true) {
    releases.push(
      ...batch.data.filter((r) => !r.draft && r.published_at).map((r) => cleanRelease(r, repo.url)),
    );
    if (!baseline || !batch.more || page === 3) break;
    batch = await releasePage(++page);
  }
  releases.sort((a, b) => b.published.localeCompare(a.published));
  const recent = since ? releases.filter((r) => Date.parse(r.published) > Date.parse(since)) : [];
  let comparison = null;
  if (baseline) {
    const url = repo.url + '/compare/' + baseline.sha + '...' + head;
    if (baseline.sha === head) comparison = { status: 'identical', ahead: 0, behind: 0, commits: [], url };
    else {
      try {
        const comparePage = (page) =>
          get(path + '/compare/' + baseline.sha + '...' + head + '?per_page=10&page=' + page);
        const { data: c } = await comparePage(1);
        let commits = c.commits;
        const pages = Math.ceil(c.total_commits / 10);
        if (pages > 1) {
          commits = (await comparePage(pages)).data.commits;
          if (commits.length < 10) {
            const previous = pages === 2 ? c.commits : (await comparePage(pages - 1)).data.commits;
            commits = [...previous, ...commits].slice(-10);
          }
        }
        comparison = {
          status: c.status,
          ahead: c.ahead_by,
          behind: c.behind_by,
          url,
          commits: commits
            .slice()
            .reverse()
            .map((x) => ({
              sha: x.sha,
              title: (x.commit.message || '').split('\n')[0].slice(0, 300),
              url: repo.url + '/commit/' + x.sha,
            })),
        };
      } catch (error) {
        if (![404, 409, 422].includes(error.status)) throw error;
        comparison = { status: 'unavailable', url, commits: [] };
      }
    }
  }
  return {
    baselineId: baseline?.id || null,
    checkedAt: new Date().toISOString(),
    description: meta.description || '',
    topics: Array.isArray(meta.topics) ? meta.topics : [],
    language: meta.language || null,
    branch: meta.default_branch,
    head,
    comparison,
    releases: recent.slice(0, 10),
    releaseCount: recent.length,
    releasesPartial: Boolean(baseline && batch.more),
    latestRelease: releases[0] || null,
  };
}

export function githubUpdates(library, inspect = inspectGithub) {
  const pending = new Map();
  return async function refresh(id, force = false) {
    const repo = library.repository(id);
    const baseId = repo.baseline?.id || null;
    const key = id + '/' + baseId;
    if (
      !force &&
      ((repo.error && Date.now() - Date.parse(repo.error.at) < retryMs) ||
        (!repo.error && repo.snapshot && Date.now() - Date.parse(repo.snapshot.checkedAt) < freshMs))
    )
      return repo;
    if (pending.has(key)) return pending.get(key);
    const task = (async () => {
      try {
        const snapshot = await inspect(repo);
        if ((library.repository(id).baseline?.id || null) === baseId) library.saveSnapshot(id, snapshot);
      } catch (error) {
        const message =
          error.name === 'TimeoutError'
            ? 'Zeitlimit beim GitHub-Abruf.'
            : error.message === 'fetch failed'
              ? 'GitHub ist derzeit nicht erreichbar.'
              : error.message;
        if ((library.repository(id).baseline?.id || null) === baseId)
          library.refreshError(id, { baselineId: baseId, at: new Date().toISOString(), message });
      }
      return library.repository(id);
    })();
    pending.set(key, task);
    try {
      return await task;
    } finally {
      pending.delete(key);
    }
  };
}
