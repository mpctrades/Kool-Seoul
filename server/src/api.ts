import type { FastifyInstance, FastifyRequest } from 'fastify';

import { accountErasureRoutes, noteSignInForErasure } from './account-erasure';
import { saveCart, type CartSnapshot } from './carts';
import { appSecret, verifyCustomerLink } from './customer-link';
import { pool, transaction } from './db';
import { concertCity, kpopRoutes, UPCOMING } from './kpop-api';
import { CENTRE_FILTER, VISIBLE_IN_CENTRE } from './notification-centre';
import { orderRoutes } from './orders-api';
import { FAMILY_FOR_KIND, PREF_KEYS, prefsOf, type Kind, type Prefs } from './preferences';
import { deleteOrphanCustomer } from './retention';
import { BASE_LANGUAGE, LANGUAGES, lookupBarcode, type Language } from './shopify';

/**
 * App API. Each install sends its random id in the `x-install-id` header
 * (customer accounts come later, with the logged-in customer spike).
 */

const INSTALL_ID = /^[A-Za-z0-9-]{16,128}$/;

const alertsSchema = {
  type: 'object',
  properties: { backInStock: { type: 'boolean' }, priceDrop: { type: 'boolean' } },
  additionalProperties: false,
} as const;

// Same shape as WishlistItem in the app (prices in cents).
const itemSchema = {
  type: 'object',
  required: ['productId', 'variantId', 'handle', 'priceAdded', 'price', 'available', 'alerts'],
  properties: {
    productId: { type: 'integer' },
    variantId: { type: 'integer' },
    handle: { type: 'string', minLength: 1, maxLength: 255 },
    priceAdded: { type: 'integer', minimum: 0, maximum: 100_000_000 },
    price: { type: 'integer', minimum: 0, maximum: 100_000_000 },
    available: { type: 'boolean' },
    addedAt: { type: 'string', format: 'date-time' },
    alerts: { ...alertsSchema, required: ['backInStock', 'priceDrop'] },
    // Per-product settings: "tell me under $25" (cents) and the exact variant chosen.
    targetPrice: { type: ['integer', 'null'], minimum: 0, maximum: 100_000_000 },
    variantTitle: { type: ['string', 'null'], maxLength: 255 },
    vendor: { type: ['string', 'null'], maxLength: 255 },
  },
} as const;

type Alerts = { backInStock: boolean; priceDrop: boolean };
type ItemBody = {
  productId: number;
  variantId: number;
  handle: string;
  priceAdded: number;
  price: number;
  available: boolean;
  addedAt?: string;
  alerts: Alerts;
  targetPrice?: number | null;
  variantTitle?: string | null;
  vendor?: string | null;
};

// Zones PostgreSQL knows ("do not disturb" uses them in SQL). Intl also accepts names like "AET"
// that PostgreSQL rejects, which made every send fail.
let pgZones: Promise<Set<string>> | null = null;
async function isKnownTimezone(tz: string) {
  pgZones ??= pool.query<{ name: string }>('SELECT name FROM pg_timezone_names')
    .then(({ rows }) => new Set(rows.map((r) => r.name)))
    .catch((err) => { pgZones = null; throw err; });
  return (await pgZones).has(tz);
}

// Same barcode scanned again within the hour: answered without calling the Admin API.
const barcodeCache = new Map<string, { handle: string | null; at: number }>();
const BARCODE_CACHE_MS = 3600_000;

function installId(req: FastifyRequest) {
  const id = req.headers['x-install-id'];
  return typeof id === 'string' && INSTALL_ID.test(id) ? id : null;
}

function toItem(r: Record<string, any>) {
  return {
    productId: r.product_id,
    variantId: r.variant_id,
    handle: r.handle,
    priceAdded: r.price_added,
    price: r.last_price,
    available: r.last_available,
    addedAt: r.added_at,
    alerts: { backInStock: r.alert_back_in_stock, priceDrop: r.alert_price_drop },
    targetPrice: r.target_price,
    variantTitle: r.variant_title,
  };
}

