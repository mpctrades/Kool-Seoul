import { Platform } from 'react-native';

import { SHOPIFY_STORE_HOST, SITE_HOST, SITE_URL } from '@/constants/brand';
import { language } from '@/lib/i18n';

/** An http(s) address (not about:, data:, mailto:, a payment app…). */
export function isWebUrl(url: string) {
  return /^https?:/i.test(url);
}

/** The address's host, or '' when it is not a valid address. */
export function hostOf(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

export function isSiteHost(host: string) {
  return host === SITE_HOST || host.endsWith(`.${SITE_HOST}`) || host === SHOPIFY_STORE_HOST;
}

export function isSiteUrl(url: string) {
  return isSiteHost(hostOf(url));
}

/** "/ja/products/x" → "/products/x": the same page whatever the language. */
export function withoutLanguage(path: string) {
  return path.replace(/^\/ja(?=\/|$|\?)/, '') || '/';
}

/** "/collections/skincare" → the full address in the phone's language (/ja/… for Japanese). */
export function siteUrl(path: string): string {
  const u = new URL(path, SITE_URL);
  if (language === 'ja' && isSiteHost(u.hostname) && withoutLanguage(u.pathname) === u.pathname) {
    u.pathname = u.pathname === '/' ? '/ja' : `/ja${u.pathname}`;
  }
  return u.toString();
}

/** UTM tags on the first page of each screen, so the owner sees app visits and sales in analytics. */
function withAppUtm(url: string): string {
  const u = new URL(url);
  if (!u.searchParams.has('utm_source')) {
    u.searchParams.set('utm_source', 'app');
    u.searchParams.set('utm_medium', Platform.OS === 'ios' ? 'ios' : 'android');
  }
  return u.toString();
}

/** The first address of a screen showing `path`: in the phone's language, with the app's UTM tags. */
export function startUrl(path: string) {
  return withAppUtm(siteUrl(path));
}

/** The same page whatever the language prefix and query. */
export function pageKey(url: string) {
  try {
    const u = new URL(url);
    return `${u.hostname}${withoutLanguage(u.pathname).replace(/\/$/, '') || '/'}`;
  } catch {
    return url;
  }
}

/** The product a store page shows ("/ja/collections/x/products/y" → "y"), or null on any other page. */
export function productHandleOf(url: string): string | null {
  if (hostOf(url) !== SITE_HOST) return null;
  const handle = /^(?:\/collections\/[^/]+)?\/products\/([^/]+)\/?$/.exec(withoutLanguage(new URL(url).pathname))?.[1];
  // Shopify's handles outside plain letters (Korean, Japanese) are not followed by the wishlist alerts either.
  return handle && /^[a-z0-9][a-z0-9-]{0,254}$/i.test(handle) ? handle : null;
}

/**
 * A sign-in page: the shop's login redirect, Shopify's customer-account sign-in (account.koolseoul.com),
 * or the Shop app's sign-in. Seen on the Account tab, it may be out of date (signed in since on another tab).
 */
export function isSignInUrl(url: string) {
  try {
    const u = new URL(url);
    if (u.hostname === `account.${SITE_HOST}` || u.hostname === 'shopify.com') return /^(\/\d+)?\/authentication(\/|$)/.test(u.pathname);
    if (isSiteHost(u.hostname)) return /^\/customer_authentication\//.test(withoutLanguage(u.pathname));
    return /(^|\.)shop\.app$/.test(u.hostname);
  } catch {
    return false;
  }
}
