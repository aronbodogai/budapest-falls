import { useEffect, useRef, useState } from 'react';
import { hexAt, route, around, bridgeAt } from '../engine/board';
import { effectOf, recipes, traits, type ItemId, type Trait } from '../engine/items';
import { landingRound, type Act, type Entry, type Quiet, type Ride } from '../engine/state';
import type { MatchView, MeView, View } from '../shared/projection';
import { partsOf } from '../shared/odds';
import { reachable } from '../shared/understand';
import { clockOf, speaker } from '../shared/words';
import { Dialog } from './dialog';
import { TapMap } from './map';
import { Face, Hearts, Icon, Odds, PartsLine, RollView, Timer, usable, type Command } from './pieces';
import { useText } from './text';
import type { Intent } from './link';

type Play = Extract<Intent, { type: 'play' }>['play'];

type Screen = { view: View; match: MatchView; me: MeView; offset: number; command: Command; play: (play: Play) => void; disabled: boolean; say: ReturnType<typeof speaker> };
const selfOf = ({ view, match }: Screen) => match.players.find(player => player.id === view.seatId)!;
const lookOf = (view: View, id: string) => view.seats.find(seat => seat.id === id)!.look;

function Top({ title, help, screen }: { title: string; help?: string; screen: Screen }) {
  return <header className="top"><div><h1>{title}</h1>{help && <p>{help}</p>}</div><Timer deadline={screen.match.deadline} offset={screen.offset} /></header>;
}

function PickHome({ screen }: { screen: Screen }) {
  const { ui, traits: names, traitHints, fill } = useText();
  const { view, match, me, play, disabled, say } = screen;
  const self = selfOf(screen);
  const [hex, setHex] = useState(self.hex);
  const [trait, setTrait] = useState<Trait>(self.trait);
  return <>
    <Top title={ui.whereHome} help={ui.whereHomeHelp} screen={screen} />
    <TapMap match={match} seats={view.seats} centre={self.hex} reach={me.homes} chosen={hex} tap={next => { if (me.homes.includes(next)) setHex(next); }} />
    <div className="body">
      <p className="lead">{say.placeOf(hex)}, {hexAt(hex).area}</p>
      <h2>{ui.goodAt}</h2>
      <div className="tiles">{traits.map(name => <button key={name} type="button" className="tile" aria-pressed={trait === name} onClick={() => setTrait(name)}><strong>{names[name]}</strong><small>{traitHints[name]}</small></button>)}</div>
      <GoalCard screen={screen} />
      <div className="bottom">{me.settled && <p className="note">{ui.waitOthers}</p>}
        <button type="button" className="main big" disabled={disabled} onClick={() => play({ type: 'home', hex, trait })}>{fill(ui.startAs, { trait: names[trait] })}</button></div>
    </div>
  </>;
}

function GoalCard({ screen }: { screen: Screen }) {
  const { ui, fill } = useText();
  const { match, me, play, say, disabled } = screen;
  return <section className="card goal"><h3>{ui.secretGoal} <span>{me.goalDone ? ui.goalDone : fill(ui.points, { count: me.goalWorth })}</span></h3><p>{say.goal(me.goal)}</p>
    {match.phase === 'choose' && me.mayRefuse && <button type="button" className="plain" disabled={disabled} onClick={() => play({ type: 'refuse_goal' })}>{ui.refuseGoal}</button>}
    {match.phase === 'choose' && me.bite && me.goal.type !== 'infected' && <button type="button" className="plain" disabled={disabled} onClick={() => play({ type: 'infected_goal' })}>{ui.infectedGoal}</button>}
  </section>;
}

type Recognition = { lang: string; interimResults: boolean; onresult: (event: { results: { transcript: string }[][] }) => void; onend: () => void; onerror: () => void; start: () => void; stop: () => void };
/** Your own words, typed or dictated. The microphone button shows only where the browser can listen. */
function OwnWords({ placeholder, button, disabled, send }: { placeholder: string; button: string; disabled: boolean; send: (text: string) => Promise<unknown> }) {
  const { ui, language } = useText();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [heard, setHeard] = useState<Recognition | null>(null);
  const Listener = (window as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }).SpeechRecognition ?? (window as { webkitSpeechRecognition?: new () => Recognition }).webkitSpeechRecognition;
  function listen() {
    if (heard) return heard.stop();
    const ear = new Listener!();
    ear.lang = language === 'hu' ? 'hu-HU' : 'en-GB';
    ear.interimResults = true;
    ear.onresult = event => setText([...event.results].map(result => result[0]!.transcript).join(' ').slice(0, 240));
    ear.onend = ear.onerror = () => setHeard(null);
    setHeard(ear);
    ear.start();
  }
  return <form className="words" onSubmit={event => { event.preventDefault(); if (!text.trim()) return; setBusy(true); void send(text.trim()).finally(() => { setBusy(false); setText(''); }); }}>
    <textarea rows={2} maxLength={240} value={text} placeholder={heard ? ui.listening : placeholder} aria-label={placeholder} onChange={event => setText(event.target.value.replace(/\n/g, ' '))} />
    {Listener && <button type="button" className={'mic' + (heard ? ' on' : '')} aria-label={ui.dictate} aria-pressed={heard !== null} onClick={listen}><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4" /></svg></button>}
    {(text.trim() || busy) && <button type="submit" className="main" disabled={disabled || busy}>{busy ? ui.thinking : button}</button>}
  </form>;
}

