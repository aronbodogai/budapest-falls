# Decisions

Choices made where `GAME_RULES.md` was silent, ambiguous or could not be followed as written, and every owner's call. Newest first. One line per decision; say who decided ("owner's call") when it was not derived from the rules.

## Game-specific

### 2026-12-25, first playable version

All of these are the agent's calls and open to change.

- **Name:** "Budapest Falls" is a working name. The draft said "Last Train from Budapest", but people leave by helicopter.
- **Boarding is easier than drafted (§4.2):** danger 0, 1 and 3 instead of 2, 4 and 6. With the drafted numbers almost no bot escaped. Waiting on board may cost health instead, so leaving early still pays.
- **Blocked bridges (§4.2):** clearing takes one round and no roll. A crowbar or toolkit lets the group through.
- **Swaps (§4.2):** only inside a group, always free. The Trade action is gone.
- **Groups share fuel and crowbars (§4.2):** one is enough for everyone who travels together.
- **Signal (§4.2):** calls a supply crate, and it is loud.
- **Events (§4.2):** the 16 event stories are prepared in both languages. The AI writes for your own words, twists and answers only.
- **Radio operators (§4.2):** dead players' help is free and not rolled.
- **Pace (§3):** once everyone has chosen, 4 seconds are left to change your mind. The dice screen ends early when everyone taps Continue.
- **Without an API key** the game understands simple phrases by matching words, draws prepared twists and answers questions with computed facts.
- **Room limits:** 3 open rooms and 10 new ones an hour for each address, but no limit in local development.
- **NFR-UX-3:** one dark theme (§6).
- **Not built yet:** invited people only (Cloudflare Access) and hosting, user reports (NFR-REP), the animated rules video with narration, seasons (§8).

## Inherited from the template (2026-12-03)

Platform defaults carried over from Mystery Stock Market and Time Budget. They hold unless `GAME_RULES.md` or a later decision says otherwise.

- **Runtime:** one Cloudflare Worker. Each room is a SQLite-backed Durable Object (WebSocket Hibernation, alarms) storing a snapshot plus an append-only action log; the snapshot is written after every accepted action.
- **Determinism:** the engine is pure and seeded; a game is its seed + ordered actions. Hosts can export a finished game (`<slug>-game-v1`) for bug reports; only finished games, so nothing hidden leaks.
- **Identity:** player, host, TV and spectator credentials are separate 128-bit tokens; the Worker stores hashes. Kicked in the lobby = removed; kicked mid-game = seat frozen.
- **Retries:** client action `seq` starts from the current timestamp and increments (persisted per room); the server ignores any `seq` ≤ the last applied one for that seat.
- **Timers:** deadlines run from Durable Object alarms; clients show server time with an offset.
- **Cleanup:** idle lobbies close after 30 minutes; finished rooms after 1 hour; every game has a hard time cap.
- **Rate limits:** per IP (or agent account) with exact rolling limits; Cloudflare's built-in Rate Limiting binding is acceptable when a new Durable Object class would block branch previews.
- **Hosting (owner's call, 2026-12-03):** every game is served from its own subdomain of `aroncreates.com`, by default `<slug>.aroncreates.com`, as a Workers custom domain (Wrangler creates the DNS record and certificate). `workers.dev` is off, so the subdomain is the only public URL. The renderer rejects any other domain.
- **Project tile (owner's call, 2026-12-24):** every new project gets a readable subdomain of `aroncreates.com` and a tile on that site's projects page (NFR-ENV-9). The tile is a pull request in the `aroncreates.com` repository, merged once the game is live. NFR-ENV-8 is left free, because AnalyzeForever uses that number for something else.
- **Local origin:** empty `PUBLIC_ORIGIN` in `.dev.vars` makes join links and QR codes use the request origin (localhost or LAN IP).
- **TV pairing (owner's call, 2026-12-24):** the TV shows a QR code and joins when the host scans it (NFR-UX-13). The host's screen has a camera button that opens the camera inside the game, and the phone's own camera app works too. Browsers allow in-page cameras only over HTTPS, so on a plain-HTTP LAN address the camera app or the typed code is used. First built in Ruckus: the server gives each waiting TV a random 128-bit name, the QR code holds only that name, and the TV gets its credential over its own open connection. Fallback for a phone that cannot scan: short-lived random 6-digit codes with collision retry; the room code stays in the TV URL so it reconnects after a reload.
- **Language:** the host picks the game language in the lobby; from the countdown until the next lobby every screen uses it, so the whole table reads the same rule wording.
- **Done means played by agents (owner's call, 2026-12-03):** every change is play-tested to the end through `/mcp` by subagents in separate seats (`playtest` skill) and written up in `playtests/`. So the MCP server is built in stage 1 with the engine, before the browser UI; `.mcp.json` registers the local server as `game-local`. Every work session starts with `npm run creds`; agents never enter credentials.
- **MCP (public from stage 2):** `/mcp` on the same Worker with the MCP TypeScript SDK's stateless handler; each tool call opens a short WebSocket to the room so agents get the same validation, limits and projection as people. Cloudflare Access Managed OAuth guards `/mcp` only; `MCP_DEV_LOGIN=1` skips it in local dev and tests. Agent seats are labelled and hosts can turn them off.
- **Health:** `/api/health` answers only when `PUBLIC_ORIGIN` is empty (local dev).
- **Tests:** Vitest for the engine (Node) and the Worker (`@cloudflare/vitest-pool-workers`, workerd); Playwright for one end-to-end game with WebSocket frame scanning.
- **Deploy:** Cloudflare Workers Builds deploys `main`; GitHub Actions runs the `quality` check required to merge.
- **UI:** dark and light themes from `prefers-color-scheme` with a saved override; up/down and state always carry an arrow or text, never colour alone.
- **Requirements from AnalyzeForever (owner's call, 2026-12-24):** automatic handling of user reports (NFR-REP-1 to 8, on by default through `userReports`), quality before load-time and size targets, open tabs after a release (NFR-REL-9), a content security policy (NFR-SEC-8) and no player text as HTML (NFR-SEC-9). Adapted by the agent: the rows keep AnalyzeForever's IDs, so NFR-REL-8 is unused here; mid-game reports may not reveal hidden state; and, unlike AnalyzeForever, reports need no third-party CAPTCHA, because games make no outside requests (NFR-LIC-5); NFR-REP-8 limits cover spam.
- **Seasonal looks (owner's call, 2026-12-24):** every seasonal look needs its own small logo and title graphic (NFR-UX-12). A decoration under the header and a moving overlay are optional, because they do not fit every occasion. AnalyzeForever's Christmas theme has all four. Added by the agent: the limits on optional decorations, to protect play and accessibility. `seasonal/` has only strips, no logos or title graphics, so it does not meet this yet.
- **How to Play (owner's call, 2026-12-03):** new games default to an animated, captioned walkthrough and generated English narration, following the scene-based approach in Mystery Stock Market and Time Budget.
