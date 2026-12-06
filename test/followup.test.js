import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/store.js';
import { followupPlan, seasonTrial, officialQuestions, officialVerdict } from '../src/followup.js';
import { requestedTrial } from '../src/trial.js';
import { assessSeason } from '../src/assess.js';
import { seasonReport } from '../public/followup.js';

const url = 'https://github.com/heroiclabs/nakama';
const question =
  'Mit zwei Neon-Coil-Clients prüfen, ob beide nach einer abgeschlossenen Partie dieselbe Rangfolge in der Saisonrangliste sehen.';
const parent = {
  id: randomUUID(),
  url,
  status: 'fertig',
  profile: { projects: [{ name: 'neon_coil', id: randomUUID() }] },
  trial: { scenario: { image: 'registry.heroiclabs.com/heroiclabs/nakama:3.42.0' } },
  assessment: { next: question },
};

test('Folgeprobe verwendet den gespeicherten Auftrag, das ausgewählte Spiel und das geprüfte Release', () => {
  const plan = followupPlan(parent);
  assert.deepEqual(plan, {
    parentId: parent.id,
    question,
    kind: 'neon-season',
    projectId: parent.profile.projects[0].id,
    projectName: 'neon_coil',
    release: '3.42.0',
  });
  const localized = {
    next: 'Do the two clients read the same practice standings?',
    nextRecipe: 'neon-season',
  };
  assert.equal(followupPlan({ ...parent, assessment: localized }).question, localized.next);
  assert.equal(followupPlan({ ...parent, assessment: localized }).kind, 'neon-season');
  assert.equal(followupPlan({ ...parent, profile: { projects: [] } }).kind, 'evidence');
  assert.equal(followupPlan({ ...parent, url: 'https://github.com/example/nakama' }).kind, 'evidence');
  assert.equal(
    followupPlan({ ...parent, assessment: { next: 'Nach einem Reconnect die Saisonrangliste vergleichen.' } })
      .kind,
    'evidence',
  );
  for (const patch of [
    { assessment: { next: ' ' } },
    { example: true },
    { status: 'test' },
    { status: 'abgebrochen' },
  ])
    assert.equal(followupPlan({ ...parent, ...patch }), null);
});
test('Start, doppelte Klicks, eigener Verlauf und späterer Wiederholungsversuch bleiben eindeutig', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'worth-followup-'));
  const store = openStore(dir);
  t.after(async () => {
    store.close();
    await rm(dir, { recursive: true, force: true });
  });
  store.setProfile({
    interests: 'Spiele',
    provider: 'codex',
    projects: [{ name: 'neon_coil' }, { name: 'Anderes Spiel' }],
  });
  const run = store.start(url);
  store.save({ ...run, trial: parent.trial, status: 'fertig', assessment: parent.assessment }, null);
  const original = store.get(run.id);
  store.setProfile({ interests: 'Andere Ziele', provider: 'claude', projects: [] });
  assert.throws(() => store.startFollowup(run.id, 'de', 'kein Schlüssel'), /Startschlüssel/);
  const busy = store.start('https://github.com/example/other');
  assert.throws(() => store.startFollowup(run.id, 'en', randomUUID()), /läuft bereits/);
  store.save({ ...busy, status: 'fertig' }, null);
  const key = randomUUID();
  const first = store.startFollowup(run.id, 'en', key);
  assert.equal(first.started, true);
  assert.deepEqual(
    first.job.profile.projects,
    original.profile.projects.filter((p) => p.name === 'neon_coil'),
  );
  assert.equal(first.job.profile.locale, 'en');
  assert.equal(first.job.profile.provider, 'codex');
  assert.equal(first.job.followup.question, question);
  for (const token of [key, randomUUID()]) {
    const concurrent = store.startFollowup(run.id, 'de', token);
    assert.equal(concurrent.job.id, first.job.id);
    assert.equal(concurrent.started, false);
  }
  store.save({ ...first.job, status: 'fertig' }, null);
  assert.equal(store.startFollowup(run.id, 'de', key).started, false);
  const repeat = store.startFollowup(run.id, 'de', randomUUID());
  assert.equal(repeat.started, true);
  assert.equal(store.startFollowup(run.id, 'en', key).job.id, first.job.id);
  const detail = store.library.repository(original.repositoryId);
  assert.deepEqual(
    detail.history.filter((h) => h.parentId === run.id).map((h) => h.id),
    [repeat.job.id, first.job.id],
  );
  assert.deepEqual(store.get(run.id), original);
  assert.throws(() => store.startFollowup(repeat.job.id, 'de', randomUUID()), /keine startbare/);
});
test('Fehlender lokaler Spielstand lässt die Saisonfrage offen', async () => {
  const trial = await seasonTrial('/unbenutzt', { id: randomUUID() }, undefined);
  assert.equal(trial.state, 'ungeprüft');
  assert.equal(trial.season, undefined);
});

