import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundlePackages } from './npm-packages.js';
import { run } from './process.js';
import { runTrial } from './trial.js';
import { isDeepStrictEqual } from 'node:util';
import { nakamaDemo } from './nakama.js';
import { runnerImage } from '../runner/image.js';

const legacySeasonQuestion =
  'Mit zwei Neon-Coil-Clients prüfen, ob beide nach einer abgeschlossenen Partie dieselbe Rangfolge in der Saisonrangliste sehen.';
export function neonProject(job) {
  if (process.env.ISITWORTH2USE_BUILD === 'installer') return null;
  if (job.url.toLowerCase() !== 'https://github.com/heroiclabs/nakama') return null;
  return job.profile.projects.find((p) => p.name.toLowerCase().replace(/[-_ ]/g, '') === 'neoncoil') || null;
}
export const officialQuestions = {
  de: 'Können zwei Neon-Coil-Clients ohne Bots eine gewertete Partie spielen und sehen danach beide denselben Stand in der offiziellen Saisonrangliste?',
  en: 'Can two Neon Coil clients play a ranked match without bots and then see the same official season standings?',
};

// Older practice reports predate needCheck. Reconstruct only the exact observation
// recorded by the two-client harness. An empty or identical pair alone is insufficient.
export function practiceFinding(job) {
  const { season, log, state } = job.trial || {};
  const project = neonProject(job);
  if (
    !project ||
    project.id !== job.followup?.projectId ||
    job.followup.kind !== 'neon-season' ||
    state !== 'bestanden' ||
    season?.outcome !== 'match' ||
    !season.season ||
    !season.matchId ||
    season.board !== 'neon_practice_' + season.season ||
    !Array.isArray(season.clients) ||
    season.clients.length !== 2 ||
    !season.clients.every((name) => typeof name === 'string' && name.trim()) ||
    new Set(season.clients).size !== 2 ||
    !Array.isArray(season.views) ||
    season.views.length !== 2
  )
    return null;
  const [a, b] = season.views;
  if (
    !Array.isArray(a) ||
    a.length !== 2 ||
    !isDeepStrictEqual(a, b) ||
    !a.every((row, i) => row?.rank === i + 1 && Number.isInteger(row.score) && row.score >= 1) ||
    a[0].score < a[1].score ||
    !season.clients.every((name) => a.some((row) => row.name === name))
  )
    return null;
  const quote = 'Independent Nakama reads checked for season, match, owners, ranks and points: match.';
  if (!log?.includes(quote)) return null;
  return {
    text: 'Do both Neon Coil clients see the same Nakama practice standings after a Dominion match?',
    explanation: `Both clients saw ${a.map((r) => r.name + ' at rank ' + r.rank + ' (' + r.score + (r.score === 1 ? ' point)' : ' points)')).join(' and ')}. The lab adapter submitted the result of one practice match.`,
    quote,
  };
}
export function followupPlan(parent) {
  if (parent.example || !['fertig', 'teilweise'].includes(parent.status)) return null;
  if (parent.followup?.kind === 'neon-official') {
    const project = neonProject(parent);
    const result = parent.trial?.official;
    if (
      !project ||
      project.id !== parent.followup.projectId ||
      parent.followup.controlRevision ||
      parent.status !== 'fertig' ||
      result?.outcome !== 'bots' ||
      result.humans !== 2 ||
      result.bots !== 2 ||
      !/^[a-f0-9]{40,64}$/.test(parent.trial.projectRevision)
    )
      return null;
    return {
      parentId: parent.id,
      projectId: project.id,
      projectName: project.name,
      kind: 'neon-official',
      controlRevision: parent.trial.projectRevision,
      question:
        'Does City League record the match and show both clients the same standings if the lab removes the two bot slots?',
    };
  }
  if (parent.followup?.kind === 'neon-season' && parent.trial?.season) {
    const project = neonProject(parent);
    if (project && project.id === parent.followup.projectId)
      return {
        parentId: parent.id,
        projectId: project.id,
        projectName: project.name,
        kind: 'neon-official',
        question: officialQuestions.en,
      };
  }
  const question = parent.assessment?.next?.trim();
  if (!question) return null;
  const selected =
    parent.projectsPinned && parent.profile.projects.length === 1 && parent.profile.projects[0];
  const project = neonProject(parent);
  const neon =
    project &&
    (parent.assessment.nextRecipe === 'neon-season' ||
      (!parent.assessment.nextRecipe && question === legacySeasonQuestion));
  return {
    parentId: parent.id,
    question,
    kind: neon ? 'neon-season' : 'evidence',
    ...(neon
      ? {
          projectId: project.id,
          projectName: project.name,
          release:
            parent.trial?.scenario?.release ||
            parent.trial?.scenario?.image?.match(/nakama:(\d+\.\d+\.\d+)$/)?.[1] ||
            parent.maturity?.release?.tag,
        }
      : selected?.id
        ? { projectId: selected.id, projectName: selected.name }
        : {}),
  };
}
export async function seasonTrial(home, job, projectPath, onProgress) {
  const official = job.followup?.kind === 'neon-official';
  const control = official && job.followup.controlRevision;
  const scope = control
    ? 'Neon Coil · City League with two slots in the lab'
    : official
      ? 'Neon Coil · official City League duel without bots'
      : 'Neon Coil · season standings after a Dominion match';
  if (!projectPath)
    return {
      scope,
      state: 'ungeprüft',
      log: 'The local Neon Coil checkout from Kajuto is unavailable.',
    };
  const directory = join(home, 'proben', job.id);
  let projectRevision;
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    async function git(args, limit = 8000) {
      const res = await run('git', ['-C', projectPath, ...args], { limit, timeout: 30000 });
      if (res.code !== 0 || res.truncated)
        throw new Error('Could not read the Neon Coil trial sources at the local revision.');
      return res.stdout.trim();
    }
    if (control && !/^[a-f0-9]{40,64}$/.test(control)) throw new Error('Invalid control revision.');
    projectRevision = await git(['rev-parse', '--verify', (control || 'HEAD') + '^{commit}']);
    if (!/^[a-f0-9]{40,64}$/.test(projectRevision)) throw new Error('Invalid project revision.');
    const lock = JSON.parse(await git(['show', projectRevision + ':package-lock.json'], 2_000_000));
    const scriptDir = fileURLToPath(new URL('../runner/', import.meta.url));
    const harness = official ? 'neon-official.mjs' : 'neon-season.mjs';
    await git([
      'archive',
      '--add-file=' + join(scriptDir, 'neon-match.mjs'),
      ...(control ? ['--add-file=' + join(scriptDir, 'neon-duel.mjs')] : []),
      '--add-file=' + join(scriptDir, harness),
      '--format=tar.gz',
      '--output',
      join(directory, 'source.tar.gz'),
      projectRevision,
      '--',
      'package.json',
      'server.mjs',
      'src/engine',
      'src/league',
      'src/core.js',
      'src/modes.js',
      'src/multiplayer',
    ]);
    const bundle = await bundlePackages(directory, lock, true);
    if (!bundle) throw new Error('Could not prepare the game dependencies.');
    if (official) {
      const trial = await runTrial(
        bundle.path,
        job.id,
        {
          title: scope,
          image: runnerImage,
          command: control ? ['node', '--import', './neon-duel.mjs', harness] : ['node', harness],
          onStdout(log) {
            if (log.includes('\nLEAGUE_PHASE match-ended\n')) onProgress?.('match-ended');
            else if (log.includes('\nLEAGUE_PHASE checked-in\n')) onProgress?.('checked-in');
          },
        },
        { ...bundle, runtimeOnly: true },
      );
      const line = trial.log?.split('\n').find((l) => l.startsWith('OFFICIAL_RESULT '));
      if (trial.state !== 'bestanden' || !line) return { ...trial, projectRevision, state: 'ungeprüft' };
      const evidence = JSON.parse(line.slice('OFFICIAL_RESULT '.length));
      if (
        control &&
        (evidence.bots !== 0 ||
          evidence.humans !== 2 ||
          evidence.rosterSize !== 2 ||
          !(evidence.monitoredTicks > 0))
      )
        throw new Error('The lab could not verify two connected players and zero bots throughout the match.');
      const outcome = officialVerdict(evidence);
      return {
        ...trial,
        projectRevision,
        state: outcome === 'match' ? 'bestanden' : 'fehlgeschlagen',
        log: trial.log.replace(line, '').trim(),
        official: { ...evidence, outcome },
      };
    }
    return {
      ...(await nakamaDemo(job.id, job.followup.release, { bundlePath: bundle.path })),
      projectRevision,
    };
  } catch (e) {
    return { scope, state: 'ungeprüft', projectRevision, log: e.message };
  }
}

