import { useCallback, useEffect, useRef, useState } from 'react';
import { credentials, type ScreenMessage, type Ack, type Action, type Admission, type Credentials, type ErrorCode,
  type Role, type ServerMessage, type Snapshot } from '../shared/protocol';

export type Session = Credentials & { role: Role };
type Connection = 'connecting' | 'connected' | 'reconnecting' | 'closed';
export type Intent = Action extends infer Item ? Item extends Action ? Omit<Item, 'seq'> : never : never;

export class RoomError extends Error {
  constructor(public readonly code: ErrorCode) { super(code); }
}

const roomKey = (room: string, role: Role) => 'budapest:' + (role === 'tv' ? 'tv:' : 'seat:') + room;

export function loadSession(room: string, role: Role): Session | null {
  const saved = localStorage.getItem(roomKey(room, role));
  try {
    const parsed = credentials.safeParse(saved ? JSON.parse(saved) : null);
    return parsed.success ? { ...parsed.data, role } : null;
  } catch {
    return null;
  }
}

export function saveSession(data: Session) {
  localStorage.setItem(roomKey(data.room, data.role), JSON.stringify({ room: data.room, token: data.token }));
  if (data.role !== 'tv') localStorage.setItem('budapest:last', data.room);
}

export function clearSession(data: Session) {
  localStorage.removeItem(roomKey(data.room, data.role));
  if (localStorage.getItem('budapest:last') === data.room) localStorage.removeItem('budapest:last');
}

/** The room this device was last in, while it still has a seat there. */
export function lastRoom(): string | null {
  const room = localStorage.getItem('budapest:last');
  return room && loadSession(room, 'player') ? room : null;
}

export function roomHref(room: string, role: Role) {
  return role === 'tv' ? '/tv?room=' + room : '/room/' + room;
}

