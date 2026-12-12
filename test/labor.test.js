import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:http';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { openStore, repoUrl } from '../src/store.js';
import { planPackages } from '../src/npm-packages.js';
import { recipe } from '../src/trial.js';

test('Separate benefit observations survive reopening and belong only to their completed revision', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'worth-benefit-'));
  const db = openStore(dir);
  try {
    db.setProfile({ interests: 'Tool use', projects: [], provider: 'codex' });
    const job = db.start('sample/tool');
    const check = { id: crypto.randomUUID(), commit: 'a'.repeat(40), testedAt: new Date().toISOString(),
      subject: 'Packaged tool', method: 'Use three inputs.', criterion: 'All three match.',
      result: 'Two matched.', limit: 'One sample.', command: 'tool scan', output: 'Matched A and B' };
    assert.throws(() => db.recordBenefitCheck(job.id, check), /completed/);
    db.save({ ...job, commit: check.commit, finished: check.testedAt, status: 'fertig' }, null);
    assert.throws(() => db.recordBenefitCheck(job.id, { ...check, commit: 'b'.repeat(40) }), /same revision/);
    db.recordBenefitCheck(job.id, check);
    db.recordBenefitCheck(job.id, check);
    const [measurement] = db.workspace().repositories[0].history[0].measurements;
    assert.equal(measurement.result, check.result);
    assert.equal(measurement.limitation, check.limit);
    assert.equal(measurement.command, undefined);
    assert.equal(measurement.output, undefined);
    assert.throws(() => db.recordBenefitCheck(job.id, { ...check, result: 'Something else' }), /different evidence/);
    const other = openStore(dir);
    try { assert.deepEqual(other.benefitChecks(job.id), [check]); } finally { other.close(); }
    assert.equal(db.get(job.id).assessment, undefined);
  } finally {
    db.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('Nur öffentliche GitHub-Adressen in normalisierter Kurzform', () => {
  assert.equal(repoUrl('https://github.com/tarpetos/mimvox.git/'), 'https://github.com/tarpetos/mimvox');
  for (const raw of ['tarpetos/mimvox', 'github.com/tarpetos/mimvox/', '  tarpetos/mimvox.git  '])
    assert.equal(repoUrl(raw), 'https://github.com/tarpetos/mimvox');
  for (const bad of [
    'file:///tmp/x',
    'https://github.com.evil.example/a/b',
    'https://github.com/a/..',
    'https://x@github.com/a/b',
    'https://github.com/a/b/issues',
    'https://github.com/a/b?c=1',
  ])
    assert.throws(() => repoUrl(bad));
});

test('Profilpflicht, unveränderlicher Profilschnappschuss, Parallelstarts und Wiederöffnung', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'worth-test-'));
  const db = openStore(dir);
  const p = { interests: 'Audio', projects: [], provider: 'codex' };
  try {
    assert.throws(() => db.start('https://github.com/a/b'), /Interessenprofil/);
    db.setProfile(p);
    const j = db.start('https://github.com/a/b');
    assert.throws(
      () => db.start('https://github.com/a/c'),
      (e) => e.status === 409,
    );
    db.setProfile({ ...p, interests: 'Text' });
    assert.equal(db.get(j.id).profile.interests, 'Audio');
    db.save({ ...j, status: 'fertig' }, null);
    assert.ok(db.start('https://github.com/a/b').id !== j.id);
    const second = openStore(dir);
    try {
      assert.equal(second.profile().interests, 'Text');
      assert.equal(second.list().length, 2);
    } finally {
      second.close();
    }
  } finally {
    db.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('Tests werden anhand des Projekts gewählt, unbekannte Projekte bleiben offen', () => {
  assert.equal(
    recipe(new Set(['package.json']), { 'package.json': '{"scripts":{"test":"node --test"}}' }).command[0],
    'npm',
  );
  assert.equal(recipe(new Set(['pyproject.toml']), {}).command[0], 'python');
  assert.equal(recipe(new Set(['README.md']), {}), null);
});

test('Nur öffentliche npm-Tarballs mit eingetragener SHA512-Prüfsumme', () => {
  const integrity = 'sha512-' + Buffer.alloc(64).toString('base64');
  const lock = (resolved) => ({
    lockfileVersion: 3,
    packages: { 'node_modules/p': { resolved, integrity } },
  });
  const valid = lock('https://registry.npmjs.org/p/-/p-1.0.0.tgz');
  assert.equal(planPackages(valid).size, 1);
  assert.match(valid.packages['node_modules/p'].resolved, /^file:\/tmp\/packages\/[0-9a-f]{128}\.tgz$/);
  for (const url of [
    'https://other.invalid/a/-/a.tgz',
    'https://registry.npmjs.org/a/-/a.tgz?x',
    'file:/tmp/p',
  ])
    assert.throws(() => planPackages(lock(url)));
});

test('Echter MCP-Client entdeckt 15 Werkzeuge und spricht Revision 2026-07-28', async () => {
  const requests = [];
  const backend = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    requests.push([req.method, req.url, body]);
    res.setHeader('content-type', 'application/json');
    res.end(
      JSON.stringify(
        req.url === '/api/mcp/tasks'
          ? { job: { id: 'trial', status: 'checkout' }, taskId: 'private-key' }
          : { ok: true },
      ),
    );
  });
  await new Promise((resolve) => backend.listen(0, '127.0.0.1', resolve));
  const client = new Client(
    { name: 'lab-test', version: '1' },
    { versionNegotiation: { mode: { pin: '2026-07-28' } } },
  );
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [resolve('src/mcp.js')],
        env: { LAB_PORT: String(backend.address().port) },
      }),
    );
    assert.equal(client.getNegotiatedProtocolVersion(), '2026-07-28');
    assert.equal(client.getServerVersion().name, 'isitworth2use');
    assert.equal(client.getServerVersion().title, 'IsItWorth2Use · Repository lab');
    assert.equal((await client.listTools()).tools.length, 15);
    const id = '00000000-0000-4000-8000-000000000001';
    for (const [name, args] of [
      ['get_profile', {}],
      ['set_profile', { interests: 'Audio', projects: [], provider: 'codex' }],
      ['list_evaluations', {}],
      ['start_evaluation', { url: 'https://github.com/a/b' }],
      ['get_evaluation', { id }],
      ['get_workspace', {}],
      ['save_repository', { url: 'https://github.com/a/b' }],
      ['get_repository_updates', { id }],
      ['add_project_question', { projectId: id, text: 'Wie klingt das?' }],
      ['import_kajuto_projects', {}],
      [
        'record_project_fit',
        {
          repositoryId: id,
          projectId: id,
          runId: id,
          reason: 'Nutzt Sprechertexte.',
          nextTest: 'Einen Satz anhören.',
          projectSource: 'README.md',
        },
      ],
    ]) {
      const result = await client.callTool({ name, arguments: args });
      assert.equal(result.isError, false);
      const value = JSON.parse(result.content[0].text);
      if (name === 'start_evaluation') {
        assert.equal(value.id, 'trial');
        assert.equal(value.cancellationKey, 'private-key');
        assert.notEqual(result.resultType, 'task');
      } else assert.deepEqual(value, { ok: true });
    }
    assert.deepEqual(
      requests.map((r) => r[1]),
      [
        '/api/profile',
        '/api/profile',
        '/api/runs',
        '/api/mcp/tasks',
        '/api/runs/' + id,
        '/api/workspace',
        '/api/repositories',
        '/api/repositories/' + id + '/updates',
        '/api/projects/' + id + '/questions',
        '/api/kajuto/import',
        '/api/repositories/' + id + '/fits',
      ],
    );
    assert.deepEqual(JSON.parse(requests[3][2]), { url: 'https://github.com/a/b' });
  } finally {
    await client.close();
    await new Promise((resolve) => backend.close(resolve));
  }
});

test('Ein verwaister Lauf blockiert nach dem Neustart keine neuen Proben', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'worth-restart-'));
  const store = openStore(dir);
  const p = { interests: 'Ton', projects: [], provider: 'claude' };
  try {
    store.setProfile(p);
    const interrupted = store.start('https://github.com/a/b');
    store.save(interrupted, 2_000_000_000);
    const reopened = openStore(dir);
    try {
      assert.equal(reopened.get(interrupted.id).status, 'abgebrochen');
      assert.ok(reopened.start('https://github.com/c/d').id);
    } finally {
      reopened.close();
    }
  } finally {
    store.close();
    await rm(dir, { recursive: true, force: true });
  }
});
