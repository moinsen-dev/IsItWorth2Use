import { githubAccess } from './github-access.js';
import { createPrivateKey, generateKeyPairSync, sign } from 'node:crypto';
import { atomic } from './library.js';
import { contribution, listing, publicRepo, technicalChecks } from './community-protocol.js';

export const localPool = 'http://127.0.0.1:4383';
export const publicPool = 'https://isitworth2use.moinsen.dev';

function poolOrigin(value) {
  const url = new URL(value);
  if (
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    !(
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))
    )
  )
    throw new Error('COMMUNITY_URL must be an HTTPS origin or a loopback HTTP address.');
  return url.origin;
}

// A consent record is bound to the exact destination. A change of host must never reroute an outbox.
export function communityStore(db, endpoint = process.env.COMMUNITY_URL || publicPool) {
  const origin = poolOrigin(endpoint);
  const q = (sql) => db.prepare(sql);
  db.exec(`CREATE TABLE IF NOT EXISTS community_mode (id INTEGER PRIMARY KEY CHECK(id=1), origin TEXT);
    CREATE TABLE IF NOT EXISTS community_keys (
      origin TEXT, repo INTEGER, private_key TEXT NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY(origin,repo)
    );
    CREATE TABLE IF NOT EXISTS community_trials (
      run TEXT PRIMARY KEY REFERENCES runs(id), origin TEXT NOT NULL, state TEXT NOT NULL,
      envelope TEXT, reason TEXT
    );`);
  const enabled = () => q('SELECT origin FROM community_mode WHERE id=1').get()?.origin === origin;
  const pending = () =>
    q("SELECT count(*) AS n FROM community_trials WHERE origin=? AND state='pending'").get(origin).n;
  const status = () => ({
    origin,
    enabled: enabled(),
    pending: pending(),
    local: ['localhost', '127.0.0.1'].includes(new URL(origin).hostname),
    shared: q("SELECT count(*) AS n FROM community_trials WHERE origin=? AND state='shared'").get(origin).n,
  });
  const set = (run, state, reason = null) =>
    q("UPDATE community_trials SET state=?,reason=? WHERE run=? AND origin=? AND state='pending'").run(
      state,
      reason,
      run,
      origin,
    );
  return {
    origin,
    status,
    enabled,
    set,
    configure(input) {
      if (typeof input?.enabled !== 'boolean' || input.origin !== origin)
        throw new Error('Check the current community destination in Settings.');
      atomic(db, () => {
        q('INSERT OR REPLACE INTO community_mode VALUES(1,?)').run(input.enabled ? origin : null);
        q(`UPDATE community_trials SET
            state=CASE WHEN envelope IS NULL THEN 'local' ELSE 'unconfirmed' END,
            reason=CASE WHEN envelope IS NULL THEN 'Sharing turned off or destination changed.'
              ELSE 'Retries stopped. A previous transfer may have reached the pool.' END
            WHERE state IN ('running','pending') AND (?=0 OR origin<>?)`).run(Number(input.enabled), origin);
      });
      return status();
    },
    begin(job) {
      if (enabled() && !job.example && (!job.followup || job.followup.kind === 'evidence'))
        q("INSERT INTO community_trials(run,origin,state) VALUES(?,?,'running')").run(job.id, origin);
    },
    finish(job) {
      if (!enabled()) return;
      const eligible =
        ['fertig', 'teilweise'].includes(job.status) &&
        job.finished &&
        job.trial &&
        /^[a-f0-9]{40}$/.test(job.commit) &&
        !job.cancelled &&
        !job.example &&
        !q("SELECT 1 FROM github_stars WHERE data ->> 'private'=1 AND lower(data ->> 'url')=lower(?)").get(
          job.url,
        );
      q(`UPDATE community_trials SET state=?,reason=? WHERE origin=? AND run=? AND state='running'`).run(
        eligible ? 'pending' : 'local',
        eligible ? null : 'No eligible public checkout.',
        origin,
        job.id,
      );
    },
    receipt(run) {
      const row = q('SELECT state,reason,envelope,origin FROM community_trials WHERE run=?').get(run);
      if (!row) return { state: 'local' };
      const { state, reason, envelope, origin } = row;
      return { state, reason, origin, data: envelope && JSON.parse(envelope).data };
    },
    queue() {
      if (!enabled()) return [];
      return q("SELECT run FROM community_trials WHERE origin=? AND state='pending' ORDER BY rowid").all(
        origin,
      );
    },
    prepare(job, repo) {
      return atomic(db, () => {
        const row = q(
          "SELECT envelope FROM community_trials WHERE run=? AND origin=? AND state='pending'",
        ).get(job.id, origin);
        if (!row || !enabled()) return null;
        if (row.envelope) {
          const previous = JSON.parse(row.envelope);
          return previous.data.repoId === repo.repoId ? previous : null;
        }
        let stored = q('SELECT private_key,seq FROM community_keys WHERE origin=? AND repo=?').get(
          origin,
          repo.repoId,
        );
        if (!stored) {
          const pair = generateKeyPairSync('ed25519');
          stored = { private_key: JSON.stringify(pair.privateKey.export({ format: 'jwk' })), seq: 0 };
        }
        const data = contribution.parse({
          name: repo.name,
          repoId: repo.repoId,
          revision: job.commit,
          date: job.finished.slice(0, 10),
          sequence: stored.seq + 1,
          checks: technicalChecks(job),
        });
        const key = JSON.parse(stored.private_key);
        const signature = sign(
          null,
          Buffer.from(JSON.stringify(data)),
          createPrivateKey({ key, format: 'jwk' }),
        );
        const envelope = { data, key: key.x, signature: signature.toString('base64url') };
        q('INSERT OR REPLACE INTO community_keys VALUES(?,?,?,?)').run(
          origin,
          repo.repoId,
          stored.private_key,
          data.sequence,
        );
        q('UPDATE community_trials SET envelope=? WHERE run=?').run(JSON.stringify(envelope), job.id);
        return envelope;
      });
    },
  };
}

