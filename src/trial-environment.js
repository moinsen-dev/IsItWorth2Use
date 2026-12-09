import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { runnerImage } from '../runner/image.js';
import { run } from './process.js';

const runnerDirectory = fileURLToPath(new URL('../runner/', import.meta.url));

export function dockerCommand(args, options) {
  const context = process.env.LAB_DOCKER_CONTEXT;
  return run('docker', context ? ['--context', context, ...args] : args, options);
}

export async function inspectEnvironment(images, signal, docker = dockerCommand) {
  const options = { timeout: 12_000, signal };
  const daemon = await docker(['info', '--format', '{{.ServerVersion}}'], options);
  signal.throwIfAborted();
  if (daemon.code !== 0 || !daemon.stdout.trim()) {
    return { issue: 'docker', message: 'Docker is unavailable. Start Docker or connect the configured Docker context, then check again.', missing: [] };
  }
  const missing = [];
  for (const image of images) {
    const inspected = await docker(['image', 'inspect', '--format', '{{.Id}}', image], options);
    signal.throwIfAborted();
    if (inspected.code === 0 && inspected.stdout.trim()) continue;
    if (/no such (?:image|object)|image .* not found/i.test(inspected.stderr)) missing.push(image);
    else return { issue: 'inspect', message: 'Docker could not inspect the test images. Check access to the configured Docker context.', missing: [] };
  }
  return missing.length ? { issue: 'images', message: 'The required test images are unavailable in this Docker context.', missing } : null;
}

// Images come exclusively from the lab's own test recipes, never from a browser request.
export function trialEnvironment(save, signal, docker = dockerCommand) {
  let pending;
  function choose(action, token) {
    if (!pending || token !== pending.token || !pending.actions.includes(action))
      throw Object.assign(new Error('This environment choice is no longer available. Reload the report.'), { status: 409 });
    pending.resolve(action);
    pending = null;
  }
  async function check(job, required) {
    const images = [...new Set(required.filter(Boolean))];
    if (!images.length) return true;
    const update = (state, details = {}) => {
      job.environment = { state, ...details };
      save(job);
    };
    let error = '';
    for (;;) {
      update('checking');
      const issue = await inspectEnvironment(images, signal, docker);
      if (!issue) {
        update('ready');
        return true;
      }
      const token = randomUUID();
      const actions = issue.issue === 'images' ? ['prepare', 'recheck', 'sources', 'stop'] : ['recheck', 'sources', 'stop'];
      const action = await new Promise((resolve, reject) => {
        signal.throwIfAborted();
        const abort = () => { pending = null; reject(signal.reason); };
        signal.addEventListener('abort', abort, { once: true });
        pending = { actions, token, resolve: value => { signal.removeEventListener('abort', abort); resolve(value); } };
        update('waiting', { ...issue, token, error });
      });
      if (action === 'stop') {
        update('stopped', issue);
        throw new Error('You stopped the trial before running repository code.');
      }
      if (action === 'sources') {
        update('sources', issue);
        return false;
      }
      error = '';
      if (action === 'prepare') {
        for (const image of issue.missing) {
          update('preparing', { image });
          const args = image === runnerImage ? ['build', '-t', runnerImage, runnerDirectory] : ['pull', image];
          const prepared = await docker(args, { timeout: 15 * 60_000, limit: 5000, signal });
          signal.throwIfAborted();
          if (prepared.code !== 0 || prepared.timedOut) {
            error = 'Could not prepare ' + image + '. ' + (prepared.stderr.trim().split('\n').at(-1) || 'Docker did not finish.').slice(-260);
            break;
          }
        }
      }
    }
  }
  return { check, choose };
}
