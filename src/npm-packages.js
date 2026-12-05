import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { run } from './process.js';

// Fetch only content-addressed public registry tarballs. No package code or project npm config runs here.
export function planPackages(lock, runtimeOnly = false) {
  if (![2, 3].includes(lock.lockfileVersion) || !lock.packages)
    throw new Error('Das Prüflabor benötigt ein npm-Lockfile der Version 2 oder 3.');
  const downloads = new Map();
  for (const [path, entry] of Object.entries(lock.packages)) {
    if (!path || entry.link || entry.inBundle || (runtimeOnly && entry.dev)) continue;
    if (
      !entry.resolved ||
      !/^https:\/\/registry\.npmjs\.org\/(?:@[\w.-]+\/)?[\w.-]+\/-\/[\w.+-]+\.tgz$/.test(entry.resolved) ||
      !/^sha512-[A-Za-z0-9+/]{86}==$/.test(entry.integrity || '')
    )
      throw new Error(
        'Das Lockfile enthält eine Abhängigkeit außerhalb der unterstützten öffentlichen npm-Pakete.',
      );
    const hex = Buffer.from(entry.integrity.slice(7), 'base64').toString('hex');
    downloads.set(hex, entry.resolved);
    entry.resolved = 'file:/tmp/packages/' + hex + '.tgz';
  }
  if (downloads.size > 600) throw new Error('Mehr als 600 npm-Pakete überschreiten das Laborlimit.');
  return downloads;
}

export async function nodeBundle(source) {
  const name = 'package-lock.json';
  if (!source.files.has(name)) return null;
  const dir = dirname(source.archive);
  const object = source.files.get(name);
  if (object.size > 2_000_000) throw new Error('npm-Lockfile zu groß.');
  const raw = await run('git', ['-C', join(dir, 'repo'), 'cat-file', 'blob', object.oid], {
    limit: 2_000_010,
  });
  if (raw.code !== 0 || raw.truncated) throw new Error('npm-Lockfile konnte nicht gelesen werden.');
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
      if (!response.ok) throw new Error('npm-Paket nicht abrufbar (' + response.status + ').');
      const chunks = [];
      for await (const chunk of response.body) {
        bytes += chunk.length;
        if (bytes > 80 * 1024 ** 2) throw new Error('npm-Pakete überschreiten das Downloadlimit (80 MiB).');
        chunks.push(chunk);
      }
      const buf = Buffer.concat(chunks);
      if (createHash('sha512').update(buf).digest('hex') !== hash)
        throw new Error('Prüfsumme eines npm-Pakets weicht vom Lockfile ab.');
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
  if (result.code !== 0) throw new Error('npm-Prüfpaket konnte nicht erstellt werden.');
  return { path: join(dir, 'bundle.tar'), count: downloads.size };
}
