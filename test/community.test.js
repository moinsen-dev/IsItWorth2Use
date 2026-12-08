import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request as httpRequest } from 'node:http';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { openStore } from '../src/store.js';
import { communityClient, localPool, publicPool } from '../src/community.js';
import { createPool } from '../src/community-pool.js';
import { publicRepo, technicalChecks } from '../src/community-protocol.js';

const sha = 'a'.repeat(40);
const repo = { name: 'heroiclabs/nakama', repoId: 123 };
const verify = async () => repo;
async function setup(t) {
  const path = await mkdtemp(join(tmpdir(), 'worth-pool-'));
  const github = { id: repo.repoId, full_name: repo.name, private: false, visibility: 'public' };
  let clock = Date.now(),
    limit = false;
  const request = async (url, opts) => {
    assert.equal(opts.headers.Authorization, undefined);
    assert.equal(opts.redirect, 'manual');
    if (limit) return new Response('', { status: 429 });
    if (url.includes('/commits/')) return new Response(url.split('/').pop());
    return Response.json(github);
  };
  const { server, refresh } = createPool(join(path, 'pool'), { request, now: () => clock });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const stores = new Set();
  function open(id, communityUrl = origin) {
    const store = openStore(join(path, id), { communityUrl });
    stores.add(store);
    if (!store.profile())
      store.setProfile({
        provider: id === 'alice' ? 'codex' : 'claude',
        interests: 'PRIVATE-' + id,
        projects: [{ name: 'PRIVATE-' + id }],
      });
    return store;
  }
  t.after(async () => {
    for (const store of stores) store.close();
    await new Promise((resolve) => server.close(resolve));
    await rm(path, { recursive: true, force: true });
  });
  return {
    origin,
    open,
    github,
    refresh,
    request,
    close(store) {
      stores.delete(store);
      store.close();
    },
    expire() {
      clock += 3600_001;
    },
    rateLimit(value) {
      limit = value;
    },
  };
}
const enable = (store) => store.community.configure({ enabled: true, origin: store.community.origin });
function finish(store, fields = {}, job = store.start(repo.name)) {
  return store.save(
    {
      ...job,
      status: 'teilweise',
      finished: new Date().toISOString(),
      commit: sha,
      maturity: { publicId: repo.repoId, description: 'PRIVATE-brief' },
      automation: { projects: ['PRIVATE-guess'] },
      need: { text: 'PRIVATE-need' },
      assessment: { score: 90, summary: 'PRIVATE-summary' },
      trial: {
        state: 'bestanden',
        standardCheck: 'nakama-go',
        log: 'PRIVATE-log',
        command: 'PRIVATE-path',
        scenario: { state: 'bestanden', standardCheck: 'nakama-demo', release: 'v3.42.0' },
      },
      ...fields,
    },
    null,
  );
}

test('Two private workspaces share only fixed technical checks and keep separate stars and providers', async (t) => {
  const { origin, open } = await setup(t);
  const a = open('alice'),
    b = open('bob');
  for (const [lab, login] of [
    [a, 'alice'],
    [b, 'bob'],
  ]) {
    enable(lab);
    await lab.stars.sync(null, {
      connect: true,
      authorize: async () => ({
        id: login === 'alice' ? 100 : 200,
        login,
        complete: true,
        items: [
          {
            starred_at: new Date().toISOString(),
            repo: { id: 8, full_name: login + '/private', private: true },
          },
        ],
      }),
    });
    assert.equal(lab.stars.list()[0].name, login + '/private');
    assert.equal(lab.community.queue().length, 0);
    const secret = finish(lab, {}, lab.start(login + '/private'));
    assert.equal(lab.community.receipt(secret.id).state, 'local');
  }
  assert.equal(a.profile().provider, 'codex');
  assert.equal(b.profile().provider, 'claude');
  const submissions = [];
  const client = (lab) =>
    communityClient(lab, {
      verify,
      request: async (url, options) => {
        if (options.body) submissions.push(JSON.parse(options.body));
        return fetch(url, options);
      },
    });
  const reader = client(b);
  finish(a);
  await client(a).flush();
  assert.equal((await reader.list(new URLSearchParams())).entries[0].checks[0].passed, 1);
  finish(a);
  await client(a).flush();
  finish(b, {
    trial: {
      state: 'fehlgeschlagen',
      standardCheck: 'nakama-go',
      scenario: { state: 'ungeprüft', standardCheck: 'nakama-demo', release: 'v3.42.0' },
    },
  });
  await reader.flush();
  assert.equal(submissions.length, 3);
  assert.equal(submissions[0].key, submissions[1].key);
  assert.notEqual(submissions[1].key, submissions[2].key);
  const data = await reader.list(new URLSearchParams({ q: 'NAKAMA' }));
  assert.equal(data.total, 1);
  assert.equal((await reader.list(new URLSearchParams({ q: 'private' }))).total, 0);
  assert.deepEqual(
    data.entries[0].checks.map((c) => [c.test, c.passed, c.failed, c.blocked]),
    [
      ['nakama-demo', 1, 0, 1],
      ['nakama-go', 1, 1, 0],
    ],
  );
  assert.doesNotMatch(
    JSON.stringify([submissions, data]),
    /PRIVATE|alice|bob|claude|codex|score|profile|command|need|assessment|automation/,
  );
  assert.doesNotMatch(JSON.stringify(data), /signature|sequence|key|labId/);
  for (const path of ['/api/profile', '/api/stars', '/api/system', '/api/runs', '/app.js', '/pool.sqlite'])
    assert.equal((await fetch(origin + path)).status, 404);
});