function Proposal({ screen, done }: { screen: Screen; done: () => void }) {
  const { ui, fill, skills } = useText();
  const { me, command, say, disabled } = screen;
  const proposal = me.proposal!;
  const { hex } = selfOf(screen);
  const parts = proposal.act ? partsOf(me, proposal.act, hex) : proposal.answer && 'skill' in proposal.answer ? me.encounter?.own[proposal.answer.skill] : null;
  return <Dialog title={ui.understood} close={done}>
    <p className="lead">{proposal.act ? say.act(proposal.act, hex) : proposal.answer && 'skill' in proposal.answer ? ui.ownIdea + ': ' + skills[proposal.answer.skill] : ''}</p>
    <p className="note">{fill(ui.yourWords, { words: proposal.words })}</p>
    {parts && <><PartsLine parts={parts} /><Odds parts={parts} /></>}
    <div className="buttons"><button type="button" className="plain" onClick={done}>{ui.sayAgain}</button>
      <button type="button" className="main" disabled={disabled} onClick={() => void command({ type: 'confirm' }).then(done)}>{ui.confirm}</button></div>
  </Dialog>;
}

function MoveScreen({ screen, first, close }: { screen: Screen; first: number | null; close: () => void }) {
  const { ui, fill } = useText();
  const { view, match, me, play, disabled, say } = screen;
  const self = selfOf(screen);
  const mates = match.players.filter(player => player.group && player.group === self.group && player.id !== self.id);
  const [ride, setRide] = useState<Ride>('foot');
  const [to, setTo] = useState<number | null>(first);
  const [then, setThen] = useState<Quiet | null>(null);
  const reach = reachable(view, ride);
  const infected = new Set(match.zombies.map(([hex]) => hex));
  const shut = (hex: number) => !reach.has(hex) && hex !== self.hex;
  const target = to !== null && reach.has(to) ? to : null;
  const path = target === null ? null : route(self.hex, target, ride === 'car' ? 10 : ride === 'bike' ? 6 : 4, shut, hex => infected.has(hex));
  const steps = path ? path.length - 1 : 0;
  const quiet = steps > 0 && steps <= 2 && target !== null && !path!.slice(1).some(hex => infected.has(hex));
  const rides: [Ride, boolean, string][] = [['foot', true, fill(ui.hexCount, { count: 4 })], ['bike', me.items.includes('bike'), me.items.includes('bike') ? fill(ui.hexCount, { count: 6 }) : fill(ui.needBike, { count: 6 })],
    ['car', me.items.includes('fuel'), me.items.includes('fuel') ? fill(ui.hexCount, { count: 10 }) : fill(ui.needFuel, { count: 10 })]];
  const options: [string, Quiet | null][] = target === null ? [] : [[ui.nothingMore, null], ...hexAt(target).places.slice(0, 3).map((_, place): [string, Quiet] => [say.act({ type: 'search', place }, target), { type: 'search', place }]),
    ...bridgeAt(target) === undefined ? [[say.act({ type: 'search', place: -1 }, target), { type: 'search', place: -1 }] as [string, Quiet]] : [], [say.act({ type: 'hide' }, target), { type: 'hide' }], [say.act({ type: 'rest' }, target), { type: 'rest' }]];
  return <>
    <Top title={ui.whereTo} help={ui.yellowReach} screen={screen} />
    <TapMap match={match} seats={view.seats} centre={self.hex} reach={reach.keys()} chosen={target} path={path ?? undefined} tall tap={hex => { if (reach.has(hex)) { setTo(hex); setThen(null); } }} />
    <div className="body">
      <div className="tiles">{rides.map(([name, can, text]) => <button key={name} type="button" className="tile" aria-pressed={ride === name} disabled={!can} onClick={() => setRide(name)}><strong>{ui[name]}</strong><small>{text}</small></button>)}</div>
      {target !== null && <div><p className="lead">{say.placeOf(target)}, {fill(ui.hexCount, { count: steps })}</p>
        {path!.slice(1).some(hex => infected.has(hex)) ? <p className="warn">{ui.throughZombies}</p> : !quiet && <p className="note">{ui.wholeRound}</p>}
        {me.here.danger > 0 && <><PartsLine parts={me.parts.run} /><Odds parts={me.parts.run} /></>}</div>}
      {quiet && <label>{ui.thenQuiet}<select value={options.findIndex(([, value]) => JSON.stringify(value) === JSON.stringify(then))} onChange={event => setThen(options[Number(event.target.value)]![1])}>{options.map(([text], index) => <option key={index} value={index}>{text}</option>)}</select></label>}
      {mates.map(mate => { const act = me.mates.find(item => item.id === mate.id)?.act; return <div key={mate.id} className="card person-row"><Face look={lookOf(view, mate.id)} /><p>{act ? fill(ui.picked, { name: say.nameOf(mate.id), act: say.act(act, mate.hex) }) : fill(ui.notPicked, { name: say.nameOf(mate.id) })}
        {act && act.type === 'move' && act.to !== target && target !== null && <small className="warn">{fill(ui.willSplit, { name: say.nameOf(mate.id) })}</small>}</p>
        {act?.type === 'move' && act.to !== target && reach.has(act.to) && <button type="button" className="plain" onClick={() => { setTo(act.to); setThen(null); }}>{ui.goThere}</button>}</div>; })}
      <div className="bottom row"><button type="button" className="plain" onClick={close}>{ui.back}</button>
        <button type="button" className="main big" disabled={disabled || target === null} onClick={() => { play({ type: 'act', act: { type: 'move', to: target!, ride, ...quiet && then ? { then } : {} } }); close(); }}>{ui.goThere}</button></div>
    </div>
  </>;
}

