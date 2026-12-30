import { Expo, type ExpoPushMessage } from 'expo-server-sdk';
import type { FastifyBaseLogger } from 'fastify';

import { LOCKS, pool, withLock } from './db';
import { decide, isRestock, nextMorning, RESTOCK_GROUP_MINUTES, startOfLocalDay, STORE_NEWS, STORE_NEWS_EVERY_UPDATE, type SendKind } from './ground-rules';
import { groupedRestockMessage } from './messages';
import { NOT_SIGNED_IN, ORDER_KINDS, VISIBLE_IN_CENTRE } from './notification-centre';
import { DEFAULT_PREFS, DEFAULT_TIMEZONE, QUIET_HOURS } from './preferences';
import { fetchStoreProduct, type Language } from './shopify';

const expo = new Expo({ accessToken: process.env.EXPO_ACCESS_TOKEN || undefined });

// PUSH_DRY_RUN=1: log instead of calling Expo (local tests).
const dryRun = process.env.PUSH_DRY_RUN === '1';

type Pending = {
  id: number;
  device_id: string;
  kind: SendKind;
  product_id: number | null;
  title: string;
  body: string;
  image: string | null;
  data: Record<string, unknown>;
  created_at: Date;
  push_token: string | null;
  language: Language;
  timezone: string | null;
  platform: 'ios' | 'android';
  /** Order alerts: the order's account is the one signed in on the phone. */
  account_signed_in: boolean;
  /** The phone registered moments ago without an account: the app says who is signed in once a store page has loaded. */
  account_unsure: boolean;
};

/** Android channel created by the app (src/lib/push.ts): high importance, shown on the lock screen. */
export const ANDROID_CHANNEL = 'alerts';

async function skip(ids: number[], reason: string) {
  if (ids.length > 0) await pool.query(`UPDATE notifications SET status = 'skipped', error = $2 WHERE id = ANY($1)`, [ids, reason]);
}

async function hold(ids: number[], until: Date) {
  if (ids.length > 0) await pool.query('UPDATE notifications SET send_after = $2 WHERE id = ANY($1)', [ids, until]);
}

export async function sendingPaused() {
  const { rows } = await pool.query(`SELECT value FROM app_settings WHERE key = 'sending_paused'`);
  return rows[0]?.value === true;
}

/**
 * The ground rules before anything leaves (src/ground-rules.ts): master switch, "do not disturb",
 * product bought since, restocks grouped within the hour, daily cap with priorities, weekly promotion.
 * Returns what may be sent now; the rest stays pending (held until later) or is skipped with its reason.
 */
