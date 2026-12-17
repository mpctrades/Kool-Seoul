import type { FastifyInstance } from 'fastify';

import { pool } from './db';
import { groupKey, titleIn } from './kpop';
import { BASE_LANGUAGE, type Language } from './shopify';

const PREORDER = `EXISTS (SELECT 1 FROM unnest(p.tags) t WHERE t ~* '^pre-?order$') OR p.title ~* 'pre-?order|予約'`;
const LIGHTSTICK = `p.title ~* 'light\\s*-?\\s*stick'`;

function toProduct(r: Record<string, any>, language: Language) {
  return { handle: r.handle, title: titleIn(r as { title: string; titles: Record<string, string> }, language), image: r.image, price: r.price, available: r.available, preorder: r.preorder };
}

/**
 * Usual city names in the app's other languages (the website calendar writes them in English).
 * A city missing here is shown as written on the website.
 */
const CITY_NAMES: Record<string, Partial<Record<Language, string>>> = {
  SEOUL: { ja: 'ソウル' },
  BUSAN: { ja: '釜山' },
  TOKYO: { ja: '東京' },
  OSAKA: { ja: '大阪' },
  NAGOYA: { ja: '名古屋' },
  FUKUOKA: { ja: '福岡' },
  SAPPORO: { ja: '札幌' },
  SAITAMA: { ja: 'さいたま' },
  YOKOHAMA: { ja: '横浜' },
  'NEW YORK': { ja: 'ニューヨーク' },
  'LOS ANGELES': { ja: 'ロサンゼルス' },
  LONDON: { ja: 'ロンドン' },
  PARIS: { ja: 'パリ' },
  BANGKOK: { ja: 'バンコク' },
  SINGAPORE: { ja: 'シンガポール' },
  TAIPEI: { ja: '台北' },
};

/** City in the app's language; no city yet (date announced, venue not): the country instead. */
export function concertCity(city: string, country: string, language: Language) {
  const name = city.trim();
  if (name) return language === BASE_LANGUAGE ? name : (CITY_NAMES[name.toUpperCase()]?.[language] ?? name);
  const code = country.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return country;
  try {
    return new Intl.DisplayNames([language], { type: 'region' }).of(code === 'UK' ? 'GB' : code) ?? country;
  } catch {
    return country;
  }
}

/** Shown until the end of its day: "tonight" is still upcoming at 6 pm (website concerts are stored at noon UTC). */
export const UPCOMING = `c.starts_at > now() - interval '12 hours'`;

function toConcert(r: Record<string, any>, language: Language) {
  return {
    id: r.id,
    group: { key: r.group_key, name: r.group_name ?? r.artist ?? r.group_key, inShop: r.group_name != null },
    title: r.title,
    city: concertCity(r.city, r.country, language),
    country: r.country,
    venue: r.venue,
    startsAt: r.starts_at,
    ticketUrl: r.ticket_url,
    lightstick: r.ls_handle ? { handle: r.ls_handle, title: r.ls_titles?.[language] || r.ls_title, image: r.ls_image, price: r.ls_price } : null,
  };
}

const CONCERT_SELECT = `
  SELECT c.*, (SELECT vendor FROM kpop_products g WHERE g.group_key = c.group_key LIMIT 1) AS group_name,
    ls.handle AS ls_handle, ls.title AS ls_title, ls.titles AS ls_titles, ls.image AS ls_image, ls.price AS ls_price
  FROM kpop_concerts c
  LEFT JOIN LATERAL (
    SELECT p.* FROM kpop_products p
    WHERE p.handle = c.lightstick_handle OR (c.lightstick_handle IS NULL AND p.group_key = c.group_key AND ${LIGHTSTICK})
    ORDER BY p.handle = c.lightstick_handle DESC, p.title ~* 'official' DESC, p.available DESC LIMIT 1
  ) ls ON true`;

/** The language the app shows (kept up to date by the phone): product names follow it. */
async function deviceLanguage(deviceId: string): Promise<Language> {
  const { rows } = await pool.query('SELECT language FROM devices WHERE id = $1', [deviceId]);
  return rows[0]?.language ?? BASE_LANGUAGE;
}

