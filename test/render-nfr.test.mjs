import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render } from '../scripts/render-nfr.mjs';

const root = new URL('../', import.meta.url);
const baseline = readFileSync(new URL('nfr/BASELINE.md', root), 'utf8');
const profile = () => JSON.parse(readFileSync(new URL('game.profile.json', root), 'utf8'));

test('renders the committed profile with no leftover placeholders or directives', () => {
  const out = render(baseline, profile());
  assert.doesNotMatch(out, /\{\{|<!-- if|<!-- endif/);
  assert.match(out, /NFR-CAP-5 \| Game length cap/);
});

test('profile values fill placeholders', () => {
  const p = profile();
  p.players.max = 6;
  assert.match(render(baseline, p), /with 6 seats/);
});

test('conditions drop sections the game does not need', () => {
  const p = profile();
  p.mcp = false;
  p.tv.enabled = false;
  const out = render(baseline, p);
  assert.match(out, /NFR-MCP-1/, 'local MCP stays: playtests need it');
  assert.match(out, /\| NFR-MCP-7 \| Local only/);
  assert.doesNotMatch(out, /NFR-MCP-8/);
  assert.doesNotMatch(out, /Pair a TV/);
  assert.doesNotMatch(out, /NFR-UX-13/);
  assert.match(render(baseline, profile()), /\| NFR-UX-13 \| TV joins by scanning/);
});

test('How to Play keeps written rules and renders animation and narration independently', () => {
  const defaults = profile();
  const full = render(baseline, defaults);
  assert.match(full, /written rules and an animated walkthrough/);
  assert.match(full, /NFR-LIC-1 \| Generate and bundle English narration/);
  assert.match(full, /NFR-UX-9 \| Walkthrough playback/);
  assert.doesNotMatch(full, /Provide play, pause and replay controls in How to Play/);

  const animated = render(baseline, { ...defaults, narration: false });
  assert.match(animated, /NFR-UX-8 \| Animated How to Play walkthrough/);
  assert.doesNotMatch(animated, /NFR-LIC-1|NFR-L10N-7|NFR-PERF-5/);

  const narrated = render(baseline, { ...defaults, rulesVideo: false });
  assert.match(narrated, /NFR-LIC-1 \| Generate and bundle English narration/);
  assert.match(narrated, /Provide play, pause and replay controls in How to Play/);
  assert.doesNotMatch(narrated, /NFR-UX-8|NFR-UX-9/);

  const written = render(baseline, { ...defaults, narration: false, rulesVideo: false });
  assert.match(written, /It includes written rules\./);
  assert.doesNotMatch(written, /NFR-UX-8|NFR-UX-9|NFR-LIC-1|NFR-L10N-7|NFR-PERF-5/);
});

test('user report requirements follow the profile and the general rules always render', () => {
  const on = render(baseline, { ...profile(), userReports: true });
  const off = render(baseline, { ...profile(), userReports: false });
  for (let n = 1; n <= 8; n++) {
    assert.ok(on.includes(`| NFR-REP-${n} |`), `NFR-REP-${n} rendered`);
    assert.ok(!off.includes(`| NFR-REP-${n} |`), `NFR-REP-${n} removed`);
  }
  assert.match(on, /plus what a player chooses to send in a problem report/);
  assert.doesNotMatch(off, /problem report|Automatic handling of user reports/);
  for (const out of [on, off]) {
    assert.match(out, /Quality comes first/);
    assert.match(out, /\| NFR-REL-9 \| Releases and open tabs/);
    assert.match(out, /\| NFR-SEC-8 \| Content security policy/);
    assert.match(out, /\| NFR-SEC-9 \| Player text/);
  }
});

test('an override replaces cells, marks the row and is listed with its reason', () => {
  const p = profile();
  p.nfrOverrides = { 'NFR-PERF-1': { target: 'p95 ≤ 100 ms', reason: 'GAME_RULES §Timing: reflex rounds' } };
  const out = render(baseline, p);
  assert.match(out, /\| NFR-PERF-1 † \| Action round trip[^|]*\| p95 ≤ 100 ms \|/);
  assert.match(out, /\| NFR-PERF-1 \| Changed \| GAME_RULES §Timing: reflex rounds \|/);
});

test('drop removes the row', () => {
  const p = profile();
  p.nfrOverrides = { 'NFR-UX-7': { drop: true, reason: 'GAME_RULES §Platform' } };
  assert.doesNotMatch(render(baseline, p), /\| NFR-UX-7 †? \| Favicon/);
});

test('overrides need a reason and a real ID', () => {
  const p = profile();
  p.nfrOverrides = { 'NFR-PERF-1': { target: 'x' } };
  assert.throws(() => render(baseline, p), /reason/);
  p.nfrOverrides = { 'NFR-NOPE-1': { target: 'x', reason: 'r' } };
  assert.throws(() => render(baseline, p), /not in the rendered baseline/);
  p.mcp = false;
  p.nfrOverrides = { 'NFR-MCP-8': { target: 'x', reason: 'r' } };
  assert.throws(() => render(baseline, p), /removed by a profile condition/);
});

test('additions get their own section and cannot shadow baseline IDs', () => {
  const p = profile();
  p.nfrAdditions = [{ id: 'NFR-GAME-1', requirement: 'Hold fairness', target: 'Hold measured on server ±10 ms', check: 'Alarm test', reason: 'GAME_RULES §Bidding' }];
  assert.match(render(baseline, p), /## Game-specific requirements[\s\S]*\| NFR-GAME-1 \| Hold fairness/);
  p.nfrAdditions[0].id = 'NFR-PERF-1';
  assert.throws(() => render(baseline, p), /already exists/);
});

test('the game is hosted on one subdomain of aroncreates.com', () => {
  const p = profile();
  p.domain = 'bluff.aroncreates.com';
  assert.match(render(baseline, p), /NFR-ENV-7 \| Hosting \| [^|]*`https:\/\/bluff\.aroncreates\.com`/);
  for (const bad of ['bluff.example.com', 'aroncreates.com', 'a.b.aroncreates.com', 'Bluff.aroncreates.com', undefined]) {
    p.domain = bad;
    assert.throws(() => render(baseline, p), /subdomain of aroncreates\.com/, String(bad));
  }
});

test('missing profile keys fail loudly', () => {
  const p = profile();
  delete p.players;
  assert.throws(() => render(baseline, p), /players\./);
});
