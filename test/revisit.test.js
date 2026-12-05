import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openStore } from '../src/store.js';
import { archiveEvidence } from '../src/relevance.js';
import { inspectArchiveChanges, githubUpdates } from '../src/github.js';
import { previousFailures } from '../src/trial.js';
import { checkedReason } from '../src/assess.js';

const url = 'https://github.com/example/writer',
  earlier = '2026-10-01T08:00:00Z',
  later = '2026-10-02T08:00:00Z',
  sha = 'a'.repeat(40);
const change = (title, date = later) => ({ title, date, url: url + '/commit/' + sha });
test('Ein fachlich passender Hinweis wird vor bloßer Aktivität gereiht, auch sprachübergreifend', () => {
  const rank = archiveEvidence(
    'Beim Videoexport ist die Dauer falsch.',
    [change('Fix export menu wrapping'), change('Fix video export duration'), change('Update build tools')],
    [],
  );
  assert.deepEqual(
    rank.map((r) => r.relevant),
    [true, false, false],
  );
  assert.equal(rank[0].title, 'Fix video export duration');
  const unrelated = archiveEvidence(
    'Die Installation braucht zu viel Speicher.',
    [change('Update installation docs')],
    [],
  );
  assert.equal(unrelated[0].relevant, false);
  const releases = [{ title: 'Version 3', notes: 'Installer: reduce memory usage.', published: later, url }];
  const [hit] = archiveEvidence('Installation braucht zu viel Speicher.', [], releases);
  assert.equal(hit.relevant, true);
  assert.match(hit.excerpt, /memory/);
});
test('Archivvergleich verwendet das Entscheidungsdatum, auch ohne frühere Probe', async () => {
  const repo = {
    url,
    archived: { id: 'entscheidung', created: earlier, reason: 'Offline-Installation fehlt.' },
  };
  const queried = [];
  const data = await inspectArchiveChanges(repo, async (path) => {
    queried.push(path);
    if (path.endsWith('/writer')) return { data: { default_branch: 'main' } };
    if (path.includes('per_page=1&')) return { data: [{ sha }] };
    if (path.includes('/releases?'))
      return {
        more: false,
        data: [
          { tag_name: 'v3', published_at: later, body: 'Offline installation works' },
          { tag_name: 'v1', published_at: earlier },
        ],
      };
    return {
      more: true,
      data: [
        { sha, commit: { committer: { date: later }, message: 'Improved offline installation' } },
        { sha, commit: { committer: { date: earlier }, message: 'Old' } },
      ],
    };
  });
  assert(queried.some((x) => x.includes('since=' + encodeURIComponent(earlier))));
  assert.equal(data.head, sha);
  assert.equal(data.partial, true);
  assert.equal(data.evidence.length, 2);
  assert(data.evidence.every((e) => e.relevant));
});
test('Archiv-Cache und erneute Probe gehören genau einer Entscheidung, auch nach Wiederaufnahme', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'worth-revisit-'));
  const store = openStore(dir);
  t.after(async () => {
    store.close();
    await rm(dir, { recursive: true, force: true });
  });
  store.setProfile({ provider: 'codex', interests: 'Typografie', projects: [] });
  const repo = store.library.bookmark({ url });
  const archive = async (reason) =>
    store.archive.commit(repo.id, {
      kind: 'archive',
      token: (await store.archive.preview(repo.id)).token,
      reason,
    });
  await archive('Spalten vertauscht');
  const decision = store.library.repository(repo.id).archived;
  let calls = 0,
    fail = false;
  const refresh = githubUpdates(
    store.library,
    async () => {
      calls++;
      if (fail) throw Error('offline');
      return { checkedAt: new Date().toISOString(), head: sha, evidence: [] };
    },
    true,
  );
  await Promise.all([refresh(repo.id), refresh(repo.id)]);
  await refresh(repo.id);
  assert.equal(calls, 1);
  fail = true;
  const stale = await refresh(repo.id, true);
  assert.equal(stale.archiveScan.snapshot.head, sha);
  assert.equal(stale.archiveScan.error.message, 'offline');
  const run = store.start(url, 'en', decision.id);
  assert.equal(run.revisit.decisionId, decision.id);
  assert.equal(run.revisit.reason, decision.reason);
  assert.equal(run.profile.locale, 'en');
  store.save(
    { ...run, commit: sha, status: 'fertig', assessment: { reasonCheck: { outcome: 'resolved' } } },
    null,
  );
  const summary = store.library.repository(repo.id);
  assert.equal(summary.history[0].reasonOutcome, 'resolved');
  assert.equal(summary.archived.id, decision.id);
  store.archive.restore(repo.id);
  await archive('Neuer Grund');
  assert.equal(store.library.repository(repo.id).archiveScan, null);
  assert.throws(() => store.start(url, 'de', decision.id), /nicht mehr aktuell/);
  assert.equal(store.library.repository(repo.id).history.length, 1);
});
test('Ein Urteil verlangt konkret nachweisbaren Text aus der genannten aktuellen Probe', () => {
  const log = 'test_columns PASSED\n1 passed in 3s';
  const trial = { state: 'ungeprüft', log, repeated: { state: 'bestanden', log } };
  const check = {
    outcome: 'resolved',
    source: 'repeated',
    quote: 'test_columns PASSED',
    explanation: 'Beide Spalten sind lesbar.',
  };
  assert.equal(checkedReason(check, trial).outcome, 'resolved');
  for (const patch of [
    { source: 'trial' },
    { source: 'scenario' },
    { quote: '1 passed in 3s' },
    { quote: 'new version fixes it' },
  ])
    assert.equal(checkedReason({ ...check, ...patch }, trial).outcome, 'inconclusive');
  const files = new Map([['tests/example.py', {}]]);
  assert.deepEqual(
    previousFailures(
      'FAILED tests/example.py::test_columns - mismatch\nFAILED old.py::test_x - error',
      files,
    ),
    ['tests/example.py::test_columns'],
  );
});
