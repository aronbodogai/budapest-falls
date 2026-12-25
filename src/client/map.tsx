import { useRef, useState, type ReactNode } from 'react';
import { board, bridgeAt, hexAt, hexes } from '../engine/board';
import type { MatchView, Seat } from '../shared/projection';
import { useText } from './text';

const { width, height, radius } = board;
const corner = Array.from({ length: 6 }, (_, side) => [Math.cos(side * Math.PI / 3), Math.sin(side * Math.PI / 3)] as const);
export const outline = (hex: number, scale = 1) => corner.map(([x, y]) => (hexAt(hex).x + radius * scale * x).toFixed(1) + ',' + (hexAt(hex).y + radius * scale * y).toFixed(1)).join(' ');
/** All hex borders in one path, because hundreds of separate shapes are slow on a phone. */
const lattice = hexes.map((_, hex) => 'M' + outline(hex).replaceAll(' ', 'L') + 'Z').join('');
const area = (list: Iterable<number>) => [...list].map(hex => 'M' + outline(hex, 1.01).replaceAll(' ', 'L') + 'Z').join('');
/** Which hex a point of the map is in, or null outside the board. */
export function hexUnder(x: number, y: number): number | null {
  let best = 0;
  let least = Infinity;
  hexes.forEach((hex, id) => { const gap = (hex.x - x) ** 2 + (hex.y - y) ** 2; if (gap < least) { least = gap; best = id; } });
  return least <= radius ** 2 ? best : null;
}

export function Layers({ match, reach, chosen, path, children }: { match: MatchView; reach?: Iterable<number>; chosen?: number | null; path?: number[]; children?: ReactNode }) {
  const { ui } = useText();
  const tiers = [1, 4, 7].map(from => match.zombies.filter(([, size]) => size >= from && size < from + 3 || !size && from === 1).map(([hex]) => hex));
  const exits = match.exit === null ? match.exits : [match.exit];
  return <>
    <image href={match.night ? '/map-night.webp' : '/map-day.webp'} width={width} height={height} />
    <path d={lattice} className="lattice" />
    {reach && <path d={area(reach)} className="reach" />}
    {tiers.map((list, tier) => <path key={tier} d={area(list)} className={'zombies tier' + tier} />)}
    {match.exit !== null && <path d={area(hexAt(match.exit).near)} className="landing" />}
    {match.zombies.filter(([, size]) => size > 0 && (reach || size >= 6)).map(([hex, size]) => <g key={hex} className="count"><circle cx={hexAt(hex).x} cy={hexAt(hex).y} r="11" /><text x={hexAt(hex).x} y={hexAt(hex).y + 5}>{size}</text></g>)}
    {match.dropHexes.map(hex => <rect key={hex} className="crate" x={hexAt(hex).x + 8} y={hexAt(hex).y - 18} width="11" height="11" rx="2" />)}
    {match.survivors.map((hex, index) => <g key={index} className="survivor"><circle cx={hexAt(hex).x} cy={hexAt(hex).y} r="11" /><text x={hexAt(hex).x} y={hexAt(hex).y + 6}>!</text></g>)}
    {board.bridges.map((bridge, index) => { const { x, y } = hexAt(bridge.hexes[0]!); const shut = match.bridges[index] === 'blocked'; return <g key={bridge.name} className={shut ? 'bridge shut' : 'bridge'}>
      <text x={x} y={y - 16}>{bridge.name}</text>{shut && <><path d={`M${x - 10} ${y - 10}l20 20m0 -20l-20 20`} /><text x={x} y={y + 28}>{ui.blockedBridge}</text></>}</g>; })}
    {exits.map(hex => <g key={hex} className={match.exit === null ? 'exit maybe' : 'exit'} transform={`translate(${hexAt(hex).x} ${hexAt(hex).y})`}><circle r="19" />
      {match.exit === null ? <text y="8">?</text> : <path d="M-12 -9h20M-2 -9v4M-9 -5h10c6 0 9 4 9 8h-14c-3 0-5-3-5-8zM10 0h6m0 -4v7M-6 7h15" />}</g>)}
    {path && path.length > 1 && <polyline className="path" points={path.map(hex => hexAt(hex).x + ',' + hexAt(hex).y).join(' ')} />}
    {chosen !== undefined && chosen !== null && <polygon points={outline(chosen, .97)} className="chosen" />}
    {children}
  </>;
}

