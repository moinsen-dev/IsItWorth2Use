import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { atomic, createLibrary } from './library.js';
import { createArchive } from './archive.js';
import { createStars } from './stars.js';
import { followupPlan } from './followup.js';
import { profileSchema } from './profile.js';

import { createReportAdvisor, vmSummary } from './report-advisor.js';
import { createVmLab } from './vm-lab.js';
import { planVmUseCase } from './service-plan.js';
import { repoUrl } from './repository-url.js';
import { preparePreference } from './need.js';
import { scoringNeed } from './reevaluation.js';
import { practice } from './practice.js';
import { communityStore } from './community.js';

export { repoUrl };

const checkText = z.string().trim().min(1).max(600);
const benefitCheck = z.strictObject({
  id: z.uuid(), commit: z.string().regex(/^[a-f0-9]{40}$/), testedAt: z.iso.datetime(),
  subject: checkText, method: checkText, criterion: checkText, result: checkText,
  limit: checkText, command: checkText, output: z.string().trim().min(1).max(6500),
});

export function openStore(home, { communityUrl } = {}) {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(resolve(home, 'labor.sqlite'));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, created TEXT NOT NULL, owner INTEGER, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS benefit_checks (
      run_id TEXT NOT NULL REFERENCES runs(id), id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(run_id, id)
    );
    CREATE TABLE IF NOT EXISTS mcp_tasks (
      id TEXT PRIMARY KEY, run_id TEXT NOT NULL UNIQUE REFERENCES runs(id), updated TEXT NOT NULL
    );
    CREATE TRIGGER IF NOT EXISTS mcp_task_progress AFTER UPDATE OF data ON runs BEGIN
      UPDATE mcp_tasks SET updated=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE run_id=NEW.id;
    END;
    CREATE UNIQUE INDEX IF NOT EXISTS one_active_run ON runs((1)) WHERE owner IS NOT NULL;`);
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS followup_request ON runs(
    json_extract(data,'$.followup.parentId'),json_extract(data,'$.followup.requestId'))
    WHERE json_extract(data,'$.followup.parentId') IS NOT NULL`);
  const library = createLibrary(db, repoUrl);
  const community = communityStore(db, communityUrl);
  const archive = createArchive(db, home, library);
  for (const row of db.prepare('SELECT * FROM runs WHERE owner IS NOT NULL').all()) {
    try {
      process.kill(row.owner, 0);
    } catch (e) {
      if (e.code === 'ESRCH')
        save(
          {
            ...JSON.parse(row.data),
            status: 'abgebrochen',
            error: 'Der Laborprozess wurde vor Abschluss beendet.',
          },
          null,
        );
    }
  }
  function save(job, owner = process.pid) {
    const write = () => db.prepare('UPDATE runs SET data=?, owner=? WHERE id=?').run(JSON.stringify(job), owner, job.id);
    if (owner === null) atomic(db, () => {
      write();
      community.finish(job);
    });
    else write();
    return job;
  }
  function profile() {
    const saved = JSON.parse(db.prepare('SELECT body FROM settings WHERE id=1').get()?.body ?? 'null');
    return saved && { ...saved, locale: 'en', projects: library.manualProjects() };
  }
  const vm = createVmLab(db, home, undefined, id => advisor.review(id),
    (files, evidence, need, signal) =>
      planVmUseCase({ provider: profile()?.provider || 'codex' }, files, evidence, need, signal));
  const advisor = createReportAdvisor(db, (kind, id) => {
    if (kind === 'vm') return vm.get(id);
    const job = store.get(id);
    return job && { ...job, benefitChecks: store.benefitChecks(id) };
  }, () => profile()?.provider);
  const store = {
    library,
    community,
    stars: createStars(db),
    vm, advisor,
    workspace() {
      const space = library.workspace();
      const checks = db.prepare(`SELECT run_id AS runId, data ->> '$.testedAt' AS testedAt, data ->> '$.subject' AS subject,
        data ->> '$.result' AS result, data ->> '$.limit' AS limitation, data ->> '$.criterion' AS criterion
        FROM benefit_checks ORDER BY data ->> '$.testedAt' DESC, id`).all();
      const byRun = Map.groupBy(checks, row => row.runId);
      for (const repo of space.repositories) {
        for (const run of repo.history) {
          if (byRun.has(run.id)) run.measurements = byRun.get(run.id);
        }
      }
      const trials = db.prepare(`SELECT vm.data AS job, review.data AS review FROM vm_trials vm
        LEFT JOIN report_reviews review ON review.report=vm.id AND review.kind='vm'
        ORDER BY vm.rowid DESC`).all();
      space.vmTrials = trials.map(row => vmSummary(JSON.parse(row.job), JSON.parse(row.review)));
      return space;
    },
    archive,
    profile,
    save,
    importPractice(directory, { apply = false } = {}) {
      if (!practice) throw new Error('Practice import requires a development checkout.');
      const sources = practice.readPracticeBatch(directory);
      return atomic(db, () =>
        sources.map((source) => {
          const reference = this.get(source.referenceId);
          const attempt = this.get(source.attemptId);
          const job = practice.practiceReport(source, reference, attempt);
          const repo = library.repository(attempt.repositoryId);
          const previous = db
            .prepare(
              `SELECT id, data -> 'trial' -> 'practice' AS evidence FROM runs
          WHERE repo_id=? AND data -> 'trial' -> 'practice' -> 'live' ->> 'matchId'=?`,
            )
            .get(repo.id, source.live.matchId);
          if (previous) {
            if (previous.evidence !== JSON.stringify(source))
              throw new Error('This match already has different evidence. Original report kept.');
            return { status: 'existing', url: job.url, id: previous.id };
          }
          const anchor = library.repository(reference.repositoryId);
          const available = library
            .activeProjects()
            .some(
              (p) =>
                p.id === job.need.projectId &&
                (!p.kajutoStatus || (p.kajutoPresent && !['Stopped', 'Frozen'].includes(p.kajutoStatus))),
            );
          if (
            !available ||
            anchor.insight?.runId !== reference.id ||
            anchor.reviewStatus !== 'current' ||
            !anchor.insight.rating ||
            anchor.need.projectId !== job.need.projectId ||
            repo.history[0]?.id !== attempt.id ||
            repo.archived ||
            repo.need.mode !== 'unknown'
          )
            throw new Error(
              'Review the active project, current reports and saved decisions before importing.',
            );
          archive.idle(repo.id);
          if (apply) {
            library.link(repo.id, { projectId: job.need.projectId });
            db.prepare('INSERT INTO runs(id,created,data,repo_id) VALUES(?,?,?,?)').run(
              job.id,
              job.created,
              JSON.stringify(job),
              repo.id,
            );
            db.prepare('INSERT INTO repository_needs(repo_id,data) VALUES(?,?)').run(
              repo.id,
              JSON.stringify(job.need),
            );
          }
          return {
            status: apply ? 'imported' : 'preview',
            url: job.url,
            id: apply ? job.id : undefined,
            need: job.need.text,
            score: job.assessment.scoring.total,
            rating: job.assessment.rating,
          };
        }),
      );
    },
    setProfile(value) {
      const valid = profileSchema.parse(value?.locale === 'de' ? { ...value, locale: 'en' } : value);
      if (new Set(valid.projects.map((p) => p.name.toLowerCase())).size !== valid.projects.length)
        throw new Error('Jeder Projektname muss eindeutig sein.');
      const ids = valid.projects.map((p) => p.id).filter(Boolean);
      if (new Set(ids).size !== ids.length) throw new Error('Projekt doppelt angegeben.');
      return atomic(db, () => {
        library.replaceProjects(valid.projects);
        db.prepare('INSERT OR REPLACE INTO settings VALUES (1, ?)').run(
          JSON.stringify({
            interests: valid.interests,
            locale: valid.locale,
            provider: valid.provider,
            includeKajuto: valid.includeKajuto,
          }),
        );
        return profile();
      });
    },
    projectPath(id) {
      return db.prepare('SELECT path FROM kajuto_projects WHERE project_id=? AND present=1').get(id || null)
        ?.path;
    },
    startFollowup(parentId, locale, requestId) {
      if (typeof requestId !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestId))
        throw new Error('Ungültiger Startschlüssel.');
      const parent = this.get(parentId);
      if (!parent) throw Object.assign(new Error('Probe nicht gefunden.'), { status: 404 });
      const proposal = followupPlan(parent, locale);
      if (!proposal) throw new Error('Dieser Bericht enthält keine startbare Folgeprobe.');
      const plan = { ...proposal, requestId };
      const existing = () =>
        db
          .prepare(
            `SELECT data FROM runs WHERE json_extract(data,'$.followup.parentId')=?
        AND (json_extract(data,'$.followup.requestId')=? OR owner IS NOT NULL) ORDER BY (json_extract(data,'$.followup.requestId')=?) DESC,created DESC LIMIT 1`,
          )
          .get(parentId, requestId, requestId);
      const prior = existing();
      if (prior) return { job: JSON.parse(prior.data), started: false };
      try {
        const job = this.start(parent.url, locale, undefined, [], { plan, profile: parent.profile });
        return { job, started: true };
      } catch (e) {
        const racing = existing();
        if (racing) return { job: JSON.parse(racing.data), started: false };
        throw e;
      }
    },
    start(raw, locale, decisionId, projectIds = [], origin = null, initialProfile, options = {}) {
      const url = repoUrl(raw);
      const existing = origin ? structuredClone(origin.profile) : profile();
      const firstProfile =
        !existing && initialProfile
          ? profileSchema.parse({
              interests: initialProfile.interests,
              provider: initialProfile.provider,
              projects: [],
            })
          : null;
      const snapshot = existing || firstProfile;
      let projectsPinned = false;
      if (!snapshot) throw new Error('Bitte speichere zuerst dein Interessenprofil.');
      snapshot.locale = 'en';
      if (origin) {
        if (origin.plan.projectId)
          snapshot.projects = snapshot.projects.filter((p) => p.id === origin.plan.projectId);
      } else {
        const questions = library.projectQuestions();
        const assigned = new Set(
          db
            .prepare(
              `SELECT a.project_id FROM assignments a JOIN repositories r
        ON r.id=a.repo_id WHERE r.url=?`,
            )
            .all(url.toLowerCase())
            .map((p) => p.project_id),
        );
        const projects = library.activeProjects();
        if (
          !Array.isArray(projectIds) ||
          projectIds.length > 8 ||
          projectIds.some((id) => !projects.some((p) => p.id === id))
        )
          throw new Error('Wähle bis zu acht vorhandene Projekte für diese Probe.');
        const selected = new Set(projectIds);
        projectsPinned = !!(selected.size || assigned.size);
        snapshot.projects = projects
          .filter(
            (p) =>
              !p.kajutoStatus ||
              selected.has(p.id) ||
              assigned.has(p.id) ||
              (snapshot.includeKajuto && p.kajutoPresent),
          )
          .map((p) => ({
            id: p.id,
            name: p.name,
            description: p.description,
            ...(p.kajutoStatus ? { kajutoStatus: p.kajutoStatus } : {}),
            questions: questions.filter((q) => q.projectId === p.id && q.answer === null).map((q) => q.text),
          }));
      }
      const job = {
        id: randomUUID(),
        url,
        created: new Date().toISOString(),
        status: 'checkout',
        profile: snapshot,
        ...(projectsPinned ? { projectsPinned } : {}),
        ...(origin ? { followup: origin.plan } : {}),
      };
      try {
        atomic(db, () => {
          const repo = library.ensureRepository(url);
          archive.idle(repo.id);
          if (firstProfile) {
            const { interests, provider } = firstProfile;
            db.prepare('INSERT INTO settings (id, body) VALUES (1, ?)').run(
              JSON.stringify({ interests, provider, locale: 'en', includeKajuto: false }),
            );
          }
          const detail = library.repository(repo.id);
          if (detail.archived?.id !== decisionId)
            throw Object.assign(new Error('Diese Archiventscheidung ist nicht mehr aktuell.'), {
              status: 409,
            });
          if (['watch', 'pass'].includes(detail.need.mode) && options.reviewed !== detail.need.since)
            throw Object.assign(new Error('Review your saved decision before starting a new trial.'), {
              status: 409,
            });
          if (options.needText && !detail.archived) {
            detail.need = preparePreference({ mode: 'confirmed', text: options.needText }, []);
            db.prepare('INSERT OR REPLACE INTO repository_needs(repo_id,data) VALUES(?,?)').run(
              repo.id,
              JSON.stringify(detail.need),
            );
          }
          job.need = scoringNeed(detail.need);
          const prior = detail.decisions.find((event) => event.kind === 'archive');
          if (prior) {
            const row = db.prepare('SELECT data FROM runs WHERE id=?').get(prior.runId);
            const previous = row ? JSON.parse(row.data) : null;
            job.revisit = {
              decisionId: prior.id,
              reason: prior.reason,
              date: prior.created,
              runId: prior.runId,
              commit: previous?.commit,
              trial: previous?.trial?.state,
              previousScope: previous?.trial?.scope,
              previousLog: previous?.trial?.log?.slice(-5000),
              previousScenario: previous?.trial?.scenario?.scope,
              scenario: previous?.trial?.scenario?.state,
            };
          }
          db.prepare('INSERT INTO runs(id,created,owner,data,repo_id) VALUES (?,?,?,?,?)').run(
            job.id,
            job.created,
            process.pid,
            JSON.stringify(job),
            repo.id,
          );
          community.begin(job);
          if (options.taskId)
            db.prepare('INSERT INTO mcp_tasks(id,run_id,updated) VALUES(?,?,?)').run(
              options.taskId,
              job.id,
              job.created,
            );
        });
      } catch (e) {
        if (e.errcode === 2067) throw Object.assign(new Error('Eine Probe läuft bereits.'), { status: 409 });
        throw e;
      }
      return job;
    },
    task(taskId) {
      const row = db.prepare('SELECT run_id,updated FROM mcp_tasks WHERE id=?').get(taskId);
      return row ? { taskId, updated: row.updated, job: this.get(row.run_id) } : null;
    },
    get(id) {
      const row = db.prepare('SELECT data,repo_id FROM runs WHERE id=?').get(id);
      return row ? { ...JSON.parse(row.data), repositoryId: row.repo_id } : null;
    },
    benefitChecks(id) {
      return db.prepare('SELECT data FROM benefit_checks WHERE run_id=? ORDER BY data ->> \'testedAt\' DESC, id').all(id)
        .map(row => JSON.parse(row.data));
    },
    recordBenefitCheck(runId, input) {
      const check = benefitCheck.parse(input);
      return atomic(db, () => {
        const job = this.get(runId);
        if (!job) throw Object.assign(Error('Trial not found.'), { status: 404 });
        if (job.example || !job.finished || check.commit !== job.commit)
          throw Object.assign(Error('A completed local trial at the same revision is required.'), { status: 409 });
        const data = JSON.stringify(check);
        const existing = db.prepare('SELECT data FROM benefit_checks WHERE run_id=? AND id=?').get(runId, check.id);
        if (existing && existing.data !== data) throw Object.assign(Error('This observation already exists with different evidence.'), { status: 409 });
        if (!existing) db.prepare('INSERT INTO benefit_checks(run_id,id,data) VALUES(?,?,?)').run(runId, check.id, data);
        return check;
      });
    },
    rememberReadme(id, readme) {
      db.prepare(`UPDATE runs SET data=json_set(data,'$.readme',json(?))
        WHERE id=? AND owner IS NULL AND coalesce(json_extract(data,'$.readme.format'), 0) < ?`).run(JSON.stringify(readme), id, readme.format);
    },
    list() {
      return db
        .prepare(
          `SELECT id, created, json_extract(data, '$.url') AS url, json_extract(data,'$.status') AS status,
        json_extract(data,'$.assessment.verdict') AS verdict FROM runs ORDER BY created DESC`,
        )
        .all();
    },
    close() {
      db.close();
    },
  };
  return store;
}
