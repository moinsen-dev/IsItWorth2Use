import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openStore } from '../src/store.js';
import { applyNeed, needFor, preparePreference } from '../src/need.js';
import { currentAssessment } from '../public/need-options.js';
import { assess } from '../src/assess.js';

test('Only an executed, quoted check of the stated task can support a recommendation', async () => {
  const job = {
    url: 'https://github.com/team/game',
    profile: { projects: [] },
    trial: { state: 'bestanden', log: 'Both clients saw round 3. 33 passed' },
  };
  const answer = {
    ...verdict(),
    category: 'Games',
    tags: [],
    ratingGap: null,
    engineeringReview: { quality: 'x', security: 'x', outlook: 'x' },
    limits: [],
    next: 'Retest?',
  };
  job.need = { mode: 'unknown' };
  const exploratory = await assess(job, {}, async (_, format) => {
    assert.equal(format.safeParse(answer).success, false);
    return format.parse({ ...answer, rating: { setup: 3, reliability: 4, evidence: 'A fresh run.' } });
  });
  assert.equal(applyNeed(exploratory, job.need).rating, null);
  job.need = { mode: 'confirmed', text: 'Do both clients see the same round?' };
  for (const [quote, outcome, expected] of [
    ['33 passed', 'resolved', 'Offen'],
    ['Invented support', 'resolved', 'Offen'],
    ['Both clients saw round 3', 'resolved', 'Ausprobieren'],
    ['Both clients saw round 3', 'persists', 'Zurückstellen'],
  ]) {
    const result = await assess(job, {}, async (_, format, prompt) => {
      assert.ok(prompt.includes(job.need.text));
      return format.parse({
        ...answer,
        needCheck: { outcome, quote, source: 'trial', explanation: 'Round check.' },
      });
    });
    assert.equal(result.verdict, expected);
    if (expected === 'Offen') assert.equal(result.rating, null);
  }
});

async function setup(t) {
  const home = await mkdtemp(join(tmpdir(), 'worth-needs-'));
  const store = openStore(home);
  t.after(async () => {
    store.close();
    await rm(home, { recursive: true, force: true });
  });
  store.setProfile({ interests: 'Games', provider: 'codex', projects: [] });
  const repo = store.library.bookmark({ url: 'Team/Game' });
  const get = () => store.library.repository(repo.id);
  const set = (data) => store.archive.setNeed(repo.id, data);
  return { home, store, repo, get, set };
}
const verdict = () => ({
  verdict: 'Ausprobieren',
  summary: 'Tested',
  projects: [],
  rating: { task: 4, reliability: 4, setup: 4, evidence: 'Two runs.' },
});

test('An AI idea cannot earn a personal recommendation. Technical evidence survives.', () => {
  for (const mode of ['unknown', 'watch', 'pass', 'archive']) {
    const checked = applyNeed(verdict(), { mode });
    assert.equal(checked.rating, null);
    assert.notEqual(checked.verdict, 'Ausprobieren');
    assert.equal(checked.technicalRating.reliability, 4);
    assert.equal(checked.technicalRating.setup, 4);
    assert.ok(checked.ratingGap);
  }
  assert.equal(applyNeed(verdict(), { mode: 'confirmed', text: 'real task' }).rating.task, 4);
});

test('Only an expressly linked unanswered question confirms a need. A change cannot repurpose an earlier score.', async (t) => {
  const { store, repo, get, set } = await setup(t);
  const projectId = store.library.addProject({ name: 'Game', question: 'Can I compare ranks?' }).id;
  const questionId = store.library.projectQuestions()[0].id;
  store.library.bookmark({ url: repo.url, projectId });
  assert.equal(get().need.mode, 'unknown');
  store.library.bookmark({ url: repo.url, projectId, questionId });
  const job = store.start(repo.url);
  assert.equal(job.need.text, 'Can I compare ranks?');
  store.save({ ...job, status: 'fertig', trial: { state: 'bestanden' }, assessment: verdict() }, null);
  assert.ok(currentAssessment(get()));
  store.library.answerQuestion(questionId, 'Done');
  assert.equal(get().need.mode, 'unknown');
  assert.ok(!currentAssessment(get()));
  const updated = set({ mode: 'confirmed', text: 'Can I restore a lost save?' });
  assert.ok(!currentAssessment(updated));
  assert.equal(store.get(job.id).need.text, 'Can I compare ranks?');
});

