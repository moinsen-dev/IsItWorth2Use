import { repositoryReader } from './github-access.js';
import { archiveEvidence } from './relevance.js';
import { readmeAt } from './readme.js';
const freshMs = 15 * 60_000;
const retryMs = 60_000;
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

async function releasesSince(first, releasePage, since, repoUrl) {
  let page = 1,
    batch = first;
  const releases = [];
  // Publication dates can differ from tag creation order. Do not stop at the first old release.
  while (true) {
    releases.push(
      ...batch.data.filter((r) => !r.draft && r.published_at).map((r) => cleanRelease(r, repoUrl)),
    );
    if (!since || !batch.more || page === 3) break;
    batch = await releasePage(++page);
  }
  releases.sort((a, b) => b.published.localeCompare(a.published));
  const recent = since ? releases.filter((r) => Date.parse(r.published) > Date.parse(since)) : [];
  return {
    releases: recent.slice(0, 10),
    releaseCount: recent.length,
    releasesPartial: Boolean(since && batch.more),
    latestRelease: releases[0] || null,
  };
}

export async function inspectGithub(repo, get = repositoryReader()) {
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
  const readme =
    repo.snapshot?.head === head && repo.snapshot.readme ? repo.snapshot.readme : readmeAt(get, path, head);
  const watchSince = ['integration', 'examples', 'setup'].includes(repo.need?.condition)
    ? repo.need.since
    : null;
  const releaseInfo = await releasesSince(first, releasePage, since || watchSince, repo.url);
  let watchCommits;
  if (!baseline && watchSince) {
    const batch = await get(
      path + '/commits?per_page=50&sha=' + head + '&since=' + encodeURIComponent(watchSince),
    );
    watchCommits = batch.data.map((c) => ({
      title: c.commit.message.split('\n')[0].slice(0, 300),
      date: c.commit.committer?.date,
      url: repo.url + '/commit/' + c.sha,
    }));
  }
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
              date: x.commit.committer?.date,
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
    created: meta.created_at,
    stars: meta.stargazers_count,
    pushed: meta.pushed_at,
    description: meta.description || '',
    topics: Array.isArray(meta.topics) ? meta.topics : [],
    language: meta.language || null,
    license: meta.license?.spdx_id || null,
    archived: meta.archived,
    readme: await readme,
    branch: meta.default_branch,
    head,
    comparison,
    ...(watchCommits ? { watchCommits } : {}),
    ...releaseInfo,
  };
}

// Calendar comparison for an archive decision, including repositories discarded before their first trial.
export async function inspectArchiveChanges(repo, get = repositoryReader()) {
  const since = repo.archived.created;
  const path = '/repos/' + new URL(repo.url).pathname.slice(1);
  const { data: meta } = await get(path);
  const branch = encodeURIComponent(meta.default_branch);
  const releasePage = (page) => get(path + '/releases?per_page=30&page=' + page);
  const [headResult, first] = await Promise.all([
    get(path + '/commits?per_page=1&sha=' + branch),
    releasePage(1),
  ]);
  const head = headResult.data[0]?.sha;
  if (!/^[a-f0-9]{40}$/i.test(head)) throw new Error('GitHub lieferte keinen gültigen Commit.');
  const [batch, releaseInfo] = await Promise.all([
    get(path + '/commits?per_page=50&sha=' + head + '&since=' + encodeURIComponent(since)),
    releasesSince(first, releasePage, since, repo.url),
  ]);
  const commits = batch.data
    .filter((c) => Date.parse(c.commit.committer?.date) > Date.parse(since))
    .map((c) => ({
      title: c.commit.message.split('\n')[0].slice(0, 300),
      date: c.commit.committer.date,
      url: repo.url + '/commit/' + c.sha,
    }));
  const evidence = archiveEvidence(repo.archived.reason, commits, releaseInfo.releases);
  if (repo.need?.condition) {
    for (const item of evidence) {
      const release = releaseInfo.releases.find((r) => r.url === item.url);
      if (release) item.notes = release.notes;
    }
  }
  return {
    checkedAt: new Date().toISOString(),
    head,
    branch: meta.default_branch,
    partial: Boolean(
      batch.more || releaseInfo.releasesPartial || releaseInfo.releaseCount > releaseInfo.releases.length,
    ),
    evidence,
  };
}

