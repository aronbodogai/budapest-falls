import { riskyPlace, oddsFor, sumOf, type Act, type RollPart, type Tier } from '../engine/state';
import type { MeView } from './projection';

/** The bonuses an action would get where you stand, or null when it needs no roll. */
export function partsOf(me: MeView, act: Act, hex: number): RollPart[] | null {
  const { parts, here: { danger } } = me;
  switch (act.type) {
    case 'search': return [...parts.search, ...riskyPlace(hex, act.place) ? [{ code: 'danger' as const, value: -1 }] : []];
    case 'fight': case 'attack': return act.type === 'fight' ? parts.fight : null;
    case 'signal': return parts.talk;
    case 'board': return parts.board;
    case 'hide': return danger ? parts.hide : null;
    case 'move': return danger ? parts.run : null;
    case 'help': return act.target === 'survivor' ? parts.talk : null;
    default: return null;
  }
}
export function oddsOf(me: MeView, act: Act, hex: number): Record<Tier, number> | null {
  const parts = partsOf(me, act, hex);
  return parts && oddsFor(sumOf(parts));
}
