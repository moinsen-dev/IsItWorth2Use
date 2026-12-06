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
  [p.name, p.description, ...(p.questions || []).filter((q) => q.answer == null).map((q) => q.text)].join(
    ' ',
  );
// Cap the vocabulary so a large source tree cannot win by mentioning every topic.
const boilerplate = new Set(
  'android ios linux macos windows web public assets helper components screens index view widget widgets models config configuration sample main docs demo services src css html util utils types spec common dependencies packages modules error script scripts get set add init title text value true false name root load sdk path null context node client request response option options controller repository manager message messages render init model provider layout window props expect typeof import static async style styles state template file example api'.split(
    ' ',
  ),
);
// In long introductions, generic prose and platform names often overlap by accident.
const incidental = new Set(
  'have they their them find found nearby next been want still made easy behind then best also only more most allow allows ready make about after before where while know world full native across just when take well free help build built automatically today even works another better complete platform events locally download check written self hosted from features language available including lets into using simple start install setup create open code example development developer interface reference backend frontend framework tests rust python java javascript typescript kotlin dart swift flutter react docker github browser service support desktop mobile command line release package library plugin program core page version'.split(
    ' ',
  ),
);
// Translate combinations of technical clues into possible uses, shown separately
// from the literal README and identifier extracts in the inbox.
export function contentHints(c) {
  const features = [];
  const evidence = [c.structure, c.symbols, c.packages, ...c.paths].join(' ').replaceAll('_', ' ');
  if (
    /\bwhisper\b/i.test(evidence) &&
    /\b(audio|transcrib\w*|transcript\w*|speech|microphone)\b/i.test(evidence)
  )
    features.push('Speech recognition and audio transcription');
  if (
    /\b(ocr|tesseract)\b/i.test(evidence) &&
    /\b(receipt\w*|pdf|document\w*|scan\w*|image\w*)\b/i.test(evidence)
  )
    features.push('OCR and text extraction from documents');
  if (
    c.paths.some((p) => /\/(?:seo|meta[-_]tags)(?:[./_-]|$)/i.test(p)) &&
    /\b(?:playwright|cypress|puppeteer)\b/.test(c.packages) &&
    /\bpage\b/.test(c.symbols + ' ' + c.structure)
  )
    features.push('Browser tests for landing pages and SEO metadata');
  return features;
}

function starText(r, primaryOnly = false) {
  const name = r.name.split('/')[1];
  const c = r.content;
  if (!c) return [name, r.description, ...r.topics.slice(0, 12)].join(' ');
  const terms = (text, n) =>
    text
      .split(' ')
      .filter((w) => w && !boilerplate.has(w))
      .slice(0, n)
      .join(' ');
  const primary = [
    name,
    ...(c.hints || contentHints(c)),
    r.description?.slice(0, 120),
    c.intro.slice(0, 180),
    ...r.topics.slice(0, 5),
  ];
  if (!primaryOnly) primary.push(terms(c.structure, 12), terms(c.symbols, 9), terms(c.packages, 5));
  return primary.filter(Boolean).join(' ');
}

