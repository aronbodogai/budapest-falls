import { env } from 'cloudflare:workers';
import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import worker from '../src/worker';
import type { Env } from '../src/worker/env';
import type { Ack, Admission, ServerMessage, Snapshot } from '../src/shared/protocol';
import { rankingOf, replayMatch } from '../src/engine/game';

const bindings = env as Env;
const request = (path: string, data?: object, headers?: HeadersInit) => worker.fetch(new Request('http://budapest.test' + path, { method: data ? 'POST' : 'GET', body: data ? JSON.stringify(data) : undefined, headers }), bindings);
async function post(path: string, data: object): Promise<Admission> {
  const response = await request(path, data, { 'CF-Connecting-IP': '10.0.0.1' });
  const result = await response.json();
  expect(response.status, JSON.stringify(result)).toBe(201);
  return result as Admission;
}
async function connect({ room, token }: Admission) {
  const response = await request('/api/rooms/' + room + '/socket', undefined, { Upgrade: 'websocket' });
  const ws = response.webSocket!;
  const frames: ServerMessage[] = [];
  let waiter: { seq?: number; resolve: (frame: ServerMessage) => void } | null = null;
  ws.addEventListener('message', event => {
    const frame = JSON.parse(String(event.data)) as ServerMessage;
    frames.push(frame);
    if (waiter && (waiter.seq === undefined || frame.type !== 'view' && (frame.seq ?? waiter.seq) === waiter.seq)) { waiter.resolve(frame); waiter = null; }
  });
  ws.accept();
  let sequence = 0;
  const raw = (message: { seq?: number }) => new Promise<ServerMessage>(resolve => { waiter = { seq: message.seq, resolve }; ws.send(JSON.stringify(message)); });
  expect(await raw({ type: 'auth', token } as object)).toMatchObject({ type: 'view' });
  return { frames, send: (message: object) => raw({ ...message, seq: ++sequence }), view: () => (frames.findLast(frame => frame.type !== 'error') as Snapshot | Ack).view };
}
const pause = () => new Promise(resolve => setTimeout(resolve, 15));
/** Lets all waiting bots and the current deadline come due, then runs the alarm. */
async function pass(room: string) {
  const stub = bindings.ROOMS.getByName(room);
  await runInDurableObject(stub, (_, state) => {
    const stored = JSON.parse(state.storage.sql.exec<{ value: string }>('SELECT value FROM snapshot WHERE id=1').one().value);
    if (stored.match) stored.match.deadline = Date.now() - 1;
    state.storage.sql.exec('UPDATE snapshot SET value=? WHERE id=1', JSON.stringify(stored));
  });
  await runDurableObjectAlarm(stub);
  await pause();
}

describe('room runtime', () => {
  it('runs a full game with bots, survives eviction and exports a replay', async () => {
    const admission = await post('/api/rooms', { name: 'Ada' });
    const { room } = admission;
    const host = await connect(admission);
    const watcher = await connect(await post('/api/watch', { room }));
    expect(await host.send({ type: 'start' })).toMatchObject({ code: 'TOO_FEW_SEATS' });
    expect(await watcher.send({ type: 'add_bot' })).toMatchObject({ code: 'UNAUTHORIZED' });
    for (let bot = 0; bot < 3; bot++) expect(await host.send({ type: 'add_bot' })).toMatchObject({ type: 'ack' });
    expect(await host.send({ type: 'start' })).toMatchObject({ type: 'ack', view: { match: { phase: 'home' } } });
    const { me } = host.view();
    expect(await host.send({ type: 'play', round: 0, play: { type: 'home', hex: me!.homes[0], trait: 'scout' } })).toMatchObject({ type: 'ack' });
    expect(await host.send({ type: 'play', round: 9, play: { type: 'home', hex: me!.homes[0], trait: 'scout' } })).toMatchObject({ code: 'STALE_ROUND' });
    let spoke = false;
    for (let step = 0; step < 200 && host.view().match!.phase !== 'finished'; step++) {
      const view = host.view();
      if (view.match!.phase === 'choose' && !spoke) {
        spoke = true;
        expect(await host.send({ type: 'say', text: 'search the homes' })).toMatchObject({ type: 'ack', proposal: { act: { type: 'search', place: -1 }, byAi: false } });
        expect(await host.send({ type: 'confirm' })).toMatchObject({ type: 'ack', view: { me: { pick: { act: { type: 'search' } } } } });
        expect(await host.send({ type: 'ask', text: 'Where am I?' })).toMatchObject({ type: 'ack', talk: { question: 'Where am I?' } });
        await evictDurableObject(bindings.ROOMS.getByName(room));
      }
      await pass(room);
      const seen = watcher.view().match!;
      if (seen.phase !== 'finished') { expect(watcher.view().me).toBeNull(); expect(seen.secrets).toBeNull(); expect(seen.players.every(player => player.health === null)).toBe(true); }
    }
    expect(host.view().match!.phase).toBe('finished');
    const ack = await host.send({ type: 'export_game' }) as Ack;
    expect(rankingOf(replayMatch(ack.replay!))).toEqual(ack.replay!.ranking);
    expect(await host.send({ type: 'rematch' })).toMatchObject({ type: 'ack' });
  }, 60_000);
  it('connects a TV with a code', async () => {
    const admission = await post('/api/rooms', { name: 'Ada' });
    const host = await connect(admission);
    const { pair } = await host.send({ type: 'pair_tv' }) as Ack;
    const tv = await connect(await post('/api/pair', { code: pair!.code }));
    expect(tv.view()).toMatchObject({ role: 'tv', me: null });
  });
});
