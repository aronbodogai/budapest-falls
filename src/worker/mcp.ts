import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { actions, createInput, credentials, joinInput, pairInput, revision, watchInput,
  type Action, type Credentials, type ServerMessage, type Snapshot } from '../shared/protocol';
import { partialSettings } from '../engine/settings';
import { hexAt, hexes } from '../engine/board';
import { catalogFor } from '../shared/i18n';
import { oddsOf } from '../shared/odds';
import { possibleActs } from '../shared/understand';
import { speaker } from '../shared/words';
import { createRoom, enterRoom, pairRoom } from './gateway';
import { failure, hash, readInput } from './security';
import type { Env } from './env';

function output(data: object) {
  const failed = 'type' in data && data.type === 'error';
  const code = failed && 'code' in data ? String(data.code) : '';
  const details = Object.hasOwn(catalogFor('en').errors, code) ? Reflect.get(catalogFor('en').errors, code) + '\n' : '';
  return { isError: failed, structuredContent: { ...data }, content: [{ type: 'text' as const, text: details + JSON.stringify(data) }] };
}

type SocketOptions = { action?: Action; after?: number; timeoutMs?: number; signal?: AbortSignal };

async function exchange(env: Env, auth: Credentials, options: SocketOptions = {}) {
  const response = await env.ROOMS.getByName(auth.room).fetch('https://room.internal/socket', {
    headers: { Upgrade: 'websocket' },
  });
  const socket = response.webSocket;
  if (!socket) return failure(response.status === 404 ? 'ROOM_MISSING' : 'RATE_LIMIT');

  return new Promise<ServerMessage | (Snapshot & { timedOut: true })>(resolve => {
    let last: Snapshot | undefined;
    let sent = false;
    let finished = false;
    const finish = (result: ServerMessage | (Snapshot & { timedOut: true })) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', disconnected);
      socket.close();
      resolve(result);
    };
    const disconnected = () => finish(failure('CONNECTION_LOST'));
    const timer = setTimeout(() => {
      if (last && options.after !== undefined) finish({ ...last, serverTime: Date.now(), timedOut: true });
      else disconnected();
    }, options.timeoutMs ?? 15_000);
    socket.addEventListener('message', event => {
      const frame = JSON.parse(String(event.data)) as ServerMessage;
      if (frame.type === 'error' || frame.type === 'ack') return finish(frame);
      last = frame;
      if (options.action) {
        if (!sent) socket.send(JSON.stringify(options.action));
        sent = true;
      } else if (options.after === undefined || frame.view.revision > options.after) {
        finish(frame);
      }
    });
    socket.addEventListener('error', disconnected);
    socket.addEventListener('close', disconnected);
    options.signal?.addEventListener('abort', disconnected, { once: true });
    socket.accept();
    if (options.signal?.aborted) disconnected();
    else socket.send(JSON.stringify({ type: 'auth', token: auth.token }));
  });
}

const instructions = [
  'Read get_rules first. Then create or join a room and keep your token private: it is your seat.',
  'Loop: call wait_for_change with your latest view.revision. view.match.phase says what is due.',
  'home: play {type:"home", hex, trait} with a hex from view.me.homes. choose: play {type:"act", act}. event: play {type:"answer", answer:{choice}} with a choice from view.me.encounter or "walk". tell and twist: play {type:"done"}.',
  'Use list_acts to see every action open to you with its odds, and look to read about hexes. You can also say what you do in your own words with say, and then confirm.',
  'Always pass view.match.round as round. Stop when view.match.phase is finished; view.match.ranking has the result.',
].join(' ');

