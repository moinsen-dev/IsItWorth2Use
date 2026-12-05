import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundlePackages } from './npm-packages.js';
import { run } from './process.js';
import { nakamaDemo } from './nakama.js';

const legacySeasonQuestion =
  'Mit zwei Neon-Coil-Clients prüfen, ob beide nach einer abgeschlossenen Partie dieselbe Rangfolge in der Saisonrangliste sehen.';
export function neonProject(job) {
  if (job.url.toLowerCase() !== 'https://github.com/heroiclabs/nakama') return null;
  return job.profile.projects.find((p) => p.name.toLowerCase().replace(/[-_ ]/g, '') === 'neoncoil') || null;
}
export function followupPlan(parent) {
  const question = parent.assessment?.next?.trim();
  if (!question || parent.example || !['fertig', 'teilweise'].includes(parent.status)) return null;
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
export async function seasonTrial(home, job, projectPath) {
  const scope = 'Neon Coil · Saisonrangliste nach einer Dominion-Partie';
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
    await git([
      'archive',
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
    const scriptDir = fileURLToPath(new URL('../runner/', import.meta.url));
    const append = await run('tar', ['-rf', bundle.path, '-C', scriptDir, 'neon-season.mjs'], {
      env: { ...process.env, COPYFILE_DISABLE: '1' },
    });
    if (append.code !== 0) throw new Error('Die Saisonprobe konnte nicht verpackt werden.');
    return {
      ...(await nakamaDemo(job.id, job.followup.release, { bundlePath: bundle.path })),
      projectRevision,
    };
  } catch (e) {
    return { scope, state: 'ungeprüft', projectRevision, log: e.message };
  }
}
