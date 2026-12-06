import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/store.js';
import { rank } from '../src/star-matches.js';
import { projectIndex } from '../public/project-matches.js';

async function lab(t) {
  const path = await mkdtemp(join(tmpdir(), 'worth-stars-'));
  const store = openStore(path);
  t.after(async () => {
    store.close();
    await rm(path, { recursive: true, force: true });
  });
  return store;
}
function star(id, fields = {}) {
  return {
    starred_at: new Date(1760000000000 + id * 1000).toISOString(),
    repo: {
      id,
      full_name: 'example/tool-' + id,
      private: false,
      description: 'Sample tool',
      topics: ['framework'],
      ...fields,
    },
  };
}
const page = (rows, more = false) =>
  Response.json(rows, { headers: more ? { Link: '<https://api.github.com/x>; rel="next"' } : {} });

test('Import reads every public page, keeps existing history separate and tolerates duplicate IDs', async (t) => {
  const s = await lab(t);
  s.setProfile({ provider: 'codex', interests: 'Games', projects: [] });
  const job = s.start('example/tool-1');
  s.save({ ...job, status: 'fertig', assessment: { verdict: 'Ausprobieren', rating: { task: 4 } } }, null);
  const before = s.library.entries();
  const pages = [];
  const result = await s.stars.sync('Example', {
    get: async (url, opts) => {
      assert.equal(opts.headers.Accept, 'application/vnd.github.star+json');
      assert.equal(new URL(url).pathname, '/users/example/starred');
      pages.push(new URL(url).searchParams.get('page'));
      return pages.length === 1
        ? page([star(3), star(2, { private: true })], true)
        : page([star(3), star(1, { archived: true })]);
    },
  });
  assert.deepEqual(pages, ['1', '2']);
  assert.equal(result.total, 2);
  assert.deepEqual(
    s.stars.list().map((r) => r.id),
    [3, 1],
  );
  assert.equal(s.stars.list()[1].archived, true);
  assert.deepEqual(s.library.entries(), before);
  assert.equal(s.list().length, 1);
});

test('Incremental refresh retains dismissed stars, tracks renames and reconciles removals on full sync', async (t) => {
  const s = await lab(t);
  await s.stars.sync('user', { get: async () => page([star(2), star(1)]) });
  s.stars.dismiss('user', 2, true);
  let calls = 0;
  await s.stars.sync('user', {
    get: async () => {
      calls++;
      return page([star(3), star(2, { full_name: 'other/renamed' }), star(1)], true);
    },
  });
  assert.equal(calls, 1);
  assert.equal(s.stars.status().total, 3);
  assert.equal(s.stars.list()[1].name, 'other/renamed');
  assert.equal(s.stars.list()[1].dismissed, true);
  s.stars.dismiss('user', 2, false);
  assert.equal(s.stars.list()[1].dismissed, false);
  await s.stars.sync('user', { full: true, get: async () => page([star(3)]) });
  assert.deepEqual(
    s.stars.list().map((r) => r.id),
    [3],
  );
  assert.equal(s.library.entries().length, 0);
  assert.equal(s.list().length, 0);
});

test('Restart and account changes preserve each inbox and its own hidden items', async (t) => {
  const path = await mkdtemp(join(tmpdir(), 'worth-reopen-'));
  t.after(() => rm(path, { recursive: true, force: true }));
  const first = openStore(path);
  const get = async () => page([star(1)]);
  await first.stars.sync('alice', { get });
  first.stars.dismiss('alice', 1, true);
  first.close();
  const next = openStore(path);
  try {
    assert.equal(next.stars.status().login, 'alice');
    assert.equal(next.stars.list()[0].dismissed, true);
    await next.stars.sync('bob', { get });
    assert.equal(next.stars.list()[0].dismissed, false);
    await next.stars.sync('alice', { get });
    assert.equal(next.stars.list()[0].dismissed, true);
  } finally {
    next.close();
  }
});

test('Incomplete, concurrent or invalid imports cannot replace a complete snapshot', async (t) => {
  const s = await lab(t);
  await s.stars.sync('user', { get: async () => page([star(2)]) });
  const before = s.stars.list();
  await assert.rejects(s.stars.sync('../me'), /username/);
  const sync = s.stars.sync('other', {
    get: async (url) => (url.endsWith('page=1') ? page([star(7)], true) : new Response('', { status: 429 })),
  });
  await assert.rejects(s.stars.sync('user'), /in progress/);
  await assert.rejects(sync, /limit/);
  assert.equal(s.stars.status().login, 'user');
  assert.deepEqual(s.stars.list(), before);
  await assert.rejects(
    s.stars.sync('user', { full: true, get: async () => page([{ repo: {} }]) }),
    /Incomplete/,
  );
  assert.deepEqual(s.stars.list(), before);
  assert.throws(() => s.stars.dismiss('other', 2, true), /not found/);
});

