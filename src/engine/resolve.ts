import { around, bridgeAt, hexAt, route } from './board';
import { encounterOf, encounters, type Prize } from './encounters';
import { loot, recipes, type ItemId } from './items';
import { die, pick, shuffled } from './rng';
import { boarding, bonuses, canRide, dangerAt, hordeAt, landingRound, lastRound, placeKey, playerOf, rangeOf, riskyPlace, searchesLeft, shutFor, slotsOf,
  sumOf, tierOf, type Act, type Entry, type Fact, type Match, type Player, type Quiet, type Ride, type Roll, type RollPart, type Stories, type Trip } from './state';
import { addZombies, crateItems, noise, removeZombies, somethingHappens } from './world';

function rollDice(match: Match, parts: RollPart[]): Roll {
  const dice: [number, number] = [die(match), die(match)];
  const total = dice[0] + dice[1] + sumOf(parts);
  return { dice, parts, total, tier: tierOf(total) };
}
const tell = (entry: Entry, roll: Roll, stories: Stories | undefined) => { entry.roll = roll; if (stories) entry.story = stories[roll.tier]; };

export function giveItem(match: Match, player: Player, item: ItemId, facts: Fact[]) {
  if (player.items.length < slotsOf(player)) {
    player.items.push(item);
    facts.push({ code: 'found', item, only: player.id });
  } else {
    match.drops[player.hex] = [...match.drops[player.hex] ?? [], item];
    facts.push({ code: 'full', item, only: player.id });
  }
}
const share = (match: Match, players: Player[], found: readonly ItemId[], facts: Fact[]) => {
  const order = shuffled(match, players);
  found.forEach((item, index) => giveItem(match, order[index % order.length]!, item, facts));
};

function hurt(match: Match, player: Player, amount: number, facts: Fact[], by: string | null = null) {
  if (player.status !== 'up' || !amount) return;
  player.health = Math.max(0, player.health - amount);
  facts.push({ code: 'hurt', who: player.id, count: amount });
  if (player.health) return;
  Object.assign(player, { status: 'down', downRound: match.round, downedBy: by } satisfies Partial<Player>);
  facts.push({ code: 'down', who: player.id, hex: player.hex, all: true });
}
/** Zombies got close enough. One in three times that means a bite, and only the victim knows. */
function mauled(match: Match, player: Player, amount: number, facts: Fact[]) {
  const infected = hordeAt(match, player.hex) > 0;
  hurt(match, player, amount, facts);
  if (infected && die(match) <= 2 && !player.bite) {
    player.bite = { round: match.round, dies: match.round + 4, delayed: false };
    facts.push({ code: 'bitten', only: player.id });
  }
}
function heal(player: Player, amount: number, facts: Fact[]) {
  const before = player.health;
  player.health = Math.min(5, player.health + amount);
  if (player.health > before) facts.push({ code: 'healed', who: player.id, count: player.health - before });
}

function perish(match: Match, player: Player, facts: Fact[]) {
  match.drops[player.hex] = [...match.drops[player.hex] ?? [], ...player.items, ...player.worn ? [player.worn] : []];
  Object.assign(player, { status: 'dead', health: 0, items: [], worn: null, ready: null, group: null } satisfies Partial<Player>);
  facts.push({ code: 'died', who: player.id, hex: player.hex, all: true });
  for (const other of match.players) if (other.goal.type === 'kill' && other.goal.target === player.id && player.downedBy === other.id) other.goal.done = true;
}

function reach(match: Match, player: Player, facts: Fact[]) {
  const { goal } = player;
  if (goal.type === 'visit' && !goal.done && goal.hex === player.hex) { goal.done = true; facts.push({ code: 'goal_visit', only: player.id }); }
  if (goal.type !== 'keepsake') return;
  if (goal.step === 0 && goal.hex === player.hex) { goal.step = 1; facts.push({ code: 'goal_keepsake', only: player.id }); }
  else if (goal.step === 1 && goal.to === player.hex) { goal.step = 2; facts.push({ code: 'goal_delivered', only: player.id }); }
}

/** Members who did not choose the same thing part ways. The largest part keeps the group. */
function splitGroups(match: Match) {
  for (const group of new Set(match.players.map(player => player.group))) {
    if (!group) continue;
    const parts = new Map<string, Player[]>();
    for (const player of match.players.filter(item => item.group === group)) {
      const act = player.status === 'up' ? player.pick?.act : undefined;
      const key = act?.type === 'move' ? String(act.to) : 'stay';
      parts.set(key, [...parts.get(key) ?? [], player]);
    }
    const sorted = [...parts.values()].sort((a, b) => b.length - a.length);
    sorted.forEach((members, index) => {
      const name = members.length < 2 ? null : index ? group + '.' + match.round + index : group;
      for (const player of members) {
        player.group = name;
        if (sorted.length > 1) match.report.push({ ids: [player.id], act: 'split', hex: player.hex, facts: [{ code: 'split' }] });
      }
    });
  }
}

