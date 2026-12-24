import { DurableObject } from 'cloudflare:workers';
import type { Admission, ScreenMessage } from '../shared/protocol';

type Pairing = { room: string; expires: number };

/** Rate limits, open rooms, TV codes and waiting TVs, one object for each address, code or TV. */
export class GameKeys extends DurableObject {
  private initialize() {
    this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS attempts (kind TEXT, at INTEGER)');
    this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, expires INTEGER)');
    this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS pairing (room TEXT, expires INTEGER)');
  }

  async allow(kind: 'create' | 'join' | 'screen' | 'tool', now: number, amount = 1): Promise<boolean> {
    this.initialize();
    const sql = this.ctx.storage.sql;
    const window = kind === 'create' ? 3_600_000 : kind === 'tool' ? 1000 : 60_000;
    const limit = kind === 'tool' ? 20 : 10;
    sql.exec('DELETE FROM attempts WHERE kind = ? AND at <= ?', kind, now - window);
    const count = sql.exec<{ count: number }>('SELECT count(*) AS count FROM attempts WHERE kind = ?', kind).one().count;
    if (count + amount > limit) return false;
    for (let index = 0; index < amount; index++) sql.exec('INSERT INTO attempts VALUES (?, ?)', kind, now);
    await this.ctx.storage.setAlarm(now + 3_600_000);
    return true;
  }

  async reserveRoom(code: string, now: number, expires: number): Promise<boolean> {
    this.initialize();
    const sql = this.ctx.storage.sql;
    sql.exec('DELETE FROM rooms WHERE expires <= ?', now);
    if (sql.exec<{ count: number }>('SELECT count(*) AS count FROM rooms').one().count >= 3) return false;
    sql.exec('INSERT OR REPLACE INTO rooms VALUES (?, ?)', code, expires);
    await this.ctx.storage.setAlarm(now + 3_600_000);
    return true;
  }

  extendRoom(code: string, expires: number) {
    this.initialize();
    this.ctx.storage.sql.exec('UPDATE rooms SET expires = max(expires, ?) WHERE code = ?', expires, code);
  }

  releaseRoom(code: string) {
    this.initialize();
    this.ctx.storage.sql.exec('DELETE FROM rooms WHERE code = ?', code);
  }

  async reservePair(room: string, now: number, expires: number): Promise<boolean> {
    this.initialize();
    const sql = this.ctx.storage.sql;
    sql.exec('DELETE FROM pairing WHERE expires <= ?', now);
    if (sql.exec('SELECT room FROM pairing').toArray().length) return false;
    sql.exec('INSERT INTO pairing VALUES (?, ?)', room, expires);
    await this.ctx.storage.setAlarm(expires);
    return true;
  }

  takePair(now: number): string | null {
    this.initialize();
    const sql = this.ctx.storage.sql;
    const pair = sql.exec<Pairing>('SELECT room, expires FROM pairing').toArray()[0];
    sql.exec('DELETE FROM pairing');
    return pair && pair.expires > now ? pair.room : null;
  }

  /** A TV that shows a QR code and waits here until a host scans it. */
  fetch(request: Request) {
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].send(JSON.stringify({ type: 'screen', id: new URL(request.url).pathname.slice(1) } satisfies ScreenMessage));
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  isWaiting() {
    return this.ctx.getWebSockets().some(socket => socket.readyState === WebSocket.OPEN);
  }

  welcome(admission: Admission) {
    for (const socket of this.ctx.getWebSockets()) {
      if (socket.readyState !== WebSocket.OPEN) continue;
      socket.send(JSON.stringify({ type: 'paired', admission } satisfies ScreenMessage));
      socket.close(1000);
    }
  }

  webSocketMessage(socket: WebSocket) { socket.close(1008); }
  webSocketClose(socket: WebSocket) { socket.close(); }

  async alarm() {
    await this.ctx.storage.deleteAll();
  }
}
