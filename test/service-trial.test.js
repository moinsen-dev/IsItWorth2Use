import test from 'node:test';
import assert from 'node:assert/strict';
import { planVmUseCase } from '../src/service-plan.js';
import { compareService, runServiceTrial } from '../src/service-trial.js';
import { reportEvidence } from '../src/report-advisor.js';
import { useCaseView } from '../public/use-case.js';

const url = 'https://github.com/hindsightai/hindsight';
const facts = {
  example: { question: 'Wo liegen die Segel?', fact: 'Die Segel lagern in Fach @value.' },
  control: { question: 'Wie heißt der Kurs?', fact: 'Der Kurs heißt @value.' },
};
const docs = { README: 'Hindsight™ is an agent memory system. retain / recall / reflect' };
const memory = (request = async () => facts) => planVmUseCase({}, new Set(['hindsight-api-slim/pyproject.toml']),
  { url, docs }, '', new AbortController().signal, request);
const web = { type: 'browser', page: '/', field: '#task', submit: 'button', result: 'ul > li',
  example: 'Water roses', control: 'Buy tomatoes' };
const api = { type: 'api', ready: '/health', write: '/notes', writeBody: '{"key":"@query","text":"@fact"}',
  read: '/notes?key=@query', readBody: '', result: 'items.0.text', ...facts };
function choose(workflow, override = {}) {
  const sources = { README: 'Save notes in a notebook.', 'main.py': 'app = FastAPI()', 'index.html': '<form>' };
  return planVmUseCase({}, new Set([...Object.keys(sources), 'requirements.txt']), { docs: sources },
    '', new AbortController().signal, async () => ({ plan: { entry: workflow.type === 'browser' ? 'index.html' : 'main.py',
      source: 'README', task: 'Persist two notes', quote: sources.README, reason: 'Persistence', workflow, ...override } }));
}

test('Hindsight selects the nested service with a fresh bank, hidden codes and a labeled offline fallback', async () => {
  const plan = await memory();
  const fallback = await memory(async () => { throw Error('unavailable'); });
  assert.equal(plan.method, 'hindsight');
  assert.equal(fallback.fallback, true);
  assert.notEqual(fallback.route.bank, plan.route.bank);
  for (const sample of [plan.example, plan.control]) {
    assert.ok(sample.stored.includes(sample.expected));
    assert.ok(!sample.input.includes(sample.expected));
  }
  assert.notEqual(plan.example.expected, plan.control.expected);
  assert.match(useCaseView(fallback), /Built-in memory check/);
});

test('service plans require a tracked entry, cited source, local paths and distinct controls', async () => {
  assert.equal((await choose(api)).runtime, 'requirements');
  assert.equal((await choose(web)).runtime, 'static');
  for (const proposal of [
    choose(api, { quote: 'An invented quote' }), choose(api, { entry: 'bad.py' }),
    choose({ ...api, read: 'https://outside.test/?q=@query' }), choose({ ...api, control: api.example }),
    choose({ ...api, result: 'items.1.text' }), choose({ ...api, read: '/notes' }),
    choose({ ...web, page: '//other-site' }), choose({ ...web, field: 'a >> xpath=//' }),
  ]) assert.equal((await proposal).state, 'open');
});

test('missing, swapped, constant and mixed first hits never verify the promise', async () => {
  const plan = await memory(), { example: a, control: b } = plan;
  for (const [after, count] of [[[null, null], 0], [[b.stored,a.stored], 0],
    [[a.stored,a.stored], 1], [[a.stored + b.stored,b.stored], 1]]) {
    const observed = compareService(plan, [null,null], after);
    assert.equal(observed.matches, count);
    assert.equal(reportEvidence('vm', { steps: [], useCase: observed }).outcome, 'Output mismatch');
  }
  assert.equal(compareService(plan, [a.stored,null], [a.stored,b.stored]).state, 'open');
  assert.throws(() => compareService(plan, [null,null], [a.stored]), /Incomplete/);
});

test('browser persistence needs two distinct visible rows after reload and no prior match', async () => {
  const plan = await choose(web);
  const rows = [plan.example.input, plan.control.input];
  assert.equal(compareService(plan, [], rows).state, 'verified');
  assert.equal(compareService(plan, rows, rows).state, 'open');
  assert.equal(compareService(plan, [], [rows.join(' ')]).matches, 0);
  assert.equal(compareService(plan, [], []).matches, 0);
  assert.match(useCaseView(compareService(plan, [], rows)), /after reload/);
});

test('form and API transformations compare both predictions outside the guest', async () => {
  const inputs = { example: { input: '2', expected: '4' }, control: { input: '7', expected: '14' } };
  for (const target of [
    { ...web, type: 'form', ...inputs },
    { type: 'query', ready: '/', read: '/double?number=@query', readBody: '', result: 'number', ...inputs },
  ]) {
    const plan = await choose(target);
    assert.equal(plan.method, target.type);
    const result = await runServiceTrial(plan, {
      shell: [], inRepo: command => [command], save: () => {},
      async step(label, args) {
        if (label === 'Wait for service') return 'true';
        if (label === 'Read two results') {
          assert.deepEqual(JSON.parse(args.at(-1)).samples, [{input:'2'},{input:'7'}]);
          return '["4","14"]';
        }
      },
    });
    assert.equal(result.state, 'verified');
    assert.equal(compareService(plan, [], ['4','4']).state, 'mismatch');
    assert.throws(() => compareService(plan, [], ['4',null]), /unreadable/);
    assert.equal((await choose({ ...target, control: inputs.example })).state, 'open');
  }
});

test('the client probes without answers before and after a real stop and new service invocation', async () => {
  const plan = await memory();
  const calls = [];
  const result = await runServiceTrial(plan, {
    shell: [], inRepo: command => [command], save: changes => Object.assign(plan, changes),
    async step(label, args) {
      calls.push(label);
      if (args.includes('systemd-run')) {
        assert.ok(args.includes('--uid=trial'));
        assert.ok(args.includes('127.0.0.1'));
        assert.ok(args.includes('--setenv=HINDSIGHT_API_LLM_PROVIDER=none'));
      }
      if (!args.includes('-I')) return;
      const action = args.at(-2);
      assert.ok(args.includes('browser'));
      if (action !== 'write') assert.ok(!args.at(-1).includes('LAB-'));
      if (action === 'ready') return 'true';
      if (action === 'before') return '[null,null]';
      if (action === 'write') {
        assert.equal(plan.baseline, true);
        return '[true,true]';
      }
      assert.equal(plan.restarted, true);
      assert.equal(plan.writes, 2);
      return JSON.stringify([plan.example.stored, plan.control.stored]);
    },
  });
  assert.deepEqual(calls.slice(-6), ['Stop service','Restart service','Wait for service','Check first results','Stop service','Release test network rules']);
  assert.equal(result.state, 'verified');
  assert.equal(reportEvidence('vm', { steps: [], useCase: result }).outcome, 'Use case verified');
  const html = useCaseView(result).replaceAll(/<\/?samp>/g, '');
  for (const value of ['First hit after restart', result.example.input, result.example.stored, result.control.expected])
    assert.ok(html.includes(value));
});

test('a populated baseline stops the test before writing anything', async () => {
  const plan = await choose(api);
  const calls = [];
  await assert.rejects(runServiceTrial(plan, {
    shell: [], inRepo: command => [command], save: () => {},
    async step(label) {
      calls.push(label);
      return label === 'Wait for service' ? 'true' : '["old",null]';
    },
  }), /initial lookup/);
  assert.ok(!calls.includes('Store two facts'));
});
