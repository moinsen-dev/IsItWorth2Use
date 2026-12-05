import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const reservation = createServer();
reservation.listen(0, '127.0.0.1');
await once(reservation, 'listening');
const port = reservation.address().port;
await new Promise((resolve) => reservation.close(resolve));
const home = await mkdtemp(join(tmpdir(), 'worth-browser-'));
const server = spawn(process.execPath, ['src/server.js'], {
  env: { ...process.env, LAB_PORT: String(port), LAB_HOME: home },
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
  await page.goto('http://127.0.0.1:' + port);
  await page.getByLabel('Deine Interessen').fill('Sprachwerkzeuge');
  await page.getByRole('button', { name: '+ Projekt hinzufügen' }).click();
  await page.getByLabel('Projektname').fill('Hörprobe');
  await page.getByLabel('Wofür suchst du Werkzeuge?').fill('Vergleich lokaler Sprecherstimmen');
  await page.getByLabel('KI für die Auswertung').selectOption('codex');
  await page.getByRole('button', { name: 'Profil speichern und Labor öffnen' }).click();
  await page.getByRole('button', { name: 'MimVox als Testprojekt einsetzen' }).click();
  assert.equal(await page.getByLabel('GitHub-Repository').inputValue(), 'https://github.com/tarpetos/mimvox');
  await page.getByRole('link', { name: /Beispielbericht MimVox/ }).click();
  await page.getByRole('heading', { name: 'Bedingt interessant' }).waitFor();
  await page.getByText('Testprotokoll (Auszug) anzeigen', { exact: true }).click();
  assert.match(await page.locator('details[open] pre').textContent(), /567 passed/);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.getByRole('link', { name: 'Profil & Einstellungen' }).click();
  assert.equal(await page.getByLabel('Projektname').inputValue(), 'Hörprobe');
  assert.deepEqual(errors, []);
  console.log('Profil, Repository-Eingabe und Beispielbericht im Browser geprüft.');
} finally {
  await browser?.close();
  server.kill();
  await exited;
  await rm(home, { recursive: true, force: true });
}
