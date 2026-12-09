import { repositoryReader } from './github-access.js';
import { join } from 'node:path';
import { checkout } from './checkout.js';
import { automatedTrial } from './automation.js';
import { scoreAssessment } from './reevaluation.js';
import { projectMaturity } from './github.js';
import { dependencyAudit } from './engineering.js';
import { seasonTrial } from './followup.js';
import { assess, assessSeason } from './assess.js';

async function review(store, job, getAssessment) {
  job.status = 'auswertung';
  store.save(job);
  try {
    job.assessment = scoreAssessment(await getAssessment(), job.need);
    job.status = 'fertig';
  } catch (e) {
    job.status = 'teilweise';
    job.error =
      e instanceof SyntaxError || e.name === 'ZodError'
        ? 'The AI response did not match the report format.'
        : e.message;
  }
}

export async function evaluate(store, home, job, signal) {
  if (process.env.ISITWORTH2USE_BUILD !== 'installer' && ['neon-season', 'neon-official'].includes(job.followup?.kind)) {
    job.status = 'test';
    store.save(job);
    try {
      job.trial = await seasonTrial(home, job, store.projectPath(job.followup.projectId), (phase) => {
        if (job.leaguePhase?.name === phase) return;
        job.leaguePhase = { name: phase, at: new Date().toISOString() };
        store.save(job);
      });
      job.status = job.trial.state === 'ungeprüft' ? 'teilweise' : 'fertig';
      if (
        job.followup.kind === 'neon-season' &&
        job.trial.season &&
        ['bestanden', 'fehlgeschlagen'].includes(job.trial.state)
      ) {
        const parent = store.get(job.followup.parentId);
        job.maturity = parent.maturity;
        await review(store, job, () => assessSeason(job, parent));
      }
    } catch (e) {
      job.status = 'fehlgeschlagen';
      job.error = e.message;
    }
    job.finished = new Date().toISOString();
    store.save(job, null);
    return job;
  }
  const maturity = projectMaturity(job.url, repositoryReader(store.stars, signal));
  try {
    const source = await checkout(job.url, join(home, 'proben', job.id), signal);
    signal?.throwIfAborted();
    job.commit = source.evidence.commit;
    job.files = source.evidence.files;
    job.readme = source.readme;
    job.documents = [...Object.keys(source.evidence.docs), ...Object.keys(source.evidence.excerpts)];
    job.status = 'test';
    store.save(job);
    const { packages, ...code } = source.evidence.engineering;
    const [health, audit, trial] = await Promise.all([
      maturity,
      dependencyAudit(packages),
      maturity.then((health) => {
        signal?.throwIfAborted();
        return automatedTrial(store, job, source, health, { signal });
      }),
    ]);
    job.maturity = health;
    job.engineering = { ...code, dependencies: audit };
    job.trial = trial;
    signal?.throwIfAborted();
    await review(store, job, () =>
      assess(job, { ...source.evidence, engineering: job.engineering }, undefined, signal),
    );
  } catch (e) {
    if (!signal?.aborted) job.maturity = await maturity;
    job.status = 'fehlgeschlagen';
    job.error = e.message;
  }
  if (signal?.aborted) {
    job.status = 'abgebrochen';
    job.cancelled = true;
    job.error = 'Trial cancelled by the MCP client.';
    delete job.assessment;
  }
  job.finished = new Date().toISOString();
  store.save(job, null);
  return job;
}
