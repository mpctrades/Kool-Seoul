import crypto from 'node:crypto';

import type { FastifyInstance } from 'fastify';

import { pool, transaction } from './db';
import { handleCustomerRedact } from './gdpr';
import { adminGraphql, hasAdminAccess } from './shopify';

/**
 * "Delete my account" in the iPhone app, without the shop's team (ACCOUNT_ERASURE=1; off = the app shows the website's
 * request form instead).
 *
 * Shopify deletes a customer outright only when they never ordered. For everyone it has the privacy erasure
 * (customerRequestDataErasure, scope write_customer_data_erasure): name, email, phone and addresses are erased, the
 * orders stay without them, for the accounts. Shopify waits 5 days, during which the shop can still cancel it.
 *
 * Identity: a phone left signed in is not enough. After the first tap the app signs the customer out and asks for a new
 * sign-in (code by email). The server goes on only when it saw, in this order: the request, the phone signed out, then
 * the same customer in a message signed by the store page and written after the sign-out.
 */
export const erasureOn = () => process.env.ACCOUNT_ERASURE === '1' && hasAdminAccess();

/** From the first tap to the last one. */
const VALID_MINUTES = 20;
const OPEN = `created_at > now() - make_interval(mins => ${VALID_MINUTES})`;

/** Each registration of a phone: signed out, or signed in with the time written in the signed message (seconds). */
export async function noteSignInForErasure(installId: string, customer: { customerId: string; ts: number } | null) {
  if (!erasureOn()) return;
  const mine = `device_id = (SELECT id FROM devices WHERE install_id = $1) AND ${OPEN}`;
  if (!customer) {
    await pool.query(`UPDATE account_erasures SET signed_out_at = now(), verified_at = NULL WHERE ${mine}`, [installId]);
    return;
  }
  // Another account: the request is over.
  await pool.query(`DELETE FROM account_erasures WHERE ${mine} AND customer_id <> $2`, [installId, customer.customerId]);
  await pool.query(
    `UPDATE account_erasures SET verified_at = now()
     WHERE ${mine} AND customer_id = $2 AND verified_at IS NULL AND signed_out_at IS NOT NULL AND to_timestamp($3) >= signed_out_at`,
    [installId, customer.customerId, customer.ts],
  );
}

/** Orders not sent yet, to warn before the end; null when Shopify did not say. */
async function openOrders(customerId: string): Promise<number | null> {
  try {
    const data = await adminGraphql<{ orders: { nodes: { displayFulfillmentStatus: string }[] } }>(
      `query OpenOrders($q: String!) { orders(first: 20, query: $q) { nodes { displayFulfillmentStatus } } }`,
      { q: `customer_id:${customerId} AND status:open` },
    );
    return data.orders.nodes.filter((o) => o.displayFulfillmentStatus !== 'FULFILLED').length;
  } catch {
    return null;
  }
}

/** Registered inside apiRoutes (device check). */
export async function accountErasureRoutes(app: FastifyInstance) {
  app.addHook('onRequest', async (_req, reply) => {
    if (!erasureOn()) return reply.code(404).send({ error: 'not available' });
  });

  /** Whether the app can offer it. */
  app.get('/api/account/erasure', async () => ({ available: true }));

  app.post('/api/account/erasure', async (req, reply) => {
    const { rows } = await pool.query<{ customer_id: string | null }>('SELECT customer_id FROM devices WHERE id = $1', [req.deviceId]);
    const customerId = rows[0]?.customer_id;
    if (!customerId) return reply.code(409).send({ error: 'not signed in' });
    const requestId = crypto.randomUUID();
    await pool.query(
      `INSERT INTO account_erasures (device_id, request_id, customer_id) VALUES ($1, $2, $3)
       ON CONFLICT (device_id) DO UPDATE SET request_id = $2, customer_id = $3, created_at = now(), signed_out_at = NULL, verified_at = NULL`,
      [req.deviceId, requestId, customerId],
    );
    return { requestId, openOrders: await openOrders(customerId) };
  });

  app.delete('/api/account/erasure', async (req, reply) => {
    await pool.query('DELETE FROM account_erasures WHERE device_id = $1', [req.deviceId]);
    return reply.code(204).send();
  });

  app.post<{ Body: { requestId: string } }>(
    '/api/account/erasure/confirm',
    {
      schema: {
        body: { type: 'object', required: ['requestId'], properties: { requestId: { type: 'string', format: 'uuid' } }, additionalProperties: false },
      },
    },
    async (req, reply) => {
      const result = await transaction(async (client) => {
        // Locked: two quick taps ask Shopify once.
        const { rows } = await client.query<{ customer_id: string }>(
          `SELECT e.customer_id FROM account_erasures e JOIN devices d ON d.id = e.device_id
           WHERE e.device_id = $1 AND e.request_id = $2 AND e.verified_at IS NOT NULL AND d.customer_id = e.customer_id AND e.${OPEN}
           FOR UPDATE OF e`,
          [req.deviceId, req.body.requestId],
        );
        const customerId = rows[0]?.customer_id;
        if (!customerId) return 'not verified' as const;
        const { customerRequestDataErasure: answer } = await adminGraphql<{
          customerRequestDataErasure: { customerId: string | null; userErrors: { message: string; code: string | null }[] };
        }>(
          `mutation EraseCustomer($customerId: ID!) {
            customerRequestDataErasure(customerId: $customerId) { customerId userErrors { message code } }
          }`,
          { customerId: `gid://shopify/Customer/${customerId}` },
        );
        if (answer.userErrors.length) throw new Error(`Shopify refused the erasure: ${answer.userErrors.map((e) => e.code ?? e.message).join(', ')}`);
        // The rest of what this server holds about the customer goes now; Shopify's own customers/redact comes days later.
        await handleCustomerRedact(client, { customer: { id: Number(customerId) } });
        await client.query('DELETE FROM account_erasures WHERE customer_id = $1', [customerId]);
        await client.query('INSERT INTO gdpr_requests (topic, customer_id, note) VALUES ($1, $2, $3)', [
          'app/account_erasure', customerId,
          'done: asked for in the iPhone app after a new sign-in; Shopify erases the customer in 5 days (can be cancelled there until then)',
        ]);
        return 'done' as const;
      }).catch((err) => {
        req.log.error({ err }, 'Account erasure failed');
        return 'failed' as const;
      });
      if (result === 'not verified') return reply.code(403).send({ error: 'sign in again first' });
      if (result === 'failed') return reply.code(502).send({ error: 'the shop did not take the request' });
      req.log.info('Account erasure asked for in the app');
      return { ok: true };
    },
  );
}
