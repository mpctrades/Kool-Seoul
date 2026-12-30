import { pool } from './db';
import { KPOP_ENABLED } from './kpop-flag';
import { DEFAULT_TIMEZONE } from './preferences';

/**
 * Server health for an uptime checker (/health) and the staff portal. Each check has a limit;
 * /health answers 503 as soon as one is broken, so a monitor can alert the team.
 */
export const heartbeat = { workerOk: 0, workerError: null as string | null, kpopSyncOk: 0, kpopSyncError: null as string | null };

/** Tries of a Shopify webhook before it is given up (src/events.ts). */
export const MAX_EVENT_ATTEMPTS = 5;

const LIMITS = {
  workerStaleSeconds: 5 * 60, // the worker runs every 15 s
  kpopSyncStaleHours: 2, // every 30 min
  oldestPendingMinutes: 30, // not counting messages held on purpose (send_after) or waiting for the morning
  failedSendsLastHour: 20,
  failedEventsLastHour: 10,
  eventsGivenUpLastDay: 10,
};

export type Check = { name: string; ok: boolean; detail: string };

export async function healthChecks(): Promise<Check[]> {
  const checks: Check[] = [];
  try {
    await pool.query('SELECT 1');
    checks.push({ name: 'database', ok: true, detail: 'reachable' });
  } catch (err) {
    return [{ name: 'database', ok: false, detail: String(err) }];
  }

  const workerAge = heartbeat.workerOk ? (Date.now() - heartbeat.workerOk) / 1000 : Infinity;
  checks.push({
    name: 'worker',
    ok: workerAge < LIMITS.workerStaleSeconds,
    detail: heartbeat.workerOk ? `last run ${Math.round(workerAge)} s ago${heartbeat.workerError ? `, last error: ${heartbeat.workerError}` : ''}` : 'not run yet',
  });

  const syncAge = heartbeat.kpopSyncOk ? (Date.now() - heartbeat.kpopSyncOk) / 3600_000 : Infinity;
  // K-pop features are off unless KPOP_ENABLED=1: no catalog to watch.
  if (KPOP_ENABLED) checks.push({
    name: 'kpop catalog',
    // Just started: the first sync takes a moment.
    ok: syncAge < LIMITS.kpopSyncStaleHours || process.uptime() < 600,
    detail: heartbeat.kpopSyncOk ? `synced ${Math.round(syncAge * 60)} min ago${heartbeat.kpopSyncError ? `, last error: ${heartbeat.kpopSyncError}` : ''}` : 'not synced yet',
  });

  const { rows: [q] } = await pool.query(
    `SELECT count(*)::int AS pending,
       extract(epoch FROM now() - min(created_at) FILTER (WHERE send_after IS NULL OR send_after <= now() - interval '10 minutes'))::int AS stuck_seconds
     FROM notifications WHERE status = 'pending'`,
  );
  const { rows: [paused] } = await pool.query(`SELECT value FROM app_settings WHERE key = 'sending_paused'`);
  const stuckMin = q.stuck_seconds ? q.stuck_seconds / 60 : 0;
  // "Do not disturb" keeps messages pending at night on purpose: only a stuck queue counts.
  checks.push({
    name: 'send queue',
    ok: paused?.value === true || stuckMin < LIMITS.oldestPendingMinutes || (await nightForEveryone()),
    detail: `${q.pending} pending${stuckMin ? `, oldest ready one waiting ${Math.round(stuckMin)} min` : ''}${paused?.value === true ? ' (sending paused)' : ''}`,
  });

  const { rows: [f] } = await pool.query(
    `SELECT (SELECT count(*) FROM notifications WHERE status = 'failed' AND created_at > now() - interval '1 hour')::int AS sends,
            (SELECT count(*) FROM shopify_events WHERE last_error IS NOT NULL AND received_at > now() - interval '1 hour')::int AS events,
            (SELECT count(*) FROM shopify_events WHERE processed_at IS NULL AND attempts >= $1 AND received_at > now() - interval '1 day')::int AS gave_up,
            (SELECT max(received_at) FROM shopify_events) AS last_webhook`,
    [MAX_EVENT_ATTEMPTS],
  );
  checks.push({ name: 'push sending', ok: f.sends < LIMITS.failedSendsLastHour, detail: `${f.sends} failed in the last hour` });
  checks.push({
    name: 'shopify webhooks',
    ok: f.events < LIMITS.failedEventsLastHour && f.gave_up < LIMITS.eventsGivenUpLastDay,
    detail: `${f.events} failed in the last hour; ${f.gave_up} given up in the last day; last received ${f.last_webhook ? f.last_webhook.toISOString() : 'never'}`,
  });
  return checks;
}

/** True when every device with pending messages is in its quiet hours (22:00–08:00). */
async function nightForEveryone() {
  const { rows } = await pool.query(
    `SELECT bool_and(extract(hour FROM now() AT TIME ZONE COALESCE(d.timezone, $1)) >= 22
                  OR extract(hour FROM now() AT TIME ZONE COALESCE(d.timezone, $1)) < 8) AS night
     FROM notifications n JOIN devices d ON d.id = n.device_id WHERE n.status = 'pending'`,
    [DEFAULT_TIMEZONE],
  );
  return rows[0]?.night === true;
}
