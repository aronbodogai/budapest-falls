import { useEffect, useState } from 'react';
import { effectOf, type ItemId } from '../engine/items';
import { oddsFor, sumOf, type Roll, type RollPart } from '../engine/state';
import type { Snapshot } from '../shared/protocol';
import { icons } from './icons';
import type { Intent } from './link';
import type { Ack } from '../shared/protocol';
import { useText } from './text';

export type Command = (action: Intent) => Promise<Ack | undefined>;
export type Live = Snapshot & { offset: number };

export const Icon = ({ name, size = 46 }: { name: string; size?: number }) =>
  <svg className="icon" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" dangerouslySetInnerHTML={{ __html: icons[name] ?? '' }} />;
export const Face = ({ look, on = false }: { look: number; on?: boolean }) => <span className={'face look' + look + (on ? ' on' : '')} aria-hidden="true"><img src={`/people/${look}.svg`} alt="" /></span>;

export function Hearts({ count }: { count: number }) {
  const { ui, fill } = useText();
  return <span className="hearts" role="img" aria-label={fill(ui.health, { count })}>{[1, 2, 3, 4, 5].map(step => <svg key={step} viewBox="0 0 24 22" width="18" height="17" className={step <= count ? 'full' : ''} aria-hidden="true">
    <path d="M12 20C4 14 2 10 2 7a5 5 0 0 1 10-2 5 5 0 0 1 10 2c0 3-2 7-10 13z" /></svg>)}</span>;
}

/** Whole seconds until the server's deadline. */
export function useSeconds(deadline: number | null, offset: number): number {
  const left = () => deadline === null ? 0 : Math.max(0, Math.ceil((deadline - Date.now() - offset) / 1000));
  const [count, setCount] = useState(left);
  useEffect(() => {
    setCount(left());
    const timer = setInterval(() => setCount(left()), 250);
    return () => clearInterval(timer);
  }, [deadline, offset]);
  return count;
}
export function Timer({ deadline, offset }: { deadline: number | null; offset: number }) {
  const { ui } = useText();
  const left = useSeconds(deadline, offset);
  return <span className={'timer' + (left <= 10 ? ' late' : '')} role="timer" aria-label={ui.timeLeft}>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>;
}

export function Odds({ parts }: { parts: RollPart[] }) {
  const { ui, fill } = useText();
  const odds = oddsFor(sumOf(parts));
  return <span className="odds" role="img" aria-label={fill(ui.odds, odds)}>{(['success', 'cost', 'trouble'] as const).map(tier => odds[tier] > 0 && <span key={tier} className={tier} style={{ flexGrow: odds[tier] }}>{odds[tier] >= 9 && odds[tier] + '%'}</span>)}</span>;
}
export function partLabel(part: RollPart, { ui, items }: Pick<ReturnType<typeof useText>, 'ui' | 'items'>) {
  return part.code === 'item' ? items[part.item!] : { trait: ui.yourSkill, boost: ui.boost, group: ui.groupBonus, night: ui.night, rain: ui.rain, danger: ui.dangerHere }[part.code];
}
export const signed = (value: number) => value < 0 ? '−' + -value : '+' + value;
export function PartsLine({ parts }: { parts: RollPart[] }) {
  const words = useText();
  return <small>{parts.map(part => partLabel(part, words) + ' ' + signed(part.value)).join(', ')}</small>;
}

const dots: Record<number, [number, number][]> = { 1: [[32, 32]], 2: [[18, 18], [46, 46]], 3: [[18, 18], [32, 32], [46, 46]], 4: [[18, 18], [46, 18], [18, 46], [46, 46]],
  5: [[18, 18], [46, 18], [32, 32], [18, 46], [46, 46]], 6: [[18, 16], [18, 32], [18, 48], [46, 16], [46, 32], [46, 48]] };
export const Die = ({ value }: { value: number }) => <svg className="die" viewBox="0 0 64 64" role="img" aria-label={String(value)}><rect width="64" height="64" rx="12" fill="#fff" />{dots[value]!.map(([x, y]) => <circle key={x + '.' + y} cx={x} cy={y} r="6" fill="#1a1c19" />)}</svg>;
export function RollView({ roll }: { roll: Roll }) {
  const words = useText();
  return <div className={'roll ' + roll.tier}>
    <div className="dice"><Die value={roll.dice[0]} /><Die value={roll.dice[1]} /><strong>{roll.parts.length ? `${signed(sumOf(roll.parts))} = ${roll.total}` : '= ' + roll.total}</strong></div>
    <h2>{words.ui[roll.tier]}</h2>{roll.parts.length > 0 && <PartsLine parts={roll.parts} />}
  </div>;
}
export const usable = (item: ItemId) => { const effect = effectOf(item); return Boolean(effect.heal || effect.boost || effect.lure || effect.destroy || effect.reveal); };