export function communityClient(store, { request = fetch, verify, command } = {}) {
  verify ??= (name, signal) => publicRepo(name, signal, githubAccess(store.stars, command).request);
  const outbox = store.community;
  let active,
    controller,
    again = false;
  async function send(run, signal) {
    const job = store.get(run);
    if (!job.maturity?.publicId)
      return outbox.set(run, 'local', 'Public visibility was not confirmed at checkout.');
    const repo = await verify(
      new URL(job.url).pathname.slice(1),
      AbortSignal.any([signal, AbortSignal.timeout(store.stars?.connection() ? 50_000 : 8500)]),
    );
    if (signal.aborted || !outbox.enabled()) return;
    if (!repo || repo.repoId !== job.maturity.publicId) {
      outbox.set(run, 'local', 'Public repository identity could not be confirmed.');
      return;
    }
    const envelope = outbox.prepare(job, repo);
    if (!envelope) return outbox.set(run, 'local', 'Repository identity changed.');
    const response = await request(outbox.origin + '/v1/results', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(envelope),
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
    });
    if ([400, 422].includes(response.status))
      return outbox.set(run, 'local', 'The pool could not verify this submission.');
    if (!response.ok || (await response.json()).accepted !== true) throw new Error('Pool unavailable.');
    outbox.set(run, 'shared');
  }
  function flush() {
    if (active) {
      again = true;
      return active;
    }
    controller = new AbortController();
    const { signal } = controller;
    active = (async () => {
      do {
        again = false;
        for (const { run } of outbox.queue()) {
          if (signal.aborted) break;
          try {
            await send(run, signal);
          } catch {
            if (!signal.aborted)
              outbox.set(run, 'pending', 'Waiting for GitHub or the pool. Retrying automatically.');
          }
        }
      } while (again && !signal.aborted);
    })().finally(() => {
      active = null;
    });
    return active;
  }
  return {
    flush,
    configure(input) {
      const status = outbox.configure(input);
      if (!status.enabled) controller?.abort();
      return status;
    },
    async list(params) {
      const query = new URLSearchParams({
        q: (params.get('q') || '').slice(0, 140),
        offset: String(parseInt(params.get('offset')) || 0),
      });
      try {
        const response = await request(outbox.origin + '/v1/repos?' + query, {
          redirect: 'error',
          signal: AbortSignal.timeout(8500),
        });
        if (response.ok) return listing.parse(await response.json());
      } catch {}
      throw new Error('Community pool unavailable. Your local workspace is still available.');
    },
  };
}
