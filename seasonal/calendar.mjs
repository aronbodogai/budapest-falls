const surfaces = new Set(['landing', 'lobby', 'tv-waiting']);
const dayMillis = 86_400_000;

// Gregorian (Western) Easter, Meeus/Jones/Butcher algorithm.
function easterSunday(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const l = (32 + 2 * e + 2 * Math.floor(c / 4) - h - c % 4) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return Date.UTC(y, Math.floor(n / 31) - 1, n % 31 + 1);
}

const nthWeekday = (day, weekday, wanted, nth) => weekday === wanted && Math.ceil(day / 7) === nth;
const lunarNewYear = { 2026: '02-17', 2027: '02-06', 2028: '01-26', 2029: '02-13', 2030: '02-03' };
const oktoberfest = { 2026: [919, 1004], 2027: [918, 1003] };
const between = (value, start, end) => value >= start && value <= end;
function parseDay(value, year) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number(value.slice(0, 4)) !== year) return NaN;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date.getTime() : NaN;
}
function inWindow(window, year, civil) {
  return Array.isArray(window) && window.length === 2 && between(civil, parseDay(window[0], year), parseDay(window[1], year));
}

// First eligible event wins; one-day observances beat longer decorative windows.
const events = [
  { id: 'eid-al-fitr', matches: ({ region, year, md }) => region === 'SA' && year === 2026 && between(md, 320, 322) },
  { id: 'hungary-august-20', matches: ({ md, region }) => region === 'HU' && md === 820 },
  { id: 'new-year', matches: ({ md }) => md === 1231 || md === 101 },
  { id: 'halloween', matches: ({ md }) => md === 1031 },
  { id: 'st-patricks', matches: ({ md }) => md === 317 },
  { id: 'valentines', matches: ({ md }) => md === 214 },
  { id: 'april-fools', matches: ({ md }) => md === 401 },
  { id: 'mothers-day', matches: ({ region, month, day, weekday, civil, year }) =>
    region === 'GB' || region === 'IE' ? civil === easterSunday(year) - 21 * dayMillis :
      month === 5 && (region === 'HU' ? nthWeekday(day, weekday, 0, 1) :
        ['US', 'CA', 'DE', 'AU', 'NZ'].includes(region) && nthWeekday(day, weekday, 0, 2)) },
  { id: 'may-day', matches: ({ region, month, day, weekday, md }) => ['US', 'CA'].includes(region)
    ? month === 9 && nthWeekday(day, weekday, 1, 1)
    : ['HU','DE','FR','AT','IT','ES','SE','FI','CN','HK','TW','SG'].includes(region) && md === 501 },
  { id: 'thanksgiving', matches: ({ region, month, day, weekday }) =>
    (region === 'US' && month === 11 && nthWeekday(day, weekday, 4, 4)) ||
    (region === 'CA' && month === 10 && nthWeekday(day, weekday, 1, 2)) },
  { id: 'midsummer', matches: ({ region, month, day, weekday }) => ['SE', 'FI'].includes(region) && month === 6 &&
    ((weekday === 5 && between(day, 19, 25)) || (weekday === 6 && between(day, 20, 26))) },
  { id: 'easter', matches: ({ civil, year }) => Math.abs(civil - easterSunday(year)) <= dayMillis },
  { id: 'lunar-new-year', matches: ({ year, civil, region }) => {
    if (!['CN','HK','TW','SG'].includes(region) || !Object.hasOwn(lunarNewYear, year)) return false;
    const start = parseDay(`${year}-${lunarNewYear[year]}`, year);
    return between(civil, start, start + 2 * dayMillis);
  } },
  { id: 'christmas', matches: ({ md }) => between(md, 1224, 1230) },
  { id: 'oktoberfest', matches: ({ region, year, md }) => region === 'DE' && Object.hasOwn(oktoberfest, year) && between(md, ...oktoberfest[year]) },
  { id: 'back-to-school', matches: ({ region, md }) => ['HU','US','CA','GB','FR'].includes(region) && between(md, 901, 907) },
  { id: 'ramadan', matches: ({ region, year, md }) => region === 'SA' && year === 2026 && between(md, 218, 319) },
];
export const seasonalIds = Object.freeze(events.map(({ id }) => id));

// The caller injects an instant; locale and browser time zone never choose the calendar.
export function seasonalTheme({ config, surface, now }) {
  if (config?.enabled !== true || !surfaces.has(surface) || !(now instanceof Date) ||
      !Number.isFinite(now.getTime()) || !/^[A-Z]{2}$/.test(config.region ?? '') ||
      typeof config.timeZone !== 'string' || !config.timeZone) return null;

  let parts;
  try {
    parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: config.timeZone, calendar: 'gregory', numberingSystem: 'latn',
      year: 'numeric', month: 'numeric', day: 'numeric',
    }).formatToParts(now);
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
  const { year, month, day } = Object.fromEntries(parts.map(({ type, value }) => [type, Number(value)]));
  const civil = Date.UTC(year, month - 1, day);
  const context = { region: config.region, md: month * 100 + day, civil, year, month, day, weekday: new Date(civil).getUTCDay() };
  const overrides = config.windows?.[year];
  const event = events.find(({ id, matches }) => overrides && Object.hasOwn(overrides, id)
    ? inWindow(overrides[id], year, civil) : matches(context));
  return event ? { id: event.id } : null;
}
