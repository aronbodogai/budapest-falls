import { bridgeAt, hexAt, type Loot } from './board';
import type { EncounterId } from './encounters';
import { effectOf, traitSkills, type ItemId, type RecipeId, type Skill, type Trait } from './items';
import type { Settings } from './settings';

export const lastRound = 14;
export const landingRound = 12;
export const announceRound = 4;
export const nightRound = 8;
export const twistRounds = [2, 4, 6, 8, 10];
export const maxHealth = 5;
export const baseSlots = 6;
export const questionsPerRound = 2;
export const seconds = { home: 90, event: 20, tell: 25, twist: 14, together: 4 };

export type Ride = 'foot' | 'bike' | 'car';
/** Searching homes is always possible; -1 stands for them. */
export type Quiet = { type: 'search'; place: number } | { type: 'hide' } | { type: 'rest' };
export type Act = Quiet
  | { type: 'move'; to: number; ride: Ride; then?: Quiet }
  | { type: 'fight' } | { type: 'signal' } | { type: 'clear' } | { type: 'board' } | { type: 'stay' }
  | { type: 'craft'; recipe: RecipeId } | { type: 'help'; target: string } | { type: 'attack'; target: string };
/** What the AI wrote before the dice fell, one sentence for each way it can end. */
export type Stories = { success: string; cost: string; trouble: string };
export type Pick = { act: Act; words?: string; stories?: Stories };
export type Answer = { choice: string } | { choice: 'own'; skill: Skill; words: string; stories?: Stories };

export type Play =
  | { type: 'home'; hex: number; trait: Trait }
  | { type: 'act' } & Pick
  | { type: 'answer'; answer: Answer }
  | { type: 'use'; item: ItemId; target?: string }
  | { type: 'ready_item'; item: ItemId | null }
  | { type: 'wear'; item: ItemId | null }
  | { type: 'drop'; item: ItemId } | { type: 'take'; item: ItemId }
  | { type: 'invite'; to: string } | { type: 'accept'; from: string } | { type: 'decline'; from: string } | { type: 'leave' }
  | { type: 'offer'; to: string; item: ItemId } | { type: 'reply'; from: string; item: ItemId | null } | { type: 'settle'; to: string; yes: boolean }
  | { type: 'refuse_goal' } | { type: 'infected_goal' } | { type: 'vote'; leave: boolean } | { type: 'radio'; hex: number; to: string } | { type: 'ask' } | { type: 'done' };

export type Goal =
  | { type: 'medicines' } | { type: 'last' } | { type: 'infected' } | { type: 'visit'; hex: number; done: boolean }
  | { type: 'keepsake'; hex: number; to: number; step: 0 | 1 | 2 } | { type: 'kill'; target: string; done: boolean };
export type Status = 'up' | 'down' | 'dead' | 'aboard' | 'left';
export type Player = {
  id: string; trait: Trait; home: number; settled: boolean; start: number; hex: number; health: number; status: Status;
  items: ItemId[]; ready: ItemId | null; worn: ItemId | null;
  bite: { round: number; dies: number; delayed: boolean } | null;
  goal: Goal; refused: boolean; group: string | null;
  pick: Pick | null; answer: Answer | null; done: boolean; used: boolean; asked: number; vote: boolean;
  boost: Partial<Record<Skill, number>>; quietRounds: number; helped: number;
  /** Hexes whose exact hordes this player knows this round. */
  known: number[]; downRound: number; downedBy: string | null; escapedRound: number;
};
/** Something that happened. Without `only` everyone involved knows it; `all` puts it on the TV. */
export type Fact = { code: string; item?: ItemId; count?: number; hex?: number; who?: string; only?: string; all?: true };
export type RollPart = { code: 'trait' | 'item' | 'boost' | 'group' | 'night' | 'danger' | 'rain'; value: number; item?: ItemId };
export type Tier = 'success' | 'cost' | 'trouble';
export type Roll = { dice: [number, number]; parts: RollPart[]; total: number; tier: Tier };
export type Entry = { ids: string[]; act: string; hex: number; place?: number; roll?: Roll; facts: Fact[]; story?: string; words?: string;
  encounter?: EncounterId; choice?: string; against?: { id: string; roll: Roll } };
/** Players on the road together. `path` starts where they were and ends where they are now. */
export type Trip = { ids: string[]; path: number[]; rest: number[]; ride: Ride; then: Record<string, Quiet>;
  encounter: EncounterId | null; entry: number };
export type TwistType = 'horde' | 'bridge' | 'supply' | 'survivor' | 'rain' | 'blackout' | 'radio' | 'exit';
export type Twist = { type: TwistType; hex: number; strength: number };
export type Swap = { from: string; to: string; give: ItemId; back: ItemId | null; replied: boolean };
export type Phase = 'home' | 'choose' | 'event' | 'tell' | 'twist' | 'finished';
export type Match = {
  seed: string; rng: number; settings: Settings; startedAt: number; phase: Phase; round: number; deadline: number | null;
  players: Player[]; zombies: Record<number, number>; bridges: ('open' | 'blocked')[];
  exits: number[]; exit: number; empty: Record<string, number>; drops: Record<number, ItemId[]>; survivors: number[];
  weather: 'clear' | 'rain' | 'blackout'; radioOn: boolean;
  report: Entry[]; trips: Trip[]; swaps: Swap[]; invites: { from: string; to: string }[];
  twists: Twist[]; twist: (Twist & { title?: string; text?: string }) | null; fallen: number;
  /** Encounters nobody has met yet come first. */
  met: EncounterId[];
  history: { round: number; facts: Fact[] }[];
};

