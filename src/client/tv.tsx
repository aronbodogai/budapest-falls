import { useEffect, useState } from 'react';
import { board, hexAt } from '../engine/board';
import { landingRound, lastRound, nightRound } from '../engine/state';
import type { View } from '../shared/projection';
import { clockOf, speaker } from '../shared/words';
import { useInvite } from './invite';
import { Layers, People } from './map';
import { Face, Timer } from './pieces';
import { Ranking } from './phone';
import { useText } from './text';

export function TvLobby({ view }: { view: View }) {
  const { ui } = useText();
  const { qr, link } = useInvite(view.code, 640);
  return <main className="tv-lobby"><div><h1>{ui.brand}</h1><p>{ui.tagline}</p><ul>{view.seats.map(seat => <li key={seat.id}><Face look={seat.look} on /><strong>{seat.name}</strong></li>)}</ul></div>
    <aside><p>{ui.tvWaiting}</p>{qr && <img src={qr} alt={ui.inviteQr} />}<strong className="tv-code">{view.code}</strong><p>{new URL(link).host}</p></aside></main>;
}

export function Tv({ view, offset }: { view: View; offset: number }) {
  const { ui, traits, language, fill } = useText();
  const match = view.match!;
  const say = speaker(language, view.seats);
  const time = clockOf(match.round);
  const twist = match.twist && say.twist(match.twist);
  const choosing = match.phase === 'choose' || match.phase === 'event' || match.phase === 'home';
  const newsItems = match.phase === 'tell' ? match.news : [];
  // The walked routes stay on the map while the round is told.
  const [trail, setTrail] = useState(false);
  useEffect(() => setTrail(match.phase === 'tell' || match.phase === 'event'), [match.phase]);
  if (match.phase === 'finished') return <main className="tv-end"><h1>{fill(ui.winner, { name: say.nameOf(match.ranking![0]!.id) })}</h1><Ranking view={view} wide /></main>;
  // The label goes above the landing zone, because names of people hang below them.
  const exitName = match.exit === null ? 0 : hexAt(match.exit).y < 130 ? hexAt(match.exit).y + 72 : hexAt(match.exit).y - 100;
  const until = landingRound - match.round;
  return <main className={'tv' + (match.night ? ' dark' : '')}>
    <svg className="tv-map" viewBox={`0 0 ${board.width} ${board.height}`} role="img" aria-label={ui.mapLabel}>
      <Layers match={match} chosen={match.twist && !['rain', 'blackout', 'radio'].includes(match.twist.type) ? match.twist.hex : null}>
        {trail && match.trips.map((trip, index) => trip.path.length > 1 && <polyline key={index} className="path" points={trip.path.map(hex => hexAt(hex).x + ',' + hexAt(hex).y).join(' ')} />)}
        {match.exit !== null && <g className="exit-name"><rect x={hexAt(match.exit).x - 120} y={exitName} width="240" height="30" rx="5" /><text x={hexAt(match.exit).x} y={exitName + 22}>{say.placeOf(match.exit)}</text></g>}
        <People match={match} seats={view.seats} size={24} names />
      </Layers>
    </svg>
    <aside>
    <section className="tv-round"><h1>{match.round ? fill(ui.roundOf, { round: match.round }) : ui.pickHomes}</h1>
      {match.round > 0 && <><p>{match.night ? fill(ui.darkNow, { time }) : fill(ui.darkIn, { time, count: nightRound - match.round })}</p><div className="meter"><i style={{ width: match.infected + '%' }} /></div>
        <p>{fill(ui.infected, { count: match.infected })}{match.fallen > 0 && match.phase === 'tell' && ', ' + fill(ui.fellThis, { count: match.fallen })}</p>
        <p><strong>{match.exit === null ? ui.unknownExit : <>{fill(ui.exitAt, { place: say.placeOf(match.exit) })}<br />{ until > 0 ? fill(ui.landsIn, { count: until }) : ui.landed + ', ' + (lastRound > match.round ? fill(ui.leavesIn, { count: lastRound - match.round }) : ui.lastCall)}</>}</strong></p></>}</section>
    {choosing && <section className="tv-time"><Timer deadline={match.deadline} offset={offset} /><p>{match.phase === 'event' ? ui.toAnswer : ui.toChoose}</p></section>}
    {newsItems.length > 0 && <section className="tv-news"><h2>{fill(ui.newsTitle, { round: match.round })}</h2><ul>{newsItems.slice(0, 7).map((fact, index) => <li key={index}>{say.fact(fact)}</li>)}</ul></section>}
    </aside>
    {twist && <section className={'tv-twist' + (hexAt(match.twist!.hex).y < board.height / 2 ? ' low' : '')} role="status"><small>{ui.twistTitle}</small><h2>{twist.title}</h2><p>{twist.text}</p></section>}
    <p className="credit">{ui.mapCredit}</p>
    <footer>{match.players.map(player => { const seat = view.seats.find(item => item.id === player.id)!; const alive = player.status === 'up';
      return <div key={player.id} className={player.status}><Face look={seat.look} on={player.chosen} /><div><strong>{seat.name}</strong>
        <span className={player.chosen && alive ? 'ok' : ''}>{!alive ? { down: ui.statusDown, dead: ui.statusDead, aboard: ui.statusAboard, left: ui.leftBehind }[player.status as 'down'] : choosing ? player.chosen ? '✓ ' + ui.isReady : ui.choosing : traits[player.trait]}</span>
        {alive && <small>{player.hurt ? ui.hurt : ui.fine}</small>}</div></div>; })}</footer>
  </main>;
}
