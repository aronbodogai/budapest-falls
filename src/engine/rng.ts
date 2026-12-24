/** One stream of random numbers per game. Its position is part of the game state, so a replay draws the same numbers. */
export type Stream = { seed: string; rng: number };

export function hash32(text: string): number {
  let value = 2166136261;
  for (let index = 0; index < text.length; index++) value = Math.imul(value ^ text.charCodeAt(index), 16777619);
  value = Math.imul(value ^ value >>> 16, 2246822507);
  value = Math.imul(value ^ value >>> 13, 3266489909);
  return (value ^ value >>> 16) >>> 0;
}

/** From 0 up to, not including, 1. */
export const chance = (stream: Stream) => hash32(stream.seed + ':' + stream.rng++) / 0x100000000;
/** A whole number from 0 up to, not including, count. */
export const below = (stream: Stream, count: number) => Math.floor(chance(stream) * count);
export const die = (stream: Stream) => 1 + below(stream, 6);
export const pick = <T>(stream: Stream, list: readonly T[]): T => list[below(stream, list.length)]!;

export function weighted<T>(stream: Stream, list: readonly T[], weight: (item: T) => number): T {
  let left = chance(stream) * list.reduce((sum, item) => sum + weight(item), 0);
  for (const item of list) {
    left -= weight(item);
    if (left < 0) return item;
  }
  return list[list.length - 1]!;
}

export function shuffled<T>(stream: Stream, list: readonly T[]): T[] {
  const copy = [...list];
  for (let index = copy.length - 1; index > 0; index--) {
    const other = below(stream, index + 1);
    [copy[index], copy[other]] = [copy[other]!, copy[index]!];
  }
  return copy;
}
