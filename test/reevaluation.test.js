import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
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

function neonLab(t) {
  const fixture = lab(t);
  const { store } = fixture;
  const projectId = store.library.addProject({ name: 'neon_coil' }).id;
  const url = 'https://github.com/heroiclabs/nakama';
  const parent = store.start(url);
  store.save({ ...parent, status: 'fertig' }, null);
  const job = store.start(url);
  delete job.need;
  const rows = [
    { rank: 1, name: 'Alpha', score: 1 },
    { rank: 2, name: 'Beta', score: 1 },
  ];
  job.status = 'fertig';
  job.followup = {
    kind: 'neon-season',
    projectId,
    parentId: parent.id,
    question: 'Compare practice standings.',
  };
  job.trial = {
    state: 'bestanden',
    log: 'Independent Nakama reads checked for season, match, owners, ranks and points: match.',
    season: {
      outcome: 'match',
      season: '2026-pilot',
      board: 'neon_practice_2026-pilot',
      matchId: 'one',
      clients: ['Alpha', 'Beta'],
      views: [rows, structuredClone(rows)],
    },
  };
  job.assessment = {
    verdict: 'Ausprobieren',
    summary: 'Practice only',
    projects: [{ name: 'neon_coil', reason: 'Trial completed.' }],
    rating: { task: 5, reliability: 4, setup: 4, evidence: 'Both practice boards matched.' },
  };
  store.save(job, null);
  const id = store.get(job.id).repositoryId;
  return {
    ...fixture,
    job,
    id,
    projectId,
    confirm: () => fixture.set(id, { mode: 'tested', runId: job.id }),
  };
}

test('Confirmed practice need reuses the audited rankings and keeps the bot-filled league duel separate', (t) => {
  const { get, preview, confirm, store, job, id, projectId, apply } = neonLab(t);
  assert.equal(get(id).need.mode, 'unknown');
  assert.match(preview(id)[0].skip, /Use tested need/);
  const original = store.get(job.id);
  confirm();
  assert.equal(get(id).need.testedRunId, job.id);
  assert.equal(get(id).links[0].projectId, projectId);
  const [prior] = preview(id);
  const league = store.start(job.url);
  league.status = 'fertig';
  league.followup = { kind: 'neon-official', parentId: job.id, projectId };
  league.trial = {
    state: 'fehlgeschlagen',
    official: { humans: 2, bots: 2, rated: false, views: [[], []], outcome: 'bots' },
  };
  store.save(league, null);
  assert.throws(() => apply(prior), { status: 409 });
  const [proposal] = preview(id);
  assert.equal(proposal.runId, job.id);
  assert.equal(proposal.after.scoring.total, 90);
  assert.match(proposal.reason, /Alpha at rank 1.*Beta at rank 2/);
  assert.equal(proposal.related.runId, league.id);
  assert.equal(proposal.related.rated, false);
  assert.equal(proposal.related.empty, true);
  apply(proposal);
  assert.equal(get(id).reviews[0].related.bots, 2);
  assert.equal(get(id).reviewStatus, 'current');
  assert.deepEqual(store.get(job.id), original);
  store.library.unlink(id, { projectId });
  assert.equal(get(id).need.mode, 'unknown');
});

test('A bot-free comparison updates the current league finding while preserving the applied practice review', (t) => {
  const { get, preview, confirm, store, job, id, apply } = neonLab(t);
  confirm();
  const original = store.startFollowup(job.id, 'en', randomUUID()).job;
  original.status = 'fertig';
  original.trial = {
    projectRevision: 'a'.repeat(40),
    state: 'fehlgeschlagen',
    official: { humans: 2, bots: 2, rated: false, views: [[], []], outcome: 'bots' },
  };
  store.save(original, null);
  apply(preview(id)[0]);
  const review = get(id).reviews[0];
  const duel = store.startFollowup(original.id, 'en', randomUUID()).job;
  duel.status = 'fertig';
  duel.trial = {
    state: 'fehlgeschlagen',
    official: { humans: 2, bots: 0, rated: false, views: [[], []], outcome: 'unrated' },
  };
  store.save(duel, null);
  const saved = get(id);
  assert.equal(saved.leagueFinding.runId, duel.id);
  assert.equal(saved.leagueFinding.comparison, true);
  assert.equal(saved.leagueFinding.bots, 0);
  assert.equal(saved.insight.scoring.total, 90);
  assert.equal(saved.reviewStatus, 'current');
  assert.equal(review.related.bots, 2);
  assert.deepEqual(saved.reviews, [review]);
});

test('A suggestion, unrelated task, malformed standings or a missing log cannot confirm a project trial', (t) => {
  const { store, job, confirm, get, id, set, preview } = neonLab(t);
  for (const change of [
    (j) => delete j.followup,
    (j) => (j.followup.parentId = 'unrelated'),
    (j) => (j.followup.projectId = 'wrong'),
    (j) => (j.profile.projects = []),
    (j) => (j.example = true),
    (j) => (j.trial.log = '99 passed'),
    (j) => (j.trial.season.views = [[], []]),
    (j) => j.trial.season.views[1][0].score++,
    (j) => (j.trial.season.clients = ['Alpha', 'Alpha']),
    (j) => (j.trial.season.board = 'official'),
    (j) => (j.need = { mode: 'confirmed', text: 'A different user task' }),
  ]) {
    const copy = structuredClone(job);
    change(copy);
    store.save(copy, null);
    assert.ok(!get(id).testedNeed);
    assert.throws(confirm, { status: 409 });
    assert.equal(get(id).links.length, 0);
  }
  store.save(job, null);
  set(id, { mode: 'pass', reason: 'workflow' });
  assert.throws(confirm, { status: 409 });
  assert.equal(preview(id)[0].after.verdict, 'Zurückstellen');
  set(id, { mode: 'confirmed', text: 'Can we play an official match without bots?' });
  assert.equal(preview(id)[0].after.rating, null);
});

test('A pinned project follow-up carries its exact question and needs a matching log entry', (t) => {
  const { store, preview, get, set } = lab(t);
  const projectId = store.library.addProject({ name: 'Arena' }).id;
  const url = 'https://github.com/team/adapter';
  const parent = store.start(url, 'en', undefined, [projectId]);
  const question = 'Can both clients resume the session?';
  store.save({ ...parent, status: 'fertig', assessment: { next: question, verdict: 'Offen' } }, null);
  const { job } = store.startFollowup(parent.id, 'en', crypto.randomUUID());
  const id = store.get(job.id).repositoryId;
  assert.equal(job.followup.projectId, projectId);
  const check = {
    source: 'trial',
    outcome: 'resolved',
    quote: 'Both clients reconnected',
    explanation: 'Both resumed play.',
  };
  job.status = 'fertig';
  job.trial = { state: 'bestanden', log: '1 passed' };
  job.assessment = scoreAssessment(
    {
      verdict: 'Offen',
      followupCheck: check,
      rating: { setup: 3, reliability: 4, evidence: 'Repeated reads.' },
    },
    job.need,
  );
  store.save(job, null);
  assert.ok(!get(id).testedNeed);
  job.trial.log = check.quote;
  store.save(job, null);
  assert.equal(get(id).testedNeed.text, question);
  set(id, { mode: 'tested', runId: job.id });
  const [proposal] = preview(id);
  assert.equal(proposal.after.rating, null);
  assert.match(proposal.reason, /did not record a task-fit rating/);
  assert.equal(proposal.after.findingQuote, check.quote);
});
