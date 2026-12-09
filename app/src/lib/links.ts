/**
 * Where a link opens: inside the app's WebView, in another app, or in an in-app browser tab.
 * Pure rules (no React): the WebView screen asks decideLink() and does what it says.
 */
import { hostOf, isSiteHost, isWebUrl } from '@/lib/site';

// Links that should leave the app (social networks…): their own app opens.
const EXTERNAL_HOSTS = /(^|\.)(instagram|facebook|tiktok|youtube|whatsapp|twitter|x|pinterest|line)\.(com|me)$/;

// Shopify's own pages around the shop: customer account sign-in, checkout, Shop Pay.
const SHOPIFY_HOSTS = /(^|\.)(shopify\.com|shop\.app|shopifycdn\.com)$/;

// Google refuses sign-in inside an app's WebView ("This browser or app may not be secure").
const GOOGLE_SIGN_IN_HOST = 'accounts.google.com';

/** Pages that stay inside the app. Any other site opens in an in-app browser tab (with its real address bar). */
function staysInApp(host: string) {
  return isSiteHost(host) || SHOPIFY_HOSTS.test(host);
}

/** Checkout: payment providers (PayPal, Klarna, the bank's 3-D Secure page) must open in the same page. */
function isCheckout(url: string) {
  try {
    const u = new URL(url);
    return staysInApp(u.hostname) && /\/checkouts?\//.test(u.pathname);
  } catch {
    return false;
  }
}

/**
 * "Paying" mode: from a checkout on, every site stays in the page (payment and bank pages live on
 * unpredictable domains); back on the shop, normal rules again. Other pages keep the current mode.
 */
export function payingAfter(url: string, paying: boolean) {
  if (isCheckout(url)) return true;
  if (isSiteHost(hostOf(url))) return false;
  return paying;
}

export type IntentLink = { appUrl: string | null; fallback: string | null; store: string | null };

/**
 * Android intent link (bank 3-D Secure, PayPal/Klarna app switch):
 * intent://host/path#Intent;scheme=x;package=y;S.browser_fallback_url=…;end.
 * Opens the app; if it is not installed, the page's web fallback (in this page), else its Play Store page.
 */
function parseIntent(url: string): IntentLink | null {
  const m = /^intent:(\/\/[^#]*)#Intent;(.*);end;?$/i.exec(url);
  if (!m) return null;
  const extras = new Map<string, string>();
  for (const part of m[2].split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    try {
      extras.set(part.slice(0, eq), decodeURIComponent(part.slice(eq + 1)));
    } catch {
      // Malformed %-escape: ignore this extra.
    }
  }
  const scheme = extras.get('scheme');
  const fallback = extras.get('S.browser_fallback_url');
  const pkg = extras.get('package');
  return {
    appUrl: scheme ? `${scheme}:${m[1]}` : null,
    fallback: fallback && /^https:/.test(fallback) ? fallback : null,
    store: pkg && /^[\w.]+$/.test(pkg) ? `market://details?id=${pkg}` : null,
  };
}

export type LinkDecision =
  /** Load it in this WebView. */
  | { kind: 'load' }
  /** Do nothing. */
  | { kind: 'ignore' }
  /** Android intent: open the app, else its fallback. */
  | { kind: 'intent'; intent: IntentLink }
  /** Hand it to the phone (mailto:, tel:, social network apps, payment apps). */
  | { kind: 'system'; url: string }
  /** Another website: an in-app browser tab with its real address bar. */
  | { kind: 'browser'; url: string }
  /** Google sign-in, which Google blocks in apps: explain instead. */
  | { kind: 'google-sign-in' };

/** What to do with an address the page wants to open (`paying`: see payingAfter). */
export function decideLink(url: string, isTopFrame: boolean, paying: boolean): LinkDecision {
  // Blank and inline frames (payment fields): not links.
  if (/^(about|data|blob|javascript):/i.test(url)) return !isTopFrame || /^about:blank$/i.test(url) ? { kind: 'load' } : { kind: 'ignore' };
  if (/^intent:/i.test(url)) {
    const intent = parseIntent(url);
    return intent ? { kind: 'intent', intent } : { kind: 'ignore' };
  }
  if (!isWebUrl(url)) return { kind: 'system', url };
  const host = hostOf(url);
  if (!host) return { kind: 'ignore' };
  if (host === GOOGLE_SIGN_IN_HOST) return { kind: 'google-sign-in' };
  // Frames inside the page (videos, payment fields, 3-D Secure): the page decides.
  if (!isTopFrame || staysInApp(host) || paying) return { kind: 'load' };
  if (EXTERNAL_HOSTS.test(host)) return { kind: 'system', url };
  // Blog link, carrier, partner site…
  return { kind: 'browser', url };
}
