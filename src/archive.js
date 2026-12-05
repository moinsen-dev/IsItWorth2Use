import { execFile } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { atomic } from './library.js';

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
  function context(id) {
    if (!q('SELECT 1 FROM repositories WHERE id=?').get(id))
      throw Object.assign(new Error('Repository nicht gefunden.'), { status: 404 });
    const rows = q(
      "SELECT id,owner,COALESCE(data ->> 'example',0) AS example FROM runs WHERE repo_id=? ORDER BY created DESC,rowid DESC",
    ).all(id);
    if (rows.some((r) => r.owner !== null))
      throw conflict('Eine Probe läuft. Bitte nach ihrem Abschluss erneut öffnen.');
    const latest = q('SELECT id,restored FROM decisions WHERE repo_id=? ORDER BY rowid DESC LIMIT 1').get(id);
    return {
      runs: rows.filter((r) => !r.example).map((r) => r.id),
      context: [
        id,
        rows.map((r) => r.id),
        latest || null,
        q("SELECT id FROM decisions WHERE repo_id=? AND kind='archive' AND restored IS NULL").get(id)?.id ||
          null,
      ],
    };
  }
  function idle(id) {
    if (q('SELECT 1 FROM decisions WHERE repo_id=? AND owner IS NOT NULL').get(id))
      throw conflict('Der Prüfbereich wird gerade abgeräumt.');
  }
  async function preview(id) {
    idle(id);
    return trialFiles(home, context(id));
  }
  async function commit(id, input) {
    const { token, reason, kind } = z
      .object({
        token: z.string().regex(/^[a-f0-9]{64}$/),
        reason: z.string().trim().max(800).default(''),
        kind: z.enum(['archive', 'cleanup']),
      })
      .parse(input);
    if (kind === 'archive' && !reason) throw new Error('Bitte gib einen Grund für das Verwerfen an.');
    const prior = q('SELECT * FROM decisions WHERE repo_id=? AND token=?').get(id, token);
    if (prior?.result && prior.kind === kind && prior.reason === reason) return JSON.parse(prior.result);
    idle(id);
    const before = context(id);
    const check = await trialFiles(home, before);
    if (check.token !== token)
      throw conflict('Die Vorschau hat sich geändert. Bitte öffne eine neue Dateivorschau.');
    const event = randomUUID();
    atomic(db, () => {
      idle(id);
      if (JSON.stringify(context(id)) !== JSON.stringify(before))
        throw conflict('Der Prüfstand hat sich geändert. Bitte öffne eine neue Dateivorschau.');
      const current = library.repository(id);
      if (kind === 'archive' && current.archived) throw conflict('Dieses Repository ist bereits archiviert.');
      q(
        'INSERT INTO decisions(id,repo_id,kind,reason,created,run_id,token,owner) VALUES(?,?,?,?,?,?,?,?)',
      ).run(
        event,
        id,
        kind,
        reason,
        new Date().toISOString(),
        current.history[0]?.id ?? null,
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
      if (repo.decisions.find((e) => e.kind !== 'cleanup')?.kind !== 'keep') {
        q(
          "INSERT INTO decisions(id,repo_id,kind,reason,created,run_id,token) VALUES(?,?,'keep','',?,?,?)",
        ).run(randomUUID(), id, new Date().toISOString(), repo.history[0]?.id ?? null, randomUUID());
      }
      return { id };
    });
  }
  return { preview, commit, restore, idle, keep };
}
