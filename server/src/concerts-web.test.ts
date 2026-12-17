import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseCalendarPage, webConcertId, webConcertStart } from './kpop';
import { concertCity } from './kpop-api';

const page = (json: string) =>
  `<html><body><div class="kc"></div><script type="application/json" data-kc-json>${json}</script></body></html>`;

test('reads the concert list of the website calendar page', () => {
  const list = parseCalendarPage(page(JSON.stringify({
    v: 1,
    concerts: [
      { d: '2026-12-03', a: 'TAEMIN', t: 'Liminal in Europe 2026', c: 'Madrid', v: 'Palacio Vistalegre', cc: 'ES', coll: true },
      { d: '2027-03-31', a: 'ATEEZ', t: 'WORLD TOUR', c: '', v: '', cc: 'FR' },
      { d: 'soon', a: 'BAD DATE' },
      { d: '2027-01-01', a: '  ' },
    ],
  })));
  assert.deepEqual(list.map((c) => c.a), ['TAEMIN', 'ATEEZ']);
});

test('a page without concert data is an error, not an empty calendar', () => {
  assert.throws(() => parseCalendarPage('<html>maintenance</html>'));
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