export function officialVerdict(e) {
  if (e.bots > 0) return 'bots';
  if (e.humans !== 2 || e.bots !== 0 || !e.rated || e.challengeStatus !== 'completed') return 'unrated';
  if (
    e.rankedRoomReady &&
    (!e.persisted ||
      !e.resultId ||
      e.rosterSize !== 2 ||
      e.checkedIn !== 2 ||
      !e.monitoredTicks ||
      e.monitoredTicks !== e.tick ||
      !e.resultSubmissions)
  )
    return 'unrated';
  if (
    e.views?.length !== 2 ||
    e.accountIds?.length !== 2 ||
    new Set(e.accountIds).size !== 2 ||
    e.before?.length !== 2 ||
    !e.views.every(Array.isArray)
  )
    return 'missing';
  const [a, b] = e.views;
  if (!isDeepStrictEqual(a, b)) return 'different';
  if (e.rankedRoomReady) {
    if (e.scores?.length !== 2 || !e.scores.every(Number.isFinite)) return 'missing';
    for (const [i, id] of e.accountIds.entries()) {
      const row = a.find((r) => r.accountId === id);
      const delta = e.scores[i] - e.scores[1 - i];
      if (
        !row ||
        row.wins !== Number(delta > 0) ||
        row.losses !== Number(delta < 0) ||
        row.draws !== Number(delta === 0) ||
        (delta > 0 && row.rank !== 1)
      )
        return 'missing';
    }
  }
  const expected =
    a.length === 2 &&
    e.before.every((n) => n === 0) &&
    e.accountIds.every((id) => a.some((r) => r.accountId === id)) &&
    a.every((r, i) => r.ratedMatches === 1 && r.rank === i + 1 && Number.isFinite(r.rating));
  return expected ? 'match' : 'missing';
}
