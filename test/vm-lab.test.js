import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, mkdir, writeFile, rm, symlink, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as pause } from 'node:timers/promises';
import { createVmLab } from '../src/vm-lab.js';

const repo = { id: 'public-repo', url: 'https://github.com/example/public-repo' };
const ok = (stdout = '') => ({ code: 0, stdout, stderr: '', ms: 1 });
async function finished(lab, id) {
  for (let i = 0; i < 100; i++) {
    const job = lab.get(id);
    if (job.state !== 'running') return job;
    await pause(10);
  }
  assert.fail('VM trial did not finish');
}
test('VM trial isolates host inputs, records failures and deletes only the previewed disk', async t => {
  const home = await mkdtemp(join(tmpdir(), 'workbench-vm-test-'));
  const db = new DatabaseSync(':memory:');
  t.after(async () => { db.close(); await rm(home, { recursive: true, force: true }); });
  const retained = join(home, 'keep');
  await writeFile(retained, 'retained');
  const calls = [];
  let dir, removeFailed = false;
  const execute = async (cmd, args, { env }) => {
    assert.equal(cmd, 'limactl');
    assert.deepEqual(Object.keys(env).sort(), ['HOME','LANG','LIMA_HOME','PATH','USER']);
    calls.push(args);
    if (args[0] === '--version') return ok('limactl version 2.3.1');
    if (args[0] === 'start') {
      assert.ok(args.includes('--mount-none'));
      assert.match(args[args.indexOf('--set') + 1], /forwardAgent = false/);
      dir = join(env.LIMA_HOME, args.find(x => x.startsWith('--name=')).slice(7));
      await mkdir(dir);
      await writeFile(join(dir, 'disk'), 'test blocks');
      await symlink(retained, join(dir, 'link'));
    }
    if (args.includes('git') || args.at(-1)?.includes('cd /srv/trial/repo;')) assert.ok(args.includes('trial'));
    if (args.at(-1)?.endsWith('git rev-parse HEAD')) return ok('a'.repeat(40));
    if (args.at(-1)?.includes('echo static;')) return ok('other');
    if (args.at(-1)?.endsWith('exit 42')) return { ...ok(), code: 42, stderr: 'check failed' };
    if (args[0] === 'delete') {
      if (!removeFailed) { removeFailed = true; return { ...ok(), code: 1, stderr: 'provider busy' }; }
      assert.equal(join(env.LIMA_HOME, args[2]), dir);
      await rm(dir, { recursive: true });
    }
    return ok();
  };
  const lab = createVmLab(db, home, execute);
  const started = await lab.start(repo, { test: 'exit 42' });
  await assert.rejects(() => lab.start(repo), /already has a VM/);
  const job = await finished(lab, started.id);
  assert.match(job.phase, /Run check failed/);
  assert.equal(job.steps.at(-1).code, 42);
  await assert.rejects(() => lab.cleanup(job.id, 'wrong'), /preview/);
  const preview = await lab.preview(job.id);
  assert.deepEqual(preview.files.map(f => f.name).sort(), ['disk', 'link']);
  await assert.rejects(() => lab.cleanup(job.id, preview.token), /provider busy/);
  assert.ok(!lab.get(job.id).deleted);
  const again = await lab.preview(job.id);
  const deleted = await lab.cleanup(job.id, again.token);
  assert.ok(deleted.deleted && deleted.allocatedBytes > 0);
  assert.deepEqual(deleted.steps, job.steps);
  assert.ok((await stat(retained)).isFile());
  assert.equal((await lab.cleanup(job.id, again.token)).deleted, deleted.deleted);
  assert.equal(calls.filter(args => args[0] === 'delete').length, 2);
});

test('missing provider and paused repositories cannot create VMs', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    const unavailable = createVmLab(db, '/unused', async () => ok('limactl version 2.2.0'));
    await assert.rejects(() => unavailable.start(repo), /Install Lima/);
    const lab = createVmLab(db, '/unused', async () => ok('limactl version 3.0.0'));
    await assert.rejects(() => lab.start({ ...repo, archived: true }), /saved decision/);
    assert.deepEqual(lab.list(), []);
  } finally { db.close(); }
});

test('restart leaves another live owner alone and recovers interrupted trials for cleanup', () => {
  const db = new DatabaseSync(':memory:');
  try {
    const lab = createVmLab(db, '/unused');
    for (const [id, owner] of [['live', process.pid], ['interrupted', undefined]]) {
      db.prepare('INSERT INTO vm_trials VALUES(?,?,?)').run(id, id, JSON.stringify({ id, state: 'running', owner }));
    }
    lab.recover();
    assert.equal(lab.get('live').state, 'running');
    assert.equal(lab.get('interrupted').state, 'failed');
  } finally { db.close(); }
});
