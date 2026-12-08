import { randomUUID } from 'node:crypto';
import { run } from './process.js';

export function githubConnection(db) {
  return db.prepare('SELECT * FROM star_connection WHERE singleton=1').get();
}

export async function gh(args, options) {
  const env = { ...process.env, GH_PROMPT_DISABLED: '1', NO_COLOR: '1', GH_NO_UPDATE_NOTIFIER: '1' };
  // The settings page displays the sign-in link and the code, even on a headless lab.
  if (args[1] === 'login') env.GH_BROWSER = 'true';
  if (process.env.ISITWORTH2USE_BUILD === 'installer') return run('gh', args, { env, ...options });
  const result = await run('secretariat', ['run', 'werkzeuge', '--', 'gh', ...args], { env, ...options });
  // On machines without Secretariat, use the user's normal GitHub CLI credential store.
  if (result.code === -2 && result.stderr.includes('spawn secretariat ENOENT'))
    return run('gh', args, { env, ...options });
  return result;
}

export function githubError(response, scope = 'stars') {
  const remaining = response.headers.get('x-ratelimit-remaining');
  const reset = Number(response.headers.get('x-ratelimit-reset')) * 1000;
  if (
    response.status === 429 ||
    (response.status === 403 && (remaining === '0' || response.headers.has('retry-after')))
  )
    return new Error(
      'GitHub rate limit reached. ' +
        (reset > Date.now()
          ? 'Try again after ' +
            new Date(reset).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' }) +
            '.'
          : 'Try again later.'),
    );
  if (response.status === 401) return new Error('GitHub sign-in expired. Reconnect in Settings.');
  if (response.status === 403)
    return new Error('GitHub denied access. Check read access to ' + scope + ' and your organization permissions.');
  if (response.status === 404) return new Error('GitHub account not found.');
  return new Error('GitHub returned HTTP ' + response.status + '.');
}

// Each page identifies the viewer. Only the CLI sees the credential.
const query = `query($endCursor: String, $size: Int!) {
  viewer {
    login databaseId
    starredRepositories(first: $size, after: $endCursor, orderBy: {field: STARRED_AT, direction: DESC}) {
      totalCount pageInfo { hasNextPage endCursor }
      edges {
        starredAt
        node {
          databaseId nameWithOwner isPrivate description stargazerCount isArchived createdAt pushedAt
          primaryLanguage { name } licenseInfo { spdxId }
          repositoryTopics(first: 20) { nodes { topic { name } } }
        }
      }
    }
  }
  rateLimit { limit remaining }
}`;

