import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { projectMaturity } from '../src/github.js';
import { nakamaImage } from '../src/nakama.js';
import { runnerImage } from './image.js';
const context = process.env.LAB_DOCKER_CONTEXT;
const args = context ? ['--context', context] : [];
const directory = fileURLToPath(new URL('.', import.meta.url));
const build = spawnSync('docker', [...args, 'build', '-t', runnerImage, directory], {
  stdio: 'inherit',
});
if (build.status !== 0) process.exit(build.status ?? 1);
if (process.argv.includes('--nakama')) {
  const current = await projectMaturity('https://github.com/heroiclabs/nakama');
  const release = nakamaImage(current.release?.tag);
  if (!release) throw new Error('Aktueller stabiler Nakama-Release konnte nicht ermittelt werden.');
  for (const image of [release, 'postgres:17-alpine', 'golang:1.27-bookworm']) {
    const result = spawnSync('docker', [...args, 'pull', image], { stdio: 'inherit' });
    if (result.status !== 0) process.exit(result.status ?? 1);
  }
}
