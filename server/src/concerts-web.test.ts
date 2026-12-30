import assert from 'node:assert/strict';
import { test } from 'node:test';

import { countryCode, parseCalendarPage } from './calendar-page';
import { webConcertId, webConcertStart } from './kpop';
import { concertCity } from './kpop-api';

const page = (json: string) =>
  `<html><body><div class="kc"></div><script type="application/json" data-kc-json>${json}</script></body></html>`;

test('reads the concert list of the website calendar page', () => {
  const { concerts: list, unreadable } = parseCalendarPage(page(JSON.stringify({
    v: 1,
    concerts: [
      { d: '2026-12-03', a: 'TAEMIN', t: 'Liminal in Europe 2026', c: 'Madrid', v: 'Palacio Vistalegre', cc: 'ES', coll: true },
      { d: '2027-03-31', a: 'ATEEZ', t: 'WORLD TOUR', c: '', v: '', cc: 'FR' },
      { d: 'soon', a: 'BAD DATE' },
      { d: '2027-01-01', a: '  ' },
    ],
  })));
  assert.deepEqual(list.map((c) => c.a), ['TAEMIN', 'ATEEZ']);
  assert.equal(unreadable, 2);
});

/** Rows as the live page writes them (30 December 2026). */
const row = (day: string, artist: string, tour: string, place: string, country: string) =>
  `<div class="cr" data-k="${country}" data-a="${artist}"><div class="cal"><b>${day}</b><small>JAN</small></div><div class="ci"><h4>${artist}</h4><p>${tour}<br>📍 ${place}</p><span class="ct">${country}</span></div><a class="go" href="/collections/x">Shop merch →</a></div>`;
const month = (name: string, ...rows: string[]) => `<section class="mo" data-kc-month><h2>${name}</h2><div class="cst">${rows.join('')}</div></section>`;
const live = (...months: string[]) =>
  `<html><body><p class="cnt" data-kc-count></p>${months.join('')}<p class="none" data-kc-none hidden>No show matches these filters.</p>
   <script>var months=root.querySelectorAll('[data-kc-month]'),none=root.querySelector('[data-kc-none]');</script></body></html>`;

test("reads the page's current format: concerts written in the page, by month", () => {
  const { concerts, unreadable } = parseCalendarPage(live(
    month('January 2027',
      row('07', 'TXT', 'STEAL THE WIND World Tour', 'Tokyo · Tokyo Dome', 'Japan'),
      row('9', 'BIGBANG', 'XX : COSMOS World Tour', 'Kuala Lumpur · TM Stadium Nasional', 'Malaysia')),
    month('June 2027',
      row('19', 'TXT', 'STEAL THE WIND World Tour', 'Hong Kong', 'Hong Kong'),
      row('20', '(G)I-DLE &amp; FRIENDS', 'D&#39;FESTA', 'Taipei · Dome · Hall 2', 'Taiwan')),
  ));
  assert.equal(unreadable, 0);
  assert.deepEqual(concerts, [
    { d: '2027-01-07', a: 'TXT', t: 'STEAL THE WIND World Tour', c: 'Tokyo', v: 'Tokyo Dome', cc: 'JP' },
    { d: '2027-01-09', a: 'BIGBANG', t: 'XX : COSMOS World Tour', c: 'Kuala Lumpur', v: 'TM Stadium Nasional', cc: 'MY' },
    { d: '2027-06-19', a: 'TXT', t: 'STEAL THE WIND World Tour', c: 'Hong Kong', v: '', cc: 'HK' },
    { d: '2027-06-20', a: '(G)I-DLE & FRIENDS', t: "D'FESTA", c: 'Taipei', v: 'Dome · Hall 2', cc: 'TW' },
  ]);
});

test('rows that cannot be read are counted, never guessed', () => {
  const { concerts, unreadable } = parseCalendarPage(live(
    month('February 2027', row('06', 'ENHYPEN', 'BLOOD SAGA', 'Osaka', 'Japan'), row('30', 'TXT', 'T', 'Osaka', 'Japan'), row('TBA', 'TXT', 'T', 'Osaka', 'Japan')),
    month('Soon', row('06', 'BTS', 'T', 'Osaka', 'Japan')),
  ));
  assert.deepEqual(concerts.map((c) => c.a), ['ENHYPEN']);
  assert.equal(unreadable, 3);
  assert.throws(() => parseCalendarPage(live(month('Soon', row('06', 'BTS', 'T', 'Osaka', 'Japan')))));
});

test('country names of the page become codes; an unknown one stays as written', () => {
  const codes = { Japan: 'JP', 'Hong Kong': 'HK', 'United States': 'US', Australia: 'AU', Indonesia: 'ID', Philippines: 'PH', Taiwan: 'TW',
    Malaysia: 'MY', Singapore: 'SG', Thailand: 'TH', Mexico: 'MX', Germany: 'DE', Vietnam: 'VN', Canada: 'CA', 'United Kingdom': 'GB', France: 'FR', FR: 'FR' };
  for (const [name, code] of Object.entries(codes)) assert.equal(countryCode(name), code, name);
  assert.equal(countryCode('Atlantis'), 'Atlantis');
});

test('a page without concert data is an error, not an empty calendar', () => {
  assert.throws(() => parseCalendarPage('<html>maintenance</html>'));
  assert.throws(() => parseCalendarPage(live()));
  assert.throws(() => parseCalendarPage(page('{"v":1}')));
});

test('a concert keeps its id when the site edits its tour name or venue', () => {
  const a = webConcertId({ d: '2027-07-31', a: 'Stray Kids', t: 'World Tour', c: 'Milan', v: 'San Siro', cc: 'IT' });
  const b = webConcertId({ d: '2027-07-31', a: 'STRAY KIDS', t: 'World Tour <RUN IT MILAN>', c: 'Milan', v: 'Stadio San Siro', cc: 'IT' });
  assert.equal(a, b);
  assert.equal(a, 'web:2027-07-31:STRAYKIDS:milan');
  assert.notEqual(a, webConcertId({ d: '2027-08-01', a: 'STRAY KIDS', c: 'Milan', cc: 'IT' }));
});

test('the concert day is the same day in Paris, Bangkok and New York', () => {
  const start = new Date(webConcertStart('2027-02-02'));
  for (const timeZone of ['Europe/Paris', 'Asia/Bangkok', 'Asia/Seoul', 'America/New_York']) {
    assert.equal(new Intl.DateTimeFormat('en-CA', { timeZone }).format(start), '2027-02-02', timeZone);
  }
});

test('cities in the app language; no city yet: the country', () => {
  assert.equal(concertCity('Tokyo', 'JP', 'ja'), '東京');
  assert.equal(concertCity('Tokyo', 'JP', 'en'), 'Tokyo');
  assert.equal(concertCity('Madrid', 'ES', 'ja'), 'Madrid');
  assert.equal(concertCity('', 'FR', 'en'), 'France');
  assert.equal(concertCity('', 'UK', 'ja'), 'イギリス');
});