function ActTab({ screen, openMove }: { screen: Screen; openMove: (hex: number | null) => void }) {
  const words = useText();
  const { ui, acts, hints, loot, fill } = words;
  const { view, match, me, play, command, disabled, say } = screen;
  const self = selfOf(screen);
  const [all, setAll] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [attack, setAttack] = useState<string | null>(null);
  const infected = me.here.danger > 0;
  const { places } = hexAt(self.hex);
  const list: Act[] = [];
  if (match.exit === self.hex && match.round >= landingRound) list.push({ type: 'board' });
  for (const other of match.players) if (other.status === 'down' && (other.hex === self.hex || hexAt(self.hex).near.includes(other.hex)) && me.items.includes('medicine')) list.push({ type: 'help', target: other.id });
  if (match.survivors.includes(self.hex)) list.push({ type: 'help', target: 'survivor' });
  if (infected) list.push({ type: 'fight' }, { type: 'hide' }); else list.push({ type: 'rest' }, { type: 'hide' });
  if (match.bridges.some((state, index) => state === 'blocked' && around(self.hex, 1).some(hex => bridgeAt(hex) === index))) list.push({ type: 'clear' });
  if (bridgeAt(self.hex) === undefined) list.push({ type: 'signal' });
  for (const recipe of recipes) if ([...recipe.needs, ...recipe.keeps].every(item => me.items.includes(item))) list.push({ type: 'craft', recipe: recipe.id });
  const chosen = JSON.stringify(me.pick?.act);
  const Row = ({ act, title, help, tag, off = false }: { act: Act; title: string; help?: string; tag?: string; off?: boolean }) => {
    const parts = partsOf(me, act, self.hex);
    return <button type="button" className="line" aria-pressed={chosen === JSON.stringify(act)} disabled={disabled || off} onClick={() => play({ type: 'act', act })}>
      <span className="row"><strong>{title}</strong>{tag && <em>{tag}</em>}</span>{help && <small>{help}</small>}{parts && !off && <Odds parts={parts} />}</button>;
  };
  const shown = all ? places : places.slice(0, 3);
  return <>
    <TapMap match={match} seats={view.seats} centre={self.hex} tap={hex => openMove(hex === self.hex ? null : hex)} />
    <div className="body">
      {me.bite && <section className="card bite"><h3>{ui.bitten}</h3><p>{fill(ui.bittenHelp, { round: me.bite.dies })}</p></section>}
      {match.players.filter(player => player.cough).map(player => <p key={player.id} className="warn">{fill(ui.cough, { name: say.nameOf(player.id) })}</p>)}
      {me.pick && <section className="card picked" role="status"><h3>{ui.chosen}: {say.act(me.pick.act, self.hex)}</h3><p>{ui.change}</p></section>}
      <h2>{ui.whatDo}</h2>
      <OwnWords placeholder={ui.sayPlaceholder} button={ui.send} disabled={disabled} send={text => command({ type: 'say', text }).then(ack => { if (ack?.proposal) setConfirming(true); })} />
      <button type="button" className="main big" disabled={disabled} onClick={() => openMove(null)}>{ui.move}</button>
      {list.map(act => <Row key={JSON.stringify(act)} act={act} title={say.act(act, self.hex)} help={act.type === 'help' && act.target === 'survivor' ? undefined : hints[act.type as keyof typeof hints]} />)}
      <h2>{ui.placesHere}</h2>
      {shown.map((place, index) => <Row key={index} act={{ type: 'search', place: index }} title={place[0]} help={place[2]} tag={me.here.placesLeft[index]! > 0 ? loot[place[1]] : ui.emptied} off={me.here.placesLeft[index]! <= 0} />)}
      {!all && places.length > 3 && <button type="button" className="plain" onClick={() => setAll(true)}>{fill(ui.moreCount, { count: places.length - 3 })}</button>}
      {bridgeAt(self.hex) === undefined && <Row act={{ type: 'search', place: -1 }} title={ui.homes} help={ui.homesHint} tag={me.here.homesLeft > 0 ? undefined : ui.emptied} off={me.here.homesLeft <= 0} />}
      {match.players.filter(player => player.id !== self.id && player.hex === self.hex && ['up', 'down'].includes(player.status)).map(player => <button key={player.id} type="button" className="plain danger" disabled={disabled} onClick={() => setAttack(player.id)}>{fill(ui.attack, { name: say.nameOf(player.id) })}</button>)}
    </div>
    {confirming && me.proposal && <Proposal screen={screen} done={() => setConfirming(false)} />}
    {attack && <Dialog title={acts.attack.replace('{name}', say.nameOf(attack))} close={() => setAttack(null)}><p>{fill(ui.attackSure, { name: say.nameOf(attack) })}</p><div className="buttons">
      <button type="button" className="plain" onClick={() => setAttack(null)}>{ui.cancel}</button><button type="button" className="main" onClick={() => { play({ type: 'act', act: { type: 'attack', target: attack } }); setAttack(null); }}>{ui.confirm}</button></div></Dialog>}
  </>;
}