test('Consent applies to future starts at exactly one destination, survives restart and can cancel the queue', async (t) => {
  const { open, origin, close } = await setup(t);
  const lab = open('a');
  const before = finish(lab);
  const running = lab.start(repo.name);
  enable(lab);
  finish(lab, {}, running);
  assert.equal(lab.community.receipt(before.id).state, 'local');
  assert.equal(lab.community.queue().length, 0);
  const job = finish(lab);
  const first = lab.community.prepare(job, repo);
  close(lab);
  const wrong = open('a', 'https://other.invalid');
  assert.equal(wrong.community.status().enabled, false);
  assert.throws(() => wrong.community.configure({ enabled: true, origin }));
  assert.deepEqual(wrong.community.queue(), []);
  close(wrong);
  const restored = open('a');
  assert.deepEqual(restored.community.prepare(job, repo), first);
  const broken = communityClient(restored, {
    verify,
    request: async () => {
      throw Error('private-error');
    },
  });
  await broken.flush();
  assert.equal(restored.community.status().pending, 1);
  assert.doesNotMatch(JSON.stringify(restored.community.receipt(job.id)), /private-error/);
  await communityClient(restored, { verify }).flush();
  assert.equal(restored.community.status().shared, 1);
  const next = finish(restored);
  broken.configure({ origin, enabled: false });
  enable(restored);
  assert.equal(restored.community.receipt(next.id).state, 'local');
  assert.equal(restored.community.status().pending, 0);
  const uncertain = finish(restored);
  await broken.flush();
  broken.configure({ origin, enabled: false });
  assert.equal(restored.community.receipt(uncertain.id).state, 'unconfirmed');
});

test('The client and the pool both fail closed on unknown visibility, changed identity or private repos', async (t) => {
  const { open, github, request, expire, refresh, rateLimit } = await setup(t);
  const lab = open('a');
  enable(lab);
  let posts = 0;
  for (const proof of [null, { ...repo, repoId: 234 }]) {
    const job = finish(lab);
    await communityClient(lab, { verify: async () => proof, request: async () => posts++ }).flush();
    assert.equal(lab.community.receipt(job.id).state, 'local');
  }
  assert.equal(posts, 0);
  for (const flag of [undefined, 'private', 'internal']) {
    github.visibility = flag;
    assert.equal(await publicRepo(repo.name, undefined, request), null);
  }
  const client = communityClient(lab, { verify });
  const rejected = finish(lab);
  await client.flush();
  assert.equal(lab.community.receipt(rejected.id).state, 'local');
  github.visibility = 'public';
  finish(lab);
  rateLimit(true);
  await client.flush();
  assert.equal(lab.community.status().pending, 1);
  rateLimit(false);
  await client.flush();
  const count = async () => (await client.list(new URLSearchParams())).total;
  assert.equal(await count(), 1);
  expire();
  assert.equal(await count(), 0);
  await refresh();
  assert.equal(await count(), 1);
  expire();
  github.private = true;
  await refresh();
  assert.equal(await count(), 0);
});

