import { apart, board, bridgeAt, hexAt, hexes, isHex, route, spreadFrom } from './board';
import { encounterOf } from './encounters';
import { effectOf, loot, recipes, traits, type ItemId } from './items';
import { below, chance, pick, shuffled, weighted } from './rng';
import { besideBridge, resolveActions, resolveMoves, takeOut } from './resolve';
import { defaultSettings, type Settings } from './settings';
import { boarding, canRide, dangerAt, hordeAt, landingRound, maxHealth, near, party, playerOf, questionsPerRound, rangeOf, searchesLeft, seconds, shutFor, slotsOf, twistRounds,
  type Act, type Goal, type Match, type Play, type Player, type Quiet } from './state';
import { applyTwist, firstOutbreaks, possibleTwists, spread } from './world';

export type GameEvent = { at: number } & ({ type: 'tick' } | { type: 'play'; id: string; play: Play }
  /** The director's answer: which of the possible twists, and the story for it. */
  | { type: 'twist'; index: number; title: string; text: string });
export type Refusal = 'WRONG_PHASE' | 'NOT_POSSIBLE' | 'OUT_OF_RANGE' | 'BRIDGE_BLOCKED' | 'NOTHING_LEFT' | 'INFECTED_HERE' | 'NO_ITEM' | 'NO_SPACE' | 'TOO_FAR' | 'ALREADY_USED' | 'BAD_TARGET';
export type Score = { id: string; points: number; escape: number; shared: number; goal: number; goalDone: boolean };

const freeAgain = { pick: null, answer: null, done: false, used: false, asked: 0, vote: false };

function dealGoal(match: Match, player: Player, not?: Goal['type']): Goal {
  const kinds = (['medicines', 'visit', 'keepsake', 'last'] as const).filter(item => item !== not);
  const taken = (kind: Goal['type']) => match.players.filter(other => other.goal.type === kind).length;
  // At the start everyone gets a different goal for as long as there are any left.
  const type = pick(match, not ? kinds : kinds.filter(kind => taken(kind) === Math.min(...kinds.map(taken))));
  const places = (from: number, min: number, max: number) => hexes.map((_, id) => id)
    .filter(id => hexAt(id).busy >= 10 && bridgeAt(id) === undefined && apart(id, from) >= min && apart(id, from) <= max);
  if (type === 'visit') return { type, hex: pick(match, places(player.home, 9, 14)), done: false };
  if (type === 'keepsake') {
    const hex = pick(match, places(player.home, 5, 8));
    return { type, hex, to: pick(match, places(hex, 5, 8)), step: 0 };
  }
  return { type };
}

export function startMatch(ids: readonly string[], settings: Settings, seed: string, at: number): Match {
  const match: Match = { seed, rng: 0, settings: { ...defaultSettings, ...settings }, startedAt: at, phase: 'home', round: 0, deadline: at + seconds.home * 1000, players: [],
    zombies: {}, bridges: board.bridges.map(() => 'open'), exits: [], exit: 0, empty: {}, drops: {}, survivors: [], weather: 'clear', radioOn: false,
    report: [], trips: [], swaps: [], invites: [], twists: [], twist: null, fallen: 0, met: [], history: [] };
  for (const { hex } of shuffled(match, board.exits)) if (match.exits.length < 3 && match.exits.every(other => apart(hex, other) >= 9)) match.exits.push(hex);
  match.exit = pick(match, match.exits);
  for (const index of shuffled(match, board.bridges.map((_, bridge) => bridge)).slice(0, 2)) match.bridges[index] = 'blocked';

  // Homes are spread out: every next one is the best of forty random ones, as far as possible from the others.
  const homely = hexes.map((_, id) => id).filter(id => hexAt(id).busy >= 8 && ['homes', 'shops', 'tram'].includes(hexAt(id).kind) && match.exits.every(exit => apart(id, exit) >= 5));
  const homes: number[] = [];
  for (const _ of ids) {
    const tries = Array.from({ length: 40 }, () => pick(match, homely));
    const room = (id: number) => Math.min(12, ...homes.map(home => apart(home, id)));
    homes.push(tries.reduce((best, id) => room(id) > room(best) ? id : best));
  }
  ids.forEach((id, index) => {
    const home = homes[index]!;
    const player: Player = { id, trait: traits[(index + below(match, traits.length)) % traits.length]!, home, settled: false, start: home, hex: home, health: maxHealth, status: 'up',
      items: shuffled(match, [...new Set(loot.start)]).slice(0, 2), ready: null, worn: null, bite: null, goal: { type: 'last' }, refused: false, group: null, boost: {}, quietRounds: 0,
      helped: 0, known: [], downRound: 0, downedBy: null, escapedRound: 0, ...freeAgain };
    player.goal = dealGoal(match, player);
    match.players.push(player);
  });
  if (match.settings.killGoals && ids.length >= 4 && chance(match) < 0.6) {
    const [killer, target] = shuffled(match, match.players);
    killer!.goal = { type: 'kill', target: target!.id, done: false };
  }
  return match;
}

