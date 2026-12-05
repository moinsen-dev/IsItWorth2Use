import test from 'node:test';
import assert from 'node:assert/strict';
import { projectMaturity } from '../src/github.js';
import { dependencyAudit, inspectEngineering } from '../src/engineering.js';
import { documentedDemo, recipe } from '../src/trial.js';
import { nakamaImage } from '../src/nakama.js';
import { projectMatches } from '../public/project-matches.js';

test('Datierter GitHub-Stand trennt Archivierung, Abbruch, null Sterne und gekappte Aktivität', async () => {
  const repo = 'https://github.com/Test/Game';
  const date = new Date('2026-12-05T13:00:00Z');
  const get = async (path) => {
    if (path.includes('/security-advisories')) throw Error('limit');
    if (path.includes('/commits?'))
      return { data: [{ commit: { committer: { date: '2026-12-04' } } }], more: true };
    if (path.includes('/releases?'))
      return {
        data: [
          { draft: false, prerelease: true, tag_name: 'rc', published_at: '2026-12-04' },
          { draft: false, prerelease: false, tag_name: 'v1', published_at: '2026-12-01' },
        ],
      };
    return {
      data: { created_at: '2016-01-01', stargazers_count: 0, archived: true, default_branch: 'main' },
    };
  };
  const result = await projectMaturity(repo, get, date);
  assert.equal(result.stars, 0);
  assert.equal(result.commits90, 1);
  assert(result.commitsPartial);
  assert.equal(result.advisories, null);
  assert(result.archived);
  assert.equal(result.release.tag, 'v1');
  assert.equal(result.checkedAt, date.toISOString());
  assert(
    (
      await projectMaturity(repo, async () => {
        throw Error('offline');
      })
    ).unavailable,
  );
});
test('Technische Belege unterscheiden Quelltests, Konfigurationsstellen und mehrere Versionen eines Pakets', async () => {
  const docs = {
    'pkg/process_test.go': '',
    'vendor/p/test.go': '',
    'tests/data.json': '',
    'tests/test_sample.py': '',
    'docker-compose.yml': 'services:\n  db:\n    privileged: true\n    ports:\n      - "127.0.0.1:8000:80"',
    'package-lock.json': JSON.stringify({
      packages: {
        'node_modules/one': { version: '1.0.0' },
        'node_modules/two/node_modules/one': { version: '2.0.0' },
      },
    }),
    'requirements.txt': 'sample==1.0.0',
  };
  const report = await inspectEngineering(new Set(Object.keys(docs)), async (path) => docs[path]);
  assert.equal(report.testFiles, 2);
  assert.deepEqual(report.findings, [{ kind: 'privileged', path: 'docker-compose.yml', line: 3 }]);
  assert.equal(report.packages.length, 3);
  const response = await dependencyAudit(report.packages, async (_, req) => {
    const payload = JSON.parse(req.body);
    assert.deepEqual(
      payload.queries.map((q) => q.version),
      ['1.0.0', '2.0.0', '1.0.0'],
    );
    return { ok: true, json: async () => ({ results: [{}, { vulns: [{ id: 'TEST-1' }] }, {}] }) };
  });
  assert.equal(response.checked, 3);
  assert.equal(response.findings[0].version, '2.0.0');
  assert.equal((await dependencyAudit(report.packages, async () => ({ ok: false }))).status, 'unavailable');
  assert.equal((await dependencyAudit([])).status, 'no-versions');
});
test('Go-Version und dokumentierte Demo stammen aus dem gelesenen Projektstand', () => {
  const files = new Set(['go.mod', 'examples/quick.py', 'demo/start.mjs']);
  assert.equal(recipe(files, { 'go.mod': 'module example\ngo 1.27.3\n' }).image, 'golang:1.27-bookworm');
  const run = (readme) => documentedDemo(files, { 'README.md': readme });
  assert.deepEqual(run('example:\npython3 examples/quick.py\n').command, ['python3', 'examples/quick.py']);
  assert.equal(run('node demo/missing.js'), null);
  assert.equal(run('python3 examples/quick.py && echo nope'), null);
  assert.equal(run('node demo/../start.mjs'), null);
  const demo = (path, readme, docs = {}) => documentedDemo(new Set(path), { 'README.md': readme, ...docs });
  assert.deepEqual(
    demo(['package.json'], 'npm run demo', { 'package.json': '{"scripts":{"demo":"node demo.js"}}' }).command,
    ['npm', 'run', 'demo'],
  );
  assert.equal(
    demo(['go.mod', 'examples/hello/main.go'], 'go run ./examples/hello', { 'go.mod': 'go 1.27.3' }).image,
    'golang:1.27-bookworm',
  );
  assert.deepEqual(demo(['Cargo.toml', 'examples/hello.rs'], 'cargo run --example hello').command, [
    'cargo',
    'run',
    '--offline',
    '--example',
    'hello',
  ]);
});
test('Lokale Projektauswahl findet passende Themen vor einer KI-Freigabe', () => {
  const repo = { snapshot: { topics: ['multiplayer', 'leaderboard'] } };
  const projects = [
    { id: 'a', description: 'Ranglisten für Mehrspieler-Partien' },
    { id: 'b', description: 'Rechnungen' },
    { id: 'c', description: 'Frontend', questions: [{ text: 'Leaderboard?', answer: null }] },
  ];
  assert.deepEqual(
    projectMatches(repo, projects).map((p) => p.id),
    ['a', 'c'],
  );
  assert.deepEqual(projectMatches({}, projects), []);
});

test('Eine Nakama-Probe bindet nur den konkreten stabilen Release im offiziellen Image ein', () => {
  assert.equal(nakamaImage('v3.42.0'), 'registry.heroiclabs.com/heroiclabs/nakama:3.42.0');
  for (const tag of [undefined, 'latest', 'v3.42.0-rc', 'other/repo:3.42.0'])
    assert.equal(nakamaImage(tag), null);
});