async function filterPending(rows: Pending[]): Promise<Pending[]> {
  // Later wave of a small restock: only if the variant is still for sale now.
  const out = new Set<number>();
  // One request per product, not per row: a popular restock has hundreds of rows for the same handle.
  const products = new Map<string, Promise<Awaited<ReturnType<typeof fetchStoreProduct>> | undefined>>();
  for (const r of rows.filter((r) => r.data.recheck)) {
    const { handle, variantId } = r.data.recheck as { handle: string; variantId: number };
    if (!products.has(handle)) products.set(handle, fetchStoreProduct(handle).catch(() => undefined));
    const product = await products.get(handle)!;
    if (product === undefined) { out.add(r.id); continue; } // shop unreachable: decide at the next run
    if (!product?.variants.find((v) => v.id === variantId)?.available) {
      await skip([r.id], 'sold out again before this wave');
      out.add(r.id);
    }
  }

  // No duplicates: a product bought since is no longer talked about.
  const { rows: bought } = await pool.query<{ id: number }>(
    `SELECT n.id FROM notifications n
     WHERE n.id = ANY($1) AND n.product_id IS NOT NULL AND n.kind NOT IN ('order_update', 'preorder_shipped')
       AND EXISTS (SELECT 1 FROM orders o WHERE o.device_id = n.device_id AND n.product_id = ANY(o.product_ids))`,
    [rows.map((r) => r.id)],
  );
  await skip(bought.map((b) => b.id), 'product bought since');
  for (const b of bought) out.add(b.id);

  const noToken = rows.filter((r) => !out.has(r.id) && !Expo.isExpoPushToken(r.push_token));
  await skip(noToken.map((r) => r.id), 'no push token');
  for (const r of noToken) out.add(r.id);

  // Order alerts belong to the account that placed the order: never pushed to a phone where someone else, or nobody,
  // is signed in. Guest orders have no account, so no push. Every launch registers the phone without an account
  // until a store page has loaded: the alert waits for that (stays pending) rather than being lost.
  const orders = rows.filter((r) => !out.has(r.id) && (ORDER_KINDS as readonly string[]).includes(r.kind) && !r.account_signed_in);
  await skip(orders.filter((r) => !r.account_unsure).map((r) => r.id), NOT_SIGNED_IN);
  for (const r of orders) out.add(r.id);

  // Time-limited messages (last day of a pre-order): never delivered after their deadline.
  const expired = rows.filter((r) => !out.has(r.id) && r.data.expiresAt && Date.parse(r.data.expiresAt as string) <= Date.now());
  await skip(expired.map((r) => r.id), 'deadline passed');
  for (const r of expired) out.add(r.id);

  const sendable: Pending[] = [];
  const byDevice = new Map<string, Pending[]>();
  for (const r of rows.filter((r) => !out.has(r.id))) byDevice.set(r.device_id, [...(byDevice.get(r.device_id) ?? []), r]);

  for (const [deviceId, all] of byDevice) {
    const timezone = all[0]!.timezone ?? DEFAULT_TIMEZONE;
    let list = all;

    // Grouping: restocks within the hour make one message. The first goes at once; any that
    // follow wait for the end of that hour and are told together.
    const restocks = list.filter((r) => isRestock(r.kind));
    if (restocks.length > 0) {
      const { rows: [last] } = await pool.query(
        `SELECT max(sent_at) AS at FROM notifications WHERE device_id = $1 AND status = 'sent'
           AND kind IN ('back_in_stock', 'preorder_arrived') AND sent_at > now() - make_interval(mins => $2)`,
        [deviceId, RESTOCK_GROUP_MINUTES],
      );
      if (last?.at) {
        await hold(restocks.map((r) => r.id), new Date(last.at.getTime() + RESTOCK_GROUP_MINUTES * 60_000));
        list = list.filter((r) => !isRestock(r.kind));
      } else if (restocks.length > 1) {
        const [carrier, ...others] = restocks.sort((a, b) => a.created_at.getTime() - b.created_at.getTime());
        const { title, body } = groupedRestockMessage(restocks.length, carrier!.language);
        const data = { ...carrier!.data, type: 'back_in_stock_group', path: 'app:/wishlist', grouped: restocks.map((r) => r.id) };
        await pool.query(
          `UPDATE notifications SET title = $2, body = $3, data = $4,
             reason = COALESCE(reason, '{}') || jsonb_build_object('grouped', $5::bigint[]) WHERE id = $1`,
          [carrier!.id, title, body, data, restocks.map((r) => r.id)],
        );
        await pool.query(`UPDATE notifications SET status = 'grouped', grouped_into = $2 WHERE id = ANY($1)`, [others.map((o) => o.id), carrier!.id]);
        Object.assign(carrier!, { title, body, data });
        list = list.filter((r) => !others.includes(r));
      }
    }

    // Daily cap (customer's day) and one promotion a week, highest priority first.
    const { rows: [history] } = await pool.query(
      // Website news told outside the caps does not use them up either.
      `SELECT count(*) FILTER (WHERE sent_at >= $2 AND kind NOT IN ('order_update', 'preorder_shipped') AND NOT (kind = ANY($3::text[])))::int AS today,
              count(*) FILTER (WHERE (kind IN ('promotion', 'brand_promotion') OR (kind = 'manual' AND data->>'family' = 'deals')
                OR kind = ANY($4::text[])) AND NOT (kind = ANY($3::text[])))::int AS promos,
              count(*) FILTER (WHERE sent_at >= $2 AND kind = ANY($4::text[]))::int AS news
       FROM notifications WHERE device_id = $1 AND status = 'sent' AND sent_at > now() - interval '7 days'`,
      [deviceId, startOfLocalDay(timezone), STORE_NEWS_EVERY_UPDATE ? STORE_NEWS : [], STORE_NEWS],
    );
    const decisions = decide(
      list.map((r) => ({ id: r.id, kind: r.kind, family: r.data.family as string | undefined, createdAt: r.created_at })),
      { commercialToday: history.today, promotionsThisWeek: history.promos, newsToday: history.news },
    );
    // Held until tomorrow morning, unless that is after the message's deadline: then it is dropped.
    const morning = nextMorning(timezone);
    const deferred = list.filter((r) => decisions.some((d) => d.id === r.id && d.action === 'defer'));
    const tooLate = deferred.filter((r) => r.data.expiresAt && Date.parse(r.data.expiresAt as string) <= morning.getTime());
    await skip(tooLate.map((r) => r.id), 'cap: would arrive after the deadline');
    await hold(deferred.filter((r) => !tooLate.includes(r)).map((r) => r.id), morning);
    for (const d of decisions) if (d.action === 'skip') await skip([d.id], d.reason);
    const go = new Set(decisions.filter((d) => d.action === 'send').map((d) => d.id));
    sendable.push(...list.filter((r) => go.has(r.id)));
  }
  return sendable;
}