test('Project matches use open questions and topic evidence, avoiding weak semantic and self matches', () => {
  const projects = [
    {
      id: 'g',
      name: 'Neon Coil',
      description: 'multiplayer',
      questions: [{ text: 'Season leaderboard?', answer: null }],
    },
    {
      id: 'b',
      name: 'recipes',
      description: 'Blender',
      questions: [{ text: 'Season leaderboard?', answer: 'closed' }],
    },
    { id: 'n', name: 'nakama', description: 'multiplayer leaderboard' },
  ];
  const rows = [{ name: 'heroiclabs/nakama', description: 'Multiplayer leaderboards', topics: [] }];
  const index = projectIndex(projects);
  const matches = rank(rows, projects, index, [
    [
      [0, 0.5],
      [1, 0.52],
      [2, 0.8],
    ],
  ]);
  assert.deepEqual(matches, [[{ id: 'g', matched: ['multiplayer', 'leaderboard'] }]]);
  assert.deepEqual(rank(rows, projects, index), matches);
  assert.deepEqual(rank([{ name: 'a/b', description: 'photos', topics: [] }], projects, index), [[]]);
});

test('Connecting reads all personal pages, includes private stars and preserves public dismissals', async (t) => {
  const s = await lab(t);
  await s.stars.sync('alice', { get: async () => page([star(9)]) });
  s.stars.dismiss('alice', 9, true);
  const authorize = async (full) => {
    assert.equal(full, true);
    return {
      id: 20,
      login: 'alice',
      items: [star(9), star(8), star(5, { private: true })],
      complete: true,
      quota: { limit: 5000, remaining: 4920 },
    };
  };
  const state = await s.stars.sync(null, { connect: true, authorize });
  assert.equal(state.connected, true);
  assert.equal(state.total, 3);
  assert.equal(state.privateCount, 1);
  assert.deepEqual(state.quota, { limit: 5000, remaining: 4920 });
  assert.equal(s.stars.list()[0].dismissed, true);
  assert.equal(s.stars.list()[2].private, true);
  await assert.rejects(s.stars.sync('bob'), /Disconnect/);
  const before = s.stars.list();
  await assert.rejects(
    s.stars.sync('alice', { authorize: async () => ({ login: 'alice', id: 99 }) }),
    /different account/,
  );
  await assert.rejects(
    s.stars.sync('alice', {
      authorize: async () => {
        throw new Error('Session expired.');
      },
    }),
    /expired/,
  );
  assert.deepEqual(s.stars.list(), before);
  assert.equal(s.stars.status().connected, true);
  const disconnected = s.stars.disconnect();
  assert.equal(disconnected.connected, false);
  assert.equal(disconnected.total, 2);
  assert.equal(disconnected.privateCount, 0);
  assert.deepEqual(
    s.stars.list().map((r) => r.id),
    [9, 8],
  );
  assert.equal(s.stars.list()[0].dismissed, true);
  assert.equal(s.library.entries().length, 0);
  assert.equal(s.list().length, 0);
});

test('Restart keeps the authenticated sync mode and checks the identity before any refresh', async (t) => {
  const path = await mkdtemp(join(tmpdir(), 'worth-private-'));
  t.after(() => rm(path, { recursive: true, force: true }));
  const first = openStore(path);
  const authorize = async () => ({
    login: 'alice',
    id: 55,
    items: [star(1, { private: true })],
    complete: true,
  });
  await first.stars.sync(null, { connect: true, authorize });
  first.close();
  const next = openStore(path);
  try {
    assert.equal(next.stars.status().connected, true);
    assert.equal(next.stars.status().privateCount, 1);
    let release;
    const sync = next.stars.sync('alice', {
      authorize: () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    });
    assert.throws(() => next.stars.disconnect(), /in progress/);
    release({
      login: 'alice',
      id: 55,
      items: [star(2), star(1, { private: true })],
      total: 2,
      complete: false,
    });
    await sync;
    assert.equal(next.stars.status().total, 2);
    await next.stars.sync('alice', {
      full: true,
      authorize: async () => ({ login: 'alice', id: 55, items: [star(2)], complete: true }),
    });
    assert.equal(next.stars.status().privateCount, 0);
  } finally {
    next.close();
  }
});

test('Failed connection keeps the public snapshot and never writes a partial login', async (t) => {
  const s = await lab(t);
  await s.stars.sync('alice', { get: async () => page([star(1)]) });
  await assert.rejects(
    s.stars.sync(null, {
      connect: true,
      authorize: async () => ({ login: 'bob', id: 44, items: [star(2, { private: true })], complete: false }),
    }),
    /Incomplete/,
  );
  assert.equal(s.stars.status().connected, false);
  assert.equal(s.stars.status().login, 'alice');
  assert.deepEqual(
    s.stars.list().map((r) => r.id),
    [1],
  );
});
