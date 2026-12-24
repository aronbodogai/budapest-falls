import type { Kind } from './board';
import type { ItemId, loot, Skill } from './items';

export type Prize = { loot?: keyof typeof loot; item?: ItemId; count?: number; heal?: number; reveal?: number; clears?: number; steps?: number };
type Choice = { id: string; skill: Skill; prize: Prize; helps?: boolean };
type Encounter = { id: string; kinds?: readonly Kind[]; choices: readonly [Choice, ...Choice[]] };
const define = <T extends readonly Encounter[]>(all: T) => all;

/** What can happen on the way. Walking on is always possible too and needs no roll. The words are in the language files. */
export const encounters = define([
  { id: 'tram', kinds: ['tram', 'shops', 'bridge'], choices: [{ id: 'help', skill: 'help', prize: { item: 'tramkey' }, helps: true }, { id: 'search', skill: 'search', prize: { loot: 'homes' } }] },
  { id: 'dog', choices: [{ id: 'befriend', skill: 'talk', prize: { reveal: 4 } }, { id: 'follow', skill: 'search', prize: { loot: 'food' } }] },
  { id: 'pharmacy', kinds: ['shops', 'tram', 'homes'], choices: [{ id: 'knock', skill: 'talk', prize: { loot: 'medicine' } }, { id: 'break', skill: 'fix', prize: { loot: 'medicine', count: 2 } }] },
  { id: 'looters', kinds: ['shops', 'tram', 'station'], choices: [{ id: 'talk', skill: 'talk', prize: { loot: 'gear' } }, { id: 'fight', skill: 'fight', prize: { loot: 'weapons' } }] },
  { id: 'balcony', kinds: ['homes', 'shops', 'tram'], choices: [{ id: 'climb', skill: 'run', prize: { loot: 'homes', heal: 1 }, helps: true }, { id: 'calm', skill: 'talk', prize: { heal: 1 }, helps: true }] },
  { id: 'alarm', kinds: ['homes', 'shops', 'tram', 'station'], choices: [{ id: 'stop', skill: 'fix', prize: { item: 'fuel' } }, { id: 'sneak', skill: 'hide', prize: { reveal: 3 } }] },
  { id: 'bike', choices: [{ id: 'fix', skill: 'fix', prize: { item: 'bike' } }, { id: 'basket', skill: 'search', prize: { loot: 'food' } }] },
  { id: 'metro', kinds: ['station', 'tram', 'shops'], choices: [{ id: 'enter', skill: 'search', prize: { loot: 'gear' } }, { id: 'call', skill: 'talk', prize: { heal: 1 }, helps: true }] },
  { id: 'soldier', choices: [{ id: 'repair', skill: 'fix', prize: { item: 'radio' } }, { id: 'listen', skill: 'talk', prize: { reveal: 6 } }] },
  { id: 'kiosk', kinds: ['shops', 'tram', 'station', 'park'], choices: [{ id: 'dash', skill: 'run', prize: { loot: 'food', count: 2 } }, { id: 'smoke', skill: 'hide', prize: { clears: 2 } }] },
  { id: 'bath', kinds: ['shops', 'park', 'homes'], choices: [{ id: 'treat', skill: 'help', prize: { heal: 2 }, helps: true }, { id: 'trade', skill: 'talk', prize: { item: 'towel', heal: 1 } }] },
  { id: 'granny', kinds: ['homes', 'shops', 'tram'], choices: [{ id: 'carry', skill: 'run', prize: { item: 'goulash', heal: 1 }, helps: true }, { id: 'chat', skill: 'talk', prize: { item: 'goulash' } }] },
  { id: 'blackout', kinds: ['homes', 'shops', 'tram', 'station'], choices: [{ id: 'fusebox', skill: 'fix', prize: { loot: 'tools' } }, { id: 'dark', skill: 'hide', prize: { loot: 'homes' } }] },
  { id: 'scaffold', kinds: ['homes', 'shops', 'tram'], choices: [{ id: 'dig', skill: 'help', prize: { item: 'medicine' }, helps: true }, { id: 'climb', skill: 'run', prize: { reveal: 5 } }] },
  { id: 'crate', kinds: ['park', 'station', 'homes', 'bridge'], choices: [{ id: 'race', skill: 'run', prize: { loot: 'crate' } }, { id: 'quiet', skill: 'hide', prize: { loot: 'crate' } }] },
  { id: 'gossip', choices: [{ id: 'listen', skill: 'talk', prize: { heal: 1, reveal: 3 } }, { id: 'share', skill: 'help', prize: { loot: 'homes' }, helps: true }] },
] as const);
export type EncounterId = typeof encounters[number]['id'];
export const encounterOf = (id: EncounterId): Encounter & { id: EncounterId } => encounters.find(item => item.id === id)!;
