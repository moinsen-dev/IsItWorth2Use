import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.js';
import { recentTrials, repositoryContext, searchStars } from './mcp-library.js';
import { githubUpdates, inspectArchiveChanges, inspectGithub } from './github.js';
import { followupPlan } from './followup.js';
import { trialEnvironment } from './trial-environment.js';
import { evaluate } from './evaluate.js';
import { savedReadme } from './checkout.js';
import { readmeFormat } from './readme.js';
import { readKajuto } from './kajuto.js';
import { tr } from '../public/language.js';
import { availability } from './assess.js';
import { createMatcher } from './star-matches.js';
import { createContentAnalysis } from './star-content.js';
import { repositoryReader } from './github-access.js';
import { deviceLogin } from './github-session.js';
import { communityClient, localPool } from './community.js';
import { spawn } from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
const port = Number(process.env.LAB_PORT || 4382);
const home = resolve(process.env.LAB_HOME || resolve(root, '.labor'));
const hosts = new Set(['127.0.0.1:' + port, 'localhost:' + port]);
const startLocalPool = process.env.ISITWORTH2USE_BUILD !== 'installer' && process.argv.includes('--local-pool');
const store = openStore(home, { communityUrl: startLocalPool ? localPool : undefined });
let poolReady = true;
if (process.env.ISITWORTH2USE_BUILD !== 'installer' && startLocalPool) {
  const { createPool } = await import('./community-pool.js');
  const { server: pool } = createPool(process.env.POOL_HOME || resolve(root, '.community'));
  poolReady = false;
  pool.on('error', () => {
    poolReady = false;
    console.error('Local pool unavailable. Set COMMUNITY_URL to use a separately managed pool.');
  });
  pool.listen(Number(new URL(localPool).port), '127.0.0.1', () => {
    poolReady = true;
    void community.flush();
  });
}
const community = communityClient(store, { request: (...args) => {
  if (!poolReady) throw new Error('Local pool unavailable.');
  return fetch(...args);
} });
setInterval(() => void community.flush(), 5 * 60_000).unref();
if (poolReady) void community.flush();
const matcher = createMatcher(store, home);
const analysis = createContentAnalysis(store.stars, matcher);
const loginDevice = deviceLogin();
const starStatus = () => ({ ...store.stars.status(), mode: matcher.mode(), analysis: analysis.status() });
const syncInterval = 30 * 60_000;
let starTimer;
function scheduleStars(delay = syncInterval) {
  clearTimeout(starTimer);
  starTimer = setTimeout(() => {
    const { login } = starStatus();
    if (login) void syncStars(login).catch(() => scheduleStars());
  }, delay).unref();
}
async function syncStars(login, connect = false) {
  await store.stars.sync(login, { connect });
  scheduleStars();
  matcher.read();
  if (store.stars.connection()) analysis.start();
  return starStatus();
}
const lastSync = starStatus().synced;
if (lastSync) scheduleStars(Math.max(0, Date.parse(lastSync) + syncInterval - Date.now()));
const refresh = githubUpdates(store.library, (repo) => inspectGithub(repo, repositoryReader(store.stars)));
const refreshArchive = githubUpdates(store.library, (repo) => inspectArchiveChanges(repo, repositoryReader(store.stars)), true);
const assets = new Map([
  ['/', ['public/index.html', 'text/html']],
  ['/app.js', ['public/app.js', 'text/javascript']],
  ['/community.js', ['public/community.js', 'text/javascript']],
  ['/community-list.js', ['public/community-list.js', 'text/javascript']],
  ['/community-checks.js', ['public/community-checks.js', 'text/javascript']],
  ['/community.css', ['public/community.css', 'text/css']],
  ['/lifecycle.js', ['public/lifecycle.js', 'text/javascript']],
  ['/language.js', ['public/language.js', 'text/javascript']],
  ['/followup.js', ['public/followup.js', 'text/javascript']],
  ['/revisit.js', ['public/revisit.js', 'text/javascript']],
  ['/common.js', ['public/common.js', 'text/javascript']],
  ['/project-matches.js', ['public/project-matches.js', 'text/javascript']],
  ['/engineering.js', ['public/engineering.js', 'text/javascript']],
  ['/repository-url.js', ['src/repository-url.js', 'text/javascript']],
  ['/shell.js', ['public/shell.js', 'text/javascript']],
  ['/shell.css', ['public/shell.css', 'text/css']],
  ['/workspace.js', ['public/workspace.js', 'text/javascript']],
  ['/report-advisor.js', ['public/report-advisor.js', 'text/javascript']],
  ['/vm.js', ['public/vm.js', 'text/javascript']],
  ['/use-case.js', ['public/use-case.js', 'text/javascript']],
  ['/workbench.js', ['public/workbench.js', 'text/javascript']],
  ['/trial-evidence.js', ['public/trial-evidence.js', 'text/javascript']],
  ['/scoring.js', ['public/scoring.js', 'text/javascript']],
  ['/reevaluation.js', ['public/reevaluation.js', 'text/javascript']],
  ['/need-options.js', ['public/need-options.js', 'text/javascript']],
  ['/needs.js', ['public/needs.js', 'text/javascript']],
  ['/repository-brief.js', ['public/repository-brief.js', 'text/javascript']],
  ['/stars.js', ['public/stars.js', 'text/javascript']],
  ['/github-settings.js', ['public/github-settings.js', 'text/javascript']],
  ['/stars.css', ['public/stars.css', 'text/css']],
  ['/style.css', ['public/style.css', 'text/css']],
  ['/mimvox.json', ['examples/mimvox.json', 'application/json']],
]);
let installed, kajutoSync;
async function body(req, limit = 64_000) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json')
    throw Object.assign(new Error('Expected JSON.'), { status: 415 });
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw Object.assign(new Error('Request is too large.'), { status: 413 });
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
let active;
function launch(job, interactive = false) {
  const controller = new AbortController();
  const environment = interactive ? trialEnvironment(store.save, controller.signal) : null;
  active = { id: job.id, controller, environment };
  void evaluate(store, home, job, controller.signal, environment)
    .then(() => { void community.flush(); })
    .catch((e) => console.error('Speichern der Probe fehlgeschlagen:', e.message))
    .finally(() => {
      if (active?.id === job.id) active = undefined;
    });
}
const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  );
  res.setHeader('Cache-Control', 'no-store');
  const json = (value, status = 200) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(value));
  };
  try {
    const host = req.headers.host;
    if (
      !hosts.has(host) ||
      (req.headers.origin && req.headers.origin !== 'http://' + host) ||
      req.headers['sec-fetch-site'] === 'cross-site'
    ) {
      return json({ error: 'Only local lab requests are allowed.' }, 403);
    }
    const path = req.url.split('?')[0];
    if (req.method === 'GET') {
      if (assets.has(path)) {
        const [file, type] = assets.get(path);
        const data = await readFile(resolve(root, file));
        res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
        return res.end(data);
      }
      if (path === '/api/profile') return json(store.profile());
      if (path === '/api/community') return json(store.community.status());
      if (path === '/api/community/repos')
        return json(await community.list(new URL(req.url, 'http://localhost').searchParams));
      if (path === '/api/system') {
        installed ??= availability();
        return json({
          providers: await installed,
          workspace: home,
          docker: process.env.LAB_DOCKER_CONTEXT || 'Current Docker context',
          mcp: resolve(root, 'src/mcp.js'),
          node: process.execPath,
          port,
        });
      }
      if (path === '/api/runs') return json(store.list());
      if (/^\/api\/runs\/[\da-f-]{36}$/.test(path)) {
        const job = store.get(path.split('/').pop());
        if (!job) return json({ error: 'Trial not found.' }, 404);
        if (job.finished && !job.example && job.readme !== null && (job.readme?.format ?? 0) < readmeFormat && job.documents?.length) {
          const readme = await savedReadme(home, job);
          if (readme) {
            job.readme = readme;
            store.rememberReadme(job.id, readme);
          }
        }
        job.community = store.community.receipt(job.id);
        const checks = store.benefitChecks(job.id);
        if (checks.length) job.benefitChecks = checks;
        const plan = followupPlan(job);
        return json(
          plan
            ? {
                ...job,
                nextTrialKind: plan.kind,
                ...(plan.kind === 'neon-official' ? { nextQuestions: { en: plan.question } } : {}),
              }
            : job,
        );
      }
    }
    if (req.method === 'PUT' && path === '/api/community')
      return json(community.configure(await body(req)));
    if (req.method === 'POST' && path === '/api/community/retry') {
      await body(req);
      void community.flush();
      return json(store.community.status(), 202);
    }
    if (req.method === 'POST' && path === '/api/kajuto/import') {
      await body(req);
      kajutoSync ??= readKajuto()
        .then((rows) => store.library.syncKajuto(rows))
        .finally(() => {
          kajutoSync = undefined;
        });
      return json(await kajutoSync);
    }
    if (req.method === 'GET' && path === '/api/workspace')
      return json({ ...store.workspace(), stars: starStatus(),
        ...(store.community.enabled() ? { sharing: store.community.status() } : {}) });
    if (req.method === 'POST' && path === '/api/reevaluations/preview')
      return json(store.library.previewReevaluation(await body(req)));
    if (req.method === 'POST' && path === '/api/reevaluations/apply')
      return json(store.library.applyReevaluation(await body(req, 2_000_000)));
    if (req.method === 'GET' && path === '/api/stars')
      return json({ ...starStatus(), ...matcher.read() });
    if (req.method === 'GET' && path === '/api/stars/status') return json(starStatus());
    if (req.method === 'POST' && /^\/api\/stars\/\d+\/brief$/.test(path)) {
      const { login } = await body(req);
      return json(await store.stars.brief(login, Number(path.split('/')[3])));
    }
    if (req.method === 'POST' && path === '/api/github/connect') {
      await body(req);
      try {
        return json(await syncStars(null, true));
      } catch (error) {
        if (error.needsLogin) return json({ needsLogin: true });
        throw error;
      }
    }
    if (req.method === 'POST' && path === '/api/github/login')
      return json(loginDevice(await body(req)));
    if (req.method === 'POST' && path === '/api/github/disconnect') {
      await body(req);
      store.stars.disconnect();
      analysis.cancel();
      matcher.read();
      return json(starStatus());
    }
    if (req.method === 'POST' && path === '/api/stars/sync')
      return json(await syncStars((await body(req)).login));
    if (req.method === 'POST' && path === '/api/stars/analyze') {
      const { refresh, login } = await body(req);
      if (login !== starStatus().login) throw new Error('GitHub account changed. Reload the inbox.');
      return json(analysis.start({ refresh: refresh === true }), 202);
    }
    if (req.method === 'PUT' && /^\/api\/stars\/\d+$/.test(path)) {
      const data = await body(req);
      return json(store.stars.dismiss(data.login, Number(path.split('/').pop()), data.dismissed));
    }
    if (path === '/api/vms/storage' && req.method === 'GET') return json(await store.vm.storage());
    if (path === '/api/vms' && req.method === 'GET')
      return json({ available: await store.vm.available(), trials: store.vm.list() });
    if (path === '/api/vms' && req.method === 'POST') {
      const input = await body(req);
      const repo = store.library.repository(input.repoId);
      return json(await store.vm.start(repo, input.commands), 202);
    }
    const advisor = /^\/api\/(vms|runs)\/([a-f0-9-]{36})\/advisor(?:\/(review|ask|plan|followup))?$/.exec(path);
    if (advisor) {
      const [, collection, id, action] = advisor;
      const kind = collection === 'vms' ? 'vm' : 'run';
      if (req.method === 'GET' && !action) return json(store.advisor.read(kind, id));
      if (req.method === 'POST' && action) {
        const input = await body(req);
        if (action === 'ask') store.advisor.ask(kind, id, input);
        else if (kind === 'vm' && action === 'plan') return json(await store.advisor.plan(id, input));
        else if (kind === 'vm' && action === 'followup') store.vm.followup(id, input, store.advisor.read(kind, id).review);
        else if (kind === 'vm' && action === 'review') store.advisor.review(id);
        else return json({error: 'Use the saved trial assessment.'}, 400);
        return json(store.advisor.read(kind, id), 202);
      }
    }
    const vm = /^\/api\/vms\/([a-f0-9-]{36})(?:\/(continue|cancel|preview|cleanup|demo))?$/.exec(path);
    if (vm) {
      const [, id, action] = vm;
      if (req.method === 'GET' && !action) return json(store.vm.get(id));
      if (req.method === 'GET' && action === 'demo') {
        res.writeHead(302, { Location: await store.vm.demo(id), 'Referrer-Policy': 'no-referrer' });
        return res.end();
      }
      if (req.method === 'POST') {
        const input = await body(req);
        if (action === 'continue') return json(store.vm.continueTrial(id, input.test), 202);
        if (action === 'cancel') { store.vm.cancel(id); return json({ accepted: true }, 202); }
        if (action === 'preview') return json(await store.vm.preview(id));
        if (action === 'cleanup') return json(await store.vm.cleanup(id, input.token));
      }
    }
    if (req.method === 'GET' && path === '/api/repositories') return json(store.library.entries());
    const parts = path.split('/');
    const [, api, collection, id, action] = parts;
    if (api === 'api' && /^[a-f0-9-]{36}$/.test(id)) {
      if (collection === 'runs' && parts.length === 5 && action === 'benefit-checks' && req.method === 'POST')
        return json(store.recordBenefitCheck(id, await body(req)));
      if (collection === 'runs' && parts.length === 5 && action === 'environment' && req.method === 'POST') {
        const input = await body(req);
        if (active?.id !== id || !active.environment) return json({ error: 'This trial is no longer waiting.' }, 409);
        active.environment.choose(input?.action, input?.token);
        return json({ accepted: true });
      }
      if (collection === 'runs' && parts.length === 5 && action === 'followup' && req.method === 'POST') {
        const data = await body(req);
        const { job, started } = store.startFollowup(id, data?.locale, data?.requestId);
        if (started) launch(job, data?.interactiveEnvironment === true);
        return json({ id: job.id, status: job.status }, started ? 202 : 200);
      }
      if (
        collection === 'runs' &&
        parts.length === 5 &&
        req.method === 'POST' &&
        ['decision', 'cleanup-preview', 'cleanup'].includes(action)
      ) {
        const job = store.get(id);
        if (!job) return json({ error: 'Trial not found.' }, 404);
        const input = await body(req);
        if (action === 'decision') return json(store.archive.decide(job.repositoryId, id, input));
        if (action === 'cleanup-preview') return json(await store.archive.preview(job.repositoryId, id));
        return json(
          await store.archive.commit(job.repositoryId, { kind: 'cleanup', token: input?.token }, id),
        );
      }
      if (collection === 'repositories' && parts.length === 5 && req.method === 'POST') {
        if (action === 'need') return json(store.archive.setNeed(id, await body(req)));
        if (action === 'archive-updates')
          return json(await refreshArchive(id, (await body(req))?.force === true));
        if (action === 'storage') {
          await body(req);
          const p = await store.archive.preview(id);
          return json({ bytes: p.bytes, count: p.files.length });
        }
        if (action === 'cleanup-preview') {
          await body(req);
          return json(await store.archive.preview(id));
        }
        if (action === 'discard') return json(await store.archive.commit(id, await body(req)));
        if (action === 'keep') {
          await body(req);
          return json(store.archive.keep(id));
        }
        if (action === 'restore') {
          await body(req);
          return json(store.archive.restore(id));
        }
      }
      if (
        collection === 'repositories' &&
        action === 'assignment' &&
        parts.length === 5 &&
        req.method === 'DELETE'
      )
        return json(store.library.unlink(id, await body(req)));
      if (collection === 'repositories' && action === 'fits' && parts.length === 5 && req.method === 'POST')
        return json(store.library.recordFit(id, await body(req)));
      if (collection === 'repositories' && req.method === 'GET' && parts.length === 4) {
        const space = store.workspace();
        const repo = space.repositories.find(r => r.id === id);
        if (!repo) return json({ error: 'Repository not found.' }, 404);
        return json({ ...repo, recentTrials: recentTrials(repo, space.vmTrials) });
      }
      if (
        collection === 'repositories' &&
        action === 'updates' &&
        parts.length === 5 &&
        req.method === 'POST'
      ) {
        return json(await refresh(id, (await body(req))?.force === true));
      }
      if (collection === 'projects' && action === 'questions' && parts.length === 5 && req.method === 'POST')
        return json(store.library.addQuestion(id, (await body(req))?.text), 201);
      if (collection === 'questions' && req.method === 'PUT' && parts.length === 4)
        return json(store.library.answerQuestion(id, (await body(req))?.answer));
    }
    if (req.method === 'POST' && path === '/api/projects')
      return json(store.library.addProject(await body(req)), 201);
    if (req.method === 'POST' && path === '/api/repositories')
      return json(store.library.bookmark(await body(req)), 201);
    if (req.method === 'POST' && path === '/api/repositories/example') {
      await body(req);
      return json(
        store.library.importExample(
          JSON.parse(await readFile(resolve(root, 'examples/mimvox.json'), 'utf8')),
        ),
      );
    }
    if (req.method === 'PUT' && path === '/api/profile') return json(store.setProfile(await body(req)));
    if (req.method === 'POST' && path === '/api/mcp/search') {
      const data = await body(req);
      return json(searchStars(data, store.library.workspace(), matcher.read().rows));
    }
    if (req.method === 'POST' && path === '/api/mcp/context') {
      const { url } = await body(req);
      return json(repositoryContext(url, store.workspace(), store.stars.list()));
    }
    // A task handle grants access to one trial and never appears in the public run history.
    const task = /^\/api\/mcp\/tasks\/([\da-f-]{36})(\/cancel)?$/.exec(path);
    if (task && req.method === (task[2] ? 'POST' : 'GET')) {
      const current = store.task(task[1]);
      if (!current) return json({ error: 'Unknown task.' }, 404);
      if (!task[2]) return json(current);
      await body(req);
      if (active?.id === current.job.id) active.controller.abort();
      return json({});
    }
    if (req.method === 'POST' && path === '/api/mcp/tasks') {
      const data = await body(req);
      const { blocked } = repositoryContext(data?.url, store.library.workspace(), store.stars.list());
      if (blocked) return json({ error: blocked }, 409);
      const taskId = randomUUID();
      const job = store.start(data?.url, 'en', undefined, data?.projectIds, null, undefined, { taskId });
      launch(job);
      return json(
        { taskId, updated: job.created, job: { id: job.id, created: job.created, status: job.status } },
        202,
      );
    }
    if (req.method === 'POST' && path === '/api/runs') {
      const data = await body(req);
      const job = store.start(
        data?.url,
        'en',
        data?.decisionId,
        data?.projectIds,
        null,
        data?.initialProfile,
        { needText: data?.needText, reviewed: data?.reviewed },
      );
      launch(job, data?.interactiveEnvironment === true);
      return json({ id: job.id, status: job.status }, 202);
    }
    json({ error: 'Not found.' }, 404);
  } catch (e) {
    const message =
      e.name === 'ZodError' ? 'Bitte prüfe die Eingabe auf leere oder zu lange Felder.' : e.message;
    json({ error: tr(message) }, e.status || 400);
  }
});
server.on('error', (error) => {
  if (error.code !== 'EADDRINUSE') throw error;
  console.error('Port ' + port + ' is in use. Stop the running workbench or choose a different LAB_PORT.');
  process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => {
  store.vm.recover();
  const openPool = process.argv.includes('--open-community');
  const url = 'http://127.0.0.1:' + port + (openPool ? '/#community' : '');
  console.log('IsItWorth2Use is running at ' + url);
  if (openPool && (process.platform === 'darwin' || process.env.DISPLAY || process.env.WAYLAND_DISPLAY)) {
    const child = spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { stdio: 'ignore' });
    child.on('error', () => console.log('Open the address above in your browser.'));
    child.unref();
  }
});
