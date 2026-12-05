import assert from 'node:assert/strict';
import { once } from 'node:events';

const host = process.env.NAKAMA_HOST;
const base = 'http://' + host + ':7350';
const basic = 'Basic ' + Buffer.from(process.env.NAKAMA_CLIENT_KEY + ':').toString('base64');
async function api(path, authorization, body) {
  const res = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: authorization, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(6000),
  });
  assert(res.ok, 'Game API ' + path.split('?')[0] + ' HTTP ' + res.status);
  return res.json();
}
const sessions = await Promise.all(
  [1, 2].map((i) =>
    api('/v2/account/authenticate/device?create=true', basic, { id: 'lab-trial-device-' + i }),
  ),
);
assert.notEqual(sessions[0].token, sessions[1].token);
const auth = sessions.map((s) => 'Bearer ' + s.token);
for (const [i, score] of [17, 42].entries())
  await api('/v2/leaderboard/lab_scores', auth[i], { score: String(score) });
for (const player of auth) {
  const { records } = await api('/v2/leaderboard/lab_scores?limit=10', player);
  assert.deepEqual(
    records.map((r) => Number(r.score)),
    [42, 17],
  );
  assert.equal(new Set(records.map((r) => r.owner_id)).size, 2);
}
console.log('2 authenticated players; both read identical leaderboard scores [42, 17].');
const consolePage = await fetch('http://' + host + ':7351/', { signal: AbortSignal.timeout(6000) });
assert.equal(consolePage.status, 200);
assert.match(await consolePage.text(), /<html/i);
console.log('Management console: HTML start page returned HTTP 200.');

function receive(socket, accept) {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      socket.removeEventListener('message', onMessage);
    };
    const timer = setTimeout(() => {
      stop();
      reject(Error('Timed out waiting for a match event.'));
    }, 4500);
    function onMessage(event) {
      const envelope = JSON.parse(event.data);
      if (envelope.error) {
        stop();
        reject(Error('Match protocol error ' + envelope.error.code));
      } else if (accept(envelope)) {
        stop();
        resolve(envelope);
      }
    }
    socket.addEventListener('message', onMessage);
  });
}
async function request(socket, cid, command) {
  const response = receive(socket, (msg) => msg.cid === cid);
  socket.send(JSON.stringify({ cid, ...command }));
  return response;
}
const clients = sessions.map(
  (s) => new WebSocket('ws://' + host + ':7350/ws?format=json&token=' + encodeURIComponent(s.token)),
);
try {
  await Promise.all(clients.map((socket) => once(socket, 'open', { signal: AbortSignal.timeout(5000) })));
  const [first, second] = clients;
  const { match: created } = await request(first, 'create', { match_create: {} });
  const matchId = created.match_id;
  assert(matchId);
  const { match: joined } = await request(second, 'join', { match_join: { match_id: matchId } });
  assert.equal(joined.match_id, matchId);
  assert.notEqual(created.self.user_id, joined.self.user_id);
  for (const [sender, receiver, value, owner] of [
    [first, second, 'left', created.self.user_id],
    [second, first, 'right', joined.self.user_id],
  ]) {
    const arrived = receive(receiver, (e) => e.match_data?.match_id === matchId);
    sender.send(
      JSON.stringify({
        match_data_send: { match_id: matchId, op_code: '1', data: Buffer.from(value).toString('base64') },
      }),
    );
    const { match_data: data } = await arrived;
    assert.equal(data.presence.user_id, owner);
    assert.equal(Buffer.from(data.data, 'base64').toString(), value);
  }
  console.log(
    '2 independent WebSocket clients joined one relayed match and verified game input in both directions.',
  );
} finally {
  for (const socket of clients) socket.close();
}
