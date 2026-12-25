// Plays one complete game through a running server's /mcp endpoint, using only the public tools.
//   node scripts/mcp-match.mjs [scripted players] [bots] [http://localhost:5173/mcp] [replay file]
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const [seats = '1', bots = '3', url = 'http://localhost:5173/mcp', file] = process.argv.slice(2);
const client = new Client({ name: 'budapest-falls-match', version: '1.0.0' });
await client.connect(new StreamableHTTPClientTransport(new URL(url)));
async function call(name, args = {}) {
  for (;;) {
    try { return (await client.callTool({ name, arguments: args }, undefined, { timeout: 60_000 })).structuredContent; } catch (error) {
      if (!String(error.message).includes('RATE_LIMIT')) throw error;
      await new Promise(resolve => setTimeout(resolve, 400));
    }
  }
}
const names = ['Ada', 'Béla', 'Csilla', 'Dani'].slice(0, Number(seats));
const host = await call('create_room', { name: names[0] });
assert.ok(host.token, JSON.stringify(host));
const auth = [{ room: host.room, token: host.token }];
for (const name of names.slice(1)) auth.push({ room: host.room, token: (await call('join_room', { room: host.room, name })).token });
for (let bot = 0; bot < Number(bots); bot++) await call('add_bot', auth[0]);
await call('set_settings', { ...auth[0], settings: { chooseSeconds: 30 } });
const started = Date.now();
assert.equal((await call('start_game', auth[0])).view.match.phase, 'home');
const refused = {};

async function play(credentials) {
  let { view } = await call('get_state', credentials);
  while (view.match.phase !== 'finished') {
    const { match, me, seatId } = view;
    assert.equal(match.secrets, null);
    assert.ok(match.players.every(player => player.id === seatId || player.group && player.group === match.players.find(item => item.id === seatId).group || player.health === null), 'health leaked');
    const self = match.players.find(player => player.id === seatId);
    let move = null;
    if (match.phase === 'home' && !me.settled) move = { type: 'home', hex: me.homes[0], trait: 'scout' };
    else if (match.phase === 'event' && me.encounter && !me.encounter.mine) move = { type: 'answer', answer: { choice: me.encounter.choices[0].id } };
    else if ((match.phase === 'tell' || match.phase === 'twist') && !me.done) move = { type: 'done' };
    else if (match.phase === 'choose' && self.status === 'aboard' && !me.done) move = { type: 'vote', leave: match.round > 12 };
    else if (match.phase === 'choose' && self.status === 'up' && !me.pick) {
      if (me.invitesIn[0]) move = { type: 'accept', from: me.invitesIn[0] };
      else {
        const { acts } = await call('list_acts', credentials);
        const usable = acts.filter(({ act }) => act.type !== 'attack');
        const choice = usable.find(({ act }) => act.type === 'board') ?? usable.find(({ act }) => act.type === 'fight')
          ?? (match.exit !== null && match.exit !== self.hex && match.round >= 5 ? (await closer(usable, match.exit, match)) : usable.find(({ act, odds }) => act.type === 'search' && odds.trouble < 50)) ?? usable.find(({ act }) => act.type === 'rest' || act.type === 'hide');
        move = { type: 'act', act: choice.act };
      }
    }
    const answer = move ? await call('play', { ...credentials, round: match.round, play: move }) : await call('wait_for_change', { ...credentials, after: view.revision });
    if (answer.type === 'error') {
      refused[answer.code] = (refused[answer.code] ?? 0) + 1;
      ({ view } = await call('get_state', credentials));
      if (move?.type === 'act') await call('play', { ...credentials, round: view.match.round, play: { type: 'act', act: { type: 'stay' } } });
    } else view = answer.view;
  }
  return view;
}
async function closer(acts, exit, match) {
  const infected = new Set(match.zombies.map(([hex]) => hex));
  const moves = acts.filter(({ act }) => act.type === 'move' && !infected.has(act.to));
  if (!moves.length) return undefined;
  const { hexes: [goal] } = await call('look', { hexes: [exit] });
  const spots = [];
  for (let at = 0; at < moves.length; at += 20) spots.push(...(await call('look', { hexes: moves.slice(at, at + 20).map(({ act }) => act.to) })).hexes);
  const near = spots.reduce((a, b) => Math.hypot(b.x - goal.x, b.y - goal.y) < Math.hypot(a.x - goal.x, a.y - goal.y) ? b : a);
  return moves.find(({ act }) => act.to === near.hex);
}
const views = await Promise.all(auth.map(play));
const { replay } = await call('export_game', auth[0]);
for (const view of views) assert.deepEqual(view.match.ranking, replay.ranking);
if (file) writeFileSync(file, JSON.stringify(replay));
console.log(JSON.stringify({ room: host.room, seconds: Math.round((Date.now() - started) / 1000), round: views[0].match.round, events: replay.events.length, refused,
  ranking: replay.ranking.map(row => `${replay.seats.find(seat => seat.id === row.id).name} ${row.points}`), status: views[0].match.players.map(player => player.status) }));
await client.close();