test('Archiving remembers the reason, preserves files and requires the current decision for an explicit retest', async (t) => {
  const { home, store, repo, get, set } = await setup(t);
  const job = store.start(repo.url);
  store.save({ ...job, status: 'fertig', assessment: verdict() }, null);
  const dir = join(home, 'proben', job.id, 'repo');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'test'), 'kept');
  const before = store.get(job.id);
  set({ mode: 'pass', reason: 'none', note: 'No need for feedback' });
  assert.throws(() => store.start('https://github.com/TEAM/GAME.git'), { status: 409 });
  const result = set({ mode: 'archive', reason: 'none', note: 'No need for feedback' });
  assert.equal(result.archived.runId, job.id);
  assert.equal(result.archived.reason, 'No current need · No need for feedback');
  assert.ok(result.archived.result.keptFiles);
  assert.equal(await readFile(join(dir, 'test'), 'utf8'), 'kept');
  assert.deepEqual(store.get(job.id), before);
  assert.throws(() => store.start(repo.url), { status: 409 });
  assert.throws(() => set({ mode: 'clear' }), { status: 409 });
  assert.equal(get().history.length, 1);
  const again = store.start(repo.url, 'en', result.archived.id);
  assert.equal(again.revisit.decisionId, result.archived.id);
  store.save({ ...again, status: 'abgebrochen' }, null);
  store.archive.restore(repo.id);
  assert.equal(get().need.mode, 'pass');
  assert.throws(() => store.start(repo.url, 'en', result.archived.id), { status: 409 });
});

test('A new matching question can trigger review, never a silent re-test or confirmation', async (t) => {
  const { repo, get, set, store } = await setup(t);
  const id = store.library.addProject({ name: 'Simulation', question: 'Could Game help here?' }).id;
  set({ mode: 'archive', reason: 'none' });
  assert.equal(get().need.signal, null);
  store.library.addQuestion(id, 'How should we store audio?');
  assert.equal(get().need.signal, null);
  const q = store.library.addQuestion(id, 'Would Game improve this?');
  assert.equal(get().need.signal.questionId, q.id);
  assert.equal(get().need.mode, 'archive');
  assert.equal(store.list().length, 0);
  store.library.answerQuestion(q.id, 'Done');
  assert.equal(get().need.signal, null);
  assert.ok(get().archived);
  assert.equal(get().id, repo.id);
});

test('Watch rules ignore earlier releases and unrelated changes and never initiate trials', async (t) => {
  const { get, set, store, repo } = await setup(t);
  set({ mode: 'watch', condition: 'integration', keyword: 'Discord' });
  const save = (title, offset) =>
    store.library.saveSnapshot(repo.id, {
      baselineId: null,
      checkedAt: new Date().toISOString(),
      releases: [
        { title, published: new Date(Date.parse(get().need.since) + offset).toISOString(), url: repo.url },
      ],
    });
  save('New Discord integration', -1);
  assert.equal(get().need.signal, null);
  save('New Slack integration', 500);
  assert.equal(get().need.signal, null);
  save('Fix Discord typo', 500);
  assert.equal(get().need.signal, null);
  save('New Discord integration', 500);
  assert.equal(get().need.signal.title, 'New Discord integration');
  assert.throws(() => store.start(repo.url), { status: 409 });
  assert.equal(store.list().length, 0);
  set({ mode: 'clear' });
  assert.equal(get().need.mode, 'unknown');
  assert.throws(() => set({ mode: 'confirmed', text: '  ' }));
  assert.throws(() => set({ mode: 'archive', reason: 'other' }));
});

test('Saving a URL with a need persists the same context as starting directly and keeps the archive intact', async (t) => {
  const { store, repo, set, get } = await setup(t);
  store.library.bookmark({ url: repo.url, needText: 'Compare standings' });
  assert.equal(get().need.text, 'Compare standings');
  const trial = store.start(repo.url, 'en', undefined, [], null, null, {
    needText: 'Read standings offline',
  });
  assert.equal(trial.need.text, 'Read standings offline');
  assert.equal(get().need.text, trial.need.text);
  assert.throws(() => set({ mode: 'archive', reason: 'none' }), { status: 409 });
  store.save({ ...trial, status: 'abgebrochen' }, null);
  set({ mode: 'archive', reason: 'none' });
  assert.throws(() => store.library.bookmark({ url: repo.url, needText: 'Overwrite' }), { status: 409 });
  assert.equal(get().archived.reason, 'No current need');
});

test('Archive and active monitoring use the same signals, and a manual rule cannot fire', () => {
  const item = { date: '2099-01-01', title: 'Ship a single binary', url: 'https://github.com/a/b' };
  const repo = { url: item.url, archived: { result: {} }, archiveScan: { snapshot: { evidence: [item] } } };
  for (const [reason, expected] of [
    ['complex', true],
    ['solved', false],
    ['workflow', false],
    ['unclear', false],
  ]) {
    repo.archived.result.rule = preparePreference({ mode: 'archive', reason }, []);
    assert.equal(!!needFor(repo, null, []).signal, expected);
  }
});
