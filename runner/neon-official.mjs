// Both accounts and the City League server exist only for this trial.
import assert from 'node:assert/strict';
import { startNeonCoilServer } from './server.mjs';
import { createCityLeagueService } from './src/league/service.js';
import { json, post, playDominion } from './neon-match.mjs';

const service = createCityLeagueService();
let resultSubmissions = 0;
// Observe the server's own submissions, including unsuccessful attempts.
const league = {
  ...service,
  recordAuthoritativeResult(...args) {
    resultSubmissions++;
    return service.recordAuthoritativeResult(...args);
  },
};
const server = await startNeonCoilServer({ port: 0, leagueService: league });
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
  const match = await playDominion(
    endpoint,
    names,
    accounts.map((a) => ({ challengeId: challenge.id, sessionToken: a.sessionToken })),
  );
  console.log('LEAGUE_PHASE match-ended');
  const [views, final] = await Promise.all([readBoards(), readChallenge()]);
  assert(final.every((c) => c?.id === challenge.id));
  assert.deepEqual(final[0], final[1]);
  const record = league
    .exportState()
    .results.find((r) => r.id === final[0].resultId && r.challengeId === challenge.id);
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
}