function setOut(match: Match) {
  const waiting = match.players.filter(player => player.status === 'up' && player.pick?.act.type === 'move');
  while (waiting.length) {
    const first = waiting[0]!;
    const { to } = first.pick!.act as Act & { type: 'move' };
    const together = waiting.filter(player => player === first || first.group && player.group === first.group && player.hex === first.hex);
    for (const player of together) waiting.splice(waiting.indexOf(player), 1);
    const rides = together.map(player => (player.pick!.act as Act & { type: 'move' }).ride);
    const driver = together.find((player, index) => rides[index] === 'car' && canRide(player, 'car'));
    const ride: Ride = driver ? 'car' : together.every((player, index) => rides[index] === 'bike' && canRide(player, 'bike')) ? 'bike' : 'foot';
    if (driver) driver.items.splice(driver.items.indexOf('fuel'), 1);
    const range = Math.min(...together.map(player => rangeOf(match, player, ride)));
    const infected = (hex: number) => hordeAt(match, hex) > 0;
    const path = (route(first.hex, to, range, shutFor(match, together), infected) ?? route(first.hex, to, 12, shutFor(match, together), infected) ?? [first.hex]).slice(0, range + 1);
    const then: Trip['then'] = {};
    if (path.length <= 3) for (const player of together) { const next = (player.pick!.act as Act & { type: 'move' }).then; if (next) then[player.id] = next; }
    const entry: Entry = { ids: together.map(player => player.id), act: 'move', hex: first.hex, facts: [], words: first.pick!.words };
    const trip: Trip = { ids: entry.ids, path: [first.hex], rest: path.slice(1), ride, then, encounter: null, entry: match.report.push(entry) - 1 };
    match.trips.push(trip);
    if (infected(first.hex) && trip.rest.length) {
      const roll = rollDice(match, bonuses(match, together, 'run', dangerAt(match, first.hex), false));
      tell(entry, roll, first.pick!.stories);
      if (roll.tier === 'cost') hurt(match, pick(match, together), 1, entry.facts);
      if (roll.tier === 'trouble') { mauled(match, pick(match, together), 1, entry.facts); entry.facts.push({ code: 'trapped' }); trip.rest = []; }
    }
    if (ride === 'car' && trip.rest.length) entry.facts.push({ code: 'drove' });
  }
}

/** Walks until something happens on the way or the walk ends. */
function walkOn(match: Match, trip: Trip) {
  const entry = match.report[trip.entry]!;
  const walkers = () => trip.ids.map(id => playerOf(match, id)!).filter(player => player.status === 'up');
  while (trip.rest.length && walkers().length) {
    const next = trip.rest.shift()!;
    trip.path.push(next);
    entry.hex = next;
    for (const player of walkers()) { player.hex = next; reach(match, player, entry.facts); }
    if (hordeAt(match, next)) {
      trip.rest = [];
      trip.then = {};
      entry.facts.push({ code: 'blocked', hex: next, count: hordeAt(match, next), all: true });
      return;
    }
    if (trip.encounter || !(somethingHappens(match) || walkers().some(player => player.quietRounds >= 2))) continue;
    const fits = encounters.filter(item => !('kinds' in item) || (item.kinds as readonly string[]).includes(hexAt(next).kind));
    const fresh = fits.filter(item => !match.met.includes(item.id));
    trip.encounter = pick(match, fresh.length ? fresh : fits).id;
    match.met.push(trip.encounter);
    return;
  }
}

/** The dangers of the road grow with the infection. */
export const roadDanger = (match: { round: number }) => match.round < 8 ? 0 : 1;

