import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import profile from '../game.profile.json' with { type: 'json' };

const season = () => import('../seasonal/calendar.mjs');

test('calendar, live CSS, and static gallery cover exactly the same distinct assets', async () => {
  const { seasonalIds } = await season();
  const html = await readFile(new URL('../seasonal/gallery.html', import.meta.url), 'utf8');
  const css = await readFile(new URL('../seasonal/accents.css', import.meta.url), 'utf8');
  const ids = text => Array.from(text.matchAll(/data-seasonal-theme="([a-z0-9-]+)"/g), m => m[1]).sort();
  assert.equal(new Set(seasonalIds).size, 17);
  assert.deepEqual(ids(html), [...seasonalIds].sort());
  assert.deepEqual(ids(css), [...seasonalIds].sort());
});

test('seasonal decoration clears when the lobby transitions to an active round', async () => {
  const { decorateSeason } = await import('../seasonal/decorate.mjs');
  const container = { dataset: {} };
  const context = { config: hu, now: new Date('2026-08-20T12:00Z') };
  decorateSeason(container, { ...context, surface: 'lobby' });
  assert.equal(container.dataset.seasonalTheme, 'hungary-august-20');
  decorateSeason(container, { ...context, surface: 'playing' });
  assert.equal(Object.hasOwn(container.dataset, 'seasonalTheme'), false);
});
const hu = { enabled: true, region: 'HU', timeZone: 'Europe/Budapest' };
const theme = async (date, config = hu, surface = 'lobby') =>
  (await season()).seasonalTheme({ config, surface, now: new Date(date) })?.id;

test('exported profile is off by default, including on Halloween', async () => {
  assert.equal(profile.seasonal?.enabled, false);
  assert.equal(await theme('2026-10-31T12:00Z', profile.seasonal), undefined);
});
test('Hungary day starts and ends at Budapest midnight, and does not apply abroad', async () => {
  assert.equal(await theme('2026-08-19T21:59:59Z'), undefined);
  assert.equal(await theme('2026-08-19T22:00:00Z'), 'hungary-august-20');
  assert.equal(await theme('2026-08-20T22:00:00Z'), undefined);
  assert.equal(await theme('2026-08-20T12:00Z', { ...hu, region: 'US' }), undefined);
});
test('only landing, lobby and TV waiting receive decorations', async () => {
  for (const surface of ['landing', 'lobby', 'tv-waiting']) {
    assert.equal(await theme('2026-10-31T12:00Z', hu, surface), 'halloween');
  }
  for (const surface of ['countdown', 'playing', 'results', undefined, 'tv-playing']) {
    const { seasonalTheme } = await season();
    assert.equal(seasonalTheme({ config: hu, surface, now: new Date('2026-10-31T12:00Z') }), null);
  }
});
test('Western Easter follows its movable date across years', async () => {
  for (const date of ['2026-04-04T12:00Z', '2026-04-06T12:00Z', '2027-03-28T12:00Z']) {
    assert.equal(await theme(date), 'easter');
  }
  assert.equal(await theme('2026-04-07T12:00Z'), undefined);
});
test('Christmas and New Year have distinct neighboring windows', async () => {
  assert.equal(await theme('2026-12-24T12:00Z'), 'christmas');
  assert.equal(await theme('2026-12-30T12:00Z'), 'christmas');
  assert.equal(await theme('2026-12-31T12:00Z'), 'new-year');
  assert.equal(await theme('2027-01-01T12:00Z'), 'new-year');
  assert.equal(await theme('2027-01-02T12:00Z'), undefined);
});
test('bad inputs fail closed', async () => {
  assert.equal(await theme('2026-10-31T12:00Z', { ...hu, timeZone: 'invalid' }), undefined);
  assert.equal(await theme('2026-10-31T12:00Z', { ...hu, region: undefined }), undefined);
  assert.equal(await theme('invalid'), undefined);
});
const at = (date, region) => theme(`${date}T12:00Z`, { ...hu, region });
test('all additional calendar entries match their intended region and date', async () => {
  const examples = [
    ['midsummer', '2027-06-25', 'SE'], ['lunar-new-year', '2027-02-06', 'HK'],
    ['valentines', '2027-02-14', 'HU'], ['st-patricks', '2027-03-17', 'IE'],
    ['ramadan', '2026-02-18', 'SA'], ['eid-al-fitr', '2026-03-20', 'SA'],
    ['april-fools', '2027-04-01', 'HU'], ['mothers-day', '2027-05-02', 'HU'],
    ['may-day', '2027-05-01', 'HU'], ['back-to-school', '2027-09-01', 'HU'],
    ['oktoberfest', '2027-09-18', 'DE'], ['thanksgiving', '2027-11-25', 'US'],
  ];
  for (const [id, date, region] of examples) assert.equal(await at(date, region), id, id);
});
test('regional rules, published-data boundaries, and overlap priorities', async () => {
  for (const [date, region, expected] of [
    ['2027-05-09','US','mothers-day'], ['2027-05-09','HU',undefined], ['2027-03-07','GB','mothers-day'],
    ['2027-10-11','CA','thanksgiving'], ['2027-11-25','HU',undefined], ['2027-09-06','US','may-day'],
    ['2027-09-07','US','back-to-school'], ['2027-09-08','HU',undefined],
    ['2026-02-17','HK','lunar-new-year'], ['2027-02-09','HK',undefined], ['2027-06-27','SE',undefined],
    ['2027-03-10','SA',undefined], ['2027-10-03','DE','oktoberfest'], ['2027-10-04','DE',undefined],
  ]) assert.equal(await at(date, region), expected, `${date} ${region}`);
});
test('owner-published local windows are validated and take precedence over lower priority events', async () => {
  const config = { ...hu, windows: { 2027: {
    ramadan: ['2027-03-01', '2027-04-01'], 'eid-al-fitr': ['2027-04-01', '2027-04-03'],
  } } };
  assert.equal(await theme('2027-03-31T12:00Z', config), 'ramadan');
  assert.equal(await theme('2027-04-01T12:00Z', config), 'eid-al-fitr');
  assert.equal(await theme('2027-04-04T12:00Z', config), undefined);
  for (const invalid of [['2027-02-30','2027-03-10'], ['2027-03-20','2027-03-10'], ['2026-03-10','2027-03-10']]) {
    assert.equal(await theme('2027-03-05T12:00Z', { ...hu, windows: { 2027: { ramadan: invalid } } }), undefined);
  }
});
