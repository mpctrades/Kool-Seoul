import 'dotenv/config';
import rateLimit from '@fastify/rate-limit';
import Fastify from 'fastify';
import { monitorEventLoopDelay } from 'node:perf_hooks';

import { adminRoutes, weakAdminPasswords } from './admin';
import { apiRoutes } from './api';
import { pool } from './db';
import { startWorker } from './events';
import { startKpopSync } from './kpop';
import { healthChecks } from './monitoring';
import { webhookRoutes } from './webhooks';

const env = process.env;
// SHOPIFY_STORE defaults to Kool Seoul's store (src/shopify.ts).
const missing = ['DATABASE_URL'].filter((k) => !env[k]);
if (!env.SHOPIFY_ADMIN_TOKEN && !(env.SHOPIFY_CLIENT_ID && env.SHOPIFY_CLIENT_SECRET)) {
  missing.push('SHOPIFY_CLIENT_ID + SHOPIFY_CLIENT_SECRET (or SHOPIFY_ADMIN_TOKEN)');
}
if (!env.SHOPIFY_WEBHOOK_SECRET && !env.SHOPIFY_CLIENT_SECRET) missing.push('SHOPIFY_WEBHOOK_SECRET');
if (missing.length > 0) {
  console.error(`Missing env: ${missing.join(', ')} (see .env.example)`);
  process.exit(1);
}
// The staff portal is on the public host: example or short passwords would let anyone message every customer.
const weak = weakAdminPasswords();
if (weak.length > 0 && env.NODE_ENV === 'production') {
  console.error(`ADMIN_USERS: change the password of ${weak.join(', ')} (at least 12 characters, not "change-me")`);
  process.exit(1);
}

/** Behind the Cloudflare Tunnel every request comes from the tunnel container: the visitor is in CF-Connecting-IP. */
function clientIp(req: { headers: Record<string, unknown>; ip: string }) {
  const cf = req.headers['cf-connecting-ip'];
  return typeof cf === 'string' ? cf : req.ip;
}

const app = Fastify({
  // No client IPs in the request logs (personal data); method, URL, status and timing stay.
  logger: { serializers: { req: (req) => ({ method: req.method, url: req.url.split('?')[0] }) } },
});

// 5xx: details go to the log, not to the caller (database or Shopify error text).
app.setErrorHandler((err: { statusCode?: number; message: string }, req, reply) => {
  const status = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
  if (status >= 500) {
    req.log.error({ err }, 'Request failed');
    return reply.code(status).send({ error: 'server error' });
  }
  return reply.code(status).send({ error: err.message });
});

// Per visitor IP (an install id is chosen by the caller, so a new one per request would get round a
// per-install limit): a script cannot burn the Shopify Admin API allowance or fill the devices table.
// Generous for the API (several phones can share a mobile carrier's IP); strict for the staff portal
// (password guessing).
app.register(rateLimit, {
  max: (req) => (req.url.startsWith('/admin') ? 20 : 600),
  timeWindow: '1 minute',
  keyGenerator: (req) => `${req.url.startsWith('/admin') ? 'admin' : 'ip'}:${clientIp(req)}`,
  allowList: (req) => req.url.startsWith('/webhooks/'), // signed by Shopify, and Shopify must never be refused
});

// Routes are registered after the rate limit so that it applies to them.
app.register(async (app) => {
  /** For an uptime monitor: 200 when everything works, 503 with the names of the broken checks otherwise. */
  app.get('/health', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (_req, reply) => {
    const checks = await healthChecks();
    const ok = checks.every((c) => c.ok);
    // Details (errors, queue sizes) are on the staff portal only.
    return reply.code(ok ? 200 : 503).send({ ok, failing: checks.filter((c) => !c.ok).map((c) => c.name) });
  });
});

app.register(webhookRoutes);
app.register(apiRoutes);
app.register(adminRoutes);

app.listen({ port: Number(process.env.PORT ?? 3000), host: '0.0.0.0' }).then(() => {
  const stop = startWorker(app.log);
  const stopKpop = startKpopSync(app.log);
  // A blocked event loop delays every answer, Shopify's webhooks too (they time out after
  // about 5 s): note any minute where the worst stall passed one second.
  const loopDelay = monitorEventLoopDelay({ resolution: 50 });
  loopDelay.enable();
  const loopTimer = setInterval(() => {
    const maxMs = loopDelay.max / 1e6;
    if (maxMs > 1000) app.log.warn({ maxMs: Math.round(maxMs) }, 'Event loop stalled');
    loopDelay.reset();
  }, 60_000);
  loopTimer.unref();
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, async () => {
      stopKpop();
      await stop();
      await app.close();
      await pool.end();
      process.exit(0);
    });
  }
});