export const playerOf = (match: Match, id: string | undefined) => match.players.find(player => player.id === id);
export const isNight = (match: { round: number; weather: Match['weather'] }) => match.round >= nightRound || match.weather === 'blackout';
export const level = (round: number) => Math.min(5, Math.ceil(round / 3));
export const hordeAt = (match: Match, hex: number) => match.zombies[hex] ?? 0;
export const slotsOf = (player: Player) => baseSlots + (player.worn ? effectOf(player.worn).slots ?? 0 : 0);
export const announced = (match: Match) => match.round >= announceRound;
export const boarding = (match: Match, hex: number) => match.round >= landingRound && hex === match.exit;
/** Infection level of a hex, 0 when it is clear. Soldiers at the landing place fall back every round. */
export function dangerAt(match: Match, hex: number, act?: string): number {
  const horde = hordeAt(match, hex);
  const infected = horde ? Math.max(1, Math.ceil(horde / 3)) : 0;
  return act === 'board' ? Math.max(infected, [0, 1, 3][match.round - landingRound] ?? 0) : infected;
}
/** Everyone in the group who stands in the same hex and is on their feet, the player included. */
export function party(match: Match, player: Player): Player[] {
  if (!player.group) return [player];
  return match.players.filter(other => other === player || other.group === player.group && other.hex === player.hex && other.status === 'up');
}
export const near = (a: Player, b: Player) => a.hex === b.hex || hexAt(a.hex).near.includes(b.hex);
export function rangeOf(match: Match, player: Player, ride: Ride): number {
  const range = ride === 'car' ? 10 : ride === 'bike' ? 6 : 4;
  return match.weather === 'rain' ? range - 1 : range;
}
export const canRide = (player: Player, ride: Ride) => ride === 'foot' || player.items.includes(ride === 'bike' ? 'bike' : 'fuel');
export const shutFor = (match: Match, players: readonly Player[]) => (hex: number) => {
  const bridge = bridgeAt(hex);
  return bridge !== undefined && match.bridges[bridge] === 'blocked' && !players.some(player => player.items.some(item => effectOf(item).opens));
};

export const skillOf: Partial<Record<Act['type'], Skill>> = { search: 'search', fight: 'fight', hide: 'hide', signal: 'talk', board: 'run', move: 'run', attack: 'fight' };
/** The bonuses for one roll. Any member's trait and ready item can count, but only the best one of each. */
export function bonuses(match: Match, players: readonly Player[], skill: Skill, danger: number, grouped: boolean): RollPart[] {
  const parts: RollPart[] = [];
  if (players.some(player => traitSkills[player.trait].includes(skill))) parts.push({ code: 'trait', value: 2 });
  let best: RollPart | null = null;
  for (const { ready } of players) {
    const value = ready ? effectOf(ready).ready?.[skill] ?? 0 : 0;
    if (value > (best?.value ?? 0)) best = { code: 'item', value, item: ready! };
  }
  if (best) parts.push(best);
  const boost = Math.max(...players.map(player => player.boost[skill] ?? 0));
  if (boost) parts.push({ code: 'boost', value: boost });
  if (grouped && players.length > 1) parts.push({ code: 'group', value: Math.min(3, players.length - 1) });
  if (skill === 'hide' && isNight(match)) parts.push({ code: 'night', value: 2 });
  if (skill === 'hide' && match.weather === 'rain') parts.push({ code: 'rain', value: 1 });
  if (danger) parts.push({ code: 'danger', value: -danger });
  return parts;
}
export const sumOf = (parts: readonly RollPart[]) => parts.reduce((sum, part) => sum + part.value, 0);
export const tierOf = (total: number): Tier => total >= 10 ? 'success' : total >= 7 ? 'cost' : 'trouble';
/** Chances in whole percent that add up to 100. */
export function oddsFor(bonus: number): Record<Tier, number> {
  const count = { success: 0, cost: 0, trouble: 0 };
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) count[tierOf(a + b + bonus)]++;
  const success = Math.round(count.success / 0.36);
  const trouble = Math.round(count.trouble / 0.36);
  return { success, trouble, cost: 100 - success - trouble };
}
export const riskyPlace = (hex: number, place: number): number => (hexAt(hex).places[place]?.[1] as Loot | undefined) === 'weapons' ? 1 : 0;
export const placeKey = (hex: number, place: number) => hex + ':' + place;
/** A shop can be searched twice, the homes of a hex three times. */
export const searchesLeft = (match: Match, hex: number, place: number) => (place < 0 ? 3 : 2) - (match.empty[placeKey(hex, place)] ?? 0);
