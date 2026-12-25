import { DurableObject } from 'cloudflare:workers';
import { applyEvent, rankingOf, refusePlay, startMatch, type GameEvent, type Replay } from '../engine/game';
import { defaultSettings, maxSeats, minSeats } from '../engine/settings';
import { questionsPerRound, seconds, type Match, type Play } from '../engine/state';
import { botDelay, botNames, botPlay } from '../shared/bot';
import { project, type Proposal, type RoomModel, type Seat } from '../shared/projection';
import { clientMessage, type Access, type Ack, type Action, type Admission, type ErrorCode, type Failure, type Role,
  type Snapshot } from '../shared/protocol';
import { matchSkill, matchWords } from '../shared/understand';
import { plainAnswer } from '../shared/words';
import { answerQuestion, chooseTwist, readAct, readIdea } from './director';
import { failure, hash, issueToken, lobbyIdleMs, pairMs, resultIdleMs, secureNumber } from './security';
import type { Env } from './env';

const maxSpectators = 8;
type StoredRoom = RoomModel & { expires: number; ownerKey: string; access: Record<string, Access>; sequences: Record<string, number> };
type Attachment = { key?: string; hits: number[] };
type Result = Admission | Failure;
/** Names that look the same count as the same. */
/** How many bot moves one wake-up may make. Whatever is left waits for the next one. */
const botSteps = 40;
const phaseStart = (match: Match) => match.deadline! - 1000 * (match.phase === 'home' ? seconds.home : match.phase === 'choose' ? match.settings.chooseSeconds : match.phase === 'event' ? seconds.event : match.phase === 'twist' ? seconds.twist : seconds.tell);
const plain = (value: string) => value.normalize('NFKC').toLowerCase();

const freeLook = (room: RoomModel) => [0, 1, 2, 3, 4, 5, 6, 7].find(look => !room.seats.some(seat => seat.look === look)) ?? 0;

