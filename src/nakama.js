import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { run } from './process.js';

export function nakamaImage(tag) {
  const version = /^v?(\d+\.\d+\.\d+)$/.exec(tag || '')?.[1];
  return version ? 'registry.heroiclabs.com/heroiclabs/nakama:' + version : null;
}
const postgres = 'postgres:17-alpine',
  client = 'itisworth2use-runner:1';
export async function nakamaDemo(id, tag) {
  const image = nakamaImage(tag);
  if (!image)
    return {
      scope: 'Nakama · Release-Funktionsprobe',
      state: 'ungeprüft',
      log: 'Kein prüfbarer stabiler Release ermittelt.',
    };
  const name = 'worth-demo-' + id,
    db = name + '-db',
    server = name + '-game',
    net = name + '-net';
  const docker = (args, options = {}) =>
    run(
      'docker',
      [...(process.env.LAB_DOCKER_CONTEXT ? ['--context', process.env.LAB_DOCKER_CONTEXT] : []), ...args],
      { timeout: 25000, ...options },
    );
  const base = {
    scope: 'Nakama ' + image.split(':').pop() + ' · Zwei Spieler, Rangliste und Echtzeitpartie',
    release: tag,
    command:
      'Geräteanmeldung → Rangliste vergleichen → Konsole öffnen → Spielnachrichten in beide Richtungen',
    image,
  };
  const owned = [];
  let network = false,
    executed = false;
  const started = Date.now();
  const password = randomBytes(16).toString('hex'),
    key = randomBytes(16).toString('hex');
  async function must(args, options) {
    const result = await docker(args, options);
    if (result.code !== 0)
      throw new Error(
        [result.stdout, result.stderr].filter(Boolean).join('\n').trim().slice(-1800) ||
          'Docker-Prozess fehlgeschlagen.',
      );
    return result.stdout.trim();
  }
  async function ready(check) {
    for (let i = 0; i < 24; i++) {
      if ((await docker(check)).code === 0) return;
      await delay(500);
    }
    throw new Error('Dienst wurde im Zeitlimit nicht bereit.');
  }
  try {
    for (const ref of [image, postgres, client]) {
      const digest = await must(['image', 'inspect', '--format', '{{.Id}}', ref]);
      if (ref === image) base.imageId = digest;
    }
    await must(['network', 'create', '--internal', net]);
    network = true;
    const restricted = [
      '--network',
      net,
      '--pull=never',
      '--cap-drop=ALL',
      '--security-opt=no-new-privileges',
      '--pids-limit=120',
      '--cpus=1',
      '--memory=400m',
      '--read-only',
      '--tmpfs',
      '/tmp:rw,nosuid,nodev,size=64m,mode=1777',
    ];
    await must([
      'run',
      '-d',
      '--name',
      db,
      ...restricted,
      '--user',
      'postgres',
      '--tmpfs',
      '/var/lib/postgresql/data:rw,nosuid,nodev,size=192m,uid=70,gid=70,mode=0700',
      '--tmpfs',
      '/var/run/postgresql:rw,nosuid,nodev,size=2m,uid=70,gid=70',
      '-e',
      'POSTGRES_DB=nakama',
      '-e',
      'POSTGRES_PASSWORD=' + password,
      postgres,
    ]);
    owned.push(db);
    await ready(['exec', db, 'pg_isready', '-U', 'postgres', '-d', 'nakama']);
    const init =
      'mkdir -p /tmp/modules && printf "%s\\n" \'local nk=require("nakama"); nk.leaderboard_create("lab_scores",false,"desc","best")\' > /tmp/modules/lab.lua && /nakama/nakama migrate up --database.address "$DB" && exec /nakama/nakama --database.address "$DB" --runtime.path /tmp/modules --socket.server_key "$KEY"';
    await must([
      'run',
      '-d',
      '--name',
      server,
      ...restricted,
      '--user',
      '65534:65534',
      '-e',
      'DB=postgres:' + password + '@' + db + ':5432/nakama',
      '-e',
      'KEY=' + key,
      '--entrypoint',
      '/bin/sh',
      image,
      '-ec',
      init,
    ]);
    owned.push(server);
    await ready(['exec', server, '/nakama/nakama', 'healthcheck']);
    const setupSeconds = (Date.now() - started) / 1000;
    const script = await readFile(new URL('../runner/nakama-demo.mjs', import.meta.url), 'utf8');
    executed = true;
    const log = await must(
      [
        'run',
        '--rm',
        '-i',
        '--name',
        name + '-client',
        ...restricted,
        '--user',
        '65534:65534',
        '-e',
        'NAKAMA_CLIENT_KEY=' + key,
        '-e',
        'NAKAMA_HOST=' + server,
        '--entrypoint',
        'node',
        client,
        '--input-type=module',
        '-',
      ],
      { input: script },
    );
    return {
      ...base,
      state: 'bestanden',
      seconds: (Date.now() - started) / 1000,
      log:
        'Fresh PostgreSQL database, schema migration and Nakama health check completed in ' +
        setupSeconds.toFixed(1) +
        ' s.\n' +
        log,
    };
  } catch (error) {
    return {
      ...base,
      state: executed ? 'fehlgeschlagen' : 'ungeprüft',
      log: error.message.replaceAll(password, '[redacted]').replaceAll(key, '[redacted]'),
    };
  } finally {
    if (executed) await docker(['rm', '-f', name + '-client']);
    for (const container of owned.reverse()) await docker(['rm', '-fv', container]);
    if (network) await docker(['network', 'rm', net]);
  }
}
