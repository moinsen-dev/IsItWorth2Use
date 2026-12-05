import { join } from 'node:path';
import { checkout } from './checkout.js';
import { tryRepository } from './trial.js';
import { projectMaturity } from './github.js';
import { dependencyAudit } from './engineering.js';
import { seasonTrial } from './followup.js';
import { assess } from './assess.js';

export async function evaluate(store, home, job) {
  if (['neon-season', 'neon-official'].includes(job.followup?.kind)) {
    job.status = 'test';
    store.save(job);
    try {
      job.trial = await seasonTrial(home, job, store.projectPath(job.followup.projectId), (phase) => {
        if (job.leaguePhase?.name === phase) return;
        job.leaguePhase = { name: phase, at: new Date().toISOString() };
        store.save(job);
      });
      job.status = job.trial.state === 'ungeprüft' ? 'teilweise' : 'fertig';
    } catch (e) {
      job.status = 'fehlgeschlagen';
      job.error = e.message;
    }
    job.finished = new Date().toISOString();
    store.save(job, null);
    return job;
  }
  const maturity = projectMaturity(job.url);
  try {
    const source = await checkout(job.url, join(home, 'proben', job.id));
    job.commit = source.evidence.commit;
    job.files = source.evidence.files;
    job.documents = [...Object.keys(source.evidence.docs), ...Object.keys(source.evidence.excerpts)];
    job.status = 'test';
    store.save(job);
    const { packages, ...code } = source.evidence.engineering;
    const [health, audit, trial] = await Promise.all([
      maturity,
      dependencyAudit(packages),
      maturity.then((health) =>
        tryRepository(source, job.id, job.revisit, job.url, health.release?.tag, job.followup?.question),
      ),
    ]);
    job.maturity = health;
    job.engineering = { ...code, dependencies: audit };
    job.trial = trial;
    job.status = 'auswertung';
    store.save(job);
    try {
      job.assessment = await assess(job, { ...source.evidence, engineering: job.engineering });
      job.status = 'fertig';
    } catch (e) {
      job.status = 'teilweise';
      job.error =
        e instanceof SyntaxError || e.name === 'ZodError'
          ? 'Die KI-Antwort entspricht nicht dem Berichtsformat.'
          : e.message;
    }
  } catch (e) {
    job.maturity = await maturity;
    job.status = 'fehlgeschlagen';
    job.error = e.message;
  }
  job.finished = new Date().toISOString();
  store.save(job, null);
  return job;
}