test('Saisonbewertung nutzt die Partie und nur die Demo desselben Images, ohne frühere Punkte zu kopieren', async (t) => {
  const bin = await mkdtemp(join(tmpdir(), 'worth-cli-'));
  const path = process.env.PATH;
  t.after(async () => {
    process.env.PATH = path;
    await rm(bin, { recursive: true, force: true });
  });
  // The isolated CLI fixture returns a score only when it receives both matching observations.
  await writeFile(
    join(bin, 'codex'),
    `#!${process.execPath}
    const fs = require('node:fs');
    const input = JSON.parse(fs.readFileSync(0, 'utf8').trim().split('\\n').at(-1));
    const both = input.previousReleaseDemo?.log === 'DB ready' && input.trial.season.outcome === 'match';
    fs.writeFileSync(process.argv[process.argv.indexOf('-o') + 1], JSON.stringify({
      verdict: 'Ausprobieren', summary: 'Practice trial', limits: [],
      needCheck: {outcome:'resolved',source:'trial',quote:'Both clients saw the same standings',explanation:'Standings matched.'},
      rating: both ? {task: 4, reliability: 2, setup: 3, evidence: 'Same standings.'} : null,
      ratingGap: both ? null : 'Setup missing.'
    }));`,
    { mode: 0o755 },
  );
  process.env.PATH = bin;
  const original = {
    ...parent,
    trial: { scenario: { imageId: 'first', log: 'DB ready' } },
    assessment: { ...parent.assessment, tags: ['Go'], rating: null },
  };
  const job = {
    url,
    profile: { ...parent.profile, provider: 'codex' },
    need: { mode: 'confirmed', text: 'Can both clients see the same practice standings?' },
    followup: followupPlan(original),
    trial: {
      state: 'bestanden',
      imageId: 'first',
      season: { outcome: 'match' },
      log: 'Both clients saw the same standings.',
    },
  };
  const result = await assessSeason(job, original);
  assert.equal(result.rating.reliability, 2);
  assert.deepEqual(result.tags, ['Go']);
  assert.equal(result.next, officialQuestions.en);
  assert.equal(original.assessment.rating, null);
  job.trial.imageId = 'other';
  const missing = await assessSeason(job, original);
  assert.equal(missing.rating, null);
  assert.equal(missing.ratingGap, 'Setup missing.');
});
test('Eine im Folgeauftrag benannte Testdatei wird ausschließlich aus dem vorhandenen Checkout gewählt', () => {
  const files = new Map(
    [
      'tests/test_join.py',
      'demo/league.mjs',
      'src/league.mjs',
      '../tests/test_escape.py',
      'tests/-flags.js',
    ].map((x) => [x, {}]),
  );
  assert.deepEqual(requestedTrial(files, 'Bitte tests/test_join.py prüfen.').command, [
    'python',
    '-m',
    'pytest',
    '-q',
    '--',
    'tests/test_join.py',
  ]);
  assert.deepEqual(requestedTrial(files, 'Run demo/league.mjs.').command, ['node', 'demo/league.mjs']);
  for (const input of [
    'src/league.mjs',
    'missing.py',
    '../tests/test_escape.py',
    'tests/-flags.js',
    'http://example.org/demo/league.mjs',
  ])
    assert.equal(requestedTrial(files, input), null);
});

test('Ein gespeicherter Saisonfolgebericht startet die offizielle Folgefrage mit demselben Projekt', () => {
  const projectId = parent.profile.projects[0].id;
  const earlier = {
    ...parent,
    assessment: undefined,
    followup: { kind: 'neon-season', projectId },
    trial: { season: { outcome: 'match' } },
  };
  assert.deepEqual(followupPlan(earlier, 'en'), {
    parentId: earlier.id,
    kind: 'neon-official',
    projectId,
    projectName: 'neon_coil',
    question: officialQuestions.en,
  });
  assert.equal(followupPlan(earlier).question, officialQuestions.en);
  for (const patch of [
    { status: 'test' },
    { example: true },
    { trial: {} },
    { url: 'https://github.com/example/game' },
    { followup: { kind: 'neon-season', projectId: randomUUID() } },
    { profile: { projects: [] } },
  ])
    assert.equal(followupPlan({ ...earlier, ...patch }), null);
});
test('Only the original two-bot trial offers a two-seat comparison at the same revision', () => {
  const projectId = parent.profile.projects[0].id;
  const revision = 'a'.repeat(40);
  const original = {
    ...parent,
    followup: { kind: 'neon-official', projectId, parentId: randomUUID() },
    trial: { projectRevision: revision, official: { humans: 2, bots: 2, outcome: 'bots' } },
  };
  const plan = followupPlan(original);
  assert.equal(plan.controlRevision, revision);
  assert.equal(plan.parentId, original.id);
  assert.equal(plan.projectId, projectId);
  assert.match(plan.question, /removes the two bot slots/);
  for (const patch of [
    { status: 'teilweise' },
    { trial: { ...original.trial, projectRevision: 'HEAD' } },
    { trial: { ...original.trial, official: { humans: 2, bots: 0, outcome: 'unrated' } } },
    { followup: plan },
    { profile: { projects: [] } },
    { example: true },
  ])
    assert.equal(followupPlan({ ...original, ...patch }), null);
});

