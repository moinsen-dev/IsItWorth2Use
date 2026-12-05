import { nodeBundle } from './npm-packages.js';
import { readFile } from 'node:fs/promises';
import { run } from './process.js';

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
  if (files.has('go.mod'))
    return { title: 'Go-Tests ohne Netz', command: ['go', 'test', './...'], image: 'golang:1.26-bookworm' };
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
export async function tryRepository(source, id, revisit) {
  const trial = recipe(source.files, source.evidence.docs);
  if (!trial)
    return {
      state: 'ungeprüft',
      scope: 'Für diesen Projektaufbau ist kein ausführbares Testverfahren hinterlegt.',
    };
  let bundle;
  if (trial.command[0] === 'npm' || trial.command[0] === 'node') {
    try {
      bundle = await nodeBundle(source);
    } catch (e) {
      return {
        state: 'ungeprüft',
        scope: trial.title,
        command: trial.command.join(' '),
        log: 'Abhängigkeiten konnten nicht vorbereitet werden. ' + e.message,
      };
    }
  }
  const result = await runTrial(bundle?.path || source.archive, id, trial, bundle);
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

async function runTrial(archive, id, trial, bundle) {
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
    ? 'tar xf - && mkdir work && cd work && tar xzf ../source.tar.gz --no-same-owner --no-same-permissions && cp ../offline-lock.json package-lock.json && npm ci --offline --ignore-scripts --no-audit --no-fund'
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
    timeout: 205_000,
    limit: 9000,
  });
  if (result.timedOut) await run('docker', [...docker, 'rm', '-f', name], { timeout: 10_000 });
  const noRun = result.timedOut || [78, 124, 125, 126, 127, 137].includes(result.code) || result.code == null;
  const log = [result.stdout, result.stderr].filter(Boolean).join('\n').trim().slice(-11000);
  const empty = trial.command.includes('pytest')
    ? [4, 5].includes(result.code) || (result.code === 2 && /ModuleNotFoundError|ImportError/.test(log))
    : /(?:^|\n)(?:ℹ tests 0|# tests 0|1\.\.0)(?:\n|$)/.test(log);
  return {
    ...base,
    imageId: image.stdout.trim(),
    state: noRun || empty ? 'ungeprüft' : result.code === 0 ? 'bestanden' : 'fehlgeschlagen',
    code: result.code,
    seconds: Math.round(result.ms / 1000),
    timedOut: result.timedOut || result.code === 124,
    log,
  };
}