function BagTab({ screen }: { screen: Screen }) {
  const { ui, items, traits: traitNames, fill } = useText();
  const { view, match, me, play, disabled, say } = screen;
  const self = selfOf(screen);
  const [open, setOpen] = useState<ItemId | null>(null);
  const item = open && (me.items.includes(open) || me.worn === open) ? open : null;
  const mates = match.players.filter(player => player.group && player.group === self.group && player.id !== self.id && player.hex === self.hex && player.status === 'up');
  const run = (next: Play) => { play(next); setOpen(null); };
  return <><div className="hero"><img src={`/people/${lookOf(view, self.id)}.svg`} alt="" /><div><h1>{say.nameOf(self.id)}</h1><p>{traitNames[self.trait]}</p><Hearts count={self.health ?? 0} />
    {self.ready && <p className="gear"><Icon name={self.ready} size={34} /><span><strong>{ui.ready}: {items[self.ready]}</strong><small>{say.effect(self.ready)[0]}</small></span></p>}
    {me.worn && <button type="button" className="gear" onClick={() => setOpen(me.worn)}><Icon name={me.worn} size={34} /><span><strong>{items[me.worn]}</strong><small>{say.effect(me.worn)[0]}</small></span></button>}</div></div>
    <div className="body">
      <div className="row"><h2>{ui.yourBag}</h2><small>{fill(ui.slots, { count: me.items.length, max: me.slots })}</small></div>
      <div className="slots">{me.items.map((name, index) => <button key={index} type="button" className="slot" aria-pressed={self.ready === name && me.items.indexOf(name) === index} onClick={() => setOpen(name)}><Icon name={name} /><strong>{items[name]}</strong></button>)}
        {Array.from({ length: Math.max(0, me.slots - me.items.length) }, (_, index) => <span key={'e' + index} className="slot empty">{ui.empty}</span>)}</div>
      {me.here.drops.length > 0 && <><h2>{ui.lying}</h2><div className="slots">{me.here.drops.map((name, index) => <button key={index} type="button" className="slot" disabled={disabled} onClick={() => play({ type: 'take', item: name })}><Icon name={name} /><strong>{items[name]}</strong><small>{ui.take}</small></button>)}</div></>}
      <GoalCard screen={screen} />
    </div>
    {item && <Dialog title={items[item]} close={() => setOpen(null)}><div className="big-item"><Icon name={item} size={110} /></div>
      <ul className="effects">{say.effect(item).map(text => <li key={text}>{text}</li>)}</ul>
      {me.worn === item && !me.items.includes(item) ? <button type="button" className="main" disabled={disabled} onClick={() => run({ type: 'wear', item: null })}>{ui.takeOff}</button> : <>
        {usable(item) && <button type="button" className="main" disabled={disabled || me.used} onClick={() => run({ type: 'use', item })}>{ui.use}</button>}
        {usable(item) && me.used && <p className="note">{ui.usedOne}</p>}
        {effectOf(item).heal && mates.map(mate => <button key={mate.id} type="button" className="plain" disabled={disabled || me.used} onClick={() => run({ type: 'use', item, target: mate.id })}>{fill(ui.useOn, { name: say.nameOf(mate.id) })}</button>)}
        {effectOf(item).ready && <button type="button" className="plain" disabled={disabled} onClick={() => run({ type: 'ready_item', item: self.ready === item ? null : item })}>{self.ready === item ? ui.putAway : ui.hold}</button>}
        {effectOf(item).slots && <button type="button" className="main" disabled={disabled} onClick={() => run({ type: 'wear', item })}>{ui.wear}</button>}
        {mates.map(mate => <button key={'o' + mate.id} type="button" className="plain" disabled={disabled} onClick={() => run({ type: 'offer', to: mate.id, item })}>{fill(ui.offer, { name: say.nameOf(mate.id) })}</button>)}
        <button type="button" className="plain" disabled={disabled} onClick={() => run({ type: 'drop', item })}>{ui.drop}</button></>}
      <button type="button" className="plain" onClick={() => setOpen(null)}>{ui.close}</button>
    </Dialog>}
  </>;
}

