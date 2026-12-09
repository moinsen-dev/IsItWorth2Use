import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer } from 'node:http';
import { isIP } from 'node:net';
import { publicRepo, verifiedEnvelope } from './community-protocol.js';

const freshness = 60 * 60_000;
const day = () => new Date().toISOString().slice(0, 10);
const assets = new Map([
  ['/', ['pool.html', 'text/html']],
  ['/pool.js', ['pool.js', 'text/javascript']],
  ['/install.js', ['install.js', 'text/javascript']],
  ['/community-list.js', ['community-list.js', 'text/javascript']],
  ['/community-checks.js', ['community-checks.js', 'text/javascript']],
  ['/community.css', ['community.css', 'text/css']],
  ['/home.css', ['home.css', 'text/css']],
  ['/style.css', ['style.css', 'text/css']],
]);

// Never turn the release directory into a file server. Validate the entire release before listening.
function downloads(directory) {
  const files = new Map();
  if (!directory) return files;
  const { version, filename, sha256, installerSha256 } = JSON.parse(readFileSync(resolve(directory, 'release.json')));
  if (!/^\d+\.\d+\.\d+$/.test(version) || filename !== 'isitworth2use-' + version + '.tar.gz')
    throw new Error('Invalid workbench release.');
  for (const [path, name, type, expected] of [
    ['/install.sh', 'install.sh', 'text/plain; charset=utf-8', installerSha256],
    ['/downloads/' + filename, filename, 'application/gzip', sha256],
  ]) {
    const data = readFileSync(resolve(directory, name));
    if (createHash('sha256').update(data).digest('hex') !== expected)
      throw new Error('Incorrect checksum for ' + name);
    files.set(path, { type, data });
  }
  const html = readFileSync(new URL('../public/install.html', import.meta.url), 'utf8')
    .replaceAll('@VERSION@', version).replaceAll('@FILENAME@', filename)
    .replaceAll('@ARCHIVE_SHA@', sha256).replaceAll('@INSTALL_SHA@', installerSha256);
  files.set('/install', { type: 'text/html; charset=utf-8', data: Buffer.from(html) });
  return files;
}

async function readEnvelope(req) {
  if (req.headers['content-type'] !== 'application/json') throw new Error();
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 4096) throw new Error();
    chunks.push(chunk);
  }
  return verifiedEnvelope(JSON.parse(Buffer.concat(chunks).toString()));
}

