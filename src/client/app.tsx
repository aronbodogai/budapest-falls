import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { ErrorCode, Role } from '../shared/protocol';
import { version } from '../../package.json';
import { Dialog } from './dialog';
import { Home, PairTv } from './home';
import { clearSession, forgetScreen, keepScreen, lastRoom, loadSession, roomHref, RoomError, scannedScreen, useRoomSocket, type Session } from './link';
import { Lobby } from './lobby';
import { Phone } from './phone';
import type { Command } from './pieces';
import { Tv, TvLobby } from './tv';
import { LanguageContext, ownLanguage, useText } from './text';
import './fonts.css';
import './style.css';

const url = new URL(location.href);
const tv = url.pathname === '/tv';
const path = /^\/room\/([A-Z0-9]{5})$/.exec(url.pathname)?.[1];
const code = path ?? url.searchParams.get('room')?.toUpperCase() ?? '';
const role: Role = tv ? 'tv' : 'player';
/** Set when a phone has scanned the QR code of a TV. */
const scanned = /^\/connect\/([0-9a-f]{32})$/.exec(url.pathname)?.[1];
const session = (tv || path) && code ? loadSession(code, role) : null;

function Guide({ close }: { close: () => void }) {
  const { ui, rules } = useText();
  return <Dialog title={ui.howTo} close={close}>{rules.map(rule => <section key={rule.title}><h3>{rule.title}</h3><p>{rule.text}</p></section>)}<button type="button" className="main" onClick={close}>{ui.close}</button></Dialog>;
}

function RoomScreen({ session }: { session: Session }) {
  const socket = useRoomSocket(session);
  const language = socket.snapshot?.view.settings.language ?? ownLanguage;
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  return <LanguageContext value={language}><Inside session={session} {...socket} /></LanguageContext>;
}

function Inside({ session, snapshot, connection, error: serverError, send }: { session: Session } & ReturnType<typeof useRoomSocket>) {
  const { ui, errors } = useText();
  const [error, setError] = useState<ErrorCode | null>(null);
  const [notice, setNotice] = useState('');
  const [guide, setGuide] = useState(false);
  const view = snapshot?.view;
  const command: Command = async action => {
    setError(null);
    try { return await send(action); } catch (reason) {
      setError(reason instanceof RoomError ? reason.code : 'INTERNAL');
      return undefined;
    }
  };
  useEffect(() => {
    const screen = tv ? null : scannedScreen();
    if (!screen) return;
    // The last room is gone, so start over and connect the TV to the next one.
    if (connection === 'closed') return leave();
    if (connection !== 'connected' || !view) return;
    forgetScreen();
    if (!view.host) return setNotice(ui.tvHostOnly);
    void command({ type: 'link_tv', screen }).then(ack => { if (ack) setNotice(ui.tvConnected); });
  }, [connection]);
  function leave() {
    clearSession(session);
    location.assign(tv ? '/tv' : '/');
  }

  const shown = error ?? serverError;
  const state = connection !== 'connected' && <p className="connection" role="status">{ui[connection]}</p>;
  if (tv) {
    return <>{state}{connection === 'closed' && <button type="button" className="main" onClick={leave}>{ui.pairTitle}</button>}
      {view && (view.match ? <Tv view={view} offset={snapshot!.offset} /> : <TvLobby view={view} />)}</>;
  }
  const disabled = connection !== 'connected';
  return <main className="room">
    <div className="bar"><span>{view?.match ? view.code : ui.brand}</span><button type="button" onClick={() => setGuide(true)}>{ui.howTo}</button>
      {(!view?.match || view.match.phase === 'finished' || connection === 'closed' || view.role !== 'player') && <button type="button" onClick={leave}>{ui.leave}</button>}</div>
    {state}
    {notice && <p className="notice" role="status">{notice}</p>}
    {shown && <p className="error" role="alert">{errors[shown]}</p>}
    {view && (view.match ? <Phone view={view} offset={snapshot!.offset} command={command} disabled={disabled} /> : <Lobby view={view} command={command} disabled={disabled} say={setNotice} />)}
    {guide && <Guide close={() => setGuide(false)} />}
  </main>;
}

function App() {
  const { ui, errors, fill } = useText();
  const [guide, setGuide] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const report = () => {
      console.error(JSON.stringify({ room: code, code: 'INTERNAL' }));
      setFailed(true);
    };
    window.addEventListener('error', report);
    window.addEventListener('unhandledrejection', report);
    return () => {
      window.removeEventListener('error', report);
      window.removeEventListener('unhandledrejection', report);
    };
  }, []);
  return <>
    {failed && <p className="error" role="alert">{errors.INTERNAL} (INTERNAL)</p>}
    {session ? <RoomScreen session={session} /> : tv ? <PairTv /> : <><Home code={code} howTo={() => setGuide(true)} /><p className="version">{ui.brand}, {fill(ui.version, { version })}</p></>}
    {guide && <Guide close={() => setGuide(false)} />}
  </>;
}

if (scanned) {
  keepScreen(scanned);
  const last = lastRoom();
  location.replace(last ? roomHref(last, 'player') : '/');
} else {
  createRoot(document.getElementById('root')!).render(<App />);
}
