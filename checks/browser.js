import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { openStore } from '../src/store.js';
import { createPool } from '../src/community-pool.js';
import { communityClient } from '../src/community.js';
import { createServer } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const reservation = createServer();
reservation.listen(0, '127.0.0.1');
await once(reservation, 'listening');
const port = reservation.address().port;
await new Promise((resolve) => reservation.close(resolve));
const home = await mkdtemp(join(tmpdir(), 'worth-browser-'));
const publicRepo = { name: 'sample/community-tool', repoId: 99 };
const { server: pool } = createPool(join(home, 'pool'), {
  request: async (url) => url.includes('/commits/')
    ? new Response(url.split('/').pop())
    : Response.json({ id: 99, full_name: publicRepo.name, private: false, visibility: 'public' }),
});
pool.listen(0, '127.0.0.1');
await once(pool, 'listening');
const communityUrl = 'http://127.0.0.1:' + pool.address().port;
for (const state of ['bestanden', 'fehlgeschlagen']) {
  const other = openStore(join(home, state), { communityUrl });
  other.setProfile({ provider: 'codex', projects: [], interests: 'Private test profile' });
  other.community.configure({ enabled: true, origin: communityUrl });
  other.save({ ...other.start(publicRepo.name), status: 'fertig', finished: new Date().toISOString(),
    commit: 'a'.repeat(40), maturity: { publicId: 99 }, trial: { state, standardCheck: 'node' } }, null);
  await communityClient(other, { verify: async () => publicRepo }).flush();
  other.close();
}
// Keep the retest entry point real while exercising the unavailable-checkout path offline.
const bin = join(home, 'bin');
await mkdir(bin);
await writeFile(
  join(bin, 'git'),
  '#!/bin/sh\necho "Checkout in der Browserprobe nicht verfügbar." >&2\nexit 1\n',
  { mode: 0o755 },
);
await writeFile(join(bin, 'secretariat'), '#!/bin/sh\nexec node checks/github-cli-fixture.cjs "$@"\n', {
  mode: 0o755,
});
const server = spawn(process.execPath, ['src/server.js'], {
  env: { ...process.env, PATH: bin + ':' + process.env.PATH, LAB_PORT: String(port), LAB_HOME: home, COMMUNITY_URL: communityUrl },
  stdio: ['ignore', 'pipe', 'inherit'],
});
const exited = once(server, 'exit');
let browser;
try {
  await Promise.race([
    once(server.stdout, 'data'),
    exited.then(() => {
      throw Error('Laborstart fehlgeschlagen.');
    }),
  ]);
  browser = await chromium.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
  );
  const page = await browser.newPage({ viewport: { width: 1280, height: 850 } });
  page.setDefaultTimeout(7500);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  // The UI test exercises a published change deterministically. The backend tests cover GitHub paging and ancestry.
  await page.route('**/api/repositories/*/updates', async (route) => {
    const url = new URL(route.request().url());
    url.pathname = url.pathname.replace(/\/updates$/, '');
    const repo = await (await page.request.get(url.href)).json();
    if (repo.baseline)
      repo.snapshot = {
        baselineId: repo.baseline.id,
        checkedAt: new Date().toISOString(),
        description: 'Sprachwerkzeug',
        branch: 'master',
        comparison: {
          status: 'ahead',
          ahead: 1,
          behind: 0,
          url: repo.url,
          commits: [{ title: 'Zeitmessung berichtigt', url: repo.url }],
        },
        releaseCount: 1,
        releases: [
          {
            title: 'Export aktualisiert',
            tag: 'vTest',
            published: '2026-12-06',
            notes: 'Zeitkorrektur beim Export',
            url: repo.url,
          },
        ],
        releasesPartial: false,
      };
    if (!repo.baseline && repo.url.endsWith('/first-trial'))
      repo.snapshot = {
        head: 'a'.repeat(40),
        checkedAt: new Date().toISOString(),
        description: 'A small voice recorder.',
        license: 'MIT',
        stars: 42,
        readme: {
          path: 'docs/README.md',
          purpose: 'Capture short ideas on the go.',
          audience: 'Designed for people who record interviews.',
          usage: 'Record audio from your microphone.',
        },
      };
    await route.fulfill({ json: repo });
  });
  const origin = 'http://127.0.0.1:' + port;
  await page.addInitScript(() => localStorage.setItem('lab-language', 'de'));
  await page.goto(origin);
  async function revealActions(row) {
    const more = row.locator('[data-more]');
    if ((await more.getAttribute('aria-expanded')) === 'false') await more.click();
  }
  const input = page.locator('#quick-url');
  await page.getByRole('heading', { name: 'Workbench' }).waitFor();
  await page.getByRole('link', { name: 'IsItWorth2Use', exact: true }).waitFor();
  assert.equal(await page.title(), 'Workbench · IsItWorth2Use');
  assert.equal(await page.locator('html').getAttribute('lang'), 'en');
  await page.getByRole('link', { name: 'Community pool' }).click();
  await page.getByText('Mixed results').waitFor();
  await page.getByText('2 labs · 1 passed · 1 failed').waitFor();
  const poolSearch = page.getByRole('searchbox', { name: 'Search public repositories' });
  await poolSearch.fill('no-matching-tool');
  await poolSearch.press('Enter');
  await page.getByRole('button', { name: 'Clear search' }).click();
  await page.getByRole('button', { name: 'Set up my trial' }).click();
  assert.equal(await input.inputValue(), 'https://github.com/' + publicRepo.name);
  assert.equal((await (await page.request.get(origin + '/api/runs')).json()).length, 0);
  await page.getByRole('link', { name: /Read only · Settings/ }).click();
  await page.getByRole('button', { name: 'Enable automatic sharing' }).click();
  await page.getByRole('button', { name: 'Turn off sharing' }).waitFor();
  await page.reload();
  await page.getByRole('button', { name: 'Turn off sharing' }).click();
  await page.getByRole('button', { name: 'Enable automatic sharing' }).waitFor();
  const visitor = await browser.newPage({ viewport: { width: 320, height: 780 } });
  await visitor.goto(communityUrl);
  await visitor.getByRole('heading', { level: 1, name: 'Is this repo worth using?' }).waitFor();
  assert.equal(await visitor.getByRole('link', { name: 'GitHub repository', exact: true }).getAttribute('href'),
    'https://github.com/moinsen-dev/IsItWorth2Use');
  assert.equal(await visitor.getByRole('link', { name: 'Install the workbench' }).getAttribute('href'), '/install');
  await visitor.getByRole('link', { name: 'Community results' }).click();
  await visitor.waitForURL(communityUrl + '/#community');
  await visitor.getByText('Mixed results').waitFor();
  await visitor.getByRole('link', { name: /See Nakama’s community checks/ }).click();
  assert.equal(await visitor.getByRole('searchbox').inputValue(), 'heroiclabs/nakama');
  await visitor.getByText('No matching repositories').waitFor();
  await visitor.getByRole('button', { name: 'Clear search' }).click();
  await visitor.getByText('Mixed results').waitFor();
  await visitor.getByText('Contribute from your workbench').click();
  assert.equal(await visitor.locator('#connect-command').textContent(), 'COMMUNITY_URL=' + communityUrl + ' ~/.local/bin/isitworth2use');
  assert.equal(await visitor.locator('button').filter({ hasText: 'trial' }).count(), 0);
  assert.ok(await visitor.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.doesNotMatch(await visitor.locator('body').innerText(), /Private test profile/);
  await visitor.close();
  await page.getByRole('link', { name: 'Workbench', exact: true }).click();
  await page.getByRole('heading', { name: 'Workbench' }).waitFor();
  await input.fill('not-a-repository');
  await input.press('Enter');
  await page.getByText('Enter a GitHub repository URL or owner/repository.').waitFor();
  await input.fill('example/first-trial');
  await page.getByRole('button', { name: 'Save only' }).click();
  await page.waitForURL('**/#repo/*');
  assert.equal(await (await page.request.get(origin + '/api/profile')).json(), null);
  assert.equal((await (await page.request.get(origin + '/api/runs')).json()).length, 0);
  await page.getByRole('link', { name: 'Workbench', exact: true }).click();
  const firstTool = page.locator('.bench-row').filter({ hasText: 'first-trial' });
  const disclosure = firstTool.getByRole('button', { name: 'first-trial', exact: true });
  await disclosure.press('Enter');
  const brief = firstTool.locator('[data-brief]');
  await brief.getByText(/Capture short ideas/).waitFor();
  assert.equal(await brief.locator('dt').count(), 9);
  assert.equal(await brief.locator('[data-evidence=tested]').count(), 0);
  await brief.locator('[data-evidence=open]').filter({ hasText: 'No trial yet' }).waitFor();
  assert.equal(
    await brief
      .getByRole('link', { name: /README/ })
      .first()
      .getAttribute('href'),
    'https://github.com/example/first-trial/blob/' + 'a'.repeat(40) + '/docs/README.md',
  );
  assert.equal((await (await page.request.get(origin + '/api/runs')).json()).length, 0);
  if (process.env.LAB_SCREENSHOTS)
    await firstTool.screenshot({ path: join(process.env.LAB_SCREENSHOTS, 'before-trial.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  assert.ok(
    await brief.evaluate(
      (el) => el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  if (process.env.LAB_SCREENSHOTS)
    await firstTool.screenshot({ path: join(process.env.LAB_SCREENSHOTS, 'before-trial-mobile.png') });
  await disclosure.press('Space');
  assert.equal(await disclosure.getAttribute('aria-expanded'), 'false');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.getByLabel('Trial focus').fill('Ease of setup and project fit');
  assert.equal(await page.locator('[data-reevaluate]').count(), 0);
  await firstTool.getByRole('button', { name: 'Set up trial' }).click();
  assert.deepEqual(errors, []);
  assert.equal(await input.inputValue(), 'https://github.com/example/first-trial');
  assert.ok(await page.getByLabel('Assessment provider').isVisible());
  assert.ok(await page.getByLabel('My current need').isVisible());
  const firstResult = page.waitForResponse(
    (r) => r.url().endsWith('/api/runs') && r.request().method() === 'POST',
  );
  await input.press('Enter');
  const firstResponse = await firstResult;
  assert.equal(firstResponse.status(), 202);
  const first = await firstResponse.json();
  await page.waitForURL('**/#probe/' + first.id);
  await page.getByText('Checkout in der Browserprobe nicht verfügbar.', { exact: false }).first().waitFor();
  const firstRun = await (await page.request.get(origin + '/api/runs/' + first.id)).json();
  assert.equal(firstRun.profile.interests, 'Ease of setup and project fit');
  assert.equal(firstRun.profile.locale, 'en');
  assert.equal(firstRun.status, 'fehlgeschlagen');
  await page.getByRole('link', { name: 'Trial history', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Find a report' }).fill('first-trial');
  assert.equal(await page.locator('.history-list a:visible').getAttribute('href'), '#probe/' + first.id);
  await page.getByRole('link', { name: 'Workbench', exact: true }).click();
  await page.getByRole('heading', { name: 'Workbench', exact: true }).waitFor();
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('heading', { name: 'My projects', exact: true }).waitFor();
  await page.getByLabel('Project name').fill('Hörprobe');
  await page.getByLabel('First open question').fill('Wie klingt Deutsch?');
  await page.getByRole('button', { name: 'Create project' }).click();
  await page.getByRole('heading', { name: 'Wie klingt Deutsch?' }).waitFor();
  await page.getByLabel('GitHub repository', { exact: true }).fill('https://github.com/tarpetos/mimvox');
  await page.getByLabel('Link to').selectOption({ label: 'Wie klingt Deutsch?' });
  await page.getByRole('button', { name: 'Link to project' }).click();
  await page.locator('.question-links a').waitFor();
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: /Hörprobe.*Wie klingt Deutsch/ }).click();
  await page.getByLabel('Answer', { exact: true }).fill('Hörprobe steht aus, Textimport funktioniert.');
  await page.getByRole('button', { name: 'Close question' }).click();
  await page.getByText('Answered questions (1)', { exact: true }).click();
  await page.getByRole('button', { name: 'Reopen' }).click();
  await page.getByRole('heading', { name: 'Wie klingt Deutsch?' }).waitFor();
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  assert.equal(await page.getByLabel('Project name').inputValue(), 'Hörprobe');
  await page.getByLabel('Your interests').fill('Sprachwerkzeuge');
  await page.getByLabel('AI for assessment').selectOption('codex');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await page.getByText('Trial profile saved.', { exact: true }).waitFor();
  await page.getByRole('link', { name: 'Workbench', exact: true }).click();
  await page.getByText('No trial yet', { exact: true }).waitFor();
  await page.getByRole('link', { name: /MimVox example report/ }).click();
  await page.getByRole('heading', { name: 'Conditionally useful' }).waitFor();
  await page.getByRole('button', { name: 'Save with example report' }).click();
  await page.getByRole('heading', { name: 'Since the last trial' }).waitFor();
  await page.getByText('Zeitkorrektur beim Export', { exact: true }).waitFor();
  await page.getByText('Zeitmessung berichtigt', { exact: true }).waitFor();
  await page.getByRole('link', { name: /Example profile · Test failed/i }).click();
  await page.getByText('Show trial log excerpt', { exact: true }).click();
  assert.match(await page.locator('details[open] pre').textContent(), /567 passed/);
  await page.getByRole('link', { name: /Back to repository/i }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByText('Zeitkorrektur beim Export', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.reload();
  await page.getByText('Zeitkorrektur beim Export', { exact: true }).waitFor();
  await page.getByRole('link', { name: /Hörprobe · Wie klingt Deutsch/ }).click();
  await page.getByRole('heading', { name: 'Wie klingt Deutsch?' }).waitFor();
  const project = await (
    await page.request.post(origin + '/api/projects', { data: { name: 'Filmwerkstatt' } })
  ).json();
  const repo = (await (await page.request.get(origin + '/api/repositories')).json()).find((r) =>
    r.url.endsWith('/mimvox'),
  );
  const fit = await page.request.post(origin + '/api/repositories/' + repo.id + '/fits', {
    data: {
      projectId: project.id,
      runId: repo.baseline.id,
      reason: 'Die Filmszene hat eine Sprecherrolle.',
      nextTest: 'Dieselbe Szene mit zwei Tonspuren ansehen.',
      projectSource: 'Konzept der Filmwerkstatt',
    },
  });
  assert.equal(fit.ok(), true);
  await page.goto(origin + '/#projekte');
  await page.getByLabel('Search projects').fill('Filmwerk');
  assert.equal(await page.title(), 'Projects · IsItWorth2Use');
  await page.locator('#project-results a').click();
  await page.getByRole('heading', { name: 'Suggested uses' }).waitFor();
  await page.getByRole('link', { name: 'tarpetos/mimvox', exact: true }).click();
  await page.getByRole('button', { name: 'Link to this project' }).click();
  await page.getByText('Already linked', { exact: true }).waitFor();
  const updated = await (await page.request.get(origin + '/api/repositories/' + repo.id)).json();
  assert(updated.links.some((item) => item.projectId === project.id));
  const store = openStore(home);
  let run;
  try {
    run = store.start('https://github.com/example/archive-check');
    store.save(
      {
        ...run,
        status: 'fertig',
        commit: 'a'.repeat(40),
        trial: { state: 'bestanden', log: 'Prüfprotokoll bleibt erhalten.' },
      },
      null,
    );
  } finally {
    store.close();
  }
  const trialRepo = join(home, 'proben', run.id, 'repo');
  await mkdir(trialRepo, { recursive: true });
  await writeFile(join(trialRepo, 'Beispiel.txt'), 'Testmaterial');
  await page.getByRole('link', { name: 'Workbench', exact: true }).first().click();
  await page.getByRole('button', { name: 'archive-check', exact: true }).click();
  await page.getByRole('link', { name: /Open tool details/ }).click();
  const preview = page.getByRole('link', { name: /Preview files before discarding/i });
  await preview.click();
  await page.getByLabel('Search file list').fill('Beispiel.txt');
  await page.getByText('repo/Beispiel.txt', { exact: true }).waitFor();
  assert.match(await page.locator('#file-count').innerText(), /1 of 3 entries/i);
  assert.match(await page.locator('#confirm-panel .cleanup-scope').innerText(), /3 entries in total/i);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.getByRole('link', { name: 'Back to tool' }).click();
  assert.equal(await readFile(join(trialRepo, 'Beispiel.txt'), 'utf8'), 'Testmaterial');
  await preview.click();
  const reason = 'Die Einrichtung dauert für dieses Projekt zu lange.';
  await page.getByLabel(/Why are you discarding/i).fill(reason);
  await page.getByRole('button', { name: 'Archive and delete trial files' }).click();
  await page.getByRole('heading', { name: 'Previously discarded' }).waitFor();
  await assert.rejects(readFile(join(trialRepo, 'Beispiel.txt')), { code: 'ENOENT' });
  await page.getByRole('button', { name: /^Menu/ }).click();
  await page.getByRole('navigation').getByRole('link', { name: 'Archive', exact: true }).click();
  await page.locator('.archive-reason').filter({ hasText: reason }).waitFor();
  await page.getByRole('link', { name: /Trial report · Software test passed/i }).click();
  await page.getByText('Show trial log excerpt', { exact: true }).click();
  await page.getByText('Prüfprotokoll bleibt erhalten.', { exact: true }).waitFor();
  await page.getByRole('link', { name: 'Workbench', exact: true }).click();
  await page.getByRole('heading', { name: 'Workbench', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'archive-check', exact: true }).count(), 0);
  await page.locator('#quick-url').fill('https://github.com/EXAMPLE/archive-check.git');
  await page.locator('#entry-match').getByText(reason, { exact: false }).waitFor();
  assert.ok(await page.locator('.save-only').isHidden());
  await page.getByRole('button', { name: /Review decision/ }).click();
  await page.getByRole('heading', { name: 'Previously discarded' }).waitFor();
  const savedArchive = openStore(home);
  let decision;
  try {
    decision = savedArchive.library.entries().find((r) => r.url.endsWith('/archive-check')).archived;
    const now = new Date().toISOString();
    savedArchive.library.saveArchiveScan(
      decision.id,
      {
        checkedAt: now,
        head: 'b'.repeat(40),
        branch: 'main',
        partial: false,
        evidence: [
          {
            kind: 'release',
            title: 'Faster installation',
            date: now,
            url: repo.url,
            matched: ['einrichtung', 'dauert'],
            relevant: true,
            excerpt: 'Installer setup now finishes sooner.',
          },
        ],
      },
      null,
    );
  } finally {
    savedArchive.close();
  }
  await page.getByRole('link', { name: 'Workbench', exact: true }).click();
  await page.getByRole('heading', { name: 'Changes that may address your reason' }).waitFor();
  await page.locator('#revisits').getByText(reason, { exact: true }).waitFor();
  await page.getByRole('link', { name: 'Faster installation ↗' }).waitFor();
  await page.getByRole('heading', { name: 'Changes that may address your reason' }).waitFor();
  const started = page.waitForResponse(
    (r) => r.url().endsWith('/api/runs') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Retest reason' }).click();
  const job = await (await started).json();
  await page.getByRole('heading', { name: 'Inconclusive in this trial' }).waitFor();
  await page.getByText('Checkout in der Browserprobe nicht verfügbar.', { exact: false }).first().waitFor();
  const recorded = await (await page.request.get(origin + '/api/runs/' + job.id)).json();
  assert.equal(recorded.revisit.decisionId, decision.id);
  assert.equal(recorded.revisit.runId, run.id);
  assert.equal(recorded.status, 'fehlgeschlagen');
  assert.equal(recorded.profile.locale, 'en');
  const retestDir = join(home, 'proben', job.id, 'repo');
  await mkdir(retestDir, { recursive: true });
  await writeFile(join(retestDir, 'neu.txt'), 'Neue Prüfdatei');
  await page.getByRole('button', { name: 'Keep archived', exact: true }).click();
  await page.getByRole('heading', { name: 'Clean up this trial' }).waitFor();
  await page.getByText('repo/neu.txt', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.getByRole('link', { name: 'Back to trial report', exact: true }).click();
  await page.reload();
  await page.getByRole('link', { name: 'Review and clean up this trial’s files' }).click();
  await page.getByRole('button', { name: 'Delete trial files', exact: true }).click();
  await page.getByText(/Trial files cleaned up/).waitFor();
  assert.equal(
    (await (await page.request.get(origin + '/api/runs/' + job.id)).json()).revisit.reason,
    reason,
  );
  await page.getByRole('link', { name: /Back to repository/i }).click();
  await page.getByRole('heading', { name: 'Previously discarded' }).waitFor();
  await page.getByRole('heading', { name: 'Previously discarded' }).waitFor();
  await page.locator('.archive-reason').filter({ hasText: reason }).waitFor();
  await page.goto(origin + '/#probe/' + job.id);
  await page.getByRole('button', { name: 'Restore to collection', exact: true }).click();
  await page.getByText('The repository is in your collection.', { exact: false }).waitFor();
  await page.getByRole('link', { name: 'Open repository', exact: true }).click();
  await page.getByRole('heading', { name: 'Decision', exact: true }).waitFor();
  await page.getByText('Decision history', { exact: true }).click();
  await page.getByText(reason, { exact: false }).first().waitFor();
  const followupStore = openStore(home);
  let seed;
  const question = 'Run tests/test_layout.py with the larger font.';
  try {
    seed = followupStore.start('https://github.com/example/followup-check');
    followupStore.save(
      {
        ...seed,
        status: 'fertig',
        assessment: { verdict: 'Ausprobieren', projects: [], limits: [], next: question },
      },
      null,
    );
  } finally {
    followupStore.close();
  }
  await page.goto(origin + '/#probe/' + seed.id);
  await page.getByRole('link', { name: 'Suggested follow-up' }).click();
  assert.equal(await page.locator('#next-trial').evaluate((el) => el === document.activeElement), true);
  const followupResponse = page.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().endsWith('/followup'),
  );
  await page.getByRole('button', { name: 'Start follow-up', exact: true }).click();
  const response = await followupResponse;
  assert.equal(response.status(), 202);
  const child = await response.json();
  await page.getByRole('heading', { name: 'Inconclusive', exact: true }).waitFor();
  await page.getByText(question, { exact: true }).waitFor();
  const saved = await (await page.request.get(origin + '/api/runs/' + child.id)).json();
  assert.equal(saved.followup.parentId, seed.id);
  assert.equal(saved.followup.question, question);
  await page.getByRole('link', { name: 'Original trial report' }).click();
  assert.equal(
    await page.getByRole('link', { name: 'Open follow-up report' }).getAttribute('href'),
    '#probe/' + child.id,
  );
  const nested = openStore(home);
  let practice;
  try {
    const profile = nested.profile();
    nested.setProfile({ ...profile, projects: [...profile.projects, { name: 'Neon Coil' }] });
    const nakamaParent = nested.start('https://github.com/heroiclabs/nakama');
    nested.save({ ...nakamaParent, status: 'fertig' }, null);
    const practiceRun = nested.start(nakamaParent.url);
    const projectId = practiceRun.profile.projects.find((p) => p.name === 'Neon Coil').id;
    const table = [
      { rank: 1, name: 'Alpha', score: 2 },
      { rank: 2, name: 'Beta', score: 1 },
    ];
    practice = nested.save(
      {
        ...practiceRun,
        status: 'fertig',
        followup: { kind: 'neon-season', parentId: nakamaParent.id, projectId, question: 'Practice standings?' },
        assessment: {
          verdict: 'Ausprobieren',
          summary: 'The adapter stored the match result.',
          rating: { task: 4, reliability: 3, setup: 3, evidence: 'Practice ranks agreed after one match.' },
          projects: [],
          limits: ['Official scoring remains open.'],
        },
        trial: {
          state: 'bestanden',
          log: 'Independent Nakama reads checked for season, match, owners, ranks and points: match.',
          season: {
            outcome: 'match',
            clients: ['Alpha', 'Beta'],
            season: 'testing',
            board: 'neon_practice_testing',
            matchId: 'practice-game',
            views: [table, table],
            officialCounts: [0, 0],
            rankedRoomReady: false,
          },
        },
      },
      null,
    );
  } finally {
    nested.close();
  }
  await page.goto(origin + '/#probe/' + practice.id);
  await page.getByText('Score 70/100', { exact: true }).click();
  await page.getByText('Practice ranks agreed after one match.').waitFor();
  await page.getByRole('link', { name: /View score in Workbench/ }).click();
  await page.getByText('Practice ranks agreed after one match.').waitFor();
  await page.reload();
  await page.getByText('Practice ranks agreed after one match.').waitFor();
  await page.getByRole('link', { name: 'Open assessment report' }).click();
  await page
    .getByText(
      'Can two Neon Coil clients play a ranked match without bots and then see the same official season standings?',
      { exact: true },
    )
    .waitFor();
  await page.getByRole('button', { name: 'Start follow-up', exact: true }).click();
  await page.getByRole('heading', { name: 'League trial inconclusive' }).waitFor();
  assert.equal(
    await page.getByRole('link', { name: 'Back to practice report' }).getAttribute('href'),
    '#probe/' + practice.id,
  );
  await page.getByRole('link', { name: 'Workbench', exact: true }).click();
  await revealActions(page.locator('.bench-row').filter({ has: page.getByRole('button', {name:'nakama', exact:true}) }));
  await page.getByRole('button', { name: 'Use tested need' }).click();
  const projectPreview = page.getByRole('dialog');
  await projectPreview.getByText(/Confirmed for Neon Coil/).waitFor();
  assert.equal(await projectPreview.getByText('70/100', { exact: true }).count(), 2);
  await projectPreview.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Explain score for nakama · Score 70/100' }).click();
  await page.getByText('Practice ranks agreed after one match.').waitFor();
  assert.equal(
    await page.getByRole('link', { name: 'Open assessment report' }).getAttribute('href'),
    '#probe/' + practice.id,
  );
  // Persist two assessments to exercise the score and its source through the real collection.
  const scores = openStore(home);
  let rated;
  try {
    for (const [name, rating] of [
      ['score-complete', { task: 4, reliability: 3, setup: 2, evidence: 'Two independent reads matched.' }],
      ['score-missing', null],
    ]) {
      const job = scores.start('https://github.com/example/' + name);
      scores.save(
        {
          ...job,
          status: 'fertig',
          readme: { purpose: 'Compare game standings across clients.' },
          trial: { state: 'bestanden' },
          assessment: {
            verdict: 'Ausprobieren',
            summary: 'Test assessment.',
            category: 'Backend',
            tags: ['Multiplayer', 'multiplayer', name],
            projects: [],
            limits: [],
            rating,
            ratingGap: rating ? null : 'Setup on a clean device has not been tested.',
          },
        },
        null,
      );
      if (rating) rated = job;
    }
  } finally {
    scores.close();
  }
  await page.goto(origin + '/#repos');
  await page.getByRole('navigation').getByRole('link', { name: 'Trial history', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Find a report' }).fill('Podcast studio');
  await page
    .locator('.history-list a:visible')
    .getByText(/tarpetos\/mimvox/)
    .waitFor();
  await page.getByRole('navigation').getByRole('link', { name: 'Workbench', exact: true }).click();
  const complete = page
    .locator('.bench-row')
    .filter({ has: page.getByRole('button', { name: 'score-complete', exact: true }) });
  const layout = async (width, height, expectedRows) => {
    await page.setViewportSize({ width, height });
    const stats = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      count: [...document.querySelectorAll('.bench-row')].filter((row) => {
        const box = row.getBoundingClientRect();
        return box.height && box.top >= 0 && box.bottom <= innerHeight;
      }).length,
    }));
    if (process.env.LAB_SCREENSHOTS)
      await page.screenshot({ path: join(process.env.LAB_SCREENSHOTS, `workbench-${width}.png`) });
    assert.ok(stats.width <= width, `${width}px layout overflows to ${stats.width}px`);
    assert.ok(stats.count >= expectedRows, `Only ${stats.count} complete rows at ${width}px`);
  };
  await complete.waitFor();
  await complete.getByText('Compare game standings across clients.', {exact: true}).first().waitFor();
  assert.equal(await complete.locator('[data-technical]').innerText(), 'Software test · passed');
  assert.equal(await complete.locator('[data-decision]').innerText(), 'Need unconfirmed');
  const screenSize = page.viewportSize();
  await layout(1280, 720, 3);
  await layout(390, 844, 1);
  await layout(320, 680, 1);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.evaluate(() => { document.documentElement.style.fontSize = '19px'; });
  await layout(412, 915, 1);
  await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize(screenSize);
  await complete.getByRole('button', { name: /Explain score for/ }).click();
  await complete.getByText('Two independent reads matched.').waitFor();
  assert.equal(
    await complete.getByRole('link', { name: 'Open assessment report' }).getAttribute('href'),
    '#probe/' + rated.id,
  );
  assert.match(
    await complete.locator('section:visible').innerText(),
    /50 %[\s\S]*4\/5[\s\S]*25 %[\s\S]*3\/5[\s\S]*25 %[\s\S]*2\/5/,
  );
  assert.match(await complete.locator('[data-open=score]').innerText(), /65\/100/);
  await page.getByRole('button', { name: /Explain score for score-missing/ }).click();
  await page.getByText('Setup on a clean device has not been tested.', { exact: true }).waitFor();
  const selectTag = page.getByRole('combobox', { name: 'Filter by tag', exact: true });
  await complete.getByRole('button', { name: 'Filter by tag · Multiplayer', exact: true }).press('Enter');
  assert.equal(await selectTag.inputValue(), 'multiplayer');
  assert.equal(await page.locator('.bench-row:visible').count(), 2);
  assert.equal(await selectTag.locator('option[value=multiplayer]').count(), 1);
  await page.getByRole('searchbox').fill('score-missing');
  assert.equal(await page.locator('.bench-row:visible').count(), 1);
  await page.getByRole('searchbox').fill('no match');
  await page.getByRole('button', { name: 'Reset filters' }).click();
  assert.equal(await selectTag.inputValue(), '');
  await complete.getByRole('button', { name: 'score-complete', exact: true }).press('Enter');
  assert.equal(
    await complete.getByRole('link', { name: 'Read latest report' }).getAttribute('href'),
    '#probe/' + rated.id,
  );
  await selectTag.selectOption('multiplayer');
  const details = complete.getByRole('link', { name: /Open tool details/ });
  await details.scrollIntoViewIfNeeded();
  const previousPosition = await page.evaluate(() => scrollY);
  await details.click();
  await page.getByRole('heading', { name: 'Trial history' }).waitFor();
  await page.goBack();
  await details.waitFor();
  assert.equal(await selectTag.inputValue(), 'multiplayer');
  assert.equal(await complete.locator('[data-open=info]').getAttribute('aria-expanded'), 'true');
  assert.ok(await details.evaluate(el => el === document.activeElement));
  const restoredPosition = await page.evaluate(() => scrollY);
  assert.ok(Math.abs(restoredPosition - previousPosition) < 5, `Scroll ${previousPosition} → ${restoredPosition}`);
  await selectTag.selectOption('');
  // A hover filter on the title used to shrink the stretched hit target to the text.
  const face = complete.locator('.bench-face');
  await face.scrollIntoViewIfNeeded();
  const bounds = await face.boundingBox();
  await page.mouse.click(bounds.x + bounds.width - 6, bounds.y + bounds.height - 6);
  assert.equal(await complete.locator('[data-open=info]').getAttribute('aria-expanded'), 'false');
  // A technically successful test must not override a personal decision.
  const trialCount = async () => (await (await page.request.get(origin + '/api/runs')).json()).length;
  const beforeDecision = await trialCount();
  await complete.getByText('Need unconfirmed', { exact: true }).waitFor();
  await revealActions(complete);
  await page.keyboard.press('Escape');
  assert.equal(await complete.locator('[data-more]').getAttribute('aria-expanded'), 'false');
  await revealActions(complete);
  await complete.getByRole('button', {name:'Check for updates'}).click();
  await complete.getByRole('heading', {name:'Since the last trial'}).waitFor();
  await complete.getByRole('button', {name:'Watch for…'}).click();
  await complete.locator('[name=condition]').selectOption('integration');
  await complete.locator('[name=keyword]').fill('Discord');
  await complete.getByRole('button',{name:'Watch this condition'}).click();
  await complete.locator('.bench-face').getByText('A new integration · Discord').waitFor();
  assert.equal(await complete.locator('[data-trial]').count(), 0);
  await complete.getByRole('button', { name: /Review reason/ }).click();
  await complete.locator('.bench-panel:visible').getByText(/No automatic retest/).waitFor();
  await revealActions(complete);
  await complete.getByRole('button',{name:'Stop watching'}).click();
  await complete.getByText('Need unconfirmed', { exact: true }).waitFor();
  await revealActions(complete);
  await complete.getByRole('button',{name:'Set need',exact:true}).click();
  await complete.locator('textarea').fill('Compare season standings for both players');
  await complete.getByRole('button',{name:'Confirm need'}).click();
  await complete.getByText('Need confirmed',{exact:true}).waitFor();
  await revealActions(complete);
  await complete.getByRole('button',{name:'Not for me'}).click();
  await complete.getByLabel('No current need').check();
  await complete.getByLabel('Note (optional)').fill('My existing workflow already covers it.');
  await complete.getByRole('button',{name:'Archive & remember'}).click();
  await page.getByText('Archived without deleting trial files.',{exact:true}).first().waitFor();
  await page.getByRole('link',{name:'Workbench',exact:true}).click();
  await page.locator('#quick-url').fill('EXAMPLE/Score-Complete.git');
  await page.locator('#entry-match').getByText(/My existing workflow/).waitFor();
  await page.locator('#quick-url').press('Enter');
  await page.getByRole('heading',{name:'Previously discarded'}).waitFor();
  await page.getByRole('button',{name:'Restore to collection'}).click();
  await page.getByText('Need confirmed',{exact:true}).waitFor();
  assert.equal(await trialCount(),beforeDecision);
  await page.getByRole('link',{name:'Workbench',exact:true}).click();
  await complete.getByRole('button',{name:/Explain score/}).click();
  await complete.getByText('Two independent reads matched.').waitFor();
  // Preview and apply through the server. Only this isolated lab receives an adoption.
  const previousViewport = page.viewportSize();
  await page.setViewportSize({ width: 1280, height: 850 });
  const originalReport = async () => (await page.request.get(origin + '/api/runs/' + rated.id)).json();
  const savedReport = await originalReport();
  const modal = page.getByRole('dialog');
  await revealActions(complete);
  await complete.getByRole('button', { name: 'Re-evaluate', exact: true }).click();
  await modal.getByText('65/100', { exact: true }).waitFor();
  await modal.getByText(/A personal score now requires a confirmed need/).waitFor();
  await modal.getByText(/did not assess your current need/).waitFor();
  await modal.getByText(/Reliability 3\/5 · Ease of setup 2\/5/).waitFor();
  if (process.env.LAB_SCREENSHOTS)
    await page.screenshot({ path: join(process.env.LAB_SCREENSHOTS, 'reevaluation.png') });
  await modal.getByRole('button', { name: 'Cancel' }).click();
  assert.match(await complete.locator('[data-open=score]').innerText(), /65\/100/);
  await page.getByRole('searchbox').fill('score-complete');
  await page.getByRole('button', { name: 'Re-evaluate all' }).click();
  const all = modal.getByRole('checkbox', { name: /Select all eligible/ });
  await all.waitFor();
  assert.ok((await modal.locator('.review-card').count()) >= 2);
  await modal.getByText('example/score-missing', { exact: true }).waitFor();
  await modal.getByText(/^Needs evidence \(/).waitFor();
  await modal.getByText(/^Example reports \(/).waitFor();
  await all.uncheck();
  assert.ok(await modal.getByRole('button', { name: 'Apply selected (0)' }).isDisabled());
  await modal.getByRole('checkbox', { name: 'example/score-complete' }).check();
  await page.setViewportSize({ width: 375, height: 740 });
  if (process.env.LAB_SCREENSHOTS)
    await page.screenshot({ path: join(process.env.LAB_SCREENSHOTS, 'reevaluation-mobile.png') });
  assert.ok(await modal.evaluate((el) => el.scrollWidth <= el.clientWidth &&
    el.querySelector('.review-list').scrollWidth <= el.querySelector('.review-list').clientWidth));
  await modal.getByRole('button', { name: 'Apply selected (1)' }).click();
  await complete.getByText('Rules v2 · Current').waitFor();
  await page.setViewportSize(previousViewport);
  await page.reload();
  await complete.getByRole('button', { name: /Technical findings/ }).click();
  await complete.getByText('Re-evaluation history (1)').click();
  await complete.locator('.review-history').getByText('65/100', { exact: true }).waitFor();
  assert.deepEqual(await originalReport(), savedReport);
  assert.equal(await trialCount(), beforeDecision);
  const reviewed = (await (await page.request.get(origin + '/api/workspace')).json()).repositories;
  assert.equal(reviewed.filter(r => r.reviews.length).length, 1);
  assert.equal(reviewed.find(r => r.reviews.length).reviews[0].runId, rated.id);
  await revealActions(complete);
  await complete.getByRole('button', { name: 'Re-evaluate', exact: true }).click();
  await modal.getByText(/Already up to date/).waitFor();
  await modal.getByRole('button', { name: 'Close' }).click();
  await revealActions(complete);
  await complete.getByRole('button', { name: 'Not for me' }).click();
  await complete.getByLabel('Poor workflow fit').check();
  await complete.getByRole('button', { name: 'Save without archiving' }).click();
  await complete.getByText('Decision changed').waitFor();
  await revealActions(complete);
  await complete.getByRole('button', { name: 'Re-evaluate', exact: true }).click();
  await modal.getByText('Poor workflow fit', { exact: true }).waitFor();
  await modal.getByRole('button', { name: 'Apply', exact: true }).click();
  await complete.getByText('Rules v2 · Current').waitFor();
  await complete.getByRole('button', { name: /Technical findings/ }).click();
  await complete.getByText('Re-evaluation history (2)').waitFor();
  await complete.getByRole('link', { name: 'Open assessment report' }).click();
  await page.getByText('Score 65/100', { exact: true }).waitFor();
  await page.getByRole('link', { name: 'View current assessment in Workbench' }).click();
  await complete.getByText('Re-evaluation history (2)').waitFor();
  await complete.getByRole('button', { name: 'score-complete', exact: true }).click();
  await complete.getByRole('link', { name: /Open tool details/ }).click();
  await page.getByText('Re-evaluation history (2)').click();
  await page.locator('.review-history').getByText('65/100', {exact:true}).waitFor();
  await page.getByRole('link', { name: 'Workbench', exact: true }).click();
  assert.deepEqual(await originalReport(), savedReport);
  // Seed a local inbox through the real importer without making any GitHub changes.
  const inbox = openStore(home);
  let game;
  try {
    const old = inbox.profile();
    inbox.setProfile({
      ...old,
      projects: old.projects.map((p) =>
        p.name === 'Neon Coil'
          ? { ...p, description: 'Multiplayer action game with leaderboards and realtime rooms.' }
          : p,
      ),
    });
    game = inbox.library.activeProjects().find((p) => p.name === 'Neon Coil');
    const samples = [
      ['heroiclabs/nakama', 'Multiplayer game backend with leaderboards and realtime chat.'],
      ['example/game-engine', 'Multiplayer game engine with seasonal leaderboards.'],
      ['example/camera', 'Desktop camera exerciser.'],
    ];
    await inbox.stars.sync('sample', {
      get: async () =>
        Response.json(
          samples.map(([name, description], i) => ({
            starred_at: new Date(Date.UTC(2026, 11, 3 - i)).toISOString(),
            repo: {
              id: i + 1,
              full_name: name,
              private: false,
              description,
              archived: i === 2,
              stargazers_count: 100 - i,
              language: 'Go',
              topics: i === 2 ? ['image'] : ['game', 'multiplayer', 'leaderboards'],
            },
          })),
        ),
    });
  } finally {
    inbox.close();
  }
  let briefRequests = 0;
  await page.route('**/api/stars/2/brief', async (route) => {
    briefRequests++;
    await route.fulfill({
      json: {
        head: 'b'.repeat(40),
        created: '2019-10-21T12:00:00Z',
        readme: {
          path: 'README.md',
          purpose: 'Synchronize game state across devices.',
          usage: 'Run a game server with Docker Compose.',
        },
      },
    });
  });
  await page.getByRole('link', { name: 'Star inbox', exact: true }).click();
  const search = page.getByRole('searchbox', { name: 'Search stars' });
  await search.waitFor();
  await page.waitForFunction(
    () => !document.querySelector('#star-model')?.textContent.includes('Matching projects locally'),
    undefined,
    { timeout: 30000 },
  );
  const candidate = page.getByRole('article', { name: 'example/game-engine' });
  await candidate.getByText('Neon Coil', { exact: false }).first().waitFor();
  const screenshot = async (name) => {
    if (process.env.LAB_SCREENSHOTS)
      await page.screenshot({ path: join(process.env.LAB_SCREENSHOTS, name + '.png'), fullPage: true });
  };
  await screenshot('inbox-mobile');
  assert.equal(await page.locator('#star-project').isVisible(), false);
  await page.getByRole('button', { name: /^Filters/ }).click();
  assert.equal(await page.locator('#star-project').isVisible(), true);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.setViewportSize({ width: 1350, height: 970 });
  await screenshot('inbox-desktop');
  const beforeBrief = await (await page.request.get(origin + '/api/workspace')).json();
  assert.equal(briefRequests, 0);
  const questions = candidate.getByRole('button', { name: /Key questions/ });
  const answers = candidate.locator('[data-star-brief]');
  await questions.press('Enter');
  await answers.getByText(/Synchronize game state/).waitFor();
  assert.equal(await answers.locator('dt').count(), 9);
  assert.equal(await answers.locator('[data-evidence=tested]').count(), 0);
  await answers.getByRole('link', { name: 'Neon Coil' }).waitFor();
  await answers.getByText(/No trial yet/).waitFor();
  await screenshot('star-brief');
  await questions.press('Space');
  await questions.click();
  assert.equal(briefRequests, 1);
  await page.locator('#star-project').selectOption(game.id);
  await answers.getByRole('link', { name: 'Neon Coil' }).waitFor();
  assert.equal(briefRequests, 1);
  await page.locator('#star-project').selectOption('');
  assert.deepEqual(
    (await (await page.request.get(origin + '/api/workspace')).json()).repositories,
    beforeBrief.repositories,
  );
  await questions.click();
  const settings = page.getByRole('link', { name: 'Settings', exact: true });
  const gh = page.getByRole('region', { name: 'GitHub connection' });
  await settings.click();
  await gh.getByText('Public only').waitFor();
  await gh.getByText(/anonymous GitHub limit/).waitFor();
  await page.getByText('MCP setup', { exact: true }).click();
  const config = page.getByLabel('MCP server configuration');
  assert.match(await config.inputValue(), /^\[mcp_servers\.isitworth2use\]/);
  await page.getByLabel('Client configuration').selectOption('claude');
  const entry = JSON.parse(await config.inputValue()).mcpServers.isitworth2use;
  assert.equal(entry.env.LAB_PORT, String(port));
  assert.equal(entry.command, process.execPath);
  assert.match(entry.args[0], /\/src\/mcp\.js$/);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (value) => { window.copied = value; } },
    });
  });
  await page.getByRole('button', { name: 'Copy configuration' }).click();
  assert.equal(await page.evaluate(() => window.copied), await config.inputValue());
  await page.locator('#mcp-status').getByText('Copied.', { exact: true }).waitFor();
  await page.evaluate(() => { delete navigator.clipboard; });
  await page.getByLabel('Client configuration').selectOption('agy');
  assert.deepEqual(JSON.parse(await config.inputValue()).mcpServers.isitworth2use, entry);
  assert.equal(await page.locator('#mcp-status').textContent(), '');
  await page.getByLabel('Client configuration').selectOption('codex');
  await screenshot('settings-public');
  await gh.getByRole('button', { name: 'Connect GitHub' }).click();
  await gh.getByRole('button', { name: 'Sign in on GitHub' }).click();
  await gh.getByText('A1BC-DEF2').waitFor();
  assert.equal(
    await gh.getByRole('link', { name: /Continue on GitHub/ }).getAttribute('href'),
    'https://github.com/login/device',
  );
  await screenshot('settings-device');
  await writeFile(join(home, 'test-auth'), 'granted');
  await gh.getByText('Connected · @sample').waitFor();
  await gh.getByText(/4,921 of 5,000 GitHub GraphQL points/).waitFor();
  await gh.getByText(/separate GitHub REST allowance/).waitFor();
  await screenshot('settings-connected');
  await page.setViewportSize({ width: 390, height: 844 });
  await screenshot('settings-mobile');
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.evaluate(() => (document.documentElement.style.fontSize = '19px'));
  assert(await config.evaluate((el) => el.scrollHeight <= el.clientHeight + 1));
  await screenshot('settings-dark');
  await gh.getByRole('link', { name: '1 private' }).click();
  await page.waitForURL('**/#stars/private');
  await page.getByText('4 stars · 1 private').waitFor();
  assert.equal(await page.locator('#star-view').inputValue(), 'private');
  await page.locator('#star-view').selectOption('all');
  await page.getByRole('button', { name: /^Filters/ }).click();
  await page.getByText('4 stars · 1 private').waitFor();
  await page.getByRole('button', { name: /^Filters/ }).click();
  await page.locator('#star-view').selectOption('private');
  const privateRow = page.getByRole('article', { name: 'studio/season-service' });
  await privateRow.getByText('Private', { exact: true }).waitFor();
  assert.equal(await privateRow.getByRole('button', { name: 'Run trial' }).count(), 0);
  await privateRow.getByRole('link', { name: 'Neon Coil' }).waitFor();
  await page.getByText(/1 with project suggestions/).waitFor();
  await screenshot('private-mobile-dark');
  await privateRow.getByRole('button', { name: /Key questions/ }).click();
  const privateBrief = privateRow.locator('[data-star-brief]');
  await privateBrief.getByText(/Compare season standings/).waitFor();
  assert.equal(await privateBrief.locator('dt').count(), 9);
  await privateBrief.getByRole('link', { name: 'Neon Coil' }).waitFor();
  assert.equal(await privateRow.locator('[data-act=save],[data-act=run]').count(), 0);
  await screenshot('star-brief-private-mobile');
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.setViewportSize({ width: 1350, height: 970 });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.evaluate(() => (document.documentElement.style.fontSize = ''));
  await screenshot('private-desktop');
  await privateRow.getByRole('button', { name: /Key questions/ }).click();
  await page.getByRole('link', { name: /1 content match/ }).waitFor({ timeout: 30000 });
  await page.getByRole('link', { name: /1 content match/ }).click();
  const analyzed = page.getByRole('article', { name: 'example/camera' });
  await analyzed.getByText(/Content match/).waitFor();
  await analyzed.locator('.star-evidence summary').click();
  await screenshot('star-analysis');
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.match(
    await analyzed.getByRole('link', { name: /src\/arena.go/ }).getAttribute('href'),
    /\/blob\/a{40}\/src\/arena.go$/,
  );
  await analyzed.locator('.star-evidence summary').click();
  await page.locator('#star-view').selectOption('unmatched');
  await page.getByText('No matching stars').waitFor();
  await page.getByRole('button', { name: 'Sync now' }).click();
  await page.getByText(/Synced 4 stars/).waitFor();
  await page.locator('#star-view').selectOption('all');
  await settings.click();
  await gh.getByRole('button', { name: 'Disconnect' }).click();
  await gh.getByText('Public only').waitFor();
  const publicState = await (await page.request.get(origin + '/api/stars')).json();
  assert.equal(publicState.connected, false);
  assert.equal(publicState.rows.length, 3);
  assert.ok(!JSON.stringify(publicState).includes('season-service'));
  await page.getByRole('link', { name: 'Star inbox', exact: true }).click();
  await search.waitFor();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '19px';
  });
  await screenshot('inbox-dark');
  await search.fill('heroiclabs/nakama');
  const inboxScore = page.getByRole('link', { name: /Neon Coil · Practice · Score 70/ });
  await inboxScore.waitFor();
  assert.match(await inboxScore.getAttribute('href'), /^#repos\/.+\/score$/);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(await page.locator('article.star-row').count(), 1);
  await search.fill('game-engine');
  await candidate.locator('summary').click();
  await candidate.getByRole('combobox').selectOption({ label: 'Neon Coil' });
  await candidate.getByRole('button', { name: 'Hide from inbox' }).click();
  await page.getByText('No matching stars').waitFor();
  await page.locator('#star-view').selectOption('dismissed');
  await candidate.getByRole('button', { name: 'Return to inbox' }).click();
  await candidate.waitFor({ state: 'hidden' });
  await page.locator('#star-view').selectOption('all');
  await page.locator('#star-project').selectOption(game.id);
  await candidate.getByRole('button', { name: 'Save to Workbench' }).click();
  await candidate.getByRole('link', { name: 'In Workbench' }).waitFor();
  assert.ok(await candidate.getByRole('link', { name: 'In Workbench' }).evaluate(el => el === document.activeElement));
  const trialRequest = page.waitForRequest((r) => r.url().endsWith('/api/runs') && r.method() === 'POST');
  await candidate.getByRole('button', { name: 'Run trial' }).click();
  assert.deepEqual((await trialRequest).postDataJSON().projectIds, [game.id]);
  await page.waitForURL('**/#probe/*');
  await page.getByRole('heading', { name: 'game-engine' }).waitFor();
  // The report renders while the lab still owns the trial slot. Wait for the fixture to finish.
  await page.getByText('Checkout in der Browserprobe nicht verfügbar.', { exact: false }).first().waitFor({ timeout: 15000 });
  await page.getByRole('link', { name: 'Workbench', exact: true }).click();
  await page.getByRole('button', { name: 'Re-evaluate all' }).click();
  await all.waitFor();
  const remaining = await modal.locator('.review-card').count();
  assert.ok(remaining > 0);
  await modal.getByRole('button', { name: `Apply selected (${remaining})` }).click();
  await page.locator('#notice').getByText(/Original reports kept/).waitFor();
  assert.equal((await (await page.request.post(origin + '/api/reevaluations/preview', {data:{}})).json())
    .filter(item => item.token).length, 0);
  assert.deepEqual(await originalReport(), savedReport);
  // Saved VM evidence must survive a metadata refresh, even without a standard trial.
  const savedVm = await page.request.post(origin + '/api/repositories', {data:{url:'https://github.com/example/locator'}});
  const locatorRepo = await savedVm.json();
  const vmTrial = {
    id:crypto.randomUUID(), repoId:locatorRepo.id, url:locatorRepo.url, commit:'f'.repeat(40),
    created:'2026-12-10T12:00:00Z', finished:'2026-12-10T12:04:00Z', phase:'Trial complete', state:'ready', steps:[],
    followups:[{key:crypto.randomUUID(), question:'Findet es Lindenmuseum mit Tippfehlern?',
      state:'complete', finished:'2026-12-10T12:05:00Z', created:'2026-12-10T12:04:00Z', code:0, output:'6/6 first hits'}],
  };
  const next = 'Check similar place names in a larger index.';
  const evidenceDb = new DatabaseSync(join(home, 'labor.sqlite'));
  try {
    evidenceDb.prepare('INSERT INTO vm_trials VALUES(?,?,?)').run(vmTrial.id, vmTrial.repoId, JSON.stringify(vmTrial));
    evidenceDb.prepare('INSERT INTO report_reviews VALUES(?,?,?)').run('vm', vmTrial.id, JSON.stringify({
      finished:vmTrial.finished, followupKey:vmTrial.followups[0].key, state:'ready', provider:'codex',
      result:{decision:'Try for this use', use:'Find places by name.', finding:'All matched.',
        limitation:'Only two places tested.', next, sources:[]},
    }));
  } finally { evidenceDb.close(); }
  await page.reload();
  const lookup = page.locator('#filter-tools');
  for (const q of ['Lindenmuseum','Tippfehler','typo-tolerant place search']) {
    await lookup.fill(q);
    assert.equal(await page.locator('.bench-row:visible').count(), 1);
    assert.match(await page.locator('.bench-row:visible').innerText(), /6\/6 first hits/);
  }
  const located = page.locator('.bench-row:visible');
  await located.locator('.bench-open').click();
  assert.match(await located.innerText(), /Only two places tested/);
  assert.doesNotMatch(await located.innerText(), /No trial yet/);
  await located.locator('[data-open=score]').click();
  assert.match(await located.innerText(), /A personal score requires/);
  await located.getByRole('link', {name:'Follow up', exact:true}).click();
  await page.waitForFunction(value => document.querySelector('.report-chat textarea[name=question]')?.value === value, next);
  assert.equal(await page.locator('[data-plan]').isEnabled(), true);
  await page.goBack();
  await lookup.waitFor();
  assert.equal(await lookup.inputValue(), 'typo-tolerant place search');
  // Inspect a saved service result without starting a real guest during UI tests.
  const serviceRepo = await (await page.request.post(origin + '/api/repositories', {data:{url:'https://github.com/example/notebook'}})).json();
  const serviceId = crypto.randomUUID();
  const serviceDb = new DatabaseSync(join(home, 'labor.sqlite'));
  try {
    const useCase = { method:'api', runtime:'npm', entry:'package.json', args:[], task:'Find a saved fact after restarting.',
      state:'verified', matches:2, writes:2, reason:'Test storage.', quote:'Store a fact.', source:'README', limit:'Two queries only.',
      example:{input:'Where are the keys?', stored:'Locker LAB-1234567890', expected:'LAB-1234567890'},
      control:{input:'Where is the bike?', stored:'Garage LAB-abcdefghij', expected:'LAB-abcdefghij'},
      checks:[{name:'example', matched:true, actual:'Locker LAB-1234567890'}, {name:'control', matched:true, actual:'Garage LAB-abcdefghij'}] };
    serviceDb.prepare('INSERT INTO vm_trials VALUES(?,?,?)').run(serviceId,serviceRepo.id,JSON.stringify({
      ...vmTrial, id:serviceId, repoId:serviceRepo.id, url:serviceRepo.url, followups:[], useCase,
    }));
    serviceDb.prepare('INSERT INTO report_reviews VALUES(?,?,?)').run('vm',serviceId,JSON.stringify({
      finished:vmTrial.finished, state:'ready', provider:'codex', result:{decision:'Try for this use',use:'Find notes.',
        finding:'Two hits', limitation:'Two facts only.',next:'Test other queries.',sources:[]},
    }));
  } finally { serviceDb.close(); }
  await page.goto(origin + '/#vm/' + serviceId);
  await page.getByRole('heading', { name:'Try for this use' }).waitFor();
  await page.locator('.use-case summary').click();
  assert.match(await page.locator('.use-samples').innerText(),/First hit after restart/);
  assert.equal(await page.locator('[data-practice]').count(),0);
  await page.goBack();
  await lookup.waitFor();
  const demoStore = openStore(home, { communityUrl });
  try {
    const example = demoStore.start('https://github.com/example/converter');
    demoStore.save({ ...example, status:'teilweise', finished:new Date().toISOString(),
      trial:{state:'ungeprüft', scope:'No suite'},
      useCase:{task:'Normalize fruit labels', state:'verified', matches:2, limit:'Two inputs only.',
        method:'node-cli', args:['@input'], entry:'index.js', format:'text', source:'README', quote:'Uppercase names',
        reason:'Check the main command.',example:{input:'apple',expected:'APPLE'},control:{input:'pear',expected:'PEAR'},
        checks:[{name:'example',matched:true,actual:'APPLE'},{name:'control',matched:true,actual:'PEAR'}]}
    }, null);
  } finally { demoStore.close(); }
  await page.reload();
  await lookup.fill('fruit labels');
  await located.getByText('2/2 examples matched').waitFor();
  await located.getByRole('link', {name:/Open report/}).click();
  await page.locator('.use-case summary').click();
  assert.equal(await page.locator('.use-sample').count(),2);
  assert.match(await page.locator('.use-samples').innerText(),/PEAR/);
  await page.goBack();
  await lookup.waitFor();
  const single = 'https://github.com/example/one-click';
  const savedSingle = await page.request.post(origin + '/api/repositories', { data: { url: single } });
  assert.ok(savedSingle.ok());
  await page.reload();
  await page.getByRole('searchbox').fill('one-click');
  const start = page.waitForRequest((r) => r.url().endsWith('/api/runs') && r.method() === 'POST');
  await page.locator('.bench-row:visible').getByRole('button', { name: 'Run trial' }).click();
  assert.deepEqual((await start).postDataJSON(), {url: single, projectIds: [], interactiveEnvironment: true});
  assert.equal((await (await start).response()).status(), 202);
  await page.waitForURL('**/#probe/*');
  await page.getByRole('heading', { name: 'one-click' }).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    'Werkbank mit Zeilenklick, Tagfilter, Score und Quellbericht, Projekte, Änderungen, mobile Dateivorschau, Abbruch, Archivierung, Bericht, Wiedererkennen und Wiederaufnahme auf Englisch geprüft. Direkteingabe, Berichtssuche, Sterne, Projektfilter, Ausblenden, Speichern und Probestart mit isoliertem Checkout geprüft.',
  );
} finally {
  for (const context of browser?.contexts() || []) await context.close();
  await browser?.close();
  server.kill();
  await exited;
  await new Promise(resolve => pool.close(resolve));
  await rm(home, { recursive: true, force: true });
}
