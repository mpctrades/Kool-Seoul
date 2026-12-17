import type { FastifyInstance } from 'fastify';

import { pool } from './db';

/** Where the order is, from its parcels: the furthest step any parcel reached. */
function stepOf(order: Record<string, any>, shipments: Record<string, any>[]) {
  if (order.cancelled_at) return 'cancelled';
  const statuses = shipments.map((s) => s.shipment_status);
  if (statuses.includes('delivered')) return 'delivered';
  if (statuses.includes('out_for_delivery')) return 'out_for_delivery';
  if (statuses.some((s) => s === 'failure' || s === 'attempted_delivery')) return 'problem';
  if (shipments.length > 0) return 'shipped';
  return 'confirmed';
}

function toOrder(o: Record<string, any>, shipments: Record<string, any>[]) {
  return {
    id: o.id,
    name: o.name,
    statusUrl: o.status_url,
    total: o.total,
    currency: o.currency,
    itemCount: o.item_count,
    firstTitle: o.first_title,
    image: o.image,
    createdAt: o.created_at,
    step: stepOf(o, shipments),
    shipments: shipments.map((s) => ({
      id: s.id,
      status: s.shipment_status,
      trackingCompany: s.tracking_company,
      trackingNumber: s.tracking_number,
      trackingUrl: s.tracking_url,
      shippedAt: s.created_at,
      updatedAt: s.updated_at,
    })),
  };
}

/** Order tracking screen. Registered inside apiRoutes (device check). */
export async function orderRoutes(app: FastifyInstance) {
  app.get('/api/orders', async (req) => {
    const { rows: orders } = await pool.query('SELECT * FROM orders WHERE device_id = $1 ORDER BY created_at DESC LIMIT 50', [req.deviceId]);
    const { rows: shipments } = await pool.query('SELECT * FROM shipments WHERE order_id = ANY($1) ORDER BY created_at', [orders.map((o) => o.id)]);
    return { orders: orders.map((o) => toOrder(o, shipments.filter((s) => s.order_id === o.id))) };
  });

  app.get<{ Params: { id: string } }>(
    '/api/orders/:id',
    { schema: { params: { type: 'object', properties: { id: { type: 'integer' } } } } },
    async (req, reply) => {
      const { rows } = await pool.query('SELECT * FROM orders WHERE id = $1 AND device_id = $2', [req.params.id, req.deviceId]);
      if (!rows[0]) return reply.code(404).send({ error: 'unknown order' });
      const { rows: shipments } = await pool.query('SELECT * FROM shipments WHERE order_id = $1 ORDER BY created_at', [rows[0].id]);
      return toOrder(rows[0], shipments);
    },
  );
}