export async function githubSession(full, command = gh) {
  const args = ['api', '--hostname', 'github.com', 'graphql', '-f', 'query=' + query];
  if (full) args.push('--paginate', '--slurp');
  const read = (size) =>
    command([...args, '-F', 'size=' + size], { timeout: 600000, limit: 32 * 1024 * 1024 });
  let result = await read(100);
  // Large GraphQL pages can exceed GitHub's server-side time limit.
  if (
    result.code !== 0 &&
    !result.timedOut &&
    /50[0234]\b|timed? ?out|something went wrong|connection reset|unexpected EOF|server error/i.test(
      result.stderr,
    )
  )
    result = await read(50);
  if (
    result.code === -2 ||
    /gh.*not found|executable.*not found|no such file or directory/i.test(result.stderr)
  )
    throw new Error('Install GitHub CLI to connect this lab.');
  if (result.timedOut) throw new Error('GitHub CLI timed out. Please retry.');
  if (result.truncated) throw new Error('GitHub returned more data than the lab can import.');
  if (result.code !== 0) {
    if (/gh auth login|not logged|not authenticated|no auth token/i.test(result.stderr))
      throw Object.assign(new Error('Sign in with GitHub CLI to continue.'), { needsLogin: true });
    if (/401|bad credentials/i.test(result.stderr))
      throw new Error('GitHub sign-in expired. Refresh your GitHub CLI credentials and reconnect.');
    if (/rate limit|429/i.test(result.stderr)) throw new Error('GitHub rate limit reached. Try again later.');
    if (/403|forbidden|not accessible/i.test(result.stderr))
      throw new Error('GitHub denied access. Check read access to stars and your organization permissions.');
    throw new Error('GitHub CLI could not read your stars. Check the connection and retry.');
  }
  let pages;
  try {
    const parsed = JSON.parse(result.stdout);
    pages = full ? parsed : [parsed];
  } catch {
    throw new Error('Unexpected GitHub response.');
  }
  const first = pages?.[0]?.data?.viewer;
  const id = first?.databaseId;
  const total = first?.starredRepositories?.totalCount;
  if (!Array.isArray(pages) || !Number.isSafeInteger(id) || !Number.isSafeInteger(total) || !first?.login)
    throw new Error('Invalid GitHub identity or star count.');
  const items = [];
  for (const [index, page] of pages.entries()) {
    const viewer = page?.data?.viewer;
    const batch = viewer?.starredRepositories;
    const morePages = index < pages.length - 1;
    if (
      page?.errors?.length ||
      viewer?.databaseId !== id ||
      viewer?.login !== first.login ||
      batch?.totalCount !== total ||
      !Array.isArray(batch.edges) ||
      typeof batch.pageInfo?.hasNextPage !== 'boolean' ||
      (full && batch.pageInfo.hasNextPage !== morePages)
    )
      throw new Error('Incomplete GitHub response. Retry the sync.');
    for (const { starredAt, node } of batch.edges) {
      if (!node) throw new Error('GitHub did not return every starred repository.');
      items.push({
        starred_at: starredAt,
        repo: {
          id: node.databaseId,
          full_name: node.nameWithOwner,
          private: node.isPrivate,
          description: node.description,
          stargazers_count: node.stargazerCount,
          archived: node.isArchived,
          created_at: node.createdAt,
          pushed_at: node.pushedAt,
          language: node.primaryLanguage?.name,
          license: { spdx_id: node.licenseInfo?.spdxId },
          topics: node.repositoryTopics.nodes.map((n) => n.topic.name),
        },
      });
    }
  }
  const complete = !pages.at(-1).data.viewer.starredRepositories.pageInfo.hasNextPage;
  if ((complete && new Set(items.map((x) => x.repo.id)).size !== total) || (!complete && !items.length))
    throw new Error('The star list changed during import. Retry the sync.');
  const { limit, remaining } = pages.at(-1).data.rateLimit || {};
  return { id, login: first.login.toLowerCase(), items, complete, total, quota: { limit, remaining } };
}

// The CLI owns device authorization. Only the initiating settings page receives the short-lived code.
export function deviceLogin(command = gh) {
  let active;
  return function login({ action, attempt }) {
    if (action === 'start') {
      if (active?.state === 'waiting') active.controller.abort();
      const entry = { id: randomUUID(), controller: new AbortController(), state: 'waiting' };
      active = entry;
      const inspect = (output) => {
        const match = output.match(/\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/);
        if (match) entry.code = match[0];
      };
      void command(['auth', 'login', '--hostname', 'github.com', '--web', '--skip-ssh-key'], {
        timeout: 900000,
        signal: entry.controller.signal,
        onStderr: inspect,
        onStdout: inspect,
      })
        .then(({ code }) => {
          entry.state = code === 0 ? 'ready' : 'failed';
          delete entry.code;
        })
        .catch(() => {
          entry.state = 'failed';
          delete entry.code;
        });
    } else if (!active || active.id !== attempt || !['check', 'cancel'].includes(action)) {
      throw new Error('Sign-in ended. Connect GitHub again.');
    }
    if (action === 'cancel') {
      active.controller.abort();
      active = undefined;
      return { state: 'cancelled' };
    }
    return { attempt: active.id, state: active.state, code: active.code };
  };
}
