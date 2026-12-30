import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';

import { pool } from './db';
import { runWorker } from './events';

/** Webhooks subscribed by the app are signed with its client secret. */
export function webhookSecret() {
  return process.env.SHOPIFY_WEBHOOK_SECRET || process.env.SHOPIFY_CLIENT_SECRET!;
}

function isFromShopify(rawBody: Buffer, hmacHeader?: string): boolean {
  if (!hmacHeader) return false;
  const expected = crypto
    .createHmac('sha256', webhookSecret())
    .update(rawBody)
    .digest('base64');
  const a = Buffer.from(expected);
  const b = Buffer.from(hmacHeader);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function webhookRoutes(app: FastifyInstance) {
  // Only in this part: keep the body as raw bytes
  app.addContentTypeParser('application/json', { parseAs: 'buffer' },
    (_req, body, done) => done(null, body));

  // Not from Shopify (no signature or topic header): refused before the body (up to 10 MB) is read.
  app.addHook('onRequest', async (req, reply) => {
    if (!req.headers['x-shopify-hmac-sha256'] || !req.headers['x-shopify-topic']) return reply.code(401).send();
  });

  // A product with many variants and images can pass Fastify's 1 MB default; a refused webhook is
  // retried by Shopify and the subscription eventually removed.
  app.post('/webhooks/shopify', { bodyLimit: 10 * 1024 * 1024 }, async (req, reply) => {
    const raw = req.body;
    const hmac = req.headers['x-shopify-hmac-sha256'] as string | undefined;

    // Not JSON (no body parsed): not a Shopify webhook either.
    if (!Buffer.isBuffer(raw) || !isFromShopify(raw, hmac)) {
      return reply.code(401).send();
    }

    const topic = req.headers['x-shopify-topic'] as string | undefined;
    const webhookId = req.headers['x-shopify-webhook-id'] as string | undefined;
    if (!topic || !webhookId) return reply.code(400).send();

    // Stored as jsonb straight from the raw text: big ids keep their exact value.
    // Shopify retries reuse the webhook id, so a duplicate is ignored.
    const { rowCount } = await pool.query(
      `INSERT INTO shopify_events (webhook_id, topic, payload, product_id)
       VALUES ($1, $2, $3::jsonb, CASE WHEN $2 LIKE 'products/%' THEN substring($3::jsonb->>'id' FROM '^[0-9]{1,18}$')::bigint END)
       ON CONFLICT (webhook_id) DO NOTHING`,
      [webhookId, topic, raw.toString('utf8')],
    );
    req.log.info({ topic, webhookId, duplicate: rowCount === 0 }, 'Shopify webhook received');

    // Shopify gives up after about 5 seconds ("No response from app"; 17 such on 24-26 Nov,
    // during a bulk product import). Leave a trace with the pool state to find the cause.
    if (reply.elapsedTime > 2000) {
      req.log.warn(
        { topic, ms: Math.round(reply.elapsedTime), pool: { total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount } },
        'Slow Shopify webhook answer',
      );
    }
    // Answer fast (Shopify waits about 5 seconds), process after.
    setImmediate(() => runWorker(app.log));
    return reply.code(200).send();
  });
}