function GroupTab({ screen }: { screen: Screen }) {
  const { ui, items, traits: traitNames, fill } = useText();
  const { view, match, me, play, disabled, say } = screen;
  const self = selfOf(screen);
  const mates = match.players.filter(player => player.group && player.group === self.group && player.id !== self.id);
  const close = match.players.filter(player => player.id !== self.id && player.status === 'up' && !mates.includes(player) && around(self.hex, 1).includes(player.hex));
  return <><div className="hero group"><h1>{mates.length ? fill(ui.youAnd, { names: mates.map(mate => say.nameOf(mate.id)).join(', ') }) : ui.alone}</h1>
    <div className="lineup">{[self, ...mates].map(player => <figure key={player.id}><img src={`/people/${lookOf(view, player.id)}.svg`} alt="" /><figcaption><strong>{player === self ? ui.me : say.nameOf(player.id)}</strong><span>{traitNames[player.trait]}</span><Hearts count={player.health ?? 0} /></figcaption></figure>)}</div></div>
    <div className="body"><p>{mates.length ? ui.groupHelp : close.length ? '' : ui.nobodyNear}</p>
      {me.invitesIn.map(from => <section key={from} className="card"><h3>{fill(ui.invitesYou, { name: say.nameOf(from) })}</h3><div className="buttons"><button type="button" className="plain" disabled={disabled} onClick={() => play({ type: 'decline', from })}>{ui.decline}</button><button type="button" className="main" disabled={disabled} onClick={() => play({ type: 'accept', from })}>{ui.accept}</button></div></section>)}
      {me.swapIn.map(swap => <section key={swap.from} className="card"><h3>{fill(ui.swapIn, { name: say.nameOf(swap.from), item: items[swap.give] })}</h3>{swap.replied ? <p>{ui.waitOthers}</p> : <><button type="button" className="main" disabled={disabled} onClick={() => play({ type: 'reply', from: swap.from, item: null })}>{ui.takeGift}</button>
        <p>{ui.giveBack}</p><div className="slots">{me.items.map((name, index) => <button key={index} type="button" className="slot" disabled={disabled} onClick={() => play({ type: 'reply', from: swap.from, item: name })}><Icon name={name} size={34} /><strong>{items[name]}</strong></button>)}</div></>}</section>)}
      {me.swapOut && <section className="card"><h3>{fill(ui.swapOut, { name: say.nameOf(me.swapOut.to), item: items[me.swapOut.give] })}</h3>{me.swapOut.back && <p>{fill(ui.swapBack, { name: say.nameOf(me.swapOut.to), item: items[me.swapOut.back] })}</p>}
        <div className="buttons"><button type="button" className="plain" disabled={disabled} onClick={() => play({ type: 'settle', to: me.swapOut!.to, yes: false })}>{ui.cancel}</button>{me.swapOut.replied && <button type="button" className="main" disabled={disabled} onClick={() => play({ type: 'settle', to: me.swapOut!.to, yes: true })}>{ui.acceptSwap}</button>}</div></section>}
      {close.map(player => <div key={player.id} className="card person-row"><Face look={lookOf(view, player.id)} /><p><strong>{say.nameOf(player.id)}</strong><small>{traitNames[player.trait]}{player.ready ? ', ' + items[player.ready] : ''}</small></p>
        {me.invitesOut.includes(player.id) ? <small>{ui.invited}</small> : <button type="button" className="main" disabled={disabled} onClick={() => play({ type: 'invite', to: player.id })}>{ui.join_}</button>}</div>)}
      {mates.length > 0 && <button type="button" className="plain" disabled={disabled} onClick={() => play({ type: 'leave' })}>{ui.leaveGroup}</button>}
    </div></>;
}

