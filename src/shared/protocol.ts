import { z } from 'zod';
import type { GameEvent, Refusal, Replay } from '../engine/game';
import { itemIds, recipeIds, skills, traits } from '../engine/items';
import { fullSettings } from '../engine/settings';
import type { Act, Play } from '../engine/state';
import type { Proposal, Talk, View } from './projection';

export const displayName = z.string().trim().min(1).max(16).regex(/^[^\p{Cc}\p{Cf}]+$/u);
export const roomCode = z.string().trim().toUpperCase().regex(/^[A-HJ-NP-Z2-9]{5}$/);
export const token = z.string().regex(/^[0-9a-f]{32}$/);
export const pairCode = z.string().trim().regex(/^[0-9]{6}$/);
/** Names the TV that shows it as a QR code. The server makes a new one for every connection. */
export const screenId = z.string().regex(/^[0-9a-f]{32}$/);
export const seq = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const revision = z.number().int().nonnegative();
export const spoken = z.string().trim().min(1).max(240).regex(/^[^\p{Cc}\p{Cf}]+$/u);

export const createInput = z.object({ name: displayName.optional(), allowAgents: z.boolean().default(true) }).strict();
export const joinInput = z.object({ room: roomCode, name: displayName }).strict();
export const watchInput = z.object({ room: roomCode }).strict();
export const pairInput = z.object({ code: pairCode }).strict();
export const credentials = z.object({ room: roomCode, token }).strict();
export type Credentials = z.infer<typeof credentials>;
/** A host without a seat, a spectator and the TV all get the public view. */
export type Role = 'player' | 'host' | 'spectator' | 'tv';
export type Access = { role: Role; host: boolean; seatId?: string };
export type Admission = Credentials & { role: Role; seatId?: string };

const hex = z.number().int().min(0).max(2000);
const id = z.uuid();
const item = z.enum(itemIds as [typeof itemIds[number], ...typeof itemIds]);
const search = z.object({ type: z.literal('search'), place: z.number().int().min(-1).max(30) }).strict();
const hide = z.object({ type: z.literal('hide') }).strict();
const rest = z.object({ type: z.literal('rest') }).strict();
const plain = <T extends string>(type: T) => z.object({ type: z.literal(type) }).strict();
export const act = z.discriminatedUnion('type', [search, hide, rest, plain('fight'), plain('signal'), plain('clear'), plain('board'), plain('stay'),
  z.object({ type: z.literal('move'), to: hex, ride: z.enum(['foot', 'bike', 'car']), then: z.discriminatedUnion('type', [search, hide, rest]).optional() }).strict(),
  z.object({ type: z.literal('craft'), recipe: z.enum(recipeIds as [typeof recipeIds[number], ...typeof recipeIds]) }).strict(),
  z.object({ type: z.literal('help'), target: z.union([id, z.literal('survivor')]) }).strict(),
  z.object({ type: z.literal('attack'), target: id }).strict(),
]) satisfies z.ZodType<Act>;
/** Words and stories are missing on purpose: only the server may add them. */
export const play = z.discriminatedUnion('type', [
  z.object({ type: z.literal('home'), hex, trait: z.enum(traits) }).strict(),
  z.object({ type: z.literal('act'), act }).strict(),
  z.object({ type: z.literal('answer'), answer: z.object({ choice: z.string().regex(/^[a-z]{1,16}$/).refine(value => value !== 'own') }).strict() }).strict(),
  z.object({ type: z.literal('use'), item, target: id.optional() }).strict(),
  z.object({ type: z.literal('ready_item'), item: item.nullable() }).strict(),
  z.object({ type: z.literal('wear'), item: item.nullable() }).strict(),
  z.object({ type: z.literal('drop'), item }).strict(), z.object({ type: z.literal('take'), item }).strict(),
  z.object({ type: z.literal('invite'), to: id }).strict(), z.object({ type: z.literal('accept'), from: id }).strict(), z.object({ type: z.literal('decline'), from: id }).strict(), plain('leave'),
  z.object({ type: z.literal('offer'), to: id, item }).strict(), z.object({ type: z.literal('reply'), from: id, item: item.nullable() }).strict(),
  z.object({ type: z.literal('settle'), to: id, yes: z.boolean() }).strict(),
  plain('refuse_goal'), plain('infected_goal'), z.object({ type: z.literal('vote'), leave: z.boolean() }).strict(),
  z.object({ type: z.literal('radio'), hex, to: id }).strict(), plain('done'),
]) satisfies z.ZodType<Play>;
export const ownSkill = z.enum(skills);

export const actions = {
  /** `round` stops a late message from landing in the next round. */
  play: z.object({ play, round: z.number().int().min(0).max(20) }).strict(),
  say: z.object({ text: spoken }).strict(),
  confirm: z.object({}).strict(),
  ask: z.object({ text: spoken }).strict(),
  start: z.object({}).strict(),
  settings: z.object({ settings: fullSettings, allowAgents: z.boolean() }).strict(),
  remove_seat: z.object({ seatId: id }).strict(),
  add_bot: z.object({}).strict(),
  pair_tv: z.object({}).strict(),
  link_tv: z.object({ screen: screenId }).strict(),
  rematch: z.object({}).strict(),
  export_game: z.object({}).strict(),
};
export const action = z.discriminatedUnion('type', [
  actions.play.extend({ type: z.literal('play'), seq }), actions.say.extend({ type: z.literal('say'), seq }), actions.confirm.extend({ type: z.literal('confirm'), seq }),
  actions.ask.extend({ type: z.literal('ask'), seq }), actions.start.extend({ type: z.literal('start'), seq }), actions.settings.extend({ type: z.literal('settings'), seq }),
  actions.remove_seat.extend({ type: z.literal('remove_seat'), seq }), actions.add_bot.extend({ type: z.literal('add_bot'), seq }), actions.pair_tv.extend({ type: z.literal('pair_tv'), seq }),
  actions.link_tv.extend({ type: z.literal('link_tv'), seq }), actions.rematch.extend({ type: z.literal('rematch'), seq }), actions.export_game.extend({ type: z.literal('export_game'), seq }),
]);
export type Action = z.infer<typeof action>;
export const clientMessage = z.union([z.object({ type: z.literal('auth'), token }).strict(), action]);

export type ErrorCode = Refusal | 'BAD_INPUT' | 'INVALID_NAME' | 'ROOM_MISSING' | 'ROOM_FULL' | 'ROOM_LOCKED' | 'DUPLICATE_NAME' | 'UNAUTHORIZED' | 'AGENTS_DISABLED' | 'STALE_ROUND'
  | 'TOO_FEW_SEATS' | 'SEAT_MISSING' | 'PAIR_EXPIRED' | 'SPECTATORS_FULL' | 'RATE_LIMIT' | 'ROOM_LIMIT' | 'ROOM_CLOSED' | 'ALREADY_APPLIED' | 'NOT_FINISHED' | 'NOT_UNDERSTOOD'
  | 'CONNECTION_LOST' | 'INTERNAL';
export type Failure = { type: 'error'; code: ErrorCode; seq?: number; params?: Record<string, number | string> };
export type Ack = { type: 'ack'; seq: number; view: View; serverTime: number; pair?: { code: string; expires: number }; replay?: Replay; proposal?: Proposal; talk?: Talk };
export type Snapshot = { type: 'view'; view: View; serverTime: number };
/** What a TV hears while it waits for a phone to scan it. */
export type ScreenMessage = { type: 'screen'; id: string } | { type: 'paired'; admission: Admission };
export type ServerMessage = Failure | Ack | Snapshot;
export type { GameEvent };
