import { nakamaDemo, nakamaImages } from './nakama.js';
import { nodeBundle } from './npm-packages.js';
import { readFile } from 'node:fs/promises';
import { run } from './process.js';
import { runnerImage } from '../runner/image.js';
import { pytestCollectionBlocked } from '../public/trial-evidence.js';
import { entryPoints, invocation, verifyUseCase } from './use-case.js';

function goImage(docs) {
  const version = /^go\s+(\d+\.\d+)(?:\.\d+)?\s*$/m.exec(docs['go.mod'] || '')?.[1] || '1.26';
  return 'golang:' + version + '-bookworm';
}
export function recipe(files, docs) {
  if (
    files.has('pyproject.toml') ||
    files.has('setup.py') ||
    files.has('pytest.ini') ||
    files.has('requirements.txt')
  ) {
    return {
      title: 'Python tests',
      command: ['python', '-m', 'pytest', '-q', '--disable-warnings', '--maxfail=8'],
      image: runnerImage,
    };
  }
  if (files.has('package.json')) {
    let manifest;
    try {
      manifest = JSON.parse(docs['package.json']);
    } catch {}
    if (manifest?.scripts?.test)
      return { title: 'Project test script', command: ['npm', 'test'], image: runnerImage };
    if ([...files.keys()].some((p) => /(?:^test\/.*|\.(test|spec))\.[cm]?js$/.test(p))) {
      return { title: 'Node tests', command: ['node', '--test'], image: runnerImage };
    }
  }
  if (files.has('go.mod')) {
    return {
      title: 'Offline Go tests',
      command: ['go', 'test', './...'],
      image: goImage(docs),
    };
  }
  if (files.has('Cargo.toml'))
    return {
      title: 'Offline Rust tests',
      command: ['cargo', 'test', '--offline'],
      image: 'rust:1-bookworm',
    };
  return null;
}