function meet(match: Match, trip: Trip) {
  const walkers = trip.ids.map(id => playerOf(match, id)!);
  const counts = new Map<string, { count: number; player: Player }>();
  for (const player of walkers) {
    if (!player.answer) continue;
    const old = counts.get(player.answer.choice);
    counts.set(player.answer.choice, { count: (old?.count ?? 0) + 1, player: old?.player ?? player });
  }
  const chosen = [...counts.values()].sort((a, b) => b.count - a.count)[0]?.player.answer ?? { choice: 'walk' };
  const encounter = encounterOf(trip.encounter!);
  const entry: Entry = { ids: trip.ids, act: 'encounter', hex: walkers[0]!.hex, facts: [], encounter: encounter.id, choice: chosen.choice };
  match.report.push(entry);
  if (chosen.choice === 'walk') return;
  const own = 'skill' in chosen;
  const option = encounter.choices.find(item => item.id === chosen.choice);
  const prize: Prize = option?.prize ?? { loot: 'homes' };
  const roll = rollDice(match, bonuses(match, walkers, own ? chosen.skill : option!.skill, roadDanger(match), false));
  tell(entry, roll, own ? chosen.stories : undefined);
  if (own) entry.words = chosen.words;
  if (roll.tier === 'trouble') {
    hurt(match, pick(match, walkers), 1, entry.facts);
    entry.facts.push({ code: noise(match, entry.hex) ? 'noise' : 'unheard' });
    if (trip.rest.length) entry.facts.push({ code: 'cut_short' });
    trip.rest = [];
    trip.then = {};
    return;
  }
  const found = prize.item ? [prize.item] : prize.loot ? shuffled(match, loot[prize.loot]).slice(0, prize.count ?? 1) : [];
  share(match, walkers, found, entry.facts);
  for (const player of walkers) {
    if (prize.heal) heal(player, prize.heal, entry.facts);
    if (prize.reveal) player.known = [...new Set([...player.known, ...around(entry.hex, prize.reveal)])];
    if (option?.helps) player.helped++;
  }
  if (prize.reveal) entry.facts.push({ code: 'revealed', count: prize.reveal });
  if (prize.clears) for (const hex of hexAt(entry.hex).near) removeZombies(match, hex, prize.clears);
  if (roll.tier === 'cost') hurt(match, pick(match, walkers), 1, entry.facts);
}

type Job = { players: Player[]; act: Act };
const jobOrder: Act['type'][] = ['clear', 'craft', 'help', 'rest', 'hide', 'search', 'signal', 'fight', 'board', 'attack'];

function jobs(match: Match): Job[] {
  const list: Job[] = [];
  for (const player of match.players) {
    if (player.status !== 'up') continue;
    const trip = match.trips.find(item => item.ids.includes(player.id));
    let act: Act | undefined = trip ? trip.then[player.id] : player.pick?.act;
    if (!trip && hordeAt(match, player.hex) && (!act || ['stay', 'rest'].includes(act.type))) act = { type: 'hide' };
    if (!act || act.type === 'stay' || act.type === 'move') continue;
    const same = JSON.stringify(act);
    const shared = act.type !== 'attack' && act.type !== 'craft' && player.group
      && list.find(job => JSON.stringify(job.act) === same && job.players[0]!.group === player.group && job.players[0]!.hex === player.hex);
    if (shared) shared.players.push(player); else list.push({ players: [player], act });
  }
  return list.sort((a, b) => jobOrder.indexOf(a.act.type) - jobOrder.indexOf(b.act.type));
}

function search(match: Match, players: Player[], act: Quiet & { type: 'search' }, entry: Entry) {
  const { hex } = players[0]!;
  entry.place = act.place;
  if (searchesLeft(match, hex, act.place) <= 0) return void entry.facts.push({ code: 'nothing_left' });
  const danger = dangerAt(match, hex) + riskyPlace(hex, act.place);
  const roll = rollDice(match, bonuses(match, players, 'search', danger, false));
  tell(entry, roll, players[0]!.pick?.stories);
  if (roll.tier === 'trouble') {
    entry.facts.push({ code: 'found_nothing' });
    mauled(match, pick(match, players), danger ? 1 : 0, entry.facts);
  } else {
    const table = act.place < 0 ? 'homes' : hexAt(hex).places[act.place]![1];
    share(match, players, shuffled(match, loot[table]).slice(0, players.length + (roll.tier === 'success' ? 1 : 0)), entry.facts);
    const key = placeKey(hex, act.place);
    match.empty[key] = (match.empty[key] ?? 0) + 1;
    if (roll.tier === 'cost' && danger) hurt(match, pick(match, players), 1, entry.facts);
  }
  if (roll.tier !== 'success' || players.length > 2) entry.facts.push({ code: noise(match, hex) ? 'noise' : 'unheard' });
}

