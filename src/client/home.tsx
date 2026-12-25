import { useState, type FormEvent } from 'react';
import type { Admission, ErrorCode } from '../shared/protocol';
import { useQr } from './invite';
import { admit, lastRoom, RoomError, roomHref, saveSession, scannedScreen, useWaitingScreen } from './link';
import { useText } from './text';

function useEntry() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ErrorCode | null>(null);
  async function enter(request: () => Promise<Admission>) {
    setPending(true);
    setError(null);
    try {
      const data = await request();
      saveSession(data);
      location.assign(roomHref(data.room, data.role));
    } catch (reason) {
      setError(reason instanceof RoomError ? reason.code : 'INTERNAL');
      setPending(false);
    }
  }
  return { pending, error, setError, enter };
}

export function Home({ code, howTo }: { code: string; howTo: () => void }) {
  const { ui, errors, fill } = useText();
  const { pending, error, setError, enter } = useEntry();
  const [joining, setJoining] = useState(code !== '');
  const [room, setRoom] = useState(code);
  const [name, setName] = useState(localStorage.getItem('budapest:name') ?? '');
  const last = lastRoom();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const choice = ((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value;
    if (choice === 'watch') return void enter(() => admit('watch', { room }));
    if (choice === 'host') return void enter(() => admit('rooms', {}));
    if (!name.trim()) return setError('INVALID_NAME');
    localStorage.setItem('budapest:name', name.trim());
    void enter(() => joining ? admit('join', { room, name }) : admit('rooms', { name }));
  }

  return <main className="home">
    <section className="hero">
      <h1>{ui.tagline}</h1>
      <img className="hero-horde" src="/people/horde.svg" alt="" />
      <p>{ui.pitch}</p>
      <button type="button" className="plain" onClick={howTo}>{ui.howTo}</button>
    </section>
    <form onSubmit={submit}>
      {scannedScreen() && <p className="notice">{ui.tvNeedsRoom}</p>}
      <div className="options" role="group" aria-label={ui.joinTitle}>
        <button type="button" aria-pressed={joining} onClick={() => { setJoining(true); setError(null); }}>{ui.joinTitle}</button>
        <button type="button" aria-pressed={!joining} onClick={() => { setJoining(false); setError(null); }}>{ui.create}</button>
      </div>
      {joining && <label>{ui.roomCode}<input className="code-input" value={room} required minLength={5} maxLength={5} autoCapitalize="characters" autoComplete="off" spellCheck={false}
        onChange={event => setRoom(event.target.value.toUpperCase())} /></label>}
      <label>{ui.name}<input value={name} maxLength={16} autoComplete="nickname" onChange={event => setName(event.target.value)} /></label>
      {error && <p className="error" role="alert">{errors[error]}</p>}
      <button type="submit" className="main big" disabled={pending}>{joining ? ui.join : ui.create}</button>
      <button type="submit" className="plain" value={joining ? 'watch' : 'host'} disabled={pending}>{joining ? ui.watch : ui.hostOnly}</button>
      {last && <a className="button plain" href={roomHref(last, 'player')}>{fill(ui.resume, { code: last })}</a>}
    </form>
    <a className="tv-entry" href="/tv">{ui.useTv}</a>
  </main>;
}

function ScreenCode({ id }: { id: string }) {
  const { ui } = useText();
  const qr = useQr(new URL('/connect/' + id, location.origin).href, 720);
  return qr ? <img src={qr} alt={ui.tvQr} /> : null;
}

export function PairTv() {
  const { ui, errors } = useText();
  const { pending, error, enter } = useEntry();
  const [code, setCode] = useState('');
  const screen = useWaitingScreen();
  return <main className="home pair">
    <div className="pair-qr">{screen ? <ScreenCode id={screen} /> : <p role="status">{ui.connecting}</p>}</div>
    <div>
      <h1>{ui.pairTitle}</h1><p className="pair-help">{ui.pairScan}</p>
      <form onSubmit={event => { event.preventDefault(); void enter(() => admit('pair', { code })); }}>
        <p>{ui.pairHelp}</p>
        <label>{ui.tvCode}<input className="code-input" required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="off" value={code}
          onChange={event => setCode(event.target.value.replace(/\D/g, ''))} /></label>
        {error && <p className="error" role="alert">{errors[error]}</p>}
        <button type="submit" className="plain" disabled={pending}>{ui.pair}</button>
      </form>
    </div>
  </main>;
}
