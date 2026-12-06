import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { setImmediate } from 'node:timers/promises';
import { createStars } from '../src/stars.js';
import { createContentAnalysis, fetchContents, readStarBrief, scanContent } from '../src/star-content.js';
import { inboxBrief } from '../public/repository-brief.js';
import { contentHints, rank } from '../src/star-matches.js';
import { projectIndex } from '../public/project-matches.js';

const auth = { login: 'sample', github_id: 12 };
const quota = { limit: 5000, remaining: 4901 };
const sha = 'a'.repeat(40);
const row = { id: 1, name: 'owner/library', description: '', topics: [], private: true };
const content = {
  sha,
  readme: true,
  code: 1,
  paths: ['README.md', 'modules/scoreboard/view.js'],
  structure: 'scoreboard',
  intro: '',
  symbols: '',
  packages: '',
};
function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const stars = createStars(db);
  const sync = (pushed = '2026-12-01', include = true) =>
    stars.sync(null, {
      connect: true,
      authorize: async () => ({
        id: auth.github_id,
        login: auth.login,
        complete: true,
        items: [row, { ...row, id: 2, name: 'other/sample', private: false }]
          .filter((r) => include || !r.private)
          .map((r) => ({
            starred_at: '2026-12-02',
            repo: { id: r.id, full_name: r.name, private: r.private, pushed_at: pushed },
          })),
      }),
    });
  return { stars, db, sync };
}
const response = (data, errors) => ({
  stdout: JSON.stringify({
    data: { viewer: { databaseId: 12, login: 'Sample' }, rateLimit: quota, ...data },
    errors,
  }),
  code: 0,
  stderr: '',
});
const repository = { databaseId: 1, isPrivate: true };

