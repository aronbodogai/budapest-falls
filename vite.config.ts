import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  // Test servers keep their own dependency cache so they cannot break a game that is already running.
  cacheDir: mode === 'e2e' ? 'node_modules/.vite-e2e' : 'node_modules/.vite',
  plugins: [cloudflare({ persistState: mode !== 'e2e' })],
  server: { port: 5173, strictPort: true },
}));