function attack(match: Match, attacker: Player, victim: Player, entry: Entry) {
  const struck: Entry = { ids: [victim.id], act: 'attacked', hex: victim.hex, facts: [] };
  if (victim.status === 'down') {
    victim.downedBy = attacker.id;
    perish(match, victim, entry.facts);
    return;
  }
  match.report.push(struck);
  const mine = rollDice(match, bonuses(match, [attacker], 'fight', 0, false));
  const theirs = rollDice(match, bonuses(match, [victim], 'fight', 0, false));
  entry.roll = mine;
  entry.against = { id: victim.id, roll: theirs };
  struck.roll = theirs;
  const surprise = attacker.group !== null && attacker.group === victim.group;
  if (mine.total > theirs.total) {
    hurt(match, victim, surprise ? 3 : 2, struck.facts, attacker.id);
    entry.facts.push({ code: 'attack_won', who: victim.id });
    entry.facts.push(...struck.facts.filter(fact => fact.code === 'down').map(fact => ({ ...fact, all: undefined })));
  } else {
    entry.facts.push({ code: 'attack_lost', who: victim.id });
    struck.facts.push({ code: 'fought_off' });
    if (mine.total < theirs.total) hurt(match, attacker, 2, entry.facts);
  }
  if (surprise) attacker.group = null;
}

function perform(match: Match, { players: all, act }: Job) {
  const players = all.filter(player => player.status === 'up');
  const first = players[0];
  if (!first) return;
  const { hex } = first;
  const entry: Entry = { ids: players.map(player => player.id), act: act.type, hex, facts: [], words: first.pick?.words };
  match.report.push(entry);
  const { facts } = entry;
  const attempt = (skill: 'hide' | 'fight' | 'talk' | 'run', danger: number, grouped = false) => {
    const roll = rollDice(match, bonuses(match, players, skill, danger, grouped));
    tell(entry, roll, first.pick?.stories);
    return roll.tier;
  };
  switch (act.type) {
    case 'clear': {
      const index = match.bridges.findIndex((state, bridge) => state === 'blocked' && besideBridge(hex, bridge));
      if (index < 0) return void facts.push({ code: 'too_late' });
      match.bridges[index] = 'open';
      facts.push({ code: 'bridge_open', hex, all: true });
      return;
    }
    case 'craft': {
      const recipe = recipes.find(item => item.id === act.recipe)!;
      if (![...recipe.needs, ...recipe.keeps].every(item => first.items.includes(item))) return void facts.push({ code: 'missing' });
      for (const item of recipe.needs) takeOut(first, item);
      giveItem(match, first, recipe.makes, facts);
      return;
    }
    case 'help': {
      if (act.target === 'survivor') {
        const spot = match.survivors.indexOf(hex);
        if (spot < 0) return void facts.push({ code: 'too_late' });
        const tier = attempt('talk', dangerAt(match, hex));
        if (tier === 'trouble') return mauled(match, pick(match, players), 1, facts);
        match.survivors.splice(spot, 1);
        for (const player of players) player.helped++;
        share(match, players, crateItems(match, tier === 'success' ? 2 : 1), facts);
        facts.push({ code: 'survivor_saved', hex, all: true });
        return;
      }
      const target = playerOf(match, act.target)!;
      const giver = players.find(player => player.items.includes('medicine'));
      const beside = target.hex === hex || hexAt(hex).near.includes(target.hex);
      if (!beside || target.status !== 'down' || !giver) return void facts.push({ code: 'too_late' });
      takeOut(giver, 'medicine');
      Object.assign(target, { status: 'up', health: 2, downedBy: null } satisfies Partial<Player>);
      for (const player of players) player.helped++;
      facts.push({ code: 'saved', who: target.id, all: true });
      match.report.push({ ids: [target.id], act: 'rescued', hex: target.hex, facts: [{ code: 'saved', who: target.id }] });
      return;
    }
    case 'rest':
      for (const player of players) heal(player, 1, facts);
      return;
    case 'hide': {
      if (!hordeAt(match, hex)) return void facts.push({ code: 'hidden' });
      const tier = attempt('hide', dangerAt(match, hex));
      if (tier === 'trouble') mauled(match, pick(match, players), 1, facts);
      else {
        facts.push({ code: 'hidden' });
        if (tier === 'success') removeZombies(match, hex, 1);
        else hurt(match, pick(match, players), 1, facts);
      }
      return;
    }
    case 'search': return search(match, players, act, entry);
    case 'signal': {
      const tier = attempt('talk', dangerAt(match, hex));
      if (tier !== 'trouble') {
        match.drops[hex] = [...match.drops[hex] ?? [], ...crateItems(match, tier === 'success' ? 3 : 2)];
        facts.push({ code: 'crate', hex, all: true });
      }
      if (tier !== 'success') facts.push({ code: noise(match, hex) ? 'noise' : 'unheard' });
      return;
    }
    case 'fight': {
      if (!hordeAt(match, hex)) return void facts.push({ code: 'already_clear' });
      const tier = attempt('fight', dangerAt(match, hex), true);
      if (tier === 'trouble') { mauled(match, pick(match, players), 2, facts); return; }
      removeZombies(match, hex, 3);
      if (tier === 'cost') hurt(match, pick(match, players), 1, facts);
      facts.push(hordeAt(match, hex) ? { code: 'pushed_back', count: hordeAt(match, hex), hex, all: true } : { code: 'cleared', hex, all: true });
      return;
    }
    case 'board': {
      if (!boarding(match, hex)) return void facts.push({ code: 'too_late' });
      const tier = attempt('run', dangerAt(match, hex, 'board'), true);
      if (tier === 'trouble') { hurt(match, pick(match, players), 1, facts); facts.push({ code: 'missed' }); return; }
      if (tier === 'cost') { const unlucky = pick(match, players); if (unlucky.health > 1) hurt(match, unlucky, 1, facts); }
      const order = match.players.filter(player => player.status === 'aboard').length;
      players.forEach((player, index) => {
        Object.assign(player, { status: 'aboard', group: null, escapedRound: match.round * 10 + order + index, vote: false } satisfies Partial<Player>);
        facts.push({ code: 'aboard', who: player.id, all: true });
      });
      return;
    }
    case 'attack': {
      const victim = playerOf(match, act.target)!;
      if (victim.hex !== hex || !['up', 'down'].includes(victim.status)) return void facts.push({ code: 'too_late' });
      attack(match, first, victim, entry);
    }
  }
}

