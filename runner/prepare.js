import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const context = process.env.LAB_DOCKER_CONTEXT;
const args = context ? ['--context', context] : [];
const directory = fileURLToPath(new URL('.', import.meta.url));
const build = spawnSync('docker', [...args, 'build', '-t', 'itisworth2use-runner:1', directory], {
  stdio: 'inherit',
});
process.exit(build.status ?? 1);