function AskTab({ screen }: { screen: Screen }) {
  const { ui, fill } = useText();
  const { me, command, disabled } = screen;
  return <div className="body"><h1>{ui.askTitle}</h1><p className="note">{fill(ui.askHelp, { count: me.questions })}</p>
    <OwnWords placeholder={ui.askPlaceholder} button={ui.askButton} disabled={disabled || me.questions <= 0} send={text => command({ type: 'ask', text })} />
    {[...me.talks].reverse().map((talk, index) => <section key={me.talks.length - index} className="card"><h3>{talk.question}</h3><p>{talk.answer}</p></section>)}</div>;
}

function Choose({ screen }: { screen: Screen }) {
  const { ui, fill } = useText();
  const { match, me, say } = screen;
  const self = selfOf(screen);
  const [tab, setTab] = useState<'tabAct' | 'tabBag' | 'tabGroup' | 'tabAsk'>('tabAct');
  const [moving, setMoving] = useState<{ hex: number | null } | null>(null);
  if (moving) return <MoveScreen screen={screen} first={moving.hex} close={() => setMoving(null)} />;
  return <><Top title={fill(ui.round, { round: match.round })} help={`${say.placeOf(self.hex)}, ${me.here.danger ? fill(ui.danger, { count: me.here.danger }) : ui.safe}`} screen={screen} />
    <div className="tab-body">{tab === 'tabAct' ? <ActTab screen={screen} openMove={hex => setMoving({ hex })} /> : tab === 'tabBag' ? <BagTab screen={screen} /> : tab === 'tabGroup' ? <GroupTab screen={screen} /> : <AskTab screen={screen} />}</div>
    <nav className="tabs">{(['tabAct', 'tabBag', 'tabGroup', 'tabAsk'] as const).map(name => <button key={name} type="button" aria-pressed={tab === name} onClick={() => { setTab(name); scrollTo(0, 0); }}>{ui[name]}{name === 'tabGroup' && me.invitesIn.length + me.swapIn.filter(swap => !swap.replied).length + (me.swapOut?.replied ? 1 : 0) > 0 && <b aria-hidden="true" />}</button>)}</nav></>;
}

function EventScreen({ screen }: { screen: Screen }) {
  const { ui, encounters, fill } = useText();
  const { me, play, command, say, disabled } = screen;
  const [confirming, setConfirming] = useState(false);
  const encounter = me.encounter;
  if (!encounter) return <Waiting screen={screen} title={ui.waitOthers} />;
  const text = encounters[encounter.id];
  const mine = encounter.mine?.choice;
  return <><Top title={text.title} help={fill(ui.onTheWay, { place: say.placeOf(encounter.hex) })} screen={screen} /><div className="body event">
    <p className="story">{text.text}</p>
    {encounter.answers.map(answer => <p key={answer.id} className="note">{say.nameOf(answer.id)}: {answer.choice === 'walk' ? ui.walkOn : answer.choice === 'own' ? ui.ownIdea : text.choices[answer.choice as keyof typeof text.choices]}</p>)}
    {encounter.choices.map(choice => <button key={choice.id} type="button" className="line" aria-pressed={mine === choice.id} disabled={disabled} onClick={() => play({ type: 'answer', answer: { choice: choice.id } })}><strong>{text.choices[choice.id as keyof typeof text.choices]}</strong><PartsLine parts={choice.parts} /><Odds parts={choice.parts} /></button>)}
    <button type="button" className="line" aria-pressed={mine === 'walk'} disabled={disabled} onClick={() => play({ type: 'answer', answer: { choice: 'walk' } })}><strong>{ui.walkOn}</strong><small>{ui.walkOnHelp}</small></button>
    <OwnWords placeholder={ui.sayPlaceholder} button={ui.send} disabled={disabled} send={words => command({ type: 'say', text: words }).then(ack => { if (ack?.proposal) setConfirming(true); })} />
    {confirming && me.proposal && <Proposal screen={screen} done={() => setConfirming(false)} />}</div></>;
}