test('Untrusted payloads, replays and duplicates cannot add checks or change a newer result', async (t) => {
  const { open, origin } = await setup(t);
  const lab = open('a');
  enable(lab);
  const old = lab.community.prepare(finish(lab), repo);
  const post = async (body) =>
    (
      await fetch(origin + '/v1/results', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    ).status;
  assert.equal(await post({ ...old, profile: {} }), 400);
  assert.equal(await post({ ...old, data: { ...old.data, text: 'private' } }), 400);
  const changed = structuredClone(old);
  changed.data.checks[0].result = 'blocked';
  assert.equal(await post(changed), 400);
  assert.equal(await post(old), 200);
  assert.equal(await post(old), 200);
  const newer = lab.community.prepare(
    finish(lab, { trial: { state: 'fehlgeschlagen', standardCheck: 'nakama-go' } }),
    repo,
  );
  assert.equal(await post(newer), 200);
  assert.equal(await post(old), 200);
  const { entries } = await communityClient(lab).list(new URLSearchParams());
  assert.equal(entries[0].checks[1].failed, 1);
  assert.equal(entries[0].checks[1].passed, 0);
});

test('Personal cases stay open and examples, cancelled runs and failed checkouts never contribute', async (t) => {
  const { open } = await setup(t);
  const lab = open('a');
  enable(lab);
  for (const fields of [
    { example: true },
    { status: 'abgebrochen' },
    { cancelled: true },
    { commit: null },
    { status: 'fehlgeschlagen' },
  ])
    assert.equal(lab.community.receipt(finish(lab, fields).id).state, 'local');
  const trial = { state: 'bestanden', standardCheck: 'python', log: 'never share' };
  for (const job of [
    { trial, followup: {} },
    { trial, revisit: {} },
    { trial: { state: 'bestanden', log: 'PASS' } },
    { trial: { ...trial, standardCheck: 'my project' } },
  ])
    assert.deepEqual(technicalChecks(job), []);
  const job = finish(lab, { trial: { state: 'ungeprüft' } });
  await communityClient(lab, { verify }).flush();
  assert.deepEqual(lab.community.receipt(job.id).data.checks, []);
});

test('Local BYOK variables are removed before other subprocesses and never appear in availability', async () => {
  const code = `const {availability} = await import('./src/assess.js');
    console.log(JSON.stringify([await availability(),process.env.CODEX_API_KEY,process.env.ANTHROPIC_API_KEY]))`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', code], {
    env: { PATH: '/nonexistent', CODEX_API_KEY: 'fake-codex', ANTHROPIC_API_KEY: 'fake-claude' },
  });
  let text = '';
  child.stdout.on('data', (data) => (text += data));
  assert.equal((await once(child, 'exit'))[0], 0);
  assert.doesNotMatch(text, /fake-/);
  const [providers, codex, claude] = JSON.parse(text);
  assert.equal(providers.codex.access, 'API key');
  assert.equal(providers.claude.access, 'API key');
  assert.equal(providers.agy.access, 'Local CLI account');
  assert.equal(codex, null);
  assert.equal(claude, null);
});

test('Each CLI receives only its own optional key during a real subprocess invocation', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'worth-byok-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const fake = {
    codex: `[ "$CODEX_API_KEY" = "lab-c" ] && [ -z "$ANTHROPIC_API_KEY" ] || exit 1
      echo '{"ok":true}' > response.json`,
    claude: `[ "$ANTHROPIC_API_KEY" = "lab-a" ] && [ -z "$CODEX_API_KEY" ] || exit 1
      echo '{"structured_output":{"ok":true}}'`,
    agy: `[ -z "$ANTHROPIC_API_KEY" ] && [ -z "$CODEX_API_KEY" ] || exit 1
      echo '{"ok":true}'`,
  };
  for (const [command, script] of Object.entries(fake))
    await writeFile(join(dir, command), '#!/bin/sh\n' + script, { mode: 0o755 });
  const code = `import {requestAssessment} from './src/assess.js';
    import {z} from 'zod';
    for (const provider of ['codex','claude','agy']) {
      const result = await requestAssessment({provider},z.strictObject({ok:z.literal(true)}),'fixture');
      if(!result.ok) process.exit(1);
    }`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', code], {
    env: { PATH: dir, CODEX_API_KEY: 'lab-c', ANTHROPIC_API_KEY: 'lab-a' },
  });
  assert.equal((await once(child, 'exit'))[0], 0);
});

test('Disabling a lab during public visibility verification stops the actual submission', async (t) => {
  const { open, origin } = await setup(t);
  const lab = open('a');
  enable(lab);
  const job = finish(lab);
  let release,
    posted = false;
  const client = communityClient(lab, {
    verify: () =>
      new Promise((resolve) => {
        release = resolve;
      }),
    request: async () => {
      posted = true;
    },
  });
  const result = client.flush();
  client.configure({ origin, enabled: false });
  release(repo);
  await result;
  assert.equal(posted, false);
  assert.equal(lab.community.receipt(job.id).state, 'local');
});

