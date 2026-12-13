import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { setImmediate as flush } from 'node:timers/promises';
import { createReportAdvisor, reportEvidence } from '../src/report-advisor.js';

const vm = { id:'one', url:'https://github.com/sample/tool', state:'ready', commit:'a'.repeat(40),
  finished:'2026-12-11T08:00:00Z', sourceReadme:'The tool converts a table.',
  steps:[{ label:'Clone repository', command:'git clone', code:0, output:'' }] };
const result = { decision:'Evidence insufficient', use:'Explore the documented conversion.', finding:'Only a checkout ran.',
  limitation:'Conversion was not observed.', next:'Convert a small table.', sources:['E2'] };

test('checkout-only and zero-test trials cannot receive a positive adoption decision', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  let calls = 0;
  const lab = createReportAdvisor(db, () => vm, () => 'codex', async (profile, format) => {
    calls++;
    assert.throws(() => format.parse({...result,decision:'Try for this use'}));
    return format.parse(result);
  });
  lab.review('one'); lab.review('one');
  await flush();
  assert.equal(calls, 1);
  assert.equal(lab.read('vm','one').review.result.decision, 'Evidence insufficient');
  assert.equal(reportEvidence('vm',{...vm,steps:[{label:'Run check',code:0,command:'cargo test',output:'test result: ok. 0 passed'}]}).outcome,'No functional result');
  assert.equal(reportEvidence('vm',{...vm,steps:[{label:'Check demo',code:0}]}).outcome,'HTTP demo responded');
});

test('scoped chat deduplicates, retries bad evidence and persists across cleanup and reopen', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const jobs = { one:{...vm}, two:{...vm, id:'two',sourceReadme:'Different repository'} };
  const prompts = [];
  let bad = true;
  const make = () => createReportAdvisor(db, (kind, id) => jobs[id], () => 'claude', async ({provider}, format, prompt) => {
    prompts.push(prompt); assert.equal(provider,'codex');
    return format.parse({answer:'The source describes a table.',sources:[bad ? 'invented' : 'E1']});
  });
  const a = make(), first = {key:crypto.randomUUID(),question:'What is documented?'};
  a.ask('vm','one',first); a.ask('vm','one',first);
  assert.throws(() => a.ask('vm','one',{...first,key:crypto.randomUUID()}),/Wait for/);
  await flush();
  assert.equal(prompts.length,1);
  assert.equal(a.read('vm','one').turns[0].state,'error');
  bad = false;
  a.ask('vm','one',first); await flush();
  jobs.one.deleted = 'removed';
  const b = make();
  assert.equal(b.read('vm','one').turns.length,1);
  jobs.one.sourceReadme = 'Later source context';
  assert.equal(b.read('vm','one').turns[0].citations[0].content,'The tool converts a table.');
  const next = {key:crypto.randomUUID(),question:'What should I check next?'};
  b.ask('vm','one',next); await flush();
  assert.match(prompts.at(-1),/What is documented/);
  assert.doesNotMatch(prompts.at(-1),/Different repository/);
  assert.deepEqual(b.read('vm','two').turns,[]);
  assert.deepEqual(b.read('run','one').turns,[]);
  assert.throws(() => b.ask('vm','one',{...first,question:'Different'}),/already used/);
});

test('a later practical run supersedes a pending review of the original checkout', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const job = structuredClone(vm), replies=[];
  const lab=createReportAdvisor(db,()=>job,()=> 'codex',()=>new Promise(resolve=>replies.push(resolve)));
  lab.review(job.id); await flush();
  job.finished='2026-12-11T08:30:00Z';
  job.steps.push({label:'Run check',command:'convert example',output:'matched expected table',code:0});
  lab.review(job.id); await flush();
  replies[1]({...result, decision:'Try for this use',sources:['E3']}); await flush();
  replies[0](result); await flush();
  assert.equal(lab.read('vm',job.id).review.result.decision,'Try for this use');
});

test('reassessing uses the follow-up output, persists the comparison and retries AI alone', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const job = {...vm,steps:[{label:'Run check',command:'lookup A',code:0,output:'A found'}]};
  const key = crypto.randomUUID();
  let citations = ['E2'], calls = 0;
  const advisor = createReportAdvisor(db, () => job, () => 'codex', async (p, format, prompt) => {
    calls++;
    if (calls === 1) return format.parse(result);
    assert.match(prompt,/Lindnemuseum/);
    return format.parse({...result,comparison:'Restrict the trial to exact names.',sources:citations});
  });
  advisor.review(job.id); await flush();
  job.followups = [{key,question:'Do typos work?',criterion:'Same place',command:'lookup Lindnemuseum',output:'Lindnemuseum: no match',code:1,state:'complete',before:result}];
  advisor.review(job.id); await flush();
  assert.equal(advisor.read('vm',job.id).review.state,'error');
  citations = ['F-' + key];
  advisor.review(job.id); await flush();
  advisor.review(job.id); await flush();
  const data = advisor.read('vm',job.id);
  assert.equal(calls,3);
  assert.equal(data.outcome,'Check failed');
  assert.equal(data.followups[0].assessment.result.comparison,'Restrict the trial to exact names.');
  job.deleted = 'removed';
  assert.equal(advisor.read('vm',job.id).canFollowup,false);
  assert.equal(advisor.read('vm',job.id).followups[0].before.use,result.use);
});

test('zero correct hits never unlock a positive decision, while a cited, measured follow-up can', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  for (const [hits, expected] of [[0,'Evidence insufficient'], [2,'Try for this use']]) {
    const key = crypto.randomUUID();
    const job = { ...vm, id:crypto.randomUUID(), followups:[{
      key, question:'Do both labels match?', criterion:'2/2 expected', command:'compare',
      code:0, state:'complete', output:hits + '/2 correct first hits'
    }] };
    const lab = createReportAdvisor(db, () => job, () => 'codex', async (_, format) => {
      const proposed = {...result, decision:'Try for this use', comparison:'Two labels.', sources:['F-' + key]};
      return format.safeParse(proposed).success ? proposed : format.parse({...proposed,decision:'Evidence insufficient'});
    });
    lab.review(job.id);
    await flush();
    const report = lab.read('vm',job.id);
    assert.equal(report.outcome,'Command completed');
    assert.equal(report.review.result.decision,expected);
  }
});