/** Where a player may put their home: any lived-in hex near the part of the city they were given. */
export const homeChoices = (match: Match, player: Player) => [...spreadFrom(player.start, 3).keys()]
  .filter(id => bridgeAt(id) === undefined && match.exits.every(exit => apart(id, exit) >= 4));

function startRound(match: Match, at: number) {
  match.phase = 'choose';
  match.round++;
  match.deadline = at + match.settings.chooseSeconds * 1000;
  match.swaps = [];
  match.invites = [];
  for (const player of match.players) Object.assign(player, structuredClone(freeAgain));
  if (!match.players.some(player => player.status === 'up')) match.deadline = at + 20_000;
}

function endRound(match: Match, at: number) {
  const over = resolveActions(match);
  match.history.push({ round: match.round, facts: match.report.flatMap(entry => entry.facts.filter(fact => fact.all)) });
  for (const player of match.players) Object.assign(player, { boost: {}, done: false, known: [] });
  if (over) {
    match.phase = 'finished';
    match.deadline = null;
    return;
  }
  spread(match);
  match.weather = 'clear';
  match.radioOn = false;
  match.twist = null;
  match.twists = twistRounds.includes(match.round) ? possibleTwists(match) : [];
  match.phase = 'tell';
  match.deadline = at + seconds.tell * 1000;
}

function tick(match: Match, at: number) {
  switch (match.phase) {
    case 'home':
      firstOutbreaks(match);
      return startRound(match, at);
    case 'choose':
      if (!resolveMoves(match)) return endRound(match, at);
      match.phase = 'event';
      match.deadline = at + seconds.event * 1000;
      return;
    case 'event': return endRound(match, at);
    case 'tell':
      if (!match.twists.length) return startRound(match, at);
      match.twist ??= weighted(match, match.twists, twist => ['horde', 'supply', 'survivor'].includes(twist.type) ? 2 : 1);
      applyTwist(match, match.twist);
      match.phase = 'twist';
      match.deadline = at + seconds.twist * 1000;
      for (const player of match.players) player.done = false;
      return;
    case 'twist': return startRound(match, at);
  }
}

function refuseQuiet(match: Match, player: Player, act: Quiet, hex: number): Refusal | null {
  if (act.type === 'rest' && hordeAt(match, hex)) return 'INFECTED_HERE';
  if (act.type !== 'search') return null;
  if (act.place >= hexAt(hex).places.length || bridgeAt(hex) !== undefined && act.place < 0) return 'NOT_POSSIBLE';
  // Whether a place further away is empty turns out only when you get there.
  return hex !== player.hex || searchesLeft(match, hex, act.place) > 0 ? null : 'NOTHING_LEFT';
}

export function refuseAct(match: Match, player: Player, act: Act): Refusal | null {
  switch (act.type) {
    case 'stay': return null;
    case 'search': case 'hide': case 'rest': return refuseQuiet(match, player, act, player.hex);
    case 'fight': return hordeAt(match, player.hex) ? null : 'NOT_POSSIBLE';
    case 'signal': return bridgeAt(player.hex) === undefined ? null : 'NOT_POSSIBLE';
    case 'clear': return match.bridges.some((state, index) => state === 'blocked' && besideBridge(player.hex, index)) ? null : 'NOT_POSSIBLE';
    case 'board': return boarding(match, player.hex) ? null : 'NOT_POSSIBLE';
    case 'craft': {
      const recipe = recipes.find(item => item.id === act.recipe)!;
      return [...recipe.needs, ...recipe.keeps].every(item => player.items.includes(item)) ? null : 'NO_ITEM';
    }
    case 'attack': {
      const target = playerOf(match, act.target);
      if (!target || target === player || !['up', 'down'].includes(target.status)) return 'BAD_TARGET';
      return target.hex === player.hex ? null : 'TOO_FAR';
    }
    case 'help': {
      if (act.target === 'survivor') return match.survivors.includes(player.hex) ? null : 'BAD_TARGET';
      const target = playerOf(match, act.target);
      if (!target || target.status !== 'down') return 'BAD_TARGET';
      if (!near(player, target)) return 'TOO_FAR';
      return player.items.includes('medicine') ? null : 'NO_ITEM';
    }
    case 'move': {
      if (!isHex(act.to) || act.to === player.hex) return 'NOT_POSSIBLE';
      // One can of fuel or one crowbar is enough for everyone who sets out together.
      const together = party(match, player);
      if (!(act.ride === 'car' ? together.some(other => canRide(other, 'car')) : canRide(player, act.ride))) return 'NO_ITEM';
      const infected = (hex: number) => hordeAt(match, hex) > 0;
      const range = rangeOf(match, player, act.ride);
      const shut = shutFor(match, together);
      const path = route(player.hex, act.to, range, shut, infected);
      if (!path) return shut(act.to) || route(player.hex, act.to, range, () => false, infected) ? 'BRIDGE_BLOCKED' : 'OUT_OF_RANGE';
      if (!act.then) return null;
      return path.length <= 3 ? refuseQuiet(match, player, act.then, act.to) : 'OUT_OF_RANGE';
    }
  }
}