/** Followed groups, group pages and the concert calendar. Registered inside apiRoutes (device check). */
export async function kpopRoutes(app: FastifyInstance) {
  app.get('/api/kpop/groups', async (req) => {
    const { rows } = await pool.query(
      `SELECT p.group_key AS key, mode() WITHIN GROUP (ORDER BY p.vendor) AS name, count(*)::int AS products,
         (count(*) FILTER (WHERE ${PREORDER}))::int AS preorders,
         (array_agg(p.image ORDER BY p.published_at DESC NULLS LAST))[1] AS image,
         max(p.published_at) AS latest_at,
         bool_or(f.device_id IS NOT NULL) AS followed
       FROM kpop_products p
       LEFT JOIN kpop_follows f ON f.group_key = p.group_key AND f.device_id = $1
       GROUP BY p.group_key
       ORDER BY bool_or(f.device_id IS NOT NULL) DESC, max(p.published_at) DESC NULLS LAST`,
      [req.deviceId],
    );
    return {
      groups: rows.map((r) => ({
        key: r.key, name: r.name, image: r.image, products: r.products, preorders: r.preorders, latestAt: r.latest_at, followed: r.followed,
      })),
    };
  });

  app.get<{ Params: { key: string } }>('/api/kpop/groups/:key', async (req, reply) => {
    const key = groupKey(req.params.key); // also old keys ("SON TAE-JIN") saved by earlier app versions
    const { rows } = await pool.query(
      `SELECT p.*, (${PREORDER}) AS preorder FROM kpop_products p WHERE p.group_key = $1
       ORDER BY p.published_at DESC NULLS LAST`,
      [key],
    );
    if (rows.length === 0) return reply.code(404).send({ error: 'unknown group' });
    const followed = (await pool.query('SELECT 1 FROM kpop_follows WHERE device_id = $1 AND group_key = $2', [req.deviceId, key])).rowCount;
    const language = await deviceLanguage(req.deviceId);
    const product = (r: Record<string, any>) => toProduct(r, language);
    const concerts = await pool.query(`${CONCERT_SELECT} WHERE c.group_key = $1 AND ${UPCOMING} ORDER BY c.starts_at`, [key]);
    const lightstick = (r: Record<string, any>) => /light\s*-?\s*stick/i.test(r.title);
    return {
      key,
      name: rows[0].vendor,
      image: rows[0].image,
      followed: Boolean(followed),
      preorders: rows.filter((r) => r.preorder && r.available).slice(0, 20).map(product),
      latest: rows.filter((r) => !r.preorder && !lightstick(r)).slice(0, 20).map(product),
      lightsticks: rows.filter(lightstick).map(product),
      concerts: concerts.rows.map((r) => toConcert(r, language)),
    };
  });

  /** The phone's list of followed groups replaces the server's (the phone works offline). */
  app.put<{ Body: { groups: string[] } }>(
    '/api/kpop/follows',
    {
      schema: {
        body: {
          type: 'object',
          required: ['groups'],
          properties: { groups: { type: 'array', maxItems: 200, items: { type: 'string', minLength: 1, maxLength: 100 } } },
          additionalProperties: false,
        },
      },
    },
    async (req, reply) => {
      const keys = [...new Set(req.body.groups.map(groupKey))];
      await pool.query('DELETE FROM kpop_follows WHERE device_id = $1 AND NOT (group_key = ANY($2))', [req.deviceId, keys]);
      await pool.query(
        `INSERT INTO kpop_follows (device_id, group_key) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING`,
        [req.deviceId, keys],
      );
      return reply.code(204).send();
    },
  );

  /** Concert calendar: upcoming concerts of followed groups (all groups with ?all=1). */
  app.get<{ Querystring: { all?: string } }>('/api/kpop/concerts', async (req) => {
    const all = req.query.all === '1';
    const { rows } = await pool.query(
      `${CONCERT_SELECT} WHERE ${UPCOMING}
         AND ($2 OR c.group_key IN (SELECT group_key FROM kpop_follows WHERE device_id = $1))
       ORDER BY c.starts_at LIMIT 200`,
      [req.deviceId, all],
    );
    const language = await deviceLanguage(req.deviceId);
    return { concerts: rows.map((r) => toConcert(r, language)) };
  });
}
