import { Platform } from 'react-native';

import { isSiteUrl, isWebUrl, withoutLanguage } from '@/lib/site';

// Website pages that are a tab in the app.
const TABS: Record<string, string> = {
  '/': '/',
  '/cart': '/cart',
  '/pages/wishlist': '/wishlist',
  '/pages/my-account': '/account',
};

/**
 * iPhone: a koolseoul.com link tapped in another app (universal link) opens its tab, or the page on its own screen.
 * Other addresses, and Android, are left as they are.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    if (Platform.OS !== 'ios' || !isWebUrl(path) || !isSiteUrl(path)) return path;
    const url = new URL(path);
    // Google's click id: only noise in the shop's statistics.
    url.searchParams.delete('srsltid');
    const tab = TABS[withoutLanguage(url.pathname).replace(/\/$/, '') || '/'];
    return tab ?? `/web?path=${encodeURIComponent(url.pathname + url.search)}`;
  } catch {
    return path;
  }
}