/** True beside a bridge or on it. */
export const besideBridge = (hex: number, index: number) => [hex, ...hexAt(hex).near].some(id => bridgeAt(id) === index);
export function takeOut(player: Player, item: ItemId) {
  player.items.splice(player.items.indexOf(item), 1);
  if (player.ready === item && !player.items.includes(item)) player.ready = null;
}

/** The first half of a round: groups split, everyone sets out. True when someone has to answer an encounter first. */
export function resolveMoves(match: Match): boolean {
  match.report = [];
  match.trips = [];
  splitGroups(match);
  setOut(match);
  for (const trip of match.trips) walkOn(match, trip);
  for (const trip of match.trips) for (const id of trip.ids) { const player = playerOf(match, id)!; player.quietRounds = trip.encounter ? 0 : player.quietRounds + 1; }
  return match.trips.some(trip => trip.encounter);
}

/** The second half: encounters, the rest of the walk, every other action, and who lives. True when the game is over. */
export function resolveActions(match: Match): boolean {
  for (const trip of match.trips) {
    if (!trip.encounter) continue;
    meet(match, trip);
    walkOn(match, trip);
  }
  for (const job of jobs(match)) perform(match, job);
  const news: Fact[] = [];
  for (const player of match.players) {
    if (!['up', 'down'].includes(player.status)) continue;
    if (player.bite && player.bite.dies <= match.round) {
      perish(match, player, news);
      addZombies(match, player.hex, 1);
    } else if (player.status === 'down' && player.downRound < match.round) perish(match, player, news);
  }
  if (news.length) match.report.push({ ids: [], act: 'news', hex: 0, facts: news });
  const aboard = match.players.filter(player => player.status === 'aboard');
  const alive = match.players.filter(player => player.status === 'up' || player.status === 'down');
  const leave = aboard.filter(player => player.vote).length > aboard.length / 2;
  const over = !alive.length || match.round >= lastRound || match.round >= landingRound && aboard.length > 0 && leave;
  if (over) {
    for (const player of alive) player.status = 'left';
    match.report.push({ ids: [], act: 'news', hex: match.exit, facts: [{ code: aboard.length ? 'took_off' : 'empty_flight', count: aboard.length, all: true }] });
  }
  if (!over) wait(match, aboard);
  return over;
}

/** Waiting costs the people on board: zombies reach the open door, more often every round. */
function wait(match: Match, aboard: Player[]) {
  for (const player of aboard) {
    if (die(match) > (match.round - landingRound + 1) * 2) continue;
    const facts: Fact[] = [];
    player.health = Math.max(0, player.health - 1);
    facts.push({ code: 'hurt', who: player.id, count: 1 });
    if (!player.health) perish(match, player, facts);
    match.report.push({ ids: [player.id], act: 'waited', hex: player.hex, facts });
  }
}