/** Expo request failures before a message is given up; retried after 1, 2, 4, 8 minutes. */
const MAX_SEND_ATTEMPTS = 5;

/**
 * Sends queued notifications through the ground rules and records the result in the send log.
 * One sender at a time, across processes (npm scripts call it too): a message is never sent twice.
 */
export async function sendPending(log: FastifyBaseLogger) {
  await withLock(LOCKS.sendPending, () => sendPendingNow(log));
}

/** iPhones: the number on the app's icon, unread alerts in the notification centre (the app corrects it when opened). */
async function badges(deviceIds: string[]) {
  const { rows } = await pool.query<{ device_id: string; unread: number }>(
    `SELECT n.device_id, least(count(*), 100)::int AS unread FROM notifications n JOIN devices d ON d.id = n.device_id
     WHERE d.platform = 'ios' AND d.id = ANY($1) AND n.read_at IS NULL AND ${VISIBLE_IN_CENTRE} GROUP BY 1`,
    [deviceIds],
  );
  return new Map(rows.map((r) => [r.device_id, r.unread]));
}

async function sendPendingNow(log: FastifyBaseLogger) {
  // Master switch (staff portal): nothing leaves; messages wait (commercial ones expire after 48 h).
  if (await sendingPaused()) return;
  const { rows } = await pool.query<Pending>(
    `SELECT n.id, n.device_id, n.kind, n.product_id, n.title, n.body, n.image, n.data, n.created_at,
       d.push_token, d.language, d.timezone, d.platform,
       COALESCE(n.customer_id = d.customer_id, false) AS account_signed_in,
       (n.customer_id IS NOT NULL AND d.customer_id IS NULL AND d.updated_at > now() - interval '5 minutes') AS account_unsure
     FROM notifications n JOIN devices d ON d.id = n.device_id
     WHERE n.status = 'pending' AND (n.send_after IS NULL OR n.send_after <= now()) AND NOT (
       COALESCE((d.alert_prefs->>'quietHours')::boolean, $1)
       AND (extract(hour FROM now() AT TIME ZONE COALESCE(d.timezone, $2)) >= $3
         OR extract(hour FROM now() AT TIME ZONE COALESCE(d.timezone, $2)) < $4))
     ORDER BY n.id LIMIT 500`,
    [DEFAULT_PREFS.quietHours, DEFAULT_TIMEZONE, QUIET_HOURS.from, QUIET_HOURS.to],
  );
  if (rows.length === 0) return;
  const toSend = await filterPending(rows);
  if (toSend.length === 0) return;
  const unread = await badges([...new Set(toSend.map((r) => r.device_id))]);
  const messages: Outgoing[] = toSend.map((r) => ({
    notificationId: r.id,
    to: r.push_token!,
    title: r.title,
    body: r.body,
    // The id lets the app mark it read in the notification centre when tapped.
    data: { ...r.data, notificationId: r.id },
    sound: 'default',
    channelId: ANDROID_CHANNEL,
    // Delivered at once even when the phone is locked and idle (Android "normal" priority can wait for Doze).
    priority: 'high',
    // iPhone only: Android messages stay as they were.
    ...(unread.has(r.device_id) && { badge: unread.get(r.device_id) }),
    // Product picture. iPhone: the app's extension fetches it (app/plugins/notification-images), which mutableContent starts.
    ...(r.image && { richContent: { image: r.image } }),
    ...(r.image && r.platform === 'ios' && { mutableContent: true }),
  }));

  for (const chunk of expo.chunkPushNotifications(messages) as typeof messages[]) {
    if (dryRun) {
      for (const m of chunk) log.info({ to: m.to, title: m.title, body: m.body, image: m.richContent?.image, mutable: m.mutableContent, badge: m.badge }, 'Push (dry run)');
      await pool.query(`UPDATE notifications SET status = 'sent', sent_at = now() WHERE id = ANY($1)`, [
        chunk.map((m) => m.notificationId),
      ]);
      continue;
    }

    await sendChunk(chunk, log);
  }
}

