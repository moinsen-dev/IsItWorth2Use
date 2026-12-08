import { gh, githubError } from './github-session.js';
import { repoUrl } from './repository-url.js';

const root = 'https://api.github.com';
const accountError = 'GitHub CLI account changed. Reconnect GitHub in Settings.';

// One identity check per group of repository reads. Credentials stay in gh, outside the
// application, checkout, runner and community transport. Never retry under a different identity.
export function githubAccess(stars, command = gh) {
  const account = stars?.connection();
  const info = { mode: account ? 'connected' : 'anonymous' };
  let identity;
  function checkConnection() {
    const current = stars?.connection();
    if (account?.github_id !== current?.github_id || account?.login !== current?.login)
      throw new Error(accountError);
  }
  async function cli(args, signal) {
    checkConnection();
    signal?.throwIfAborted();
    const result = await command(['api', '--hostname', 'github.com', ...args], {
      signal, timeout: 25_000, limit: 12 * 1024 * 1024,
    });
    signal?.throwIfAborted();
    checkConnection();
    if (result.timedOut) throw new Error('GitHub CLI timed out. Retry the request.');
    if (result.truncated) throw new Error('GitHub response exceeded the size limit.');
    if (result.code !== 0 && !/^HTTP\/\S+ [45]\d\d\b/.test(result.stdout)) {
      if (/rate limit|429/i.test(result.stderr)) throw new Error('GitHub rate limit reached. Try again later.');
      if (/401|bad credentials/i.test(result.stderr))
        throw new Error('GitHub sign-in expired. Reconnect in Settings.');
      throw new Error('GitHub CLI could not authenticate. Check the connection in Settings.');
    }
    return result.stdout;
  }
  async function checkUser(signal) {
    const raw = await cli(['user', '--jq', '{id,login}'], signal);
    let viewer;
    try {
      viewer = JSON.parse(raw);
    } catch {
      throw new Error('GitHub CLI could not verify the connected account.');
    }
    if (viewer?.id !== account.github_id || viewer.login?.toLowerCase() !== account.login)
      throw new Error(accountError);
  }
  async function request(url, options = {}) {
    const route = new URL(url);
    const match = /^\/repos\/([^/]+\/[^/]+)(?:\/(?:commits|releases|security-advisories|readme|compare\/[0-9a-f]{40}\.\.\.[0-9a-f]{40}))?$/.exec(route.pathname);
    if (!match || route.origin !== root || route.username || route.password || route.hash ||
        repoUrl(match[1]) !== 'https://github.com/' + match[1] || (options.method && options.method !== 'GET'))
      throw new Error('Invalid GitHub repository request.');
    checkConnection();
    let response;
    if (account) {
      identity ??= checkUser(options.signal);
      await identity;
      const raw = await cli(['--include', '--method', 'GET', route.pathname + route.search], options.signal);
      const split = /^HTTP\/\S+ (\d{3})[^\n]*\n([\s\S]*?)\r?\n\r?\n/.exec(raw);
      if (!split) throw new Error('GitHub CLI returned an unreadable response.');
      const headers = new Headers();
      for (const line of split[2].split(/\r?\n/)) {
        const header = /^(link|retry-after|x-ratelimit-(?:limit|remaining|reset)):\s*(.*)$/i.exec(line);
        if (header) headers.set(header[1], header[2]);
      }
      response = new Response(raw.slice(split[0].length), { status: Number(split[1]), headers });
    } else {
      response = await fetch(url, { ...options, redirect: 'manual' });
      checkConnection();
    }
    const limit = Number(response.headers.get('x-ratelimit-limit'));
    const remaining = response.headers.get('x-ratelimit-remaining');
    if (limit > 0 && remaining !== null && Number.isSafeInteger(Number(remaining))) {
      info.limit = limit;
      info.remaining = Math.min(info.remaining ?? limit, Number(remaining));
    }
    return response;
  }
  return { request, info };
}

export function repositoryReader(stars, signal, command) {
  const access = githubAccess(stars, command);
  let verified;
  async function get(path) {
    const name = /^\/repos\/([^/?]+\/[^/?]+)/.exec(path)?.[1];
    const metadata = path === '/repos/' + name;
    if (!metadata && (!verified || verified !== name)) throw new Error('Public repository not verified.');
    const timeout = AbortSignal.timeout(access.info.mode === 'connected' ? 50_000 : 8500);
    const response = await access.request(root + path, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'IsItWorth2Use' },
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (!response.ok) {
      if ([301, 302, 404, 409, 422].includes(response.status))
        throw Object.assign(new Error('Repository or revision unavailable on GitHub.'), { status: response.status });
      throw githubError(response, 'this repository');
    }
    const data = await response.json();
    if (metadata) {
      if (data.private !== false || data.visibility !== 'public' ||
          data.full_name?.toLowerCase() !== name.toLowerCase() || !Number.isSafeInteger(data.id))
        throw new Error('GitHub could not confirm a public repository with this name.');
      verified = name;
    }
    return { data, more: /rel="next"/.test(response.headers.get('link') || '') };
  }
  get.access = access.info;
  return get;
}
