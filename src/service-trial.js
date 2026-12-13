import { readFile } from 'node:fs/promises';

const repo = '/srv/trial/repo';
const directory = '--working-directory=' + repo;
const node = { packages: 'nodejs npm',
  install: 'npm install --prefix /srv/trial/runtime node@22; export PATH=/srv/trial/runtime/node_modules/.bin:$PATH; if test -f package-lock.json; then npm ci; else npm install; fi',
  env: ['PATH=/srv/trial/runtime/node_modules/.bin:/usr/local/bin:/usr/bin:/bin'] };
const python = { packages: 'python3-venv', install: 'python3 -m venv .venv && .venv/bin/python -m pip install --no-cache-dir uvicorn ' };
const address = ['--host', '127.0.0.1', '--port', '8888'];
const browserPackages = 'python3-venv libnss3 libnspr4 libatk1.0-0t64 libatk-bridge2.0-0t64 libx11-6 libxcomposite1 libxdamage1 libxext6 libxfixes3 libxrandr2 libgbm1 libxcb1 libxkbcommon0 libasound2t64 libcups2t64 libdrm2 libpango-1.0-0 libcairo2 fonts-liberation';
const browserInstall = 'python3 -m venv /srv/browser/.venv && /srv/browser/.venv/bin/python -m pip install --no-cache-dir playwright==1.61.0 && /srv/browser/.venv/bin/playwright install --only-shell chromium';
const memoryEnv = 'HINDSIGHT_API_LLM_PROVIDER=none HINDSIGHT_API_RERANKER_PROVIDER=rrf HINDSIGHT_API_EMBEDDINGS_PROVIDER=onnx HINDSIGHT_API_EMBEDDINGS_ONNX_DIMENSIONS=384 HINDSIGHT_API_DATABASE_URL=pg0 HF_HUB_DISABLE_XET=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 TOKENIZERS_PARALLELISM=false HF_HUB_DISABLE_TELEMETRY=1'.split(' ');

function recipe(plan) {
  switch (plan.runtime) {
    case 'hindsight': return { packages: 'python3-venv libgomp1 libicu74 libpq5',
      install: python.install + "'./hindsight-api-slim[embedded-db,local-onnx]'",
      start: [repo + '/.venv/bin/hindsight-api', ...address, '--workers', '1'], env: memoryEnv };
    case 'npm': return { ...node, start: ['/usr/bin/npm', 'start'] };
    case 'vite': return { ...node, start: [repo + '/node_modules/.bin/vite', ...address, '--strictPort'] };
    case 'static': return { packages: '', start: ['/usr/bin/python3', '-I', '-m', 'http.server', '8888', '--bind', '127.0.0.1'] };
    case 'requirements':
    case 'python': return { packages: python.packages, install: python.install + (plan.runtime === 'requirements' ? '-r requirements.txt' : '.'),
      start: [repo + '/.venv/bin/uvicorn', plan.entry.slice(0, -3) + ':app', ...address] };
    default: throw Error('Unsupported runtime.');
  }
}

// The guest returns observations only. An echo, any matching hit below rank one,
// a dirty baseline, or an incomplete cycle must not count as a successful recall.
export function compareService(plan, before, after) {
  if (['form', 'query'].includes(plan.method)) {
    if (!Array.isArray(after) || after.length !== 2 || after.some(v => typeof v !== 'string' || !v.trim()))
      throw Error('Missing or unreadable result.');
    const checks = ['example','control'].map((name, i) => ({
      name, actual: after[i], matched: after[i].trim() === plan[name].expected,
    }));
    const matches = checks.filter(c => c.matched).length;
    return { ...plan, checks, matches, state: matches === 2 ? 'verified' : 'mismatch' };
  }
  const web = plan.method === 'browser';
  if (!Array.isArray(before) || !Array.isArray(after) ||
      (!web && (before.length !== 2 || after.length !== 2)) ||
      [...before, ...after].some(v => !(typeof v === 'string' || (!web && v === null))))
    throw Error('Incomplete service observations.');
  const samples = [plan.example, plan.control];
  const checks = samples.map(({ expected, input }, i) => {
    const other = samples[1 - i].expected;
    const previous = web ? before.find(v => v.includes(expected)) : before[i];
    const actual = web ? after.find(v => v.includes(expected)) : after[i];
    const matched = !!actual && actual.includes(web ? input : expected) && !actual.includes(other);
    return { name: i ? 'control' : 'example', before: previous ?? null, actual: actual ?? '',
      matched: previous == null ? matched : null };
  });
  const matches = checks.filter(c => c.matched).length;
  const dirty = checks.some(c => c.matched === null);
  return { ...plan, checks, matches, state: dirty ? 'open' : matches === 2 ? 'verified' : 'mismatch',
    ...(dirty ? { error: 'The initial lookup was not empty. Persistence is unverified.' } : {}) };
}

