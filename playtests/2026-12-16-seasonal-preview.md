# 2026-12-16 — Seasonal accents template preview

Scope: a template-only calendar and join-card decoration, not a game round. The template has no Worker, room or MCP game server, so no MCP match was possible. A game adopting the feature still needs to exercise its landing, lobby, active round and TV transitions through its own verification gates.

- `npm run check`: 17 tests passed, including profile off by default, date boundaries, surface exclusions and clearing the decoration when a round starts. Generated NFR and dependency checks passed; TruffleHog found no secrets.
- Local Chrome via DevTools on `127.0.0.1:4180`: the Hungary accent appeared in the lobby and disappeared in an active round; TV waiting showed Halloween, Easter and year-end when dates changed. Turning opt-in off and moving to January 2 removed the accent. Checks asserted both the rendered theme and whether CSS applied a background accent.
- The preview serves only its five assets; `/.dev.vars` returned 404.

No blocking preview finding. Owner visual review, CI and a new game's integration/playtest are separate and have not been performed.
