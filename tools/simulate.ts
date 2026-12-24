// Plays many games with bots only and prints how they end. node tools/simulate.ts is enough: npx vite-node tools/simulate.ts [games] [players]
import { apart } from '../src/engine/board';
import { applyEvent, rankingOf, refusePlay, startMatch } from '../src/engine/game';
import { defaultSettings } from '../src/engine/settings';
import type { Match } from '../src/engine/state';
import { botPlay } from '../src/shared/bot';
import { project, type RoomModel } from '../src/shared/projection';
import { infectedShare } from '../src/engine/world';

export function playBots(seed: string, count: number, watch?: (match: Match) => void): Match {
  const ids = Array.from({ length: count }, (_, index) => `00000000-0000-4000-8000-00000000000${index}`);
  let at = 0;
  let match: Match = startMatch(ids, defaultSettings, seed, at);
  for (let steps = 0; match.phase !== 'finished'; steps++) {
    if (steps > 3000) throw new Error('Never ends: ' + seed + ' round ' + match.round);
    let moved = false;
    for (const id of ids) {
      if (match.phase === 'finished') break;
      const room: RoomModel = { code: 'AAAAA', seats: ids.map((seat, look) => ({ id: seat, name: 'P' + look, kind: 'bot', look })), settings: defaultSettings, allowAgents: true, revision: 1, match, proposals: {}, talks: {}, ai: false };
      const play = botPlay(project(room, { role: 'player', host: false, seatId: id }), seed);
      if (!play) continue;
      const refused = refusePlay(match, id, play);
      if (refused) throw new Error([seed, match.round, id, JSON.stringify(play), refused].join(' '));
      match = applyEvent(match, { at: ++at, type: 'play', id, play });
      moved = true;
    }
    if (moved) { watch?.(match); continue; }
    match = applyEvent(match, { at: at = Math.max(at + 1, match.deadline ?? at), type: 'tick' });
    watch?.(match);
  }
  return match;
}

if (process.argv[1]?.endsWith('simulate.ts') || process.argv[1]?.includes('vite-node')) {
  const [games = '100', players = '4'] = process.argv.slice(-2).filter(value => /^\d+$/.test(value));
  const sum: Record<string, number> = {};
  const add = (key: string, value = 1) => { sum[key] = (sum[key] ?? 0) + value; };
  for (let game = 0; game < Number(games); game++) {
    const infected: Record<number, number> = {};
    const match = playBots('sim' + game, Number(players), now => { infected[now.round] = infectedShare(now); });
    add('rounds', match.round);
    for (const round of [1, 6, 10, 13]) add('infected ' + round, infected[round] ?? infectedShare(match));
    for (const player of match.players) { add(player.status); if (player.status === 'left') add('left, hexes away', apart(player.hex, match.exit)); if (player.status === 'left' && player.hex === match.exit) add('left at the exit'); if (player.bite) add('bitten'); add('items', player.items.length); add('goal ' + player.goal.type); }
    for (const score of rankingOf(match)) { add('points', score.points); if (score.goalDone) add('done ' + match.players.find(player => player.id === score.id)!.goal.type); }
    add('encounters', match.met.length);
    add('all escaped', match.players.every(player => player.status === 'aboard') ? 1 : 0);
  }
  for (const key of Object.keys(sum).sort()) console.log(key.padEnd(18), (sum[key]! / Number(games)).toFixed(2));
}
