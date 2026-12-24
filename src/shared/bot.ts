import { hexAt, isHex, route, spreadFrom, apart, bridgeAt } from '../engine/board';
import { effectOf, type ItemId, type Trait, traits, type Skill } from '../engine/items';
import { hash32 } from '../engine/rng';
import { oddsFor, sumOf, landingRound, type Act, type Play } from '../engine/state';
import type { MatchView, MeView, View } from './projection';

export const botNames = ['Zsófi', 'Gergő', 'Panni', 'Balázs', 'Réka', 'Tamás', 'Lili', 'Dani'];
/** How long a bot thinks, so that it does not answer in the same instant. */
export const botDelay = (seed: string, id: string, round: number, phase: string) => 1500 + hash32([seed, id, round, phase].join()) % 4500;

const worthTaking: ItemId[] = ['medicine', 'backpack', 'market', 'rifle', 'bat', 'crowbar', 'bike', 'fuel', 'firstaid', 'toolkit', 'goulash', 'vest', 'flare', 'headlamp'];
const best = (skill: Skill, items: readonly ItemId[]) => [...items].filter(item => effectOf(item).ready?.[skill]).sort((a, b) => effectOf(b).ready![skill]! - effectOf(a).ready![skill]!)[0];

function choose(view: View, match: MatchView, me: MeView, seed: string): Play | null {
  const self = match.players.find(player => player.id === view.seatId)!;
  const horde = new Map(match.zombies);
  const random = (salt: string, count: number) => hash32([seed, self.id, match.round, salt].join()) % count;
  if (self.status === 'aboard') {
    const outside = match.players.filter(player => player.status === 'up' || player.status === 'down');
    return me.done ? null : { type: 'vote', leave: !outside.length || match.round > landingRound && outside.every(player => apart(player.hex, self.hex) > 4 * (14 - match.round)) };
  }
  if (self.status === 'dead') {
    const friend = match.players.find(player => player.status === 'up');
    return me.used || !friend ? null : { type: 'radio', hex: friend.hex, to: friend.id };
  }
  if (self.status !== 'up') return null;
  if (me.invitesIn.length) return { type: self.group ? 'decline' : 'accept', from: me.invitesIn[0]! };
  const gift = me.swapIn.find(swap => !swap.replied);
  if (gift && me.items.length < me.slots) return { type: 'reply', from: gift.from, item: null };
  if (me.swapOut?.replied) return { type: 'settle', to: me.swapOut.to, yes: true };
  if (!me.used) {
    if (me.bite && !me.bite.delayed && me.items.includes('medicine')) return { type: 'use', item: 'medicine' };
    const missing = 5 - self.health!;
    const food = me.items.find(item => effectOf(item).heal === missing) ?? me.items.find(item => (effectOf(item).heal ?? 9) < missing) ?? (missing >= 2 ? me.items.find(item => effectOf(item).heal) : undefined);
    if (missing && food) return { type: 'use', item: food };
    if (horde.has(self.hex)) { const push = me.items.find(item => effectOf(item).destroy || effectOf(item).lure); if (push) return { type: 'use', item: push }; }
  }
  const bag = me.items.find(item => (effectOf(item).slots ?? 0) > (me.worn ? effectOf(me.worn).slots! : 0));
  if (bag && !me.worn) return { type: 'wear', item: bag };
  const pickUp = me.here.drops.find(item => worthTaking.includes(item));
  if (pickUp && me.items.length < me.slots) return { type: 'take', item: pickUp };
  const wanted = best(horde.has(self.hex) ? 'fight' : 'search', me.items) ?? best('fight', me.items);
  if (wanted && self.ready !== wanted) return { type: 'ready_item', item: wanted };

  // A bot in a group goes where the first member who chose goes.
  const lead = me.mates.find(mate => mate.act && !view.seats.find(seat => seat.id === mate.id)!.kind.startsWith('bot')) ?? me.mates.find(mate => mate.act && mate.id < self.id);
  if (lead?.act?.type === 'move' && lead.act.to !== self.hex) {
    if (me.pick?.act.type === 'move' && me.pick.act.to === lead.act.to) return null;
    const car = lead.act.ride === 'car';
    if (route(self.hex, lead.act.to, (car ? 10 : 4) - (match.weather === 'rain' ? 1 : 0), () => false, () => false) && match.players.find(player => player.id === lead.id)!.hex === self.hex) {
      return { type: 'act', act: { type: 'move', to: lead.act.to, ride: car ? 'car' : 'foot' } };
    }
  }
  if (me.pick) return null;
  const close = match.players.find(player => player.id !== self.id && player.status === 'up' && (player.hex === self.hex || hexAt(self.hex).near.includes(player.hex)) && !player.group && !me.invitesOut.includes(player.id));
  if (close && random(close.id, 3)) return { type: 'invite', to: close.id };
  return { type: 'act', act: action(match, me, self.hex, self.id, horde, random) };
}

