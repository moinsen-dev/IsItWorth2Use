import { randomUUID } from 'node:crypto';
import { mkdir, lstat, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { run } from './process.js';
import { repoUrl } from './repository-url.js';
import { z } from 'zod';
import { atomic } from './library.js';
import { invocation, verifyUseCase } from './use-case.js';
import { runServiceTrial } from './service-trial.js';

const conflict = message => Object.assign(new Error(message), { status: 409 });
const now = () => new Date().toISOString();
const nameOf = id => 'lab-' + id.replaceAll('-', '').slice(0, 16);
const followupInput = z.strictObject({
  key: z.uuid(), question: z.string().trim().min(1).max(1600),
  criterion: z.string().trim().min(1).max(1600),
  command: z.string().trim().min(1).max(8000).refine(value => !value.includes('\0')),
});

async function localPort() {
  const socket = createServer();
  await new Promise((ok, fail) => socket.once('error', fail).listen(0, '127.0.0.1', ok));
  const port = socket.address().port;
  await new Promise(ok => socket.close(ok));
  return port;
}

async function inventory(root) {
  const files = [];
  async function visit(name) {
    const path = join(root, name);
    const stat = await lstat(path);
    if (stat.isDirectory()) {
      for (const child of await readdir(path)) await visit(join(name, child));
    } else files.push({ name, bytes: stat.blocks * 512 });
  }
  try {
    await lstat(root);
  } catch (error) {
    if (error.code === 'ENOENT') return { files, bytes: 0, exists: false };
    throw error;
  }
  if (!(await lstat(root)).isDirectory()) throw Error('Unexpected VM instance path.');
  await visit('');
  return { files, bytes: files.reduce((total, item) => total + item.bytes, 0), exists: true };
}

// The repository runs under a separate, unprivileged guest account. Only trusted
// bootstrap commands run as root. The guest can download public dependencies.
const setup = `set -eu
export DEBIAN_FRONTEND=noninteractive
if ! command -v git >/dev/null || ! command -v nft >/dev/null; then
  apt-get -qq update
  apt-get -qq install -y --no-install-recommends git ca-certificates nftables
fi
useradd --create-home --home-dir /srv/trial --shell /bin/bash trial
uid=$(id -u trial)
nft add table inet workbench
nft 'add chain inet workbench output { type filter hook output priority 0; policy accept; }'
nft add rule inet workbench output meta skuid "$uid" oifname lo accept
nft add rule inet workbench output meta skuid "$uid" ip daddr '{ 0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16, 172.16.0.0/12, 192.168.0.0/16, 224.0.0.0/4, 240.0.0.0/4 }' reject
nft add rule inet workbench output meta skuid "$uid" meta nfproto ipv6 reject
`;
const guest = ['sudo', '-n', '-H', '-u', 'trial', '--', 'env', 'HOME=/srv/trial', 'GIT_TERMINAL_PROMPT=0', 'PORT=8080', 'HOST=127.0.0.1', 'CI=true'];
const repoDir = '/srv/trial/repo';
const rustInstall = `set -eu
if ! test -x "$HOME/.cargo/bin/cargo"; then
  installer=$(mktemp -d)
  target="$(uname -m)-unknown-linux-gnu"
  base="https://static.rust-lang.org/rustup/dist/$target/rustup-init"
  (cd "$installer"; curl -fsSLo rustup-init "$base"; curl -fsSLo checksum "$base.sha256"; sha256sum -c checksum; chmod 700 rustup-init; ./rustup-init -y --profile minimal --no-modify-path)
fi
"$HOME/.cargo/bin/cargo" --version`;
const defaults = {
  rust: { packages: ['build-essential'], install: rustInstall, test: 'if test -f Cargo.lock; then "$HOME/.cargo/bin/cargo" test --locked; else "$HOME/.cargo/bin/cargo" test; fi', demo: '' },
  node: { packages: ['nodejs', 'npm'], install: 'if test -f package-lock.json; then npm ci; else npm install; fi', test: 'npm test', demo: 'npm start' },
  python: { packages: ['python3-venv'], install: 'python3 -m venv .venv && .venv/bin/python -m pip install .', test: '', demo: '' },
  static: { packages: [], install: '', test: '', demo: 'python3 -m http.server 8080 --bind 127.0.0.1' },
  other: { packages: [], install: '', test: '', demo: '' },
};

export function createVmLab(db, home, execute = run, afterTrial = () => {}, plan) {
  db.exec(`CREATE TABLE IF NOT EXISTS vm_trials(id TEXT PRIMARY KEY, repo_id TEXT NOT NULL, data TEXT NOT NULL)`);
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS vm_per_repo ON vm_trials(repo_id) WHERE json_extract(data,'$.deleted') IS NULL`);
  const root = join(home, 'vms');
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, USER: process.env.USER, LIMA_HOME: root, LANG: 'C' };
  const controllers = new Map(), previews = new Map();
  const save = job => db.prepare('UPDATE vm_trials SET data=? WHERE id=?').run(JSON.stringify(job), job.id);
  const get = id => {
    const row = db.prepare('SELECT data FROM vm_trials WHERE id=?').get(id);
    if (!row) throw Object.assign(Error('VM report not found.'), { status: 404 });
    return JSON.parse(row.data);
  };
  const lima = (args, options) => execute('limactl', args, { env, ...options });
  async function runFollowup(id, check) {
    const shell = ['shell', '--workdir=/', nameOf(id), ...guest];
    let started = false;
    try {
      if (get(id).useCase?.runtime) {
        const status = await lima(['list', '--format={{.Status}}', nameOf(id)], { timeout: 8000 });
        if (status.code === 0 && status.stdout.trim() === 'Stopped') {
          const boot = await lima(['start', '--tty=false', nameOf(id)], { timeout: 180000 });
          if (boot.code !== 0) throw Error('Could not start the retained VM.');
          started = true;
        }
      }
      const revision = await lima([...shell, 'git', '-C', repoDir, 'rev-parse', 'HEAD'], { timeout: 10000 });
      if (revision.code !== 0 || revision.stdout.trim() !== check.commit)
        throw Error('Could not verify the saved revision in this VM. The command was not run.');
      const result = await lima([...shell, 'timeout', '--kill-after=5s', '120s', 'bash', '-ec',
        'cd /srv/trial/repo\n' + check.command], { timeout: 135000, limit: 6000 });
      check.code = result.code;
      const output = [result.stdout, result.stderr].filter(Boolean).join('\n');
      check.output = output.slice(-6500).trim();
      check.seconds = Math.round(result.ms / 1000);
      check.truncated = !!result.truncated || output.length > 6500;
      if (result.timedOut || [124,137].includes(result.code)) throw Error('Guest check timed out.');
      if (result.code == null) throw Error('Guest check was interrupted.');
      check.state = 'complete';
    } catch (error) {
      check.state = 'interrupted';
      check.error = error.message;
    }
    if (started) {
      const stopped = await lima(['stop', nameOf(id)], { timeout: 90000 });
      if (stopped.code !== 0) {
        check.state = 'interrupted';
        check.error = 'Could not shut down the retained VM. Review its state before cleanup.';
      }
    }
    check.finished = now();
    atomic(db, () => {
      const job = get(id);
      if (job.activeFollowup !== check.key) return;
      Object.assign(job.followups.find(f => f.key === check.key), check);
      delete job.activeFollowup;
      delete job.followupOwner;
      save(job);
    });
    if (check.state === 'complete') afterTrial(id);
  }
  async function available() {
    const result = await lima(['--version'], { timeout: 5000 });
    const version = /version (\d+)\.(\d+)/.exec(result.stdout);
    return !!(result.code === 0 && version && (+version[1] > 2 || (+version[1] === 2 && +version[2] >= 3)));
  }
  async function provision(job, signal, resume = false) {
    const name = nameOf(job.id);
    const shell = ['shell', '--workdir=/', name];
    async function step(label, args, command, timeout = 300_000) {
      signal.throwIfAborted();
      job.phase = label;
      save(job);
      const result = await lima(args, { signal, timeout, limit: 5000 });
      job.steps.push({ label, command, code: result.code, seconds: Math.round(result.ms / 1000),
        output: (result.stdout + '\n' + result.stderr).trim().slice(-6000) });
      save(job);
      signal.throwIfAborted();
      if (result.code !== 0) throw Error(label + (result.timedOut ? ' timed out.' : ' failed. See the step output.'));
      return result.stdout.trim();
    }
    const inRepo = command => [...shell, ...guest, 'bash', '-c', 'set -e; cd /srv/trial/repo; ' + command];
    try {
      let port;
      if (!resume) {
        await mkdir(root, { recursive: true, mode: 0o700 });
        port = await localPort();
        // Ignore implicit forwarding of other guest ports; reserve only the demo.
        const config = '.images |= map(select(.digest != null)) | .ssh.loadDotSSHPubKeys = false | .ssh.forwardAgent = false | .propagateProxyEnv = false | .portForwards = ' +
          JSON.stringify([{ guestPort: 8080, hostIP: '127.0.0.1', hostPort: port }, { guestIP: '0.0.0.0', proto: 'any', ignore: true }]);
        const [cpus, memory, disk] = /\/(?:hindsightai|vectorize-io)\/hindsight$/i.test(job.url) ? [3,5,14] : [2,2,10];
        await step('Boot VM', ['start', '--tty=false', '--name=' + name, '--mount-none', '--containerd=none',
          '--cpus=' + cpus, '--memory=' + memory, '--disk=' + disk, '--set', config, 'template:ubuntu-24.04'],
          `Ubuntu 24.04 · ${cpus} CPUs · ${memory} GiB RAM · ${disk} GiB disk limit`, 900_000);
        await step('Prepare guest', [...shell, 'sudo', '-n', 'bash', '-c', setup], 'Create isolated trial account and install Git and network rules');
        await step('Clone repository', [...shell, ...guest, 'git', 'clone', '--depth=1', '--', job.url, repoDir], 'git clone --depth=1 ' + job.url);
      }
      const revision = await step('Read revision', inRepo('git rev-parse HEAD'), 'git rev-parse HEAD');
      if (!/^[a-f0-9]{40}$/.test(revision)) throw Error('Could not verify the checkout revision.');
      if (resume && revision !== job.commit) throw Error('The checkout revision has changed.');
      job.commit = revision;
      const readme = await lima(inRepo("doc=$(git ls-tree --name-only HEAD | grep -iE '^readme(\\.(md|rst|txt))?$' | head -1); if test -n \"$doc\"; then git show \"HEAD:$doc\" | head -c 7000; fi"), { signal, timeout: 8000, limit: 8000 });
      if (readme.code === 0 && !readme.truncated) job.sourceReadme = readme.stdout.slice(0, 6500);
      const detect = 'if test -f package.json; then echo node; elif test -f pyproject.toml || test -f setup.py; then echo python; elif test -f Cargo.toml; then echo rust; elif test -f index.html; then echo static; else echo other; fi';
      const kind = await step('Inspect project', inRepo(detect), 'Check root manifests, Cargo.toml and index.html');
      const recipe = defaults[kind];
      if (!recipe) throw Error('Could not identify the project layout.');
      if (plan && !resume && !Object.values(job.commands).some(Boolean)) {
        job.phase = 'Choosing a practical use case';
        save(job);
        const tree = await lima(inRepo('git ls-tree -rz HEAD'), { signal, timeout: 10000, limit: 3_000_000 });
        const files = new Set(tree.code === 0 && !tree.truncated ? tree.stdout.split('\0')
          .filter(row => /^100(?:644|755) blob /.test(row)).map(row => row.slice(row.indexOf('\t') + 1)) : []);
        const docs = job.sourceReadme ? { README: job.sourceReadme } : {};
        for (const file of ['package.json', 'index.html', 'main.py', 'app.py', 'src/App.tsx', 'src/App.jsx', 'src/App.vue', 'app.js']) {
          if (!files.has(file)) continue;
          const result = await lima(inRepo('git show HEAD:' + file + ' | head -c 4500'), { signal, timeout: 8000, limit: 5000 });
          if (result.code === 0 && !result.truncated) docs[file] = result.stdout;
        }
        job.useCase = await plan(files, { docs, url: job.url }, job.needText, signal);
        signal.throwIfAborted();
        save(job);
        if (job.useCase.runtime && job.useCase.state === 'planned') {
          job.useCase = await runServiceTrial(job.useCase, { shell, inRepo, step,
            save(update) { Object.assign(job.useCase, update); save(job); } });
          await step('Shut down VM', ['stop', name], 'Keep the disk for follow-ups and release memory', 90000);
          job.state = 'ready';
          job.phase = 'Trial complete · VM shut down';
          return;
        }
      }
      if (recipe.packages.length) {
        const packages = recipe.packages.join(' ');
        await step('Install guest tools', [...shell, 'sudo', '-n', 'bash', '-ec',
          'export DEBIAN_FRONTEND=noninteractive; apt-get -qq update && apt-get -qq install -y --no-install-recommends ' + packages], 'apt-get install ' + packages);
      }
      const scripts = kind === 'node' ? JSON.parse(await step('Read npm scripts', inRepo(`node -e 'const s=require("./package.json").scripts || {}; console.log(JSON.stringify({test:typeof s.test==="string", start:typeof s.start==="string"}))'`), 'Inspect npm test and start scripts')) : {};
      const install = job.commands.install || recipe.install;
      let test = job.commands.test || (kind === 'node' && !scripts.test ? '' : recipe.test);
      if (!test && kind === 'python') {
        const discovered = await step('Find Python tests', inRepo("git ls-files 'test_*.py' '*/test_*.py' '*_test.py' | head -n 1"), 'Look for a tracked Python test');
        if (discovered) test = '.venv/bin/python -m pip install pytest && .venv/bin/python -m pytest -q --maxfail=1';
      }
      const demo = job.commands.demo || (kind === 'node' && !scripts.start ? '' : recipe.demo);
      if (install && !(resume && job.steps.some(s => s.label === 'Install repository' && s.code === 0))) await step('Install repository', inRepo(install), install);
      if (!resume && job.useCase?.state === 'planned') {
        const selected = job.useCase;
        // The fixed guest wrapper drops privileges before entering the checkout. No network during probes.
        job.useCase = await verifyUseCase(selected, async (input, name) => {
          job.phase = name === 'example' ? 'Running the selected use case' : 'Checking a second input';
          save(job);
          const result = await lima([...shell, 'sudo', '-n', 'unshare', '--net', '--',
            'runuser', '-u', 'trial', '--', 'env', 'HOME=/srv/trial', 'CI=true', 'GIT_TERMINAL_PROMPT=0',
            'timeout', '--kill-after=3s', '90s', 'sh', '-ec',
            'cd /srv/trial/repo; export PATH=/srv/trial/repo/.venv/bin:/srv/trial/.cargo/bin:$PATH; exec "$@"',
            'check', ...invocation(selected, input, true)], { signal, timeout: 100000, limit: 4000 });
          return { ...result, seconds: Math.round(result.ms / 1000) };
        }, signal);
        save(job);
      }
      let checkError;
      if (test) {
        try { await step('Run check', inRepo(test), test); }
        catch (error) { signal.throwIfAborted(); checkError = error.message; }
      }
      if (demo && !resume) {
        await step('Start demo', [...shell, 'sudo', '-n', 'systemd-run', '--unit=workbench-demo', '--uid=trial',
          '--working-directory=' + repoDir, '--setenv=HOME=/srv/trial', '--setenv=PORT=8080', '--setenv=HOST=127.0.0.1', '/bin/bash', '-c', demo], demo);
        await step('Check demo', inRepo(`for i in {1..45}; do curl -fsS -o /dev/null --max-time 2 http://127.0.0.1:8080/ && exit 0; sleep 1; done; exit 1`), 'HTTP GET / on guest port 8080', 145_000);
        if (!await reachable(port)) throw Error('The guest responded, but the browser port is unavailable.');
        job.port = port;
      }
      job.state = 'ready';
      job.phase = checkError || (test || demo || job.useCase?.checks ? 'Trial complete' : 'Checkout ready · no functional check ran');
      if (checkError) job.checkFailed = true;
    } catch (error) {
      if (job.useCase?.state === 'planned')
        job.useCase = { ...job.useCase, state: 'open', error: signal.aborted ? 'Trial stopped.' : error.message };
      job.phase = 'Stopping VM';
      save(job);
      const stopped = await lima(['stop', '--force', name], { timeout: 90_000 });
      if (stopped.code !== 0) job.steps.push({ label: 'Stop VM', code: stopped.code, seconds: Math.round(stopped.ms / 1000), command: 'limactl stop --force', output: stopped.stderr });
      job.state = 'failed';
      job.phase = signal.aborted ? 'Trial stopped' : error.message;
    } finally {
      job.finished = now();
      delete job.owner;
      save(job);
      if (!signal.aborted) afterTrial(job.id);
    }
  }
  async function reachable(port) {
    try {
      const response = await fetch('http://127.0.0.1:' + port + '/', { redirect: 'manual', signal: AbortSignal.timeout(2500) });
      await response.body?.cancel();
      return response.status >= 200 && response.status < 400;
    } catch { return false; }
  }
  return {
    available, get,
    list() {
      return db.prepare(`SELECT id, repo_id AS repoId, data ->> '$.url' AS url, data ->> '$.state' AS state,
        data ->> '$.created' AS created, data ->> '$.commit' AS revision, data ->> '$.finished' AS finished, data ->> '$.phase' AS phase, data ->> '$.deleted' AS deleted
        FROM vm_trials ORDER BY rowid DESC`).all();
    },
    async storage() {
      return Promise.all(this.list().filter(job => !job.deleted).map(async job => {
        const { bytes } = await inventory(join(root, nameOf(job.id)));
        return { ...job, bytes };
      }));
    },
    recover() {
      for (const row of this.list()) {
        const job = get(row.id);
        if (job.activeFollowup) {
          try { process.kill(job.followupOwner, 0); }
          catch (error) {
            if (error.code !== 'ESRCH') throw error;
            Object.assign(job.followups.find(f => f.key === job.activeFollowup), {
              state:'interrupted', finished:now(), error:'The workbench stopped before saving the result.',
            });
            delete job.activeFollowup;
            delete job.followupOwner;
            save(job);
          }
        }
        if (!['running', 'deleting'].includes(row.state)) continue;
        if (job.owner) {
          try { process.kill(job.owner, 0); continue; }
          catch (error) { if (error.code !== 'ESRCH') throw error; }
        }
        delete job.owner;
        job.state = 'failed';
        job.phase = 'Workbench interrupted. Review the VM files before cleanup.';
        job.finished = now();
        save(job);
      }
    },
    async start(repo, commands = {}) {
      if (!await available()) throw conflict('Install Lima 2.3 or later to run local VMs.');
      if (repo.archived || ['watch', 'pass'].includes(repo.need?.mode)) throw conflict('Review the saved decision before starting a VM trial.');
      const values = {};
      for (const key of ['install', 'test', 'demo']) {
        const value = commands?.[key] ?? '';
        if (typeof value !== 'string' || value.length > 2000 || value.includes('\0')) throw Error('Invalid guest command.');
        values[key] = value.trim();
      }
      const previous = this.list().find(row => row.repoId === repo.id && !row.deleted);
      if (previous) throw conflict('This repository already has a VM. Review its report and clean it up first.');
      const job = { id: randomUUID(), url: repoUrl(repo.url), repoId: repo.id, state: 'running', owner: process.pid, phase: 'Starting VM', created: now(), commands: values, steps: [] };
      if (repo.need?.mode === 'confirmed') job.needText = repo.need.text;
      db.prepare('INSERT INTO vm_trials VALUES(?,?,?)').run(job.id, repo.id, JSON.stringify(job));
      const controller = new AbortController();
      controllers.set(job.id, controller);
      void provision(job, controller.signal).finally(() => controllers.delete(job.id));
      return get(job.id);
    },
    followup(id, input, review) {
      const data = followupInput.parse(input);
      atomic(db, () => {
        const job = get(id);
        const existing = job.followups?.find(f => f.key === data.key);
        if (existing) {
          if (Object.keys(data).some(k => existing[k] !== data[k])) throw conflict('Follow-up identifier already used.');
          return;
        }
        if (job.state !== 'ready' || job.deleted || !job.commit || job.activeFollowup || review?.state === 'working')
          throw conflict('A retained, idle VM is required. Wait for any active check or assessment.');
        const check = { ...data, commit:job.commit, created:now(), state:'running',
          before:review?.result || null };
        (job.followups ??= []).push(check);
        job.activeFollowup = check.key;
        job.followupOwner = process.pid;
        save(job);
        previews.delete(id);
        queueMicrotask(() => runFollowup(id, check));
      });
    },
    continueTrial(id, test = '') {
      const job = get(id);
      if (job.state !== 'ready' || job.deleted || !job.commit || job.port || job.useCase?.runtime || job.followups?.length || job.steps.some(s => s.label === 'Run check'))
        throw conflict('This VM is not awaiting a first functional check.');
      if (typeof test !== 'string' || test.length > 2000 || test.includes('\0')) throw Error('Invalid guest command.');
      job.commands.test = test.trim();
      job.state = 'running';
      job.owner = process.pid;
      job.phase = 'Testing retained checkout';
      delete job.finished;
      const lock = db.prepare("UPDATE vm_trials SET data=? WHERE id=? AND data ->> '$.state'='ready' AND data ->> '$.deleted' IS NULL")
        .run(JSON.stringify(job), id);
      if (!lock.changes) throw conflict('This VM changed. Reload the report.');
      previews.delete(id);
      const controller = new AbortController();
      controllers.set(id, controller);
      void provision(job, controller.signal, true).finally(() => controllers.delete(id));
      return get(id);
    },
    cancel(id) {
      get(id);
      const controller = controllers.get(id);
      if (!controller) throw conflict('This trial is no longer running.');
      controller.abort();
    },
    async preview(id) {
      const job = get(id);
      if (job.deleted || job.activeFollowup || ['running', 'deleting'].includes(job.state)) throw conflict('Finish or stop the trial first.');
      const data = await inventory(join(root, nameOf(id)));
      const token = randomUUID();
      previews.set(id, token);
      return { ...data, token };
    },
    async cleanup(id, token) {
      const job = get(id);
      if (job.deleted) return job;
      if (!token || previews.get(id) !== token || job.activeFollowup || ['running', 'deleting'].includes(job.state)) throw conflict('Review the VM cleanup preview first.');
      previews.delete(id);
      const before = job.state;
      job.state = 'deleting';
      job.owner = process.pid;
      const lock = db.prepare("UPDATE vm_trials SET data=? WHERE id=? AND data ->> '$.state'=? AND data ->> '$.deleted' IS NULL AND data ->> '$.activeFollowup' IS NULL")
        .run(JSON.stringify(job), id, before);
      if (!lock.changes) throw conflict('VM cleanup is already in progress.');
      try {
        const name = nameOf(id);
        const snapshot = await inventory(join(root, name));
        if (snapshot.exists) {
          const result = await lima(['delete', '--force', name], { timeout: 120_000 });
          if (result.code !== 0) throw Error(result.stderr || 'VM deletion failed.');
          if ((await inventory(join(root, name))).exists) throw Error('VM files are still present.');
        }
        job.deleted = now();
        job.allocatedBytes = snapshot.bytes;
        delete job.port;
        return job;
      } finally {
        job.state = before;
        delete job.owner;
        save(job);
      }
    },
    async demo(id) {
      const job = get(id);
      if (!job.port || job.deleted || job.state !== 'ready') throw conflict('The demo is unavailable.');
      const result = await lima(['list', '--format={{.Status}}', nameOf(id)], { timeout: 8000 });
      if (result.code !== 0 || result.stdout.trim() !== 'Running' || !await reachable(job.port)) throw conflict('The demo is no longer running.');
      return 'http://127.0.0.1:' + job.port + '/';
    },
  };
}
