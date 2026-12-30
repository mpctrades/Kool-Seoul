/**
 * Reads the website's Kpop Calendar page (/pages/kpop-calendar). Two formats:
 *  - the current one: the concerts are in the page itself, a `data-kc-month` section per month ("January 2027") with
 *    a `.cr` row per concert (day, artist, tour, "📍 city · venue", country);
 *  - the older one: `<script type="application/json" data-kc-json>`.
 * A page without either (maintenance, new design) is an error, never an empty calendar.
 */

/** A concert as the page lists it (d: day, a: artist, t: tour, c: city, v: venue, cc: country code, or its name when unknown). */
export type WebConcert = { d: string; a: string; t?: string; c?: string; v?: string; cc?: string };
/** `unreadable`: concert rows that could not be read. Not 0 = the list is not complete. */
export type CalendarPage = { concerts: WebConcert[]; unreadable: number };

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** English country name → ISO code ("Japan" → "JP"), as Intl writes them, plus the names the page writes otherwise. */
const COUNTRY_CODES = new Map<string, string>();
{
  const names = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
  const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
  // Codes that are not countries, or old ones whose name is a country's.
  const skip = new Set(['EU', 'EZ', 'UN', 'XA', 'XB', 'ZZ', 'UK', 'DD', 'FX', 'SU', 'BU', 'TP', 'YD', 'YU', 'ZR', 'CS', 'AN', 'NT', 'HV', 'DY', 'NH', 'RH', 'VD']);
  for (const a of letters) {
    for (const b of letters) {
      const name = skip.has(a + b) ? undefined : names.of(a + b);
      if (name) COUNTRY_CODES.set(name.toLowerCase(), a + b);
    }
  }
  for (const [name, code] of [
    ['hong kong', 'HK'], ['macau', 'MO'], ['macao', 'MO'], ['usa', 'US'], ['uk', 'GB'], ['england', 'GB'], ['korea', 'KR'],
    ['turkey', 'TR'], ['uae', 'AE'], ['czech republic', 'CZ'],
  ] as const) COUNTRY_CODES.set(name, code);
}

export function countryCode(country: string) {
  const name = country.trim();
  return /^[A-Z]{2}$/.test(name) ? name : (COUNTRY_CODES.get(name.toLowerCase()) ?? name);
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', ndash: '–', mdash: '—', rsquo: '’' };
/** The text of a piece of HTML. */
function text(html: string | undefined) {
  return (html ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (all, dec, hex, name) =>
      dec || hex ? String.fromCodePoint(Math.min(parseInt(dec ?? hex, dec ? 10 : 16), 0x10ffff)) : (ENTITIES[String(name).toLowerCase()] ?? all))
    .replace(/\s+/g, ' ')
    .trim();
}

function isDay(day: string) {
  const at = Date.parse(`${day}T00:00:00Z`);
  // 31 February becomes 3 March: not a day.
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(at) && new Date(at).toISOString().startsWith(day);
}

function parseRow(row: string, month: string): WebConcert | null {
  const day = /<div class="cal">\s*<b>\s*(\d{1,2})\s*<\/b>/.exec(row)?.[1];
  const artist = text(/<h4[^>]*>([\s\S]*?)<\/h4>/.exec(row)?.[1]) || text(/\bdata-a="([^"]*)"/.exec(row)?.[1]);
  const d = day && month ? `${month}-${day.padStart(2, '0')}` : '';
  if (!artist || !isDay(d)) return null;
  const [tour, place] = (/<p[^>]*>([\s\S]*?)<\/p>/.exec(row)?.[1] ?? '').split(/<br\s*\/?>/i);
  const [city, ...venue] = text(place).replace(/^📍\s*/u, '').split(' · ');
  const country = text(/\bdata-k="([^"]*)"/.exec(row)?.[1]);
  return { d, a: artist, t: text(tour), c: city ?? '', v: venue.join(' · '), cc: countryCode(country) };
}

export function parseCalendarPage(html: string): CalendarPage {
  const json = /<script[^>]*data-kc-json[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (json) {
    const data = JSON.parse(json[1]!) as { concerts?: unknown };
    if (!Array.isArray(data.concerts)) throw new Error('Kpop calendar page: no concert list');
    const concerts = (data.concerts as WebConcert[]).filter((c) => typeof c?.a === 'string' && c.a.trim() !== '' && typeof c.d === 'string' && isDay(c.d));
    return { concerts, unreadable: data.concerts.length - concerts.length };
  }

  const concerts: WebConcert[] = [];
  let unreadable = 0;
  for (const section of html.split(/<section\b[^>]*\bdata-kc-month\b[^>]*>/).slice(1)) {
    const [, name, year] = /<h2[^>]*>\s*([a-z]+)\s+(\d{4})\s*<\/h2>/i.exec(section) ?? [];
    const index = MONTHS.indexOf((name ?? '').toLowerCase());
    const month = index < 0 ? '' : `${year}-${String(index + 1).padStart(2, '0')}`;
    for (const row of section.split('</section>')[0]!.split(/(?=<div class="cr")/).slice(1)) {
      const concert = parseRow(row, month);
      if (concert) concerts.push(concert);
      else unreadable++;
    }
  }
  if (concerts.length === 0) throw new Error(`Kpop calendar page: no concert data (${unreadable} unreadable rows)`);
  return { concerts, unreadable };
}
