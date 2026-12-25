import { describe, expect, it } from 'vitest';
import { bridgeAt, board, hexAt, hexes, isHex, route, spreadFrom } from '../src/engine/board';
import { applyEvent, homeChoices, rankingOf, refusePlay, replayMatch, startMatch, type GameEvent } from '../src/engine/game';
import { encounters } from '../src/engine/encounters';
import { itemIds } from '../src/engine/items';
import { defaultSettings } from '../src/engine/settings';
import { hordeAt, oddsFor, playerOf, slotsOf, tierOf, type Match, type Play } from '../src/engine/state';
import { infectedShare } from '../src/engine/world';
import { botPlay } from '../src/shared/bot';
import { catalogFor } from '../src/shared/i18n';
import { project, type RoomModel } from '../src/shared/projection';
import { matchWords } from '../src/shared/understand';

const idsOf = (count: number) => Array.from({ length: count }, (_, index) => `00000000-0000-4000-8000-00000000000${index}`);
const roomOf = (match: Match): RoomModel => ({ code: 'AAAAA', seats: match.players.map(({ id }, look) => ({ id, name: 'P' + look, kind: 'bot', look })),
  settings: defaultSettings, allowAgents: true, revision: 1, match, proposals: {}, talks: {}, ai: false });
const viewOf = (match: Match, id: string) => project(roomOf(match), { role: 'player', host: false, seatId: id });

/** Plays bots to the end and keeps every event. */
function playOut(seed: string, count: number, watch: (match: Match) => void = () => {}) {
  const ids = idsOf(count);
  const events: GameEvent[] = [];
  let match = startMatch(ids, defaultSettings, seed, 0);
  let at = 0;
  for (let step = 0; match.phase !== 'finished' && step < 3000; step++) {
    let moved = false;
    for (const id of ids) {
      const play = match.phase === 'finished' ? null : botPlay(viewOf(match, id), seed);
      if (!play) continue;
      expect(refusePlay(match, id, play), JSON.stringify(play)).toBeNull();
      events.push({ at: ++at, type: 'play', id, play });
      match = applyEvent(match, events.at(-1)!);
      moved = true;
    }
    if (!moved) {
      events.push({ at: at = Math.max(at + 1, match.deadline ?? 0), type: 'tick' });
      match = applyEvent(match, events.at(-1)!);
    }
    watch(match);
  }
  return { match, events, ids };
}
const play = (match: Match, id: string, value: Play) => { expect(refusePlay(match, id, value)).toBeNull(); return applyEvent(match, { at: 1, type: 'play', id, play: value }); };
const tick = (match: Match) => applyEvent(match, { at: match.deadline!, type: 'tick' });
/** Two players at home in round 1, no zombies. */
function opening(count = 2) {
  let match = startMatch(idsOf(count), defaultSettings, 'open', 0);
  for (const player of match.players) match = play(match, player.id, { type: 'home', hex: player.hex, trait: 'medic' });
  while (match.phase !== 'choose') match = tick(match);
  match = structuredClone(match);
  match.zombies = {};
  return match;
}

describe('the map of Budapest', () => {
  it('joins Buda and Pest only by the bridges', () => {
    const start = hexes.findIndex((_, id) => bridgeAt(id) === undefined);
    const dry = spreadFrom(start, 200, hex => bridgeAt(hex) !== undefined).size;
    expect(dry).toBeLessThan(hexes.length * .6);
    expect(spreadFrom(start, 200).size).toBe(hexes.length);
    expect(board.bridges.map(bridge => bridge.name)).toContain('Széchenyi lánchíd');
  });
  it('has real places and neighbours that agree', () => {
    expect(hexes.reduce((sum, hex) => sum + hex.places.length, 0)).toBeGreaterThan(1000);
    hexes.forEach((hex, id) => hex.near.forEach(other => { expect(isHex(other)).toBe(true); expect(hexAt(other).near).toContain(id); }));
    const [a, b] = [0, hexAt(0).near[0]!];
    expect(route(a, b, 1, () => false, () => false)).toEqual([a, b]);
  });
});