test('A finished lab duel with two empty boards explains the missing handoff only when observed', () => {
  const report = {
    followup: { kind: 'neon-official', controlRevision: 'a'.repeat(40), parentId: randomUUID() },
    trial: {
      official: {
        humans: 2,
        bots: 0,
        clients: ['Alpha', 'Beta'],
        scores: [1, 3],
        inputs: [50, 52],
        views: [[], []],
        resultSubmissions: 0,
        challengeStatus: 'accepted',
        rated: false,
        outcome: 'unrated',
      },
    },
  };
  const html = seasonReport(report);
  assert.match(html, /Two-seat comparison/);
  assert.match(html, /Alpha 1 – Beta 3/);
  assert.match(html, /never sent a result/);
  assert.equal(html.match(/0 entries/g).length, 2);
  assert.ok(html.includes('#probe/' + report.followup.parentId));
  report.trial.official.resultSubmissions = 1;
  assert.doesNotMatch(seasonReport(report), /never sent a result/);
});

test('A rated draw shows the receipt and explains the order of equally rated accounts', () => {
  const rows = ['Alpha', 'Beta'].map((handle, i) => ({
    rank: i + 1,
    handle,
    rating: 1500,
    draws: 1,
    deviation: 290.32,
  }));
  const html = seasonReport({
    followup: { kind: 'neon-official', parentId: randomUUID() },
    trial: {
      official: {
        clients: ['Alpha', 'Beta'],
        inputs: [33, 34],
        scores: [2, 2],
        views: [rows, rows],
        outcome: 'match',
        humans: 2,
        bots: 0,
        resultSubmissions: 1,
        persisted: true,
        resultId: 'server-receipt',
        rated: true,
        challengeStatus: 'completed',
      },
    },
  });
  assert.match(html, /One rated draw each/);
  assert.match(html, /server-receipt/);
  assert.doesNotMatch(html, /limited the roster/);
});

test('Nur ein bestätigtes botfreies Duell mit beiden bewerteten Konten und identischen offiziellen Rängen zählt', () => {
  const rows = [
    { rank: 1, accountId: 'alpha', rating: 1600, ratedMatches: 1 },
    { rank: 2, accountId: 'beta', rating: 1400, ratedMatches: 1 },
  ];
  const sample = {
    humans: 2,
    bots: 0,
    rated: true,
    challengeStatus: 'completed',
    before: [0, 0],
    accountIds: ['alpha', 'beta'],
    views: [rows, structuredClone(rows)],
  };
  assert.equal(officialVerdict(sample), 'match');
  const rankedRows = rows.map((row, i) => ({ ...row, wins: 1 - i, losses: i, draws: 0 }));
  const ranked = {
    ...sample,
    rankedRoomReady: true,
    persisted: true,
    resultId: 'game-result',
    rosterSize: 2,
    checkedIn: 2,
    monitoredTicks: 123,
    tick: 123,
    resultSubmissions: 1,
    scores: [4, 2],
    views: [rankedRows, structuredClone(rankedRows)],
  };
  assert.equal(officialVerdict(ranked), 'match');
  for (const change of [
    { persisted: false },
    { resultId: null },
    { monitoredTicks: 122 },
    { resultSubmissions: 0 },
    { checkedIn: 1 },
    { rosterSize: 4 },
  ])
    assert.equal(officialVerdict({ ...ranked, ...change }), 'unrated');
  assert.equal(officialVerdict({ ...ranked, scores: [2, 4] }), 'missing');
  assert.equal(officialVerdict({ ...ranked, accountIds: ['alpha', 'alpha'] }), 'missing');
  for (const [patch, verdict] of [
    [{ bots: 2 }, 'bots'],
    [{ rated: false }, 'unrated'],
    [{ challengeStatus: 'accepted' }, 'unrated'],
    [{ views: [rows, rows.toReversed()] }, 'different'],
    [{ views: [[], []] }, 'missing'],
    [{ accountIds: ['alpha', 'gamma'] }, 'missing'],
    [{ before: [1, 1] }, 'missing'],
    [{ views: [rows, rows.map((r) => ({ ...r, rating: r.rating - 5 }))] }, 'different'],
  ])
    assert.equal(officialVerdict({ ...sample, ...patch }), verdict);
});
