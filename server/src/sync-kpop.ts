import 'dotenv/config';
import Fastify from 'fastify';

import { pool } from './db';
import { KPOP_ENABLED, syncConcerts, syncKpopCatalog } from './kpop';
import { sendPending } from './push';

// Syncs the K-pop catalog and concerts now (the server does it every 30 min), then sends any alerts.
// Usage: npm run kpop-sync
async function main() {
  const log = Fastify({ logger: true }).log;
  if (!KPOP_ENABLED) {
    log.warn('K-pop features are off: set KPOP_ENABLED=1 to sync the K-pop collection and concerts');
    await pool.end();
    return;
  }
  await syncKpopCatalog(log);
  await syncConcerts(log).catch((err) => log.warn({ err: String(err) }, 'Concerts not synced (Shopify access needed)'));
  await sendPending(log);
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