// Re-run identifiable archived pytest cases with their names in the new output.
export function previousFailures(log, files) {
  const cases = new Set();
  for (const line of (log || '').split('\n')) {
    const match = /^FAILED (([\w./-]+\.py)(?:::[A-Za-z_]\w*){1,2})(?=\s|$)/.exec(line);
    if (match && !match[2].startsWith('-') && files.has(match[2])) cases.add(match[1]);
  }
  return [...cases].slice(0, 8);
}
export function documentedDemo(files, docs) {
  const readme = Object.entries(docs).find(([name]) => /^readme\b/i.test(name))?.[1] || '';
  for (const match of readme.matchAll(
    /^\s*(?:\$ )?(python3?|node) (?:\.\/)?((?:examples?|demos?|samples?)\/[a-zA-Z0-9_./-]+\.(?:py|[cm]?js))\s*$/gm,
  )) {
    const [, program, path] = match;
    if (path.split('/').includes('..') || !files.has(path)) continue;
    return {
      title: 'Documented demo · ' + path,
      command: [program, path],
      image: runnerImage,
    };
  }
  const npm = /^\s*(?:\$ )?npm run (demo|example)\s*$/m.exec(readme);
  if (npm && files.has('package.json')) {
    try {
      const script = npm[1];
      if (JSON.parse(docs['package.json']).scripts?.[script])
        return {
          title: 'Documented demo · npm run ' + script,
          command: ['npm', 'run', script],
          image: runnerImage,
        };
    } catch {}
  }
  const go = /^\s*(?:\$ )?go run \.\/((?:examples?|demos?|samples?)\/[A-Za-z0-9_/-]+)\s*$/m.exec(readme);
  if (go && files.has('go.mod') && files.has(go[1] + '/main.go')) {
    const image = goImage(docs);
    return { title: 'Documented demo · ' + go[1], command: ['go', 'run', './' + go[1]], image };
  }
  const rust = /^\s*(?:\$ )?cargo run --example ([A-Za-z0-9_-]+)\s*$/m.exec(readme);
  if (
    rust &&
    files.has('Cargo.toml') &&
    (files.has('examples/' + rust[1] + '.rs') || files.has('examples/' + rust[1] + '/main.rs'))
  )
    return {
      title: 'Documented demo · ' + rust[1],
      command: ['cargo', 'run', '--offline', '--example', rust[1]],
      image: 'rust:1-bookworm',
    };
  return null;
}
// A named test or example in the recommendation is run directly, using only checkout-owned paths.
export function requestedTrial(files, question) {
  for (const match of (question || '').matchAll(
    /(?:^|[\s`"'(])((?:[\w.-]+\/)*[\w.-]+\.(?:py|[cm]?js))(?=$|[\s`"'),;:?!]|\.(?:\s|$))/g,
  )) {
    const path = match[1];
    if (!files.has(path) || path.split('/').some((part) => part === '..' || part.startsWith('-'))) continue;
    const python = path.endsWith('.py');
    if (/(^|\/)(?:test_|tests?\/)|(?:[._](?:test|spec))\./.test(path))
      return {
        title: 'Targeted test · ' + path,
        command: python ? ['python', '-m', 'pytest', '-q', '--', path] : ['node', '--test', path],
        image: runnerImage,
      };
    if (/^(?:examples?|demos?|samples?)\//.test(path))
      return {
        title: 'Targeted functional trial · ' + path,
        command: [python ? 'python' : 'node', path],
        image: runnerImage,
      };
  }
  return null;
}
function plansFor(source, url, question, overrideDemo) {
  const nakama = url?.toLowerCase() === 'https://github.com/heroiclabs/nakama';
  const requested = requestedTrial(source.files, question);
  const demo = requested || overrideDemo || documentedDemo(source.files, source.evidence.docs);
  return { nakama, requested, demo, trial: recipe(source.files, source.evidence.docs) };
}

export function requiredImages(source, job, releaseTag) {
  const { trial, requested, nakama, demo } = plansFor(source, job.url, job.followup?.question);
  const images = [trial?.image, ...(nakama && !requested ? nakamaImages(releaseTag) : [demo?.image])].filter(Boolean);
  if (!job.followup && !job.revisit && !images.includes(runnerImage) &&
      entryPoints(source.files).some(p => /\.(?:[cm]?js|py)$/.test(p)) && !trial)
    images.push(runnerImage);
  return images;
}
export async function tryRepository(source, id, revisit, url, releaseTag, question, automation) {
  const { nakama, requested, demo, trial } = plansFor(source, url, question, automation?.demo);
  if (automation?.tests?.length && trial?.command.includes('pytest')) {
    trial.title = 'Selected Python tests';
    trial.command = [
      'python',
      '-m',
      'pytest',
      '-q',
      '--disable-warnings',
      '--maxfail=8',
      ...(automation.isolate ? ['--noconftest'] : []),
      '--',
      ...automation.tests,
    ];
  }
  let bundle, dependencyError;
  const useCase = automation?.useCase;
  const needsBundle = (plan) => ['npm', 'node'].includes(plan?.command[0]);
  if (needsBundle(trial) || needsBundle(demo) || useCase?.method.startsWith('node')) {
    try {
      bundle = await nodeBundle(source);
      if (bundle && automation?.legacyPeers) bundle.legacyPeers = true;
    } catch (error) {
      dependencyError = error.message;
    }
  }
  function execute(plan, runId) {
    if (needsBundle(plan) && dependencyError)
      return {
        state: 'ungeprüft',
        scope: plan.title,
        command: plan.command.join(' '),
        log: 'Could not prepare dependencies. ' + dependencyError,
      };
    const prepared = needsBundle(plan) ? bundle : plan.command[0] === 'python' ? automation?.python : null;
    return runTrial(prepared?.path || source.archive, runId, plan, prepared);
  }
  const suite = runSuite(source, id, revisit, nakama, trial, execute);
  const scenario =
    nakama && !requested ? nakamaDemo(id, releaseTag) : demo ? execute(demo, id + '-demo') : null;
  const [result, practical] = await Promise.all([suite, scenario]);
  // Only identify fixed lab recipes. User-selected paths and tailored demos stay private.
  if (trial && !automation?.tests?.length)
    result.standardCheck = trial.command[0] === 'go' && trial.command.includes('-vet=off')
      ? 'nakama-go' : trial.command[0] === 'cargo' ? 'rust' : trial.command[0];
  if (practical && !requested && !automation?.demo)
    practical.standardCheck = nakama ? 'nakama-demo' : 'demo';
  if (practical && (requested || !result.scenario)) result.scenario = practical;
  if (useCase) {
    const runtime = useCase.method.split('-')[0];
    const prepared = runtime === 'node' ? bundle : runtime === 'python' ? automation.python : null;
    const image = runtime === 'rust' ? 'rust:1-bookworm' : runtime === 'go' ? goImage(source.evidence.docs) : runnerImage;
    result.useCase = await verifyUseCase(useCase, async (input, name) => {
      if (runtime === 'node' && dependencyError) return { code: 78, stderr: dependencyError };
      const step = await runTrial(prepared?.path || source.archive, id + '-' + name, {
        title: useCase.task, image, command: invocation(useCase, input),
        capture: true, runtime, signal: automation.signal,
      }, prepared);
      return step.captured || { code: null, stderr: step.log };
    }, automation.signal);
  }
  return result;
}
async function runSuite(source, id, revisit, nakama, trial, execute) {
  if (!trial)
    return {
      state: 'ungeprüft',
      scope: 'No runnable test recipe is available for this project layout.',
    };
  // These upstream packages run without the separate server/database integration environment.
  const packages = ['console/acl', 'internal/cronexpr', 'internal/skiplist', 'iap', 'social'];
  if (
    nakama &&
    trial.command[0] === 'go' &&
    packages.every((dir) => [...source.files.keys()].some((path) => path.startsWith(dir + '/')))
  ) {
    trial.title = 'Nakama checkout · five selected Go packages without a database';
    trial.command = ['go', 'test', '-vet=off', ...packages.map((dir) => './' + dir)];
  }
  const result = await execute(trial, id);
  if (
    source.files.has('engine/src/mimvox_engine/textimport.py') &&
    source.files.has('engine/src/mimvox_engine/registry.py')
  ) {
    const script = await readFile(new URL('../runner/mimvox-import.py', import.meta.url), 'utf8');
    result.scenario = await runTrial(source.archive, id + '-text', {
      title: 'Import a German audiobook draft',
      command: ['python', '-c', script],
      display: 'MimVox text import with an eight-word German sample',
      image: trial.image,
    });
    result.scenario.standardCheck = 'mimvox-import';
  }
  if (revisit && trial.command.includes('pytest')) {
    const cases = previousFailures(revisit.previousLog, source.files);
    if (cases.length) {
      result.repeated = await execute(
        {
          title: 'Rerun previously failing test cases',
          image: trial.image,
          command: ['python', '-m', 'pytest', '-v', '--disable-warnings', '--', ...cases],
        },
        id + '-repeat',
      );
    }
  }
  return result;
}

export function pytestNotRun(code, log) {
  if ([3, 4, 5].includes(code)) return true;
  if (code === 1 && pytestCollectionBlocked(log)) return true;
  if (code === 2 && /ModuleNotFoundError|ImportError|during collection/i.test(log)) return true;
  return code === 0 && /\d+ (?:skipped|xfailed)\b/.test(log) && !/\d+ (?:passed|xpassed)\b/.test(log);
}

export async function runTrial(archive, id, trial, bundle) {
  const ctx = process.env.LAB_DOCKER_CONTEXT;
  const docker = ctx ? ['--context', ctx] : [];
  const name = 'worth-probe-' + id;
  const image = await run('docker', [...docker, 'image', 'inspect', '--format', '{{.Id}}', trial.image], {
    timeout: 15_000,
  });
  const base = { scope: trial.title, command: trial.display || trial.command.join(' '), image: trial.image };
  if (image.code !== 0)
    return {
      ...base,
      state: 'ungeprüft',
      log: 'Docker or the trial environment is unavailable. ' + image.stderr.slice(-500),
    };
  // Only the archive and a read-only dependency volume cross into the container.
  const python = bundle?.kind === 'python' ? bundle : null;
  const setup =
    bundle && !python
      ? 'tar xf - && mkdir work && cd work && tar xzf ../source.tar.gz --no-same-owner --no-same-permissions && cp ../offline-lock.json package-lock.json && npm ci --offline --ignore-scripts --no-audit --no-fund' +
        (bundle.runtimeOnly ? ' --omit=dev' : '') +
        (bundle.legacyPeers ? ' --legacy-peer-deps' : '')
      : 'mkdir work && cd work && tar xzf - --no-same-owner --no-same-permissions' +
        (python
          ? ' && python -I -m venv --system-site-packages --without-pip /opt/lab/venv && export PATH=/opt/lab/venv/bin:$PATH PIP_NO_INDEX=1 PIP_DISABLE_PIP_VERSION_CHECK=1' +
            (python.volume
              ? ' && python -I -m pip install -q --no-compile --no-deps --no-index /wheels/*.whl'
              : '') +
            (python.install
              ? ' && python -I -m pip install --no-index --no-deps --no-compile --no-build-isolation -e .'
              : '') +
            ' && echo "LAB_SETUP_COMPLETE"'
          : '');
  const args = [
    'run',
    '--pull=never',
    '-i',
    '--rm',
    '--name',
    name,
    '--network=none',
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges',
    '--read-only',
    '--user=65534:65534',
    '--cpus=2',
    '--memory=2g',
    '--memory-swap=2g',
    '--pids-limit=160',
    '--log-driver=none',
    '--ulimit',
    'nofile=1024:1024',
    '--tmpfs',
    '/tmp:rw,nosuid,nodev,size=1152m,mode=1777',
    ...(python ? ['--tmpfs', '/opt/lab:rw,exec,nosuid,nodev,size=640m,mode=1777'] : []),
    ...(python?.volume
      ? ['--mount', 'type=volume,source=' + python.volume + ',target=/wheels,readonly']
      : []),
    ...(python?.importPaths?.length
      ? ['-e', 'PYTHONPATH=' + python.importPaths.map((path) => '/tmp/work/' + path).join(':')]
      : []),
    ...(['go', 'rust'].includes(trial.runtime) || trial.command[0] === 'go' || trial.command[0] === 'cargo'
      ? [
          '--tmpfs',
          '/tmp/build:rw,exec,nosuid,nodev,size=384m,mode=1777',
          '-e',
          'TMPDIR=/tmp/build',
          '-e',
          'GOFLAGS=-p=1',
          '-e',
          'CARGO_TARGET_DIR=/tmp/build/cargo-target',
        ]
      : []),
    '--workdir=/tmp',
    '-e',
    'HOME=/tmp',
    '-e',
    'CI=true',
    '-e',
    'OPENBLAS_NUM_THREADS=1',
    '-e',
    'GOPROXY=off',
    '-e',
    'GOCACHE=/tmp/go-cache',
    '-e',
    'GOPATH=/tmp/go',
    '-e',
    'GOTOOLCHAIN=local',
    '-e',
    'CARGO_HOME=/tmp/cargo',
    '--entrypoint=timeout',
    trial.image,
    '-k',
    '3',
    '180',
    'sh',
    '-c',
    (trial.capture ? '{ ' + setup + '; } >&2' : setup) + '; result=$?; [ "$result" = 0 ] || exit 78; exec "$@"',
    'trial',
    ...trial.command,
  ];
  const result = await run('docker', [...docker, ...args], {
    inputFile: archive,
    signal: trial.signal,
    onStdout: trial.onStdout,
    timeout: 205_000,
    limit: 9000,
  });
  if (result.timedOut || trial.signal?.aborted) await run('docker', [...docker, 'rm', '-f', name], { timeout: 10_000 });
  trial.signal?.throwIfAborted();
  if (trial.capture) return { captured: { ...result, seconds: Math.round(result.ms / 1000) } };
  const noRun = result.timedOut || [78, 124, 125, 126, 127, 137].includes(result.code) || result.code == null;
  const log = [result.stdout, result.stderr].filter(Boolean).join('\n').trim().slice(-11000);
  const empty = trial.command.includes('pytest')
    ? pytestNotRun(result.code, log)
    : /(?:^|\n)(?:ℹ tests 0|# tests 0|1\.\.0)(?:\n|$)/.test(log);
  const goSetup =
    trial.command[0] === 'go' &&
    result.code !== 0 &&
    /no space left on device|module lookup disabled|go.mod requires go >=|connection refused|cannot find module providing package/.test(
      log,
    );
  return {
    ...base,
    ...(bundle ? { setupComplete: !noRun } : {}),
    imageId: image.stdout.trim(),
    state: noRun || empty || goSetup ? 'ungeprüft' : result.code === 0 ? 'bestanden' : 'fehlgeschlagen',
    code: result.code,
    seconds: Math.round(result.ms / 1000),
    timedOut: result.timedOut || result.code === 124,
    log,
  };
}
