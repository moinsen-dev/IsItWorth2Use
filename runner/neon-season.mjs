// Runs only in the isolated lab next to the selected, committed game sources.
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { startNeonCoilServer } from './server.mjs';
import { json, post, playDominion } from './neon-match.mjs';

const backend = 'http://' + process.env.NAKAMA_HOST + ':7350';
async function rpc(value) {
  return post(
    backend +
      '/v2/rpc/neon_practice_result?unwrap=true&http_key=' +
      encodeURIComponent(process.env.LAB_RPC_KEY),
    value,
  );
}

const server = await startNeonCoilServer({ port: 0 });
const endpoint = 'http://127.0.0.1:' + server.transport.server.address().port;
const names = ['Alpha', 'Beta'];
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
  const serverResult = await playDominion(endpoint, names);
  // One practice participation point plus actual round points. This board never changes official ratings.
  const players = serverResult.slots.map((slot, i) => {
    const points = serverResult.scores[slot];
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
  const official = await Promise.all(names.map(() => json(officialUrl)));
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
  await server.gracefullyShutdown(false);
}
