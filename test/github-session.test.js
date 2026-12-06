import test from 'node:test';
import assert from 'node:assert/strict';
import { githubSession, deviceLogin, githubError } from '../src/github-session.js';

function batch(id, more, name = 'alice') {
  return {
    data: {
      viewer: {
        login: name,
        databaseId: 7,
        starredRepositories: {
          totalCount: 2,
          pageInfo: { hasNextPage: more },
          edges: [
            {
              starredAt: '2026-12-05T10:00:00Z',
              node: {
                databaseId: id,
                nameWithOwner: 'sample/repo' + id,
                isPrivate: id === 2,
                repositoryTopics: { nodes: [{ topic: { name: 'demo' } }] },
              },
            },
          ],
        },
      },
      rateLimit: { limit: 5000, remaining: 4975 },
    },
  };
}
test('CLI reads every page from the same viewer and exposes neither token nor diagnostics', async () => {
  const secret = 'synthetic-secret';
  const success = (data) => async (args) => {
    assert.deepEqual(args.slice(0, 4), ['api', '--hostname', 'github.com', 'graphql']);
    assert.ok(args.includes('--paginate') && args.includes('--slurp'));
    return { code: 0, stdout: JSON.stringify(data), stderr: secret };
  };
  const session = await githubSession(true, success([batch(1, true), batch(2, false)]));
  assert.equal(session.login, 'alice');
  assert.equal(session.items[1].repo.private, true);
  assert.equal(session.items[0].repo.topics[0], 'demo');
  assert.ok(!JSON.stringify(session).includes(secret));
  await assert.rejects(githubSession(true, success([batch(1, true), batch(2, false, 'bob')])), /Incomplete/);
  await assert.rejects(githubSession(true, success([batch(1, true)])), /Incomplete/);
  await assert.rejects(githubSession(true, success([batch(1, true), batch(1, false)])), /changed/);
  await assert.rejects(
    githubSession(false, async () => ({ code: 1, stdout: '', stderr: 'gh auth login ' + secret })),
    (e) => e.needsLogin && !e.message.includes(secret),
  );
  await assert.rejects(
    githubSession(false, async () => ({ code: 1, stdout: '', stderr: secret })),
    (e) => !e.message.includes(secret),
  );
  assert.match(
    githubError(new Response('', { status: 403, headers: { 'x-ratelimit-remaining': '0' } })).message,
    /limit/,
  );
});

test('Browser sign-in reveals only the device code to the initiating request and supports cancellation', async () => {
  let done, signal;
  const login = deviceLogin(async (args, options) => {
    assert.ok(args.includes('--web'));
    options.onStderr('First copy your one-time code: ABCD-1234\nprivate diagnostic');
    signal = options.signal;
    return new Promise((resolve) => {
      done = resolve;
    });
  });
  const first = login({ action: 'start' });
  assert.equal(first.code, 'ABCD-1234');
  assert.ok(!JSON.stringify(first).includes('diagnostic'));
  assert.throws(() => login({ action: 'check', attempt: 'wrong' }), /ended/);
  login({ action: 'cancel', attempt: first.attempt });
  assert.equal(signal.aborted, true);
  const { attempt } = login({ action: 'start' });
  done({ code: 0 });
  await new Promise((resolve) => setImmediate(resolve));
  const ready = login({ action: 'check', attempt });
  assert.equal(ready.state, 'ready');
  assert.equal(ready.code, undefined);
});

test('Slow GitHub queries retry once with smaller pages, while permissions never trigger retries', async () => {
  const sizes = [];
  const data = await githubSession(true, async (args) => {
    sizes.push(args.at(-1));
    if (sizes.length === 1) return { code: 1, stderr: 'HTTP 502 server error' };
    return { code: 0, stderr: '', stdout: JSON.stringify([batch(1, true), batch(2, false)]) };
  });
  assert.deepEqual(sizes, ['size=100', 'size=50']);
  assert.equal(data.items.length, 2);
  let attempts = 0;
  await assert.rejects(
    githubSession(true, async () => {
      attempts++;
      return { code: 1, stderr: 'HTTP 403 forbidden' };
    }),
    /denied/,
  );
  assert.equal(attempts, 1);
});
