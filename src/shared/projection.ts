import { hexAt, bridgeAt } from '../engine/board';
import { encounterOf, type EncounterId } from '../engine/encounters';
import { goalReached, goalWorth, homeChoices, rankingOf, type Score } from '../engine/game';
import type { ItemId, Skill, Trait } from '../engine/items';
import { roadDanger } from '../engine/resolve';
import type { Settings } from '../engine/settings';
import { announced, bonuses, dangerAt, hordeAt, isNight, level, party, playerOf, questionsPerRound, searchesLeft, slotsOf, type Act, type Answer, type Entry, type Fact,
  type Goal, type Match, type Phase, type Pick, type Player, type Ride, type RollPart, type Status, type Twist } from '../engine/state';
import { infectedShare } from '../engine/world';
import type { Access, Role } from './protocol';

export type Seat = { id: string; name: string; kind: 'human' | 'agent' | 'bot'; look: number };
export type Proposal = { round: number; phase: Phase; act?: Act; answer?: Answer; words: string; pick?: Pick; byAi: boolean };
export type Talk = { round: number; question: string; answer: string | null };
export type RoomModel = { code: string; seats: Seat[]; settings: Settings; allowAgents: boolean; revision: number; match: Match | null;
  proposals: Record<string, Proposal>; talks: Record<string, Talk[]>; ai: boolean };

export type PersonView = { id: string; hex: number; trait: Trait; status: Status; hurt: boolean; ready: ItemId | null; group: string | null; chosen: boolean;
  /** Only for you, your group, and everyone once the game is over. */
  health: number | null;
  cough: boolean };
export type Secrets = { id: string; items: ItemId[]; goal: Goal; goalDone: boolean; bitten: boolean; killedBy: string | null };
export type EncounterView = { id: EncounterId; hex: number; ids: string[]; choices: { id: string; skill: Skill; parts: RollPart[] }[]; own: Record<Skill, RollPart[]>;
  answers: { id: string; choice: string }[]; mine: Answer | null };
export type MeView = {
  items: ItemId[]; slots: number; worn: ItemId | null; used: boolean; questions: number; pick: { act: Act; words?: string } | null; done: boolean; vote: boolean;
  goal: Goal; goalDone: boolean; goalWorth: number; mayRefuse: boolean; bite: { dies: number; delayed: boolean } | null; settled: boolean;
  /** Homes to pick from, before round 1. */
  homes: number[];
  here: { drops: ItemId[]; homesLeft: number; placesLeft: number[]; danger: number };
  parts: Record<Skill, RollPart[]> & { board: RollPart[] };
  mates: { id: string; act: Act | null }[];
  invitesIn: string[]; invitesOut: string[];
  swapIn: { from: string; give: ItemId; replied: boolean }[]; swapOut: { to: string; give: ItemId; back: ItemId | null; replied: boolean } | null;
  encounter: EncounterView | null; report: Entry[]; proposal: Proposal | null; talks: Talk[];
};
export type MatchView = {
  phase: Phase; round: number; deadline: number | null; night: boolean; weather: Match['weather']; radioOn: boolean; level: number; infected: number; fallen: number;
  /** Hex and size. Size 0 means infected, but nobody told you how many. */
  zombies: [number, number][];
  bridges: Match['bridges']; exits: number[]; exit: number | null; survivors: number[]; dropHexes: number[];
  players: PersonView[]; news: Fact[]; trips: { ids: string[]; path: number[]; ride: Ride; encounter: EncounterId | null }[];
  twist: Match['twist']; twistDue: boolean; ranking: Score[] | null; secrets: Secrets[] | null; history: Match['history'];
};
export type View = { code: string; revision: number; role: Role; host: boolean; seatId: string | null; seats: Seat[]; settings: Settings; allowAgents: boolean; ai: boolean;
  match: MatchView | null; me: MeView | null };

const skills: Skill[] = ['help', 'run', 'fix', 'fight', 'search', 'talk', 'hide'];

function encounterView(match: Match, player: Player): EncounterView | null {
  const trip = match.phase === 'event' && match.trips.find(item => item.encounter && item.ids.includes(player.id));
  if (!trip) return null;
  const walkers = trip.ids.map(id => playerOf(match, id)!);
  const parts = (skill: Skill) => bonuses(match, walkers, skill, roadDanger(match), false);
  return { id: trip.encounter!, hex: player.hex, ids: trip.ids, choices: encounterOf(trip.encounter!).choices.map(({ id, skill }) => ({ id, skill, parts: parts(skill) })),
    own: Object.fromEntries(skills.map(skill => [skill, parts(skill)])) as Record<Skill, RollPart[]>,
    answers: walkers.filter(other => other !== player && other.answer).map(other => ({ id: other.id, choice: other.answer!.choice })), mine: player.answer };
}

/** Facts and reports meant for someone else never leave the server. */
const reportFor = (match: Match, id: string) => match.report.filter(entry => entry.ids.includes(id))
  .map(entry => ({ ...entry, facts: entry.facts.filter(fact => !fact.only || fact.only === id) }));

