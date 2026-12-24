import data from './board.json';

export type Loot = 'food' | 'medicine' | 'fuel' | 'tools' | 'weapons' | 'gear';
export type Kind = 'homes' | 'shops' | 'tram' | 'park' | 'station' | 'bridge';
/** Name, what it holds, street address, position on the map, and what sort of place it is. */
export type Place = [name: string, loot: Loot, address: string, x: number, y: number, sort: string];
export type Hex = { x: number; y: number; name: string; area: string; kind: Kind; busy: number; near: number[]; places: Place[] };
type Board = { width: number; height: number; radius: number; hexes: Hex[];
  bridges: { name: string; hexes: number[] }[]; exits: { name: string; hex: number }[] };

/** Central Budapest in hexes of about 300 m, built from Overture Maps by tools/build-map.py. */
export const board = data as unknown as Board;
export const hexes = board.hexes;
export const hexAt = (id: number) => hexes[id]!;
export const isHex = (id: number) => Number.isInteger(id) && id >= 0 && id < hexes.length;
const bridgeByHex = new Map(board.bridges.flatMap((bridge, index) => bridge.hexes.map(hex => [hex, index] as const)));
export const bridgeAt = (id: number): number | undefined => bridgeByHex.get(id);
/** Distance in hexes as the crow flies, also across the river. */
export const apart = (a: number, b: number) => {
  const wide = Math.abs(hexAt(a).x - hexAt(b).x) / (1.5 * board.radius);
  return Math.round(wide + Math.max(0, Math.abs(hexAt(a).y - hexAt(b).y) / (board.radius * Math.sqrt(3)) - wide / 2));
};

/** Every hex that can be reached in at most `range` steps, with the step count. Closed hexes cannot be entered. */
export function spreadFrom(from: number, range: number, closed: (id: number) => boolean = () => false): Map<number, number> {
  const steps = new Map([[from, 0]]);
  for (const id of steps.keys()) {
    const step = steps.get(id)! + 1;
    if (step > range) break;
    for (const next of hexAt(id).near) if (!steps.has(next) && !closed(next)) steps.set(next, step);
  }
  return steps;
}
export const around = (from: number, range: number) => [...spreadFrom(from, range).keys()];

function walk(from: number, to: number, range: number, closed: (id: number) => boolean): number[] | null {
  const steps = spreadFrom(from, range, id => id !== to && closed(id));
  if (!steps.has(to)) return null;
  const path = [to];
  while (path[0] !== from) {
    const at = steps.get(path[0]!)! - 1;
    path.unshift(hexAt(path[0]!).near.find(id => steps.get(id) === at)!);
  }
  return path;
}

/** The shortest route in range that avoids infected hexes. Without one, the shortest route straight through them. */
export function route(from: number, to: number, range: number, shut: (id: number) => boolean, infected: (id: number) => boolean): number[] | null {
  if (shut(to)) return null;
  return walk(from, to, range, id => shut(id) || infected(id)) ?? walk(from, to, range, shut);
}
