import test from 'node:test';
import assert from 'node:assert/strict';
import { runnerImage } from '../runner/image.js';
import { requiredImages } from '../src/trial.js';
import { inspectEnvironment, trialEnvironment } from '../src/trial-environment.js';

const ok = { code: 0, stdout: 'available', stderr: '' };
const missing = { code: 1, stdout: '', stderr: 'No such image: test' };

test('Preflight follows the actual checkout recipes, demos and versioned Nakama dependencies', () => {
  const source = { files: new Map([['go.mod', {}], ['examples/client.js', {}]]), evidence: { docs: { 'go.mod': 'go 1.26' } } };
  const job = { url: 'https://github.com/acme/tool', followup: { question: 'Can examples/client.js run?' } };
  assert.deepEqual(requiredImages(source, job), ['golang:1.26-bookworm', runnerImage]);
  assert.deepEqual(requiredImages(source, { url: 'https://github.com/heroiclabs/nakama' }, 'v3.42.0'),
    ['golang:1.26-bookworm', 'registry.heroiclabs.com/heroiclabs/nakama:3.42.0', 'postgres:17-alpine', runnerImage]);
  assert.deepEqual(requiredImages({ files: new Map(), evidence: { docs: {} } }, job), []);
});

test('Offline Docker offers a source-only report without inspecting images or running repository commands', async () => {
  const job = {};
  const calls = [];
  const waiting = Promise.withResolvers();
  const gate = trialEnvironment(() => {
    if (job.environment.state === 'waiting') waiting.resolve(job.environment.token);
  }, new AbortController().signal, async args => { calls.push(args[0]); return missing; });
  const result = gate.check(job, [runnerImage]);
  const token = await waiting.promise;
  assert.equal(job.environment.issue, 'docker');
  assert.throws(() => gate.choose('prepare', token));
  assert.throws(() => gate.choose('sources', 'old'));
  gate.choose('sources', token);
  assert.throws(() => gate.choose('sources', token));
  assert.equal(await result, false);
  assert.deepEqual(calls, ['info']);
  assert.equal(job.environment.state, 'sources');
});

test('Preparation uses only missing recipe images, reports failure and rechecks before resuming the same trial', async () => {
  const job = {};
  const actions = [];
  const present = new Set(['rust:1-bookworm']);
  let failedOnce = false;
  const gate = trialEnvironment(() => {
    if (job.environment.state === 'waiting') {
      const { token, missing: needed, error } = job.environment;
      if (failedOnce) assert.match(error, /offline/);
      assert.deepEqual(needed, [runnerImage, 'golang:1.26-bookworm']);
      queueMicrotask(() => gate.choose('prepare', token));
    }
  }, new AbortController().signal, async args => {
    actions.push(args[0]);
    if (args[0] === 'info') return ok;
    if (args[0] === 'image') return present.has(args.at(-1)) ? ok : missing;
    if (args[0] === 'build') {
      if (!failedOnce) { failedOnce = true; return { ...missing, stderr: 'offline' }; }
      assert.equal(args[2], runnerImage);
      assert.ok(args[3].endsWith('/runner/'));
      present.add(runnerImage);
    } else { assert.deepEqual(args, ['pull', 'golang:1.26-bookworm']); present.add(args[1]); }
    return ok;
  });
  assert.equal(await gate.check(job, ['rust:1-bookworm', runnerImage, runnerImage, 'golang:1.26-bookworm']), true);
  assert.equal(job.environment.state, 'ready');
  assert.equal(actions.filter(v => v === 'info').length, 3);
  assert.equal(actions.filter(v => v === 'pull').length, 1);
});

test('Inspection failures and cancellation cannot accidentally start a trial', async () => {
  const controller = new AbortController();
  const blocked = await inspectEnvironment([runnerImage], controller.signal,
    async args => args[0] === 'info' ? ok : { ...missing, stderr: 'access denied' });
  assert.equal(blocked.issue, 'inspect');
  const job = {};
  const gate = trialEnvironment(() => {
    if (job.environment.state === 'waiting') queueMicrotask(() => controller.abort());
  }, controller.signal, async () => missing);
  await assert.rejects(gate.check(job, [runnerImage]), { name: 'AbortError' });
  assert.throws(() => gate.choose('sources', job.environment.token));
});
