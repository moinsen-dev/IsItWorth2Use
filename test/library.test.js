import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openStore } from '../src/store.js';
import { inspectGithub, githubUpdates } from '../src/github.js';

const sample = JSON.parse(await readFile(new URL('../examples/mimvox.json', import.meta.url)));
const base = '1'.repeat(40),
  head = '2'.repeat(40);
const repo = {
  url: 'https://github.com/example/tool',
  baseline: { id: 'probe', sha: base, created: '2026-12-01T10:00:00Z', finished: '2026-12-01T10:01:00Z' },
};
async function fresh(t) {
  const dir = await mkdtemp(join(tmpdir(), 'worth-library-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}
test('Übernahme alter Profile und Proben ist wiederholbar; unerprobte Commits verschieben den Vergleich nicht', async (t) => {
  const dir = await fresh(t);
  const old = new DatabaseSync(join(dir, 'labor.sqlite'));
  old.exec(
    'CREATE TABLE settings (id INTEGER PRIMARY KEY,body TEXT); CREATE TABLE runs (id TEXT PRIMARY KEY,created TEXT,owner INTEGER,data TEXT);',
  );
  old.prepare('INSERT INTO settings VALUES (1,?)').run(JSON.stringify(sample.profile));
  old.prepare('INSERT INTO runs VALUES (?,?,NULL,?)').run(sample.id, sample.created, JSON.stringify(sample));
  old.close();
  const first = openStore(dir);
  const p = first.profile().projects[0],
    saved = first.library.entries()[0];
  const q = first.library.addQuestion(p.id, 'Eignet sich das für Hörproben?');
  assert.equal(
    first.library.bookmark({
      url: 'https://github.com/TARPETOS/MIMVOX.git/',
      projectId: p.id,
      questionId: q.id,
    }).id,
    saved.id,
  );
  const j = first.start(sample.url);
  assert.deepEqual(j.profile.projects[0].questions, ['Eignet sich das für Hörproben?']);
  first.save({ ...j, status: 'fertig', commit: head, trial: { state: 'ungeprüft' } }, null);
  first.setProfile({ ...first.profile(), projects: [{ ...p, name: 'Audio' }] });
  first.close();
  const second = openStore(dir);
  t.after(() => second.close());
  const r = second.library.repository(saved.id);
  assert.equal(r.links[0].name, 'Audio');
  assert.equal(r.links[0].questionId, q.id);
  assert.equal(r.history.length, 2);
  assert.equal(r.baseline.id, sample.id);
  assert.equal(second.get(sample.id).profile.projects[0].name, sample.profile.projects[0].name);
  assert.equal(second.library.workspace().projects[0].questions[0].answer, null);
  second.library.answerQuestion(q.id, 'Deutscher Import gelang.');
  assert.equal(second.library.workspace().projects[0].questions[0].answer, 'Deutscher Import gelang.');
});
test('Unzugeordnete Funde ohne Profil, mehrere Projektbezüge und atomar zurückgewiesene fremde Frage', async (t) => {
  const s = openStore(await fresh(t));
  t.after(() => s.close());
  const l = s.library;
  const r = l.bookmark({ url: sample.url });
  const p = l.addProject({ name: 'Audio', question: 'Was kostet die Einrichtung?' }),
    p2 = l.addProject({ name: 'Video' });
  const q = l.workspace().projects[0].questions[0];
  assert.equal(s.profile(), null);
  assert.throws(() =>
    l.bookmark({ url: 'https://github.com/other/project', projectId: p2.id, questionId: q.id }),
  );
  assert.equal(l.entries().length, 1);
  l.bookmark({ url: sample.url, projectId: p.id, questionId: q.id });
  l.bookmark({ url: sample.url, projectId: p2.id });
  l.importExample(sample);
  l.importExample(sample);
  assert.equal(l.repository(r.id).links.length, 2);
  assert.equal(l.repository(r.id).history.length, 1);
  assert.equal(l.repository(r.id).baseline.example, 1);
});
function mockGit({ sha = head, status = 'ahead', more = false } = {}) {
  const old = { tag_name: 'v1', published_at: '2026-11-25T10:00:00Z' },
    recent = {
      tag_name: 'v2',
      published_at: '2026-12-03T10:00:00Z',
      body: 'Deutscher Export',
      prerelease: true,
    };
  return async (path) => {
    if (/^\/repos\/[^/]+\/[^/]+$/.test(path))
      return { data: { default_branch: 'trunk', description: 'Testwerkzeug' } };
    if (path.includes('/commits?')) return { data: [{ sha }] };
    if (path.includes('/compare/'))
      return {
        data: {
          status,
          ahead_by: 2,
          behind_by: status === 'diverged' ? 1 : 0,
          commits: [{ sha: head, commit: { message: 'Neue Funktion\nBeschreibung' } }],
        },
      };
    if (path.includes('/releases?'))
      return {
        data: path.endsWith('=1') ? [old] : path.endsWith('=2') ? [recent] : [],
        more: more || path.endsWith('=1'),
      };
    throw Error(path);
  };
}
test('Echte Vergleichsbasis, neuer Release auf Folgeseite, Vorabversion, abweichender Zweig, begrenzte Abdeckung', async () => {
  const delta = await inspectGithub(repo, mockGit({ status: 'diverged', more: true }));
  assert.equal(delta.comparison.status, 'diverged');
  assert.equal(delta.comparison.ahead, 2);
  assert.equal(delta.releases[0].tag, 'v2');
  assert.equal(delta.releases[0].preview, true);
  assert.equal(delta.releasesPartial, true);
  const same = await inspectGithub(repo, mockGit({ sha: base }));
  assert.equal(same.comparison.status, 'identical');
  assert.equal(same.releaseCount, 1);
  const none = await inspectGithub({ ...repo, baseline: null }, mockGit());
  assert.equal(none.comparison, null);
  assert.equal(none.releases.length, 0);
});
test('GitHub-Fehler behält letzten Stand, ein neuer Prüflauf entwertet den Cache', async (t) => {
  const s = openStore(await fresh(t));
  t.after(() => s.close());
  const l = s.library,
    r = l.importExample(sample);
  let fail = false,
    calls = 0;
  const refresh = githubUpdates(l, async (repo) => {
    calls++;
    if (fail) throw Error('Offline');
    return inspectGithub(repo, mockGit());
  });
  await Promise.all([refresh(r.id), refresh(r.id)]);
  assert.equal(calls, 1);
  await refresh(r.id);
  assert.equal(calls, 1);
  fail = true;
  const stale = await refresh(r.id, true);
  assert.ok(stale.snapshot);
  assert.equal(stale.error.message, 'Offline');
  s.setProfile(sample.profile);
  const j = s.start(sample.url);
  s.save(
    {
      ...j,
      finished: new Date().toISOString(),
      status: 'teilweise',
      commit: head,
      trial: { state: 'bestanden' },
    },
    null,
  );
  assert.equal(l.repository(r.id).snapshot, null);
  assert.equal(l.repository(r.id).error, null);
});
test('Nicht mehr erreichbarer Commit lässt veröffentlichte Neuerungen weiterhin sichtbar', async () => {
  const read = mockGit();
  const result = await inspectGithub(repo, (path) => {
    if (path.includes('/compare/')) throw Object.assign(new Error('Commit fehlt'), { status: 404 });
    return read(path);
  });
  assert.equal(result.comparison.status, 'unavailable');
  assert.equal(result.releaseCount, 1);
});

test('Bei vielen Änderungen enthält der Auszug die jüngsten zehn vergleichbaren Commits', async () => {
  const read = mockGit();
  const result = await inspectGithub(repo, async (path) => {
    if (!path.includes('/compare/')) return read(path);
    const page = Number(path.split('page=').pop());
    const commits = Array.from({ length: page === 5 ? 2 : 10 }, (_, i) => ({
      sha: head,
      commit: { message: 'Änderung ' + ((page - 1) * 10 + i + 1) },
    }));
    return { data: { status: 'ahead', ahead_by: 42, behind_by: 0, total_commits: 42, commits } };
  });
  assert.equal(result.comparison.commits.length, 10);
  assert.equal(result.comparison.commits[0].title, 'Änderung 42');
  assert.equal(result.comparison.commits[9].title, 'Änderung 33');
});