export async function apiRoutes(app: FastifyInstance) {
  app.decorateRequest('deviceId', '');

  // Accept an empty body with a JSON content type (e.g. DELETE from a generic fetch helper).
  // Otherwise Fastify's own parser (it refuses __proto__ / constructor tricks).
  const jsonParser = app.getDefaultJsonParser('error', 'error');
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    if (body === '') return done(null, undefined);
    jsonParser(req, body as string, done);
  });

  // Every route except device registration needs a registered install.
  app.addHook('preHandler', async (req, reply) => {
    // Registration creates the device; every other route (deleting it included) needs a known one.
    if (req.routeOptions.url === '/api/device' && req.method === 'PUT') return;
    const id = installId(req);
    const { rows } = id ? await pool.query('SELECT id FROM devices WHERE install_id = $1', [id]) : { rows: [] };
    if (!rows[0]) return reply.code(401).send({ error: 'unknown device' });
    req.deviceId = rows[0].id;
  });

  app.register(kpopRoutes);
  app.register(orderRoutes);
  app.register(accountErasureRoutes);

  /** Called at launch and when the push token, the language or the logged-in customer changes. */
  app.put<{ Body: { platform: 'ios' | 'android'; language: string; pushToken?: string | null; timezone?: string; country?: string; customer?: { customerId: number | string; ts: number; sig: string } | null } }>(
    '/api/device',
    {
      schema: {
        body: {
          type: 'object',
          required: ['platform', 'language'],
          properties: {
            platform: { enum: ['ios', 'android'] },
            language: { enum: [...LANGUAGES] },
            pushToken: { type: ['string', 'null'], maxLength: 255 },
            timezone: { type: 'string', maxLength: 64 },
            country: { type: 'string', pattern: '^[A-Za-z]{2}$' },
            // Spike 1: the signed customer message from the store page (contract §1).
            customer: {
              type: ['object', 'null'],
              required: ['customerId', 'ts', 'sig'],
              properties: {
                customerId: { type: ['integer', 'string'], pattern: '^[0-9]{1,20}$', minimum: 1 },
                ts: { type: 'integer', minimum: 0 },
                sig: { type: 'string', pattern: '^[0-9a-f]{64}$' },
              },
              additionalProperties: false,
            },
          },
        },
      },
    },
    async (req, reply) => {
      const id = installId(req);
      if (!id) return reply.code(400).send({ error: 'missing or invalid x-install-id' });
      const { platform, language, pushToken } = req.body;
      // Unknown zone: keep the previous one (it is used in SQL by "do not disturb").
      const timezone = req.body.timezone && (await isKnownTimezone(req.body.timezone)) ? req.body.timezone : null;
      // Spike 1: only a verified signature links the device to a customer. Everything
      // else (no customer, null, bad signature, stale ts) leaves the device unlinked —
      // a registration without a logged-in customer unlinks (contract §1, rule 4).
      const customer = req.body.customer ?? null;
      const customerId = customer ? String(customer.customerId) : null;
      const linked = customer != null
        && verifyCustomerLink({ customerId: customerId!, ts: customer.ts, sig: customer.sig }, appSecret());
      if (customer && !linked) {
        req.log.warn('Customer link rejected (bad signature or stale ts) — device registered unlinked');
      }
      await pool.query(
        `INSERT INTO devices (install_id, platform, language, push_token, timezone, country) VALUES ($1, $2, $3, $4, $6, $7)
         ON CONFLICT (install_id) DO UPDATE SET platform = $2, language = $3,
           push_token = CASE WHEN $5 THEN EXCLUDED.push_token ELSE devices.push_token END,
           timezone = COALESCE($6, devices.timezone), country = COALESCE($7, devices.country), updated_at = now()`,
        [id, platform, language, pushToken ?? null, pushToken !== undefined, timezone, req.body.country?.toUpperCase() ?? null],
      );
      // Apple: promotional pushes only for customers who said yes. An iPhone that never chose has "New arrivals & deals"
      // off, whatever PROMOTIONS_DEFAULT says. Android is not touched.
      if (platform === 'ios') {
        await pool.query(
          `UPDATE devices SET alert_prefs = '{"promotions": false}'::jsonb || alert_prefs WHERE install_id = $1 AND NOT alert_prefs ? 'promotions'`,
          [id],
        );
      }
      // One phone, one row with its token: an older install id of the same phone (reinstall, lost
      // storage) must not get every push a second time.
      if (pushToken) {
        await pool.query('UPDATE devices SET push_token = NULL WHERE push_token = $1 AND install_id <> $2', [pushToken, id]);
      }
      if (linked) {
        await pool.query('INSERT INTO customers (id) VALUES ($1) ON CONFLICT (id) DO NOTHING', [customerId]);
        await pool.query('UPDATE devices SET customer_id = $2 WHERE install_id = $1', [id, customerId]);
      } else {
        await pool.query('UPDATE devices SET customer_id = NULL WHERE install_id = $1 AND customer_id IS NOT NULL', [id]);
      }
      await noteSignInForErasure(id, linked ? { customerId: customerId!, ts: customer!.ts } : null);
      return { ok: true };
    },
  );

  /**
   * "Delete my data": everything the server holds for this install goes (wishlist, follows, carts,
   * app orders, notification history, settings). Orders stay in Shopify, which keeps the shop's records.
   */
  app.delete('/api/device', async (req, reply) => {
    const { rows } = await pool.query<{ customer_id: string | null }>(
      'DELETE FROM devices WHERE id = $1 RETURNING customer_id',
      [req.deviceId],
    );
    // The shop customer id goes too, unless another of the customer's installs still uses it.
    await deleteOrphanCustomer(rows[0]?.customer_id ?? null);
    req.log.info('Install deleted its data');
    return reply.code(204).send();
  });

  app.get('/api/wishlist', async (req) => {
    const { rows } = await pool.query('SELECT * FROM wishlist_items WHERE device_id = $1 ORDER BY added_at DESC', [
      req.deviceId,
    ]);
    return { items: rows.map(toItem) };
  });

  /**
   * Full sync: the phone's list replaces the server's. Existing items keep the
   * server's last known price/stock so a pending alert is not lost.
   */
  app.put<{ Body: { items: ItemBody[] } }>(
    '/api/wishlist',
    {
      schema: {
        body: {
          type: 'object',
          required: ['items'],
          properties: { items: { type: 'array', maxItems: 500, items: itemSchema } },
        },
      },
    },
    async (req) => {
      const items = req.body.items;
      const rows = await transaction(async (client) => {
        // Per-variant key (contract §3): only the (product, variant) pairs the phone sent stay.
        await client.query(
          `DELETE FROM wishlist_items WHERE device_id = $1 AND NOT EXISTS (
             SELECT 1 FROM unnest($2::bigint[], $3::bigint[]) AS keep(product_id, variant_id)
             WHERE keep.product_id = wishlist_items.product_id AND keep.variant_id = wishlist_items.variant_id)`,
          [req.deviceId, items.map((i) => i.productId), items.map((i) => i.variantId)],
        );
        for (const i of items) {
          await client.query(
            `INSERT INTO wishlist_items AS w (device_id, product_id, variant_id, handle, price_added, last_price,
               last_available, alert_back_in_stock, alert_price_drop, added_at, target_price, variant_title, vendor)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, COALESCE($10::timestamptz, now()), $11, $12, $13)
             ON CONFLICT (device_id, product_id, variant_id) DO UPDATE SET handle = $4,
               alert_back_in_stock = $8, alert_price_drop = $9, target_price = $11,
               variant_title = COALESCE($12, w.variant_title), vendor = COALESCE($13, w.vendor),
               -- The server's last-told price/stock stay, so a pending alert is not lost.
               target_notified = w.target_notified AND w.target_price IS NOT DISTINCT FROM $11,
               updated_at = now()`,
            [req.deviceId, i.productId, i.variantId, i.handle, i.priceAdded, i.price, i.available,
              i.alerts.backInStock, i.alerts.priceDrop, i.addedAt ?? null, i.targetPrice ?? null, i.variantTitle ?? null, i.vendor ?? null],
          );
        }
        return (await client.query('SELECT * FROM wishlist_items WHERE device_id = $1 ORDER BY added_at DESC', [
          req.deviceId,
        ])).rows;
      });
      return { items: rows.map(toItem) };
    },
  );

  // Product-level on purpose (contract §3): with per-variant rows it changes every
  // variant of the product and returns the first one.
  app.patch<{ Params: { productId: string }; Body: Partial<Alerts> }>(
    '/api/wishlist/:productId/alerts',
    { schema: { params: { type: 'object', properties: { productId: { type: 'integer' } } }, body: alertsSchema } },
    async (req, reply) => {
      const { backInStock, priceDrop } = req.body;
      const { rows } = await pool.query(
        `UPDATE wishlist_items SET alert_back_in_stock = COALESCE($3, alert_back_in_stock),
           alert_price_drop = COALESCE($4, alert_price_drop), updated_at = now()
         WHERE device_id = $1 AND product_id = $2 RETURNING *`,
        [req.deviceId, req.params.productId, backInStock ?? null, priceDrop ?? null],
      );
      if (!rows[0]) return reply.code(404).send({ error: 'not in wishlist' });
      return toItem(rows[0]);
    },
  );

  app.delete<{ Params: { productId: string } }>(
    '/api/wishlist/:productId',
    { schema: { params: { type: 'object', properties: { productId: { type: 'integer' } } } } },
    async (req, reply) => {
      await pool.query('DELETE FROM wishlist_items WHERE device_id = $1 AND product_id = $2', [
        req.deviceId,
        req.params.productId,
      ]);
      return reply.code(204).send();
    },
  );

  /** Notification centre: everything created for this device, newest first. */
  app.get('/api/notifications', async (req) => {
    // Only what the centre may show (src/notification-centre.ts): order alerts of the signed-in account only.
    const { rows } = await pool.query(
      `SELECT n.id, n.kind, n.title, n.body, n.image, n.data, n.read_at, n.created_at
       FROM notifications n JOIN devices d ON d.id = n.device_id
       WHERE n.device_id = $1 AND ${VISIBLE_IN_CENTRE} ORDER BY n.created_at DESC LIMIT 100`,
      [req.deviceId],
    );
    return {
      filter: CENTRE_FILTER,
      notifications: rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        // A manual message belongs to the family it was sent in (K-pop news or deals).
        family: r.kind === 'manual' ? (r.data?.family === 'kpop' ? 'kpop' : 'deals') : FAMILY_FOR_KIND[r.kind as Kind],
        title: r.title,
        body: r.body,
        image: r.image,
        path: typeof r.data?.path === 'string' ? r.data.path : null,
        readAt: r.read_at,
        createdAt: r.created_at,
      })),
    };
  });

  /** Opened from the system tray or the notification centre: counted per send ("clicks"). */
  app.post<{ Params: { id: string } }>(
    '/api/notifications/:id/opened',
    { schema: { params: { type: 'object', properties: { id: { type: 'integer' } } } } },
    async (req, reply) => {
      await pool.query(
        `UPDATE notifications SET opened_at = COALESCE(opened_at, now()), read_at = COALESCE(read_at, now())
         WHERE id = $1 AND device_id = $2`,
        [req.params.id, req.deviceId],
      );
      return reply.code(204).send();
    },
  );

  /** Marks the given notifications read, or all of them when `ids` is left out. */
  app.post<{ Body: { ids?: number[] } | undefined }>(
    '/api/notifications/read',
    {
      schema: {
        body: {
          type: ['object', 'null'],
          properties: { ids: { type: 'array', maxItems: 500, items: { type: 'integer' } } },
          additionalProperties: false,
        },
      },
    },
    async (req, reply) => {
      const ids = req.body?.ids;
      // Same filter as the list: what the customer cannot see is not marked read either.
      await pool.query(
        `UPDATE notifications n SET read_at = now() FROM devices d
         WHERE d.id = n.device_id AND n.device_id = $1 AND n.read_at IS NULL AND ($2::bigint[] IS NULL OR n.id = ANY($2))
           AND ${VISIBLE_IN_CENTRE}`,
        [req.deviceId, ids ?? null],
      );
      return reply.code(204).send();
    },
  );

  /** Cart seen in the app's WebView (cart reminder). */
  app.put<{ Body: CartSnapshot }>(
    '/api/cart',
    {
      schema: {
        body: {
          type: 'object',
          required: ['token', 'itemCount', 'total'],
          properties: {
            token: { type: 'string', minLength: 16, maxLength: 255 },
            itemCount: { type: 'integer', minimum: 0, maximum: 10_000 },
            total: { type: 'integer', minimum: 0, maximum: 1_000_000_000 },
            firstTitle: { type: ['string', 'null'], maxLength: 255 },
            image: { type: ['string', 'null'], maxLength: 1000 },
          },
          additionalProperties: false,
        },
      },
    },
    async (req, reply) => {
      await saveCart(req.deviceId, req.body);
      return reply.code(204).send();
    },
  );

  /** Search by scan: product handle for a variant barcode (EAN/UPC), 404 when the store does not sell it. */
  app.get<{ Params: { code: string } }>(
    '/api/barcode/:code',
    { schema: { params: { type: 'object', properties: { code: { type: 'string', pattern: '^[0-9A-Za-z-]{4,32}$' } } } } },
    async (req, reply) => {
      const cached = barcodeCache.get(req.params.code);
      let handle: string | null;
      if (cached && Date.now() - cached.at < BARCODE_CACHE_MS) handle = cached.handle;
      else {
        handle = await lookupBarcode(req.params.code);
        if (barcodeCache.size > 5000) barcodeCache.clear();
        barcodeCache.set(req.params.code, { handle, at: Date.now() });
      }
      if (!handle) return reply.code(404).send({ error: 'not found' });
      return { handle };
    },
  );

  /**
   * Home screen widget: the order on its way (if any), the newest release of a followed group,
   * and the next concert of a followed group.
   */
  app.get('/api/widget', async (req) => {
    const order = await pool.query(
      `SELECT o.id, o.name, o.image,
         (SELECT shipment_status FROM shipments s WHERE s.order_id = o.id ORDER BY updated_at DESC LIMIT 1) AS shipment_status,
         EXISTS (SELECT 1 FROM shipments s WHERE s.order_id = o.id) AS shipped
       FROM orders o WHERE o.device_id = $1 AND o.cancelled_at IS NULL AND o.created_at > now() - interval '45 days'
         AND NOT EXISTS (SELECT 1 FROM shipments s WHERE s.order_id = o.id AND s.shipment_status = 'delivered' AND s.updated_at < now() - interval '2 days')
       ORDER BY o.created_at DESC LIMIT 1`,
      [req.deviceId],
    );
    const release = await pool.query(
      `SELECT p.handle, p.title, p.image, p.vendor, p.group_key,
         EXISTS (SELECT 1 FROM unnest(p.tags) t WHERE t ~* '^pre-?order$') AS preorder
       FROM kpop_products p JOIN kpop_follows f ON f.group_key = p.group_key AND f.device_id = $1
       WHERE p.available ORDER BY p.published_at DESC NULLS LAST LIMIT 1`,
      [req.deviceId],
    );
    const concert = await pool.query(
      `SELECT c.id, c.city, c.country, c.starts_at, c.group_key, c.artist,
         (SELECT vendor FROM kpop_products g WHERE g.group_key = c.group_key LIMIT 1) AS group_name
       FROM kpop_concerts c JOIN kpop_follows f ON f.group_key = c.group_key AND f.device_id = $1
       WHERE ${UPCOMING} ORDER BY c.starts_at LIMIT 1`,
      [req.deviceId],
    );
    const o = order.rows[0];
    const r = release.rows[0];
    const c = concert.rows[0];
    const language: Language = c
      ? ((await pool.query('SELECT language FROM devices WHERE id = $1', [req.deviceId])).rows[0]?.language ?? BASE_LANGUAGE)
      : BASE_LANGUAGE;
    return {
      order: o ? {
        id: o.id, name: o.name, image: o.image,
        step: o.shipment_status === 'delivered' ? 'delivered' : o.shipment_status === 'out_for_delivery' ? 'out_for_delivery' : o.shipped ? 'shipped' : 'confirmed',
      } : null,
      release: r ? { handle: r.handle, title: r.title, image: r.image, group: r.vendor, preorder: r.preorder } : null,
      concert: c ? { id: c.id, group: c.group_name ?? c.artist ?? c.group_key, city: concertCity(c.city, c.country, language), startsAt: c.starts_at } : null,
    };
  });

  app.get('/api/preferences', async (req) => {
    const { rows } = await pool.query('SELECT alert_prefs FROM devices WHERE id = $1', [req.deviceId]);
    return { prefs: prefsOf(rows[0]?.alert_prefs) };
  });

  /** Alert settings, one switch per family. Partial: only the given switches change. */
  app.put<{ Body: Partial<Prefs> }>(
    '/api/preferences',
    {
      schema: {
        body: {
          type: 'object',
          properties: Object.fromEntries(PREF_KEYS.map((k) => [k, { type: 'boolean' }])),
          additionalProperties: false,
        },
      },
    },
    async (req) => {
      const { rows } = await pool.query(
        'UPDATE devices SET alert_prefs = alert_prefs || $2::jsonb, updated_at = now() WHERE id = $1 RETURNING alert_prefs',
        [req.deviceId, JSON.stringify(req.body)],
      );
      return { prefs: prefsOf(rows[0]?.alert_prefs) };
    },
  );
}

declare module 'fastify' {
  interface FastifyRequest {
    deviceId: string;
  }
}
