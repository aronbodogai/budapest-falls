# Seasonal calendar coverage

[Static asset gallery](gallery.html) · `game.profile.json` defaults to off. Windows are decorative, not statements about public holidays or locality. A game explicitly selects a country code and IANA time zone; locale, IP, and device settings do not choose it. Only landing, lobby, and TV waiting can show these assets. All ranges are inclusive local civil dates, with one active accent (first match in `calendar.mjs`). In particular, Eid wins an overlap with Ramadan, and North American Labour Day wins over back-to-school.

| Asset | Default date or window |
| --- | --- |
| New Year | Dec 31–Jan 1 |
| Christmas | Dec 24–30 (separate palette from New Year) |
| Lunar New Year | First 3 days on the Chinese lunisolar dates for CN, HK, TW and SG, 2026–2030. Source: [Hong Kong Observatory calendar conversion tables](https://www.hko.gov.hk/en/gts/time/conversion.htm). |
| Valentine’s Day | Feb 14 |
| St. Patrick’s Day | Mar 17 |
| Ramadan | SA 2026: Feb 18–Mar 19, as announced following moon sighting. Use locally confirmed dates for other years/regions. |
| Eid al-Fitr | SA 2026: Mar 20–22 as a three-day decorative window starting on the officially announced first day. Use locally confirmed dates for other years/regions. |
| April Fools’ Day | Apr 1 |
| Western Easter | Easter Saturday through Monday, Gregorian computus |
| Mother’s Day | HU: first Sunday of May. US, CA, DE, AU, NZ: second Sunday of May. GB and IE: Mothering Sunday (3 Sundays before Easter). |
| May Day / Labour Day | May 1 in HU, DE, FR, AT, IT, ES, SE, FI, CN, HK, TW, SG; first Monday in September in US and CA. |
| Midsummer | SE and FI: Friday in Jun 19–25 and the following Saturday. See [Swedish Institute](https://sweden.se/culture/celebrations/midsummer). |
| Hungary’s August 20 | Aug 20, HU only |
| Back to school | Sep 1–7 decorative window in HU, US, CA, GB and FR; not a claim about a district’s first day. |
| Oktoberfest | DE, [Munich festival](https://www.oktoberfest.de/en/): Sep 19–Oct 4, 2026; Sep 18–Oct 3, 2027. |
| Halloween | Oct 31 |
| Thanksgiving | US: fourth Thursday of November; CA: second Monday of October. |

Saudi dates: Saudi Press Agency, “Royal Court: Ramadan Begins in Saudi Arabia Tomorrow, February 18, 2026” (Feb 17) and “Supreme Court Announces Friday First Day of Eid Al-Fitr” (Mar 18, 2026). No unconfirmed moon-sighting dates are projected forward. Unlisted regions or years for published calendars stay neutral unless another event matches or a local window is supplied.

## Set an exact local window

Under `seasonal` in the game profile, use `windows` keyed by Gregorian year and exact event ID from `calendar.mjs`. Each override is a two-element list of inclusive `YYYY-MM-DD` dates in that year. An explicit invalid window disables that event for that year rather than guessing. Override both year entries if replacing a window spanning New Year. These overrides apply to the single region configured in this profile. Record the date source in the game's decisions so it can be checked before the next season. Shape example for an alternate school opening (not a national calendar claim):

```json
{
  "enabled": true,
  "region": "HU",
  "timeZone": "Europe/Budapest",
  "windows": { "2027": { "back-to-school": ["2027-09-02", "2027-09-06"] } }
}
```
