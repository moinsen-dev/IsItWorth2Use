import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openStore } from '../src/store.js';
import { scoreAssessment } from '../src/reevaluation.js';
import { breakdown, currentRules } from '../public/scoring.js';

function lab(t) {
  const home = mkdtempSync(join(tmpdir(), 'worth-review-'));
  const store = openStore(home);
  t.after(() => {
    store.close();
    rmSync(home, { recursive: true, force: true });
  });
  store.setProfile({ interests: 'Games', projects: [], provider: 'codex' });
  const { library } = store;
  function report(name, needText) {
    const repo = library.bookmark({ url: 'team/' + name, needText });
    const job = store.start(repo.url);
    job.status = 'fertig';
    job.trial = { state: 'bestanden', log: 'Both clients saw the same ranks.', scope: 'Practice league' };
    job.assessment = {
      verdict: 'Ausprobieren',
      rating: { task: 5, reliability: 4, setup: 4, evidence: 'Two reads.' },
      summary: 'Practice standings',
      tags: [],
    };
    if (needText)
      job.assessment.needCheck = {
        source: 'trial',
        outcome: 'resolved',
        quote: job.trial.log,
        explanation: 'The reads agreed.',
      };
    else delete job.need;
    store.save(job, null);
    return { id: repo.id, job };
  }
  const preview = (repositoryId) => library.previewReevaluation({ repositoryId });
  const apply = (...items) =>
    library.applyReevaluation({ selections: items.map(({ id, token }) => ({ id, token })) });
  return { store, report, preview, apply, get: library.repository, set: store.archive.setNeed };
}

test('Preview is read-only. Adoption preserves the original trial and records a separate assessment', (t) => {
  const { store, report, get, preview, apply, set } = lab(t);
  const { id, job } = report('feedback');
  set(id, { mode: 'pass', reason: 'none', note: 'No team needs triage.' });
  const original = store.get(job.id);
  const initial = get(id);
  const [item] = preview(id);
  assert.equal(breakdown(item.before).total, 90);
  assert.equal(item.after.rating, null);
  assert.equal(item.after.verdict, 'Zurückstellen');
  assert.equal(item.after.technicalRating.setup, 4);
  assert.match(item.reason, /No team needs triage/);
  assert.deepEqual(initial, get(id));
  assert.deepEqual(preview(), [item]);
  assert.deepEqual(apply(item), { applied: 1 });
  const applied = get(id);
  assert.deepEqual(applied.reviews[0].before, item.before);
  assert.deepEqual(applied.reviews[0].after, item.after);
  assert.equal(applied.insight.rating, null);
  assert.equal(applied.reviewStatus, 'current');
  assert.match(preview(id)[0].skip, /up to date/);
  assert.deepEqual(applied.need, initial.need);
  assert.deepEqual(applied.history, initial.history);
  assert.deepEqual(original, store.get(job.id));
  assert.throws(() => apply(item), { status: 409 });
  assert.equal(get(id).reviews.length, 1);
});

test('Selective and batch adoption reject stale decisions, duplicate ids and new reports atomically', (t) => {
  const { report, preview, apply, get, set, store } = lab(t);
  const a = report('one'),
    b = report('two'),
    c = report('three');
  const [first, second, third] = preview();
  assert.throws(() => apply(first, first), { status: 409 });
  assert.throws(
    () => apply(),
    (e) => e.issues[0].code === 'too_small' && e.issues[0].minimum === 1,
  );
  assert.throws(() =>
    store.library.applyReevaluation({ selections: [{ ...first, after: { rating: { task: 5 } } }] }),
  );
  set(a.id, { mode: 'watch', condition: 'examples' });
  assert.throws(() => apply(first, second, third), { status: 409 });
  assert.equal(get(c.id).reviews.length, 0);
  assert.equal(get(b.id).reviews.length, 0);
  assert.equal(apply(first).applied, 1);
  const pending = preview().filter((x) => x.token);
  assert.equal(pending.length, 2);
  assert.match(pending[1].reason, /example/);
  assert.equal(apply(...pending).applied, 2);
  assert.ok(preview().every((x) => x.skip));
  set(a.id, { mode: 'confirmed', text: 'Compare player ranks' });
  const [stale] = preview(a.id);
  assert.equal(stale.after.rating, null);
  assert.match(stale.reason, /Compare player ranks/);
  const fresh = report('one', 'Compare player ranks');
  assert.throws(() => apply(stale), { status: 409 });
  assert.equal(get(a.id).insight.runId, fresh.job.id);
  assert.equal(get(a.id).insight.rating.task, 5);
  assert.equal(get(a.id).reviews.length, 1);
});