function EntryCard({ entry, screen }: { entry: Entry; screen: Screen }) {
  const { acts, encounters, outcomes, ui, language } = useText();
  // Everyone by name here, also yourself: "Anna is down", not "Me is down".
  const say = speaker(language, screen.view.seats);
  const text = entry.encounter && encounters[entry.encounter];
  const title = text ? text.title : entry.act === 'move' ? say.placeOf(entry.hex) : entry.act === 'search' && entry.place !== undefined ? say.act({ type: 'search', place: entry.place }, entry.hex) : acts[entry.act as keyof typeof acts] ?? entry.act;
  const name = entry.act === 'craft' || entry.act === 'help' ? acts[entry.act === 'help' ? 'rescued' : 'craft'].replace(/[:{].*$/, '') : entry.act === 'attack' && entry.against ? say.act({ type: 'attack', target: entry.against.id }, entry.hex) : title;
  const story = entry.story ?? (text ? entry.choice === 'walk' ? outcomes.walk : entry.choice === 'own' ? entry.roll?.tier === 'trouble' ? outcomes.own_trouble : outcomes.own_success : (entry.roll?.tier === 'trouble' ? text.trouble : text.success + (entry.roll?.tier === 'cost' ? ' ' + outcomes.cost : '')) : '');
  return <section className="card entry"><h3>{name}</h3>{entry.roll && <RollView roll={entry.roll} />}{entry.against && <p className="note">{say.nameOf(entry.against.id)}: {entry.against.roll.dice.join(' + ')} = {entry.against.roll.total} ({ui.total})</p>}
    {story && <p className="story">{story}</p>}
    {!entry.facts.length && !entry.roll && !story && <p>{ui.arrived}</p>}
    <ul>{entry.facts.map((fact, index) => <li key={index} className={['found', 'healed', 'cleared', 'saved', 'aboard', 'goal_visit', 'goal_delivered'].includes(fact.code) ? 'good' : ['hurt', 'bitten', 'down', 'died', 'noise', 'trapped', 'blocked', 'found_nothing'].includes(fact.code) ? 'bad' : ''}>{fact.item && <Icon name={fact.item} size={30} />}{say.fact(fact)}</li>)}</ul></section>;
}

function Tell({ screen }: { screen: Screen }) {
  const { ui, fill } = useText();
  const { match, me, play, say, disabled } = screen;
  const twist = match.twist && say.twist(match.twist);
  return <><Top title={twist ? ui.twistTitle : ui.roundReport} help={fill(ui.round, { round: match.round })} screen={screen} /><div className="body">
    {twist ? <section className="card twist"><h2>{twist.title}</h2><p className="story">{twist.text}</p></section> : me.report.length ? me.report.filter((entry, _, all) => entry.act !== 'move' || entry.facts.length || entry.roll || all.length === 1).map((entry, index) => <EntryCard key={index} entry={entry} screen={screen} />) : <p className="story">{ui.quietRound}</p>}
    {!twist && me.bite && <section className="card bite"><h3>{ui.bitten}</h3><p>{fill(ui.bittenHelp, { round: me.bite.dies })}</p></section>}
    <div className="bottom"><button type="button" className="main big" disabled={disabled || me.done} onClick={() => play({ type: 'done' })}>{me.done ? ui.waitingContinue : ui.continue_}</button></div></div></>;
}

function Waiting({ screen, title, help }: { screen: Screen; title: string; help?: string }) {
  return <><Top title={title} help={help} screen={screen} /><TapMap match={screen.match} seats={screen.view.seats} centre={selfOf(screen).hex} tall /></>;
}

function Aboard({ screen }: { screen: Screen }) {
  const { ui } = useText();
  const { me, play, disabled } = screen;
  return <><Waiting screen={screen} title={ui.aboard} help={ui.aboardHelp} /><div className="body"><div className="buttons">
    <button type="button" className="line" aria-pressed={me.done && me.vote} disabled={disabled} onClick={() => play({ type: 'vote', leave: true })}><strong>{ui.voteLeave}</strong></button>
    <button type="button" className="line" aria-pressed={me.done && !me.vote} disabled={disabled} onClick={() => play({ type: 'vote', leave: false })}><strong>{ui.voteWait}</strong></button></div></div></>;
}

function Radio({ screen }: { screen: Screen }) {
  const { ui, fill } = useText();
  const { view, match, me, play, say, disabled } = screen;
  const [hex, setHex] = useState(match.exit ?? selfOf(screen).hex);
  return <><Top title={ui.dead} screen={screen} /><TapMap match={match} seats={view.seats} centre={hex} chosen={hex} tap={setHex} tall /><div className="body"><p>{ui.deadHelp}</p>
    {me.used ? <p className="card">{ui.radioSent}</p> : match.players.filter(player => player.status === 'up').map(player => <button key={player.id} type="button" className="line" disabled={disabled} onClick={() => play({ type: 'radio', hex, to: player.id })}><strong>{fill(ui.radioTo, { name: say.nameOf(player.id) })}</strong><small>{say.placeOf(hex)}</small></button>)}</div></>;
}

export function Ranking({ view, wide = false }: { view: View; wide?: boolean }) {
  const { ui, fill } = useText();
  const match = view.match!;
  const say = speaker(view.settings.language, view.seats);
  return <ol className={'ranking' + (wide ? ' wide' : '')}>{match.ranking!.map(score => {
    const player = match.players.find(item => item.id === score.id)!;
    const secret = match.secrets!.find(item => item.id === score.id)!;
    return <li key={score.id}><Face look={lookOf(view, score.id)} on={score === match.ranking![0]} /><div><h3>{say.nameOf(score.id)} <b>{score.points}</b></h3>
      <p>{player.status === 'aboard' ? secret.bitten ? ui.escapedInfected : ui.escaped : player.status === 'dead' ? secret.killedBy ? fill(ui.killedBy, { name: say.nameOf(secret.killedBy) }) : ui.died : ui.leftBehind}</p>
      <p>{secret.goalDone ? '✓ ' : '✗ '}{say.goal(secret.goal)}</p><small>{ui.escapePoints} {score.escape} · {ui.shared} {score.shared} · {ui.goalPoints} {score.goal}</small></div></li>;
  })}</ol>;
}

function Finished({ screen }: { screen: Screen }) {
  const { ui, fill } = useText();
  const { view, command, disabled, say } = screen;
  return <div className="body"><h1>{fill(ui.winner, { name: say.nameOf(view.match!.ranking![0]!.id) })}</h1><Ranking view={view} />
    {view.host ? <HostEnd command={command} disabled={disabled} /> : <p className="note">{ui.waitRematch}</p>}</div>;
}
export function HostEnd({ command, disabled }: { command: Command; disabled: boolean }) {
  const { ui } = useText();
  return <div className="buttons"><button type="button" className="plain" disabled={disabled} onClick={() => void command({ type: 'export_game' }).then(ack => {
    if (!ack?.replay) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(ack.replay)], { type: 'application/json' }));
    link.download = 'budapest-falls.json';
    link.click();
    URL.revokeObjectURL(link.href);
  })}>{ui.exportGame}</button><button type="button" className="main" disabled={disabled} onClick={() => void command({ type: 'rematch' })}>{ui.rematch}</button></div>;
}