export function refusePlay(match: Match, id: string, play: Play): Refusal | null {
  const player = playerOf(match, id);
  if (!player || match.phase === 'finished') return 'WRONG_PHASE';
  if (play.type === 'done') return match.phase === 'tell' || match.phase === 'twist' ? null : 'WRONG_PHASE';
  if (play.type === 'home') return match.phase !== 'home' ? 'WRONG_PHASE' : homeChoices(match, player).includes(play.hex) ? null : 'OUT_OF_RANGE';
  if (play.type === 'answer') {
    const trip = match.trips.find(item => item.encounter && item.ids.includes(id));
    if (match.phase !== 'event' || !trip) return 'WRONG_PHASE';
    const { choice } = play.answer;
    return ['walk', 'own'].includes(choice) || encounterOf(trip.encounter!).choices.some(item => item.id === choice) ? null : 'NOT_POSSIBLE';
  }
  if (match.phase !== 'choose') return 'WRONG_PHASE';
  if (play.type === 'ask') return player.asked < questionsPerRound ? null : 'ALREADY_USED';
  if (play.type === 'vote') return player.status === 'aboard' ? null : 'NOT_POSSIBLE';
  if (play.type === 'radio') {
    if (player.status !== 'dead' || !isHex(play.hex)) return 'NOT_POSSIBLE';
    return player.used ? 'ALREADY_USED' : playerOf(match, play.to)?.status === 'up' ? null : 'BAD_TARGET';
  }
  if (player.status !== 'up') return 'NOT_POSSIBLE';
  const other = 'to' in play ? playerOf(match, play.to) : 'from' in play ? playerOf(match, play.from) : undefined;
  switch (play.type) {
    case 'act': return refuseAct(match, player, play.act);
    case 'use': {
      const effect = effectOf(play.item);
      if (!player.items.includes(play.item)) return 'NO_ITEM';
      if (player.used) return 'ALREADY_USED';
      if (!effect.heal && !effect.boost && !effect.lure && !effect.destroy && !effect.reveal) return 'NOT_POSSIBLE';
      const target = play.target ? playerOf(match, play.target) : player;
      if (!target || target !== player && (!effect.heal || !player.group || target.group !== player.group || target.status !== 'up')) return 'BAD_TARGET';
      if (target.hex !== player.hex) return 'TOO_FAR';
      if ((effect.lure || effect.destroy) && !effect.boost && !effect.heal && !hordeAt(match, player.hex)) return 'NOT_POSSIBLE';
      return null;
    }
    case 'ready_item': return play.item === null || player.items.includes(play.item) ? effectOf(play.item ?? 'torch').ready ? null : 'NOT_POSSIBLE' : 'NO_ITEM';
    case 'wear': {
      if (play.item !== null && !player.items.includes(play.item)) return 'NO_ITEM';
      if (play.item !== null && !effectOf(play.item).slots) return 'NOT_POSSIBLE';
      const count = player.items.length - (play.item ? 1 : 0) + (player.worn ? 1 : 0);
      return count <= slotsOf({ ...player, worn: play.item }) ? null : 'NO_SPACE';
    }
    case 'drop': return player.items.includes(play.item) ? null : 'NO_ITEM';
    case 'take': return !match.drops[player.hex]?.includes(play.item) ? 'NO_ITEM' : player.items.length < slotsOf(player) ? null : 'NO_SPACE';
    case 'invite': return !other || other === player || other.status !== 'up' || other.group && other.group === player.group ? 'BAD_TARGET' : near(player, other) ? null : 'TOO_FAR';
    case 'accept': return match.invites.some(item => item.from === play.from && item.to === id) && other?.status === 'up' && near(player, other) ? null : 'BAD_TARGET';
    case 'decline': return match.invites.some(item => item.from === play.from && item.to === id) ? null : 'BAD_TARGET';
    case 'leave': return player.group ? null : 'NOT_POSSIBLE';
    case 'offer': return !player.items.includes(play.item) ? 'NO_ITEM' : !other || other === player || !player.group || other.group !== player.group ? 'BAD_TARGET' : other.hex === player.hex ? null : 'TOO_FAR';
    case 'reply': {
      const swap = match.swaps.find(item => item.from === play.from && item.to === id && !item.replied);
      if (!swap || !other?.items.includes(swap.give) || other.hex !== player.hex) return 'BAD_TARGET';
      if (play.item) return player.items.includes(play.item) ? null : 'NO_ITEM';
      return player.items.length < slotsOf(player) ? null : 'NO_SPACE';
    }
    case 'settle': {
      const swap = match.swaps.find(item => item.from === id && item.to === play.to);
      if (!swap || play.yes && !swap.replied) return 'BAD_TARGET';
      if (!play.yes) return null;
      return player.items.includes(swap.give) && other!.items.includes(swap.back!) && other!.hex === player.hex ? null : 'NO_ITEM';
    }
    case 'refuse_goal': return player.refused || match.round > 2 || player.goal.type === 'infected' ? 'ALREADY_USED' : null;
    case 'infected_goal': return player.bite && player.goal.type !== 'infected' ? null : 'NOT_POSSIBLE';
  }
}

