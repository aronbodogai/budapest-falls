import { createInput, joinInput, pairInput, roomCode, watchInput, type Admission, type Failure } from '../shared/protocol';
import { createRoom, enterRoom, pairRoom, requestActor, waitAsScreen } from './gateway';
import { failure, readInput } from './security';
import { handleMcp } from './mcp';
import type { Env } from './env';
export { Room } from './room';
export { GameKeys } from './keys';

function reply(result: Admission | Failure, success = 200) {
  const code = 'type' in result ? result.code : null;
  let status = success;
  if (code) {
    const codes: Partial<Record<Failure['code'], number>> = {
      ROOM_MISSING: 404, PAIR_EXPIRED: 404, UNAUTHORIZED: 401, RATE_LIMIT: 429, ROOM_LIMIT: 429, INTERNAL: 500,
    };
    status = codes[code] ?? 400;
  }
  return Response.json(result, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const { pathname } = url;
  if (!pathname.startsWith('/api/') && pathname !== '/mcp') return env.ASSETS.fetch(request);
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin && origin !== env.PUBLIC_ORIGIN) return reply(failure('UNAUTHORIZED'));
  const actor = requestActor(request);
  const local = env.MCP_DEV_LOGIN === '1' && !env.PUBLIC_ORIGIN;
  if (pathname === '/mcp') {
    // Stage 2 adds the Cloudflare Access login here (NFR-MCP-8). Until then /mcp is local only.
    if (!local) return reply(failure('UNAUTHORIZED'));
    return handleMcp(request, env, actor);
  }
  if (pathname === '/api/health') {
    return local && request.method === 'GET' ? Response.json({ status: 'ok' }) : new Response(null, { status: 404 });
  }
  const socketPath = /^\/api\/rooms\/([^/]+)\/socket$/.exec(pathname);
  if (socketPath) {
    const room = roomCode.safeParse(socketPath[1]);
    return room.success ? env.ROOMS.getByName(room.data).fetch(request) : reply(failure('BAD_INPUT'));
  }
  if (pathname === '/api/screen') {
    return request.headers.get('Upgrade')?.toLowerCase() === 'websocket' ? waitAsScreen(env, actor) : new Response(null, { status: 426 });
  }
  if (request.method !== 'POST') return new Response(null, { status: 404 });
  const data = await readInput(request);
  switch (pathname) {
    case '/api/rooms': {
      const input = createInput.safeParse(data);
      return reply(input.success ? await createRoom(env, actor, 'human', input.data) : failure('BAD_INPUT'), 201);
    }
    case '/api/join': {
      const input = joinInput.safeParse(data);
      return reply(input.success ? await enterRoom(env, actor, 'player', input.data.room, 'human', input.data.name) : failure('BAD_INPUT'), 201);
    }
    case '/api/watch': {
      const input = watchInput.safeParse(data);
      return reply(input.success ? await enterRoom(env, actor, 'spectator', input.data.room, 'human') : failure('BAD_INPUT'), 201);
    }
    case '/api/pair': {
      const input = pairInput.safeParse(data);
      return reply(input.success ? await pairRoom(env, actor, input.data.code) : failure('BAD_INPUT'), 201);
    }
    default:
      return new Response(null, { status: 404 });
  }
}

export default {
  async fetch(request: Request, env: Env) {
    try {
      return await route(request, env);
    } catch (error) {
      console.error(JSON.stringify({ event: 'request_error', message: error instanceof Error ? error.message.slice(0, 200) : 'unknown' }));
      return reply(failure('INTERNAL'));
    }
  },
} satisfies ExportedHandler<Env>;