export async function similarities(home, rows, projects) {
  const python = process.env.LAB_STAR_PYTHON || (existsSync(envPython) ? envPython : 'python3');
  const result = await run(python, [worker, join(home, 'star-embeddings.sqlite')], {
    input: JSON.stringify({
      repos: rows.map((r) => starText(r)),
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
    for (const row of rows) if (row.content) row.content.hints = contentHints(row.content);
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
          rows.map((r) => [
            r.id,
            r.private,
            starText(r),
            r.content?.structure,
            r.content?.symbols,
            r.content?.paths,
          ]),
        ]),
      )
      .digest('hex');
    if (cache?.key !== key) {
      const lexical = projectIndex(projects);
      cache = { key, mode: 'matching', picks: rank(rows, projects, lexical) };
      const entry = cache;
      entry.ready = similarities(home, rows, projects)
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
  async function settled() {
    let result = read();
    while (result.mode === 'matching') {
      await cache.ready;
      result = read();
    }
    return result;
  }
  return { read, settled, mode: () => cache?.mode };
}

export function rank(rows, projects, lexical, scores) {
  const byId = new Map(projects.map((p) => [p.id, p]));
  const names = new Map();
  for (const p of projects) {
    for (const word of p.name.toLowerCase().split(/[^a-z0-9]+/)) {
      if (word.length >= 8 && !boilerplate.has(word) && !incidental.has(word))
        names.set(word, names.has(word) ? null : p.id);
    }
  }
  return rows.map((row, n) => {
    const primary = starText(row, true);
    const overlaps = lexical({ snapshot: { description: primary } });
    const candidates = new Map(overlaps.map((item) => [item.id, item]));
    // A code-only lead needs corroboration across files or in the README.
    if (row.content) {
      const { structure, symbols } = row.content;
      const code = lexical({ snapshot: { description: structure + ' ' + symbols } });
      for (const item of code) {
        const previous = candidates.get(item.id);
        if (
          !previous &&
          !item.matched.some(
            (term) => structure.split(' ').includes(term) && symbols.split(' ').includes(term),
          )
        )
          continue;
        candidates.set(item.id, {
          ...item,
          score: Math.max(item.score, previous?.score || 0),
          matched: [...new Set([...(previous?.matched || []), ...item.matched])],
        });
      }
    }
    for (const [index, similarity] of scores?.[n] || []) {
      const id = projects[index].id;
      candidates.set(id, { ...candidates.get(id), id, similarity });
    }
    // Only trust a name alone for a sampled module. A generic filename such as
    // generator.ts should not connect a database to an image generator.
    const modules = row.content?.paths.flatMap((path) =>
      [...path.matchAll(/(?:^|\/)(?:modules|packages|plugins|apps|features)\/([^/]+)\//gi)].flatMap((m) =>
        m[1].toLowerCase().split(/[^a-z0-9]+/),
      ),
    );
    for (const word of modules || []) {
      const id = names.get(word);
      if (!id) continue;
      const match = candidates.get(id);
      candidates.set(id, {
        ...match,
        id,
        namedModule: true,
        matched: [...new Set([word, ...(match?.matched || [])])],
      });
    }
    return [...candidates.values()]
      .flatMap(({ id, matched = [], score = 0, similarity = 0, namedModule = false }) => {
        const p = byId.get(id);
        if (p.name.toLowerCase() === row.name.split('/')[1].toLowerCase()) return [];
        // A common word alone is a poor reason to recommend a tool. Require agreement
        // between the two signals unless there is a strong match in one of them.
        const strong = matched.length >= 2 && (score >= 6.5 || projects.length < 30);
        const meaningful = matched.filter((term) => !incidental.has(term) && !boilerplate.has(term));
        const phrase =
          row.content &&
          meaningful.some((term, i) => {
            if (!i) return false;
            const pair = meaningful[i - 1] + ' ' + term;
            return primary.toLowerCase().includes(pair) && projectText(p).toLowerCase().includes(pair);
          });
        const relevant = row.content
          ? namedModule ||
            (strong &&
              meaningful.length >= 2 &&
              (!scores || similarity >= 0.39 || phrase || meaningful.length >= 3)) ||
            (meaningful.length && similarity >= 0.55) ||
            similarity >= 0.65
          : (strong && (!scores || similarity >= 0.32 || matched.length >= 3)) ||
            (matched.length && similarity >= 0.45) ||
            similarity >= 0.61;
        if (!relevant) return [];
        const weight =
          similarity +
          (namedModule ? 0.35 : 0) +
          Math.min(score * 0.026, 0.3) +
          (p.kajutoStatus === 'Continue' ? 0.045 : 0);
        return [{ id, matched: matched.slice(0, 4), weight }];
      })
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 3)
      .map(({ id, matched }) => ({ id, matched, ...(row.content && { fromContent: true }) }));
  });
}
