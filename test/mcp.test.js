import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { openStore } from '../src/store.js';
import { repositoryContext, searchStars } from '../src/mcp-library.js';

const tasks = 'io.modelcontextprotocol/tasks';
const skills = 'io.modelcontextprotocol/skills';
const capabilities = { extensions: { [tasks]: {}, [skills]: {} } };
const parse = (result) => JSON.parse(result.content[0].text);

function connect(t, port) {
  const child = spawn(process.execPath, ['src/mcp.js'], {
    env: { ...process.env, LAB_PORT: String(port) },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  t.after(() => child.kill());
  let id = 0;
  async function rpc(method, params = {}, caps = capabilities) {
    const _meta = {
      'io.modelcontextprotocol/protocolVersion': '2026-07-28',
      'io.modelcontextprotocol/clientCapabilities': caps,
    };
    child.stdin.write(
      JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params: { ...params, _meta } }) + '\n',
    );
    const response = JSON.parse((await lines.next()).value);
    assert.equal(response.id, id);
    return response;
  }
  return {
    rpc,
    close: () => child.stdin.end(),
    tool: async (name, args, caps) => {
      const response = await rpc('tools/call', { name, arguments: args }, caps);
      assert.ok(!response.error, JSON.stringify(response.error));
      return response.result;
    },
  };
}

