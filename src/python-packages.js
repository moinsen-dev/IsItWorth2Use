import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { run } from './process.js';
import { runnerImage } from '../runner/image.js';

// Parse data, never a project's setup.py. The host never imports checkout code.
const parse = `import json,sys,tomllib
doc=tomllib.loads(sys.stdin.read())
project=doc.get("project", {})
extras=project.get("optional-dependencies", {})
groups=doc.get("dependency-groups", {})
print(json.dumps({"package":"project" in doc or "build-system" in doc,
 "build":doc.get("build-system",{}).get("requires",[]),
 "runtime":project.get("dependencies",[]),
 "tests":[item for collection in (extras,groups) for group in ("dev","test","tests","testing") for item in collection.get(group,[])]}))`;

export function wheelSpec(value) {
  if (typeof value !== 'string' || value.length > 160 || /[\r\n]/.test(value)) return null;
  const spec = value.trim();
  // No pip options, paths, URLs, markers or direct references.
  return /^[a-z0-9][a-z0-9._-]*(?:\[[a-z0-9_.,-]+\])?(?:\s*(?:==|~=|!=|>=|<=|>|<)\s*[a-z0-9.*+_-]+(?:\s*,\s*(?:==|~=|!=|>=|<=|>|<)\s*[a-z0-9.*+_-]+)*)?$/i.test(
    spec,
  )
    ? spec
    : null;
}

export async function pythonManifest(source) {
  const read = async (name) => {
    const file = source.files.get(name);
    if (!file || file.size > 250000) return '';
    const result = await run(
      'git',
      ['-C', join(dirname(source.archive), 'repo'), 'cat-file', 'blob', file.oid],
      { limit: 260000 },
    );
    return result.code === 0 && !result.truncated ? result.stdout : '';
  };
  const manifest = await read('pyproject.toml');
  let packaged = false,
    build = [],
    runtime = [],
    tests = [];
  if (manifest) {
    const result = await run('python3', ['-I', '-c', parse], {
      input: manifest,
      timeout: 5000,
      limit: 120000,
    });
    if (result.code || result.truncated) throw Error('Could not read pyproject.toml with Python 3.11+.');
    ({ package: packaged, build, runtime, tests } = JSON.parse(result.stdout));
  }
  const hasSetup = packaged || source.files.has('setup.py');
  if (hasSetup && !build.length) build = ['setuptools', 'wheel'];
  if (build.some((s) => /^hatchling\b/i.test(s))) build.push('editables');
  const requirements = (await read('requirements.txt'))
    .split(/\r?\n/)
    .map((s) => s.replace(/\s*#.*$/, ''))
    .filter(Boolean);
  const declared = [...runtime, ...requirements, ...tests];
  const supported = [...new Set(declared.map(wheelSpec).filter(Boolean))];
  const packages = supported.slice(0, 120);
  if (build.length > 12 || !build.every(wheelSpec))
    throw Error('Unsupported build requirements. Only public Python wheel specifications are allowed.');
  return {
    hasSetup,
    build,
    packages,
    omitted: declared.filter((s) => !wheelSpec(s)).length + supported.length - packages.length,
  };
}

export function wheelSelection(manifest, selected) {
  const wanted = selected.filter((spec) => manifest.packages.includes(spec)).slice(0, 32);
  return [...new Set([...manifest.build, ...wanted])];
}

// The networked container only sees validated dependency names. Foreign project
// code and package installation run later, offline, with a read-only wheel volume.
export async function withWheels(specs, work, execute = run) {
  if (!specs.length) return work(null);
  if (!specs.every(wheelSpec) || specs.length > 44) throw Error('Invalid Python dependency selection.');
  const volume = 'worth-wheels-' + randomUUID();
  const ctx = process.env.LAB_DOCKER_CONTEXT;
  const docker = (args, options) => execute('docker', [...(ctx ? ['--context', ctx] : []), ...args], options);
  const made = await docker(['volume', 'create', volume], { timeout: 15000 });
  if (made.code !== 0) throw Error('The Docker wheel workspace could not be created.');
  try {
    const result = await docker(
      [
        'run',
        '--rm',
        '--name',
        volume,
        '--pull=never',
        '--read-only',
        '--cap-drop=ALL',
        '--security-opt=no-new-privileges',
        '--pids-limit=64',
        '--memory=1g',
        '--cpus=2',
        '--tmpfs',
        '/tmp:rw,noexec,nosuid,nodev,size=512m,mode=1777',
        '--mount',
        'type=volume,source=' + volume + ',target=/wheels',
        '--entrypoint',
        'timeout',
        runnerImage,
        '-k',
        '3',
        '115',
        'sh',
        '-ec',
        'python -I -m pip --isolated --disable-pip-version-check download --no-cache-dir --no-input --only-binary=:all: --index-url https://pypi.org/simple -q -d /tmp/download "$@" && cp /tmp/download/*.whl /wheels/',
        'resolve',
        ...specs,
      ],
      { timeout: 130000, limit: 2400 },
    );
    if (result.timedOut) await docker(['rm', '-f', volume], { timeout: 10000 });
    if (result.code !== 0 || result.timedOut)
      throw Error('Wheel preparation failed. ' + result.stderr.slice(-800));
    return await work(volume);
  } finally {
    const cleanup = await docker(['volume', 'rm', volume], { timeout: 15000 });
    if (cleanup.code !== 0) throw Error('Could not remove temporary wheel volume ' + volume + '.');
  }
}
