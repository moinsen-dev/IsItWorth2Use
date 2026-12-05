import { randomUUID } from 'node:crypto';
import { basename, dirname } from 'node:path';
import { z } from 'zod';

export const fitSchema = z.object({
  projectId: z.uuid(),
  runId: z.uuid(),
  reason: z.string().trim().min(1).max(900),
  nextTest: z.string().trim().min(1).max(600),
  projectSource: z.string().trim().min(1).max(300),
});

export function createPortfolio(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS kajuto_projects(
    path TEXT PRIMARY KEY, project_id TEXT NOT NULL UNIQUE REFERENCES projects(id), status TEXT NOT NULL, present INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS project_fits(
    repo_id TEXT NOT NULL REFERENCES repositories(id), project_id TEXT NOT NULL REFERENCES projects(id),
    run_id TEXT NOT NULL REFERENCES runs(id), reason TEXT NOT NULL, next_test TEXT NOT NULL, source TEXT NOT NULL,
    recorded TEXT NOT NULL, PRIMARY KEY(repo_id,project_id,run_id));`);
  const query = (sql) => db.prepare(sql);
  function importProjects(rows) {
    const byName = Map.groupBy(rows, (r) => r.name.toLowerCase());
    const allPaths = new Set(rows.map((r) => r.path));
    let added = 0,
      updated = 0,
      missing = 0;
    for (const row of rows) {
      const known = query(`SELECT k.project_id AS id,k.status,k.present,p.description FROM kajuto_projects k
          JOIN projects p ON p.id=k.project_id WHERE path=?`).get(row.path);
      if (known) {
        const description = row.description ?? known.description;
        if (row.status !== known.status || !known.present || known.description !== description) {
          query('UPDATE projects SET description=? WHERE id=?').run(description, known.id);
          query('UPDATE kajuto_projects SET status=?,present=1 WHERE path=?').run(row.status, row.path);
          updated++;
        }
        continue;
      }
      const occupied = (name) => query('SELECT 1 FROM projects WHERE name_key=?').get(name.toLowerCase());
      let name = row.name;
      if (byName.get(name.toLowerCase()).length > 1 || occupied(name)) {
        const base = row.name + ' (' + basename(dirname(row.path)) + ')';
        name = base;
        for (let n = 2; occupied(name); n++) name = base + ' ' + n;
      }
      const id = randomUUID();
      query('INSERT INTO projects(id,name_key,name,description) VALUES(?,?,?,?)').run(
        id,
        name.toLowerCase(),
        name,
        row.description ?? '',
      );
      query('INSERT INTO kajuto_projects VALUES(?,?,?,1)').run(row.path, id, row.status);
      added++;
    }
    for (const old of query('SELECT path FROM kajuto_projects WHERE present=1').all()) {
      if (!allPaths.has(old.path)) {
        query('UPDATE kajuto_projects SET present=0 WHERE path=?').run(old.path);
        missing++;
      }
    }
    return { total: rows.length, added, updated, missing };
  }
  function recordFit(repoId, data) {
    const fit = fitSchema.parse(data);
    if (!query('SELECT 1 FROM projects WHERE id=? AND active=1').get(fit.projectId))
      throw new Error('Das Projekt ist im Labor nicht vorhanden.');
    if (
      !query(
        `SELECT 1 FROM runs WHERE id=? AND repo_id=? AND json_extract(data,'$.commit') IS NOT NULL AND owner IS NULL`,
      ).get(fit.runId, repoId)
    )
      throw new Error('Der Prüfbeleg muss zu einer abgeschlossenen Probe dieses Repositorys gehören.');
    query(`INSERT INTO project_fits VALUES(?,?,?,?,?,?,?) ON CONFLICT(repo_id,project_id,run_id)
      DO UPDATE SET reason=excluded.reason,next_test=excluded.next_test,source=excluded.source,recorded=excluded.recorded`).run(
      repoId,
      fit.projectId,
      fit.runId,
      fit.reason,
      fit.nextTest,
      fit.projectSource,
      new Date().toISOString(),
    );
    return { projectId: fit.projectId, runId: fit.runId };
  }
  // Old reports refer to project names. Resolve them against their original profile before joining today's portfolio.
  function suggestions() {
    const rows = query(`SELECT f.repo_id AS repoId,p.id AS projectId,p.name,f.run_id AS runId,
      f.reason,f.next_test AS nextTest,f.source AS projectSource,f.recorded AS recorded FROM project_fits f
      JOIN projects p ON p.id=f.project_id WHERE p.active=1
      UNION ALL SELECT r.repo_id,p.id,p.name,r.id,m.value ->> 'reason',NULL,NULL,r.created
      FROM runs r,json_each(r.data,'$.assessment.projects') m
      JOIN json_each(r.data,'$.profile.projects') original ON original.value ->> 'name'=m.value ->> 'name'
      JOIN projects p ON (p.id=original.value ->> 'id' OR (original.value ->> 'id' IS NULL AND p.name_key=lower(m.value ->> 'name')))
      WHERE p.active=1 AND coalesce(r.data ->> 'example',0)=0 ORDER BY recorded DESC`).all();
    const seen = new Set();
    return rows.filter((s) => {
      const key = s.repoId + '/' + s.projectId;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  return { importProjects, recordFit, suggestions };
}
