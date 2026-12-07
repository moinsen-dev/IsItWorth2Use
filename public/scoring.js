// Keep unversioned reports on their original scale when the Workbench rules change.
const originalWeights = { task: 50, reliability: 25, setup: 25 };
export const currentRules = { version: 2, weights: { task: 50, reliability: 25, setup: 25 } };
const labels = { task: 'Task fit', reliability: 'Reliability', setup: 'Ease of setup' };

export function breakdown(assessment) {
  const weights = assessment?.scoring?.weights ?? (assessment ? originalWeights : currentRules.weights);
  const criteria = Object.entries(labels).map(([key, label]) => ({ key, label, weight: weights[key] }));
  const rating = assessment?.rating;
  const complete = criteria.every(
    ({ key }) => Number.isInteger(rating?.[key]) && rating[key] >= 0 && rating[key] <= 5,
  );
  const total = complete
    ? (assessment.scoring?.total ??
      criteria.reduce((sum, { key, weight }) => sum + (rating[key] * weight) / 5, 0))
    : null;
  return { criteria, total };
}

export function rulesLabel(scoring) {
  return scoring?.version ? 'Rules v' + scoring.version : 'Unversioned rules';
}

// Compare only current assessments tied to the very same replay, project and rule set.
export function practiceComparison(repositories) {
  const rows = [];
  for (const repo of repositories) {
    if (!repo.practice || repo.archived || repo.reviewStatus !== 'current' || repo.need.mode !== 'confirmed')
      continue;
    const source = repo.history.find((run) => run.id === repo.insight?.runId);
    if (
      !source ||
      source.example ||
      source.status !== 'fertig' ||
      source.test !== 'bestanden' ||
      source.followupProjectId !== repo.need.projectId
    )
      continue;
    const { criteria, total } = breakdown(repo.insight);
    if (total === null) continue;
    const reference =
      source.followupKind === 'neon-season' && source.seasonOutcome === 'match'
        ? source.id
        : source.practiceReference;
    if (!reference) continue;
    const parts = criteria.map(({ key, label, weight }) => ({
      label,
      weight,
      points: (repo.insight.rating[key] * weight) / 5,
    }));
    rows.push({ repo, source, reference, total, parts });
  }
  const anchor = rows.find((row) => row.source.id === row.reference);
  if (!anchor) return [];
  const group = rows.filter(
    (row) =>
      row.reference === anchor.reference && row.source.followupProjectId === anchor.source.followupProjectId,
  );
  return group.length > 1 ? group.sort((a, b) => b.total - a.total) : [];
}
