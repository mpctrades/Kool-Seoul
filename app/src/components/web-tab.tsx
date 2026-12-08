import { useNavigation } from 'expo-router';
import { useEffect, useRef } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SiteWebView, type SiteWebViewHandle } from '@/components/site-webview';
import { Brand } from '@/constants/brand';
import { isSignedIn } from '@/lib/account';
import { isSignInUrl } from '@/lib/site';

/** A tab showing one website page full-screen. Tapping the tab again brings back its first page. */
export function WebTab({ path, backToPathFirst = false }: { path: string; backToPathFirst?: boolean }) {
  const webview = useRef<SiteWebViewHandle>(null);
  const navigation = useNavigation();

  useEffect(() => {
    // Cart and account change on other tabs: show them fresh each time the tab opens.
    const focus = navigation.addListener('focus', () => {
      if (path === '/cart' || path.startsWith('/pages/wishlist')) webview.current?.reload();
      // Still on a sign-in page shown earlier, but signed in since (on another tab): open the account page.
      // (Not while signed out: a half-done sign-in, waiting for the email code, stays as it is.)
      else if (isSignedIn() && isSignInUrl(webview.current?.url() ?? '')) webview.current?.goTo(path);
    });
    // @ts-expect-error tabPress exists on tab navigators.
    const press = navigation.addListener('tabPress', () => {
      if (navigation.isFocused()) webview.current?.goTo(path);
    });
    return () => {
      focus();
      press();
    };
  }, [navigation, path]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: Brand.white }} edges={['top']}>
      <StatusBar style="dark" />
      <SiteWebView ref={webview} path={path} backToPathFirst={backToPathFirst} />
    </SafeAreaView>
  );
}