export async function runServiceTrial(plan, { shell, inRepo, step, save }) {
  const web = plan.method === 'browser' || plan.method === 'form';
  const client = await readFile(new URL('../runner/service-probe.py', import.meta.url), 'utf8');
  const app = recipe(plan);
  const admin = [...shell, 'sudo', '-n'];
  const user = [...admin, '-H', '-u', 'browser', '--'];
  const packages = [...new Set([app.packages, web ? browserPackages : ''].join(' ').trim().split(' '))].join(' ');
  await step('Prepare test client', [...admin, 'bash', '-ec',
    'useradd -m -d /srv/browser browser\n' + (packages ?
      'export DEBIAN_FRONTEND=noninteractive; apt-get -qq update && apt-get -qq install -y --no-install-recommends ' + packages : '')],
    'Create separate guest client' + (packages ? ' · apt-get install ' + packages : ''), 600_000);
  if (web) await step('Install guest browser', [...user, 'bash', '-ec', browserInstall], 'Playwright and headless Chromium in the VM', 480_000);
  if (app.install) await step('Install service', inRepo(app.install), app.install, 900_000);
  const samples = [plan.example, plan.control];
  async function observe(label, action, summary) {
    const data = { route: action === 'ready' ? { ...plan.route, unit } : plan.route, samples: action === 'ready' ? [] :
      samples.map(({ input, stored }) => action === 'write' ? { input, stored } : { input }) };
    const python = web && action !== 'ready' ? '/srv/browser/.venv/bin/python' : '/usr/bin/python3';
    const raw = await step(label, [...user, python, '-I', '-c', client, action, JSON.stringify(data)], summary,
      action === 'ready' ? 200_000 : 100_000);
    return JSON.parse(raw);
  }
  let unit;
  async function start(restart = false) {
    unit = restart ? 'workbench-restarted' : 'workbench-service';
    const env = ['HOME=/srv/trial', 'PORT=8888', 'HOST=127.0.0.1', 'CI=true', ...(app.env || [])];
    if (restart && plan.runtime === 'hindsight') env.push('HF_HUB_OFFLINE=1');
    await step(restart ? 'Restart service' : 'Start service', [...admin, 'systemd-run', '--collect', '--unit=' + unit, '--uid=trial',
      '--property=TimeoutStopSec=30s', directory, ...env.map(v => '--setenv=' + v), ...app.start],
      [...env, ...app.start].join(' '));
    if (await observe('Wait for service', 'ready', 'Guest HTTP · 127.0.0.1:8888' + (plan.route.ready || plan.route.page || '/health')) !== true)
      throw Error('Service was not ready.');
  }
  async function stop() {
    await step('Stop service', [...admin, 'systemctl', 'stop', unit], 'systemctl stop ' + unit, 60000);
  }
  await start();
  // Dependency/model downloads are complete. Keep both parties on guest loopback.
  await step('Restrict test to this VM', [...admin, 'bash', '-ec', [
    'nft add table inet probe',
    "nft 'add chain inet probe output { type filter hook output priority -1; policy accept; }'",
    'for account in trial browser; do nft add rule inet probe output meta skuid "$(id -u "$account")" oifname != lo reject; done',
  ].join('\n')], 'Only guest loopback during functional checks');
  let result;
  if (plan.method === 'form' || plan.method === 'query') {
    const values = await observe('Read two results', plan.method, web ? 'Chromium · fill and submit two examples' : 'Two separate API queries');
    result = compareService(plan, [], values);
  } else if (web) {
    const observed = await observe('Submit two entries and reload', 'browser', 'Chromium · submit both entries, reload and inspect visible rows');
    result = compareService(plan, observed.before, observed.after);
  } else {
    const before = await observe('Check empty baseline', 'before', 'Look up both questions before writing');
    if (!Array.isArray(before) || before.length !== 2 || before.some(v => v !== null))
      throw Error('The initial lookup was not empty. No entries were written.');
    save({ baseline: true });
    const writes = await observe('Store two facts', 'write', 'Two separate POST requests');
    if (writes?.length !== 2 || !writes.every(v => v === true)) throw Error('Unconfirmed writes.');
    save({ writes: 2 });
    await stop();
    await start(true);
    save({ restarted: true });
    const after = await observe('Check first results', 'after', 'Ask both questions over new connections without the expected values');
    result = compareService(plan, before, after);
  }
  await stop();
  await step('Release test network rules', [...admin, 'nft', 'delete', 'table', 'inet', 'probe'], 'Restore the guest network for follow-ups');
  return result;
}
