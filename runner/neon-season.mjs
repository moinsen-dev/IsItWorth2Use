// Runs only in the isolated lab next to the selected, committed game sources.
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@colyseus/sdk';
import { startNeonCoilServer } from './server.mjs';
import { DominionRoom } from './src/multiplayer/dominion-room.js';
import { createDominionMultiplayerClient } from './src/multiplayer/dominion-client.js';

const backend = 'http://' + process.env.NAKAMA_HOST + ':7350';
async function json(url, options = {}) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(6000) });
  assert(res.ok, 'HTTP ' + res.status + ' on ' + new URL(url).pathname);
  return res.json();
}
function post(url, body, authorization) {
  return json(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(authorization ? { Authorization: authorization } : {}),
    },
    body: JSON.stringify(body),
  });
}
async function rpc(value) {
  return post(
    backend +
      '/v2/rpc/neon_practice_result?unwrap=true&http_key=' +
      encodeURIComponent(process.env.LAB_RPC_KEY),
    value,
  );
}

// Capture the server's own finish event before the room broadcasts it to either client.
let serverResult;
const broadcast = DominionRoom.prototype.broadcastEvents;
DominionRoom.prototype.broadcastEvents = function (events) {
  const finish = events.find((e) => e.type === 'match-ended');
  if (finish) serverResult = { room: this.roomId, scores: [...finish.scores], tick: finish.tick };
  return broadcast.call(this, events);
};
// Run all original fixed simulation steps. Only the time between ticks is shortened.
const schedule = DominionRoom.prototype.setSimulationInterval;
DominionRoom.prototype.setSimulationInterval = function (callback, ms) {
  return schedule.call(
    this,
    () => {
      for (let i = 0; i < 6; i++) callback(ms);
    },
    ms,
  );
};

const server = await startNeonCoilServer({ port: 0 });
const endpoint = 'http://127.0.0.1:' + server.transport.server.address().port;
const names = ['Alpha', 'Beta'];
const gameEnds = [];
const clients = names.map((name, i) =>
  createDominionMultiplayerClient({
    ClientClass: Client,
    endpoint,
    onEvent: (e) => {
      if (e.type === 'match-ended') gameEnds[i] = e;
    },
  }),
);
try {
  const league = await json(endpoint + '/api/league/catalog');
  const season = league.currentSeasonId;
  assert(season);
  const { board } = await rpc({ season });
  const basic = 'Basic ' + Buffer.from(process.env.NAKAMA_CLIENT_KEY + ':').toString('base64');
  const sessions = await Promise.all(
    names.map((name) =>
      post(
        backend + '/v2/account/authenticate/device?create=true&username=' + name,
        { id: 'neon-season-client-' + name },
        basic,
      ),
    ),
  );
  const auth = sessions.map((s) => 'Bearer ' + s.token);
  const ids = await Promise.all(
    auth.map(
      async (token) => (await json(backend + '/v2/account', { headers: { Authorization: token } })).user.id,
    ),
  );
  assert.notEqual(ids[0], ids[1]);
  const standings = async (token) =>
    (
      await json(backend + '/v2/leaderboard/' + encodeURIComponent(board) + '?limit=10', {
        headers: { Authorization: token },
      })
    ).records || [];
  const initial = await Promise.all(auth.map(standings));
  assert.deepEqual(initial, [[], []]);
  await clients[0].connect({ name: names[0] });
  await clients[1].connect({ name: names[1] });
  assert(clients[0].roomId && clients[0].roomId === clients[1].roomId);
  const deadline = Date.now() + 150000;
  let frames = 0;
  while (!(serverResult && gameEnds[0] && gameEnds[1])) {
    assert(Date.now() < deadline, 'No complete match observed by both clients before timeout');
    clients.forEach((c, i) =>
      c.sendInput({
        left: i === 0 && frames % 12 < 4,
        right: i === 1 && frames % 10 < 6,
        accelerate: frames % 8 < 3,
      }),
    );
    frames++;
    await delay(100);
  }
  assert.notEqual(clients[0].localPlayerId, clients[1].localPlayerId);
  assert.equal(clients[0].roomId, serverResult.room);
  for (const end of gameEnds) {
    assert.deepEqual(end.scores, serverResult.scores);
    assert.equal(end.tick, serverResult.tick);
  }
  const status = await json(endpoint + '/api/statistics');
  assert.equal(status.gamesPlayed, 1);
  // One practice participation point plus actual round points. This board never changes official ratings.
  const players = clients.map((c, i) => {
    const points = serverResult.scores[c.localPlayerId];
    assert(Number.isInteger(points) && points >= 0);
    return { owner: ids[i], name: names[i], score: 1 + points };
  });
  await rpc({ season, match_id: serverResult.room, players });
  const reads = await Promise.all(auth.map(standings));
  function comparable(rows) {
    return rows.map((r) => ({
      rank: Number(r.rank),
      owner: r.owner_id,
      name: r.username,
      score: Number(r.score || 0),
      metadata: typeof r.metadata === 'string' ? JSON.parse(r.metadata) : r.metadata,
    }));
  }
  const [a, b] = reads.map(comparable);
  const expected =
    a.length === 2 &&
    isDeepStrictEqual(
      a.map((r) => r.rank),
      [1, 2],
    ) &&
    a[0].score >= a[1].score &&
    isDeepStrictEqual(a.map((r) => r.owner).sort(), [...ids].sort()) &&
    a.every((row) => {
      const player = players.find((p) => p.owner === row.owner);
      return (
        player &&
        row.name === player.name &&
        row.score === player.score &&
        row.metadata?.match_id === serverResult.room &&
        row.metadata?.season === season
      );
    });
  const outcome = !isDeepStrictEqual(a, b) ? 'different' : expected ? 'match' : 'unexpected';
  const officialUrl =
    endpoint +
    '/api/league/leaderboards/dominion-control?regionId=world&seasonId=' +
    encodeURIComponent(season);
  const official = await Promise.all(clients.map(() => json(officialUrl)));
  assert(official.every((r) => r.seasonId === season && Array.isArray(r.rows)));
  const leagueStatus = await json(endpoint + '/api/league/status');
  console.log(
    'Both Neon Coil clients and the original server observed the same match finish. Independent Nakama reads checked for season, match, owners, ranks and points: ' +
      outcome +
      '.',
  );
  console.log(
    'SEASON_RESULT ' +
      JSON.stringify({
        outcome,
        season,
        matchId: serverResult.room,
        board,
        clients: names,
        officialCounts: official.map((r) => r.rows.length),
        rankedRoomReady: leagueStatus.rankedRoomReady,
        views: [a, b].map((rows) => rows.map(({ rank, name, score }) => ({ rank, name, score }))),
        tick: serverResult.tick,
      }),
  );
} finally {
  await Promise.allSettled(clients.map((c) => c.disconnect()));
  await server.gracefullyShutdown(false);
}
