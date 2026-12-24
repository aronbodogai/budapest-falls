import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [cloudflareTest({
    wrangler: { configPath: './wrangler.jsonc' },
    miniflare: { bindings: { MCP_DEV_LOGIN: '1', PUBLIC_ORIGIN: '' } },
  })],
  test: { include: ['test/room.test.ts'], silent: 'passed-only' },
});
