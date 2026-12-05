import { nakamaDemo } from './nakama.js';
import { nodeBundle } from './npm-packages.js';
import { readFile } from 'node:fs/promises';
import { run } from './process.js';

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
      title: 'Python-Tests',
      command: ['python', '-m', 'pytest', '-q', '--disable-warnings', '--maxfail=8'],
      image: 'itisworth2use-runner:1',
    };
  }
  if (files.has('package.json')) {
    let manifest;
    try {
      manifest = JSON.parse(docs['package.json']);
    } catch {}
    if (manifest?.scripts?.test)
      return { title: 'Testskript des Projekts', command: ['npm', 'test'], image: 'itisworth2use-runner:1' };
    if ([...files.keys()].some((p) => /(?:^test\/.*|\.(test|spec))\.[cm]?js$/.test(p))) {
      return { title: 'Node-Tests', command: ['node', '--test'], image: 'itisworth2use-runner:1' };
    }
  }
  if (files.has('go.mod')) {
    return {
      title: 'Go-Tests ohne Netz',
      command: ['go', 'test', './...'],
      image: goImage(docs),
    };
  }
  if (files.has('Cargo.toml'))
    return {
      title: 'Rust-Tests ohne Netz',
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
      title: 'Dokumentierte Demo · ' + path,
      command: [program, path],
      image: 'itisworth2use-runner:1',
    };
  }
  const npm = /^\s*(?:\$ )?npm run (demo|example)\s*$/m.exec(readme);
  if (npm && files.has('package.json')) {
    try {
      const script = npm[1];
      if (JSON.parse(docs['package.json']).scripts?.[script])
        return {
          title: 'Dokumentierte Demo · npm run ' + script,
          command: ['npm', 'run', script],
          image: 'itisworth2use-runner:1',
        };
    } catch {}
  }
  const go = /^\s*(?:\$ )?go run \.\/((?:examples?|demos?|samples?)\/[A-Za-z0-9_/-]+)\s*$/m.exec(readme);
  if (go && files.has('go.mod') && files.has(go[1] + '/main.go')) {
    const image = goImage(docs);
    return { title: 'Dokumentierte Demo · ' + go[1], command: ['go', 'run', './' + go[1]], image };
  }
  const rust = /^\s*(?:\$ )?cargo run --example ([A-Za-z0-9_-]+)\s*$/m.exec(readme);
  if (
    rust &&
    files.has('Cargo.toml') &&
    (files.has('examples/' + rust[1] + '.rs') || files.has('examples/' + rust[1] + '/main.rs'))
  )
    return {
      title: 'Dokumentierte Demo · ' + rust[1],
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
        title: 'Gezielter Test · ' + path,
        command: python ? ['python', '-m', 'pytest', '-q', '--', path] : ['node', '--test', path],
        image: 'itisworth2use-runner:1',
      };
    if (/^(?:examples?|demos?|samples?)\//.test(path))
      return {
        title: 'Gezielte Funktionsprobe · ' + path,
        command: [python ? 'python' : 'node', path],
        image: 'itisworth2use-runner:1',
      };
  }
  return null;
}
export async function tryRepository(source, id, revisit, url, releaseTag, question) {
  const nakama = url?.toLowerCase() === 'https://github.com/heroiclabs/nakama';
  const requested = requestedTrial(source.files, question);
  const demo = requested || documentedDemo(source.files, source.evidence.docs);
  const trial = recipe(source.files, source.evidence.docs);
  let bundle, dependencyError;
  const needsBundle = (plan) => ['npm', 'node'].includes(plan?.command[0]);
  if (needsBundle(trial) || needsBundle(demo)) {
    try {
      bundle = await nodeBundle(source);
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
        log: 'Abhängigkeiten konnten nicht vorbereitet werden. ' + dependencyError,
      };
    const prepared = needsBundle(plan) ? bundle : null;
    return runTrial(prepared?.path || source.archive, runId, plan, prepared);
  }
  const suite = runSuite(source, id, revisit, nakama, trial, execute);
  const scenario =
    nakama && !requested ? nakamaDemo(id, releaseTag) : demo ? execute(demo, id + '-demo') : null;
  const [result, practical] = await Promise.all([suite, scenario]);
  if (practical && (requested || !result.scenario)) result.scenario = practical;
  return result;
}
async function runSuite(source, id, revisit, nakama, trial, execute) {
  if (!trial)
    return {
      state: 'ungeprüft',
      scope: 'Für diesen Projektaufbau ist kein ausführbares Testverfahren hinterlegt.',
    };
  // These upstream packages run without the separate server/database integration environment.
  const packages = ['console/acl', 'internal/cronexpr', 'internal/skiplist', 'iap', 'social'];
  if (
    nakama &&
    trial.command[0] === 'go' &&
    packages.every((dir) => [...source.files.keys()].some((path) => path.startsWith(dir + '/')))
  ) {
    trial.title = 'Nakama-Checkout · fünf Go-Pakete ohne Datenbank (Auswahl)';
    trial.command = ['go', 'test', '-vet=off', ...packages.map((dir) => './' + dir)];
  }
  const result = await execute(trial, id);
  if (
    source.files.has('engine/src/mimvox_engine/textimport.py') &&
    source.files.has('engine/src/mimvox_engine/registry.py')
  ) {
    const script = await readFile(new URL('../runner/mimvox-import.py', import.meta.url), 'utf8');
    result.scenario = await runTrial(source.archive, id + '-text', {
      title: 'Deutsche Hörbuchvorlage importieren',
      command: ['python', '-c', script],
      display: 'MimVox-Textimport mit einer deutschen Acht-Wort-Probe',
      image: trial.image,
    });
  }
  if (revisit && trial.command.includes('pytest')) {
    const cases = previousFailures(revisit.previousLog, source.files);
    if (cases.length) {
      result.repeated = await runTrial(source.archive, id + '-repeat', {
        title: 'Erneuter Lauf früher fehlgeschlagener Testfälle',
        image: trial.image,
        command: ['python', '-m', 'pytest', '-v', '--disable-warnings', '--', ...cases],
      });
    }
  }
  return result;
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
      log: 'Docker oder Prüfumgebung fehlt. ' + image.stderr.slice(-500),
    };
  // Only the archive crosses into the container. A remote Docker context needs no host mounts.
  const setup = bundle
    ? 'tar xf - && mkdir work && cd work && tar xzf ../source.tar.gz --no-same-owner --no-same-permissions && cp ../offline-lock.json package-lock.json && npm ci --offline --ignore-scripts --no-audit --no-fund' +
      (bundle.runtimeOnly ? ' --omit=dev' : '')
    : 'mkdir work && cd work && tar xzf - --no-same-owner --no-same-permissions';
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
    ...(trial.command[0] === 'go' || trial.command[0] === 'cargo'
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
    setup + '; result=$?; [ "$result" = 0 ] || exit 78; exec "$@"',
    'trial',
    ...trial.command,
  ];
  const result = await run('docker', [...docker, ...args], {
    inputFile: archive,
    onStdout: trial.onStdout,
    timeout: 205_000,
    limit: 9000,
  });
  if (result.timedOut) await run('docker', [...docker, 'rm', '-f', name], { timeout: 10_000 });
  const noRun = result.timedOut || [78, 124, 125, 126, 127, 137].includes(result.code) || result.code == null;
  const log = [result.stdout, result.stderr].filter(Boolean).join('\n').trim().slice(-11000);
  const empty = trial.command.includes('pytest')
    ? [4, 5].includes(result.code) || (result.code === 2 && /ModuleNotFoundError|ImportError/.test(log))
    : /(?:^|\n)(?:ℹ tests 0|# tests 0|1\.\.0)(?:\n|$)/.test(log);
  const goSetup =
    trial.command[0] === 'go' &&
    result.code !== 0 &&
    /no space left on device|module lookup disabled|go.mod requires go >=|connection refused|cannot find module providing package/.test(
      log,
    );
  return {
    ...base,
    imageId: image.stdout.trim(),
    state: noRun || empty || goSetup ? 'ungeprüft' : result.code === 0 ? 'bestanden' : 'fehlgeschlagen',
    code: result.code,
    seconds: Math.round(result.ms / 1000),
    timedOut: result.timedOut || result.code === 124,
    log,
  };
}
