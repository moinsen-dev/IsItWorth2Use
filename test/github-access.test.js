import test from 'node:test';
import assert from 'node:assert/strict';
import { githubAccess, repositoryReader } from '../src/github-access.js';
import { inspectGithub, inspectArchiveChanges, projectMaturity } from '../src/github.js';
import { maintenance } from '../public/engineering.js';

const user = { login: 'alice', github_id: 7 };
const stars = { connection: () => user };
const viewer = { code: 0, stdout: JSON.stringify({ id: 7, login: 'Alice' }) };
const name = 'heroiclabs/nakama';
const url = 'https://github.com/' + name;
const base = '/repos/' + name;
const meta = { id: 123, full_name: name, private: false, visibility: 'public', default_branch: 'main' };
const head = 'a'.repeat(40);
function response(data, remaining = 4800, status = 200, extra = '') {
  return {
    code: status >= 400 ? 1 : 0,
    stdout: 'HTTP/2.0 ' + status + ' STATUS\nX-Ratelimit-Limit: 5000\r\nX-Ratelimit-Remaining: ' +
      remaining + '\r\n' + extra + '\r\n' + JSON.stringify(data),
  };
}
function signedIn(read, calls) {
  return async (args, { signal }) => {
    assert.equal(signal.aborted, false);
    assert.deepEqual(args.slice(0, 3), ['api', '--hostname', 'github.com']);
    calls.push(args[3] === 'user' ? 'viewer' : args.at(-1));
    if (args[3] === 'user') return viewer;
    assert.deepEqual(args.slice(3, 6), ['--include', '--method', 'GET']);
    return read(args.at(-1));
  };
}

test('A trial checks the connected GitHub identity once and records only public evidence and REST quota', async () => {
  const calls = [];
  const command = signedIn((path) => {
    if (path === base) return response(meta);
    if (path.startsWith(base + '/commits?'))
      return response([{ sha: head }], 4797, 200, 'Link: <next>; rel="next"\r\n');
    if (path.startsWith(base + '/releases?')) return response([
      { tag_name: 'PRIVATE', draft: true, published_at: '2026-12-01' },
      { tag_name: 'v3.42.0', published_at: '2026-11-01' },
    ], 4798);
    if (path.startsWith(base + '/security-advisories?')) return response([
      { state: 'draft', ghsa_id: 'PRIVATE' },
      { state: 'published', ghsa_id: 'GHSA-public', severity: 'low' },
    ], 4799);
    throw Error('Unexpected request');
  }, calls);
  const result = await projectMaturity(url, repositoryReader(stars, undefined, command));
  assert.deepEqual(calls.slice(0, 2), ['viewer', base]);
  assert.equal(calls.length, 5);
  assert.deepEqual(result.access, { mode: 'connected', limit: 5000, remaining: 4797 });
  assert.match(maintenance(result, url), /Connected GitHub account · 4,797 of 5,000 REST requests/);
  assert.equal(result.publicId, meta.id);
  assert.equal(result.commitsPartial, true);
  assert.equal(result.release.tag, 'v3.42.0');
  assert.deepEqual(result.advisories, [{ id: 'GHSA-public', severity: 'low' }]);
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE|alice/i);
});

test('Update and archive checks use authenticated reads, including the pinned README', async () => {
  const calls = [];
  const command = signedIn((path) => {
    if (path === base) return response(meta);
    if (path.includes('/commits?per_page=1&')) return response([{ sha: head }]);
    if (path.includes('/readme?')) return response({ encoding: 'base64', content: '', path: 'README.md' });
    return response([]);
  }, calls);
  const reader = () => repositoryReader(stars, undefined, command);
  assert.equal((await inspectGithub({ url }, reader())).head, head);
  assert.equal((await inspectArchiveChanges({ url, archived: { created: '2026-01-01', reason: 'setup' } }, reader())).head, head);
  assert.equal(calls.filter((p) => p === 'viewer').length, 2);
  assert.ok(calls.includes(base + '/readme?ref=' + head));
});

test('No fallback on account change, expired sign-in, disconnect or private/renamed repositories', async (t) => {
  const network = t.mock.method(globalThis, 'fetch', () => { throw Error('Anonymous fallback'); });
  for (const [result, reason] of [
    [{ code: 0, stdout: '{"id":8,"login":"alice"}' }, /changed/],
    [{ code: 0, stdout: '{"id":7,"login":"bob"}' }, /changed/],
    [{ code: 1, stderr: '401 bad credentials SECRET', stdout: '' }, /expired/],
    [{ code: 1, stderr: '429 SECRET', stdout: '' }, /rate limit/],
    [{ code: 0, stdout: 'SECRET' }, /could not verify/],
  ]) {
    const m = await projectMaturity(url, repositoryReader(stars, undefined, async () => result));
    assert.equal(m.unavailable, true);
    assert.match(m.reason, reason);
    assert.match(maintenance(m, url), /href="#profil\/github"/);
    assert.doesNotMatch(JSON.stringify(m), /SECRET/);
  }
  for (const patch of [{ private: true }, { visibility: 'internal' }, { full_name: 'other/name' }]) {
    const calls = [];
    const m = await projectMaturity(url, repositoryReader(stars, undefined, signedIn(() => response({ ...meta, ...patch }), calls)));
    assert.equal(m.unavailable, true);
    assert.deepEqual(calls, ['viewer', base]);
  }
  let connected = user;
  const get = repositoryReader({ connection: () => connected }, undefined, signedIn(() => {
    connected = undefined;
    return response(meta);
  }, []));
  await assert.rejects(get(base), /changed/);
  assert.equal(network.mock.callCount(), 0);
});

test('Only disconnected labs use anonymous REST, without following redirects or passing credentials', async (t) => {
  const network = t.mock.method(globalThis, 'fetch', async (target, options) => {
    assert.equal(target, 'https://api.github.com' + base);
    assert.equal(options.redirect, 'manual');
    assert.equal(new Headers(options.headers).has('authorization'), false);
    return Response.json(meta, { headers: { 'x-ratelimit-limit': 60, 'x-ratelimit-remaining': 15 } });
  });
  const reader = repositoryReader({ connection: () => undefined }, undefined, () => assert.fail());
  assert.equal((await reader(base)).data.id, meta.id);
  assert.deepEqual(reader.access, { mode: 'anonymous', limit: 60, remaining: 15 });
  assert.equal(network.mock.callCount(), 1);
});

test('The CLI is restricted to public repository reads and partial rate limits are visible', async () => {
  const calls = [];
  const command = signedIn((path) => path === base ? response(meta) : response('SECRET', 0, 403), calls);
  const { request } = githubAccess(stars, command);
  await assert.rejects(request('https://other.invalid' + base));
  await assert.rejects(request('https://api.github.com/user'));
  await assert.rejects(request('https://api.github.com' + base, { method: 'POST' }));
  const get = repositoryReader(stars, undefined, command);
  await assert.rejects(get(base + '/commits'), /not verified/);
  assert.deepEqual(calls, []);
  const result = await projectMaturity(url, get);
  assert.equal(result.publicId, meta.id);
  assert.equal(result.commits90, null);
  assert.equal(result.access.remaining, 0);
  assert.match(result.reason, /rate limit/);
  assert.match(maintenance(result, url), /Some GitHub data is missing. GitHub rate limit reached/);
  assert.doesNotMatch(JSON.stringify(result), /SECRET/);
});