test('Unsecured remote hosts, credentials and path-based destinations are refused', async (t) => {
  const { open } = await setup(t);
  for (const url of [
    'http://example.org',
    'https://bad:password@pool.example.org',
    'https://example.org/a',
    'https://example.org?token=unsafe',
  ])
    assert.throws(() => open('invalid', url), /HTTPS origin/);
});

test('Switching from the local preview to the shared default never migrates consent or trials', async (t) => {
  const { open, close } = await setup(t);
  const local = open('local-preview', localPool);
  enable(local);
  finish(local);
  assert.equal(local.community.queue().length, 1);
  close(local);
  const shared = open('local-preview', publicPool);
  assert.equal(shared.community.status().origin, 'https://isitworth2use.moinsen.dev');
  assert.equal(shared.community.enabled(), false);
  assert.equal(shared.community.status().pending, 0);
  enable(shared);
  assert.deepEqual(shared.community.queue(), []);
});

test('The dedicated tunnel requires HTTPS, limits uploads per address and exposes no workbench routes', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'worth-tunnel-'));
  const tunnelHost = new URL(publicPool).hostname;
  const { server } = createPool(home, { tunnelHost });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(home, { recursive: true, force: true });
  });
  const call = (path, method = 'GET', overrides = {}) =>
    new Promise((resolve, reject) => {
      const req = httpRequest({
        host: '127.0.0.1', port: server.address().port, path, method,
        headers: {
          host: tunnelHost, 'cf-connecting-ip': '192.0.2.1', 'x-forwarded-proto': 'https',
          'content-type': 'application/json', ...overrides,
        },
      }, (res) => {
        res.resume();
        res.on('end', () => resolve(res));
      });
      req.on('error', reject);
      req.end(method === 'POST' ? '{}' : undefined);
    });
  assert.equal((await call('/', 'GET', { host: 'example.com' })).statusCode, 403);
  assert.equal((await call('/', 'GET', { 'cf-connecting-ip': '' })).statusCode, 403);
  const insecure = { 'x-forwarded-proto': 'http' };
  const redirect = await call('/v1/repos?q=test', 'GET', insecure);
  assert.equal(redirect.statusCode, 308);
  assert.equal(redirect.headers.location, publicPool + '/v1/repos?q=test');
  assert.equal((await call('/v1/results', 'POST', insecure)).statusCode, 403);
  for (const path of ['/api/profile', '/api/community', '/api/runs', '/api/stars', '/.env'])
    assert.equal((await call(path)).statusCode, 404);
  assert.equal((await call('/', 'HEAD')).statusCode, 200);
  for (let i = 0; i < 6; i++) assert.equal((await call('/v1/results', 'POST')).statusCode, 400);
  const limited = await call('/v1/results', 'POST');
  assert.equal(limited.statusCode, 429);
  assert.equal(limited.headers['retry-after'], '60');
  assert.equal((await call('/v1/repos')).statusCode, 200);
  assert.equal((await call('/v1/results', 'POST', { 'cf-connecting-ip': '2001:db8::1' })).statusCode, 400);
});

test('Pre-share checks use the connected account locally and never send it to the pool', async (t) => {
  const { origin, open, github } = await setup(t);
  const lab = open('alice');
  enable(lab);
  await lab.stars.sync(null, {
    connect: true,
    authorize: async () => ({ id: 7, login: 'alice', items: [], complete: true }),
  });
  let account = 8, sent = 0;
  const client = communityClient(lab, {
    command: async (args) => {
      if (args[3] === 'user') return { code: 0, stdout: JSON.stringify({ id: account, login: 'alice' }) };
      assert.equal(args.at(-1), '/repos/' + repo.name);
      return { code: 0, stdout: 'HTTP/2.0 200 OK\nX-RateLimit-Limit: 5000\n\n' + JSON.stringify(github) };
    },
    request(url, options) {
      sent++;
      assert.equal(url, origin + '/v1/results');
      assert.deepEqual(options.headers, { 'Content-Type': 'application/json' });
      assert.doesNotMatch(options.body, /alice|PRIVATE|remaining|connected|github_id/i);
      return fetch(url, options);
    },
  });
  const job = finish(lab);
  await client.flush();
  assert.equal(sent, 0);
  assert.equal(lab.community.receipt(job.id).state, 'pending');
  account = 7;
  await client.flush();
  assert.equal(sent, 1);
  assert.equal(lab.community.receipt(job.id).state, 'shared');
  github.private = true;
  const hidden = finish(lab);
  await client.flush();
  assert.equal(sent, 1);
  assert.equal(lab.community.receipt(hidden.id).state, 'local');
});