export async function handleMcp(request: Request, env: Env, actor: string) {
  const parsedBody = request.method === 'POST' ? await readInput(request, 16384) : undefined;
  const messages = Array.isArray(parsedBody) ? parsedBody : [parsedBody];
  const calls = messages.filter(message => message && typeof message === 'object' && message.method === 'tools/call').length;
  if (calls && !await env.KEYS.getByName('actor:' + await hash(actor)).allow('tool', Date.now(), calls)) {
    return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'RATE_LIMIT' } },
      { status: 429, headers: { 'Retry-After': '1' } });
  }
  const server = new McpServer({ name: 'budapest-falls', version: '0.1.0' }, { instructions });
  server.registerTool('get_rules', { description: 'Read the written rules.' }, () => output({ rules: catalogFor('en').rules }));
  server.registerTool('create_room', { description: 'Create a room and become its host. Give a name to take a seat too; without a name you only host and watch.',
    inputSchema: createInput }, async data => output(await createRoom(env, actor, 'agent', data)));
  server.registerTool('join_room', { description: 'Take a seat in a lobby, labelled as an AI agent. Save the returned room and private token.',
    inputSchema: joinInput }, async ({ room, name }) => output(await enterRoom(env, actor, 'player', room, 'agent', name)));
  server.registerTool('spectate', { description: 'Watch a room. You see what the TV shows, without any secrets.', inputSchema: watchInput },
    async ({ room }) => output(await enterRoom(env, actor, 'spectator', room, 'agent')));
  server.registerTool('pair_display', { description: 'Redeem a six-digit TV code. The new display replaces the room\'s current TV.', inputSchema: pairInput },
    async ({ code }) => output(await pairRoom(env, actor, code)));
  server.registerTool('get_state', { description: 'Get the latest state as you are allowed to see it.', inputSchema: credentials },
    async (auth, context) => output(await exchange(env, auth, { signal: context.signal })));
  server.registerTool('wait_for_change', { description: 'Wait up to 30 seconds for a change. Pass your latest view.revision as after. It returns the newest state, so quick changes in between can be skipped. A timeout is normal and returns timedOut: true with the same revision; call it again.',
    inputSchema: credentials.extend({ after: revision, timeoutMs: z.number().int().min(100).max(30_000).default(30_000) }) },
    async ({ after, timeoutMs, ...auth }, context) => output(await exchange(env, auth, { after, timeoutMs, signal: context.signal })));

  function register<S extends z.ZodRawShape>(name: string, description: string, fields: z.ZodObject<S>, make: (data: z.output<z.ZodObject<S>>) => Action) {
    const shape: z.ZodRawShape = { ...credentials.shape, ...fields.shape };
    server.registerTool(name, { description, inputSchema: shape }, async (input, context) => {
      const { room, token, ...rest } = input as Credentials & Record<string, unknown>;
      return output(await exchange(env, { room, token }, { action: make(fields.parse(rest)), signal: context.signal }));
    });
  }
  const seq = () => Date.now();
  register('play', 'Do something in the game: choose an action, answer an encounter, use, ready, wear, drop, take or swap an item, invite, accept, leave, vote, or say you are done.', actions.play, data => ({ type: 'play', ...data, seq: seq() }));
  register('say', 'Say in your own words what you do. The answer has a proposal; call confirm to do it.', actions.say, data => ({ type: 'say', ...data, seq: seq() }));
  register('confirm', 'Do what the last proposal says.', actions.confirm, () => ({ type: 'confirm', seq: seq() }));
  register('ask', 'Ask about your surroundings or situation. Two questions a round, and only you see the answer.', actions.ask, data => ({ type: 'ask', ...data, seq: seq() }));
  server.registerTool('list_acts', { description: 'Every action open to you now, in words, with the odds of success, success at a cost and trouble in percent. A move to an infected hex ends there.', inputSchema: credentials }, async (auth, context) => {
    const state = await exchange(env, auth, { signal: context.signal });
    if (state.type === 'error') return output(state);
    const { view } = state;
    const self = view.match?.players.find(player => player.id === view.seatId);
    if (!self || !view.me) return output(failure('WRONG_PHASE'));
    const say = speaker(view.settings.language, view.seats, view.seatId);
    return output({ round: view.match!.round, acts: possibleActs(view).map(act => ({ act, words: say.act(act, self.hex), odds: oddsOf(view.me!, act, self.hex) })) });
  });
  server.registerTool('look', { description: 'Read about hexes on the map: name, neighbourhood, neighbours and the real places in them.', inputSchema: z.object({ hexes: z.array(z.number().int().min(0).max(hexes.length - 1)).min(1).max(20) }) },
    ({ hexes: ids }) => output({ hexes: ids.map(hex => ({ hex, ...hexAt(hex) })) }));
  register('start_game', 'Host only. Lock the seats and settings and start. Needs at least 2 players.', actions.start, () => ({ type: 'start', seq: seq() }));
  register('remove_seat', 'Host only, in the lobby. Remove a player.', actions.remove_seat, data => ({ type: 'remove_seat', ...data, seq: seq() }));
  register('add_bot', 'Host only, in the lobby. Add a computer player. Take it out again with remove_seat.', actions.add_bot, () => ({ type: 'add_bot', seq: seq() }));
  register('connect_tv', 'Host only. Connect the TV that shows a QR code. Pass the 32 characters after /connect/ in its link as screen.', actions.link_tv, data => ({ type: 'link_tv', ...data, seq: seq() }));
  register('create_tv_code', 'Host only. Issue a five-minute, single-use code for the TV.', actions.pair_tv, () => ({ type: 'pair_tv', seq: seq() }));
  register('export_game', 'Host only. Export the finished game as a replay with its seed and every move.', actions.export_game, () => ({ type: 'export_game', seq: seq() }));
  register('rematch', 'Host only. After the final ranking, take the same seats and settings back to the lobby. Export first to keep the replay.', actions.rematch, () => ({ type: 'rematch', seq: seq() }));
  server.registerTool('set_settings', { description: 'Host only, in the lobby. Change any settings; what you leave out stays the same.',
    inputSchema: credentials.extend({ settings: partialSettings.default({}), allowAgents: z.boolean().optional() }) }, async ({ settings, allowAgents, ...auth }, context) => {
    const state = await exchange(env, auth, { signal: context.signal });
    if (state.type === 'error') return output(state);
    const action: Action = { type: 'settings', settings: { ...state.view.settings, ...settings }, allowAgents: allowAgents ?? state.view.allowAgents, seq: seq() };
    return output(await exchange(env, auth, { action, signal: context.signal }));
  });

  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true, maxRequestBodySize: 16384 });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request, { parsedBody });
  } finally {
    await server.close();
  }
}
