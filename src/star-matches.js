import { homedir } from 'node:os';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { run } from './process.js';
import { projectIndex } from '../public/project-matches.js';

const worker = fileURLToPath(new URL('star-vectors.py', import.meta.url));
const envPython = join(homedir(), '.local/share/logbook/venv/bin/python');
const projectText = (p) =>
  [p.name, p.description, ...p.questions.filter((q) => q.answer == null).map((q) => q.text)].join(' ');
const starText = (r) => [r.name.split('/')[1], r.description, ...r.topics.slice(0, 12)].join(' ');

export async function similarities(home, rows, projects) {
  const python = process.env.LAB_STAR_PYTHON || (existsSync(envPython) ? envPython : 'python3');
  const result = await run(python, [worker, join(home, 'star-embeddings.sqlite')], {
    input: JSON.stringify({
      repos: rows.map(starText),
      projects: projects.map(projectText),
      private: rows.flatMap((row, i) => (row.private ? [i] : [])),
    }),
    timeout: 300000,
    limit: Math.max(50000, rows.length * 480),
  });
  if (result.code !== 0 || result.truncated) throw new Error('Local semantic model unavailable.');
  const rankings = JSON.parse(result.stdout);
  if (rankings.length !== rows.length) throw new Error('Incomplete semantic results.');
  return rankings;
}

// Do not send the portfolio to GitHub or to a cloud model. Cache only against the exact input.
export function createMatcher(store, home) {
  let cache;
  function read() {
    const rows = store.stars.list();
    const space = store.library.workspace();
    const saved = new Map(space.repositories.map((repo) => [repo.url.toLowerCase(), repo]));
    function withEvidence(row, picks) {
      const repo = saved.get(row.url.toLowerCase());
      if (!repo) return { ...row, matches: picks };
      const ranked = [
        ...repo.suggestions.map((s) => ({
          id: s.projectId,
          source: 'Trial evidence',
          reason: s.reason,
          run: s.runId,
        })),
        ...repo.links.map((link) => ({ id: link.projectId, source: 'Linked project' })),
        ...picks,
      ];
      return { ...row, matches: ranked.filter((m, i) => ranked.findIndex((v) => v.id === m.id) === i) };
    }
    const projects = space.projects.filter(
      (p) => (!p.kajutoStatus || p.kajutoPresent) && !['Stopped', 'Frozen'].includes(p.kajutoStatus),
    );
    if (!projects.length || !rows.length)
      return { rows: rows.map((row) => withEvidence(row, [])), mode: 'none' };
    const key = createHash('sha256')
      .update(
        JSON.stringify([
          projects.map((p) => [p.id, p.kajutoStatus, projectText(p)]),
          rows.map((r) => [r.id, r.private, starText(r)]),
        ]),
      )
      .digest('hex');
    if (cache?.key !== key) {
      const lexical = projectIndex(projects);
      cache = { key, mode: 'matching', picks: rank(rows, projects, lexical) };
      const entry = cache;
      void similarities(home, rows, projects)
        .then((scores) => {
          entry.picks = rank(rows, projects, lexical, scores);
          entry.mode = 'semantic';
        })
        .catch(() => {
          entry.mode = 'keywords';
        });
    }
    return { mode: cache.mode, rows: rows.map((row, i) => withEvidence(row, cache.picks[i])) };
  }
  return { read, mode: () => cache?.mode };
}

export function rank(rows, projects, lexical, scores) {
  const byId = new Map(projects.map((p) => [p.id, p]));
  return rows.map((row, n) => {
    const overlaps = lexical({ snapshot: { description: starText(row) } });
    const candidates = new Map(overlaps.map((item) => [item.id, item]));
    for (const [index, similarity] of scores?.[n] || []) {
      const id = projects[index].id;
      candidates.set(id, { ...candidates.get(id), id, similarity });
    }
    return [...candidates.values()]
      .flatMap(({ id, matched = [], score = 0, similarity = 0 }) => {
        const p = byId.get(id);
        if (p.name.toLowerCase() === row.name.split('/')[1].toLowerCase()) return [];
        // A common word alone is a poor reason to recommend a tool. Require agreement
        // between the two signals unless there is a strong match in one of them.
        const strong = matched.length >= 2 && (score >= 6.5 || projects.length < 30);
        const relevant =
          (strong && (!scores || similarity >= 0.32 || matched.length >= 3)) ||
          (matched.length && similarity >= 0.45) ||
          similarity >= 0.61;
        if (!relevant) return [];
        const weight =
          similarity + Math.min(score * 0.026, 0.3) + (p.kajutoStatus === 'Continue' ? 0.045 : 0);
        return [{ id, matched: matched.slice(0, 4), weight }];
      })
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 3)
      .map(({ id, matched }) => ({ id, matched }));
  });
}