/** Survivors on the map. People in the same hex stand side by side. */
export function People({ match, seats, size, names, move = true }: { match: MatchView; seats: Seat[]; size: number; names: boolean; move?: boolean }) {
  const spots = new Map<number, MatchView['players']>();
  for (const player of match.players) if (player.status === 'up' || player.status === 'down' || match.phase === 'finished' && player.status === 'left') spots.set(player.hex, [...spots.get(player.hex) ?? [], player]);
  return <>{[...spots].flatMap(([hex, people]) => people.map((player, index) => {
    const seat = seats.find(item => item.id === player.id)!;
    const x = hexAt(hex).x + (index - (people.length - 1) / 2) * size * 1.5;
    const y = hexAt(hex).y;
    return <g key={player.id} className={'person ' + player.status + (player.chosen ? ' chosen-act' : '') + (move ? ' moves' : '')} style={{ transform: `translate(${x}px, ${y}px)` }}>
      <clipPath id={'clip' + player.id}><circle r={size} /></clipPath>
      <circle r={size + 3} className={'ring look' + seat.look} /><g clipPath={`url(#clip${player.id})`}><circle r={size} className={'back look' + seat.look} /><image href={`/people/${seat.look}.svg`} x={-size * 2.15} y={-size * 1.35} width={size * 4.6} height={size * 8.1} /></g>
      {names && index === 0 && <g className="name"><rect x={-people.map(item => seats.find(other => other.id === item.id)!.name).join(' + ').length * 4.6 - 8 + (people.length - 1) * size * .75} y={size + 5} width={people.map(item => seats.find(other => other.id === item.id)!.name).join(' + ').length * 9.2 + 16} height="22" rx="4" />
        <text x={(people.length - 1) * size * .75} y={size + 21}>{people.map(item => seats.find(other => other.id === item.id)!.name).join(' + ')}</text></g>}
    </g>;
  }))}</>;
}

/** The phone's map: drag to look around, tap a hex to choose it. */
export function TapMap({ match, seats, centre, reach, chosen, path, tap, tall = false }: { match: MatchView; seats: Seat[]; centre: number; reach?: Iterable<number>; chosen?: number | null; path?: number[]; tap?: (hex: number) => void; tall?: boolean }) {
  const { ui } = useText();
  const [zoom, setZoom] = useState(420);
  const [moved, setMoved] = useState<[number, number]>([0, 0]);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; from: [number, number]; far: boolean } | null>(null);
  const tallness = zoom * (tall ? 1 : .62);
  const clamp = (value: number, size: number, full: number) => size >= full ? (full - size) / 2 : Math.max(0, Math.min(full - size, value));
  const left = clamp(hexAt(centre).x + moved[0] - zoom / 2, zoom, width);
  const top = clamp(hexAt(centre).y + moved[1] - tallness / 2, tallness, height);
  const step = (factor: number) => setZoom(value => Math.max(200, Math.min(1300, value * factor)));
  return <div className={'tapmap' + (tall ? ' tall' : '')}>
    <svg ref={svg} viewBox={`${left} ${top} ${zoom} ${tallness}`} role="img" aria-label={ui.mapLabel}
      onPointerDown={event => { drag.current = { x: event.clientX, y: event.clientY, from: [left - hexAt(centre).x + zoom / 2, top - hexAt(centre).y + tallness / 2], far: false }; event.currentTarget.setPointerCapture(event.pointerId); }}
      onPointerMove={event => {
        const start = drag.current;
        if (!start) return;
        const scale = zoom / svg.current!.clientWidth;
        const [dx, dy] = [event.clientX - start.x, event.clientY - start.y];
        if (Math.hypot(dx, dy) > 8) start.far = true;
        if (start.far) setMoved([start.from[0] - dx * scale, start.from[1] - dy * scale]);
      }}
      onPointerCancel={() => { drag.current = null; }}
      onPointerUp={event => {
        const start = drag.current;
        drag.current = null;
        if (!start || start.far || !tap) return;
        const box = svg.current!.getBoundingClientRect();
        const hex = hexUnder(left + (event.clientX - box.left) / box.width * zoom, top + (event.clientY - box.top) / box.height * tallness);
        if (hex !== null) tap(hex);
      }}>
      <Layers match={match} reach={reach} chosen={chosen} path={path}><People match={match} seats={seats} size={13} names={false} /></Layers>
    </svg>
    <div className="zoom"><button type="button" aria-label={ui.zoomIn} onClick={() => step(.7)}>+</button><button type="button" aria-label={ui.zoomOut} onClick={() => step(1.4)}>−</button></div>
  </div>;
}
export const isBridge = (hex: number) => bridgeAt(hex) !== undefined;
