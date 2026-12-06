// Executed inside a new, isolated container for each trial.
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@colyseus/sdk';
import { DominionRoom } from './src/multiplayer/dominion-room.js';
import { createDominionMultiplayerClient } from './src/multiplayer/dominion-client.js';

export async function json(url, options = {}) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(6000) });
  assert(res.ok, 'HTTP ' + res.status + ' on ' + new URL(url).pathname);
  return res.json();
}
export function post(url, body, authorization) {
  return json(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(authorization ? { Authorization: authorization } : {}),
    },
    body: JSON.stringify(body),
  });
}

export async function playDominion(endpoint, names, joinOptions = []) {
  // Capture the server's own finish event before the room broadcasts it to either client.
  let serverResult;
  let maxBots = 0;
  let monitoredTicks = 0;
  const broadcast = DominionRoom.prototype.broadcastEvents;
  DominionRoom.prototype.broadcastEvents = function (events) {
    const finish = events.find((e) => e.type === 'match-ended');
    if (finish) {
      const humans = this.match.assignedHumans;
      serverResult = {
        room: this.roomId,
        scores: [...finish.scores],
        receipt: finish.leagueResultId,
        tick: finish.tick,
        humanIds: [...humans].sort(),
        monitoredTicks,
        bots: Math.max(maxBots, this.match.state.players.filter((p) => !humans.has(p.id)).length),
      };
    }
    return broadcast.call(this, events);
  };
  // Run all original fixed simulation steps. Only the time between ticks is shortened.
  const schedule = DominionRoom.prototype.setSimulationInterval;
  DominionRoom.prototype.setSimulationInterval = function (callback, ms) {
    return schedule.call(
      this,
      () => {
        for (let i = 0; i < 6; i++) {
          const match = this.match;
          if (match && !['waiting', 'matchEnd'].includes(match.state.phase)) {
            monitoredTicks++;
            // A disconnected human slot immediately falls back to bot control.
            const bots = match.state.players.filter(
              (p) => !match.assignedHumans.has(p.id) || !match.connectedHumans.has(p.id),
            );
            maxBots = Math.max(maxBots, bots.length);
          }
          callback(ms);
        }
      },
      ms,
    );
  };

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
    for (const [i, client] of clients.entries()) await client.connect({ name: names[i], ...joinOptions[i] });
    assert(clients[0].roomId && clients[0].roomId === clients[1].roomId);
    const deadline = Date.now() + 150000;
    let frames = 0;
    const inputs = clients.map(() => 0);
    while (!(serverResult && gameEnds[0] && gameEnds[1])) {
      assert(Date.now() < deadline, 'No complete match observed by both clients before timeout');
      clients.forEach((c, i) => {
        if (
          c.sendInput({
            left: i === 0 && frames % 12 < 4,
            right: i === 1 && frames % 10 < 6,
            accelerate: frames % 8 < 3,
          })
        )
          inputs[i]++;
      });
      frames++;
      await delay(100);
    }
    assert.notEqual(clients[0].localPlayerId, clients[1].localPlayerId);
    assert.equal(clients[0].roomId, serverResult.room);
    for (const end of gameEnds) {
      assert.deepEqual(end.scores, serverResult.scores);
      assert.equal(end.tick, serverResult.tick);
      assert.equal(end.leagueResultId, serverResult.receipt);
    }
    const status = await json(endpoint + '/api/statistics');
    assert.equal(status.gamesPlayed, 1);

    const slots = clients.map((c) => c.localPlayerId);
    assert.deepEqual([...slots].sort(), serverResult.humanIds);
    assert(inputs.every((n) => n > 0));
    return { ...serverResult, slots, inputs };
  } finally {
    await Promise.allSettled(clients.map((c) => c.disconnect()));
    DominionRoom.prototype.broadcastEvents = broadcast;
    DominionRoom.prototype.setSimulationInterval = schedule;
  }
}
