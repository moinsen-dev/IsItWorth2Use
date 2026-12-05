import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, symlink, link, rename, rm, lstat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/store.js';

async function fixture(t) {
  const home = await mkdtemp(join(tmpdir(), 'worth-discard-')),
    store = openStore(home);
  t.after(async () => {
    store.close();
    await rm(home, { recursive: true, force: true });
  });
  store.setProfile({ provider: 'codex', interests: 'Werkzeuge', projects: [] });
  const repo = store.library.bookmark({ url: 'https://github.com/Test/Tool' });
  const run = store.start(repo.url);
  store.save(
    {
      ...run,
      status: 'fertig',
      commit: 'a'.repeat(40),
      trial: { state: 'bestanden', log: 'Echte Prüfdaten' },
      assessment: {
        verdict: 'Bedingt interessant',
        summary: 'Beleg',
        projects: [],
        limits: [],
        next: 'Test',
      },
    },
    null,
  );
  const dir = join(home, 'proben', run.id);
  await mkdir(join(dir, 'repo'), { recursive: true });
  await writeFile(join(dir, 'source.tar.gz'), 'source');
  await writeFile(join(dir, 'repo', 'test.txt'), 'test content');
  return { home, store, repo, dir, run, api: store.archive };
}
test('Verwerfen entfernt die bestätigten Dateien, erhält Ergebnis und Grund und erkennt das Repo nach Neustart', async (t) => {
  const { home, store, repo, dir, run, api } = await fixture(t);
  const outside = join(home, 'shared');
  await writeFile(outside, 'bleibt');
  await link(outside, join(dir, 'repo', 'hard'));
  await symlink(outside, join(dir, 'repo', 'link'));
  await mkdir(join(dir, 'Ausgaben'));
  await writeFile(join(dir, 'Ausgaben', 'export'), 'persönlich');
  const p = await api.preview(repo.id);
  assert(p.files.some((f) => f.path.endsWith('/repo/test.txt')));
  assert(!p.files.some((f) => f.path.includes('Ausgaben')));
  assert.equal(p.files.find((f) => f.path.endsWith('/repo/hard')).allocated, 0);
  const op = { token: p.token, kind: 'archive', reason: 'Für leise Wörter ungeeignet.' };
  const cleared = await api.commit(repo.id, op);
  assert.equal(cleared.complete, true);
  assert(cleared.bytes > 0);
  assert.equal(cleared.removed, p.files.length);
  assert.equal(cleared.bytes, p.bytes);
  assert(Number.isFinite(cleared.volumeDelta));
  assert.deepEqual(await api.commit(repo.id, op), cleared);
  assert.equal(await readFile(outside, 'utf8'), 'bleibt');
  assert.equal(await readFile(join(dir, 'Ausgaben', 'export'), 'utf8'), 'persönlich');
  await assert.rejects(lstat(join(dir, 'repo')), { code: 'ENOENT' });
  assert.equal((await api.preview(repo.id)).bytes, 0);
  const reopened = openStore(home);
  try {
    const seen = reopened.library.bookmark({ url: 'https://github.com/TEST/tool.git/' });
    assert.equal(seen.id, repo.id);
    const detail = reopened.library.repository(seen.id);
    assert.equal(detail.archived.reason, op.reason);
    assert.equal(detail.archived.runId, run.id);
    assert.equal(reopened.get(run.id).trial.log, 'Echte Prüfdaten');
    reopened.archive.restore(repo.id);
    const active = reopened.library.repository(repo.id);
    assert.equal(active.archived, null);
    assert.equal(active.decisions[0].reason, op.reason);
    const revisit = reopened.start(seen.url, 'en');
    assert.equal(revisit.revisit.reason, op.reason);
    assert.equal(revisit.revisit.runId, run.id);
    assert.equal(revisit.profile.locale, 'en');
    reopened.save({ ...revisit, status: 'abgebrochen' }, null);
  } finally {
    reopened.close();
  }
});
test('Nach Änderungen oder einer neuen Probe verfällt die Vorschau, ohne Dateien zu löschen', async (t) => {
  const { store, repo, dir, api } = await fixture(t),
    first = await api.preview(repo.id);
  const op = { token: first.token, kind: 'archive', reason: 'Nicht passend' };
  await writeFile(join(dir, 'repo', 'more'), 'neu');
  await assert.rejects(api.commit(repo.id, op), /Vorschau/);
  assert.equal(store.library.repository(repo.id).archived, null);
  assert.equal(await readFile(join(dir, 'source.tar.gz'), 'utf8'), 'source');
  const before = await api.preview(repo.id);
  const running = store.start(repo.url);
  await assert.rejects(api.preview(repo.id), /Probe läuft/);
  store.save({ ...running, status: 'abgebrochen' }, null);
  await assert.rejects(api.commit(repo.id, { ...op, token: before.token }), /Vorschau/);
  const other = store.library.bookmark({ url: 'https://github.com/test/other' });
  await assert.rejects(api.commit(other.id, op), /Vorschau/);
});
test('Symlink als Versuchspfad wird abgelehnt, eigenständiges Abräumen archiviert nicht', async (t) => {
  const { home, store, repo, dir, api } = await fixture(t);
  const swapped = join(home, 'fremd');
  await rename(dir, swapped);
  await symlink(swapped, dir);
  await assert.rejects(api.preview(repo.id), /Ordnerverweis/);
  await rm(dir);
  await rename(swapped, dir);
  const p = await api.preview(repo.id);
  await assert.rejects(api.commit(repo.id, { kind: 'archive', token: p.token, reason: ' ' }), /Grund/);
  await api.commit(repo.id, { kind: 'cleanup', token: p.token });
  assert.equal(store.library.repository(repo.id).archived, null);
  await assert.rejects(lstat(dir), { code: 'ENOENT' });
});
test('Gleichzeitige Bestätigungen und beispielhafte Fremdberichte bleiben konsistent', async (t) => {
  const { store, repo, api, home } = await fixture(t);
  const sample = JSON.parse(await readFile(new URL('../examples/mimvox.json', import.meta.url)));
  const other = store.library.importExample(sample);
  const foreign = join(home, 'proben', sample.id);
  await mkdir(foreign, { recursive: true });
  await writeFile(join(foreign, 'source.tar.gz'), 'fremd');
  const e = await api.preview(other.id);
  assert.deepEqual(e.files, []);
  await api.commit(other.id, { kind: 'archive', token: e.token, reason: 'Beispiel' });
  assert.equal(await readFile(join(foreign, 'source.tar.gz'), 'utf8'), 'fremd');
  const p = await api.preview(repo.id),
    op = { kind: 'archive', token: p.token, reason: 'Doppelter Klick' };
  const outcomes = await Promise.allSettled([api.commit(repo.id, op), api.commit(repo.id, op)]);
  assert(outcomes.some((x) => x.status === 'fulfilled'));
  assert.equal(store.library.repository(repo.id).decisions.length, 1);
});
test('Berichtsentscheidung räumt genau eine Probe ab und behält Grund und Ergebnis', async (t) => {
  const { home, store, repo, dir, run, api } = await fixture(t);
  const reason = 'Für unser Spiel zu langsam.';
  await api.commit(repo.id, { kind: 'archive', reason, token: (await api.preview(repo.id)).token });
  const archive = store.library.repository(repo.id).archived;
  const older = store.start(repo.url, 'de', archive.id);
  store.save({ ...older, status: 'fertig' }, null);
  const oldDir = join(home, 'proben', older.id, 'repo');
  await mkdir(oldDir, { recursive: true });
  await writeFile(join(oldDir, 'alt'), 'andere Probe');
  const current = store.start(repo.url, 'de', archive.id);
  assert.throws(() => api.decide(repo.id, current.id, { choice: 'stay' }));
  store.save({ ...current, status: 'fertig', trial: { state: 'bestanden', log: 'Vergleichsbeleg' } }, null);
  const newDir = join(home, 'proben', current.id);
  await mkdir(join(newDir, 'repo'), { recursive: true });
  await writeFile(join(newDir, 'repo', 'neu'), 'neue Prüfdatei');
  await writeFile(join(newDir, 'export'), 'Eigener Export');
  await assert.rejects(api.preview(repo.id, current.id), /zuerst/);
  assert.deepEqual(api.decide(repo.id, current.id, { choice: 'stay' }), { choice: 'stay' });
  assert.deepEqual(api.decide(repo.id, current.id, { choice: 'stay' }), { choice: 'stay' });
  const whole = await api.preview(repo.id);
  const scoped = await api.preview(repo.id, current.id);
  assert(scoped.bytes > 0);
  assert(scoped.files.every((f) => f.path.startsWith('proben/' + current.id)));
  await assert.rejects(api.commit(repo.id, { kind: 'cleanup', token: whole.token }, current.id), /Vorschau/);
  await assert.rejects(api.commit(repo.id, { kind: 'cleanup', token: scoped.token }), /Vorschau/);
  const deleted = await api.commit(repo.id, { kind: 'cleanup', token: scoped.token }, current.id);
  assert.equal(deleted.bytes, scoped.bytes);
  assert.deepEqual(await api.commit(repo.id, { kind: 'cleanup', token: scoped.token }, current.id), deleted);
  assert.equal(await readFile(join(newDir, 'export'), 'utf8'), 'Eigener Export');
  assert.equal(await readFile(join(oldDir, 'alt'), 'utf8'), 'andere Probe');
  await assert.rejects(lstat(join(newDir, 'repo')), { code: 'ENOENT' });
  assert.equal(store.library.repository(repo.id).archived.reason, reason);
  assert.equal(store.get(current.id).trial.log, 'Vergleichsbeleg');
  assert.equal(store.get(run.id).trial.log, 'Echte Prüfdaten');
  assert.throws(() => api.decide(repo.id, current.id, { choice: 'restore' }));
  api.decide(repo.id, current.id, { choice: 'restore', previous: 'stay' });
  assert.equal(store.library.repository(repo.id).archived, null);
  await api.commit(repo.id, {
    kind: 'archive',
    reason: 'Neuer Grund',
    token: (await api.preview(repo.id)).token,
  });
  assert.throws(() => api.decide(repo.id, older.id, { choice: 'restore' }), /aktuell/);
  await assert.rejects(api.preview(repo.id, current.id), /aktuell/);
});
