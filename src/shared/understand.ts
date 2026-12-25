import { hexAt, spreadFrom, bridgeAt, board } from '../engine/board';
import { recipes, type Skill } from '../engine/items';
import { landingRound, type Act } from '../engine/state';
import type { View } from './projection';

/** Everything a player could do right now, as a list the AI or the word matcher picks from. */
export function possibleActs(view: View): Act[] {
  const { match, me } = view;
  const self = match?.players.find(player => player.id === view.seatId);
  if (!match || !me || !self || self.status !== 'up') return [];
  const infected = new Set(match.zombies.map(([hex]) => hex));
  const list: Act[] = [];
  me.here.placesLeft.forEach((left, place) => { if (left > 0) list.push({ type: 'search', place }); });
  if (me.here.homesLeft > 0) list.push({ type: 'search', place: -1 });
  if (infected.has(self.hex)) list.push({ type: 'fight' }); else list.push({ type: 'rest' });
  list.push({ type: 'hide' });
  if (bridgeAt(self.hex) === undefined) list.push({ type: 'signal' });
  if (match.bridges.some((state, index) => state === 'blocked' && [self.hex, ...hexAt(self.hex).near].some(hex => bridgeAt(hex) === index))) list.push({ type: 'clear' });
  if (match.exit === self.hex && match.round >= landingRound) list.push({ type: 'board' });
  for (const recipe of recipes) if ([...recipe.needs, ...recipe.keeps].every(item => me.items.includes(item))) list.push({ type: 'craft', recipe: recipe.id });
  if (match.survivors.includes(self.hex)) list.push({ type: 'help', target: 'survivor' });
  for (const other of match.players) {
    if (other === self) continue;
    if (other.status === 'down' && me.items.includes('medicine') && (other.hex === self.hex || hexAt(self.hex).near.includes(other.hex))) list.push({ type: 'help', target: other.id });
    if (other.hex === self.hex && ['up', 'down'].includes(other.status)) list.push({ type: 'attack', target: other.id });
  }
  for (const hex of reachable(view, me.items.includes('bike') ? 'bike' : 'foot').keys()) list.push({ type: 'move', to: hex, ride: me.items.includes('bike') ? 'bike' : 'foot' });
  return list;
}

/** Hexes in range with their step count, without the one you are in. */
export function reachable(view: View, ride: 'foot' | 'bike' | 'car'): Map<number, number> {
  const match = view.match!;
  const self = match.players.find(player => player.id === view.seatId)!;
  const range = (ride === 'car' ? 10 : ride === 'bike' ? 6 : 4) - (match.weather === 'rain' ? 1 : 0);
  const tool = view.me!.items.some(item => item === 'crowbar' || item === 'toolkit');
  const steps = spreadFrom(self.hex, range, hex => { const bridge = bridgeAt(hex); return !tool && bridge !== undefined && match.bridges[bridge] === 'blocked'; });
  steps.delete(self.hex);
  return steps;
}

export const plainText = (text: string) => ' ' + text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
const has = (text: string, stems: string) => stems.split(' ').some(stem => text.includes(' ' + stem));
// Beginnings of words, English and Hungarian, without accents.
const verbs = {
  attack: 'attack kill stab murder tamad megol gyilk', help: 'help save rescue heal segit ment gyogyit', board: 'board helicopter helikopter beszall felszall', clear: 'clear unblock megtisztit eltakarit',
  fight: 'fight hit smash zombie harc ut verekszem zombi', hide: 'hide sneak lie bujok elbuj rejtoz', rest: 'rest sleep wait stay pihen alsz alud varok maradok', signal: 'signal radio call supplies jelez segelycsomag radio',
  craft: 'craft make build cook keszit csinal foz', search: 'search look loot find grab take get keres kutat atnez szerez szedek', move: 'go move walk run ride head cross megy menj setal futok indul atmegy',
};
const kinds: Record<string, string> = { food: 'food eat grocery shop supermarket etel kaja bolt kozert', medicine: 'medicine pharmacy hospital doctor gyogyszer patika korhaz', fuel: 'fuel petrol gas benzin kut uzemanyag',
  tools: 'tool hardware szerszam vasbolt barkacs', weapons: 'weapon gun police fegyver rendor', gear: 'gear sport outdoor bag felszereles sport' };

/** Finds the action that fits the words best, without any AI. Null when nothing fits. */
export function matchWords(view: View, words: string): Act | null {
  const text = plainText(words);
  const self = view.match?.players.find(player => player.id === view.seatId);
  if (!self) return null;
  let best: { act: Act; score: number } | null = null;
  const named = (name: string) => { const parts = plainText(name).trim().split(' ').filter(part => part.length > 2); return parts.length ? parts.filter(part => text.includes(' ' + part.slice(0, Math.max(4, part.length - 1)))).length / parts.length : 0; };
  for (const act of possibleActs(view)) {
    let score = has(text, verbs[act.type as keyof typeof verbs] ?? '') ? 2 : 0;
    if (act.type === 'search') {
      const place = hexAt(self.hex).places[act.place];
      if (place) score += 3 * named(place[0]) + (has(text, kinds[place[1]]!) ? 2.5 : 0);
      else score += has(text, 'home house flat homes lakas haz') ? 2 : 0;
    } else if (act.type === 'move') {
      const bridge = bridgeAt(act.to);
      const near = named(bridge === undefined ? hexAt(act.to).name : board.bridges[bridge]!.name);
      // A direction without a known place is not enough to send someone across the city.
      score = near >= 0.5 ? score + 3 * near : 0;
    } else if (act.type === 'attack' || act.type === 'help' && act.target !== 'survivor') {
      const name = named(view.seats.find(seat => seat.id === act.target)!.name);
      score = name && score ? score + 2 : 0;
    } else if (act.type === 'board' && score) score += 2;
    if (score >= 2 && score > (best?.score ?? 0)) best = { act, score };
  }
  return best?.act ?? null;
}

/** Which skill an own idea on the road asks for. */
export function matchSkill(words: string): Skill | null {
  const text = plainText(words);
  const stems: [Skill, string][] = [['fight', verbs.fight], ['help', verbs.help + ' bandage kotoz'], ['fix', 'fix repair open break tool javit szerel kinyit felfeszit'], ['hide', verbs.hide],
    ['talk', 'talk ask shout tell convince sing beszel kerdez kialt szol'], ['run', 'run climb jump escape fut mask ugr menekul'], ['search', verbs.search]];
  return stems.find(([, stem]) => has(text, stem))?.[0] ?? null;
}
