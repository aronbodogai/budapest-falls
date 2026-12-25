# Budapest Falls

A turn-based zombie party game on the real map of Budapest. Phones are the controllers and any browser can be the TV. 2 to 8 survivors, and bots can fill the seats.

## Play on your computer

You need Node.js 24.

```sh
npm install
cp .dev.vars.example .dev.vars
npm run dev
```

1. Open http://localhost:5173 and create a room. Make the window narrow, like a phone.
2. For the TV, open http://localhost:5173/tv in another window. In the lobby choose "Connect the TV" and type the code into the TV page.
3. Choose "Add a computer player" one to seven times, then start.

**With real phones:** run `npm run dev -- --host` and open the "Network" address it prints on phones in the same Wi-Fi. The microphone button works only on localhost and HTTPS, so on phones use the keyboard's own microphone.

## AI director (optional)

Without a key the game uses prepared twists and simple word matching. To turn on Claude Haiku, add your own key to `.dev.vars` and restart:

```
ANTHROPIC_API_KEY="..."
```

## Tests

| Command | What it does |
| --- | --- |
| `npm run test:engine` | Rules, map, replays and hidden information |
| `npm run test:worker` | A full game in the real Worker runtime |
| `npm run test:e2e` | Phone and TV in a browser |
| `npx vite-node tools/simulate.ts 100 4` | 100 bot games, for balance |
| `node scripts/mcp-match.mjs 1 3` | A game through `/mcp` against the running server |

## Where things are

| Path | What |
| --- | --- |
| `GAME_RULES.md`, `DECISIONS.md` | The rules, and every call made on top of them |
| `src/engine` | Pure rules with a seed, and the board (`board.json`) |
| `src/shared` | Protocol, what each person may see, bots, texts in English and Hungarian |
| `src/worker` | Rooms, limits, `/mcp`, the AI director |
| `src/client` | Phone and TV screens |
| `tools/build-map.py` | Makes the board and map pictures from Overture Maps data |

Map data: © OpenStreetMap contributors, Overture Maps Foundation.
