import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { chromium } from 'playwright-core';
import { createPool } from '../src/community-pool.js';
import { publicPool } from '../src/community.js';

const live = process.argv.includes('--live');
const dist = resolve('dist/workbench');
const home = await mkdtemp(join(tmpdir(), 'worth installer '));
const release = JSON.parse(await readFile(join(dist, 'release.json')));
const launcher = join(home, '.local/bin/isitworth2use');
const bin = join(home, 'bin');
const reserve = createServer().listen(0, '127.0.0.1');
await once(reserve, 'listening');
const port = reserve.address().port;
await new Promise((ok) => reserve.close(ok));
const url = 'http://127.0.0.1:' + port;
const env = { HOME: home, PATH: bin + ':/usr/bin:/bin:/usr/sbin:/sbin', LAB_PORT: String(port) };
const offline = live ? null : createPool(join(home, 'pool'), { releaseDir: dist }).server;
let browser, child, client;
try {
  if (offline) {
    offline.listen(0, '127.0.0.1');
    await once(offline, 'listening');
  }
  const origin = live ? publicPool : 'http://127.0.0.1:' + offline.address().port;
  const download = async (path, sha) => {
    const response = await fetch(origin + path, { redirect: 'error' });
    assert.equal(response.status, 200);
    const data = Buffer.from(await response.arrayBuffer());
    assert.equal(createHash('sha256').update(data).digest('hex'), sha);
    return data;
  };
  const script = await download('/install.sh', release.installerSha256);
  const archive = await download('/downloads/' + release.filename, release.sha256);
  assert.equal(archive.length, release.bytes);
  const listing = spawnSync('tar', ['-tzf', '-'], { input: archive, encoding: 'utf8' });
  assert.equal(listing.status, 0);
  assert.doesNotMatch(listing.stdout, /(^|\/)\.|\.sqlite|\.map|practice-import|neon-|node_modules|deploy\/|\.env|\.git|pool-server|community-pool/m);
  assert.ok([403, 404].includes((await fetch(origin + '/downloads/release.json')).status));
  await mkdir(bin);
  await symlink(process.execPath, join(bin, 'node'));
  const mock = async (data) => {
    await writeFile(join(home, 'app.tar.gz'), data);
    await writeFile(join(bin, 'curl'), '#!/bin/sh\nwhile [ "$1" != "-o" ]; do shift; done\ncp "$HOME/app.tar.gz" "$2"\n', { mode: 0o700 });
  };
  if (!live) await mock(archive);
  function install() {
    return spawnSync('/bin/sh', ['-s', '--', '--no-start'], {
      env, cwd: home, input: script, encoding: 'utf8', timeout: 90_000,
    });
  }
  const first = install();
  assert.equal(first.status, 0, first.stderr);
  assert.equal((await stat(launcher)).mode & 0o777, 0o700);
  assert.equal(spawnSync(launcher, ['--version'], { env, encoding: 'utf8' }).stdout.trim(), release.version);
  function cli(args, status = 0) {
    const result = spawnSync(launcher, [...args, '--json'], { env, cwd: home, encoding: 'utf8', timeout: 8000 });
    assert.equal(result.status, status, result.stderr);
    assert.equal(status ? result.stdout : result.stderr, '');
    return JSON.parse(status ? result.stderr : result.stdout);
  }
  assert.ok(cli(['help', 'agent']).workflow.length);
  assert.ok(cli(['repo', 'delete', '--help']).options['--reason']);
  assert.ok(cli(['prepare', '--help']).commands.prepare);
  assert.ok(cli(['repo', 'list'], 1).error.message.includes('start'));
  assert.ok(cli(['repo', 'delete', 'example/tool'], 2).error.message.includes('--reason'));
  child = spawn(launcher, [], { env, cwd: home, stdio: ['ignore', 'pipe', 'pipe'] });
  const errors = [];
  child.stderr.on('data', (v) => errors.push(v.toString().slice(-800)));
  await Promise.race([once(child.stdout, 'data'), once(child, 'exit').then(() => { throw Error(errors.join('')); })]);
  const api = async (path) => (await fetch(url + '/api/' + path)).json();
  assert.deepEqual(await api('community'), { origin: publicPool, enabled: false, pending: 0, local: false, shared: 0 });
  assert.equal(await api('profile'), null);
  assert.deepEqual(await api('runs'), []);
  assert.equal((await api('system')).workspace, join(home, '.isitworth2use/lab'));
  client = new Client({ name: 'installer-check', version: '1' }, { versionNegotiation: { mode: 'legacy' } });
  await client.connect(new StdioClientTransport({ command: launcher, args: ['mcp'], env, cwd: home }));
  assert.match(client.getInstructions(), /get_workflow/);
  const tools = await client.listTools();
  assert.ok(tools.tools.some((t) => t.name === 'search_stars'));
  browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
  const page = await browser.newPage();
  const issues = [];
  page.on('pageerror', e => issues.push(e.message));
  page.on('response', r => { if (r.status() >= 400) issues.push(r.url()); });
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(origin + '/install');
    await page.getByRole('heading', { name: 'Install the workbench' }).waitFor();
    await page.getByText('Version ' + release.version, { exact: false }).waitFor();
    await page.getByText('Connect your GitHub account or share results').click();
    await page.getByText('Settings → Connect GitHub', { exact: true }).waitFor();
    await page.getByText('Already installed?', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Copy command' }).click();
    await page.getByRole('status').filter({ hasText: /Copied|Command selected/ }).waitFor();
    await page.getByText('Review the installer and verify downloads').click();
    assert.ok((await page.locator('body').innerText()).includes(release.sha256));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto(url);
  await page.getByRole('heading', { name: 'Workbench' }).waitFor();
  if (live) {
    await page.getByRole('link', { name: 'Community pool' }).click();
    await page.getByRole('link', { name: /heroiclabs\/nakama/ }).waitFor();
    await page.getByRole('link', { name: /Read only · Settings/ }).click();
    await page.getByRole('button', { name: 'Enable automatic sharing' }).click();
    await page.getByRole('button', { name: 'Turn off sharing' }).waitFor();
    assert.equal((await api('community')).enabled, true);
  }
  assert.deepEqual(issues, []);
  await page.close();
  const saved = cli(['repo', 'add', 'example/cli-tool']);
  assert.equal(cli(['repo', 'add', 'example/cli-tool']).id, saved.id);
  assert.equal(cli(['repo', 'update', saved.id, '--need', 'Index my notes']).need.text, 'Index my notes');
  assert.equal(cli(['repo', 'get', 'EXAMPLE/CLI-TOOL']).need.text, 'Index my notes');
  assert.ok(cli(['repo', 'list']).some(repo => repo.id === saved.id));
  assert.equal(cli(['repo', 'update', saved.id, '--clear-need']).need.mode, 'unknown');
  const archived = cli(['repo', 'delete', saved.id, '--reason', 'workflow', '--note', 'Requires another editor']);
  assert.ok(archived.archived);
  assert.match(archived.reason, /Requires another editor/);
  assert.ok(!cli(['repo', 'list']).some(repo => repo.id === saved.id));
  assert.ok(cli(['repo', 'list', '--archived']).some(repo => repo.id === saved.id));
  assert.ok(cli(['repo', 'list', '--all']).some(repo => repo.id === saved.id));
  assert.equal(cli(['trial', 'start', saved.id], 1).error.status, 409);
  assert.equal(cli(['repo', 'restore', saved.id]).id, saved.id);
  assert.equal(cli(['repo', 'get', saved.id]).archived, null);
  assert.deepEqual(cli(['trial', 'list']), []);
  await client.close();
  client = null;
  const stopped = once(child, 'exit');
  child.kill();
  await stopped;
  child = null;
  const db = join(home, '.isitworth2use/lab/labor.sqlite');
  // Exercise the packaged CLI in isolation. No user account, Docker daemon or network required.
  const lab = new DatabaseSync(db);
  lab.exec("INSERT INTO star_connection(singleton,login,github_id) VALUES(1,'alice',7)");
  lab.close();
  const before = await readFile(db);
  assert.ok(before.length > 0);
  await writeFile(join(bin, 'docker'), '#!/bin/sh\necho "$@" >> "$HOME/docker.log"\n', { mode: 0o700 });
  await writeFile(join(bin, 'gh'), `#!/bin/sh
case "$*" in
  "api --hostname github.com user --jq {id,login}") echo '{"id":7,"login":"alice"}'; exit 0 ;;
  "api --hostname github.com --include --method GET /repos/heroiclabs/nakama") body='{"id":123,"full_name":"heroiclabs/nakama","private":false,"visibility":"public","default_branch":"main"}' ;;
  *"/releases?"*) body='[{"tag_name":"v3.42.0","published_at":"2026-10-01"}]' ;;
  *) body='[]' ;;
esac
printf 'HTTP/2.0 200 OK\\nX-Ratelimit-Limit: 5000\\n\\n%s' "$body"
`, { mode: 0o700 });
  const prepared = spawnSync(launcher, ['prepare', '--nakama'], { env, cwd: home, encoding: 'utf8', timeout: 15_000 });
  assert.equal(prepared.status, 0, prepared.stderr.slice(-400));
  assert.match(await readFile(join(home, 'docker.log'), 'utf8'), /pull registry\.heroiclabs\.com\/heroiclabs\/nakama:3\.42\.0/);
  assert.deepEqual(await readFile(db), before);
  const reinstall = install();
  assert.equal(reinstall.status, 0, reinstall.stderr);
  assert.deepEqual(await readFile(db), before);
  const original = await readFile(launcher);
  await mock('corrupt package');
  const bad = install();
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /SHA-256 mismatch/);
  assert.deepEqual(await readFile(launcher), original);
  assert.deepEqual(await readFile(db), before);
  await writeFile(launcher, 'unrelated file');
  assert.match(install().stderr, /unrelated file/);
  assert.equal(await readFile(launcher, 'utf8'), 'unrelated file');
  console.log(origin, 'verified release, fresh lab, CLI help and repository lifecycle, MCP, browser, reinstall, checksum failure and file conflicts');
} finally {
  await browser?.close();
  await client?.close();
  child?.kill();
  offline?.close();
  await rm(home, { recursive: true, force: true });
}
