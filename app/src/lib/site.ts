import { Platform } from 'react-native';

import { SHOPIFY_STORE_HOST, SITE_HOST, SITE_URL } from '@/constants/brand';
import { language } from '@/lib/i18n';

export function isSiteHost(host: string) {
  return host === SITE_HOST || host.endsWith(`.${SITE_HOST}`) || host === SHOPIFY_STORE_HOST;
}

export function isSiteUrl(url: string) {
  try {
    return isSiteHost(new URL(url).hostname);
  } catch {
    return false;
  }
}

/** "/collections/skincare" → the full address in the phone's language (/ja/… for Japanese). */
export function siteUrl(path: string): string {
  const u = new URL(path, SITE_URL);
  if (language === 'ja' && isSiteHost(u.hostname) && !/^\/ja(\/|$)/.test(u.pathname)) {
    u.pathname = u.pathname === '/' ? '/ja' : `/ja${u.pathname}`;
  }
  return u.toString();
}

/** UTM tags on the first page of each screen, so the owner sees app visits and sales in analytics. */
export function withAppUtm(url: string): string {
  const u = new URL(url);
  if (!u.searchParams.has('utm_source')) {
    u.searchParams.set('utm_source', 'app');
    u.searchParams.set('utm_medium', Platform.OS === 'ios' ? 'ios' : 'android');
  }
  return u.toString();
}

/** The same page whatever the language prefix and query. */
export function pageKey(url: string) {
  try {
    const u = new URL(url);
    return `${u.hostname}${u.pathname.replace(/^\/ja(?=\/|$)/, '').replace(/\/$/, '') || '/'}`;
  } catch {
    return url;
  }
}

/**
 * A sign-in page: the shop's login redirect, Shopify's customer-account sign-in (account.koolseoul.com),
 * or the Shop app's sign-in. Seen on the Account tab, it may be out of date (signed in since on another tab).
 */
export function isSignInUrl(url: string) {
  try {
    const u = new URL(url);
    if (u.hostname === `account.${SITE_HOST}` || u.hostname === 'shopify.com') return /^(\/\d+)?\/authentication(\/|$)/.test(u.pathname);
    if (isSiteHost(u.hostname)) return /^(\/ja)?\/customer_authentication\//.test(u.pathname);
    return /(^|\.)shop\.app$/.test(u.hostname);
  } catch {
    return false;
  }
}
