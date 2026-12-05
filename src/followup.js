import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundlePackages } from './npm-packages.js';
import { run } from './process.js';
import { runTrial } from './trial.js';
import { isDeepStrictEqual } from 'node:util';
import { nakamaDemo } from './nakama.js';

const legacySeasonQuestion =
  'Mit zwei Neon-Coil-Clients prüfen, ob beide nach einer abgeschlossenen Partie dieselbe Rangfolge in der Saisonrangliste sehen.';
export function neonProject(job) {
  if (job.url.toLowerCase() !== 'https://github.com/heroiclabs/nakama') return null;
  return job.profile.projects.find((p) => p.name.toLowerCase().replace(/[-_ ]/g, '') === 'neoncoil') || null;
}
export const officialQuestions = {
  de: 'Können zwei Neon-Coil-Clients ohne Bots eine gewertete Partie spielen und sehen danach beide denselben Stand in der offiziellen Saisonrangliste?',
  en: 'Can two Neon Coil clients play a ranked match without bots and then see the same official season standings?',
};
export function followupPlan(parent, locale = parent.profile?.locale) {
  if (parent.example || !['fertig', 'teilweise'].includes(parent.status)) return null;
  if (parent.followup?.kind === 'neon-season' && parent.trial?.season) {
    const project = neonProject(parent);
    if (project && project.id === parent.followup.projectId)
      return {
        parentId: parent.id,
        projectId: project.id,
        projectName: project.name,
        kind: 'neon-official',
        question: officialQuestions[locale === 'en' ? 'en' : 'de'],
      };
  }
  const question = parent.assessment?.next?.trim();
  if (!question) return null;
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
      : {}),
  };
}
export async function seasonTrial(home, job, projectPath, onProgress) {
  const official = job.followup?.kind === 'neon-official';
  const scope = official
    ? 'Neon Coil · Offizielle City League im botfreien Duell'
    : 'Neon Coil · Saisonrangliste nach einer Dominion-Partie';
  if (!projectPath)
    return {
      scope,
      state: 'ungeprüft',
      log: 'Der lokale Neon-Coil-Checkout aus Kajuto ist nicht verfügbar.',
    };
  const directory = join(home, 'proben', job.id);
  let projectRevision;
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    async function git(args, limit = 8000) {
      const res = await run('git', ['-C', projectPath, ...args], { limit, timeout: 30000 });
      if (res.code !== 0 || res.truncated)
        throw new Error('Neon-Coil-Prüfquellen konnten nicht aus dem lokalen Git-Stand gelesen werden.');
      return res.stdout.trim();
    }
    projectRevision = await git(['rev-parse', '--verify', 'HEAD^{commit}']);
    if (!/^[a-f0-9]{40,64}$/.test(projectRevision)) throw new Error('Ungültiger Projektstand.');
    const lock = JSON.parse(await git(['show', projectRevision + ':package-lock.json'], 2_000_000));
    const scriptDir = fileURLToPath(new URL('../runner/', import.meta.url));
    const harness = official ? 'neon-official.mjs' : 'neon-season.mjs';
    await git([
      'archive',
      '--add-file=' + join(scriptDir, 'neon-match.mjs'),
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
    if (!bundle) throw new Error('Die Spielabhängigkeiten konnten nicht vorbereitet werden.');
    if (official) {
      const trial = await runTrial(
        bundle.path,
        job.id,
        {
          title: scope,
          image: 'itisworth2use-runner:1',
          command: ['node', harness],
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
  const [a, b] = e.views;
  if (!isDeepStrictEqual(a, b)) return 'different';
  const expected =
    a.length === 2 &&
    e.before.every((n) => n === 0) &&
    e.accountIds.every((id) => a.some((r) => r.accountId === id)) &&
    a.every((r, i) => r.ratedMatches === 1 && r.rank === i + 1 && Number.isFinite(r.rating));
  return expected ? 'match' : 'missing';
}