function meView(room: RoomModel, match: Match, player: Player): MeView {
  const group = player.status === 'up' ? party(match, player) : [player];
  const danger = dangerAt(match, player.hex);
  const parts = (skill: Skill, act?: string) => bonuses(match, group, skill, dangerAt(match, player.hex, act), skill === 'fight' || act === 'board');
  const swapOut = match.swaps.find(swap => swap.from === player.id);
  const proposal = room.proposals[player.id];
  return {
    items: player.items, slots: slotsOf(player), worn: player.worn, used: player.used, questions: questionsPerRound - player.asked, pick: player.pick && { act: player.pick.act, words: player.pick.words },
    done: player.done, vote: player.vote, goal: player.goal, goalDone: goalReached(match, player), goalWorth: goalWorth(player.goal), settled: player.settled,
    mayRefuse: !player.refused && match.round <= 2, bite: player.bite && { dies: player.bite.dies, delayed: player.bite.delayed },
    homes: match.phase === 'home' ? homeChoices(match, player) : [],
    here: { drops: match.drops[player.hex] ?? [], homesLeft: bridgeAt(player.hex) === undefined ? searchesLeft(match, player.hex, -1) : 0,
      placesLeft: hexAt(player.hex).places.map((_, place) => searchesLeft(match, player.hex, place)), danger },
    parts: { ...Object.fromEntries(skills.map(skill => [skill, parts(skill)])) as Record<Skill, RollPart[]>, board: parts('run', 'board') },
    mates: match.players.filter(other => other !== player && player.group && other.group === player.group).map(other => ({ id: other.id, act: other.pick?.act ?? null })),
    invitesIn: match.invites.filter(item => item.to === player.id).map(item => item.from), invitesOut: match.invites.filter(item => item.from === player.id).map(item => item.to),
    swapIn: match.swaps.filter(swap => swap.to === player.id).map(({ from, give, replied }) => ({ from, give, replied })),
    swapOut: swapOut ? { to: swapOut.to, give: swapOut.give, back: swapOut.back, replied: swapOut.replied } : null,
    encounter: encounterView(match, player), report: reportFor(match, player.id),
    proposal: proposal && proposal.round === match.round && proposal.phase === match.phase ? proposal : null, talks: room.talks[player.id] ?? [],
  };
}

function matchView(match: Match, me: Player | undefined): MatchView {
  const over = match.phase === 'finished';
  const close = new Set(me && me.status === 'up' ? [me.hex, ...hexAt(me.hex).near, ...hexAt(me.hex).near.flatMap(hex => hexAt(hex).near), ...me.known] : []);
  const exact = (hex: number) => over || match.radioOn || hordeAt(match, hex) >= 6 || close.has(hex);
  return {
    phase: match.phase, round: match.round, deadline: match.deadline, night: isNight(match), weather: match.weather, radioOn: match.radioOn, level: level(match.round),
    infected: infectedShare(match), fallen: match.fallen, zombies: Object.entries(match.zombies).map(([hex, size]) => [Number(hex), exact(Number(hex)) ? size : 0]),
    bridges: match.bridges, exits: match.exits, exit: announced(match) ? match.exit : null, survivors: match.survivors, dropHexes: Object.keys(match.drops).map(Number),
    players: match.players.map(player => {
      const open = over || player === me || me && me.group !== null && me.group === player.group;
      return { id: player.id, hex: player.hex, trait: player.trait, status: player.status, hurt: player.health < 4, ready: player.ready, group: player.group,
        chosen: match.phase === 'home' ? player.settled : match.phase === 'choose' ? player.pick !== null || player.status !== 'up' : match.phase === 'event' ? player.answer !== null || !match.trips.some(trip => trip.encounter && trip.ids.includes(player.id)) : player.done,
        health: open ? player.health : null,
        cough: !!me && me !== player && me.hex === player.hex && me.status === 'up' && player.status === 'up' && !!player.bite && player.bite.dies - match.round <= 1 };
    }),
    news: match.report.flatMap(entry => entry.facts.filter(fact => fact.all)), trips: match.trips.map(({ ids, path, ride, encounter }) => ({ ids, path, ride, encounter })),
    twist: match.phase === 'twist' ? match.twist : null, twistDue: match.phase === 'tell' && match.twists.length > 0, history: match.history,
    ranking: over ? rankingOf(match) : null,
    secrets: over ? match.players.map(player => ({ id: player.id, items: player.items, goal: player.goal, goalDone: goalReached(match, player), bitten: player.bite !== null,
      killedBy: player.status === 'dead' ? player.downedBy : null })) : null,
  };
}

/** Everything a viewer may know, and nothing else. Every way to see the game goes through here. */
export function project(room: RoomModel, access: Access): View {
  const { match } = room;
  const me = access.role === 'player' && match ? playerOf(match, access.seatId) : undefined;
  return { code: room.code, revision: room.revision, role: access.role, host: access.host, seatId: access.seatId ?? null, seats: room.seats, settings: room.settings, allowAgents: room.allowAgents, ai: room.ai,
    match: match && matchView(match, me), me: match && me ? meView(room, match, me) : null };
}
