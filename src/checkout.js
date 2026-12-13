import { inspectEngineering, isTest } from './engineering.js';
import { readmeFacts, readmeFormat } from './readme.js';
import { mkdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { run } from './process.js';

const gitEnv = {
  PATH: process.env.PATH,
  LC_ALL: 'C',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_ATTR_NOSYSTEM: '1',
  GIT_TERMINAL_PROMPT: '0',
  GIT_ALLOW_PROTOCOL: 'https',
  GIT_LFS_SKIP_SMUDGE: '1',
};

const readmeName = /^readme(?:\.(?:md|rst|txt))?$/i;

// Older reports kept the names of sampled documents. Recover facts only from the recorded Git object.
export async function savedReadme(home, job) {
  const path = job.documents?.find((name) => readmeName.test(name));
  if (!path || !/^[a-f\d-]{36}$/i.test(job.id) || !/^[a-f\d]{40}$/i.test(job.commit)) return null;
  const result = await run('git', [
    '--no-replace-objects', '--git-dir', join(home, 'proben', job.id, 'repo', '.git'),
    'cat-file', 'blob', job.commit + ':' + path,
  ], { env: gitEnv, timeout: 3000, limit: 360_000 });
  return result.code === 0 && !result.timedOut && !result.truncated
    ? { format: readmeFormat, path, ...readmeFacts(result.stdout) } : null;
}

export async function checkout(url, dir, signal) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const git = async (args, opts = {}) => {
    signal?.throwIfAborted();
    const res = await run(
      'git',
      ['-c', 'core.hooksPath=/dev/null', '-c', 'http.followRedirects=false', ...args],
      { cwd: dir, env: gitEnv, signal, ...opts },
    );
    if (res.code !== 0 || res.timedOut || res.truncated)
      throw new Error(
        res.timedOut
          ? 'Git checkout timed out.'
          : res.truncated
            ? 'Git output exceeds the lab limit.'
            : res.stderr.slice(-800),
      );
    return res.stdout;
  };
  await git(
    ['clone', '--depth=1', '--single-branch', '--no-tags', '--no-checkout', '--template=', '--', url, 'repo'],
    { timeout: 180_000 },
  );
  const inRepo = (args) => ['-C', 'repo', ...args];
  const commit = (await git(inRepo(['rev-parse', 'HEAD']))).trim();
  const tree = await git(inRepo(['ls-tree', '-rlz', commit]), { limit: 6_000_000 });
  const files = new Map();
  let total = 0;
  for (const line of tree.split('\0')) {
    const m = /^(100(?:644|755)) blob ([a-f\d]+)\s+(\d+)\t([\s\S]+)$/.exec(line);
    if (m) {
      total += Number(m[3]);
      files.set(m[4], { oid: m[2], size: Number(m[3]) });
    }
  }
  if (total > 400 * 1024 ** 2 || files.size > 40_000)
    throw new Error('Checkout exceeds the lab limit (400 MiB or 40,000 files).');
  await git(inRepo(['checkout', '--quiet', '--detach', commit]));
  const archive = join(dir, 'source.tar.gz');
  await git(inRepo(['archive', '--format=tar.gz', '--output', archive, commit]));
  const top = [...files.keys()].filter((p) => !p.includes('/'));
  const docs = {};
  let readme = null;
  for (const name of top
    .filter((p) =>
      /^(README(?:\.md|\.rst|\.txt)?|LICENSE(?:\.md|\.txt)?|pyproject\.toml|package\.json|Cargo\.toml|go\.mod)$/i.test(
        p,
      ),
    )
    .slice(0, 12)) {
    const { oid, size } = files.get(name);
    if (size > 350_000) continue;
    const content = await git(inRepo(['cat-file', 'blob', oid]), { limit: 360_000 });
    if (!readme && readmeName.test(name)) readme = { format: readmeFormat, path: name, ...readmeFacts(content) };
    if (name === 'package.json') {
      try {
        const { name: packageName, description, scripts, engines, main, bin, type } = JSON.parse(content);
        docs[name] = JSON.stringify({
          name: packageName,
          description,
          scripts: { test: scripts?.test, demo: scripts?.demo, example: scripts?.example },
          engines, main, bin, type,
        });
        continue;
      } catch {
        /* Preserve malformed manifests as evidence. */
      }
    }
    docs[name] = content.slice(0, 9000);
  }
  const tests = [...files.keys()].filter(isTest);
  const engineering = await inspectEngineering(files, async (path) => {
    const f = files.get(path);
    if (!f || f.size > 3_000_000) return null;
    return git(inRepo(['cat-file', 'blob', f.oid]), { limit: 3_100_000 });
  });
  const entrypoints = [...files.keys()]
    .filter(
      (path) =>
        !/(^|\/)(vendor|node_modules|dist|build|fixtures)\//.test(path) &&
        /(^|\/)(main|index|cli|app|lib)\.(py|[cm]?[jt]s|go|rs)$/.test(path),
    )
    .sort((a, b) => a.length - b.length);
  const excerpts = {};
  const codeSamples = [
    ...entrypoints.slice(0, 3),
    ...tests.filter((path) => /\.(py|[cm]?[jt]s|go|rs)$/.test(path)).slice(0, 2),
  ];
  for (const path of codeSamples) {
    const { oid, size } = files.get(path);
    if (size > 180_000) continue;
    const content = await git(inRepo(['cat-file', 'blob', oid]), { limit: 190_000 });
    excerpts[path] = content.slice(0, 4200);
  }
  return {
    archive,
    files,
    readme,
    evidence: {
      engineering,
      commit,
      files: files.size,
      archiveBytes: (await stat(archive)).size,
      top: top.slice(0, 50),
      docs,
      excerpts,
      tests: tests.slice(0, 80),
    },
  };
}