test('Opening a private star reads only its README with the right account and changes no stored rows', async (t) => {
  const { stars, sync } = fixture(t);
  await sync();
  const before = stars.list();
  const seen = [];
  const command = async (_, { input }) => {
    seen.push(JSON.parse(input).query);
    return response({
      r0: {
        ...repository,
        createdAt: '2022-05-01',
        defaultBranchRef: { target: { oid: sha } },
        latestRelease: { tagName: 'v1.8', isPrerelease: false },
        doc0: {
          text: '# A tool\n## Purpose\nAPI_KEY=never_store_this\nKeep game scores in sync across two devices.',
        },
      },
    });
  };
  const read = (r, session) => readStarBrief(r, session, { command });
  await assert.rejects(stars.brief('other', 1, read), /Star not found/);
  await assert.rejects(stars.brief('sample', 9, read), /Star not found/);
  const info = await stars.brief('sample', 1, read);
  assert.equal(seen.length, 1);
  assert.match(seen[0], /HEAD:README.md/);
  assert.doesNotMatch(seen[0], /tree\{|project|checkout/);
  assert.equal(info.head, sha);
  assert.equal(info.readme.purpose, 'Keep game scores in sync across two devices.');
  assert.equal(info.latestRelease.tag, 'v1.8');
  assert.doesNotMatch(JSON.stringify(info), /never_store_this/);
  assert.deepEqual(stars.list(), before);
  await assert.rejects(readStarBrief(row, null), /connected account/);
  await assert.rejects(
    readStarBrief(row, auth, {
      command: async () => response({ viewer: { databaseId: 999, login: 'other' } }),
    }),
    /account changed/,
  );
  await assert.rejects(
    readStarBrief(row, auth, { command: async () => response({ r0: { ...repository, isPrivate: false } }) }),
    /unavailable/,
  );
  await assert.rejects(
    stars.brief('sample', 1, async () => {
      stars.disconnect();
      return info;
    }),
    /account changed/,
  );
});

test('A public star can read a pinned README without an account or a portfolio', async (t) => {
  const { stars } = fixture(t);
  await stars.sync('sample', {
    get: async () =>
      Response.json([{ starred_at: '2026-12-03', repo: { id: 7, full_name: 'demo/kit', private: false } }]),
  });
  const get = async (path) => {
    if (path.endsWith('/kit')) return { data: { default_branch: 'main', created_at: '2019-01-01' } };
    if (path.includes('/commits?')) return { data: [{ sha }] };
    if (path.includes('/releases?')) return { data: [] };
    assert.equal(path, '/repos/demo/kit/readme?ref=' + sha);
    return {
      data: {
        path: 'docs/README.md',
        encoding: 'base64',
        content: Buffer.from('## Purpose\nBuild small games for desktop computers.').toString('base64'),
      },
    };
  };
  const brief = await stars.brief('sample', 7, (star, auth) => readStarBrief(star, auth, { get }));
  const html = inboxBrief({ ...stars.list()[0], brief }, [], '2026-12-03');
  assert.equal(html.match(/<dt>/g).length, 9);
  assert.match(html, /Build small games/);
  assert.ok(html.includes('/blob/' + sha + '/docs/README.md'));
  assert.match(html, /No project match yet/);
  assert.match(html, /No trial yet/);
  assert.doesNotMatch(html, /Tested here|undefined|Invalid Date/);
});

test('Inbox briefs keep cached sources and every project lead separate from real trial evidence', () => {
  const star = {
    ...row,
    url: 'https://github.com/owner/library',
    briefError: true,
    content: {
      ...content,
      intro: 'A local tool for seasonal leaderboards.',
      hints: ['Browser tests <unsafe>'],
    },
  };
  const html = inboxBrief(
    star,
    [
      { id: 'a', name: 'My game', explanation: 'Shared topics · game, leaderboard' },
      { id: 'b', name: 'Other & Co', explanation: 'Similar project goal' },
    ],
    '2026-12-03',
  );
  assert.match(html, /GitHub refresh failed/);
  assert.match(html, /A local tool.*\/blob\/a{40}\/README.md/);
  assert.match(html, /Open<\/span>.*Browser tests &lt;unsafe&gt;/);
  assert.match(html, /Open<\/span>.*#projekt\/a.*My game.*leaderboard/);
  assert.match(html, /#projekt\/b.*Other &amp; Co/);
  assert.doesNotMatch(html, /Tested here|<unsafe>/);
  const tested = inboxBrief(
    {
      ...star,
      repo: { history: [{ id: 'trial', status: 'fertig', created: '2026-12-01', seasonOutcome: 'match' }] },
    },
    [
      { id: 'a', name: 'neon_coil' },
      { id: 'b', name: 'Other', explanation: 'Shared topics · games' },
    ],
    '2026-12-03',
  );
  assert.match(tested, /Tested here.*Practice leaderboard.*#probe\/trial/);
  assert.match(tested, /Open<\/span>.*#projekt\/b/);
});

test('Analysis reads bounded source, README and manifest at a pinned revision and never executes code', async () => {
  const calls = [];
  const command = async (args, { input }) => {
    assert.deepEqual(args.slice(-2), ['--input', '-']);
    const { query } = JSON.parse(input);
    calls.push(query);
    if (calls.length === 1)
      return response({
        r0: {
          ...repository,
          defaultBranchRef: {
            target: {
              oid: sha,
              tree: {
                entries: [
                  { name: 'README.md', type: 'blob' },
                  { name: 'package.json', type: 'blob' },
                  { name: 'src', type: 'tree' },
                  { name: '.env', type: 'blob' },
                  { name: 'credentials.js', type: 'blob' },
                  { name: 'vendor', type: 'tree' },
                ],
              },
            },
          },
        },
      });
    if (calls.length === 2)
      return response({ r0: { ...repository, d0: { entries: [{ name: 'music', type: 'tree' }] } } });
    if (calls.length === 3)
      return response({ r0: { ...repository, d0: { entries: [{ name: 'queue.js', type: 'blob' }] } } });
    return response({
      r0: {
        ...repository,
        f0: { text: '# Shared music\nA playlist for parties and friends.\nAPI_KEY=never_store_this\n' },
        f1: { text: '{"dependencies":{"playwright":"1"}}' },
        f2: { text: 'process.exit(1); const partyQueue = "never_store_this"; function enqueueSong() {}' },
      },
    });
  };
  const result = await fetchContents([row], auth, { command });
  assert.equal(calls.length, 4);
  assert.ok(calls[2].includes(sha + ':src/music'));
  assert.doesNotMatch(calls.join(' '), /\.env|credentials|vendor/);
  const c = result.entries[0].content;
  assert.deepEqual(c.paths, ['README.md', 'package.json', 'src/music/queue.js']);
  assert.equal(c.code, 1);
  assert.match(c.intro, /playlist/);
  assert.match(c.structure, /music/);
  assert.match(c.symbols, /enqueue/);
  assert.match(c.packages, /playwright/);
  assert.doesNotMatch(JSON.stringify(c), /never_store_this|process\.exit/);
});

test('Wrong accounts and exhausted quota halt the scan, partial repository errors stay isolated', async () => {
  await assert.rejects(
    fetchContents([row], auth, {
      command: async () => response({ viewer: { login: 'other', databaseId: 20 } }),
    }),
    /account changed/,
  );
  await assert.rejects(
    fetchContents([row], auth, { command: async () => response({ rateLimit: { remaining: 0 } }) }),
    /rate limit/,
  );
  const command = async () =>
    response(
      {
        r0: {
          ...repository,
          defaultBranchRef: {
            target: {
              oid: sha,
              tree: { entries: [{ name: 'docs', type: 'tree', object: { entries: [] } }] },
            },
          },
        },
        r1: null,
        r2: { ...repository, databaseId: 3, isPrivate: false },
      },
      [{ path: ['r1'], type: 'NOT_FOUND' }],
    );
  const { entries } = await fetchContents([row, { ...row, id: 2 }, { ...row, id: 3 }], auth, { command });
  assert.deepEqual(
    entries.map((e) => e.row.id),
    [1],
  );
  assert.equal(entries[0].content.readme, false);
  assert.equal(entries[0].content.code, 0);
});

test('Cached signals survive sync, expire on push and cannot outlive private stars or be saved after disconnect', async (t) => {
  const { stars, db, sync } = fixture(t);
  await sync();
  const initial = stars.list().map((row) => ({ row, content }));
  assert.equal(stars.saveContent(auth, initial, quota), 2);
  stars.dismiss(auth.login, 1, true);
  await sync();
  assert.ok(stars.list().every((r) => r.content));
  assert.equal(stars.list().find((r) => r.private).dismissed, true);
  await sync('2026-12-03');
  assert.ok(stars.list().every((r) => !r.content));
  assert.equal(stars.saveContent(auth, initial), 0);
  stars.saveContent(
    auth,
    stars.list().map((row) => ({ row, content })),
  );
  await sync('2026-12-03', false);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM star_content').get().n, 1);
  await sync('2026-12-03');
  stars.saveContent(
    auth,
    stars.list().map((row) => ({ row, content })),
  );
  stars.disconnect();
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM star_content').get().n, 1);
  assert.equal(stars.list()[0].content.sha, sha);
  assert.throws(() => stars.saveContent(auth, initial), /connection changed/);
});

test('Batch timeouts split, failures remain retryable and successful rows are checkpointed', async (t) => {
  const { stars, sync } = fixture(t);
  await sync();
  const read = async (rows) => {
    if (rows.length > 1 || rows[0].private) throw new Error('timeout');
    return { entries: rows.map((row) => ({ row, content })), quota };
  };
  const result = await scanContent(stars, stars.list(), { read });
  assert.deepEqual(result, { checked: 1, failed: 1, total: 2 });
  assert.ok(stars.list().find((r) => !r.private).content);
  assert.ok(!stars.list().find((r) => r.private).content);
});

test('Only settled misses are targeted, including hidden stars. Duplicate starts share work and refresh rechecks cached misses', async () => {
  const targets = [];
  const matcher = {
    settled: async () => ({
      mode: 'semantic',
      rows: [
        { id: 1, matches: [{ id: 'existing' }] },
        { id: 2, matches: [], dismissed: true },
        { id: 3, matches: [], content },
      ],
    }),
  };
  const job = createContentAnalysis({ connection: () => auth }, matcher, async (_, rows) => {
    targets.push(rows.map((r) => r.id));
    return { checked: rows.length, total: rows.length, failed: 0 };
  });
  job.start();
  job.start();
  await setImmediate();
  assert.equal(job.status().running, false);
  assert.deepEqual(targets, [[2]]);
  job.start({ refresh: true });
  await setImmediate();
  assert.deepEqual(targets, [[2], [2, 3]]);
  job.start();
  job.cancel();
  await setImmediate();
  assert.deepEqual(job.status(), { running: false });
  assert.equal(targets.length, 2);
});

test('Content can identify a distinctive module, but generic stack and boilerplate alone are insufficient', () => {
  const projects = [
    { id: 'a', name: 'game_scoreboard', description: 'season ranking' },
    { id: 'b', name: 'other', description: 'Rust Python frameworks for developers' },
  ];
  const enriched = {
    ...row,
    content: { ...content, intro: 'Python and Rust frameworks', symbols: 'python rust' },
  };
  const picks = rank([enriched, row], projects, projectIndex(projects), [[[1, 0.41]], []]);
  assert.deepEqual(picks, [[{ id: 'a', matched: ['scoreboard'], fromContent: true }], []]);
});

test('Folders and source identifiers can suggest a project even without a README or model', () => {
  const projects = [{ id: 'app', name: 'Sound circle', description: 'Collaborative playlist rotation' }];
  const sample = {
    ...row,
    content: {
      ...content,
      readme: false,
      intro: '',
      structure: 'playlist queue',
      symbols: 'playlist rotation',
    },
  };
  const [picks] = rank([sample], projects, projectIndex(projects));
  assert.deepEqual(picks, [{ id: 'app', matched: ['playlist', 'rotation'], fromContent: true }]);
});

test('Notebook samples only inspect code cells, excluding output and markdown', async () => {
  const command = async (_, { input }) =>
    response({
      r0: {
        ...repository,
        ...(input.includes('defaultBranchRef')
          ? {
              defaultBranchRef: {
                target: { oid: sha, tree: { entries: [{ name: 'demo.ipynb', type: 'blob' }] } },
              },
            }
          : {
              f0: {
                text: JSON.stringify({
                  cells: [
                    { cell_type: 'markdown', source: ['unrelatedMarkdown'] },
                    {
                      cell_type: 'code',
                      source: ['def retrieveDocuments():\n', '  pass'],
                      outputs: [{ text: 'confidentialOutput' }],
                    },
                  ],
                }),
              },
            }),
      },
    });
  const {
    entries: [{ content: c }],
  } = await fetchContents([row], auth, { command });
  assert.equal(c.code, 1);
  assert.match(c.symbols, /retrieve documents/);
  assert.doesNotMatch(c.symbols, /confidential|unrelated/);
});

test('Truncated notebooks only use a size-checked raw response at the same commit', async () => {
  const text = JSON.stringify({ cells: [{ cell_type: 'code', source: 'def trainClassifier(): pass' }] });
  const command = async (args, { input }) => {
    if (!input) {
      assert.equal(args.at(-1), 'repos/owner/library/contents/search%20demo.ipynb?ref=' + sha);
      return { code: 0, stdout: text };
    }
    return response({
      r0: {
        ...repository,
        ...(input.includes('defaultBranchRef')
          ? {
              defaultBranchRef: {
                target: { oid: sha, tree: { entries: [{ name: 'search demo.ipynb', type: 'blob' }] } },
              },
            }
          : { f0: { text: null, isTruncated: true, byteSize: Buffer.byteLength(text) } }),
      },
    });
  };
  const {
    entries: [{ content: c }],
  } = await fetchContents([row], auth, { command });
  assert.equal(c.code, 1);
  assert.match(c.symbols, /classifier/);
});

test('A generic file stem does not imply a named module or a project link', () => {
  const projects = [{ id: 'a', name: 'image_generator', description: 'Image generation from prompts' }];
  const sample = { ...row, content: { ...content, structure: 'generator', paths: ['src/generator.ts'] } };
  assert.deepEqual(rank([sample], projects, projectIndex(projects), [[]]), [[]]);
});

test('Possible uses need multiple independent clues and do not depend on an owner or a project ID', () => {
  assert.deepEqual(contentHints({ ...content, packages: 'whisper playwright tesseract' }), []);
  assert.deepEqual(contentHints({ ...content, paths: ['lib/transcribe_audio.py'], packages: 'whisper' }), [
    'Speech recognition and audio transcription',
  ]);
  assert.deepEqual(contentHints({ ...content, paths: ['lib/extract_pdf.ts'], symbols: 'ocr' }), [
    'OCR and text extraction from documents',
  ]);
  assert.deepEqual(
    contentHints({
      ...content,
      paths: ['tests/seo/meta-tags.spec.ts'],
      packages: 'playwright',
      symbols: 'page title',
    }),
    ['Browser tests for landing pages and SEO metadata'],
  );
});

test('Deep source fallback stays pinned and skips dependencies, secrets and generated files', async () => {
  const command = async (args, { input }) => {
    if (!input) {
      assert.ok(args.includes('repos/owner/library/git/trees/' + sha + '?recursive=1'));
      return {
        code: 0,
        stdout: JSON.stringify([
          'vendor/Foo.java',
          'generated/Bridge.java',
          'keys/credentials.java',
          'nested/app/src/main/java/org/lab/play/TrackQueue.java',
        ]),
      };
    }
    if (input.includes('defaultBranchRef'))
      return response({
        r0: {
          ...repository,
          defaultBranchRef: {
            target: { oid: sha, tree: { entries: [{ name: 'README.asciidoc', type: 'blob' }] } },
          },
        },
      });
    assert.doesNotMatch(input, /vendor|generated|credentials/);
    return response({
      r0: { ...repository, f0: { text: 'Party songs in a queue.' }, f1: { text: 'class TrackQueue {}' } },
    });
  };
  const {
    entries: [{ content: c }],
  } = await fetchContents([{ ...row, language: 'Java' }], auth, { command });
  assert.equal(c.code, 1);
  assert.equal(c.readme, true);
  assert.match(c.symbols, /track queue/);
});

test('MediaWiki READMEs and Handlebars templates are recognized as different kinds of evidence', async () => {
  const command = async (_, { input }) =>
    response({
      r0: {
        ...repository,
        ...(input.includes('defaultBranchRef')
          ? {
              defaultBranchRef: {
                target: {
                  oid: sha,
                  tree: {
                    entries: [
                      { name: 'README.mediawiki', type: 'blob' },
                      { name: 'page.hbs', type: 'blob' },
                    ],
                  },
                },
              },
            }
          : {
              f0: { text: 'A collection of publishing templates.' },
              f1: { text: '<article>{{headline}}</article>' },
            }),
      },
    });
  const {
    entries: [{ content: c }],
  } = await fetchContents([row], auth, { command });
  assert.equal(c.code, 1);
  assert.ok(c.readme);
  assert.match(c.symbols, /headline/);
});