type Outgoing = ExpoPushMessage & { notificationId: number; to: string };

async function sendChunk(chunk: Outgoing[], log: FastifyBaseLogger) {
  let tickets;
  try {
    tickets = await expo.sendPushNotificationsAsync(chunk.map(({ notificationId: _, ...m }) => m));
  } catch (err) {
    // Tokens of several Expo projects in one request (a build with another project id): Expo refuses
    // the whole request, so each message goes alone and only the foreign tokens keep failing.
    if ((err as { code?: string }).code === 'PUSH_TOO_MANY_EXPERIENCE_IDS' && chunk.length > 1) {
      for (const m of chunk) await sendChunk([m], log);
      return;
    }
    // Expo unreachable or the request refused: retried later with a growing delay, then given up,
    // so one bad message never blocks the ones queued after it.
    log.error({ err, count: chunk.length }, 'Expo push request failed');
    await pool.query(
      `UPDATE notifications SET attempts = attempts + 1, error = $2,
         status = CASE WHEN attempts + 1 >= $3 THEN 'failed' ELSE status END,
         send_after = now() + interval '1 minute' * power(2, attempts) WHERE id = ANY($1)`,
      [chunk.map((m) => m.notificationId), String(err).slice(0, 500), MAX_SEND_ATTEMPTS],
    );
    return;
  }

  for (const [i, ticket] of tickets.entries()) {
    const message = chunk[i]!;
    if (ticket.status === 'ok') {
      await pool.query(`UPDATE notifications SET status = 'sent', ticket_id = $2, sent_at = now(), sent_token = $3 WHERE id = $1`, [
        message.notificationId,
        ticket.id,
        message.to,
      ]);
      continue;
    }
    await pool.query(`UPDATE notifications SET status = 'failed', error = $2 WHERE id = $1`, [
      message.notificationId,
      ticket.details?.error ?? ticket.message,
    ]);
    if (ticket.details?.error === 'DeviceNotRegistered') await forgetToken(message.to);
  }
}

/** App uninstalled or token revoked: stop using it (updated_at is left alone: it dates the last launch). */
async function forgetToken(token: string) {
  await pool.query('UPDATE devices SET push_token = NULL WHERE push_token = $1', [token]);
}

let lastReceiptCheck = 0;

/**
 * Expo receipts, 15 min to 24 h after sending: whether Google/Apple accepted the message. On Android an
 * uninstalled app mostly shows up here (DeviceNotRegistered), not in the ticket.
 */
export async function checkReceipts(log: FastifyBaseLogger) {
  if (dryRun || Date.now() - lastReceiptCheck < 10 * 60_000) return;
  lastReceiptCheck = Date.now();
  // The token the message went to (not the device's current one: the phone may have a new token since).
  const { rows } = await pool.query<{ id: number; ticket_id: string; push_token: string | null }>(
    `SELECT n.id, n.ticket_id, n.sent_token AS push_token FROM notifications n
     WHERE n.status = 'sent' AND n.ticket_id IS NOT NULL AND n.receipt_checked_at IS NULL
       AND n.sent_at BETWEEN now() - interval '24 hours' AND now() - interval '15 minutes'
     ORDER BY n.sent_at LIMIT 3000`,
  );
  const byTicket = new Map(rows.map((r) => [r.ticket_id, r]));
  for (const ids of expo.chunkPushNotificationReceiptIds([...byTicket.keys()])) {
    let receipts;
    try {
      receipts = await expo.getPushNotificationReceiptsAsync(ids);
    } catch (err) {
      log.error({ err }, 'Expo receipts request failed');
      return; // next check
    }
    for (const ticketId of ids) {
      const row = byTicket.get(ticketId)!;
      const receipt = receipts[ticketId];
      if (receipt?.status === 'error') {
        const error = receipt.details?.error ?? receipt.message;
        await pool.query(`UPDATE notifications SET status = 'failed', error = $2, receipt_checked_at = now() WHERE id = $1`, [row.id, error]);
        if (receipt.details?.error === 'DeviceNotRegistered' && row.push_token) await forgetToken(row.push_token);
        // Wrong FCM key or APNs certificate: nothing reaches anyone, the team must know.
        if (receipt.details?.error === 'InvalidCredentials') log.error({ notificationId: row.id }, 'Push credentials rejected by Google/Apple');
      } else {
        // "ok", or no receipt left (older than Expo keeps them): nothing more to learn.
        await pool.query('UPDATE notifications SET receipt_checked_at = now() WHERE id = $1', [row.id]);
      }
    }
  }
}
