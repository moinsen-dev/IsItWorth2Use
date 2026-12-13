import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, mkdir, writeFile, rm, symlink, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as pause } from 'node:timers/promises';
import { createVmLab } from '../src/vm-lab.js';
import { planVmUseCase } from '../src/service-plan.js';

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

test('a chat follow-up reuses the guest and preserves the baseline, including on mismatch', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const id = '1cfd751c-d209-4a14-95ce-4baefe605e0f', commit = 'a'.repeat(40);
  let revision = commit, complete, evaluations = 0;
  const calls = [];
  const lab = createVmLab(db, '/unused', async (cmd, args) => {
    assert.equal(cmd, 'limactl');
    assert.deepEqual(args.slice(0,8), ['shell','--workdir=/','lab-1cfd751cd2094a14','sudo','-n','-H','-u','trial']);
    calls.push(args);
    if (args.at(-1) === 'HEAD') return ok(revision);
    return new Promise(resolve => { complete = resolve; });
  }, () => evaluations++);
  const original = {id, commit, state:'ready', finished:'baseline', steps:[{label:'Run check',code:0}], commands:{test:'original'}};
  db.prepare('INSERT INTO vm_trials VALUES(?,?,?)').run(id,'repo',JSON.stringify(original));
  const check = {key:crypto.randomUUID(),question:'Can it find a typo?',criterion:'Same first hit',command:'check-typo'};
  const review = {result:{decision:'Try for this use',use:'Exact lookups'}};
  lab.followup(id, check, review);
  lab.followup(id, check, review);
  assert.throws(() => lab.followup(id,{...check,key:crypto.randomUUID()},review), /idle VM/);
  assert.throws(() => lab.followup(id,{...check,command:'other'},review), /already used/);
  await assert.rejects(() => lab.preview(id), /Finish/);
  await pause(1);
  complete({...ok('1 of 2 found'),code:1});
  await pause(1);
  const saved = lab.get(id);
  assert.equal(saved.followups.length,1);
  assert.equal(saved.followups[0].output,'1 of 2 found');
  assert.equal(saved.followups[0].code,1);
  assert.deepEqual(saved.followups[0].before,review.result);
  assert.deepEqual(saved.steps,original.steps);
  assert.equal(saved.finished,original.finished);
  assert.equal(saved.commands.test,'original');
  assert.equal(evaluations,1);
  revision = 'b'.repeat(40);
  lab.followup(id,{...check,key:crypto.randomUUID()},review);
  await pause(1);
  assert.equal(lab.get(id).followups[1].state,'interrupted');
  assert.equal(evaluations,1);
  assert.equal(calls.length,3);
  assert.equal(lab.get(id).state,'ready');
});

test('automatic VM trial freezes both expected values and runs a package CLI offline as the trial user', async t => {
  const home = await mkdtemp(join(tmpdir(), 'worth-auto-vm-'));
  const db = new DatabaseSync(':memory:');
  t.after(async () => { db.close(); await rm(home,{recursive:true,force:true}); });
  const plan = {
    state:'planned', task:'Convert names to slugs', method:'python-cli', entry:'slugify/__main__.py',
    args:['--stdin'], format:'text', example:{input:'Green Day',expected:'green-day'},
    control:{input:'Test Name',expected:'test-name'},
  };
  const captured = [];
  const execute = async (_cmd, args) => {
    const command = args.at(-1);
    if (args[0] === '--version') return ok('limactl version 2.3.1');
    if (command.endsWith('git rev-parse HEAD')) return ok('a'.repeat(40));
    if (command.includes('echo static;')) return ok('python');
    if (command.endsWith('git ls-tree -rz HEAD')) return ok('100644 blob abcd\tslugify/__main__.py\0');
    if (args.includes('unshare')) {
      const job = JSON.parse(db.prepare('SELECT data FROM vm_trials').get().data);
      captured.push({args, savedPlan:job.useCase});
      return ok(args.includes('Green Day') ? 'green-day' : 'different');
    }
    return ok();
  };
  const lab=createVmLab(db,home,execute,undefined,async files=>files.has(plan.entry) ? plan : null);
  const started=await lab.start(repo);
  const saved=await finished(lab,started.id);
  assert.equal(saved.useCase.state,'mismatch');
  assert.equal(saved.useCase.matches,1);
  assert.equal(captured.length,2);
  for (const {args,savedPlan} of captured) {
    assert.deepEqual(savedPlan,plan);
    assert.ok(args.includes('--net') && args.includes('trial'));
    assert.ok(args.includes('slugify') && args.includes('-m'));
    assert.ok(!args.includes('green-day') && !args.includes('test-name'));
  }
});

test('a nested memory API takes precedence over npm and its retained VM wakes only for a follow-up', async t => {
  const home = await mkdtemp(join(tmpdir(), 'worth-api-vm-'));
  const db = new DatabaseSync(':memory:');
  t.after(async () => { db.close(); await rm(home,{recursive:true,force:true}); });
  const url = 'https://github.com/hindsightai/hindsight';
  const calls = [];
  let blocked = false;
  const execute = async (_cmd, args) => {
    calls.push(args);
    const command = args.at(-1);
    if (args[0] === '--version') return ok('limactl version 2.3.1');
    if (args[0] === 'list') return ok('Stopped');
    if (command.endsWith('git rev-parse HEAD') || command === 'HEAD') return ok('a'.repeat(40));
    if (command.includes('git ls-tree --name-only')) return ok('Hindsight is an agent memory system. retain / recall / reflect');
    if (command.includes('echo static;')) return ok('node');
    if (command.endsWith('git ls-tree -rz HEAD')) return ok('100644 blob abcd\thindsight-api-slim/pyproject.toml\0');
    if (args.includes('-I')) {
      const action = args.at(-2);
      if (action === 'ready') return ok('true');
      if (action === 'before') return ok('[null,null]');
      if (action === 'write') return ok('[true,true]');
      if (blocked) return { ...ok(), code: 1, stderr: 'unavailable' };
      const {useCase} = JSON.parse(db.prepare('SELECT data FROM vm_trials ORDER BY rowid DESC').get().data);
      return ok(JSON.stringify([useCase.example.stored, useCase.control.stored]));
    }
    return ok();
  };
  const lab = createVmLab(db, home, execute, undefined, (files, evidence, need, signal) =>
    planVmUseCase({}, files, evidence, need, signal, async () => { throw Error('offline'); }));
  const saved = await finished(lab, (await lab.start({ ...repo, url })).id);
  assert.equal(saved.useCase.state, 'verified');
  assert.ok(!calls.some(args => args.join(' ').includes('npm install')));
  assert.equal(calls.at(-1)[0], 'stop');
  assert.throws(() => lab.continueTrial(saved.id), /not awaiting/);
  lab.followup(saved.id, {key:crypto.randomUUID(),question:'Check the revision?',criterion:'Same revision',command:'git rev-parse HEAD'});
  await pause(10);
  assert.deepEqual(calls.slice(-5).map(a => a[0]), ['list','start','shell','shell','stop']);
  assert.equal(lab.get(saved.id).followups[0].state,'complete');
  blocked = true;
  const failed = await finished(lab, (await lab.start({ id: 'another', url })).id);
  assert.equal(failed.state, 'failed');
  assert.equal(failed.useCase.state, 'open');
  assert.equal(failed.useCase.restarted, true);
  assert.match(failed.useCase.error, /Check first results/);
});