function action(match: MatchView, me: MeView, hex: number, id: string, horde: Map<number, number>, random: (salt: string, count: number) => number): Act {
  const infected = (at: number) => horde.has(at);
  const shut = (at: number) => { const bridge = bridgeAt(at); return bridge !== undefined && match.bridges[bridge] === 'blocked' && !me.items.some(item => effectOf(item).opens); };
  const ride = me.items.includes('bike') ? 'bike' : 'foot';
  const range = (ride === 'bike' ? 6 : 4) - (match.weather === 'rain' ? 1 : 0);
  const towards = (goal: number): Act | null => {
    // Look at the whole way, then walk as much of it as one round allows.
    const path = route(hex, goal, 60, shut, infected);
    if (!path || path.length < 2) return null;
    const step = Math.min(range, path.length - 1);
    return { type: 'move', to: path[step]!, ride, ...step <= 2 && !infected(path[step]!) && bridgeAt(path[step]!) === undefined ? { then: { type: 'search', place: hexAt(path[step]!).places.length ? 0 : -1 } } : {} };
  };
  const down = match.players.find(player => player.status === 'down' && (player.hex === hex || hexAt(hex).near.includes(player.hex)));
  if (down && me.items.includes('medicine')) return { type: 'help', target: down.id };
  if (match.exit === hex && match.round >= landingRound) return { type: 'board' };
  if (match.survivors.includes(hex)) return { type: 'help', target: 'survivor' };
  const strength = sumOf(me.parts.fight);
  if (infected(hex)) {
    if (strength >= 1) return { type: 'fight' };
    const out = hexAt(hex).near.find(next => !infected(next) && !shut(next));
    return out === undefined ? { type: strength >= sumOf(me.parts.hide) ? 'fight' : 'hide' } : { type: 'move', to: out, ride: 'foot' };
  }
  const target = me.goal.type === 'kill' ? match.players.find(player => player.id === (me.goal as { target: string }).target) : undefined;
  if (target && target.status === 'up' && target.hex === hex && match.round >= 5) return { type: 'attack', target: target.id };
  if (match.exit !== null) {
    const way = route(hex, match.exit, 60, shut, infected);
    if (!way) {
      const bridge = match.bridges.findIndex((state, index) => state === 'blocked' && [hex, ...hexAt(hex).near].some(at => bridgeAt(at) === index));
      if (bridge >= 0) return { type: 'clear' };
    }
    const steps = way ? way.length - 1 : 12;
    if (steps && match.round + Math.ceil(steps / range) >= landingRound - 5) {
      const go = towards(match.exit);
      if (go) return go;
    }
  }
  const goalHex = me.goal.type === 'visit' && !me.goal.done ? me.goal.hex : me.goal.type === 'keepsake' && me.goal.step < 2 ? me.goal.step ? me.goal.to : me.goal.hex : null;
  if (goalHex !== null && goalHex !== hex) { const go = towards(goalHex); if (go) return go; }
  const place = me.here.placesLeft.findIndex(left => left > 0);
  if (place >= 0) return { type: 'search', place };
  const open = [...spreadFrom(hex, 2, at => shut(at) || infected(at)).keys()].slice(1).filter(at => bridgeAt(at) === undefined);
  const rich = open.filter(at => hexAt(at).places.length > 0 && at !== hex);
  if (rich.length) { const to = rich[random('rich', rich.length)]!; return { type: 'move', to, ride: 'foot', then: { type: 'search', place: 0 } }; }
  if (me.here.homesLeft > 0) return { type: 'search', place: -1 };
  return open.length ? { type: 'move', to: open[random('open', open.length)]!, ride: 'foot' } : { type: 'rest' };
}

/** The next thing a bot does, or null when it is finished for now. It sees only what a player in its seat sees. */
export function botPlay(view: View, seed: string): Play | null {
  const { match, me } = view;
  if (!match || !me) return null;
  switch (match.phase) {
    case 'home': {
      if (me.settled) return null;
      const roll = hash32(seed + view.seatId);
      const homes = me.homes.filter(isHex);
      const trait: Trait = traits[roll % traits.length]!;
      return { type: 'home', hex: homes[roll % homes.length] ?? match.players.find(player => player.id === view.seatId)!.hex, trait };
    }
    case 'choose': return choose(view, match, me, seed);
    case 'event': {
      if (!me.encounter || me.encounter.mine) return null;
      const lead = me.encounter.answers[0];
      if (lead && lead.choice !== 'own') return { type: 'answer', answer: { choice: lead.choice } };
      const choice = me.encounter.choices.reduce((a, b) => sumOf(b.parts) > sumOf(a.parts) ? b : a);
      return { type: 'answer', answer: { choice: oddsFor(sumOf(choice.parts)).trouble <= 45 ? choice.id : 'walk' } };
    }
    case 'tell': case 'twist': return me.done ? null : { type: 'done' };
    default: return null;
  }
}