function useItem(match: Match, player: Player, target: Player, item: ItemId) {
  const effect = effectOf(item);
  if (!effect.keep) takeOut(player, item);
  player.used = true;
  target.health = Math.min(maxHealth, target.health + (effect.heal ?? 0));
  if (effect.heal && target !== player) player.helped++;
  if (effect.delay && target.bite && !target.bite.delayed) target.bite = { ...target.bite, dies: target.bite.dies + 2, delayed: true };
  for (const [skill, value] of Object.entries(effect.boost ?? {})) player.boost[skill as keyof Player['boost']] = Math.max(player.boost[skill as keyof Player['boost']] ?? 0, value);
  if (effect.reveal) player.known = [...new Set([...player.known, ...spreadFrom(player.hex, effect.reveal).keys()])];
  const horde = hordeAt(match, player.hex);
  const gone = Math.min(horde, (effect.lure ?? 0) + (effect.destroy ?? 0));
  if (!gone) return;
  if (horde > gone) match.zombies[player.hex] = horde - gone; else delete match.zombies[player.hex];
  if (!effect.lure) return;
  const next = hexAt(player.hex).near.find(hex => !match.players.some(other => other.hex === hex));
  if (next !== undefined) match.zombies[next] = Math.min(9, hordeAt(match, next) + gone);
}

