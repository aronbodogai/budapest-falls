# {{GAME_NAME}} design system

<!-- Fill from GAME_RULES.md §6 "Visual mood". Keep the structure; replace the values. -->

One-paragraph description of the mood (e.g. "a stopwatch: tabular digits, fine tick marks, restrained amber"). Prefer system fonts so the game works offline on the LAN.

## Tokens

Define on `:root`. Start from the device's colour preference and persist a local override.

| Role | Dark | Light |
| --- | --- | --- |
| Canvas | `#10121a` | `#f1f0f7` |
| Surface | `#191c27` | `#ffffff` |
| Inset | `#12141e` | `#f7f6fc` |
| Raised | `#242838` | `#e9e8f3` |
| Border | `#34394c` | `#c7c6d6` |
| Primary text | `#f3f3fa` | `#1b1d2b` |
| Secondary text | `#b8bcd0` | `#55596c` |
| Interactive indigo | `#a9a9ff` | `#4b42bd` |
| Game accent | TBD | TBD |
| Connected | `#96e0c0` | `#135f45` |

Radii: 10 px controls, 16 px panels, 24 px full sections. Spacing on a 4 px grid.

## Rules

- Indigo only for interactive elements.
- At most two font weights per screen; tabular numerals for scores and timers.
- State (phase, connection, winner, up/down) always has text or an arrow, not colour alone.
- Touch targets ≥ 44 px; usable at 360 px; TV mode enlarges scores for 3 m reading.
- Respect `prefers-reduced-motion`.
- Favicon: transparent background, legible on light and dark tabs.

## Screens

- **Home:** premise, limits, create or join.
- **Lobby:** room code centred; host reveals invite link + QR, adds a TV with a camera button, adds bots, picks the game language, starts.
- **How to Play:** open on entering the room and keep reachable in the lobby and during play. Show written rules and, when enabled, captioned scenes that animate a worked round. See `NARRATION.md` for the scene plan and audio.
- **Game:** TBD from the rules.
- **Results:** ranking, tie-breaks explained, export for the host.
- **TV (`/tv`):** a large QR code that the host scans with the camera button or the phone's camera app, with the code form beside it as a fallback, then the public board.