describe('whole games', () => {
  it.each([2, 3, 4, 8])('%i bots play to the end, keep the rules and replay exactly', count => {
    const { match, events, ids } = playOut('game' + count, count, now => {
      for (const player of now.players) {
        expect(player.health).toBeGreaterThanOrEqual(0);
        expect(isHex(player.hex)).toBe(true);
        expect(player.items.length).toBeLessThanOrEqual(slotsOf(player));
      }
      for (const entry of now.report) for (const fact of entry.facts) if (fact.code === 'hurt') expect(fact.count).toBeGreaterThan(0);
    });
    expect(match.phase).toBe('finished');
    const ranking = rankingOf(match);
    const settings = defaultSettings;
    expect(replayMatch({ version: 1, seats: ids.map(id => ({ id, name: 'x' })), settings, seed: 'game' + count, startedAt: 0, events, ranking })).toEqual(match);
    // Everyone gets a share for every survivor who got out.
    const out = match.players.filter(player => player.status === 'aboard').length;
    if (!out) expect(ranking.every(score => score.shared === 0)).toBe(true);
    else expect(ranking.some(score => score.shared > 0)).toBe(true);
  });
  it('gets worse with every third of the game', () => {
    const share: Record<number, number> = {};
    playOut('worse', 4, now => { share[now.round] ??= infectedShare(now); });
    expect(share[6]).toBeGreaterThan(share[1]!);
    expect(share[12]).toBeGreaterThan(share[6]!);
  });
});

describe('what others may see', () => {
  it('never shows a bag, goal, bite or health to anyone else', () => {
    playOut('secret', 4, match => {
      if (match.phase === 'finished') return;
      const marked = structuredClone(match);
      const [first, second] = marked.players as [typeof marked.players[0], typeof marked.players[0]];
      first.items = ['radio'];
      first.bite = { round: 1, dies: 99, delayed: false };
      first.goal = { type: 'medicines', done: false } as typeof first.goal;
      const plain = structuredClone(marked);
      plain.players[0]!.items = ['goulash'];
      plain.players[0]!.goal = { type: 'last', done: false } as typeof first.goal;
      const tv = (state: Match) => project(roomOf(state), { role: 'spectator', host: false });
      // The same picture whatever is in the bag: nothing about it can leak, even through a group.
      expect(viewOf(marked, second.id)).toEqual(viewOf(plain, second.id));
      expect(tv(marked)).toEqual(tv(plain));
      expect(tv(marked).match!.secrets).toBeNull();
      expect(viewOf(marked, first.id).me!.items).toEqual(['radio']);
      expect(tv(marked).match!.players.every(player => player.health === null)).toBe(true);
    });
  });
});

