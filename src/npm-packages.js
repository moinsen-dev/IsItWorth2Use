import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { run } from './process.js';

// Fetch only content-addressed public registry tarballs. No package code or project npm config runs here.
export function planPackages(lock, runtimeOnly = false) {
  if (![2, 3].includes(lock.lockfileVersion) || !lock.packages)
    throw new Error('The lab requires npm lockfile version 2 or 3.');
  const downloads = new Map();
  for (const [path, entry] of Object.entries(lock.packages)) {
    if (!path || entry.link || entry.inBundle || (runtimeOnly && entry.dev)) continue;
    if (
      !entry.resolved ||
      !/^https:\/\/registry\.npmjs\.org\/(?:@[\w.-]+\/)?[\w.-]+\/-\/[\w.+-]+\.tgz$/.test(entry.resolved) ||
      !/^sha512-[A-Za-z0-9+/]{86}==$/.test(entry.integrity || '')
    )
      throw new Error(
        'The lockfile contains a dependency outside the supported public npm registry.',
      );
    const hex = Buffer.from(entry.integrity.slice(7), 'base64').toString('hex');
    downloads.set(hex, entry.resolved);
    entry.resolved = 'file:/tmp/packages/' + hex + '.tgz';
  }
  if (downloads.size > 600) throw new Error('The lab supports up to 600 npm packages.');
  return downloads;
}

export async function nodeBundle(source) {
  const name = 'package-lock.json';
  if (!source.files.has(name)) return null;
  const dir = dirname(source.archive);
  const object = source.files.get(name);
  if (object.size > 2_000_000) throw new Error('The npm lockfile exceeds the size limit.');
  const raw = await run('git', ['-C', join(dir, 'repo'), 'cat-file', 'blob', object.oid], {
    limit: 2_000_010,
  });
  if (raw.code !== 0 || raw.truncated) throw new Error('Could not read the npm lockfile.');
  return bundlePackages(dir, JSON.parse(raw.stdout));
}

export async function bundlePackages(dir, lock, runtimeOnly = false) {
  const downloads = planPackages(lock, runtimeOnly);
  if (!downloads.size) return null;
  const cache = join(dir, 'packages');
  await mkdir(cache, { recursive: true, mode: 0o700 });
  const pending = [...downloads.entries()].values();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90_000);
  let bytes = 0;
  async function fetchPackages() {
    for (const [hash, url] of pending) {
      const response = await fetch(url, { redirect: 'error', signal: controller.signal });
      if (!response.ok) throw new Error('Could not retrieve npm package (' + response.status + ').');
      const chunks = [];
      for await (const chunk of response.body) {
        bytes += chunk.length;
        if (bytes > 80 * 1024 ** 2) throw new Error('npm packages exceed the download limit (80 MiB).');
        chunks.push(chunk);
      }
      const buf = Buffer.concat(chunks);
      if (createHash('sha512').update(buf).digest('hex') !== hash)
        throw new Error('An npm package checksum differs from the lockfile.');
      await writeFile(join(cache, hash + '.tgz'), buf);
    }
  }
  try {
    await Promise.all(Array.from({ length: 5 }, () => fetchPackages()));
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
  await writeFile(join(dir, 'offline-lock.json'), JSON.stringify(lock));
  const result = await run(
    'tar',
    ['--no-xattrs', '-cf', 'bundle.tar', 'source.tar.gz', 'packages', 'offline-lock.json'],
    {
      cwd: dir,
      env: { ...process.env, COPYFILE_DISABLE: '1' },
    },
  );
  if (result.code !== 0) throw new Error('Could not prepare the npm trial bundle.');
  return { path: join(dir, 'bundle.tar'), count: downloads.size };
}