export function Phone({ view, offset, command, disabled }: { view: View; offset: number; command: Command; disabled: boolean }) {
  const { ui, language } = useText();
  const match = view.match!;
  const key = match.round + match.phase;
  const last = useRef(key);
  useEffect(() => { if (last.current !== key) { last.current = key; scrollTo(0, 0); } }, [key]);
  const { me } = view;
  if (!me) return <div className="body"><h1>{clockOf(match.round)}</h1>{match.ranking ? <><Ranking view={view} />{view.host && <HostEnd command={command} disabled={disabled} />}</> : <TapMap match={match} seats={view.seats} centre={match.exit ?? match.exits[0]!} tall />}</div>;
  const screen: Screen = { view, match, me, offset, command, disabled, say: speaker(language, view.seats, view.seatId), play: play => void command({ type: 'play', play, round: match.round }) };
  const { status } = selfOf(screen);
  switch (match.phase) {
    case 'home': return <PickHome screen={screen} />;
    case 'event': return <EventScreen key={key} screen={screen} />;
    case 'tell': case 'twist': return <Tell key={key} screen={screen} />;
    case 'finished': return <Finished screen={screen} />;
    case 'choose': return status === 'aboard' ? <Aboard screen={screen} /> : status === 'dead' ? <Radio key={key} screen={screen} /> : status === 'down' ? <Waiting screen={screen} title={ui.down} help={ui.downHelp} /> : <Choose key={key} screen={screen} />;
  }
}
