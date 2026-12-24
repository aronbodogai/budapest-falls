# 2026-12-16 — Full seasonal asset gallery

- Scope: shared template visuals, calendar selection and local preview only. All 17 switched assets use the same CSS in the gallery and in the waiting-card helper. No dependencies, published game, or existing game changed. Profile remains off by default.
- `npm run check`: 21 tests passed. New coverage checks exact calendar/CSS/gallery membership, all added dates, country rules, overlap, distinct Christmas and New Year, and invalid local overrides. TruffleHog found no secrets.
- Real Chrome verification: 17 unique rendered gradients on `file:///…/seasonal/gallery.html` and `http://127.0.0.1:4180/gallery`, no interaction required and no overflow at 360 px. The separate date preview exercised Saudi Ramadan→Eid, the unconfirmed-year neutral fallback, region changes, and clearing on active play and opt-out. `/.dev.vars` returned 404.
- Published calendars intentionally fail closed outside `seasonal/CALENDAR.md` coverage. The owning game supplies its locally published date windows. This avoids presenting a calculated moon-sighting date as confirmed.
- No MCP match: the template provides a presentation component, not a room or engine. Adopting games must verify the live phase transitions. Hosted CI and deployment not performed.
