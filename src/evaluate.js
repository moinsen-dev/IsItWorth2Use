import { join } from 'node:path';
import { checkout } from './checkout.js';
import { tryRepository } from './trial.js';
import { assess } from './assess.js';

export async function evaluate(store, home, job) {
  try {
    const source = await checkout(job.url, join(home, 'proben', job.id));
    job.commit = source.evidence.commit;
    job.files = source.evidence.files;
    job.documents = [...Object.keys(source.evidence.docs), ...Object.keys(source.evidence.excerpts)];
    job.status = 'test';
    store.save(job);
    job.trial = await tryRepository(source, job.id, job.revisit);
    job.status = 'auswertung';
    store.save(job);
    try {
      job.assessment = await assess(job, source.evidence);
      job.status = 'fertig';
    } catch (e) {
      job.status = 'teilweise';
      job.error =
        e instanceof SyntaxError || e.name === 'ZodError'
          ? 'Die KI-Antwort entspricht nicht dem Berichtsformat.'
          : e.message;
    }
  } catch (e) {
    job.status = 'fehlgeschlagen';
    job.error = e.message;
  }
  job.finished = new Date().toISOString();
  store.save(job, null);
  return job;
}
