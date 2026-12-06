import { execFile } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { atomic } from './library.js';
import { preparePreference } from './need.js';
import { reasons } from '../public/need-options.js';

const helper = fileURLToPath(new URL('../runner/trial-files.py', import.meta.url));
const conflict = (message) => Object.assign(new Error(message), { status: 409 });

function trialFiles(home, payload) {
  return new Promise((resolve, reject) => {
    const child = execFile(
      'python3',
      ['-I', helper, home],
      { maxBuffer: 128 * 1024 * 1024 },
      (error, stdout) => {
        if (error)
          return reject(new Error('Die Dateiprüfung braucht lokales Python 3 mit POSIX-Dateizugriff.'));
        try {
          const data = JSON.parse(stdout);
          if (data.unavailable)
            throw new Error(
              'Der Prüfbereich ist nicht vollständig lesbar oder enthält einen fremden Datenträger oder Ordnerverweis.',
            );
          resolve(data);
        } catch (e) {
          reject(e);
        }
      },
    );
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify(payload));
  });
}

export function createArchive(db, home, library) {
  home = realpathSync(home);
  const q = (sql) => db.prepare(sql);
  db.exec(`CREATE TABLE IF NOT EXISTS decisions(id TEXT PRIMARY KEY,repo_id TEXT NOT NULL,kind TEXT NOT NULL,
    reason TEXT NOT NULL,created TEXT NOT NULL,run_id TEXT,restored TEXT, token TEXT NOT NULL UNIQUE,
    owner INTEGER, result TEXT);
    CREATE UNIQUE INDEX IF NOT EXISTS repo_cleaning ON decisions(repo_id) WHERE owner IS NOT NULL;`);
  for (const row of q('SELECT id,owner FROM decisions WHERE owner IS NOT NULL').all()) {
    try {
      process.kill(row.owner, 0);
    } catch (error) {
      if (error.code === 'ESRCH') q('UPDATE decisions SET owner=NULL WHERE id=?').run(row.id);
    }
  }
  function review(id, runId) {
    const repo = library.repository(id);
    const run = repo.history.find((r) => r.id === runId);
    if (!run || run.example || !['fertig', 'teilweise', 'fehlgeschlagen', 'abgebrochen'].includes(run.status))
      throw conflict('Diese Entscheidung braucht eine abgeschlossene Wiederholungsprobe.');
    const archived = repo.archived;
    if (
      !archived ||
      !(run.revisitDecisionId ? run.revisitDecisionId === archived.id : run.revisitDate === archived.created)
    )
      throw conflict('Diese Archiventscheidung ist nicht mehr aktuell.');
    return archived;
  }
  function decide(id, runId, input) {
    const { choice, previous } = z
      .object({ choice: z.enum(['restore', 'stay']), previous: z.literal('stay').optional() })
      .parse(input);
    const token = 'review/' + runId + '/' + choice;
    return atomic(db, () => {
      idle(id);
      const prior = q(
        "SELECT kind FROM decisions WHERE repo_id=? AND run_id=? AND kind IN ('stay','restore') ORDER BY rowid DESC LIMIT 1",
      ).get(id, runId);
      if (prior) {
        if (prior.kind === choice) {
          if (choice === 'stay') review(id, runId);
          else if (library.repository(id).archived)
            throw conflict('Diese Archiventscheidung ist nicht mehr aktuell.');
          return { choice };
        }
        if (previous !== prior.kind || choice !== 'restore')
          throw conflict('Zu dieser Probe wurde bereits anders entschieden.');
      }
      const archive = review(id, runId);
      const now = new Date().toISOString();
      q("INSERT INTO decisions(id,repo_id,kind,reason,created,run_id,token) VALUES(?,?,?,'',?,?,?)").run(
        randomUUID(),
        id,
        choice,
        now,
        runId,
        token,
      );
      if (choice === 'restore') q('UPDATE decisions SET restored=? WHERE id=?').run(now, archive.id);
      return { choice };
    });
  }
  function context(id, runId) {
    if (!q('SELECT 1 FROM repositories WHERE id=?').get(id))
      throw Object.assign(new Error('Repository nicht gefunden.'), { status: 404 });
    const rows = q(
      "SELECT id,owner,COALESCE(data ->> 'example',0) AS example FROM runs WHERE repo_id=? ORDER BY created DESC,rowid DESC",
    ).all(id);
    if (rows.some((r) => r.owner !== null))
      throw conflict('Eine Probe läuft. Bitte nach ihrem Abschluss erneut öffnen.');
    if (runId) {
      review(id, runId);
      if (
        !q("SELECT 1 FROM decisions WHERE repo_id=? AND token=? AND kind='stay'").get(
          id,
          'review/' + runId + '/stay',
        )
      )
        throw conflict('Entscheide zuerst im Prüfbericht, ob das Repository im Archiv bleibt.');
    }
    const latest = q('SELECT id,restored FROM decisions WHERE repo_id=? ORDER BY rowid DESC LIMIT 1').get(id);
    return {
      runs: runId ? [runId] : rows.filter((r) => !r.example).map((r) => r.id),
      context: [
        id,
        rows.map((r) => r.id),
        latest || null,
        q("SELECT id FROM decisions WHERE repo_id=? AND kind='archive' AND restored IS NULL").get(id)?.id ||
          null,
        ...(runId ? ['trial-cleanup', runId] : []),
      ],
    };
  }
  function idle(id) {
    if (q('SELECT 1 FROM decisions WHERE repo_id=? AND owner IS NOT NULL').get(id))
      throw conflict('Der Prüfbereich wird gerade abgeräumt.');
  }
  async function preview(id, runId) {
    idle(id);
    return trialFiles(home, context(id, runId));
  }
  async function commit(id, input, runId) {
    const { token, reason, kind } = z
      .object({
        token: z.string().regex(/^[a-f0-9]{64}$/),
        reason: z.string().trim().max(800).default(''),
        kind: z.enum(['archive', 'cleanup']),
      })
      .parse(input);
    if (runId && kind !== 'cleanup')
      throw conflict('Für diese Probe können nur Prüfdateien abgeräumt werden.');
    const eventKind = runId ? 'trial-cleanup' : kind;
    if (kind === 'archive' && !reason) throw new Error('Bitte gib einen Grund für das Verwerfen an.');
    const prior = q('SELECT * FROM decisions WHERE repo_id=? AND token=?').get(id, token);
    if (
      prior?.result &&
      prior.kind === eventKind &&
      prior.reason === reason &&
      (!runId || prior.run_id === runId)
    )
      return JSON.parse(prior.result);
    idle(id);
    const before = context(id, runId);
    const check = await trialFiles(home, before);
    if (check.token !== token)
      throw conflict('Die Vorschau hat sich geändert. Bitte öffne eine neue Dateivorschau.');
    const event = randomUUID();
    atomic(db, () => {
      idle(id);
      if (JSON.stringify(context(id, runId)) !== JSON.stringify(before))
        throw conflict('Der Prüfstand hat sich geändert. Bitte öffne eine neue Dateivorschau.');
      const current = library.repository(id);
      if (kind === 'archive' && current.archived) throw conflict('Dieses Repository ist bereits archiviert.');
      q(
        'INSERT INTO decisions(id,repo_id,kind,reason,created,run_id,token,owner) VALUES(?,?,?,?,?,?,?,?)',
      ).run(
        event,
        id,
        eventKind,
        reason,
        new Date().toISOString(),
        runId ?? current.history[0]?.id ?? null,
        token,
        process.pid,
      );
    });
    let result;
    try {
      result = await trialFiles(home, { ...before, confirm: token });
      if (result.stale) {
        q('DELETE FROM decisions WHERE id=? AND owner=?').run(event, process.pid);
        throw conflict('Die Dateien haben sich geändert. Bitte prüfe die neue Vorschau.');
      }
      q('UPDATE decisions SET owner=NULL,result=? WHERE id=?').run(JSON.stringify(result), event);
      return result;
    } finally {
      q('UPDATE decisions SET owner=NULL WHERE id=?').run(event);
    }
  }
  function restore(id) {
    return atomic(db, () => {
      idle(id);
      const event = library.repository(id).archived;
      if (event) q('UPDATE decisions SET restored=? WHERE id=?').run(new Date().toISOString(), event.id);
      return { id };
    });
  }
  function keep(id) {
    return atomic(db, () => {
      idle(id);
      const repo = library.repository(id);
      if (repo.archived) throw conflict('Dieses Repository ist bereits archiviert.');
      if (repo.decisions.find((e) => ['keep', 'archive', 'restore'].includes(e.kind))?.kind !== 'keep') {
        q(
          "INSERT INTO decisions(id,repo_id,kind,reason,created,run_id,token) VALUES(?,?,'keep','',?,?,?)",
        ).run(randomUUID(), id, new Date().toISOString(), repo.history[0]?.id ?? null, randomUUID());
      }
      return { id };
    });
  }
  // Archive without touching the filesystem. Deleting files always uses preview + commit.
  function setNeed(id, input) {
    return atomic(db, () => {
      idle(id);
      const repo = library.repository(id);
      if (repo.archived) throw conflict('Restore the repository before changing your decision.');
      let rule;
      if (input?.mode === 'tested') {
        const { runId } = z.object({ mode: z.literal('tested'), runId: z.uuid() }).strict().parse(input);
        if (repo.need.mode !== 'unknown' || repo.testedNeed?.testedRunId !== runId)
          throw conflict('The project trial or your decision changed. Review the current need first.');
        const { projectId, project, text, testedRunId } = repo.testedNeed;
        library.link(id, { projectId });
        rule = { mode: 'confirmed', text, projectId, project, testedRunId };
      } else rule = preparePreference(input, library.projectQuestions());
      if (rule.mode === 'archive') {
        context(id);
        const reason = [reasons[rule.reason], rule.note].filter(Boolean).join(' · ');
        q(`INSERT INTO decisions(id,repo_id,kind,reason,created,run_id,token,result)
          VALUES(?,?,'archive',?,?,?,?,?)`).run(
          randomUUID(),
          id,
          reason,
          rule.since,
          repo.history[0]?.id ?? null,
          randomUUID(),
          JSON.stringify({ keptFiles: true, rule }),
        );
      } else if (rule.mode === 'clear') {
        q('DELETE FROM repository_needs WHERE repo_id=?').run(id);
      } else {
        q('INSERT OR REPLACE INTO repository_needs(repo_id,data) VALUES(?,?)').run(id, JSON.stringify(rule));
      }
      return library.repository(id);
    });
  }
  return { preview, commit, restore, idle, keep, decide, setNeed };
}