export async function admit(path: 'rooms' | 'join' | 'watch' | 'pair', data: object): Promise<Admission> {
  try {
    const response = await fetch('/api/' + path, { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    const result = await response.json() as Admission | { type: 'error'; code: ErrorCode };
    if ('type' in result) throw new RoomError(result.code);
    if (!response.ok) throw new RoomError('INTERNAL');
    return result;
  } catch (error) {
    throw error instanceof RoomError ? error : new RoomError('CONNECTION_LOST');
  }
}

const screenKey = 'budapest:screen';
/** Remembers the TV this phone scanned until the host's room is open, also while they create one. */
export const keepScreen = (id: string) => sessionStorage.setItem(screenKey, id);
export const scannedScreen = () => sessionStorage.getItem(screenKey);
export const forgetScreen = () => sessionStorage.removeItem(screenKey);

/** Waits as an unconnected TV. Returns the name to show as a QR code, or an empty text while offline. */
export function useWaitingScreen(): string {
  const [id, setId] = useState('');
  useEffect(() => {
    let socket: WebSocket;
    let timer: ReturnType<typeof setTimeout>;
    let stop = false;
    let backoff = 1000;
    function connect() {
      socket = new WebSocket(new URL('/api/screen', location.href.replace(/^http/, 'ws')));
      socket.onmessage = event => {
        const message = JSON.parse(String(event.data)) as ScreenMessage;
        if (message.type === 'screen') {
          backoff = 1000;
          return setId(message.id);
        }
        stop = true;
        saveSession(message.admission);
        location.assign(roomHref(message.admission.room, 'tv'));
      };
      socket.onclose = () => {
        if (stop) return;
        setId('');
        timer = setTimeout(connect, backoff);
        backoff = Math.min(backoff * 2, 30_000);
      };
    }
    connect();
    return () => {
      stop = true;
      clearTimeout(timer);
      socket.close();
    };
  }, []);
  return id;
}

function sequence(session: Session) {
  const key = roomKey(session.room, session.role) + ':sequence';
  const last = Number(localStorage.getItem(key)) || 0;
  const next = Math.max(Date.now(), last + 1);
  localStorage.setItem(key, String(next));
  return next;
}

type Pending = { action: Action; resolve: (ack: Ack) => void; reject: (error: RoomError) => void;
  timer: ReturnType<typeof setTimeout> };

export function useRoomSocket(session: Session) {
  const [snapshot, setSnapshot] = useState<(Snapshot & { offset: number }) | null>(null);
  const [connection, setConnection] = useState<Connection>('connecting');
  const [error, setError] = useState<ErrorCode | null>(null);
  const socket = useRef<WebSocket | null>(null);
  const ready = useRef(false);
  const pending = useRef(new Map<number, Pending>());
  const { room, token, role } = session;

  useEffect(() => {
    let stop = false;
    let terminal = false;
    let backoff = 250;
    let timer: ReturnType<typeof setTimeout>;
    let authTimer: ReturnType<typeof setTimeout>;
    const commands = pending.current;

    function rejectPending(code: ErrorCode) {
      for (const command of commands.values()) {
        clearTimeout(command.timer);
        command.reject(new RoomError(code));
      }
      commands.clear();
    }

    function connect() {
      if (stop || terminal) return;
      const url = new URL('/api/rooms/' + room + '/socket', location.href);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(url);
      socket.current = ws;
      ready.current = false;
      authTimer = setTimeout(() => ws.close(), 5_000);
      const auth = { type: 'auth', token };
      ws.onopen = () => ws.send(JSON.stringify(auth));
      ws.onmessage = event => {
        if (stop || ws !== socket.current) return;
        const frame = JSON.parse(String(event.data)) as ServerMessage;
        if (frame.type === 'error') {
          if (!frame.seq && ['UNAUTHORIZED', 'ROOM_MISSING', 'ROOM_CLOSED'].includes(frame.code)) {
            terminal = true;
            setConnection('closed');
            rejectPending(frame.code);
          }
          setError(frame.code);
          const command = frame.seq ? commands.get(frame.seq) : undefined;
          if (command) {
            clearTimeout(command.timer);
            commands.delete(command.action.seq);
            if (frame.code === 'ALREADY_APPLIED') ws.send(JSON.stringify(auth));
            command.reject(new RoomError(frame.code));
          }
          return;
        }
        const offset = frame.serverTime - Date.now();
        const incoming = { type: 'view' as const, view: frame.view, serverTime: frame.serverTime, offset };
        setSnapshot(current => current && incoming.view.revision < current.view.revision ? current : incoming);
        if (!ready.current) {
          clearTimeout(authTimer);
          ready.current = true;
          backoff = 250;
          setConnection('connected');
          setError(null);
          for (const command of commands.values()) ws.send(JSON.stringify(command.action));
        }
        if (frame.type !== 'ack') return;
        const command = commands.get(frame.seq);
        if (command) {
          clearTimeout(command.timer);
          commands.delete(frame.seq);
          command.resolve(frame);
        }
      };
      ws.onclose = () => {
        clearTimeout(authTimer);
        if (stop || ws !== socket.current) return;
        ready.current = false;
        if (terminal) return;
        setConnection('reconnecting');
        timer = setTimeout(connect, backoff);
        backoff = Math.min(backoff * 2, 1_500);
      };
      ws.onerror = () => ws.close();
    }

    connect();
    return () => {
      stop = true;
      clearTimeout(timer);
      clearTimeout(authTimer);
      ready.current = false;
      socket.current?.close();
      rejectPending('CONNECTION_LOST');
    };
  }, [room, token]);

  const send = useCallback((intent: Intent): Promise<Ack> => {
    const ws = socket.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || !ready.current) {
      return Promise.reject(new RoomError('CONNECTION_LOST'));
    }
    setError(null);
    const action = { ...intent, seq: sequence({ room, token, role }) };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.current.delete(action.seq);
        reject(new RoomError('CONNECTION_LOST'));
      }, 12_000);
      pending.current.set(action.seq, { action, resolve, reject, timer });
      ws.send(JSON.stringify(action));
    });
  }, [room, token, role]);

  return { snapshot, connection, error, send };
}
