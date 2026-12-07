import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { practiceFinding } from './followup.js';
import { scoreAssessment, scoringNeed } from './reevaluation.js';

const adapters = {
  space: {
    repo: 'clockworklabs/spacetimedb',
    name: 'SpacetimeDB',
    tags: ['TypeScript', 'WebSockets'],
    runtimes: ['clockworklabs/spacetime:'],
    setup: 'One server needed a custom TypeScript module, compilation and a publisher identity.',
    denied: 530,
  },
  supabase: {
    repo: 'supabase/supabase',
    name: 'Supabase',
    tags: ['PostgreSQL', 'PostgREST'],
    runtimes: ['public.ecr.aws/supabase/postgres:', 'public.ecr.aws/supabase/postgrest:'],
    setup: 'Two separately configured services needed a SQL function, database roles and signed tokens.',
    denied: 403,
  },
};
const kind = z.enum(['space', 'supabase']);
const manifest = z.strictObject({
  referenceId: z.uuid(),
  projectRevision: z.string().regex(/^[a-f0-9]{40}$/),
  sources: z
    .array(
      z.strictObject({
        kind,
        attemptId: z.uuid(),
        testedAt: z.iso.datetime(),
        images: z.array(z.string().trim().min(1).max(150)).min(1).max(2),
      }),
    )
    .min(1)
    .max(2),
});
const count = z.int().nonnegative().max(0xffffffff);
const pair = (item) => z.tuple([item, item]);
const row = z.tuple([z.string().max(40), z.string().min(1).max(100), count]);
const views = pair(pair(row));
const observation = z.strictObject({
  kind,
  season: z.string().min(1).max(100),
  matchId: z.string().trim().min(1).max(120),
  actual: views,
  duplicate: z.literal('unchanged'),
  syntheticRematch: views,
  blocked: z.strictObject({ code: z.int(), message: z.string().max(500) }),
  pushed: pair(z.tuple([pair(row), z.tuple([row])])).optional(),
});
const liveObservation = observation.extend({
  tick: count.positive(),
  bots: count.max(2),
  inputs: pair(count.positive()),
  roundPoints: pair(count),
});

// Only expose the observation behind the current score in the small Workbench payload.
export function practiceSummary(job) {
  const source = job.trial?.practice;
  if (job.followup?.kind === 'practice-import' && source) {
    const adapter = adapters[source.kind];
    const { actual, pushed } = source.live;
    const finding = pushed
      ? `${pushed.length} WebSocket subscribers received matching updates.`
      : `${actual.length} PostgREST reads agreed.`;
    return { name: adapter.name, finding: finding + ' ' + adapter.setup };
  }
  if (job.followup?.kind === 'neon-season' && practiceFinding(job)) {
    const { views } = job.trial.season;
    const ranks = views[0].map((r) => r.name + ' #' + r.rank).join(', ');
    return {
      name: 'Nakama',
      finding: `${views.length} clients agreed on points, accounts and ranks (${ranks}). A custom adapter sent the game result to Nakama.`,
    };
  }
}

// This is an explicit local import. Never run scripts from the evidence directory.
export function readPracticeBatch(directory) {
  const files = {};
  function read(name) {
    const path = join(directory, name);
    const stat = statSync(path);
    if (!stat.isFile() || stat.size > 64 * 1024) throw new Error('Invalid practice file: ' + name);
    const data = readFileSync(path);
    files[name] = createHash('sha256').update(data).digest('hex');
    return JSON.parse(data);
  }
  const batch = manifest.parse(read('practice.json'));
  if (new Set(batch.sources.map((item) => item.kind)).size !== batch.sources.length)
    throw new Error('Duplicate practice adapter.');
  return batch.sources.map(({ kind, ...source }) => {
    const liveName = kind + '-live.json',
      proofName = kind + '-proof.json';
    const live = liveObservation.parse(read(liveName));
    const replay = observation.parse(read(proofName));
    return {
      ...source,
      kind,
      referenceId: batch.referenceId,
      projectRevision: batch.projectRevision,
      live,
      replay,
      hashes: { [liveName]: files[liveName], [proofName]: files[proofName] },
    };
  });
}

function verifyReads(result, source, expected) {
  const adapter = adapters[source.kind];
  const next = structuredClone(expected);
  next[1][2] += 2;
  const denied = result.blocked;
  if (
    result.kind !== source.kind ||
    denied.code !== adapter.denied ||
    !(source.kind === 'space'
      ? denied.message === 'server required'
      : denied.message.includes('permission denied for function submit')) ||
    !isDeepStrictEqual(result.actual, [expected, expected]) ||
    !isDeepStrictEqual(result.syntheticRematch, [next, next])
  )
    throw new Error('The independent reads, replay or write protection could not be verified.');
  const updates = [expected, [next[1]]];
  if (source.kind === 'space' ? !isDeepStrictEqual(result.pushed, [updates, updates]) : result.pushed)
    throw new Error('Unexpected subscription evidence.');
}

