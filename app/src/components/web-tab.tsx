import { useNavigation } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SiteWebView, type SiteWebViewHandle } from '@/components/site-webview';
import { Brand } from '@/constants/brand';
import { isSignedIn } from '@/lib/account';
import { cartVersion } from '@/lib/cart';
import { isSignInUrl } from '@/lib/site';

type Props = {
  path: string;
  backToPathFirst?: boolean;
  /**
   * Fresh content when the tab opens, for pages other tabs change:
   *  - 'cart-changed': only if the cart changed since this tab last showed it (the site reports it);
   *  - 'always': each time (the site does not report changes, e.g. the wishlist).
   */
  refreshOnFocus?: 'cart-changed' | 'always';
};

/** A tab showing one website page full-screen. Tapping the tab again brings back its first page. */
export function WebTab({ path, backToPathFirst = false, refreshOnFocus }: Props) {
  const webview = useRef<SiteWebViewHandle>(null);
  const navigation = useNavigation();
  // The cart as this tab last showed it.
  const seenCart = useRef(cartVersion());

  useEffect(() => {
    const focus = navigation.addListener('focus', () => {
      const page = webview.current;
      if (!page) return;
      if (refreshOnFocus === 'always' || (refreshOnFocus === 'cart-changed' && seenCart.current !== cartVersion())) page.reload();
      // Still on a sign-in page shown earlier, but signed in since (on another tab): open this tab's page.
      // (Not while signed out: a half-done sign-in, waiting for the email code, stays as it is.)
      else if (isSignedIn() && isSignInUrl(page.url())) page.goTo(path);
    });
    // Changes made on this tab are already on screen.
    const blur = navigation.addListener('blur', () => {
      seenCart.current = cartVersion();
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
      <SiteWebView ref={webview} path={path} backToPathFirst={backToPathFirst} />
    </SafeAreaView>
  );
}
