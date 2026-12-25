import { around, board, bridgeAt, hexAt, route } from '../engine/board';
import { effectOf, recipes, type ItemId, type Skill } from '../engine/items';
import type { Act, Fact, Goal, Twist } from '../engine/state';
import type { Language } from '../engine/settings';
import { catalogFor, fill } from './i18n';
import type { Seat, View } from './projection';

/** Turns the codes the server sends into sentences. The phone, the TV, the AI and the MCP server all use these. */
export function speaker(language: Language, seats: readonly Seat[], seatId: string | null = null) {
  const catalog = catalogFor(language);
  const { acts, facts, goals, items, effects, skills, ui } = catalog;
  const nameOf = (id: string | undefined) => seats.find(seat => seat.id === id)?.name ?? '?';
  const placeOf = (hex: number) => { const bridge = bridgeAt(hex); return bridge === undefined ? hexAt(hex).name : board.bridges[bridge]!.name; };
  const itemName = (item: ItemId) => items[item];
  const searchName = (hex: number, place: number) => place < 0 ? ui.homes : hexAt(hex).places[place]?.[0] ?? ui.homes;

  function act(value: Act, hex: number): string {
    switch (value.type) {
      case 'search': return value.place < 0 ? acts.searchHomes : fill(acts.searchAt, { place: searchName(hex, value.place) });
      case 'move': return [fill(acts.move, { place: placeOf(value.to) }), value.ride === 'foot' ? '' : acts[value.ride]].filter(Boolean).join(' ')
        + (value.then ? ', ' + fill(acts.then, { act: act(value.then, value.to).toLocaleLowerCase(language) }) : '');
      case 'craft': return fill(acts.craft, { item: itemName(recipes.find(recipe => recipe.id === value.recipe)!.makes) });
      case 'help': return value.target === 'survivor' ? acts.helpSurvivor : fill(acts.help, { name: nameOf(value.target) });
      case 'attack': return fill(acts.attack, { name: nameOf(value.target) });
      default: return acts[value.type];
    }
  }
  function fact(value: Fact): string {
    const name = value.who === seatId && seatId ? ui.me : nameOf(value.who);
    return fill(facts[value.code as keyof typeof facts] ?? '', { name, count: value.count ?? 0, item: value.item ? itemName(value.item) : '', place: value.hex === undefined ? '' : placeOf(value.hex) });
  }
  function goal(value: Goal): string {
    switch (value.type) {
      case 'visit': return fill(goals.visit, { place: placeOf(value.hex) });
      case 'keepsake': return fill(value.step ? goals.keepsakeStep : goals.keepsake, { place: placeOf(value.hex), to: placeOf(value.to) });
      case 'kill': return fill(goals.kill, { name: nameOf(value.target) });
      default: return goals[value.type];
    }
  }
  function effect(item: ItemId): string[] {
    const what = effectOf(item);
    const list = (values: Partial<Record<Skill, number>> | undefined, text: string) => Object.entries(values ?? {}).map(([skill, count]) => fill(text, { count, skill: skills[skill as Skill] }));
    return [...what.heal ? [fill(effects.heal, { count: what.heal })] : [], ...item === 'medicine' ? [effects.saves, effects.delay] : [], ...list(what.ready, effects.ready), ...list(what.boost, effects.boost),
      ...what.lure ? [fill(effects.lure, { count: what.lure })] : [], ...what.destroy ? [fill(effects.destroy, { count: what.destroy })] : [], ...what.reveal ? [fill(effects.reveal, { count: what.reveal })] : [],
      ...what.slots ? [fill(effects.slots, { count: what.slots })] : [], ...what.bike ? [effects.bike] : [], ...what.fuel ? [effects.fuel] : [], ...what.opens ? [effects.opens] : [], ...what.keep ? [effects.keep] : []];
  }
  const twist = (value: Twist & { title?: string; text?: string }) => ({ title: value.title ?? catalog.twists[value.type].title,
    text: value.text ?? fill(catalog.twists[value.type].text, { place: placeOf(value.hex) }) });
  return { catalog, nameOf, placeOf, itemName, act, fact, goal, effect, twist };
}
export const clockOf = (round: number) => { const minutes = 15 * 60 + 30 * (Math.max(1, round) - 1); return Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0'); };

/** Steps to a hex over open bridges, around the infection where possible. Null when there is no way. */
export function stepsTo(view: View, hex: number): number | null {
  const { match } = view;
  const self = match?.players.find(player => player.id === view.seatId);
  if (!match || !self) return null;
  const infected = new Set(match.zombies.map(([id]) => id));
  const path = route(self.hex, hex, 80, id => { const bridge = bridgeAt(id); return bridge !== undefined && match.bridges[bridge] === 'blocked'; }, id => infected.has(id));
  return path && path.length - 1;
}

/** What a player could work out from their own screen. Used when the AI is off or slow. */
export function plainAnswer(view: View): string {
  const { match, me } = view;
  const { catalog: { answer }, placeOf } = speaker(view.settings.language, view.seats);
  const self = match?.players.find(player => player.id === view.seatId);
  if (!match || !me || !self) return '';
  const infected = new Set(match.zombies.map(([id]) => id));
  const beside = [...new Set(around(self.hex, 1).slice(1).filter(id => infected.has(id)).map(placeOf))];
  const steps = match.exit === null ? null : stepsTo(view, match.exit);
  const shops = hexAt(self.hex).places.filter((_, index) => me.here.placesLeft[index]! > 0).slice(0, 3).map(place => place[0]);
  return [fill(answer.place, { place: placeOf(self.hex), area: hexAt(self.hex).area }), infected.has(self.hex) ? fill(answer.danger, { count: me.here.danger }) : answer.clear,
    beside.length ? fill(answer.near, { places: beside.join(', ') }) : answer.nearClear,
    match.exit === null ? answer.noExit : steps === null ? fill(answer.noWay, { place: placeOf(match.exit) }) : fill(answer.exit, { place: placeOf(match.exit), count: steps }),
    ...shops.length ? [fill(answer.shops, { places: shops.join(', ') })] : [], fill(answer.health, { count: self.health ?? 0 })].join(' ');
}
