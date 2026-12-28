import { useNavigation } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, type ReactNode } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SiteWebView, type SiteWebViewHandle } from '@/components/site-webview';
import { Brand } from '@/constants/brand';
import { isSignedIn } from '@/lib/account';
import { cartVersion } from '@/lib/cart';
import { wishlistVersion } from '@/lib/push-server';
import { isSignInUrl } from '@/lib/site';

type Props = {
  path: string;
  backToPathFirst?: boolean;
  /**
   * Fresh content when the tab opens, for pages other tabs change:
   *  - 'cart-changed': only if the cart changed since this tab last showed it (the site reports it);
   *  - 'always': each time (the site does not report changes, e.g. the wishlist).
   */
  /**
   * When to reload on coming back to the tab: 'cart-changed' (the cart changed elsewhere),
   * 'wishlist-changed' (the wishlist changed elsewhere, or the page is over 10 minutes old, for fresh prices).
   */
  refreshOnFocus?: 'cart-changed' | 'wishlist-changed';
  /** Native content above the page. */
  header?: ReactNode;
};

/** A tab showing one website page full-screen. Tapping the tab again brings back its first page. */
export function WebTab({ path, backToPathFirst = false, refreshOnFocus, header }: Props) {
  const webview = useRef<SiteWebViewHandle>(null);
  const navigation = useNavigation();
  // The cart and wishlist as this tab last showed them, and when it last loaded its page.
  const seenCart = useRef(cartVersion());
  const seenWishlist = useRef(wishlistVersion());
  const loadedAt = useRef(0);

  useEffect(() => {
    if (!loadedAt.current) loadedAt.current = Date.now();
    const focus = navigation.addListener('focus', () => {
      const page = webview.current;
      if (!page) return;
      const stale =
        (refreshOnFocus === 'cart-changed' && seenCart.current !== cartVersion()) ||
        (refreshOnFocus === 'wishlist-changed' && (seenWishlist.current !== wishlistVersion() || Date.now() - loadedAt.current > 10 * 60 * 1000));
      if (stale) {
        loadedAt.current = Date.now();
        page.reload();
      }
      // Still on a sign-in page shown earlier, but signed in since (on another tab): open this tab's page.
      // (Not while signed out: a half-done sign-in, waiting for the email code, stays as it is.)
      else if (isSignedIn() && isSignInUrl(page.url())) page.goTo(path);
    });
    // Changes made on this tab are already on screen.
    const blur = navigation.addListener('blur', () => {
      seenCart.current = cartVersion();
      seenWishlist.current = wishlistVersion();
    });
    // @ts-expect-error tabPress exists on tab navigators.
    const press = navigation.addListener('tabPress', () => {
      if (navigation.isFocused()) webview.current?.goTo(path);
    });
    return () => {
      focus();
      blur();
      press();
    };
  }, [navigation, path, refreshOnFocus]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: Brand.white }} edges={['top']}>
      <StatusBar style="dark" />
      {header}
      <SiteWebView ref={webview} path={path} backToPathFirst={backToPathFirst} />
    </SafeAreaView>
  );
}
