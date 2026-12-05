import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parsePortfolio } from '../src/kajuto.js';
import { openStore } from '../src/store.js';

test('Kajuto-Liste prüft Gesamtzahl und Pfade und liest nur definierte Felder', () => {
  const page =
    '# Portfolio — 1 project\n\n- **Ton** · Continue · Impact 20\n  `/a/Ton` · https://example.net\n  Next action: intern\n';
  assert.deepEqual(parsePortfolio(page), [{ path: '/a/Ton', name: 'Ton', status: 'Continue' }]);
  assert.throws(() => parsePortfolio(page.replace('1 project', '2 projects')));
  assert.throws(() => parsePortfolio(page + page.slice(page.indexOf('- **'))));
  assert.throws(() => parsePortfolio(page.replace('/a/Ton', 'relative')));
  assert.deepEqual(parsePortfolio('# Portfolio — 0 projects\n'), []);
});

test('Übernahme ist stabil, lässt Beziehungen und Handarbeit bestehen und hält den Prüfkontext begrenzt', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'portfolio-'));
  const s = openStore(home),
    l = s.library;
  t.after(async () => {
    s.close();
    await rm(home, { recursive: true, force: true });
  });
  const manual = l.addProject({ name: 'Ton', question: 'Klingt es gut?' });
  const rows = Array.from({ length: 111 }, (_, i) => ({
    name: i < 2 ? 'Ton' : 'Projekt ' + i,
    path: '/' + i + '/Projekt',
    description: 'Ein deutsches Projekt',
    status: 'Continue',
  }));
  const initial = l.syncKajuto(rows);
  assert.equal(initial.added, 111);
  assert.equal(l.syncKajuto([...rows].reverse()).added, 0);
  assert.equal(l.workspace().projects.length, 112);
  const projects = l.workspace().projects.filter((p) => p.kajutoStatus);
  assert.equal(new Set(projects.map((p) => p.name)).size, 111);
  const id = projects[0].id;
  l.addQuestion(id, 'Frage aus dem Labor?');
  const sample = JSON.parse(await readFile(new URL('../examples/mimvox.json', import.meta.url)));
  const repo = l.importExample(sample);
  assert.deepEqual(l.repository(repo.id).suggestions, []);
  const fit = {
    projectId: id,
    runId: sample.id,
    reason: 'Ein Sprechteil ist vorhanden.',
    nextTest: 'Eine Hörprobe prüfen.',
    projectSource: 'README',
  };
  l.recordFit(repo.id, fit);
  l.recordFit(repo.id, fit);
  assert.throws(() => l.recordFit(l.bookmark({ url: 'https://github.com/example/other' }).id, fit));
  assert.equal(l.repository(repo.id).suggestions.length, 1);
  assert.equal(l.repository(repo.id).links.length, 0);
  l.bookmark({ url: sample.url, projectId: id });
  const result = l.syncKajuto([{ ...rows[0], description: null, status: 'Frozen' }, ...rows.slice(2)]);
  assert.deepEqual(result, { added: 0, updated: 1, missing: 1, total: 110 });
  assert.equal(l.workspace().projects.find((p) => p.id === id).description, rows[0].description);
  s.setProfile({ interests: 'Audio', projects: [{ id: manual.id, name: 'Ton' }], provider: 'codex' });
  assert.equal(s.profile().projects.length, 1);
  assert.equal(l.workspace().projects.find((p) => p.id === manual.id).questions.length, 1);
  assert.throws(() => s.setProfile({ ...s.profile(), projects: [projects[0]] }));
  const narrow = s.start(sample.url);
  assert.equal(narrow.profile.projects.length, 2);
  assert.deepEqual(narrow.profile.projects.find((p) => p.id === id).questions, ['Frage aus dem Labor?']);
  s.save(
    {
      ...narrow,
      status: 'fertig',
      assessment: { verdict: 'Bedingt interessant', projects: [{ name: 'Ton', reason: 'Konkreter Bezug' }] },
    },
    null,
  );
  assert.equal(l.repository(repo.id).suggestions.length, 2);
  const extra = projects.at(-1);
  assert.throws(() => s.start(sample.url, 'de', undefined, ['fremd']), /vorhandene Projekte/);
  const selected = s.start(sample.url, 'de', undefined, [extra.id]);
  assert(selected.profile.projects.some((p) => p.id === extra.id));
  assert.equal(selected.profile.projects.length, 3);
  assert(!l.repository(repo.id).links.some((p) => p.projectId === extra.id));
  s.save({ ...selected, status: 'fertig' }, null);
  s.setProfile({ ...s.profile(), includeKajuto: true });
  const broad = s.start(sample.url);
  assert.equal(broad.profile.projects.length, 111);
  assert(!JSON.stringify(broad.profile).includes(rows[0].path));
  assert.equal(l.workspace().projects.find((p) => p.id === id).suggestions[0].nextTest, fit.nextTest);
  assert.equal(l.syncKajuto(rows).updated, 2);
});