async function isolatedLab(t) {
  const home = await mkdtemp(join(tmpdir(), 'worth-task-'));
  const store = openStore(home);
  store.setProfile({ interests: 'Multiplayer', projects: [], provider: 'codex' });
  store.close();
  await writeFile(
    join(home, 'git'),
    '#!/bin/sh\ncase "$*" in *slow*) sleep 30;; esac\necho "Offline fixture" >&2\nexit 1\n',
    { mode: 0o755 },
  );
  const stub = join(home, 'offline.mjs');
  await writeFile(stub, "globalThis.fetch = async () => { throw Error('Offline fixture') };");
  const reservation = createServer().listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const { port } = reservation.address();
  await new Promise((resolve) => reservation.close(resolve));
  const lab = spawn(process.execPath, ['--import', stub, 'src/server.js'], {
    env: { ...process.env, LAB_PORT: String(port), LAB_HOME: home, PATH: home + ':' + process.env.PATH },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const exited = once(lab, 'exit');
  t.after(async () => {
    lab.kill();
    await exited;
    await rm(home, { recursive: true, force: true });
  });
  await once(lab.stdout, 'data');
  return { port, home };
}

test('Skills and fallback serve the same three trusted instructions without the lab', async (t) => {
  const { rpc, tool } = connect(t, 1);
  const discovery = (await rpc('server/discover')).result;
  assert.deepEqual(discovery.capabilities.extensions[tasks], {});
  assert.equal(discovery.capabilities.extensions[skills].directoryRead, true);
  const plain = (await rpc('server/discover', {}, {})).result;
  assert.match(plain.instructions, /get_workflow/);
  assert.match(plain.instructions, /get_evaluation/);
  const tools = (await rpc('tools/list', {}, {})).result.tools;
  const workflow = tools.find((item) => item.name === 'get_workflow');
  const list = (await rpc('skills/list')).result.skills;
  assert.deepEqual(
    list.map((s) => s.frontmatter.name),
    ['evaluate-repository', 'find-project-tools', 'review-evidence'],
  );
  assert.deepEqual(
    parse(await tool('get_workflow', {}, {})),
    list.map((s) => s.frontmatter),
  );
  for (const { uri, frontmatter } of list) {
    assert.ok(plain.instructions.includes(frontmatter.name));
    assert.ok(workflow.description.includes(frontmatter.description));
    assert.equal((await rpc('skills/get', { uri })).result.skill.uri, uri);
    const text = (await rpc('resources/read', { uri })).result.contents[0].text;
    assert.equal(parse(await tool('get_workflow', { name: frontmatter.name }, {})).text, text);
    assert.match(text, /get_repository_context/);
  }
  const offline = await tool('start_evaluation', { url: 'a/b' });
  assert.equal(offline.isError, true);
  assert.notEqual(offline.resultType, 'task');
  const missing = await rpc('tasks/get', { taskId: crypto.randomUUID() });
  assert.equal(missing.error.code, -32603);
});

async function untilDone(read, inProgress) {
  for (let i = 0; i < 100; i++) {
    const state = await read();
    if (!inProgress(state)) return state;
    await delay(30);
  }
  assert.fail('Trial did not reach a terminal state.');
}

test('CLI starts, follows and cancels an isolated trial without invoking an external provider', async (t) => {
  const { port } = await isolatedLab(t);
  const cli = (args, status = 0) => {
    const result = spawnSync(process.execPath, ['src/cli.js', ...args, '--json'], {
      env: { ...process.env, LAB_PORT: String(port) }, encoding: 'utf8', timeout: 8000,
    });
    assert.equal(result.status, status, result.stderr);
    return JSON.parse(status ? result.stderr : result.stdout);
  };
  const run = cli(['trial', 'start', 'example/slow']);
  assert.ok(run.cancellationKey && run.id !== run.cancellationKey);
  assert.equal(cli(['trial', 'get', run.id]).id, run.id);
  assert.equal(cli(['trial', 'list'])[0].id, run.id);
  assert.equal(cli(['trial', 'cancel', run.id], 1).error.status, 404);
  assert.equal(cli(['trial', 'cancel', run.cancellationKey]).requested, true);
  const done = await untilDone(() => cli(['trial', 'get', run.id]), job => !job.finished);
  assert.equal(done.cancelled, true);
  cli(['repo', 'archive', 'example/slow', '--reason', 'none']);
  assert.equal(cli(['repo', 'get', 'example/slow']).history[0].id, run.id);
  assert.equal(cli(['trial', 'get', run.id]).finished, done.finished);
});

test('Tasks survive stdio reconnect, enforce per-request capabilities and cancel only the owning trial', async (t) => {
  const { port } = await isolatedLab(t);
  const first = connect(t, port);
  const started = await first.tool('start_evaluation', { url: 'a/slow' });
  assert.equal(started.resultType, 'task');
  assert.equal(started.status, 'working');
  assert.equal(started.ttlMs, null);
  assert.ok(started.pollIntervalMs > 0);
  first.close();
  const { rpc, tool } = connect(t, port);
  const handle = { taskId: started.taskId };
  const poll = async () => (await rpc('tasks/get', handle)).result;
  assert.equal((await poll()).status, 'working');
  assert.equal((await tool('start_evaluation', { url: 'a/b' })).isError, true);
  const [run] = parse(await tool('list_evaluations', {}));
  assert.notEqual(run.id, handle.taskId);
  assert.ok(!JSON.stringify(await tool('get_evaluation', { id: run.id })).includes(handle.taskId));
  for (const method of ['tasks/get', 'tasks/cancel', 'tasks/update']) {
    const extra = method === 'tasks/update' ? { inputResponses: {} } : {};
    const missing = await rpc(method, { ...handle, ...extra }, {});
    assert.equal(missing.error.code, -32021);
    assert.deepEqual(missing.error.data.requiredCapabilities.extensions[tasks], {});
    assert.equal((await rpc(method, { taskId: run.id, ...extra })).error.code, -32602);
  }
  assert.equal(
    (await rpc('tasks/update', { ...handle, inputResponses: { unknown: {} } })).result.resultType,
    'complete',
  );
  assert.equal((await rpc('tasks/cancel', handle)).result.resultType, 'complete');
  const cancelled = await untilDone(poll, (s) => s.status === 'working');
  assert.equal(cancelled.status, 'cancelled');
  assert.ok(!cancelled.result);
  assert.equal(parse(await tool('get_evaluation', { id: run.id })).cancelled, true);
  const next = await tool('start_evaluation', { url: 'a/b' });
  const done = await untilDone(
    async () => (await rpc('tasks/get', { taskId: next.taskId })).result,
    (s) => s.status === 'working',
  );
  assert.equal(done.status, 'completed');
  assert.equal(done.resultType, 'complete');
  assert.equal(done.result.isError, true);
  assert.match(parse(done.result).error, /Offline fixture/);
  assert.equal(parse(done.result).score.total, null);
  assert.ok(Date.parse(done.lastUpdatedAt) >= Date.parse(done.createdAt));
  assert.equal((await rpc('tasks/cancel', handle)).result.resultType, 'complete');
  assert.equal((await poll()).status, 'cancelled');
});

test('Clients without extensions can find, start, follow and cancel a trial with regular tools', async (t) => {
  const { port } = await isolatedLab(t);
  const client = connect(t, port);
  const tool = async (name, args) => parse(await client.tool(name, args, {}));
  assert.deepEqual((await tool('search_stars', { query: 'test' })).results, []);
  const run = await tool('start_evaluation', { url: 'demo/slow' });
  assert.match(run.reportUrl, new RegExp(run.id));
  assert.equal((await tool('get_repository_context', { url: 'demo/slow' })).recentTrials[0].id, run.id);
  assert.equal((await client.tool('cancel_evaluation', { cancellationKey: run.id }, {})).isError, true);
  await tool('cancel_evaluation', { cancellationKey: run.cancellationKey });
  const done = await untilDone(
    () => tool('get_evaluation', { id: run.id }),
    (s) => s.status === 'checkout',
  );
  assert.equal(done.cancelled, true);
});

test('A completed report stays available after reopening the database and has its own score', async (t) => {
  const { home, port } = await isolatedLab(t);
  const taskId = crypto.randomUUID();
  const store = openStore(home);
  const run = store.start('demo/tool', 'en', undefined, [], null, undefined, { taskId });
  store.save(
    {
      ...run,
      status: 'fertig',
      trial: { state: 'bestanden', scope: 'Practice' },
      assessment: { summary: 'Worked', rating: { task: 5, reliability: 4, setup: 4 } },
    },
    null,
  );
  store.close();
  const reopened = openStore(home);
  assert.equal(reopened.task(taskId).job.id, run.id);
  reopened.close();
  const { rpc } = connect(t, port);
  const done = (await rpc('tasks/get', { taskId })).result;
  assert.equal(done.status, 'completed');
  assert.equal(done.result.isError, false);
  const result = parse(done.result);
  assert.equal(result.score.total, 90);
  assert.equal(result.id, run.id);
  assert.equal(result.profile, undefined);
  assert.equal(result.trial.scope, 'Practice');
});

test('A 2025 SDK client reads the skill and follows a trial with ordinary tools', async (t) => {
  const { port } = await isolatedLab(t);
  const client = new Client(
    { name: 'classic', version: '1' },
    { versionNegotiation: { mode: 'legacy' } },
  );
  t.after(() => client.close());
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ['src/mcp.js'],
      env: { LAB_PORT: String(port) },
    }),
  );
  assert.equal(client.getNegotiatedProtocolVersion(), '2025-11-25');
  assert.match(client.getInstructions(), /get_workflow/);
  const call = async (name, args) => parse(await client.callTool({ name, arguments: args }));
  const workflow = await call('get_workflow', { name: 'find-project-tools' });
  assert.match(workflow.text, /search_stars/);
  const run = await call('start_evaluation', { url: 'a/b' });
  const report = await untilDone(
    () => call('get_evaluation', { id: run.id }),
    (s) => s.status === 'checkout',
  );
  assert.equal(report.status, 'fehlgeschlagen');
  assert.match(report.error, /Offline fixture/);
});

