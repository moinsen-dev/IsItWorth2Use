import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { run } from '../src/process.js';
import { invocation, planUseCase, verifyUseCase } from '../src/use-case.js';
import { checkedReason, assess } from '../src/assess.js';
import { reportEvidence } from '../src/report-advisor.js';
import { useCaseView } from '../public/use-case.js';
import { reportFields } from '../public/trial-evidence.js';
import { repositoryContext } from '../src/mcp-library.js';
import { openStore } from '../src/store.js';

const claim = 'Convert lines of fruit names to uppercase.';
const evidence = { docs: { 'README.md': claim }, excerpts: {} };
const profile = { provider:'codex', projects:[], interests:'Small tools' };
const selected = {
  source:'README.md', quote:claim, task:'Make uppercase fruit labels', limit:'Two ASCII names only.',
  method:'node-cli', entry:'tools/convert.js', symbol:'', args:['@file', '@output'], format:'text',
  example:{input:'apple',expected:'APPLE'}, control:{input:'pear',expected:'PEAR'},
};
const files = new Set([selected.entry, 'label.py', 'index.js']);
const choose = (plan = selected) => planUseCase(profile, files, evidence, 'Prepare a label', undefined,
  async (_profile, schema, prompt) => {
    assert.match(prompt, /Prepare a label/);
    return schema.parse({reason:'Exercise the documented converter.',plan});
  });
const respond = stdout => ({code:0, stdout, stderr:''});

test('plan before execution, bind claim to source and reject untrusted or non-discriminating proposals', async () => {
  const plan = await choose();
  assert.equal(plan.state,'planned');
  assert.equal((await choose(null)).state,'open');
  for (const patch of [
    {source:'missing'}, {quote:'Different quote'}, {entry:'../convert.js'}, {entry:'label.py'},
    {args:['@file','@input']}, {args:['$(echo bad)']}, {args:['@input;echo']}, {args:['--help']},
    {example:{input:'a',expected:'a'},control:{input:'b',expected:'b'}},
    {control:selected.example}, {control:{input:'pear',expected:'APPLE'}},
    {method:'node-function', symbol:'constructor',args:[]}, {format:'json'},
  ]) assert.equal((await choose({...selected,...patch})).state,'open');
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(planUseCase(profile, files, evidence, '',controller.signal, async () => {throw Error()}),/abort/i);
});

test('the file adapter runs an actual converter with separate data, without exposing expected values',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'worth-use-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  // This is a fixed test fixture. Real checkouts run only in the lab sandboxes.
  await writeFile(join(dir,'index.js'),
    'const fs=require("node:fs");fs.writeFileSync(process.argv[3],fs.readFileSync(process.argv[2],"utf8").toUpperCase())');
  const plan=await choose({...selected,entry:'index.js',example:{input:'$name "x" & value',expected:'$NAME "X" & VALUE'}});
  const result=await verifyUseCase(plan, input=>{
    const [executable,...args]=invocation(plan,input);
    assert.ok(!args.join(' ').includes(plan.example.expected));
    return run(executable,args,{cwd:dir});
  });
  assert.equal(result.state,'verified');
  assert.equal(result.matches,2);
  assert.equal(plan.state,'planned');
  assert.equal(result.checks[1].actual,'PEAR');
  assert.ok(reportFields({useCase:result}).includes(plan.task));
});

test('two distinct calls verify JS and Python exports using structural JSON equality',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'worth-exports-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await writeFile(join(dir,'index.js'),'exports.label = name => ({label:name.toUpperCase(),ok:true})');
  await writeFile(join(dir,'label.py'),'def label(name): return dict(label=name.upper(),ok=True)');
  for (const [method,entry] of [['node-function','index.js'],['python-function','label.py']]) {
    const plan=await choose({...selected,method,entry,symbol:'label',args:[],format:'json',
      example:{input:'["apple"]',expected:'{"ok":true,"label":"APPLE"}'},
      control:{input:'["pear"]',expected:'{"ok":true,"label":"PEAR"}'}});
    const result=await verifyUseCase(plan, input=>{
      const [executable,...args]=invocation(plan,input,true);
      return run(executable,args,{cwd:dir});
    });
    assert.equal(result.state,'verified',JSON.stringify(result));
  }
});

test('exit zero alone, an echo, a constant result, missing data or a timeout cannot verify a claim',async ()=>{
  const plan=await choose();
  for (const [execute,state,count] of [
    [input=>respond(input),'mismatch',0],
    [()=>respond('APPLE'),'mismatch',1],
    [()=>respond(''),'open',0],
    [input=>({...respond(input.toUpperCase()),truncated:true}),'open',0],
    [()=>({code:78,stderr:'Import failed'}),'open',0],
    [()=>({code:0,timedOut:true}),'open',0],
    [()=>{throw Error('offline')},'open',0],
  ]){
    const result=await verifyUseCase(plan,execute);
    assert.equal(result.state,state);
    assert.equal(result.matches,count);
  }
  const abort = new AbortController();
  await assert.rejects(verifyUseCase(plan,()=>{abort.abort();return respond('APPLE')},abort.signal),/abort/i);
  const unreadable=await verifyUseCase({...plan,format:'json'},()=>respond('not JSON'));
  assert.equal(unreadable.state,'open');
  const html=useCaseView({...unreadable,quote:'<script>bad()</script>'});
  assert.doesNotMatch(html,/<script>/);
  assert.match(html,/&lt;script&gt;/);
});

test('a provider cannot turn a contradicted output into a personal recommendation',async()=>{
  const useCase=await verifyUseCase(await choose(),()=>respond('WRONG'));
  const quote='0/2 correct first hits';
  const trial={state:'bestanden', log:quote};
  const needCheck={outcome:'resolved', source:'trial', quote, explanation:'Success'};
  assert.equal(checkedReason(needCheck,trial).outcome,'inconclusive');
  const result=await assess({url:'https://github.com/example/tool',profile,useCase,trial,need:{mode:'confirmed',text:'Prepare labels'}},
    evidence,async()=>({verdict:'Ausprobieren',projects:[],rating:{task:5},needCheck,benefitObservation:needCheck}));
  assert.equal(result.rating,null);
  assert.equal(result.verdict,'Offen');
  assert.equal(result.benefitObservation,null);
  const vm=reportEvidence('vm',{steps:[],followups:[{state:'complete',criterion:'2/2',code:0,output:quote}]});
  assert.equal(vm.outcome,'Command completed');
  assert.equal(reportEvidence('vm',{steps:[],useCase}).outcome,'Output mismatch');
});

test('saved use cases remain available in the workbench, CLI data and MCP history without a score',async t=>{
  const home=await mkdtemp(join(tmpdir(),'worth-history-'));
  const store=openStore(home);
  t.after(async()=>{store.close();await rm(home,{recursive:true,force:true})});
  store.setProfile(profile);
  const job=store.start('sample/labels');
  job.useCase=await verifyUseCase(await choose(),input=>respond(input.toUpperCase()));
  store.save({...job,status:'teilweise',finished:new Date().toISOString()},null);
  const space=store.workspace(), repo=space.repositories[0];
  assert.equal(repo.history[0].useCase.matches,2);
  assert.deepEqual(store.get(job.id).useCase,job.useCase);
  space.vmTrials=[{id:'other',repoId:'other'}, {id:'vm',repoId:repo.id,useCase:job.useCase,testedAt:'2099-01-01'}];
  const context=repositoryContext(job.url,space,[]);
  assert.deepEqual(context.recentTrials.map(r=>r.id),['vm',job.id]);
  assert.equal(context.recentTrials[0].useCase.task,selected.task);
});
