import crypto from 'node:crypto';

/**
 * The signed customer message the store page gives the app: the theme (Liquid, rendered by Shopify)
 * computes sig with its hmac_sha256 filter and a secret kept in a theme setting. The app carries it
 * unchanged in PUT /api/device; only this server verifies it.
 */
export type CustomerLink = { customerId: string; ts: number; sig: string };

/**
 * The secret shared with the theme (theme setting holding the same value). APP_SECRET is the name to use;
 * MPC_APP_SECRET (the sister shop's name) still works.
 */
export function appSecret() {
  return process.env.APP_SECRET || process.env.MPC_APP_SECRET || '';
}

/** Shopify may cache rendered pages for a while; the app re-receives a fresh message on every page load. */
export const MAX_AGE_S = 24 * 60 * 60;
/** Allowed clock drift into the future. */
export const MAX_FUTURE_S = 5 * 60;

/**
 * True only when sig = HMAC_SHA256(secret, "<customerId>:<ts>") — lowercase hex,
 * what the theme's hmac_sha256 filter outputs — and ts (epoch seconds) is neither
 * older than 24 h nor more than 5 min in the future. Timing-safe compare.
 */
export function verifyCustomerLink(
  link: CustomerLink,
  secret: string,
  nowS = Math.floor(Date.now() / 1000),
): boolean {
  if (!secret) return false;
  if (!/^[0-9]{1,20}$/.test(link.customerId)) return false;
  if (!Number.isInteger(link.ts) || link.ts < nowS - MAX_AGE_S || link.ts > nowS + MAX_FUTURE_S) return false;
  if (typeof link.sig !== 'string') return false;
  const expected = crypto.createHmac('sha256', secret).update(`${link.customerId}:${link.ts}`).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(link.sig);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
