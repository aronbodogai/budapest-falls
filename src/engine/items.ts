import type { Loot } from './board';

export const skills = ['help', 'run', 'fix', 'fight', 'search', 'talk', 'hide'] as const;
export type Skill = typeof skills[number];
export const traits = ['medic', 'runner', 'mechanic', 'fighter', 'scout', 'talker'] as const;
export type Trait = typeof traits[number];
export const traitSkills: Record<Trait, readonly Skill[]> = { medic: ['help'], runner: ['run', 'hide'], mechanic: ['fix'], fighter: ['fight'],
  scout: ['search'], talker: ['talk'] };

type Effect = {
  /** Bonus while it is the ready item. */
  ready?: Partial<Record<Skill, number>>;
  /** Health for you, or for a group member in your hex. */
  heal?: number;
  /** Bonus on everything of this kind for the rest of the round. */
  boost?: Partial<Record<Skill, number>>;
  /** Zombies that walk from your hex to the next one. */
  lure?: number;
  /** Zombies in your hex that are gone for good. */
  destroy?: number;
  /** Shows exact hordes this many hexes around you. */
  reveal?: number;
  /** Buys an infected survivor two more rounds, once. */
  delay?: boolean;
  /** More slots while you wear it. */
  slots?: number;
  bike?: boolean;
  fuel?: boolean;
  /** Clears a blocked bridge while you walk over it. */
  opens?: boolean;
  /** Everything it does stays when you use it. */
  keep?: boolean;
};
const define = <T extends Record<string, Effect>>(all: T) => all as { [Key in keyof T]: Effect };
export const items = define({
  medicine: { heal: 2, delay: true }, firstaid: { ready: { help: 1 }, heal: 3 }, sewing: { ready: { help: 1 }, heal: 1 },
  goulash: { heal: 2 }, langos: { heal: 1, boost: { run: 1 } }, rudi: { heal: 1 }, kolbasz: { lure: 3 }, pogacsa: { heal: 1 },
  pickles: { heal: 1 }, retes: { heal: 1 }, makos: { heal: 1, boost: { hide: 1 } }, porkolt: { heal: 2 }, kaposzta: { heal: 2 },
  honey: { heal: 1, boost: { talk: 1 } }, szalonna: { lure: 4 }, garlic: { ready: { hide: 1 } }, water: { heal: 1 },
  palinka: { boost: { fight: 2 } }, unicum: { heal: 1, boost: { fight: 1 } }, froccs: { boost: { talk: 2 } }, paprika: { destroy: 1, boost: { run: 1 } },
  siphon: { ready: { fight: 1 }, destroy: 1 }, bogracs: { ready: { fight: 1 } }, crowbar: { ready: { fight: 1, fix: 1 }, opens: true },
  rollingpin: { ready: { fight: 1 } }, chess: { ready: { talk: 1 } }, towel: { ready: { hide: 1 } }, rope: { ready: { run: 1 } }, torch: { ready: { search: 1 } },
  headlamp: { ready: { search: 1, run: 1 } }, toolkit: { ready: { fix: 2 }, opens: true }, padlock: { ready: { hide: 1 } }, trambell: { lure: 5 },
  whistle: { lure: 2, keep: true }, flare: { reveal: 5, boost: { talk: 2 } }, radio: { ready: { talk: 1 }, reveal: 3, keep: true },
  binoculars: { ready: { search: 1 }, reveal: 4, keep: true }, bat: { ready: { fight: 2 } }, rifle: { ready: { fight: 2 }, destroy: 3 }, vest: { ready: { fight: 1, hide: 1 } },
  molotov: { destroy: 5 }, fishingrod: { ready: { search: 1 } }, tramkey: { ready: { hide: 2 } }, bike: { bike: true, ready: { run: 1 } }, fuel: { fuel: true },
  tote: { slots: 1 }, market: { slots: 2 }, backpack: { slots: 3 },
});
export type ItemId = keyof typeof items;
export const itemIds = Object.keys(items) as ItemId[];
export const effectOf = (item: ItemId): Effect => items[item];

/** What a real place can hold. A repeated entry is more likely. */
export const loot: Record<Loot | 'homes' | 'crate' | 'start', readonly ItemId[]> = {
  food: ['goulash', 'goulash', 'langos', 'rudi', 'rudi', 'kolbasz', 'pogacsa', 'pickles', 'retes', 'makos', 'porkolt', 'kaposzta', 'honey', 'szalonna', 'garlic', 'water', 'palinka', 'froccs', 'paprika', 'market', 'tote'],
  medicine: ['medicine', 'medicine', 'medicine', 'medicine', 'firstaid', 'sewing', 'water', 'unicum', 'torch', 'honey'],
  fuel: ['fuel', 'fuel', 'fuel', 'fuel', 'rudi', 'water', 'torch', 'toolkit', 'crowbar', 'tote'],
  tools: ['crowbar', 'crowbar', 'rope', 'torch', 'toolkit', 'toolkit', 'padlock', 'headlamp', 'fuel', 'bat'],
  weapons: ['bat', 'bat', 'rifle', 'rifle', 'vest', 'flare', 'radio', 'binoculars', 'torch', 'medicine'],
  gear: ['backpack', 'backpack', 'bike', 'bike', 'headlamp', 'rope', 'binoculars', 'fishingrod', 'towel', 'bat', 'whistle', 'water'],
  homes: ['goulash', 'pogacsa', 'pickles', 'retes', 'palinka', 'unicum', 'siphon', 'bogracs', 'paprika', 'rollingpin', 'chess', 'towel', 'sewing', 'tote', 'torch', 'bike', 'honey', 'medicine', 'garlic', 'whistle', 'fishingrod'],
  crate: ['medicine', 'medicine', 'flare', 'radio', 'backpack', 'rifle', 'fuel', 'firstaid', 'binoculars'],
  start: ['pogacsa', 'pickles', 'rudi', 'palinka', 'siphon', 'rollingpin', 'chess', 'towel', 'torch', 'tote', 'paprika', 'garlic', 'goulash'],
};

/** Kept items stay in the bag; the others are used up. */
export const recipes = [
  { id: 'molotov', needs: ['palinka', 'towel'], keeps: [], makes: 'molotov' },
  { id: 'goulash', needs: ['paprika', 'kolbasz'], keeps: ['bogracs'], makes: 'goulash' },
  { id: 'firstaid', needs: ['sewing', 'unicum'], keeps: [], makes: 'firstaid' },
  { id: 'trambell', needs: ['tramkey', 'rope'], keeps: [], makes: 'trambell' },
] as const satisfies readonly { id: string; needs: readonly ItemId[]; keeps: readonly ItemId[]; makes: ItemId }[];
export type RecipeId = typeof recipes[number]['id'];
export const recipeIds = recipes.map(recipe => recipe.id);
