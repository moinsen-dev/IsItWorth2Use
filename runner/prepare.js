import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { repositoryReader } from '../src/github-access.js';
import { githubConnection } from '../src/github-session.js';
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
  // Preparation can run before the first launch. Never initialise or modify a lab here.
  const file = resolve(process.env.LAB_HOME || resolve(directory, '../.labor'), 'labor.sqlite');
  const db = existsSync(file) ? new DatabaseSync(file, { readOnly: true }) : null;
  let current;
  try {
    const stars = db && { connection: () => githubConnection(db) };
    current = await projectMaturity('https://github.com/heroiclabs/nakama', repositoryReader(stars));
  } finally {
    db?.close();
  }
  const release = nakamaImage(current.release?.tag);
  if (!release) throw new Error(current.reason || 'Could not determine the current stable Nakama release.');
  for (const image of [release, 'postgres:17-alpine', 'golang:1.27-bookworm']) {
    const result = spawnSync('docker', [...args, 'pull', image], { stdio: 'inherit' });
    if (result.status !== 0) process.exit(result.status ?? 1);
  }
}
