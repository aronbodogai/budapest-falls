import type { GameKeys } from './keys';
import type { Room } from './room';

export interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  KEYS: DurableObjectNamespace<GameKeys>;
  ASSETS: Fetcher;
  PUBLIC_ORIGIN?: string;
  MCP_DEV_LOGIN?: string;
  /** Turns on the AI director. Without it the game uses prepared stories and simple word matching. */
  ANTHROPIC_API_KEY?: string;
}