export function practiceReport(source, reference, attempt) {
  const { live, replay, images, kind, projectRevision, testedAt } = source;
  const adapter = adapters[kind];
  if (
    !reference ||
    reference.example ||
    reference.status !== 'fertig' ||
    !practiceFinding(reference) ||
    reference.trial.projectRevision !== projectRevision
  )
    throw new Error('Select the matching completed Nakama practice report.');
  const { season } = reference.trial;
  const projectId = reference.followup.projectId;
  const project = attempt?.profile.projects.find((p) => p.id === projectId);
  if (
    !project ||
    attempt.url.toLowerCase() !== 'https://github.com/' + adapter.repo ||
    attempt.example ||
    attempt.followup ||
    !['fertig', 'fehlgeschlagen', 'teilweise'].includes(attempt.status) ||
    Date.parse(testedAt) < Math.max(Date.parse(attempt.created), Date.parse(reference.created)) ||
    Date.parse(testedAt) > Date.now() ||
    images.length !== adapter.runtimes.length ||
    !adapter.runtimes.every((prefix) =>
      images.some((image) => image.startsWith(prefix) && /^v?\d+(\.\d+)*$/.test(image.slice(prefix.length))),
    )
  )
    throw new Error('The original attempt, runtime or project does not match this practice test.');
  if (
    live.season !== season.season ||
    replay.season !== live.season ||
    replay.matchId !== season.matchId ||
    live.matchId === replay.matchId
  )
    throw new Error('Expected a fresh match and a replay of the reference match in the same season.');
  const names = ['Alpha', 'Beta'];
  const expected = names.map((name, i) => [name, live.season, live.roundPoints[i] + 1]);
  verifyReads(live, source, expected);
  verifyReads(
    replay,
    source,
    names.map((name) => [name, replay.season, season.views[0].find((r) => r.name === name)?.score]),
  );

  const id = randomUUID();
  const question =
    'Do two Neon Coil clients see the same practice points in ' + adapter.name + ' after a Dominion match?';
  const need = scoringNeed({
    mode: 'confirmed',
    text: question,
    project: project.name,
    projectId,
    testedRunId: id,
  });
  const quote =
    'Both clients read ' +
    expected.map(([name, , points]) => name + ' ' + points).join(' and ') +
    ' in season ' +
    live.season +
    ' after match ' +
    live.matchId +
    '.';
  const delivery = live.pushed
    ? 'Both WebSocket subscribers also received the changes.'
    : 'Both clients queried PostgREST independently. Live updates and Supabase Auth were not tested.';
  const explanation =
    'The server adapter recorded the round points plus one participation point per player. ' + delivery;
  const summary =
    adapter.name +
    ' returned matching practice points after one local Neon Coil match and a separate replay.';
  const limits = [
    'Practice only. Neither account ownership nor rank order was checked. City League was not scored.',
    'One accelerated match. No load, reconnect, concurrent retry or season rollover test.',
    'Only the listed runtime components were tested. The original repository attempt is unchanged.',
  ];
  // Rubric for these two adapters. A points-only read covers less than a ranked, per-account board.
  const setup = images.length === 1 ? 3 : 2;
  const rating = {
    task: 4,
    reliability: 4,
    setup,
    evidence:
      'Task fit 4/5 · Both players saw matching points, but ranks and account ownership were not checked. ' +
      'Reliability 4/5 · The replay agreed, duplicate submissions left the totals unchanged and player writes were denied. Load and reconnects remain open. ' +
      'Ease of setup ' +
      setup +
      '/5 · ' +
      adapter.setup,
  };
  const assessment = scoreAssessment(
    {
      verdict: 'Ausprobieren',
      summary,
      limits,
      rating,
      ratingGap: null,
      category: 'Game backend',
      tags: adapter.tags,
      projects: [{ name: project.name, reason: summary }],
      needCheck: { outcome: 'resolved', source: 'trial', quote, explanation },
    },
    need,
  );
  return {
    id,
    url: attempt.url,
    status: 'fertig',
    created: new Date().toISOString(),
    finished: new Date().toISOString(),
    profile: { ...attempt.profile, projects: [project] },
    projectsPinned: true,
    need,
    assessment,
    followup: {
      parentId: attempt.id,
      kind: 'practice-import',
      projectId,
      projectName: project.name,
      question,
    },
    trial: {
      state: 'bestanden',
      scope: 'Neon Coil · Practice points · Separate test',
      projectRevision,
      practice: source,
      log: [
        quote,
        explanation,
        'Original match replayed: ' +
          replay.matchId +
          '. Duplicate unchanged. Player write denied (HTTP ' +
          live.blocked.code +
          '). Synthetic update: Beta +2.',
      ].join('\n'),
    },
  };
}