// This service has no dependency on the personal store, the CLI or the trial runner.
export function createPool(home, { request = fetch, now = Date.now, tunnelHost, releaseDir } = {}) {
  const release = downloads(releaseDir);
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(resolve(home, 'pool.sqlite'));
  const q = (sql) => db.prepare(sql);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS repos (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, revision TEXT NOT NULL, date TEXT NOT NULL,
      verified INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS results (
      repo INTEGER NOT NULL, lab TEXT NOT NULL, revision TEXT NOT NULL, release TEXT NOT NULL,
      test TEXT NOT NULL, version INTEGER NOT NULL, result TEXT NOT NULL, date TEXT NOT NULL, seq INTEGER NOT NULL,
      PRIMARY KEY(repo,lab,revision,release,test,version)
    );`);
  async function visible(name, repoId) {
    const repo = await publicRepo(name, AbortSignal.timeout(8000), request);
    if (repo?.repoId === repoId) return repo.name;
    q('UPDATE repos SET verified=0 WHERE id=? AND lower(name)=lower(?)').run(repoId, name);
    return null;
  }
  async function accept({ data, key }) {
    const { repoId, revision, date, sequence, checks } = data;
    const name = await visible(data.name, repoId);
    if (!name) return false;
    const response = await request('https://api.github.com/repos/' + name + '/commits/' + revision, {
      headers: { Accept: 'application/vnd.github.sha', 'User-Agent': 'IsItWorth2Use-community' },
      redirect: 'manual',
      signal: AbortSignal.timeout(8000),
    });
    if ([404, 422].includes(response.status)) return false;
    if (!response.ok) throw new Error('GitHub unavailable.');
    if ((await response.text()).trim() !== revision) return false;
    db.exec('BEGIN IMMEDIATE');
    try {
      q(`INSERT INTO repos VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
          name=excluded.name, verified=excluded.verified,
          revision=CASE WHEN excluded.date>=date THEN excluded.revision ELSE revision END,
          date=max(date,excluded.date)`).run(repoId, name, revision, date, now());
      for (const item of checks) {
        q(`INSERT INTO results VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET
          result=excluded.result,date=excluded.date,seq=excluded.seq WHERE excluded.seq>seq`).run(
          repoId,
          key,
          revision,
          item.release || '',
          item.test,
          item.version,
          item.result,
          date,
          sequence,
        );
      }
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    return true;
  }
  // Expired visibility is never served. Bound the number of anonymous GitHub lookups per sweep.
  let checking;
  function refresh() {
    if (checking) return checking;
    checking = (async () => {
      const rows = q(
        'SELECT id,name FROM repos WHERE verified>0 AND verified<? ORDER BY verified LIMIT 10',
      ).all(now() - freshness + 300_000);
      for (const row of rows) {
        try {
          if (await visible(row.name, row.id))
            q('UPDATE repos SET verified=? WHERE id=? AND name=? AND verified>0').run(
              now(),
              row.id,
              row.name,
            );
        } catch {
          break;
        }
      }
    })().finally(() => {
      checking = null;
    });
    return checking;
  }
  function list(params) {
    const offset = Math.max(0, Math.min(1_000_000, parseInt(params.get('offset')) || 0));
    const query = (params.get('q') || '').toLowerCase().trim().slice(0, 140);
    const filter = 'verified>0 AND verified>=? AND instr(lower(name),?)>0';
    const args = [now() - freshness, query];
    const total = q('SELECT count(*) AS n FROM repos WHERE ' + filter).get(...args).n;
    const entries = q(`SELECT id AS repoId,name,revision,date FROM repos WHERE ${filter}
        ORDER BY date DESC,name,id LIMIT 30 OFFSET ?`).all(...args, offset);
    for (const row of entries) {
      row.checks = q(`SELECT test,version,revision,NULLIF(release,'') AS release,max(date) AS date,
          'linux-container' AS environment, sum(result='passed') AS passed,
          sum(result='failed') AS failed,sum(result='blocked') AS blocked FROM results
          WHERE repo=? GROUP BY revision,release,test,version ORDER BY date DESC,revision,test`).all(
        row.repoId,
      );
    }
    return { total, entries };
  }
  // Only enable this behind a dedicated Cloudflare Tunnel with no published origin ports.
  const visitors = new Map();
  const clearVisitors = setInterval(() => visitors.clear(), 60_000).unref();
  const server = createServer({ requestTimeout: 15000 }, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-transform');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; img-src 'self' data:",
    );
    const json = (code, value) => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    try {
      const { pathname, searchParams } = new URL(req.url, 'http://localhost');
      if (tunnelHost) {
        if (req.socket.remoteAddress === '127.0.0.1' && pathname === '/health' && req.method === 'GET') {
          q('SELECT id FROM repos LIMIT 1').get();
          return json(200, { ok: true });
        }
        const address = req.headers['cf-connecting-ip'];
        if (req.headers.host !== tunnelHost || !isIP(address)) return json(403, { error: 'Tunnel only.' });
        if (req.headers['x-forwarded-proto'] !== 'https') {
          if (req.method !== 'GET' && req.method !== 'HEAD') return json(403, { error: 'HTTPS required.' });
          const query = searchParams.size ? '?' + searchParams : '';
          res.writeHead(308, { Location: 'https://' + tunnelHost + pathname + query });
          return res.end();
        }
        res.setHeader('Strict-Transport-Security', 'max-age=31536000');
        res.setHeader('Referrer-Policy', 'no-referrer');
        const usage = visitors.get(address) || { reads: 0, writes: 0 };
        if (
          (!visitors.has(address) && visitors.size >= 10000) ||
          (req.method === 'POST' ? ++usage.writes > 6 : ++usage.reads > 120)
        ) {
          res.setHeader('Retry-After', '60');
          return json(429, { error: 'Try again in a minute.' });
        }
        visitors.set(address, usage);
      }
      const read = req.method === 'GET' || req.method === 'HEAD';
      if (read && release.has(pathname)) {
        const { type, data } = release.get(pathname);
        res.writeHead(200, { 'Content-Type': type, 'Content-Length': data.length });
        return res.end(data);
      }
      if (read && assets.has(pathname)) {
        const [file, type] = assets.get(pathname);
        const data = await readFile(new URL('../public/' + file, import.meta.url));
        res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
        return res.end(data);
      }
      if (read && pathname === '/v1/repos') return json(200, list(searchParams));
      if (req.method !== 'POST' || pathname !== '/v1/results') return json(404, { error: 'Not found.' });
      if (req.headers.origin) return json(403, { error: 'Lab submissions only.' });
      const envelope = await readEnvelope(req).catch(() => null);
      if (!envelope || envelope.data.date > day()) return json(400, { error: 'Invalid contribution.' });
      if (!(await accept(envelope))) return json(422, { error: 'Public revision could not be verified.' });
      json(200, { accepted: true });
    } catch {
      json(503, { error: 'Pool temporarily unavailable.' });
    }
  });
  const timer = setInterval(() => void refresh(), 60_000).unref();
  server.on('listening', () => void refresh());
  server.on('close', () => {
    clearInterval(timer);
    clearInterval(clearVisitors);
    db.close();
  });
  return { server, refresh };
}
