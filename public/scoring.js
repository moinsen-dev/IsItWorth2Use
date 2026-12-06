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
