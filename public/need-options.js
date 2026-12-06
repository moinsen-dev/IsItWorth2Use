export const reasons = {
  none: 'No current need',
  solved: 'Already solved',
  complex: 'Too complex',
  workflow: 'Poor workflow fit',
  unclear: 'Purpose unclear',
};

export const watches = {
  need: 'A matching project question',
  setup: 'Simpler deployment',
  integration: 'A new integration',
  examples: 'A new use case or example',
  manual: 'Only when I reconsider',
};

export const reconsider = {
  none: 'need',
  solved: 'manual',
  complex: 'setup',
  workflow: 'integration',
  unclear: 'examples',
};

export const paused = (repo) => !!repo?.archived || ['pass', 'watch'].includes(repo?.need?.mode);
export function decisionLabel(repo) {
  if (repo.archived) return 'Previously discarded';
  const n = repo.need;
  if (n?.mode === 'watch') return 'Watching';
  if (n?.mode === 'pass') return reasons[n.reason];
  if (n?.mode === 'confirmed') return 'Need confirmed';
  return 'Need unconfirmed';
}

export function currentAssessment(repo) {
  const assessed = repo.insight?.scoring?.need;
  return (
    !repo.archived &&
    repo.need?.mode === 'confirmed' &&
    repo.need.text === repo.insight?.needText &&
    (!assessed ||
      (assessed.questionId === (repo.need.questionId ?? null) &&
        assessed.testedRunId === repo.need.testedRunId &&
        assessed.projectId === repo.need.projectId &&
        assessed.project === (repo.need.project ?? null)))
  );
}
