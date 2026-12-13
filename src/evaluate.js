import { repositoryReader } from './github-access.js';
import { join } from 'node:path';
import { checkout } from './checkout.js';
import { automatedTrial } from './automation.js';
import { scoreAssessment } from './reevaluation.js';
import { projectMaturity } from './github.js';
import { dependencyAudit } from './engineering.js';
import { requiredImages } from './trial.js';
import { nakamaImages } from './nakama.js';
import { runnerImage } from '../runner/image.js';
import { seasonTrial } from './followup.js';
import { assess, assessSeason } from './assess.js';
import { planUseCase } from './use-case.js';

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

export async function evaluate(store, home, job, signal, environment) {
  let maturity;
  try {
    const season = process.env.ISITWORTH2USE_BUILD !== 'installer' && ['neon-season', 'neon-official'].includes(job.followup?.kind);
    if (season) {
      job.status = 'test';
      store.save(job);
      const projectPath = store.projectPath(job.followup.projectId);
      const images = job.followup.kind === 'neon-official' ? [runnerImage] : nakamaImages(job.followup.release);
      if (!projectPath || !environment || await environment.check(job, images)) {
        job.trial = await seasonTrial(home, job, projectPath, (phase) => {
          if (job.leaguePhase?.name === phase) return;
          job.leaguePhase = { name: phase, at: new Date().toISOString() };
          store.save(job);
        });
        job.status = job.trial.state === 'ungeprüft' ? 'teilweise' : 'fertig';
        if (job.followup.kind === 'neon-season' && job.trial.season &&
            ['bestanden', 'fehlgeschlagen'].includes(job.trial.state)) {
          const parent = store.get(job.followup.parentId);
          job.maturity = parent.maturity;
          await review(store, job, () => assessSeason(job, parent));
        }
      }
    }
    if (!season || job.environment?.state === 'sources') {
      maturity = projectMaturity(job.url, repositoryReader(store.stars, signal));
      const source = await checkout(job.url, join(home, 'proben', job.id), signal);
      signal?.throwIfAborted();
      job.commit = source.evidence.commit;
      job.files = source.evidence.files;
      job.readme = source.readme;
      job.documents = [...Object.keys(source.evidence.docs), ...Object.keys(source.evidence.excerpts)];
      job.status = 'test';
      store.save(job);
      const { packages, ...code } = source.evidence.engineering;
      const [health, audit] = await Promise.all([maturity, dependencyAudit(packages)]);
      job.maturity = health;
      job.engineering = { ...code, dependencies: audit };
      signal?.throwIfAborted();
      const runTests = job.environment?.state !== 'sources' &&
        (!environment || await environment.check(job, requiredImages(source, job, health.release?.tag)));
      if (runTests && !job.followup && !job.revisit) {
        job.useCase = { state: 'planning' };
        store.save(job);
        job.useCase = await planUseCase(job.profile, source.files, source.evidence,
          job.need?.mode === 'confirmed' ? job.need.text : undefined, signal);
        signal?.throwIfAborted();
        store.save(job);
      }
      job.trial = runTests
        ? await automatedTrial(store, job, source, health, { signal })
        : { state: 'ungeprüft', scope: 'Source analysis only', log: 'You chose source analysis only. No installation, software test or demo was run.' };
      signal?.throwIfAborted();
      if (job.trial.useCase) {
        job.useCase = job.trial.useCase;
        delete job.trial.useCase;
      } else if (job.useCase?.state === 'planned') {
        job.useCase = { ...job.useCase, state: 'open', error: 'Setup stopped before the examples could run.' };
      }
      await review(store, job, () => assess(job, { ...source.evidence, engineering: job.engineering }, undefined, signal));
    }
  } catch (e) {
    if (maturity && !job.maturity && !signal?.aborted) job.maturity = await maturity;
    job.status = job.environment?.state === 'stopped' ? 'abgebrochen' : 'fehlgeschlagen';
    job.error = e.message;
  }
  if (signal?.aborted) {
    job.status = 'abgebrochen';
    job.cancelled = true;
    job.error = 'Trial cancelled by the requesting client.';
    delete job.assessment;
  }
  job.finished = new Date().toISOString();
  if (['planning', 'planned'].includes(job.useCase?.state))
    job.useCase = { ...job.useCase, state: 'open', error: 'The trial ended before verification finished.' };
  store.save(job, null);
  return job;
}
