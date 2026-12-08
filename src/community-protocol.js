import { createPublicKey, verify } from 'node:crypto';
import { z } from 'zod';
import { checkNames } from '../public/community-checks.js';
import { repoUrl } from './repository-url.js';

const name = z
  .string()
  .max(140)
  .refine((value) => {
    try {
      return repoUrl(value) === 'https://github.com/' + value;
    } catch {
      return false;
    }
  });
const number = z.int().positive();
const revision = z.string().regex(/^[0-9a-f]{40}$/);
const release = z.string().regex(/^v?\d{1,6}\.\d{1,6}\.\d{1,6}$/);
const test = z.enum(Object.keys(checkNames));
const check = z.strictObject({
  test,
  version: z.literal(1),
  environment: z.literal('linux-container'),
  result: z.enum(['passed', 'failed', 'blocked']),
  release: release.optional(),
});
export const contribution = z
  .strictObject({
    repoId: number,
    name,
    revision,
    date: z.iso.date(),
    sequence: number,
    checks: z.array(check).max(2),
  })
  .refine(
    (row) =>
      row.checks.every(
        (item) =>
          (item.test === 'nakama-demo') === !!item.release &&
          (!item.test.startsWith('nakama-') || row.name.toLowerCase() === 'heroiclabs/nakama'),
      ) && new Set(row.checks.map((c) => c.test)).size === row.checks.length,
  );
const envelope = z.strictObject({
  data: contribution,
  key: z.string().regex(/^[\w-]{43}$/),
  signature: z.string().regex(/^[\w-]{86}$/),
});
export const listing = z.strictObject({
  total: z.int().nonnegative(),
  entries: z
    .array(
      z.strictObject({
        repoId: number,
        name,
        date: z.iso.date(),
        revision,
        checks: z.array(
          z.strictObject({
            test,
            version: z.literal(1),
            revision,
            release: release.nullable(),
            date: z.iso.date(),
            environment: z.literal('linux-container'),
            passed: z.int().nonnegative(),
            failed: z.int().nonnegative(),
            blocked: z.int().nonnegative(),
          }),
        ),
      }),
    )
    .max(30),
});
export function verifiedEnvelope(input) {
  const { data, key, signature } = envelope.parse(input);
  const publicKey = createPublicKey({ format: 'jwk', key: { kty: 'OKP', crv: 'Ed25519', x: key } });
  if (
    publicKey.export({ format: 'jwk' }).x !== key ||
    !verify(null, Buffer.from(JSON.stringify(data)), publicKey, Buffer.from(signature, 'base64url'))
  )
    throw new Error('Invalid signature.');
  return { data, key };
}

// The pool independently checks anonymously. The lab can inject its own verified GitHub reader.
export async function publicRepo(fullName, signal, request = fetch) {
  name.parse(fullName);
  const res = await request('https://api.github.com/repos/' + fullName, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'IsItWorth2Use-community' },
    signal,
    redirect: 'manual',
  });
  if ([301, 302, 404, 410, 451].includes(res.status)) return null;
  if (!res.ok) throw new Error('GitHub unavailable.');
  const repo = await res.json();
  if (
    repo.private !== false ||
    repo.visibility !== 'public' ||
    repo.full_name?.toLowerCase() !== fullName.toLowerCase() ||
    !number.safeParse(repo.id).success
  )
    return null;
  return { name: name.parse(repo.full_name), repoId: repo.id };
}

// Only checks marked by the local runner can leave the lab. Never infer outcomes from logs.
export function technicalChecks(job) {
  if (job.followup || job.revisit) return [];
  const checks = [];
  for (const trial of [job.trial, job.trial?.scenario]) {
    const id = trial?.standardCheck;
    if (!Object.hasOwn(checkNames, id)) continue;
    const result = { bestanden: 'passed', fehlgeschlagen: 'failed', ungeprüft: 'blocked' }[trial.state];
    if (!result || (id === 'nakama-demo' && !release.safeParse(trial.release).success)) continue;
    checks.push({
      test: id,
      version: 1,
      environment: 'linux-container',
      result,
      ...(id === 'nakama-demo' ? { release: trial.release } : {}),
    });
  }
  return checks;
}
