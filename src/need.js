import { z } from 'zod';
import { reasons, reconsider, watches } from '../public/need-options.js';

const note = z.string().trim().max(500).default('');
const pass = { reason: z.enum(Object.keys(reasons)), note };
export const preference = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('clear') }).strict(),
  z.object({ mode: z.literal('confirmed'), text: z.string().trim().min(1).max(600) }).strict(),
  z.object({ mode: z.literal('pass'), ...pass }).strict(),
  z.object({ mode: z.literal('archive'), ...pass }).strict(),
  z
    .object({
      mode: z.literal('watch'),
      condition: z.enum(Object.keys(watches)),
      keyword: z.string().trim().max(80).default(''),
    })
    .strict(),
]);

export function preparePreference(input, questions) {
  const rule = preference.parse(input);
  rule.since = new Date().toISOString();
  if (rule.reason) rule.condition = reconsider[rule.reason];
  if (rule.condition === 'need') rule.existing = questions.filter((q) => q.answer === null).map((q) => q.id);
  return rule;
}

const patterns = {
  setup:
    /\b(?:one[- ]click|single[- ]binary|simplif\w* (?:setup|installation|deployment)|docker compose|zero[- ]config|portable build|standalone installer|easier (?:setup|deployment)|quick ?start)\b/i,
  integration:
    /\b(?:add(?:ed|s)?|new|introduc\w*|support(?:s)?|launch\w*)\b.*\b(?:integrations?|adapters?|connectors?|plugins?|webhooks?|bridges?|support)\b|\bintegrat(?:e|es|ed) (?:with )?\w+/i,
  examples: /\b(?:examples?|tutorials?|walkthroughs?|use cases?|sample apps?|demos?)\b/i,
};

function terms(text) {
  const stop = new Set(
    'this that does have with from into open source tool tools project application system which would about ohne eine einer oder kann mein meine dieses werden haben repository'.split(
      ' ',
    ),
  );
  return new Set((text.toLowerCase().match(/[\p{L}\d]{4,}/gu) || []).filter((t) => !stop.has(t)));
}

// A match is an invitation to review evidence. It never confirms a need or starts a trial.
function signal(rule, repo, questions) {
  const { condition, keyword } = rule;
  if (!condition || condition === 'manual') return null;
  if (condition === 'need') {
    const name = repo.url.split('/').at(-1).toLowerCase();
    const topics = terms(
      [
        repo.snapshot?.description,
        ...(repo.snapshot?.topics || []),
        ...(repo.insight?.tags || []),
        repo.insight?.category,
        repo.insight?.summary,
      ].join(' '),
    );
    const question = questions.find((q) => {
      if (q.answer !== null || rule.existing.includes(q.id)) return false;
      const text = q.text.toLowerCase();
      if (keyword) return text.includes(keyword.toLowerCase());
      return (
        text.split(/[^\p{L}\d_.-]+/u).includes(name) ||
        [...terms(text)].filter((t) => topics.has(t)).length >= 2
      );
    });
    return question
      ? {
          title: question.name + ' · ' + question.text,
          projectId: question.projectId,
          questionId: question.id,
        }
      : null;
  }
  const s = repo.snapshot;
  const changes = repo.archived
    ? repo.archiveScan?.snapshot?.evidence || []
    : [...(s?.comparison?.commits || s?.watchCommits || []), ...(s?.releases || [])];
  const match = changes.find((item) => {
    if (!(Date.parse(item.date || item.published) > Date.parse(rule.since))) return false;
    const text = [item.title, item.notes, item.excerpt].filter(Boolean).join(' ');
    if (keyword && !text.toLowerCase().includes(keyword.toLowerCase())) return false;
    return (
      patterns[condition]?.test(text) ||
      (condition === 'integration' &&
        keyword &&
        /\b(?:adds?|introduces?|supports?|connects? to)\b/i.test(text))
    );
  });
  return match ? { title: match.title, url: match.url } : null;
}

export function needFor(repo, saved, questions) {
  const explicit = repo.archived ? repo.archived.result?.rule : saved;
  if (explicit) {
    const { existing, ...shown } = explicit;
    return { ...shown, signal: signal(explicit, repo, questions) };
  }
  if (repo.archived) return { mode: 'archive' };
  const link = repo.links.find((l) => l.questionId && l.answer === null);
  return link
    ? { mode: 'confirmed', text: link.question, project: link.name, questionId: link.questionId }
    : { mode: 'unknown' };
}

export function applyNeed(assessment, need) {
  if (need?.mode === 'confirmed') return assessment;
  const open = !need || need.mode === 'unknown';
  if (assessment.rating) {
    const { reliability, setup, evidence } = assessment.rating;
    assessment.technicalRating = { reliability, setup, evidence };
  }
  assessment.rating = null;
  assessment.verdict = open ? 'Offen' : 'Zurückstellen';
  assessment.ratingGap = open
    ? 'Confirm a problem this tool should solve before scoring personal fit.'
    : 'Your current decision takes precedence over the technical trial.';
  return assessment;
}