describe('choices', () => {
  it('lets you move only to hexes in reach and searches a place', () => {
    const match = opening();
    const [me] = match.players;
    const far = hexes.findIndex((_, id) => !spreadFrom(me!.hex, 12).has(id));
    expect(refusePlay(match, me!.id, { type: 'act', act: { type: 'move', to: far, ride: 'foot' } })).toBe('OUT_OF_RANGE');
    expect(refusePlay(match, me!.id, { type: 'use', item: 'radio' })).toBe('NO_ITEM');
    expect(homeChoices(match, me!)).toContain(me!.start);
    let next = play(match, me!.id, { type: 'act', act: { type: 'search', place: -1 } });
    while (next.phase === 'choose') next = tick(next);
    expect(next.report.some(entry => entry.act === 'search' && entry.roll)).toBe(true);
  });
  it('keeps a group together only when both pick the same hex', () => {
    const base = opening();
    const [a, b] = base.players.map(player => player.id) as [string, string];
    playerOf(base, b)!.hex = playerOf(base, a)!.hex;
    let match = play(play(base, a, { type: 'invite', to: b }), b, { type: 'accept', from: a });
    expect(playerOf(match, a)!.group).toBe(playerOf(match, b)!.group);
    const [north, south] = hexAt(playerOf(match, a)!.hex).near.filter(hex => bridgeAt(hex) === undefined) as [number, number];
    const go = (state: Match, first: number, second: number) => {
      let next = play(play(state, a, { type: 'act', act: { type: 'move', to: first, ride: 'foot' } }), b, { type: 'act', act: { type: 'move', to: second, ride: 'foot' } });
      while (next.phase === 'choose' || next.phase === 'event') next = tick(next);
      return next;
    };
    match = go(match, north, north);
    expect(playerOf(match, a)!.group).not.toBeNull();
    expect(go({ ...structuredClone(base), players: structuredClone(play(play(base, a, { type: 'invite', to: b }), b, { type: 'accept', from: a }).players) }, north, south).players.map(player => player.group)).toEqual([null, null]);
  });
  it('swaps inside a group only when both agree', () => {
    let match = opening();
    const [a, b] = match.players.map(player => player.id) as [string, string];
    Object.assign(playerOf(match, a)!, { items: ['radio'], group: 'g' });
    Object.assign(playerOf(match, b)!, { items: ['rope'], group: 'g', hex: playerOf(match, a)!.hex });
    match = play(play(match, a, { type: 'offer', to: b, item: 'radio' }), b, { type: 'reply', from: a, item: 'rope' });
    expect(playerOf(match, a)!.items).toEqual(['radio']);
    match = play(match, a, { type: 'settle', to: b, yes: true });
    expect([playerOf(match, a)!.items, playerOf(match, b)!.items]).toEqual([['rope'], ['radio']]);
    match = play(play(match, b, { type: 'offer', to: a, item: 'radio' }), a, { type: 'reply', from: b, item: null });
    expect(playerOf(match, a)!.items.sort()).toEqual(['radio', 'rope']);
    match = play(match, a, { type: 'leave' });
    expect(match.players.every(player => player.group === null)).toBe(true);
  });
  it('wears bags for more room, drops, takes, uses and holds things', () => {
    let match = opening();
    const [me] = match.players;
    Object.assign(playerOf(match, me!.id)!, { items: ['backpack', 'goulash', 'bat', 'medicine'], health: 2, bite: { round: 1, dies: 5, delayed: false } });
    const self = () => playerOf(match, me!.id)!;
    match = play(match, me!.id, { type: 'wear', item: 'backpack' });
    expect(slotsOf(self())).toBe(9);
    match = play(match, me!.id, { type: 'ready_item', item: 'bat' });
    match = play(match, me!.id, { type: 'drop', item: 'goulash' });
    match = play(match, me!.id, { type: 'take', item: 'goulash' });
    match = play(match, me!.id, { type: 'use', item: 'medicine' });
    expect(self()).toMatchObject({ health: 4, ready: 'bat', bite: { dies: 7 }, items: ['bat', 'goulash'] });
    expect(refusePlay(match, me!.id, { type: 'use', item: 'goulash' })).toBe('ALREADY_USED');
    match = play(match, me!.id, { type: 'infected_goal' });
    expect(self().goal.type).toBe('infected');
  });
  /** Everyone acts, then the clock runs until the round has been resolved. */
  const round = (state: Match, acts: Record<string, Play>) => {
    let next = state;
    for (const [id, value] of Object.entries(acts)) next = play(next, id, value);
    while (next.phase === 'choose' || next.phase === 'event') next = tick(next);
    return next;
  };
  it('makes things, helps the fallen and opens bridges', () => {
    const base = opening(3);
    const [a, b, c] = base.players.map(player => player.id) as [string, string, string];
    const bridge = hexes.findIndex((_, id) => bridgeAt(id) !== undefined);
    base.bridges[bridgeAt(bridge)!] = 'blocked';
    Object.assign(playerOf(base, a)!, { items: ['palinka', 'towel'] });
    Object.assign(playerOf(base, b)!, { status: 'down', health: 0, downRound: 1, hex: playerOf(base, c)!.hex });
    Object.assign(playerOf(base, c)!, { items: ['medicine'] });
    const made = round(base, { [a]: { type: 'act', act: { type: 'craft', recipe: 'molotov' } }, [c]: { type: 'act', act: { type: 'help', target: b } } });
    expect(playerOf(made, a)!.items).toEqual(['molotov']);
    expect(playerOf(made, b)).toMatchObject({ status: 'up', health: 2 });
    const beside = structuredClone(base);
    playerOf(beside, a)!.hex = hexAt(bridge).near.find(hex => bridgeAt(hex) === undefined)!;
    expect(round(beside, { [a]: { type: 'act', act: { type: 'clear' } } }).bridges[bridgeAt(bridge)!]).toBe('open');
  });
  it('lets the player with that goal kill their ex, and bites kill later', () => {
    let match = opening(4);
    const [a, b, c] = match.players.map(player => player.id) as [string, string, string];
    Object.assign(playerOf(match, a)!, { goal: { type: 'kill', target: b, done: false }, items: ['bat'], ready: 'bat' });
    Object.assign(playerOf(match, b)!, { hex: playerOf(match, a)!.hex, status: 'down', health: 0, downRound: 1 });
    Object.assign(playerOf(match, c)!, { bite: { round: 1, dies: 1, delayed: false } });
    match = round(match, { [a]: { type: 'act', act: { type: 'attack', target: b } } });
    expect(playerOf(match, b)!.status).toBe('dead');
    expect(rankingOf(match).find(score => score.id === a)).toMatchObject({ goal: 15, goalDone: true });
    expect(playerOf(match, c)!.status).toBe('dead');
  });
  it('rolls for both sides when a healthy player is attacked', () => {
    const match = opening();
    const [a, b] = match.players.map(player => player.id) as [string, string];
    playerOf(match, b)!.hex = playerOf(match, a)!.hex;
    const after = round(match, { [a]: { type: 'act', act: { type: 'attack', target: b } } });
    expect(after.report.find(entry => entry.act === 'attack')!.against!.id).toBe(b);
    expect(after.report.some(entry => entry.act === 'attacked')).toBe(true);
  });
  it('boards at the landing place and shares the reward', () => {
    const match = opening();
    match.round = 13;
    for (const player of match.players) Object.assign(player, { hex: match.exit, trait: 'runner', items: ['rope'], ready: 'rope', boost: { run: 6 } });
    const [a, b] = match.players.map(player => player.id) as [string, string];
    const after = round(match, { [a]: { type: 'act', act: { type: 'board' } }, [b]: { type: 'act', act: { type: 'board' } } });
    expect(after.players.map(player => player.status)).toEqual(['aboard', 'aboard']);
    expect(rankingOf(after).every(score => score.escape === 10 && score.shared === 6)).toBe(true);
  });
  it('takes a story from the director but only for a twist the rules allow', () => {
    let match = opening();
    match.round = 2;
    match = round(match, Object.fromEntries(match.players.map(player => [player.id, { type: 'act', act: { type: 'rest' } }])));
    expect(match.twists.length).toBeGreaterThan(0);
    expect(applyEvent(match, { at: 1, type: 'twist', index: 99, title: 'x', text: 'y' }).twist).toBeNull();
    expect(applyEvent(match, { at: 1, type: 'twist', index: 0, title: 'x', text: 'y' }).twist).toMatchObject({ title: 'x' });
  });
  it('has honest odds for two dice', () => {
    for (let bonus = -4; bonus <= 6; bonus++) {
      const count = { success: 0, cost: 0, trouble: 0 };
      for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) count[tierOf(a + b + bonus)]++;
      const odds = oddsFor(bonus);
      expect(odds.success + odds.cost + odds.trouble).toBe(100);
      for (const tier of ['success', 'cost', 'trouble'] as const) expect(Math.abs(odds[tier] - count[tier] / .36)).toBeLessThan(1.5);
    }
  });
  it('understands plain English and Hungarian without AI', () => {
    const match = opening();
    const view = viewOf(match, match.players[0]!.id);
    expect(matchWords(view, 'I search the homes')).toEqual({ type: 'search', place: -1 });
    expect(matchWords(view, 'hide')).toEqual({ type: 'hide' });
    const hungarian = { ...view, settings: { ...view.settings, language: 'hu' as const } };
    expect(matchWords(hungarian, 'elbújok')).toEqual({ type: 'hide' });
  });
  it('leaves zombies out of an empty hex', () => { const match = opening(); expect(hordeAt(match, match.players[0]!.hex)).toBe(0); });
});

describe('words', () => {
  it('has the same keys in both languages, a name for every item and a story for every encounter', () => {
    const keys = (value: unknown, path = ''): string[] => value && typeof value === 'object' ? Object.entries(value).flatMap(([key, inner]) => keys(inner, path + '.' + key)) : [path];
    const [en, hu] = [catalogFor('en'), catalogFor('hu')];
    expect(keys(hu).sort()).toEqual(keys(en).sort());
    for (const item of itemIds) expect(en.items[item], item).toBeTruthy();
    for (const item of encounters) expect(Object.keys(en.encounters[item.id].choices).sort()).toEqual(item.choices.map(choice => choice.id).sort());
  });
});
