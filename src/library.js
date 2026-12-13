import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { projectSchema } from './profile.js';
import { createPortfolio } from './portfolio.js';
import { needFor, preparePreference } from './need.js';
import { previewItem, reviewStatus, testedProjectNeed } from './reevaluation.js';
import { practice } from './practice.js';
import { pytestCollectionBlocked } from '../public/trial-evidence.js';

const questionText = z.string().trim().min(1).max(600);
const assignment = z.object({ projectId: z.uuid(), questionId: z.uuid().optional() });
const missing = (what) => Object.assign(new Error(what + ' nicht gefunden.'), { status: 404 });

export function atomic(db, task) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const value = task();
    db.exec('COMMIT');
    return value;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function createLibrary(db, normalizeUrl) {
  db.function('collectionBlocked', log => Number(pytestCollectionBlocked(log)));
  const q = (sql) => db.prepare(sql);
  const loadRun = (id) => JSON.parse(q('SELECT data FROM runs WHERE id=?').get(id).data);
  function ensureRepository(url) {
    const key = normalizeUrl(url).toLowerCase();
    q('INSERT INTO repositories(id,url) VALUES(?,?) ON CONFLICT(url) DO NOTHING').run(randomUUID(), key);
    return q('SELECT id,url FROM repositories WHERE url=?').get(key);
  }
  function putProject({ id, name, description }) {
    const key = name.toLowerCase();
    const previous = id
      ? q('SELECT id FROM projects WHERE id=?').get(id)
      : q('SELECT id FROM projects WHERE name_key=?').get(key);
    if (id && !previous) throw missing('Projekt');
    const projectId = previous?.id ?? randomUUID();
    q(`INSERT INTO projects(id,name_key,name,description) VALUES(?,?,?,?)
       ON CONFLICT(id) DO UPDATE SET name_key=excluded.name_key,name=excluded.name,description=excluded.description,active=1`).run(
      projectId,
      key,
      name,
      description,
    );
    return projectId;
  }
  function project(id) {
    if (!q('SELECT 1 FROM projects WHERE id=? AND active=1').get(id)) throw missing('Projekt');
  }
  function addQuestion(projectId, text) {
    project(projectId);
    const id = randomUUID();
    q('INSERT INTO questions(id,project_id,text) VALUES(?,?,?)').run(id, projectId, questionText.parse(text));
    return { id };
  }
  function link(repoId, input) {
    const { projectId, questionId } = assignment.parse(input);
    project(projectId);
    if (questionId && !q('SELECT 1 FROM questions WHERE id=? AND project_id=?').get(questionId, projectId))
      throw missing('Projektfrage');
    q('INSERT OR IGNORE INTO assignments(repo_id,project_id,question_id) VALUES(?,?,?)').run(
      repoId,
      projectId,
      questionId || '',
    );
  }
  atomic(db, () => {
    db.exec(`CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, name_key TEXT NOT NULL UNIQUE, name TEXT NOT NULL, description TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
      CREATE TABLE IF NOT EXISTS questions(id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), text TEXT NOT NULL, answer TEXT);
      CREATE TABLE IF NOT EXISTS repositories(id TEXT PRIMARY KEY, url TEXT NOT NULL UNIQUE, snapshot TEXT, refresh_error TEXT);
      CREATE TABLE IF NOT EXISTS repository_needs(repo_id TEXT PRIMARY KEY REFERENCES repositories(id), data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS reevaluations(id INTEGER PRIMARY KEY, repo_id TEXT NOT NULL REFERENCES repositories(id),
        run_id TEXT NOT NULL REFERENCES runs(id), created TEXT NOT NULL, data TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS reevaluations_repo ON reevaluations(repo_id,id DESC);
      CREATE TABLE IF NOT EXISTS archive_cache(id TEXT PRIMARY KEY, snapshot TEXT, error TEXT);
      CREATE TABLE IF NOT EXISTS assignments(repo_id TEXT REFERENCES repositories(id), project_id TEXT REFERENCES projects(id), question_id TEXT NOT NULL DEFAULT '', PRIMARY KEY(repo_id,project_id,question_id));`);
    if (
      !q('PRAGMA table_info(runs)')
        .all()
        .some((column) => column.name === 'repo_id')
    ) {
      db.exec('ALTER TABLE runs ADD COLUMN repo_id TEXT REFERENCES repositories(id)');
      for (const row of q("SELECT id,json_extract(data,'$.url') AS url FROM runs").all()) {
        q('UPDATE runs SET repo_id=? WHERE id=?').run(ensureRepository(row.url).id, row.id);
      }
      const profile = JSON.parse(q('SELECT body FROM settings WHERE id=1').get()?.body ?? 'null');
      for (const p of profile?.projects || []) putProject(p);
    }
    db.exec('CREATE INDEX IF NOT EXISTS runs_repo_date ON runs(repo_id,created DESC)');
  });
  const portfolio = createPortfolio(db);
  const activeProjects = () =>
    q(`SELECT p.id,p.name,p.description,k.status AS kajutoStatus,k.present AS kajutoPresent
    FROM projects p LEFT JOIN kajuto_projects k ON p.id=k.project_id WHERE p.active=1 ORDER BY p.rowid`).all();
  const manualProjects = () =>
    q(`SELECT id,name,description FROM projects WHERE active=1
    AND id NOT IN (SELECT project_id FROM kajuto_projects) ORDER BY rowid`).all();
  const projectQuestions = () =>
    q('SELECT id,project_id AS projectId,text,answer FROM questions ORDER BY rowid').all();
  const historySql = `SELECT id, repo_id AS repositoryId, created, json_extract(data,'$.status') AS status,
    json_extract(data,'$.followup.parentId') AS parentId, json_extract(data,'$.finished') AS finished, json_extract(data,'$.commit') AS sha,
    json_extract(data,'$.followup.projectName') AS followupProject, json_extract(data,'$.followup.question') AS followupQuestion,
    json_extract(data,'$.followup.projectId') AS followupProjectId, json_extract(data,'$.followup.kind') AS followupKind,
    json_extract(data,'$.trial.official.outcome') AS officialOutcome, json_extract(data,'$.trial.season.outcome') AS seasonOutcome,
    json_extract(data,'$.trial.practice.referenceId') AS practiceReference,
    json_extract(data,'$.assessment.followupCheck.explanation') AS followupFinding,
    data ->> '$.assessment.keyQuestions.problem.text' AS problem,
    data ->> '$.assessment.benefitObservation.explanation' AS observation,
    data ->> '$.assessment.benefitPlan.task' AS proposedTask,
    data -> '$.useCase' AS useCase,
    data ->> '$.assessment.next' AS nextCheck,
    data ->> '$.assessment.limits[0]' AS limitation,
    data ->> '$.assessment.summary' AS summary,
    json_extract(data,'$.readme.purpose') AS purpose,
    json_extract(data,'$.trial.scope') AS testScope,
    CASE WHEN instr(data ->> '$.trial.command', 'pytest') > 0 AND data ->> '$.trial.state' != 'bestanden'
      THEN collectionBlocked(data ->> '$.trial.log') ELSE 0 END AS collectionBlocked,
    json_extract(data,'$.environment.state') AS environmentState,
    CASE
      WHEN data ->> '$.trial.state' = 'ungeprüft' AND instr(data ->> '$.trial.log','No such image:') > 0 THEN 'images'
      WHEN data ->> '$.trial.state' = 'ungeprüft' AND instr(data ->> '$.trial.log','Docker or the trial environment is unavailable') > 0 THEN 'docker'
      ELSE data ->> '$.environment.issue'
    END AS environmentIssue,
    json_extract(data,'$.trial.command') AS command, json_extract(data,'$.need.text') AS needText,
    json_extract(data,'$.trial.scenario.scope') AS scenarioScope,
    (SELECT json_group_array(p.value ->> 'name') FROM json_each(runs.data,'$.assessment.projects') p
      WHERE p.type='object' AND json_type(p.value,'$.name')='text') AS assessedProjects,
    json_extract(data,'$.trial.state') AS test, json_extract(data,'$.trial.scenario.state') AS scenario,
    json_extract(data,'$.revisit.decisionId') AS revisitDecisionId, json_extract(data,'$.revisit.date') AS revisitDate, json_extract(data,'$.assessment.reasonCheck.outcome') AS reasonOutcome,
    json_extract(data,'$.assessment.verdict') AS verdict, json_extract(data,'$.example') AS example FROM runs`;
  function entries(id, suggestions = portfolio.suggestions()) {
    const rows = id
      ? q('SELECT * FROM repositories WHERE id=?').all(id)
      : q('SELECT * FROM repositories ORDER BY rowid DESC').all();
    const runs = id
      ? q(historySql + ' WHERE repo_id=? ORDER BY created DESC,rowid DESC').all(id)
      : q(historySql + ' ORDER BY created DESC,rowid DESC').all();
    const decisions =
      q(`SELECT id,repo_id AS repoId,kind,reason,created,run_id AS runId,restored,result,owner IS NOT NULL AS busy
      FROM decisions ${id ? 'WHERE repo_id=?' : ''} ORDER BY rowid DESC`).all(...(id ? [id] : []));
    const byDecision = Map.groupBy(
      decisions.map((event) => ({ ...event, result: JSON.parse(event.result) })),
      (event) => event.repoId,
    );
    for (const run of runs) {
      run.assessedProjects = JSON.parse(run.assessedProjects);
      if (run.useCase) run.useCase = JSON.parse(run.useCase);
      else delete run.useCase;
    }
    const byRepo = Map.groupBy(runs, (run) => run.repositoryId);
    const reviews = Map.groupBy(
      q(
        `SELECT id,repo_id,run_id,created,data FROM reevaluations ${id ? 'WHERE repo_id=?' : ''} ORDER BY id DESC`,
      ).all(...(id ? [id] : [])),
      (row) => row.repo_id,
    );
    const links = q(
      'SELECT a.repo_id AS repoId,p.id AS projectId,p.name,a.question_id AS questionId,s.text AS question,s.answer FROM assignments a JOIN projects p ON p.id=a.project_id LEFT JOIN questions s ON a.question_id=s.id WHERE p.active=1',
    ).all();
    const byAssignment = Map.groupBy(links, (item) => item.repoId);
    const preferences = new Map(
      q('SELECT repo_id,data FROM repository_needs')
        .all()
        .map((r) => [r.repo_id, JSON.parse(r.data)]),
    );
    const open = q(`SELECT s.id,s.project_id AS projectId,p.name,s.text,s.answer FROM questions s
      JOIN projects p ON p.id=s.project_id LEFT JOIN kajuto_projects k ON k.project_id=p.id
      WHERE s.answer IS NULL AND p.active=1 AND (k.project_id IS NULL OR (k.present=1 AND k.status NOT IN ('Stopped','Frozen')))`).all();
    return rows.map((row) => {
      const history = byRepo.get(row.id) || [];
      const baseline =
        history.find(
          (r) =>
            ['fertig', 'teilweise', 'abgebrochen', 'fehlgeschlagen'].includes(r.status) &&
            /^[a-f\d]{40}$/i.test(r.sha) &&
            (['bestanden', 'fehlgeschlagen'].includes(r.test) ||
              ['bestanden', 'fehlgeschlagen'].includes(r.scenario)),
        ) || null;
      const events = byDecision.get(row.id) || [];
      const latestReport = history.find((r) => r.verdict);
      const insights = latestReport
        ? q(
            `SELECT data -> 'maturity' AS maturity, data -> 'assessment' ->> 'summary' AS summary,
              data -> 'assessment' ->> 'next' AS next, data -> 'assessment' -> 'rating' AS rating,
              data -> 'assessment' -> 'technicalRating' AS technicalRating,
              data -> 'assessment' ->> 'ratingGap' AS ratingGap, data -> 'assessment' ->> 'category' AS category,
              data -> 'assessment' -> 'tags' AS tags, data -> 'assessment' -> 'scoring' AS scoring
             FROM runs WHERE id=?`,
          ).get(latestReport.id)
        : null;
      const snapshot = JSON.parse(row.snapshot);
      const error = JSON.parse(row.refresh_error);
      const archived = events.find((e) => e.kind === 'archive' && !e.restored) || null;
      const cached = archived && q('SELECT snapshot,error FROM archive_cache WHERE id=?').get(archived.id);
      const repo = {
        id: row.id,
        url: row.url,
        archived,
        archiveScan: cached
          ? { snapshot: JSON.parse(cached.snapshot), error: JSON.parse(cached.error) }
          : null,
        decisions: events,
        reviews: (reviews.get(row.id) || []).map((r) => ({
          id: r.id,
          runId: r.run_id,
          created: r.created,
          ...JSON.parse(r.data),
        })),
        history,
        baseline,
        insight: insights
          ? {
              ...insights,
              verdict: latestReport.verdict,
              scoring: JSON.parse(insights.scoring),
              maturity: JSON.parse(insights.maturity),
              rating: JSON.parse(insights.rating),
              technicalRating: JSON.parse(insights.technicalRating),
              tags: JSON.parse(insights.tags) || [],
              runId: latestReport.id,
              needText: latestReport.needText,
              example: !!latestReport.example,
            }
          : null,
        links: byAssignment.get(row.id) || [],
        suggestions: suggestions.filter((s) => s.repoId === row.id),
        snapshot: snapshot?.baselineId === (baseline?.id || null) ? snapshot : null,
        error: error?.baselineId === (baseline?.id || null) ? error : null,
      };
      repo.need = needFor(repo, preferences.get(row.id), open);
      if (
        latestReport?.followupProjectId &&
        !archived &&
        !latestReport.example &&
        history.some((run) => run.id === latestReport.parentId && !run.example)
      ) {
        const project = q(`SELECT p.id,p.name FROM projects p LEFT JOIN kajuto_projects k ON k.project_id=p.id
          WHERE p.id=? AND p.active=1 AND (k.project_id IS NULL OR (k.present=1 AND k.status NOT IN ('Stopped','Frozen')))`).get(
          latestReport.followupProjectId,
        );
        const source = loadRun(latestReport.id);
        repo.testedNeed = testedProjectNeed(source, project);
        if (project && practice) repo.practice = practice.practiceSummary(source);
        // A two-seat comparison belongs to the bot-filled trial it reproduces.
        const leagueParents = new Set([source.id]);
        for (const run of history)
          if (
            run.parentId === source.id &&
            run.followupKind === 'neon-official' &&
            run.followupProjectId === latestReport.followupProjectId &&
            !run.example &&
            run.status === 'fertig' &&
            run.officialOutcome === 'bots'
          )
            leagueParents.add(run.id);
        const league = history.find(
          (run) =>
            leagueParents.has(run.parentId) &&
            run.followupKind === 'neon-official' &&
            run.followupProjectId === latestReport.followupProjectId &&
            !run.example &&
            run.status === 'fertig' &&
            run.officialOutcome,
        );
        if (league && latestReport.followupKind === 'neon-season') {
          const { humans, bots, rated, views, outcome } = loadRun(league.id).trial.official;
          repo.leagueFinding = {
            runId: league.id,
            humans,
            bots,
            rated,
            outcome,
            comparison: league.parentId !== source.id,
            empty: views?.length === 2 && views.every((view) => view.length === 0),
          };
        }
      }
      const applied = repo.reviews.find((review) => review.runId === latestReport?.id);
      if (applied) Object.assign(repo.insight, applied.after, { needText: applied.after.scoring.need.text });
      repo.reviewStatus = reviewStatus(repo);
      return repo;
    });
  }
  function repository(id) {
    const result = entries(id)[0];
    if (!result) throw missing('Repository');
    return result;
  }
  function preview(repo) {
    return previewItem(repo, loadRun);
  }
  return {
    activeProjects,
    manualProjects,
    syncKajuto: (rows) => atomic(db, () => portfolio.importProjects(rows)),
    recordFit: portfolio.recordFit,
    projectQuestions,
    ensureRepository,
    link,
    putProject,
    entries,
    repository,
    previewReevaluation(input) {
      const { repositoryId } = z.object({ repositoryId: z.uuid().optional() }).strict().parse(input);
      const repos = repositoryId ? [repository(repositoryId)] : entries(null, []).filter((r) => !r.archived);
      return repos.map(preview);
    },
    applyReevaluation(input) {
      const selection = z.object({ id: z.uuid(), token: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
      const { selections } = z
        .object({ selections: z.array(selection).min(1) })
        .strict()
        .parse(input);
      return atomic(db, () => {
        const single = selections.length === 1 ? selections[0].id : null;
        const repos = new Map(entries(single, []).map((r) => [r.id, r]));
        const created = new Date().toISOString();
        const insert = q('INSERT INTO reevaluations(repo_id,run_id,created,data) VALUES(?,?,?,?)');
        for (const { id, token } of selections) {
          const repo = repos.get(id);
          const item = repo && preview(repo);
          if (item?.token !== token)
            throw Object.assign(
              new Error(
                'The preview is out of date. Refresh it to review the latest changes. Nothing was applied.',
              ),
              { status: 409 },
            );
          repos.delete(id);
          const { before, after, reason, scope, sourceDate, previousReview, related } = item;
          insert.run(
            id,
            item.runId,
            created,
            JSON.stringify({ before, after, reason, scope, sourceDate, previousReview, related }),
          );
        }
        return { applied: selections.length };
      });
    },
    replaceProjects(projects) {
      for (const p of projects) {
        if (
          q(
            `SELECT 1 FROM kajuto_projects k JOIN projects p ON k.project_id=p.id WHERE p.id=? OR p.name_key=?`,
          ).get(p.id ?? null, p.name.toLowerCase())
        )
          throw new Error('Importierte Projekte werden in Kajuto gepflegt.');
      }
      db.exec('UPDATE projects SET active=0 WHERE id NOT IN (SELECT project_id FROM kajuto_projects)');
      for (const p of projects) putProject(p);
    },
    workspace() {
      const questions = Map.groupBy(projectQuestions(), (item) => item.projectId);
      const suggestions = portfolio.suggestions();
      const byProject = Map.groupBy(suggestions, (s) => s.projectId);
      return {
        projects: activeProjects().map((p) => ({
          ...p,
          questions: questions.get(p.id) || [],
          suggestions: byProject.get(p.id) || [],
        })),
        repositories: entries(null, suggestions),
      };
    },
    addProject(input) {
      const p = projectSchema.omit({ id: true }).extend({ question: questionText.optional() }).parse(input);
      return atomic(db, () => {
        if (q('SELECT 1 FROM projects WHERE active=1 AND name_key=?').get(p.name.toLowerCase()))
          throw new Error('Das Projekt ist bereits vorhanden.');
        const id = putProject(p);
        if (p.question) addQuestion(id, p.question);
        return { id };
      });
    },
    addQuestion,
    answerQuestion(id, value) {
      const answer = z.union([z.null(), z.string().trim().min(1).max(2000)]).parse(value);
      if (
        !q(
          'UPDATE questions SET answer=? WHERE id=? AND project_id IN (SELECT id FROM projects WHERE active=1)',
        ).run(answer, id).changes
      )
        throw missing('Frage');
      return { id };
    },
    bookmark(input) {
      return atomic(db, () => {
        const repo = ensureRepository(input.url);
        if (input.needText) {
          const current = repository(repo.id);
          if (current.archived || ['pass', 'watch'].includes(current.need.mode))
            throw Object.assign(new Error('Review your saved decision before changing this need.'), {
              status: 409,
            });
          const rule = preparePreference({ mode: 'confirmed', text: input.needText }, []);
          q('INSERT OR REPLACE INTO repository_needs(repo_id,data) VALUES(?,?)').run(
            repo.id,
            JSON.stringify(rule),
          );
        }
        if (input.projectId || input.questionId) link(repo.id, input);
        return repo;
      });
    },
    unlink(id, input) {
      const { projectId, questionId } = assignment.parse(input);
      return atomic(db, () => {
        if (
          !q('DELETE FROM assignments WHERE repo_id=? AND project_id=? AND question_id=?').run(
            id,
            projectId,
            questionId || '',
          ).changes
        )
          throw missing('Zuordnung');
        if (!questionId)
          q(
            `DELETE FROM repository_needs WHERE repo_id=? AND data ->> 'projectId'=? AND data ->> 'testedRunId' IS NOT NULL`,
          ).run(id, projectId);
        return { id };
      });
    },
    saveArchiveScan(id, snapshot, error) {
      q(
        'INSERT INTO archive_cache(id,snapshot,error) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET snapshot=COALESCE(excluded.snapshot,archive_cache.snapshot), error=excluded.error',
      ).run(id, snapshot ? JSON.stringify(snapshot) : null, error ? JSON.stringify(error) : null);
    },
    saveSnapshot(id, value) {
      q('UPDATE repositories SET snapshot=?, refresh_error=NULL WHERE id=?').run(JSON.stringify(value), id);
    },
    refreshError(id, value) {
      q('UPDATE repositories SET refresh_error=? WHERE id=?').run(JSON.stringify(value), id);
    },
    importExample(job) {
      return atomic(db, () => {
        const repo = ensureRepository(job.url);
        q(
          'INSERT INTO runs(id,created,owner,data,repo_id) VALUES(?,?,NULL,?,?) ON CONFLICT(id) DO NOTHING',
        ).run(job.id, job.created, JSON.stringify({ ...job, example: true }), repo.id);
        return repo;
      });
    },
  };
}