test('Project search keeps private and dismissed stars out, identifies decisions and preserves score scope', () => {
  const project = { id: 'p', name: 'neon_coil' };
  const star = {
    name: 'a/game',
    url: 'https://github.com/a/game',
    topics: ['multiplayer', 'backend'],
    matches: [{ id: 'p' }],
  };
  const repo = {
    url: star.url,
    need: { mode: 'pass', note: 'No need' },
    history: [{ id: 'official' }],
    insight: { runId: 'practice', rating: { task: 5, reliability: 4, setup: 4 } },
  };
  const space = { repositories: [repo], projects: [project] };
  const rows = [star, { ...star, private: true }, { ...star, dismissed: true }];
  const hits = searchStars({ project: 'Neon Coil', query: 'MULTIPLAYER' }, space, rows);
  assert.equal(hits.total, 1);
  assert.equal(hits.results[0].blocked, 'No need');
  assert.equal(hits.results[0].matches[0].project, 'neon_coil');
  assert.equal(searchStars({ project: 'unknown' }, space, rows).results.length, 0);
  const context = repositoryContext('a/game', space, rows);
  assert.equal(context.assessment.score.total, 90);
  assert.equal(context.assessment.runId, 'practice');
  assert.equal(context.recentTrials[0].id, 'official');
});
