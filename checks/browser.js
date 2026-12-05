import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { openStore } from '../src/store.js';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const reservation = createServer();
reservation.listen(0, '127.0.0.1');
await once(reservation, 'listening');
const port = reservation.address().port;
await new Promise((resolve) => reservation.close(resolve));
const home = await mkdtemp(join(tmpdir(), 'worth-browser-'));
// Keep the retest entry point real while exercising the unavailable-checkout path offline.
const bin = join(home, 'bin');
await mkdir(bin);
await writeFile(
  join(bin, 'git'),
  '#!/bin/sh\necho "Checkout in der Browserprobe nicht verfügbar." >&2\nexit 1\n',
  { mode: 0o755 },
);
const server = spawn(process.execPath, ['src/server.js'], {
  env: { ...process.env, PATH: bin + ':' + process.env.PATH, LAB_PORT: String(port), LAB_HOME: home },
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
    await route.fulfill({ json: repo });
  });
  await page.goto('http://127.0.0.1:' + port);
  await page.getByRole('heading', { name: 'Meine Projekte', exact: true }).waitFor();
  await page.getByLabel('Projektname').fill('Hörprobe');
  await page.getByLabel('Erste offene Frage').fill('Wie klingt Deutsch?');
  await page.getByRole('button', { name: 'Projekt anlegen' }).click();
  await page.getByRole('heading', { name: 'Wie klingt Deutsch?' }).waitFor();
  await page.getByLabel('GitHub-Repository').fill('https://github.com/tarpetos/mimvox');
  await page.getByLabel('Zuordnung').selectOption({ label: 'Wie klingt Deutsch?' });
  await page.getByRole('button', { name: 'Mit Projekt verknüpfen' }).click();
  await page.locator('.question-links a').waitFor();
  await page.getByRole('link', { name: 'Meine Projekte', exact: true }).click();
  await page.getByRole('link', { name: /Hörprobe.*Wie klingt Deutsch/ }).click();
  await page.getByLabel('Antwort', { exact: true }).fill('Hörprobe steht aus, Textimport funktioniert.');
  await page.getByRole('button', { name: 'Frage abschließen' }).click();
  await page.getByText('Beantwortete Fragen (1)', { exact: true }).click();
  await page.getByRole('button', { name: 'Wieder öffnen' }).click();
  await page.getByRole('heading', { name: 'Wie klingt Deutsch?' }).waitFor();
  await page.getByRole('link', { name: 'Prüfprofil', exact: true }).click();
  assert.equal(await page.getByLabel('Projektname').inputValue(), 'Hörprobe');
  await page.getByLabel('Deine Interessen').fill('Sprachwerkzeuge');
  await page.getByLabel('KI für die Auswertung').selectOption('codex');
  await page.getByRole('button', { name: 'Profil speichern', exact: true }).click();
  await page.getByRole('heading', { name: 'Meine Projekte', exact: true }).waitFor();
  await page.getByRole('link', { name: 'Gespeicherte Repos', exact: true }).click();
  await page.getByText('Bisher ohne Probe', { exact: true }).waitFor();
  await page.getByText('Fund merken', { exact: true }).click();
  await page.getByRole('link', { name: /Beispielbericht MimVox/ }).click();
  await page.getByRole('heading', { name: 'Bedingt interessant' }).waitFor();
  await page.getByRole('button', { name: 'Mit Beispielbericht merken' }).click();
  await page.getByRole('heading', { name: 'Seit der letzten Probe' }).waitFor();
  await page.getByText('Zeitkorrektur beim Export', { exact: true }).waitFor();
  await page.getByText('Zeitmessung berichtigt', { exact: true }).waitFor();
  await page.getByRole('link', { name: /Beispielprofil · Test fehlgeschlagen/ }).click();
  await page.getByText('Testprotokoll (Auszug) anzeigen', { exact: true }).click();
  assert.match(await page.locator('details[open] pre').textContent(), /567 passed/);
  await page.getByRole('link', { name: /Zum Repository/ }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByText('Zeitkorrektur beim Export', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.reload();
  await page.getByText('Zeitkorrektur beim Export', { exact: true }).waitFor();
  await page.getByRole('link', { name: /Hörprobe · Wie klingt Deutsch/ }).click();
  await page.getByRole('heading', { name: 'Wie klingt Deutsch?' }).waitFor();
  const origin = 'http://127.0.0.1:' + port;
  const project = await (
    await page.request.post(origin + '/api/projects', { data: { name: 'Filmwerkstatt' } })
  ).json();
  const [repo] = await (await page.request.get(origin + '/api/repositories')).json();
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
  await page.getByLabel('Projekte durchsuchen').fill('Filmwerk');
  await page.locator('#project-results a').click();
  await page.getByRole('heading', { name: 'Einsatzvorschläge' }).waitFor();
  await page.getByRole('link', { name: 'tarpetos/mimvox', exact: true }).click();
  await page.getByRole('button', { name: 'Diesem Projekt zuordnen' }).click();
  await page.getByText('Bereits zugeordnet', { exact: true }).waitFor();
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
  await page.getByRole('link', { name: 'Gespeicherte Repos', exact: true }).first().click();
  await page.getByRole('button', { name: 'archive-check', exact: true }).click();
  await page.getByRole('link', { name: /Werkzeugdetails öffnen/ }).click();
  const preview = page.getByRole('link', { name: /Dateivorschau zum Verwerfen/ });
  await preview.click();
  await page.getByLabel('Dateiliste durchsuchen').fill('Beispiel.txt');
  await page.getByText('repo/Beispiel.txt', { exact: true }).waitFor();
  assert.match(await page.locator('#file-count').innerText(), /1 von 3 Einträgen/);
  assert.match(await page.locator('#confirm-panel .cleanup-scope').innerText(), /3 Einträge insgesamt/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.getByRole('link', { name: 'Zurück zum Werkzeug' }).click();
  assert.equal(await readFile(join(trialRepo, 'Beispiel.txt'), 'utf8'), 'Testmaterial');
  await preview.click();
  const reason = 'Die Einrichtung dauert für dieses Projekt zu lange.';
  await page.getByLabel(/Warum verwirfst du/).fill(reason);
  await page.getByRole('button', { name: 'Archivieren und Prüfdateien löschen' }).click();
  await page.getByRole('heading', { name: 'Schon einmal verworfen' }).waitFor();
  await assert.rejects(readFile(join(trialRepo, 'Beispiel.txt')), { code: 'ENOENT' });
  await page.getByRole('link', { name: 'Archiv', exact: true }).click();
  await page.locator('.archive-reason').filter({ hasText: reason }).waitFor();
  await page.getByRole('link', { name: /Prüfbericht · Softwaretest bestanden/ }).click();
  await page.getByText('Testprotokoll (Auszug) anzeigen', { exact: true }).click();
  await page.getByText('Prüfprotokoll bleibt erhalten.', { exact: true }).waitFor();
  await page.getByRole('link', { name: 'Gespeicherte Repos', exact: true }).click();
  await page.getByRole('heading', { name: 'Sammlung', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'archive-check', exact: true }).count(), 0);
  await page.getByText('Fund merken', { exact: true }).click();
  await page.getByLabel('GitHub-Repository').fill('https://github.com/EXAMPLE/archive-check.git');
  await page.getByRole('button', { name: 'Repository merken' }).click();
  await page.getByRole('heading', { name: 'Schon einmal verworfen' }).waitFor();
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
  await page.getByRole('link', { name: 'Meine Projekte', exact: true }).click();
  await page.getByRole('heading', { name: 'Diese Änderungen könnten deinen Grund betreffen' }).waitFor();
  await page.locator('#revisits').getByText(reason, { exact: true }).waitFor();
  await page.getByRole('link', { name: 'Faster installation ↗' }).waitFor();
  await page.getByRole('button', { name: 'English', exact: true }).click();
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
  await page.getByRole('button', { name: 'Deutsch', exact: true }).click();
  await page.getByRole('link', { name: /Zum Repository/ }).click();
  await page.getByRole('heading', { name: 'Schon einmal verworfen' }).waitFor();
  await page.getByRole('button', { name: 'English', exact: true }).click();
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
  await page.getByRole('link', { name: 'Go to the next trial' }).click();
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
    const practiceRun = nested.start('https://github.com/heroiclabs/nakama');
    const projectId = practiceRun.profile.projects.find((p) => p.name === 'Neon Coil').id;
    const table = [
      { rank: 1, name: 'Alpha', score: 2 },
      { rank: 2, name: 'Beta', score: 1 },
    ];
    practice = nested.save(
      {
        ...practiceRun,
        status: 'fertig',
        followup: { kind: 'neon-season', parentId: seed.id, projectId, question: 'Practice standings?' },
        trial: {
          season: {
            clients: ['Alpha', 'Beta'],
            season: 'test',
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
  const complete = page
    .locator('.bench-row')
    .filter({ has: page.getByRole('button', { name: 'score-complete', exact: true }) });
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
  // A hover filter on the title used to shrink the stretched hit target to the text.
  const face = complete.locator('.bench-face');
  await face.scrollIntoViewIfNeeded();
  const bounds = await face.boundingBox();
  await page.mouse.click(bounds.x + bounds.width - 6, bounds.y + bounds.height - 6);
  assert.equal(await complete.locator('[data-open=info]').getAttribute('aria-expanded'), 'false');
  assert.deepEqual(errors, []);
  console.log(
    'Werkbank mit Zeilenklick, Tagfilter, Score und Quellbericht, Projekte, Änderungen, mobile Dateivorschau, Abbruch, Archivierung, Bericht, Wiedererkennen und Wiederaufnahme auf Deutsch und Englisch geprüft.',
  );
} finally {
  await browser?.close();
  server.kill();
  await exited;
  await rm(home, { recursive: true, force: true });
}