export function githubUpdates(library, inspect = inspectGithub, archive = false) {
  const pending = new Map();
  return async function refresh(id, force = false) {
    const repo = library.repository(id);
    const comparisonId = (r) => (archive ? r.archived?.id : r.baseline?.id || null);
    const baseId = comparisonId(repo);
    if (archive && !baseId)
      throw Object.assign(new Error('Diese Archiventscheidung ist nicht mehr aktuell.'), { status: 409 });
    const cached = archive ? repo.archiveScan || {} : repo;
    const key = id + '/' + baseId;
    if (
      !force &&
      ((cached.error && Date.now() - Date.parse(cached.error.at) < retryMs) ||
        (!cached.error &&
          cached.snapshot &&
          (archive || 'readme' in cached.snapshot) &&
          Date.now() - Date.parse(cached.snapshot.checkedAt) < freshMs))
    )
      return repo;
    if (pending.has(key)) return pending.get(key);
    const task = (async () => {
      try {
        const snapshot = await inspect(repo);
        if (comparisonId(library.repository(id)) === baseId) {
          if (archive) library.saveArchiveScan(baseId, snapshot, null);
          else library.saveSnapshot(id, snapshot);
        }
      } catch (error) {
        const message =
          error.name === 'TimeoutError'
            ? 'Zeitlimit beim GitHub-Abruf.'
            : error.message === 'fetch failed'
              ? 'GitHub ist derzeit nicht erreichbar.'
              : error.message;
        if (comparisonId(library.repository(id)) === baseId) {
          const failure = { baselineId: baseId, at: new Date().toISOString(), message };
          if (archive) library.saveArchiveScan(baseId, null, failure);
          else library.refreshError(id, failure);
        }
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

function failureReason(error) {
  if (error?.name === 'TimeoutError') return 'GitHub request timed out. Retry the request.';
  return error?.message?.startsWith('GitHub ') ? error.message : 'GitHub data could not be verified.';
}

export async function projectMaturity(url, get = repositoryReader(), now = new Date()) {
  const path = '/repos/' + new URL(url).pathname.slice(1),
    checkedAt = now.toISOString();
  try {
    const { data: repo } = await get(path);
    const since = new Date(now.getTime() - 90 * 86400000).toISOString();
    const [activity, releases, advisories] = await Promise.allSettled([
      get(
        path +
          '/commits?sha=' +
          encodeURIComponent(repo.default_branch) +
          '&since=' +
          encodeURIComponent(since) +
          '&per_page=100',
      ),
      get(path + '/releases?per_page=30'),
      get(path + '/security-advisories?per_page=30'),
    ]);
    const commits = activity.value?.data,
      published = releases.value?.data
        .filter((r) => !r.draft && r.published_at)
        .sort((a, b) => b.published_at.localeCompare(a.published_at));
    const latest = published?.find((r) => !r.prerelease);
    const failed = [activity, releases, advisories].find((request) => request.status === 'rejected');
    return {
      checkedAt,
      ...(get.access ? { access: get.access } : {}),
      ...(failed && get.access ? { reason: failureReason(failed.reason) } : {}),
      publicId: repo.private === false && repo.visibility === 'public' &&
        repo.full_name?.toLowerCase() === path.slice('/repos/'.length).toLowerCase() &&
        Number.isSafeInteger(repo.id) ? repo.id : null,
      created: repo.created_at,
      stars: repo.stargazers_count,
      pushed: repo.pushed_at,
      archived: repo.archived,
      branch: repo.default_branch,
      license: repo.license?.spdx_id,
      description: repo.description,
      topics: repo.topics || [],
      commits90: commits?.length ?? null,
      commitsPartial: activity.value?.more ?? false,
      latestCommit: commits?.[0]?.commit?.committer?.date || null,
      release: latest
        ? {
            tag: latest.tag_name,
            published: latest.published_at,
            url: url + '/releases/tag/' + encodeURIComponent(latest.tag_name),
          }
        : null,
      releaseAvailable: releases.status === 'fulfilled',
      advisories: advisories.value?.data
        .filter((a) => a.state === 'published')
        .map((a) => ({ id: a.ghsa_id, severity: a.severity })) ?? null,
      advisoriesPartial: advisories.value?.more ?? false,
    };
  } catch (error) {
    return {
      checkedAt,
      unavailable: true,
      ...(get.access ? { access: get.access, reason: failureReason(error) } : {}),
    };
  }
}
