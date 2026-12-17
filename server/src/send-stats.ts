import 'dotenv/config';

import { pool } from './db';

// Sends and opens per kind of notification over the last N days (default 30).
// Usage: npm run send-stats -- [days]
async function main() {
  const days = Number(process.argv[2] ?? 30);
  const { rows } = await pool.query(
    `SELECT kind,
       count(*)::int AS created,
       count(*) FILTER (WHERE status = 'sent')::int AS sent,
       count(*) FILTER (WHERE status = 'skipped')::int AS skipped,
       count(*) FILTER (WHERE status = 'failed')::int AS failed,
       count(opened_at)::int AS opened
     FROM sends WHERE created_at > now() - make_interval(days => $1)
     GROUP BY kind ORDER BY count(*) DESC`,
    [days],
  );
  console.log(`Last ${days} days`);
  console.table(rows.map((r) => ({ ...r, 'open rate': r.sent ? `${Math.round((r.opened / r.sent) * 100)}%` : '-' })));
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
