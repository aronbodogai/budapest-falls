# Budapest Falls design system

A road sign in a dark city: warning yellow, near-black and paper white. Red means zombies, trouble and warnings.

## Tokens

One dark theme on every device. The fonts are bundled, so the game works offline: Barlow for text, Barlow Condensed bold for headings and numbers.

| Role | Value |
| --- | --- |
| Canvas | `#1a1c19` |
| Inset, tab bar | `#121411` |
| Card | `#282b26` |
| Border | `#565b52` |
| Text, secondary text | `#ffffff`, `#b4b8ae` |
| Main action, success, extraction | `#f6c800` |
| Zombies, trouble | `#c0301e` |
| Character panel | `#c9cbc2` |

Radii: 12 px controls and cards. The zombie colour gets denser with the size of the horde, and big hordes also show their number.

## Rules

- Yellow for the main action, the chosen option and the way out.
- At most two font weights per screen; tabular numerals for scores and timers.
- State (phase, connection, winner, up/down) always has text or an arrow, not colour alone.
- Touch targets ≥ 44 px; usable at 360 px; TV mode enlarges scores for 3 m reading.
- Respect `prefers-reduced-motion`.
- Favicon: transparent background, legible on light and dark tabs.

## Screens

- **Home:** premise, limits, create or join.
- **Lobby:** room code centred; host reveals invite link + QR, adds a TV with a camera button, adds bots, picks the game language, starts.
- **How to Play:** open on entering the room and keep reachable in the lobby and during play. Show written rules and, when enabled, captioned scenes that animate a worked round. See `NARRATION.md` for the scene plan and audio.
- **Game (phone):** title and timer, map, then the choices. Tabs at the bottom: Act, Bag, Group, Ask.
- **Results:** ranking, tie-breaks explained, export for the host.
- **TV (`/tv`):** a large QR code that the host scans with the camera button or the phone's camera app, with the code form beside it as a fallback, then the public board.
