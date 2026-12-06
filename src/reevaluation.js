import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { checkedReason } from './assess.js';
import { practiceFinding } from './followup.js';
import { applyNeed } from './need.js';
import { decisionLabel, watches } from '../public/need-options.js';
import { breakdown, currentRules } from '../public/scoring.js';

// A GitHub signal can change during a preview. Only the user's decision affects scoring.
export function scoringNeed(need = { mode: 'unknown' }) {
  const { mode, text, project, questionId, reason, since } = need;
  if (mode === 'confirmed')
    return {
      mode,
      text,
      project: project ?? null,
      questionId: questionId ?? null,
      ...(need.testedRunId ? { testedRunId: need.testedRunId, projectId: need.projectId } : {}),
    };
  if (mode === 'watch' || mode === 'pass') return { mode, reason: reason ?? null, since };
  return { mode };
}

// A project suggestion alone is never evidence or consent. Offer a first-class
// project question only when a finished follow-up actually exercised it.
export function testedProjectNeed(job, project) {
  const plan = job.followup;
  if (
    job.example ||
    job.status !== 'fertig' ||
    !project ||
    project.id !== plan?.projectId ||
    !job.profile.projects.some((p) => p.id === project.id) ||
    !plan.question?.trim() ||
    (job.need && job.need.mode !== 'unknown')
  )
    return null;
  let finding;
  if (plan.kind === 'neon-season') finding = practiceFinding(job);
  if (plan.kind === 'evidence' && job.assessment?.followupCheck?.quote) {
    const check = checkedReason(job.assessment.followupCheck, job.trial);
    if (['resolved', 'persists'].includes(check.outcome))
      finding = {
        text: plan.question,
        explanation: check.explanation,
        quote: check.quote,
        outcome: check.outcome,
      };
  }
  if (!finding || finding.text.length > 600) return null;
  return { ...finding, project: project.name, projectId: project.id, testedRunId: job.id };
}

export function scoreAssessment(assessment, need) {
  const result = applyNeed(assessment, need);
  result.scoring = { ...currentRules, need: scoringNeed(need) };
  result.scoring.total = breakdown(result).total;
  return result;
}

function missingEvidence(repo) {
  const { insight, history } = repo;
  if (repo.archived) return 'Archived repositories stay outside the Workbench.';
  if (history.some((run) => ['checkout', 'test', 'auswertung'].includes(run.status)))
    return 'Wait for the running trial to finish.';
  if (!insight) return 'Run a trial to collect evidence for an assessment.';
  if (insight.example) return 'Example report only. Run your own trial to assess this repository.';
  if (repo.need.mode === 'unknown' && repo.testedNeed)
    return (
      'A project trial tested this need for ' +
      repo.testedNeed.project +
      '. Choose “Use tested need” in the Workbench to confirm it first.'
    );
  const source = history.find((run) => run.id === insight.runId);
  if (![source.test, source.scenario].some((state) => ['bestanden', 'fehlgeschlagen'].includes(state)))
    return 'No completed test or scenario. ' + (insight.ratingGap || 'A new trial is needed.');
  const technical = insight.rating || insight.technicalRating;
  if (
    !technical?.evidence?.trim() ||
    ![technical.reliability, technical.setup].every(
      (value) => Number.isInteger(value) && value >= 0 && value <= 5,
    )
  )
    return insight.ratingGap || 'The report has no scored observations to re-evaluate.';
}

export function reviewStatus(repo) {
  if (missingEvidence(repo)) return 'unavailable';
  const { insight } = repo;
  if (
    insight.scoring?.version !== currentRules.version ||
    !isDeepStrictEqual(insight.scoring.weights, currentRules.weights)
  )
    return 'rules';
  return isDeepStrictEqual(insight.scoring.need, scoringNeed(repo.need)) ? 'current' : 'decision';
}

function snapshot({ verdict, rating, technicalRating, ratingGap, scoring }) {
  return {
    verdict,
    rating: rating ?? null,
    technicalRating: technicalRating ?? null,
    ratingGap: ratingGap ?? null,
    scoring: scoring ?? null,
  };
}

function reassess(job, repo) {
  const assessment = snapshot(job.assessment);
  const need = repo.need;
  let reason;
  if (need.mode === 'pass') {
    reason = `You chose “${decisionLabel(repo)}”. ${need.note || 'Your decision takes priority over the trial score.'}`;
  } else if (need.mode === 'watch') {
    reason = `You chose to wait for “${[watches[need.condition], need.keyword].filter(Boolean).join(' · ')}”. Personal scoring is paused.`;
  } else if (need.mode === 'unknown') {
    reason = 'No need is confirmed. A successful trial alone cannot establish personal fit.';
  } else if (
    repo.testedNeed &&
    need.testedRunId === job.id &&
    need.projectId === repo.testedNeed.projectId &&
    need.text === repo.testedNeed.text
  ) {
    const finding = repo.testedNeed;
    if (finding.outcome === 'persists') assessment.verdict = 'Zurückstellen';
    const project = job.followup.kind === 'neon-season' ? 'Neon Coil' : need.project;
    reason = `Confirmed for ${project} · ${finding.text} ${finding.explanation}`;
    assessment.findingQuote = finding.quote;
    if (breakdown(assessment).total === null) {
      applyNeed(assessment, { mode: 'unknown' });
      assessment.ratingGap = 'The trial did not record a task-fit rating for this need.';
      reason += ' ' + assessment.ratingGap;
    }
  } else {
    const check = job.assessment.needCheck;
    const sameNeed =
      job.need?.mode === 'confirmed' && isDeepStrictEqual(scoringNeed(job.need), scoringNeed(need));
    const verified =
      sameNeed &&
      check?.quote &&
      ['resolved', 'persists'].includes(check.outcome) &&
      checkedReason(check, job.trial).outcome === check.outcome;
    if (!verified || breakdown(assessment).total === null) {
      applyNeed(assessment, { mode: 'unknown' });
      reason = !sameNeed
        ? `The saved trial did not assess your current need, “${need.text}”. Run a trial for this need before scoring fit.`
        : `The report lacks a verified finding or complete ratings for “${need.text}”. A new trial is needed.`;
      assessment.ratingGap = reason;
    } else {
      if (check.outcome === 'persists') assessment.verdict = 'Zurückstellen';
      reason = `The trial tested “${need.text}”. ${check.explanation} The log records “${check.quote}”.`;
    }
  }
  return { after: scoreAssessment(assessment, need), reason };
}

export function previewItem(repo, loadRun) {
  const { id, url, insight, reviewStatus: status } = repo;
  const item = { id, url, runId: insight?.runId };
  if (status === 'unavailable') return { ...item, skip: missingEvidence(repo) };
  if (status === 'current')
    return { ...item, skip: 'Already up to date. Your decision and the scoring rules are unchanged.' };
  // Always use the original trial, even after a previous review removed the personal score.
  const job = loadRun(insight.runId);
  const { after, reason } = reassess(job, repo);
  const before = snapshot(insight);
  const change = {
    before,
    after,
    reason,
    related: repo.leagueFinding,
    scope: [
      job.trial.season && 'Practice season',
      job.trial.scenario?.scope || job.trial.scope || job.followup?.question,
    ]
      .filter(Boolean)
      .join(' · '),
    sourceDate: job.created,
    previousReview: repo.reviews.find((review) => review.runId === job.id)?.created,
  };
  const token = createHash('sha256')
    .update(JSON.stringify([id, job, change, repo.reviews[0]?.id]))
    .digest('hex');
  return { ...item, ...change, token };
}