export class Room extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS snapshot (id INTEGER PRIMARY KEY CHECK(id = 1), value TEXT)');
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, value TEXT)');
  }

  private read(): StoredRoom | null {
    const row = this.ctx.storage.sql.exec<{ value: string }>('SELECT value FROM snapshot WHERE id = 1').toArray()[0];
    if (!row) return null;
    return JSON.parse(row.value) as StoredRoom;
  }

  private save(room: StoredRoom, event?: GameEvent) {
    this.ctx.storage.transactionSync(() => {
      this.ctx.storage.sql.exec('INSERT OR REPLACE INTO snapshot VALUES (1, ?)', JSON.stringify(room));
      if (event) this.ctx.storage.sql.exec('INSERT INTO events (value) VALUES (?)', JSON.stringify(event));
    });
  }

  private log(room: StoredRoom, event: string) {
    console.log(JSON.stringify({ room: room.code, round: room.match?.round ?? 0, event }));
  }

  private async schedule(room: StoredRoom) {
    const { match } = room;
    await this.ctx.storage.setAlarm(match?.deadline ? Math.min(this.nextBot(room)?.at ?? Infinity, match.deadline) : room.expires);
  }

  /** Bots that still have something to do in this phase, with the moment they do it. */
  private botsDue({ match, seats }: StoredRoom): { id: string; at: number }[] {
    if (!match?.deadline) return [];
    const from = phaseStart(match);
    return seats.filter(seat => seat.kind === 'bot').map(({ id }) => ({ id, at: Math.min(from + botDelay(match.seed, id, match.round, match.phase), match.deadline! - 500) }));
  }

  private nextBot(room: StoredRoom): { id: string; at: number; play: Play } | null {
    const waiting = this.botsDue(room).sort((left, right) => left.at - right.at);
    for (const { id, at } of waiting) {
      const play = botPlay(project(room, { role: 'player', host: false, seatId: id }), room.match!.seed);
      if (play && !refusePlay(room.match!, id, play)) return { id, at, play };
    }
    return null;
  }

  private keys(room: StoredRoom) {
    return this.env.KEYS.getByName(room.ownerKey);
  }

  async create(code: string, ownerKey: string, kind: Seat['kind'], allowAgents: boolean, name?: string): Promise<Result | null> {
    const token = issueToken();
    const key = await hash(token);
    if (this.read()) return null;
    const seat = name ? { id: crypto.randomUUID(), name, kind, look: 0 } : undefined;
    const access: Access = seat ? { role: 'player', host: true, seatId: seat.id } : { role: 'host', host: true };
    const room: StoredRoom = { code, ownerKey, allowAgents, settings: defaultSettings, seats: seat ? [seat] : [], match: null, proposals: {}, talks: {}, ai: Boolean(this.env.ANTHROPIC_API_KEY),
      revision: 1, access: { [key]: access }, sequences: {}, expires: Date.now() + lobbyIdleMs };
    this.save(room);
    await this.schedule(room);
    this.log(room, 'create');
    return { room: code, token, role: access.role, seatId: seat?.id };
  }

  async admit(role: Exclude<Role, 'host'>, kind: Seat['kind'], name?: string): Promise<Result> {
    const token = issueToken();
    const key = await hash(token);
    const now = Date.now();
    const room = this.read();
    if (!room || !room.match && room.expires <= now) return failure('ROOM_MISSING');
    let seatId: string | undefined;
    if (role === 'player') {
      if (room.match) return failure('ROOM_LOCKED');
      if (kind === 'agent' && !room.allowAgents) return failure('AGENTS_DISABLED');
      if (room.seats.length >= maxSeats) return failure('ROOM_FULL');
      if (!name) return failure('INVALID_NAME');
      if (room.seats.some(seat => plain(seat.name) === plain(name))) return failure('DUPLICATE_NAME');
      seatId = crypto.randomUUID();
      room.seats.push({ id: seatId, name, kind, look: freeLook(room) });
    }
    if (role === 'spectator' && Object.values(room.access).filter(entry => entry.role === role).length >= maxSpectators) {
      return failure('SPECTATORS_FULL');
    }
    if (role === 'tv') {
      // One TV per room: a newly paired TV takes over from the old one.
      for (const [old, entry] of Object.entries(room.access)) if (entry.role === 'tv') delete room.access[old];
    }
    room.access[key] = { role, host: false, seatId };
    room.revision++;
    if (!room.match) room.expires = now + lobbyIdleMs;
    this.save(room);
    this.broadcast(room);
    this.log(room, 'join_' + role);
    if (!room.match) {
      await this.schedule(room);
      await this.keys(room).extendRoom(room.code, room.expires);
    }
    return { room: room.code, token, role, seatId };
  }

  async fetch(request: Request) {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response(null, { status: 426 });
    const room = await this.advance(Date.now());
    if (!room) return Response.json(failure('ROOM_MISSING'), { status: 404 });
    if (this.ctx.getWebSockets().length >= 100) return Response.json(failure('RATE_LIMIT'), { status: 429 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ hits: [] } satisfies Attachment);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  private send(socket: WebSocket, message: Ack | Failure | Snapshot) {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }

  private snapshot(room: StoredRoom, access: Access): Snapshot {
    return { type: 'view', view: project(room, access), serverTime: Date.now() };
  }

  private broadcast(room: StoredRoom, except?: WebSocket) {
    for (const socket of this.ctx.getWebSockets()) {
      const { key } = socket.deserializeAttachment() as Attachment;
      if (socket === except || !key) continue;
      const access = room.access[key];
      if (access) this.send(socket, this.snapshot(room, access));
      else {
        this.send(socket, failure('UNAUTHORIZED'));
        socket.close(1008);
      }
    }
  }

  /** Applies and stores one engine event, and tells every viewer except the one who caused it. */
  private async record(room: StoredRoom, event: GameEvent, except?: WebSocket) {
    const { phase, round } = room.match!;
    room.match = applyEvent(room.match!, event);
    if (room.match.phase !== phase) room.proposals = {};
    room.revision++;
    if (room.match.phase === 'finished') room.expires = event.at + resultIdleMs;
    this.save(room, event);
    this.broadcast(room, except);
    if (room.match.phase !== phase) this.log(room, room.match.phase);
    await this.schedule(room);
    if (room.match.phase === 'finished' && phase !== 'finished') await this.keys(room).releaseRoom(room.code);
    if (room.match.phase === 'tell' && phase !== 'tell' && room.match.twists.length && this.env.ANTHROPIC_API_KEY) this.ctx.waitUntil(this.direct(round));
  }

  /** The director chooses while everyone reads what happened. An answer that comes too late is ignored. */
  private async direct(round: number) {
    const room = this.read();
    if (!room?.match) return;
    const answer = await chooseTwist(this.env.ANTHROPIC_API_KEY!, project(room, { role: 'tv', host: false }), room.match.twists);
    const now = this.read();
    if (answer && now?.match?.phase === 'tell' && now.match.round === round) await this.record(now, { at: Date.now(), type: 'twist', ...answer });
  }

  /** Runs whatever is due. The alarm is the normal clock; reads call this too, so a late alarm never extends a turn. */
  private async advance(now: number): Promise<StoredRoom | null> {
    const room = this.read();
    if (!room) return null;
    for (let step = 0; step < botSteps; step++) {
      const next = this.nextBot(room);
      if (!next || next.at > now) break;
      await this.record(room, { at: now, type: 'play', id: next.id, play: next.play });
    }
    const deadline = room.match?.deadline;
    if (deadline) {
      if (deadline <= now) await this.record(room, { at: now, type: 'tick' });
      return room;
    }
    if (room.expires > now) return room;
    for (const socket of this.ctx.getWebSockets()) {
      this.send(socket, failure('ROOM_CLOSED'));
      socket.close(1001);
    }
    this.ctx.storage.sql.exec('DELETE FROM events; DELETE FROM snapshot;');
    await this.keys(room).releaseRoom(room.code);
    this.log(room, 'closed');
    return null;
  }

  async alarm() {
    const room = await this.advance(Date.now());
    if (room) await this.schedule(room);
  }

  async webSocketMessage(socket: WebSocket, payload: string | ArrayBuffer) {
    const now = Date.now();
    const attachment = socket.deserializeAttachment() as Attachment;
    attachment.hits = attachment.hits.filter(at => at > now - 1000);
    if (attachment.hits.length >= 20) return this.send(socket, failure('RATE_LIMIT'));
    attachment.hits.push(now);
    socket.serializeAttachment(attachment);
    let data: unknown;
    try {
      if (typeof payload !== 'string' || payload.length > 4096) throw new Error();
      data = JSON.parse(payload);
    } catch {
      return this.send(socket, failure('BAD_INPUT'));
    }
    const parsed = clientMessage.safeParse(data);
    if (!parsed.success) return this.send(socket, failure('BAD_INPUT'));
    const message = parsed.data;
    const key = message.type === 'auth' ? await hash(message.token) : attachment.key;
    if (!await this.advance(now)) return this.send(socket, failure('ROOM_MISSING'));
    // Other messages can run during the calls above. Continue from what is stored now.
    const room = this.read();
    const access = key ? room?.access[key] : undefined;
    if (!room || !key || !access) {
      this.send(socket, failure('UNAUTHORIZED'));
      socket.close(1008);
      return;
    }
    if (message.type === 'auth') {
      socket.serializeAttachment({ ...attachment, key });
      return this.send(socket, this.snapshot(room, access));
    }
    this.send(socket, await this.act(room, access, key, message, now, socket));
  }

  webSocketClose(socket: WebSocket) { socket.close(); }
  webSocketError(socket: WebSocket) { socket.close(1011); }

  private async act(room: StoredRoom, access: Access, key: string, action: Action, now: number, socket: WebSocket): Promise<Ack | Failure> {
    const refuse = (code: ErrorCode, params?: Failure['params']) => failure(code, action.seq, params);
    if (action.seq <= (room.sequences[key] ?? 0)) return refuse('ALREADY_APPLIED');
    const reply = (extra?: Pick<Ack, 'pair' | 'replay'>): Ack =>
      ({ type: 'ack', seq: action.seq, view: project(room, access), serverTime: Date.now(), ...extra });
    const { match } = room;

    if (action.type === 'play' || action.type === 'say' || action.type === 'confirm' || action.type === 'ask') {
      const { seatId } = access;
      if (!seatId) return refuse('UNAUTHORIZED');
      if (!match) return refuse('WRONG_PHASE');
      if (action.type === 'play') {
        if (action.round !== match.round) return refuse('STALE_ROUND');
        const refused = refusePlay(match, seatId, action.play);
        if (refused) return refuse(refused);
        room.sequences[key] = action.seq;
        await this.record(room, { at: now, type: 'play', id: seatId, play: action.play }, socket);
        return reply();
      }
      if (action.type === 'confirm') {
        const proposal = room.proposals[seatId];
        if (!proposal || proposal.round !== match.round || proposal.phase !== match.phase) return refuse('STALE_ROUND');
        const play: Play = proposal.pick ? { type: 'act', ...proposal.pick } : { type: 'answer', answer: proposal.answer! };
        const refused = refusePlay(match, seatId, play);
        if (refused) return refuse(refused);
        room.sequences[key] = action.seq;
        delete room.proposals[seatId];
        await this.record(room, { at: now, type: 'play', id: seatId, play }, socket);
        return reply();
      }
      room.sequences[key] = action.seq;
      this.save(room);
      return action.type === 'say' ? this.say(room, access, seatId, action.text, action.seq) : this.ask(room, access, seatId, action.text, action.seq, now);
    }

    if (!access.host) return refuse('UNAUTHORIZED');
    switch (action.type) {
      case 'export_game': {
        const replay = this.replay(room);
        return replay ? reply({ replay }) : refuse('NOT_FINISHED');
      }
      case 'pair_tv': {
        const pair = await this.pair(room.code, now);
        return pair ? reply({ pair }) : refuse('INTERNAL');
      }
      case 'link_tv': {
        const screen = this.env.KEYS.getByName('screen:' + action.screen);
        if (!await screen.isWaiting()) return refuse('PAIR_EXPIRED');
        const admission = await this.admit('tv', 'human');
        if ('type' in admission) return refuse(admission.code);
        await screen.welcome(admission);
        room = this.read() ?? room;
        return reply();
      }
      case 'add_bot': {
        if (match) return refuse('WRONG_PHASE');
        if (room.seats.length >= maxSeats) return refuse('ROOM_FULL');
        const name = botNames.find(option => !room.seats.some(seat => plain(seat.name) === plain(option)))!;
        room.seats.push({ id: crypto.randomUUID(), name, kind: 'bot', look: freeLook(room) });
        break;
      }
      case 'settings':
        if (match) return refuse('WRONG_PHASE');
        room.settings = action.settings;
        room.allowAgents = action.allowAgents;
        break;
      case 'remove_seat': {
        if (match) return refuse('WRONG_PHASE');
        if (!room.seats.some(seat => seat.id === action.seatId)) return refuse('SEAT_MISSING');
        room.seats = room.seats.filter(seat => seat.id !== action.seatId);
        for (const [holder, entry] of Object.entries(room.access)) {
          if (entry.seatId !== action.seatId) continue;
          if (entry.host) access = room.access[holder] = { role: 'host', host: true };
          else {
            delete room.access[holder];
            delete room.sequences[holder];
          }
        }
        break;
      }
      case 'start':
        if (match) return refuse('WRONG_PHASE');
        if (room.seats.length < minSeats) return refuse('TOO_FEW_SEATS', { min: minSeats });
        this.ctx.storage.sql.exec('DELETE FROM events');
        room.match = startMatch(room.seats.map(seat => seat.id), room.settings, issueToken(), now);
        break;
      case 'rematch':
        if (match?.phase !== 'finished') return refuse('NOT_FINISHED');
        // A finished room no longer counts towards the open-room limit, so it has to claim a place again.
        if (!await this.keys(room).reserveRoom(room.code, now, now + lobbyIdleMs)) return refuse('ROOM_LIMIT');
        room = this.read() ?? room;
        room.match = null;
        room.proposals = {};
        room.talks = {};
        break;
    }
    room.sequences[key] = action.seq;
    room.revision++;
    room.expires = now + lobbyIdleMs;
    this.save(room);
    this.broadcast(room, socket);
    this.log(room, action.type);
    await this.schedule(room);
    await this.keys(room).extendRoom(room.code, room.match ? now + 5 * 3_600_000 : room.expires);
    return reply();
  }

  /** Turns a player's own words into something the rules allow. The player confirms it before it counts. */
  private async say(room: StoredRoom, access: Access, seatId: string, words: string, seq: number): Promise<Ack | Failure> {
    const { round, phase } = room.match!;
    if (phase !== 'choose' && phase !== 'event') return failure('WRONG_PHASE', seq);
    const view = project(room, access);
    const key = this.env.ANTHROPIC_API_KEY;
    let proposal: Proposal | null = null;
    if (phase === 'choose') {
      const read = key ? await readAct(key, view, words) : null;
      const act = read?.act ?? matchWords(view, words);
      if (act) proposal = { round, phase, words, byAi: read !== null, act, pick: { act, words, stories: read?.stories } };
    } else if (view.me?.encounter) {
      const read = key ? await readIdea(key, view, words) : null;
      const skill = read?.skill ?? matchSkill(words);
      if (skill) proposal = { round, phase, words, byAi: read !== null, answer: { choice: 'own', skill, words, stories: read?.stories } };
    }
    if (!proposal) return failure('NOT_UNDERSTOOD', seq);
    // The game went on while the AI was thinking.
    const now = this.read();
    if (now?.match?.round !== round || now.match.phase !== phase) return failure('STALE_ROUND', seq);
    now.proposals[seatId] = proposal;
    now.revision++;
    this.save(now);
    return { type: 'ack', seq, view: project(now, access), serverTime: Date.now(), proposal };
  }

  private async ask(room: StoredRoom, access: Access, seatId: string, question: string, seq: number, at: number): Promise<Ack | Failure> {
    const refused = refusePlay(room.match!, seatId, { type: 'ask' });
    if (refused) return failure(refused, seq);
    const { round } = room.match!;
    await this.record(room, { at, type: 'play', id: seatId, play: { type: 'ask' } });
    const view = project(room, access);
    const key = this.env.ANTHROPIC_API_KEY;
    const talk = { round, question, answer: (key ? await answerQuestion(key, view, question) : null) ?? plainAnswer(view) };
    const now = this.read();
    if (!now?.match) return failure('ROOM_MISSING', seq);
    now.talks[seatId] = [...now.talks[seatId] ?? [], talk].slice(-questionsPerRound * 2);
    now.revision++;
    this.save(now);
    return { type: 'ack', seq, view: project(now, access), serverTime: Date.now(), talk };
  }

  /** The finished game as a seed and its events. It can be replayed exactly. */
  private replay(room: StoredRoom): Replay | null {
    const { match } = room;
    if (match?.phase !== 'finished') return null;
    const events = this.ctx.storage.sql.exec<{ value: string }>('SELECT value FROM events ORDER BY id').toArray()
      .map(row => JSON.parse(row.value) as GameEvent);
    return { version: 1, seats: room.seats.map(({ id, name }) => ({ id, name })), settings: match.settings, seed: match.seed,
      startedAt: match.startedAt, events, ranking: rankingOf(match) };
  }

  private async pair(room: string, now: number): Promise<Ack['pair']> {
    const expires = now + pairMs;
    for (let attempt = 0; attempt < 8; attempt++) {
      const code = String(secureNumber(1_000_000)).padStart(6, '0');
      if (await this.env.KEYS.getByName('tv:' + code).reservePair(room, now, expires)) return { code, expires };
    }
    return undefined;
  }
}
