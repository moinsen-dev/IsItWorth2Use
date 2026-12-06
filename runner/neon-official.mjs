// Both accounts and the City League server exist only for this trial.
import assert from 'node:assert/strict';
import * as game from './server.mjs';
import { createCityLeagueService } from './src/league/service.js';
import { json, post, playDominion } from './neon-match.mjs';

// Earlier four-seat comparisons run their pinned game revision, which predates SQLite.
const database = '/tmp/neon-city-league.sqlite';
const service = game.openCityLeague ? game.openCityLeague(database) : createCityLeagueService();
let resultSubmissions = 0;
// Observe the server's own submissions, including unsuccessful attempts.
const league = {
  ...service,
  recordAuthoritativeResult(...args) {
    resultSubmissions++;
    return service.recordAuthoritativeResult(...args);
  },
};
const server = await game.startNeonCoilServer({ port: 0, leagueService: league });
const endpoint = 'http://127.0.0.1:' + server.transport.server.address().port;
const api = endpoint + '/api/league';
try {
  const [catalog, status] = await Promise.all([json(api + '/catalog'), json(api + '/status')]);
  const season = catalog.currentSeasonId;
  assert(season && status.currentSeasonId === season);
  const discipline = 'dominion-control';
  const region = catalog.regions.find((r) => r.type === 'district').id;
  const names = ['Alpha', 'Beta'];
  const accounts = await Promise.all(
    names.map((handle) => post(api + '/accounts', { handle, homeRegionId: region })),
  );
  const ids = accounts.map((a) => a.account.id);
  assert(ids.every(Boolean) && ids[0] !== ids[1]);
  const tokens = accounts.map((a) => 'Bearer ' + a.sessionToken);
  const get = (i, path) => json(api + path, { headers: { Authorization: tokens[i] }, cache: 'no-store' });
  const me = await Promise.all(names.map((_, i) => get(i, '/me')));
  assert.deepEqual(
    me.map((p) => p.id),
    ids,
  );
  // Seed the entry qualification, so account eligibility cannot hide the room's actual behaviour.
  for (const [i, id] of ids.entries())
    league.certifyAccount({
      accountId: id,
      seasonId: season,
      disciplineId: discipline,
      proof: { source: 'authoritative-mastery', proofId: 'lab-qualification-' + i, score: 80 },
    });
  const challenge = league.scheduleOfficialChallenge({
    accountIds: ids,
    disciplineId: discipline,
    seasonId: season,
    regionId: region,
    stage: 'district-qualifier',
    eventId: 'lab-official-duel',
  });
  assert.equal(challenge.competition.category, 'ranked');
  for (const token of tokens) await post(api + '/challenges/' + challenge.id + '/accept', {}, token);
  const readChallenge = () =>
    Promise.all(
      names.map(async (_, i) => (await get(i, '/challenges')).challenges.find((c) => c.id === challenge.id)),
    );
  const checkin = await readChallenge();
  assert(
    checkin.every(
      (c) =>
        c?.status === 'accepted' && c.participants.length === 2 && c.participants.every((p) => p.accepted),
    ),
  );
  const readBoards = () =>
    Promise.all(
      names.map(async (_, i) => {
        const board = await get(
          i,
          '/leaderboards/' + discipline + '?regionId=world&seasonId=' + encodeURIComponent(season),
        );
        assert(
          board.seasonId === season &&
            board.disciplineId === discipline &&
            board.regionId === 'world' &&
            Array.isArray(board.rows),
        );
        return board.rows;
      }),
    );
  const before = await readBoards();
  assert.deepEqual(before, [[], []]);
  console.log('LEAGUE_PHASE checked-in');
  const seats = status.rankedRoomReady
    ? await Promise.all(
        tokens.map((token) => post(api + '/challenges/' + challenge.id + '/ticket', {}, token)),
      )
    : [];
  if (game.openCityLeague) {
    assert.equal(status.rankedRoomReady, true);
    assert(seats.length === 2 && seats.every((s) => s.challengeId === challenge.id && s.ticket));
    assert.notEqual(seats[0].ticket, seats[1].ticket);
  }
  const match = await playDominion(endpoint, names, seats);
  console.log('LEAGUE_PHASE match-ended');
  const [views, final] = await Promise.all([readBoards(), readChallenge()]);
  assert(final.every((c) => c?.id === challenge.id));
  assert.deepEqual(final[0], final[1]);
  const record = league
    .exportState()
    .results.find((r) => r.id === final[0].resultId && r.challengeId === challenge.id);
  let persisted = false;
  if (record && game.openCityLeague) {
    assert.equal(record.source, 'authoritative-match-server');
    assert.equal(record.id, match.receipt);
    assert.equal(record.competition.id, challenge.competition.id);
    assert.equal(record.matchId, match.room);
    assert.equal(league.exportState().results.length, 1);
    assert.equal(match.monitoredTicks, match.tick);
    for (const [i, id] of ids.entries()) {
      const placement = record.placements.find((p) => p.accountId === id);
      const score = match.scores[match.slots[i]];
      assert.equal(placement.score, score);
      assert.equal(placement.rank, score < match.scores[match.slots[1 - i]] ? 2 : 1);
    }
    const reopened = game.openCityLeague(database);
    try {
      assert.deepEqual(reopened.exportState().results, [record]);
      const board = reopened.getLeaderboard({
        regionId: 'world',
        seasonId: season,
        disciplineId: discipline,
      });
      assert.deepEqual(board.rows, views[0]);
      persisted = true;
    } finally {
      reopened.close();
    }
  }
  // Read only: the native game server is solely responsible for recording an official result.
  const official = {
    season,
    discipline,
    clients: names,
    accountIds: ids,
    matchId: match.room,
    tick: match.tick,
    scores: match.slots.map((slot) => match.scores[slot]),
    rosterSize: match.scores.length,
    inputs: match.inputs,
    monitoredTicks: match.monitoredTicks,
    resultSubmissions,
    ...(record && { resultId: record.id, eventHash: record.eventHash, persisted }),
    humans: match.humanIds.length,
    bots: match.bots,
    rankedRoomReady: status.rankedRoomReady,
    challengeId: challenge.id,
    challengeStatus: final[0].status,
    checkedIn: checkin[0].participants.length,
    rated: record?.rated === true && record.matchId === match.room && record.integrityStatus === 'accepted',
    before: before.map((r) => r.length),
    views,
  };
  console.log(
    'Official qualifier checked in. Both game clients and the server observed the same match finish. Independent official leaderboard reads completed.',
  );
  console.log('OFFICIAL_RESULT ' + JSON.stringify(official));
} finally {
  await server.gracefullyShutdown(false);
  service.close?.();
}
