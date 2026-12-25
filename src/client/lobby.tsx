import { useState } from 'react';
import { languages, maxSeats, minSeats, type Settings } from '../engine/settings';
import type { View } from '../shared/projection';
import type { Ack } from '../shared/protocol';
import { Camera, hasCamera } from './camera';
import { Dialog } from './dialog';
import { Invite } from './invite';
import { Face, type Command } from './pieces';
import { useText } from './text';

export function Lobby({ view, command, disabled, say }: { view: View; command: Command; disabled: boolean; say: (notice: string) => void }) {
  const { ui, fill } = useText();
  const [invite, setInvite] = useState(false);
  const [pair, setPair] = useState<Ack['pair']>();
  const [camera, setCamera] = useState(false);
  const closePair = () => { setPair(undefined); setCamera(false); };
  const me = view.seats.find(seat => seat.id === view.seatId);
  const ready = view.seats.length >= minSeats;
  const { settings } = view;
  const change = (part: Partial<Settings>, allowAgents = view.allowAgents) => void command({ type: 'settings', settings: { ...settings, ...part }, allowAgents });
  return <section className="body lobby">
    <h1>{view.host ? ui.lobbyHost : me ? fill(ui.lobbyGuest, { name: me.name }) : ui.lobbyWatch}</h1>
    <div className="card code"><span>{ui.roomCode}</span><strong>{view.code}</strong></div>
    {view.host && <div className="buttons"><button type="button" className="plain" onClick={() => setInvite(true)}>{ui.invite}</button>
      <button type="button" className="plain" disabled={disabled} onClick={() => void command({ type: 'pair_tv' }).then(ack => setPair(ack?.pair))}>{ui.connectTv}</button></div>}
    <div className="row"><h2>{ui.players}</h2><small>{fill(ui.playerCount, { count: view.seats.length, max: maxSeats })}</small></div>
    {!view.seats.length && <p className="note">{ui.nobody}</p>}
    <ul className="roster">{view.seats.map(seat => <li key={seat.id} className="card person-row"><Face look={seat.look} /><p><strong>{seat.name}</strong><small>{[seat.id === view.seatId && ui.you, seat.kind === 'agent' && ui.agent, seat.kind === 'bot' && ui.bot].filter(Boolean).join(', ')}</small></p>
      {view.host && seat.id !== view.seatId && <button type="button" className="plain" aria-label={fill(ui.removeSeat, { name: seat.name })} disabled={disabled} onClick={() => void command({ type: 'remove_seat', seatId: seat.id })}>×</button>}</li>)}</ul>
    {view.host ? <>
      <button type="button" className="plain" disabled={disabled || view.seats.length >= maxSeats} onClick={() => void command({ type: 'add_bot' })}>{ui.addBot}</button>
      <h2>{ui.settings}</h2>
      <div className="row"><span>{ui.language}</span><div className="options">{languages.map(name => <button key={name} type="button" disabled={disabled} aria-pressed={settings.language === name} onClick={() => change({ language: name })}>{name === 'en' ? 'English' : 'Magyar'}</button>)}</div></div>
      <div className="row"><span>{ui.chooseSeconds}</span><div className="stepper"><button type="button" className="plain" aria-label={fill(ui.less, { label: ui.chooseSeconds })} disabled={disabled || settings.chooseSeconds <= 30} onClick={() => change({ chooseSeconds: settings.chooseSeconds - 15 })}>−</button><output>{settings.chooseSeconds}</output>
        <button type="button" className="plain" aria-label={fill(ui.more, { label: ui.chooseSeconds })} disabled={disabled || settings.chooseSeconds >= 180} onClick={() => change({ chooseSeconds: settings.chooseSeconds + 15 })}>+</button></div></div>
      <label className="toggle"><input type="checkbox" checked={settings.killGoals} disabled={disabled} onChange={event => change({ killGoals: event.target.checked })} />{ui.killGoals}</label>
      <label className="toggle"><input type="checkbox" checked={view.allowAgents} disabled={disabled} onChange={event => change({}, event.target.checked)} />{ui.allowAgents}</label>
      <p className="note">{view.ai ? ui.aiOn : ui.aiOff}</p>
      <div className="bottom">{!ready && <p className="note">{ui.needPlayers}</p>}<button type="button" className="main big" disabled={disabled || !ready} onClick={() => void command({ type: 'start' })}>{fill(ui.start, { count: view.seats.length })}</button></div>
    </> : <p className="note">{ui.waitHost}</p>}
    {invite && <Invite room={view.code} close={() => setInvite(false)} />}
    {pair && <Dialog title={ui.connectTv} close={closePair}>
      {camera ? <Camera found={screen => { closePair(); void command({ type: 'link_tv', screen }).then(ack => { if (ack) say(ui.tvConnected); }); }} /> : <><p>{fill(ui.tvScan, { link: location.host + '/tv' })}</p>
        {hasCamera() && <button type="button" className="main big" onClick={() => setCamera(true)}>{ui.openCamera}</button>}<p>{ui.tvHelp}</p><p className="pair-code">{pair.code}</p></>}
      <div className="buttons"><button type="button" className="plain" onClick={closePair}>{ui.close}</button></div></Dialog>}
  </section>;
}