test('An old scale is frozen. Only a quoted result for the same need can recover a personal score', (t) => {
  const { store, report, preview, apply, get, set } = lab(t);
  const text = 'Show the same ranks';
  const { job, id } = report('ranks', text);
  job.assessment.scoring = { version: 1, weights: { task: 20, reliability: 40, setup: 40 } };
  store.save(job, null);
  const [change] = preview(id);
  assert.equal(breakdown(change.before).total, 84);
  assert.equal(breakdown(change.after).total, 90);
  assert.equal(change.after.scoring.version, currentRules.version);
  apply(change);
  set(id, { mode: 'confirmed', text: 'Ranked match without bots' });
  assert.equal(get(id).reviewStatus, 'decision');
  const [other] = preview(id);
  assert.equal(other.after.rating, null);
  assert.equal(other.after.verdict, 'Offen');
  apply(other);
  set(id, { mode: 'confirmed', text });
  const [restored] = preview(id);
  assert.equal(restored.before.rating, null);
  assert.equal(breakdown(restored.after).total, 90);
  apply(restored);
  assert.equal(get(id).reviews.length, 3);
  assert.equal(breakdown(store.get(job.id).assessment).total, 84);
  const bad = report('unproven', text);
  bad.job.assessment.needCheck.quote = 'A line not in the log.';
  store.save(bad.job, null);
  assert.equal(preview(bad.id)[0].after.rating, null);
});

test('Unscored, example and running trials explain gaps. Archives stay out and newer unassessed runs do not replace evidence', (t) => {
  const { store, report, preview, apply, set, get } = lab(t);
  const empty = store.library.bookmark({ url: 'team/empty' });
  const example = report('example');
  store.save({ ...example.job, example: true }, null);
  const missing = report('missing');
  store.save({ ...missing.job, trial: { state: 'ungeprüft' } }, null);
  const archived = report('archived');
  const [pending] = preview(archived.id);
  set(archived.id, { mode: 'archive', reason: 'none' });
  assert.throws(() => apply(pending), { status: 409 });
  assert.ok(!preview().some((x) => x.id === archived.id));
  assert.match(preview(empty.id)[0].skip, /Run a trial/);
  assert.match(preview(example.id)[0].skip, /Example/);
  assert.match(preview(missing.id)[0].skip, /No completed/);
  const { id, job } = report('practice');
  const next = store.start(job.url);
  assert.match(preview(id)[0].skip, /running/);
  store.save({ ...next, status: 'teilweise' }, null);
  const [item] = preview(id);
  assert.equal(item.runId, job.id);
  assert.equal(item.after.verdict, 'Offen');
  assert.equal(item.after.rating, null);
  assert.equal(item.after.technicalRating.reliability, 4);
  assert.equal(get(id).history[0].id, next.id);
});

test('Fresh assessments record current rules and do not need an immediate review', (t) => {
  const { store, report, preview, get } = lab(t);
  const { id, job } = report('fresh', 'Show the same ranks');
  job.assessment = scoreAssessment(job.assessment, job.need);
  store.save(job, null);
  assert.equal(get(id).reviewStatus, 'current');
  assert.ok(preview(id)[0].skip);
  assert.equal(breakdown(get(id).insight).total, 90);
});
