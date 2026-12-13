import { repoUrl } from './repository-url.js';
import { breakdown } from '../public/scoring.js';
import { decisionLabel } from '../public/need-options.js';

const normalize = (value) =>
  value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
const key = (url) => repoUrl(url).toLowerCase();

function trialBlock(repo, star) {
  if (star?.private) return 'Only public repositories can be tested.';
  if (star?.dismissed) return 'Dismissed in the idea pool.';
  if (star?.archived) return 'Archived upstream.';
  if (repo?.archived) return repo.archived.reason || 'Archived in the workbench.';
  if (['pass', 'watch'].includes(repo?.need.mode))
    return repo.need.note || decisionLabel(repo) || repo.need.mode;
  return null;
}

export function repositoryContext(url, workspace, stars) {
  const address = key(url);
  const repo = workspace.repositories.find((r) => key(r.url) === address);
  const star = stars.find((r) => key(r.url) === address);
  const blocked = trialBlock(repo, star);
  if (!repo || star?.private) return { url: address, blocked };
  const { id, need, reviewStatus, insight, links } = repo;
  return {
    url: address,
    id,
    blocked,
    need,
    reviewStatus,
    links,
    assessment: insight && { ...insight, score: breakdown(insight) },
    recentTrials: recentTrials(repo, workspace.vmTrials).slice(0, 5),
  };
}

export function recentTrials(repo, vmTrials = []) {
  const vms = vmTrials.filter(vm => vm.repoId === repo.id).map(vm => ({ ...vm, kind: 'vm' }));
  const time = r => r.measurements?.[0]?.testedAt || r.testedAt || r.finished || r.created || '';
  return [...repo.history, ...vms].sort((a, b) => time(b).localeCompare(time(a)));
}

export function searchStars({ query = '', project, limit = 8 }, workspace, rows) {
  const projects = workspace.projects.filter((p) => !p.kajutoStatus || p.kajutoPresent);
  const names = new Map(projects.map((p) => [p.id, p.name]));
  const choices = project
    ? projects.filter((p) => p.id === project || normalize(p.name) === normalize(project))
    : [];
  if (project && choices.length !== 1)
    return {
      message: 'Select a unique project by name or ID.',
      projects: (choices.length
        ? choices
        : projects.filter((p) => normalize(p.name).includes(normalize(project)))
      )
        .slice(0, 10)
        .map(({ id, name }) => ({ id, name })),
      results: [],
    };
  const selected = choices[0];
  const terms = [...new Set(normalize(query).split(' ').filter(Boolean))];
  const saved = new Map(workspace.repositories.map((repo) => [key(repo.url), repo]));
  const hits = [];
  for (const row of rows) {
    if (row.private || row.dismissed) continue;
    const repo = saved.get(key(row.url));
    const matches = row.matches
      .filter((m) => !selected || m.id === selected.id)
      .map((m) => ({ ...m, project: names.get(m.id) }));
    const text = normalize(
      [
        row.name,
        row.description,
        row.language,
        ...row.topics,
        row.content?.intro,
        ...(row.content?.hints || []),
      ].join(' '),
    );
    const matched = terms.filter((word) => text.includes(word));
    if (terms.length && !matched.length) continue;
    if (selected && !terms.length && !matches.length) continue;
    hits.push({
      name: row.name,
      url: row.url,
      description: row.description,
      stars: row.stars,
      pushed: row.pushed,
      topics: row.topics,
      matched,
      matches: matches.slice(0, 5),
      blocked: trialBlock(repo, row),
    });
  }
  hits.sort(
    (a, b) =>
      Number(!!a.blocked) - Number(!!b.blocked) ||
      b.matched.length - a.matched.length ||
      Number(!!b.matches.length) - Number(!!a.matches.length) ||
      b.stars - a.stars,
  );
  return {
    project: selected && { id: selected.id, name: selected.name, description: selected.description },
    total: hits.length,
    results: hits.slice(0, limit),
  };
}
