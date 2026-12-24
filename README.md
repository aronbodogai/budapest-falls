# Party game template

Starting point for small real-time party games in the style of **Mystery Stock Market** (`stocks`) and **Time Budget** (`timebudget`): phones are the controllers, any browser can be the TV board, one Cloudflare Worker with Durable Objects runs everything.

The template carries the generic parts — agent instructions, the non-functional requirements, inherited platform decisions, design and narration skeletons, CI and the quality-gate scripts. The **game rules are the input**, and they can overrule the NFR baseline.

## How it works

```
GAME_RULES.md ──(new-game skill)──► game.profile.json ──┐
                                                        ├─► scripts/render-nfr.mjs ─► NON_FUNCTIONAL_REQUIREMENTS.md
nfr/BASELINE.md ────────────────────────────────────────┘
```

| File | Role |
| --- | --- |
| `GAME_RULES.md` | **Input.** The owner writes the game here. Highest authority in the repo. |
| `game.profile.json` | The rules as numbers and flags (players, rounds, timing, hidden info, languages, TV, MCP…) plus `nfrOverrides` / `nfrAdditions`, each with a reason citing the rules. |
| `nfr/BASELINE.md` | Shared NFR baseline with `{{placeholders}}` and `if`/`endif` conditions. Edit only to improve every future game. |
| `NON_FUNCTIONAL_REQUIREMENTS.md` | **Generated.** Baseline filled from the profile, overrides applied (marked †) and listed with reasons. |
| `AGENTS.md` / `CLAUDE.md` | Agent instructions, order of authority, workflow, rules of the code. |
| `DECISIONS.md` | Inherited platform decisions + dated game-specific calls. |
| `DESIGN.md`, `NARRATION.md` | Skeletons to fill per game. |
| `.claude/skills/new-game/` | The bootstrap procedure (`/new-game` in Claude Code). |

Overrides look like this in `game.profile.json`:

```json
"nfrOverrides": {
  "NFR-PERF-1": { "target": "p95 ≤ 100 ms", "reason": "GAME_RULES §3: holds are decided by milliseconds" },
  "NFR-UX-7":   { "drop": true, "reason": "GAME_RULES §6: embedded in another site, no own favicon" }
},
"nfrAdditions": [
  { "id": "NFR-GAME-1", "requirement": "Timing does not leak", "target": "Results published on 2.5 s boundaries", "check": "Frame timing test", "reason": "GAME_RULES §5" }
]
```

## Start a new game

1. On GitHub, create a repository from this template (or copy the folder) and clone it. Run `npm install`, then `npm run creds` and fix anything it marks MISSING (you log in; agents never handle credentials).
2. Write the game in `GAME_RULES.md`. Leave unknowns as `TBD`.
3. In Claude Code, run `/new-game`. It checks credentials, asks about TBDs, fills the profile, renders the NFR, logs overrides in `DECISIONS.md`, and shows you the result before any code is written.
4. Approve, then have the agent scaffold the app (`src/engine`, `src/shared`, `src/worker`, `src/client`) against the generated NFR: engine and `/mcp` tools first.

## Seasonal accents (optional)

The template has no game UI yet. For a new game's landing, lobby and TV waiting screen, opt in with `seasonal.enabled` in `game.profile.json`, and set the calendar region and IANA time zone. Leave the default `false` for an unchanged look. Import `seasonal/accents.css` and call `decorateSeason(cardElement, { config: profile.seasonal, surface, now })` from `seasonal/decorate.mjs` on the join card or similar wrapper. Pass a `Date` (for rooms, use the same server-adjusted clock as the rest of the UI), and refresh on surface changes and periodically while waiting so the accent expires at local midnight. Only `landing`, `lobby`, and `tv-waiting` are eligible. Calling the helper for any other surface clears the accent. Don't include preview controls in the public app.

See [all 17 assets](seasonal/gallery.html) in a single static page (open it directly in a browser) and [calendar coverage](seasonal/CALENDAR.md) for regional dates, sourced years and instructions for supplying locally published dates. Windows are inclusive civil dates in the configured time zone. Only one theme can win; declaration order sets priority. Decorations never change scores, inputs or timing.

Run `node scripts/preview-seasonal.mjs` and open http://127.0.0.1:4180/gallery to see the same assets, or http://127.0.0.1:4180 to test dates, regions, screens and opt-in. The template does not enable seasons in existing games.

## Definition of done

A change is done when the gate passes **and** it was played to the end through the game's own MCP server by subagents. `/playtest` starts the dev server flow: you host through the `game-local` MCP server (`.mcp.json` → `http://localhost:5173/mcp`), 2–4 subagents each take a seat using only the MCP tools, and their reports (errors, rule confusion, hidden-info leaks, stuck rounds) are written to `playtests/YYYY-MM-DD-<topic>.md`. Blocking findings are fixed before merge.

## Checks

```sh
npm run check
```

Today it checks that the NFR is rendered and up to date, runs the renderer tests, the third-party licence list and a TruffleHog scan (install TruffleHog 3.100.1 or set `TRUFFLEHOG_PATH`). Once the app is scaffolded, extend `check` with typecheck, Vitest (engine + workerd), `vite build` and Playwright, as the NFR's quality gate describes.
