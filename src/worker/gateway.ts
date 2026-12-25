import { codeForRoom, failure, hash, issueToken, lobbyIdleMs } from './security';
import type { Admission, Failure } from '../shared/protocol';
import type { Env } from './env';

type Result = Admission | Failure;

export function requestActor(request: Request) {
  return request.headers.get('CF-Connecting-IP') ?? 'local';
}

export async function createRoom(env: Env, actor: string, kind: 'human' | 'agent', data: { name?: string; allowAgents: boolean }): Promise<Result> {
  // On your own computer a playtest may open as many rooms as it likes.
  const key = 'actor:' + await hash(env.MCP_DEV_LOGIN === '1' && !env.PUBLIC_ORIGIN ? crypto.randomUUID() : actor);
  const limiter = env.KEYS.getByName(key);
  const now = Date.now();
  if (!await limiter.allow('create', now)) return failure('RATE_LIMIT');
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = codeForRoom();
    if (!await limiter.reserveRoom(code, now, now + lobbyIdleMs)) return failure('ROOM_LIMIT');
    let allocated = false;
    try {
      const result = await env.ROOMS.getByName(code).create(code, key, kind, data.allowAgents, data.name);
      if (result) {
        allocated = true;
        return result;
      }
    } finally {
      if (!allocated) await limiter.releaseRoom(code);
    }
  }
  return failure('INTERNAL');
}

export async function enterRoom(env: Env, actor: string, role: 'player' | 'spectator', room: string,
  kind: 'human' | 'agent', name?: string): Promise<Result> {
  const limiter = env.KEYS.getByName('actor:' + await hash(actor));
  if (!await limiter.allow('join', Date.now())) return failure('RATE_LIMIT');
  return env.ROOMS.getByName(room).admit(role, kind, name);
}

/** Lets a TV wait for a phone that scans its QR code. Every connection gets a new, unguessable name. */
export async function waitAsScreen(env: Env, actor: string): Promise<Response> {
  if (!await env.KEYS.getByName('actor:' + await hash(actor)).allow('screen', Date.now())) return Response.json(failure('RATE_LIMIT'), { status: 429 });
  const id = issueToken();
  return env.KEYS.getByName('screen:' + id).fetch('https://screen.internal/' + id, { headers: { Upgrade: 'websocket' } });
}

export async function pairRoom(env: Env, actor: string, code: string): Promise<Result> {
  const limiter = env.KEYS.getByName('actor:' + await hash(actor));
  const now = Date.now();
  if (!await limiter.allow('join', now)) return failure('RATE_LIMIT');
  const room = await env.KEYS.getByName('tv:' + code).takePair(now);
  if (!room) return failure('PAIR_EXPIRED');
  return env.ROOMS.getByName(room).admit('tv', 'human');
}