function applyPlay(match: Match, player: Player, play: Play, at: number) {
  const leaveGroup = () => {
    const rest = match.players.filter(other => other !== player && other.group && other.group === player.group);
    if (rest.length === 1) rest[0]!.group = null;
    player.group = null;
    match.swaps = match.swaps.filter(swap => swap.from !== player.id && swap.to !== player.id);
  };
  const together = (from: string) => {
    leaveGroup();
    const other = playerOf(match, from)!;
    other.group ??= 'g' + match.round + '.' + match.players.indexOf(other);
    player.group = other.group;
  };
  switch (play.type) {
    case 'home': Object.assign(player, { home: play.hex, hex: play.hex, trait: play.trait, settled: true }); break;
    case 'act': player.pick = { act: play.act, words: play.words, stories: play.stories }; break;
    case 'answer': player.answer = play.answer; break;
    case 'done': player.done = true; break;
    case 'ask': player.asked++; break;
    case 'vote': player.vote = play.leave; player.done = true; break;
    case 'radio': {
      const target = playerOf(match, play.to)!;
      target.known = [...new Set([...target.known, play.hex, ...hexAt(play.hex).near])];
      player.used = true;
      player.helped++;
      break;
    }
    case 'use': useItem(match, player, play.target ? playerOf(match, play.target)! : player, play.item); break;
    case 'ready_item': player.ready = play.item; break;
    case 'wear': {
      const old = player.worn;
      if (play.item) takeOut(player, play.item);
      player.worn = play.item;
      if (old) player.items.push(old);
      break;
    }
    case 'drop': takeOut(player, play.item); (match.drops[player.hex] ??= []).push(play.item); break;
    case 'take': {
      const pile = match.drops[player.hex]!;
      pile.splice(pile.indexOf(play.item), 1);
      if (!pile.length) delete match.drops[player.hex];
      player.items.push(play.item);
      break;
    }
    case 'invite': if (!match.invites.some(item => item.from === player.id && item.to === play.to)) match.invites.push({ from: player.id, to: play.to }); break;
    case 'accept': match.invites = match.invites.filter(item => item.from !== play.from || item.to !== player.id); together(play.from); break;
    case 'decline': match.invites = match.invites.filter(item => item.from !== play.from || item.to !== player.id); break;
    case 'leave': leaveGroup(); break;
    case 'offer': match.swaps = [...match.swaps.filter(swap => swap.from !== player.id), { from: player.id, to: play.to, give: play.item, back: null, replied: false }]; break;
    case 'reply': {
      const swap = match.swaps.find(item => item.from === play.from && item.to === player.id)!;
      if (play.item) { Object.assign(swap, { back: play.item, replied: true }); break; }
      takeOut(playerOf(match, play.from)!, swap.give);
      player.items.push(swap.give);
      match.swaps = match.swaps.filter(item => item !== swap);
      break;
    }
    case 'settle': {
      const swap = match.swaps.find(item => item.from === player.id && item.to === play.to)!;
      if (play.yes) {
        const other = playerOf(match, play.to)!;
        takeOut(player, swap.give);
        takeOut(other, swap.back!);
        player.items.push(swap.back!);
        other.items.push(swap.give);
      }
      match.swaps = match.swaps.filter(item => item !== swap);
      break;
    }
    case 'refuse_goal': player.goal = dealGoal(match, player, player.goal.type); player.refused = true; break;
    case 'infected_goal': player.goal = { type: 'infected' }; break;
  }
  if (match.phase === 'home' && match.players.every(item => item.settled) || match.phase === 'event' && match.trips.every(trip => !trip.encounter || trip.ids.every(id => playerOf(match, id)!.answer))
    || (match.phase === 'tell' || match.phase === 'twist') && match.players.every(item => item.done)) return tick(match, at);
  // Once everyone has chosen, a few seconds are left to change your mind.
  if (match.phase === 'choose' && (play.type === 'act' || play.type === 'vote') && match.players.every(item => item.status === 'up' ? item.pick : item.status !== 'aboard' || item.done)) {
    match.deadline = Math.min(match.deadline!, at + seconds.together * 1000);
  }
}

/** The only way a game changes. The same events from the same seed always give the same game. */
export function applyEvent(before: Match, event: GameEvent): Match {
  const match = structuredClone(before);
  if (event.type === 'tick') tick(match, event.at);
  else if (event.type === 'twist') {
    const twist = match.twists[event.index];
    if (match.phase === 'tell' && twist && !match.twist) match.twist = { ...twist, title: event.title, text: event.text };
  } else if (!refusePlay(match, event.id, event.play)) applyPlay(match, playerOf(match, event.id)!, event.play, event.at);
  return match;
}

export function goalReached(match: Match, player: Player): boolean {
  const { goal } = player;
  const escaped = player.status === 'aboard';
  switch (goal.type) {
    case 'medicines': return escaped && player.items.filter(item => item === 'medicine').length >= 2;
    case 'last': return escaped && match.players.filter(other => other.status === 'aboard').length > 1 && match.players.every(other => other.status !== 'aboard' || other.escapedRound <= player.escapedRound);
    case 'infected': return escaped && player.bite !== null;
    case 'visit': case 'kill': return goal.done;
    case 'keepsake': return goal.step === 2;
  }
}
export const goalWorth = (goal: Goal) => goal.type === 'infected' || goal.type === 'kill' ? 15 : 10;

/** Best first. Ties go to who helped more people, then who has more health; after that the place is shared. */
export function rankingOf(match: Match): Score[] {
  const shared = 3 * match.players.filter(player => player.status === 'aboard' && !player.bite).length;
  return match.players.map(player => {
    const escape = player.status === 'aboard' ? 10 : 0;
    const goalDone = goalReached(match, player);
    const goal = goalDone ? goalWorth(player.goal) : 0;
    return { id: player.id, points: escape + shared + goal, escape, shared, goal, goalDone };
  }).sort((a, b) => b.points - a.points || playerOf(match, b.id)!.helped - playerOf(match, a.id)!.helped || playerOf(match, b.id)!.health - playerOf(match, a.id)!.health);
}

export type Replay = { version: 1; seats: { id: string; name: string }[]; settings: Settings; seed: string; startedAt: number; events: GameEvent[]; ranking: Score[] };
export const replayMatch = (replay: Replay): Match => replay.events.reduce(applyEvent, startMatch(replay.seats.map(seat => seat.id), replay.settings, replay.seed, replay.startedAt));
export { dangerAt, landingRound };
