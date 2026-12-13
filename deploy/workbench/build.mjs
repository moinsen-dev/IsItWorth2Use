import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = fileURLToPath(new URL('../..', import.meta.url));
process.chdir(root);
const { version } = JSON.parse(await readFile('package.json', 'utf8'));
if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('A stable release version is required.');
const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const out = resolve('dist/workbench');
const stage = await mkdtemp(join(tmpdir(), 'worth-release-'));
const files = [];
const vendors = new Set();

// No recursive copy from a checkout. Only reviewed runtime assets and bundled entry points.
async function include(name, data) {
  const file = join(stage, name);
  if (/(?:\/(?:Users|home)\/[\w.-]+\/|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|moinsen-dev\/IsItWorth2Use|\.cfargotunnel\.com|sourceMappingURL=)/.test(data.toString()))
    throw Error('Unexpected private or debug material in ' + name);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, data);
  await chmod(file, 0o644);
  await utimes(file, 946684800, 946684800);
  files.push(name);
}

async function bundle(entry, output, browser = false) {
  const { outputFiles, metafile } = await build({
    entryPoints: [entry],
    bundle: true, minify: true, write: false, metafile: true, legalComments: 'inline',
    platform: browser ? 'browser' : 'node', format: 'esm', target: browser ? 'es2022' : 'node22',
    define: { 'process.env.ISITWORTH2USE_BUILD': '"installer"' },
    banner: browser ? {} : { js: 'import {createRequire} from "node:module";const require=createRequire(import.meta.url);' },
    plugins: browser ? [{
      name: 'workbench-assets',
      setup(api) {
        api.onResolve({ filter: /^\.\/repository-url\.js$/ }, () => ({ path: resolve('src/repository-url.js') }));
      },
    }] : [],
  });
  for (const name of Object.keys(Object.values(metafile.outputs)[0].inputs)) {
    const pkg = /^node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(name);
    if (pkg) vendors.add(pkg[1]);
    else if (!/^(src|public|runner)\/[\w-]+\.js$/.test(name) ||
      /\/(community-pool|pool-server|practice-import|import-practice)\.js$/.test(name))
      throw Error('Unexpected bundle input ' + name);
  }
  await include(output, outputFiles[0].text);
}

try {
  await bundle('src/server.js', 'src/server.mjs');
  await bundle('src/mcp.js', 'src/mcp.mjs');
  await bundle('src/cli.js', 'src/cli.mjs');
  await bundle('runner/prepare.js', 'runner/prepare.mjs');
  await bundle('public/app.js', 'public/app.js', true);
  for (const name of [
    'public/index.html', 'public/style.css', 'public/shell.css', 'public/stars.css', 'public/community.css',
    'examples/mimvox.json', 'src/star-vectors.py', 'runner/Dockerfile', 'runner/trial-files.py', 'runner/service-probe.py',
    'runner/mimvox-import.py', 'runner/corvinos-feedback.py', 'runner/nakama-demo.mjs',
    'skills/evaluate-repository/SKILL.md', 'skills/find-project-tools/SKILL.md', 'skills/review-evidence/SKILL.md',
  ]) await include(name, await readFile(name));
  const notices = [];
  for (const name of [...vendors].sort()) {
    const base = join('node_modules', name);
    const pkg = JSON.parse(await readFile(join(base, 'package.json'), 'utf8'));
    const license = (await readdir(base)).find((f) => /^license(\.md|\.txt)?$/i.test(f));
    if (!license) throw Error('Missing license for ' + name);
    notices.push(name + ' ' + pkg.version + '\n' + await readFile(join(base, license), 'utf8'));
  }
  await include('THIRD-PARTY-NOTICES.txt', notices.join('\n\n'));
  await include('VERSION', version + '\n');
  const owner = process.platform === 'darwin' ? ['--uid', '0', '--gid', '0', '--uname', 'root', '--gname', 'root', '--no-xattrs'] :
    ['--owner=0', '--group=0'];
  const tar = execFileSync('tar', ['--format=ustar', ...owner, '-cf', '-', ...files.sort()], {
    cwd: stage, env: { PATH: process.env.PATH, COPYFILE_DISABLE: '1' }, maxBuffer: 32 * 1024 * 1024,
  });
  const archive = gzipSync(tar, { level: 9 });
  const sha = sha256(archive);
  const filename = 'isitworth2use-' + version + '.tar.gz';
  const installer = (await readFile('deploy/workbench/install.sh', 'utf8'))
    .replaceAll('@VERSION@', version).replaceAll('@SHA256@', sha).replaceAll('@SHORT@', sha.slice(0, 16));
  const manifest = { version, filename, sha256: sha, installerSha256: sha256(installer), bytes: archive.length };
  await mkdir(out, { recursive: true });
  await writeFile(join(out, filename), archive);
  await writeFile(join(out, 'install.sh'), installer);
  await writeFile(join(out, 'release.json'), JSON.stringify(manifest) + '\n');
  console.log(version, files.length, 'files,', archive.length, 'bytes, SHA-256', sha);
} finally {
  await rm(stage, { recursive: true, force: true });
}
