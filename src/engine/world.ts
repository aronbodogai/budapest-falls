import { apart, around, board, bridgeAt, hexAt, hexes } from './board';
import { loot } from './items';
import { below, chance, pick, shuffled, weighted } from './rng';
import { announced, hordeAt, isNight, landingRound, level, type Match, type Twist, type TwistType } from './state';

/** Soldiers keep the landing place and the hexes around it free. Until round 4 this is true for all three candidates. */
const held = (match: Match) => new Set((announced(match) ? [match.exit] : match.exits).flatMap(hex => [hex, ...hexAt(hex).near]));
/** Busy streets fall first. */
const crowd = (hex: number) => hexAt(hex).busy + 3;

export function firstOutbreaks(match: Match) {
  const safe = held(match);
  const free = hexes.map((_, id) => id).filter(id => !safe.has(id) && bridgeAt(id) === undefined && match.players.every(player => apart(id, player.home) > 3));
  const centres: number[] = [];
  while (centres.length < 6) {
    const open = free.filter(id => centres.every(centre => apart(id, centre) > 3));
    const centre = weighted(match, open, crowd);
    centres.push(centre);
    const size = 2 + below(match, 3);
    match.zombies[centre] = size;
    for (const next of hexAt(centre).near.filter(id => free.includes(id)).sort((a, b) => crowd(b) - crowd(a)).slice(0, 3)) match.zombies[next] = Math.max(1, size - 1);
  }
}

/** Every horde grows, then the infection takes new hexes beside the ones it has. */
export function spread(match: Match) {
  for (const hex of Object.keys(match.zombies)) match.zombies[Number(hex)] = Math.min(9, match.zombies[Number(hex)]! + 1);
  const safe = held(match);
  const edge = new Set(Object.keys(match.zombies).flatMap(hex => hexAt(Number(hex)).near));
  const free = (hex: number) => !hordeAt(match, hex) && !safe.has(hex);
  match.fallen = 0;
  for (let left = 8 * level(match.round) * (isNight(match) ? 2 : 1); left > 0; left--) {
    const open = [...edge].filter(free).sort((a, b) => a - b);
    if (!open.length) return;
    const hex = weighted(match, open, crowd);
    match.zombies[hex] = 1;
    match.fallen++;
    for (const next of hexAt(hex).near) edge.add(next);
  }
}

export function removeZombies(match: Match, hex: number, count: number) {
  const left = hordeAt(match, hex) - count;
  if (left > 0) match.zombies[hex] = left; else delete match.zombies[hex];
}
export function addZombies(match: Match, hex: number, count: number) {
  if (count > 0) match.zombies[hex] = Math.min(9, hordeAt(match, hex) + count);
}
/** Noise pulls part of the nearest horde, up to two hexes away, to where it was made. Returns how many came. */
export function noise(match: Match, hex: number): number {
  const from = around(hex, 2).slice(1).find(id => hordeAt(match, id));
  if (from === undefined || held(match).has(hex)) return 0;
  const count = Math.min(2, hordeAt(match, from));
  removeZombies(match, from, count);
  addZombies(match, hex, count);
  return count;
}
export const crateItems = (match: Match, count: number) => shuffled(match, loot.crate).slice(0, count);

/** Up to five fair twists for the director to choose from. None can kill a player or give out points. */
export function possibleTwists(match: Match): Twist[] {
  const alive = match.players.filter(player => player.status === 'up');
  const strength = level(match.round);
  const taken = new Set(match.players.map(player => player.hex));
  const spot = (min: number, max: number) => {
    const centre = alive.length ? pick(match, alive).hex : match.exit;
    const inner = new Set(around(centre, min - 1));
    const open = around(centre, max).filter(hex => !inner.has(hex) && !taken.has(hex) && bridgeAt(hex) === undefined);
    return open.length ? pick(match, open) : null;
  };
  const make: Record<TwistType, () => Twist | null> = {
    horde: () => { const hex = spot(2, 4); return hex === null || held(match).has(hex) ? null : { type: 'horde', hex, strength: strength + 2 }; },
    bridge: () => {
      const open = match.bridges.filter(state => state === 'open').length;
      const choices = match.bridges.map((state, index) => ({ state, index })).filter(({ state, index }) => (state === 'blocked' || open > 2) && !board.bridges[index]!.hexes.some(hex => taken.has(hex)));
      return choices.length ? { type: 'bridge', hex: board.bridges[pick(match, choices).index]!.hexes[0]!, strength: 1 } : null;
    },
    supply: () => { const hex = spot(3, 5); return hex === null ? null : { type: 'supply', hex, strength: 3 }; },
    survivor: () => { const hex = spot(2, 4); return hex === null ? null : { type: 'survivor', hex, strength: 1 }; },
    rain: () => ({ type: 'rain', hex: match.exit, strength: 1 }),
    blackout: () => isNight(match) ? null : { type: 'blackout', hex: match.exit, strength: 1 },
    radio: () => ({ type: 'radio', hex: match.exit, strength: 1 }),
    exit: () => {
      if (!announced(match) || match.round >= landingRound - 1) return null;
      const open = around(match.exit, 3).filter(hex => hex !== match.exit && bridgeAt(hex) === undefined && !hordeAt(match, hex));
      return open.length ? { type: 'exit', hex: pick(match, open), strength: 1 } : null;
    },
  };
  // Hordes and supplies come up most often, so the choice is never only about the weather.
  const order: TwistType[] = [...shuffled(match, ['horde', 'supply', 'survivor', 'bridge'] as const), ...shuffled(match, ['rain', 'blackout', 'radio', 'exit'] as const)];
  const found = order.map(type => make[type]()).filter(twist => twist !== null);
  return shuffled(match, found).slice(0, 5);
}

export function applyTwist(match: Match, twist: Twist) {
  switch (twist.type) {
    case 'horde': return addZombies(match, twist.hex, twist.strength);
    case 'bridge': { const index = bridgeAt(twist.hex)!; match.bridges[index] = match.bridges[index] === 'open' ? 'blocked' : 'open'; return; }
    case 'supply': match.drops[twist.hex] = [...match.drops[twist.hex] ?? [], ...crateItems(match, twist.strength)]; return;
    case 'survivor': match.survivors.push(twist.hex); return;
    case 'rain': case 'blackout': match.weather = twist.type; return;
    case 'radio': match.radioOn = true; return;
    case 'exit':
      match.exit = twist.hex;
      for (const hex of [twist.hex, ...hexAt(twist.hex).near]) delete match.zombies[hex];
  }
}

export const infectedShare = (match: Match) => Math.round(100 * Object.keys(match.zombies).length / hexes.length);
/** True with the chance of an event on one hex of a walk. */
export const somethingHappens = (match: Match) => chance(match) < (isNight(match) ? 0.15 : 0.08);
