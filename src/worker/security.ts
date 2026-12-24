import type { ErrorCode, Failure } from '../shared/protocol';

export const lobbyIdleMs = 30 * 60_000;
export const resultIdleMs = 60 * 60_000;
export const pairMs = 5 * 60_000;
export const roomAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function secureNumber(range: number): number {
  const values = new Uint32Array(1);
  const limit = 0x100000000 - 0x100000000 % range;
  do crypto.getRandomValues(values); while (values[0]! >= limit);
  return values[0]! % range;
}

export function codeForRoom() {
  return Array.from({ length: 5 }, () => roomAlphabet[secureNumber(roomAlphabet.length)]!).join('');
}

function hex(bytes: Uint8Array) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

export function issueToken() {
  return hex(crypto.getRandomValues(new Uint8Array(16)));
}

export async function hash(value: string) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))));
}

export function failure(code: ErrorCode, seq?: number, params?: Failure['params']): Failure {
  return { type: 'error', code, seq, params };
}

export async function readInput(request: Request, limit = 4096): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let input = '';
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) return JSON.parse(input + decoder.decode());
      size += chunk.value.byteLength;
      if (size > limit) return null;
      input += decoder.decode(chunk.value, { stream: true });
    }
  } catch {
    return null;
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}
