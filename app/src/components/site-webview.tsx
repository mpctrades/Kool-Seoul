import { useFocusEffect, useNavigation } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Alert, BackHandler, Linking, Platform, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { WebView, type WebViewNavigation } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';

import { OfflineScreen } from '@/components/offline-screen';
import { PageSkeleton, skeletonKindFor, type SkeletonKind } from '@/components/page-skeleton';
import { Brand } from '@/constants/brand';
import { useOnline } from '@/hooks/use-online';
import { noteSignedIn } from '@/lib/account';
import { APP_MODE_SCRIPT, APP_USER_AGENT } from '@/lib/app-mode';
import { noteCartState } from '@/lib/cart';
import { t } from '@/lib/i18n';
import { noteCart } from '@/lib/notifications';
import { isSiteHost, isSiteUrl, pageKey, siteUrl, withAppUtm } from '@/lib/site';

// Links that should leave the app (social networks…): their own app opens.
const EXTERNAL_HOSTS = /(^|\.)(instagram|facebook|tiktok|youtube|whatsapp|twitter|x|pinterest|line)\.(com|me)$/;

// Shopify's own pages around the shop: customer account sign-in, checkout, Shop Pay.
const SHOPIFY_HOSTS = /(^|\.)(shopify\.com|shop\.app|shopifycdn\.com)$/;

// Loading placeholder on page changes: only for pages slower than this, and never longer than the max.
const SKELETON_DELAY_MS = 300;
const SKELETON_MAX_MS = 6000;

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
 * Android intent link (bank 3-D Secure, PayPal/Klarna app switch):
 * intent://host/path#Intent;scheme=x;package=y;S.browser_fallback_url=…;end.
 * Opens the app; if it is not installed, the page's web fallback (in this page), else its Play Store page.
 */
function parseIntent(url: string) {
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

export type SiteWebViewHandle = {
  goTo: (path: string) => void;
  goBack: () => void;
  reload: () => void;
  /** The page shown now. */
  url: () => string;
};

type Props = {
  /** Path on koolseoul.com, e.g. "/collections/skincare" (the /ja prefix is added for Japanese phones). */
  path: string;
  /** Back with nothing left to go back to, on another page than `path`: go to `path` before leaving (Home tab). */
  backToPathFirst?: boolean;
  /** Whether there is a page to go back to (for a header back arrow). */
  onCanGoBackChange?: (canGoBack: boolean) => void;
  /** The page's own title (without " – Kool Seoul"), once it has loaded. */
  onTitleChange?: (title: string) => void;
};

export const SiteWebView = forwardRef<SiteWebViewHandle, Props>(function SiteWebView({ path, backToPathFirst = false, onCanGoBackChange, onTitleChange }, ref) {
  const webviewRef = useRef<WebView>(null);
  const canGoBack = useRef(false);
  const online = useOnline();
  const onlineRef = useRef(online);
  onlineRef.current = online;
  const navigation = useNavigation();
  // Android pull to refresh: the page is scrolled to its top.
  const atTopRef = useRef(true);
  const [atTop, setAtTop] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [source, setSource] = useState(() => ({ uri: withAppUtm(siteUrl(path)) }));
  const [webviewKey, setWebviewKey] = useState(0);
  // Why the page is not showing: it could not load at all ('load'), or the shop's server answered with an error ('server').
  const [failed, setFailed] = useState<false | 'load' | 'server'>(false);
  const [progress, setProgress] = useState(0);
  // Placeholder in the shape of the coming page: until the first page shows, then on slow page changes
  // (only after SKELETON_DELAY_MS, so fast pages never flash it).
  const [firstLoadDone, setFirstLoadDone] = useState(false);
  const [navSkeleton, setNavSkeleton] = useState<SkeletonKind | null>(null);
  const skeletonTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hideSkeleton = useCallback(() => {
    clearTimeout(skeletonTimer.current);
    setNavSkeleton(null);
    setFirstLoadDone(true);
  }, []);
  useEffect(() => () => clearTimeout(skeletonTimer.current), []);
  // Testing only: when this screen appeared / its latest page started loading (for the [perf] logs).
  const loadStartedAt = useRef(Date.now());
  const currentUrl = useRef(source.uri);
  const googleNoticeAt = useRef(0);
  // Inside a checkout (and the payment pages it opens), every site stays in the page.
  const paying = useRef(false);

  // New path for this screen (a link opened while it is already showing).
  const shownPath = useRef(path);
  useEffect(() => {
    if (shownPath.current === path) return;
    shownPath.current = path;
    if (pageKey(currentUrl.current) === pageKey(siteUrl(path))) return;
    setSource({ uri: withAppUtm(siteUrl(path)) });
  }, [path]);

  const navigate = (url: string) => webviewRef.current?.injectJavaScript(`location.href = ${JSON.stringify(url)}; true;`);

  // Open the same URL in a fresh WebView (after a failed load or a killed renderer).
  const remount = useCallback(() => {
    setSource({ uri: /^https?:/.test(currentUrl.current) ? currentUrl.current : source.uri });
    setWebviewKey((k) => k + 1);
  }, [source.uri]);

  const failedRef = useRef(failed);
  failedRef.current = failed;
  const reload = useCallback(() => {
    const wasFailed = failedRef.current;
    setFailed(false);
    if (wasFailed) remount();
    else webviewRef.current?.reload();
  }, [remount]);

  useImperativeHandle(ref, () => ({
    goTo: (p) => {
      const url = withAppUtm(siteUrl(p));
      // The same address twice would not load again: then make it differ.
      setSource({ uri: url !== source.uri ? url : `${url}&_r=${Date.now()}` });
    },
    goBack: () => webviewRef.current?.goBack(),
    reload,
    url: () => currentUrl.current,
  }));

  // Back inside the website: previous page, else this screen's first page (Home tab). False: nothing left here.
  const backInSite = () => {
    if (canGoBack.current) {
      webviewRef.current?.goBack();
      return true;
    }
    if (backToPathFirst && /^https?:/.test(currentUrl.current) && pageKey(currentUrl.current) !== pageKey(siteUrl(path))) {
      navigate(withAppUtm(siteUrl(path)));
      return true;
    }
    return false;
  };
  // After the page said it had no pop-up to close: what Back does without one, done by hand
  // (the key press was already taken): the website, else the previous tab or screen, else leave the app.
  const nativeBack = () => {
    if (backInSite()) return;
    if (navigation.canGoBack()) navigation.goBack();
    else BackHandler.exitApp();
  };

  // Android back button: first close the page's pop-up (photo search, wishlist sign-in…),
  // then go back in the website, before leaving the screen.
  const backToken = useRef(0);
  const backTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const backRef = useRef({ backInSite, nativeBack });
  backRef.current = { backInSite, nativeBack };
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (failedRef.current || !onlineRef.current || !isSiteUrl(currentUrl.current)) return backRef.current.backInSite();
        // Ask the page; no answer within 600 ms (busy or still loading): go back anyway.
        const token = Date.now();
        backToken.current = token;
        clearTimeout(backTimer.current);
        backTimer.current = setTimeout(() => {
          if (backToken.current !== token) return;
          backToken.current = 0;
          backRef.current.nativeBack();
        }, 600);
        webviewRef.current?.injectJavaScript(
          `window.__ksBack ? window.__ksBack(${token}) : window.ReactNativeWebView.postMessage(JSON.stringify({type:'back',token:${token},handled:false})); true;`,
        );
        return true;
      });
      return () => {
        sub.remove();
        backToken.current = 0;
        clearTimeout(backTimer.current);
      };
    }, []),
  );

  // Back online: reload by itself.
  const wasOffline = useRef(false);
  useEffect(() => {
    if (!online) {
      wasOffline.current = true;
      return;
    }
    if (wasOffline.current) {
      wasOffline.current = false;
      reload();
    }
  }, [online, reload]);

  // Online but the page still failed (Wi-Fi up, internet not yet): try again every 5 s.
  // (Not after a server error: the shopper taps "Try again", the screen does not flicker every 5 s.)
  useEffect(() => {
    if (failed !== 'load' || !online) return;
    const timer = setTimeout(reload, 5000);
    return () => clearTimeout(timer);
  }, [failed, online, reload]);

  const onNavigationStateChange = (nav: WebViewNavigation) => {
    if (isCheckout(nav.url)) paying.current = true;
    else if (/^https?:/.test(nav.url)) {
      try {
        if (isSiteHost(new URL(nav.url).hostname)) paying.current = false;
      } catch {}
    }
    if (canGoBack.current !== nav.canGoBack) {
      canGoBack.current = nav.canGoBack;
      onCanGoBackChange?.(nav.canGoBack);
    }
    currentUrl.current = nav.url;
    // A new page is loading: the old page's title no longer fits (the screen shows its menu name meanwhile).
    if (nav.loading) onTitleChange?.('');
    else if (nav.title && !/^https?:/i.test(nav.title)) {
      onTitleChange?.(nav.title.replace(/\s*[–|-]\s*Kool Seoul\s*$/i, '').trim());
    }
  };

  const onShouldStartLoadWithRequest = (req: ShouldStartLoadRequest) => {
    const { url } = req;
    // Blank and inline frames (payment fields): not links.
    if (/^(about|data|blob|javascript):/i.test(url)) return req.isTopFrame === false || /^about:blank$/i.test(url);
    if (/^intent:/i.test(url)) {
      const intent = parseIntent(url);
      if (intent) {
        const fallback = () => {
          if (intent.fallback) navigate(intent.fallback);
          else if (intent.store) Linking.openURL(intent.store).catch(() => {});
        };
        if (intent.appUrl) Linking.openURL(intent.appUrl).catch(fallback);
        else fallback();
      }
      return false;
    }
    if (!/^https?:/.test(url)) {
      // mailto:, tel:, a payment or bank app…
      Linking.openURL(url).catch(() => {});
      return false;
    }
    let host: string;
    try {
      host = new URL(url).hostname;
    } catch {
      return false;
    }
    if (host === GOOGLE_SIGN_IN_HOST) {
      if (req.isTopFrame !== false && Date.now() - googleNoticeAt.current > 3000) {
        googleNoticeAt.current = Date.now();
        Alert.alert(t('login.googleTitle'), t('login.googleText'), [{ text: t('common.ok') }]);
      }
      return false;
    }
    // Frames inside the page (videos, payment fields, 3-D Secure): the page decides.
    if (req.isTopFrame === false) return true;
    if (staysInApp(host)) {
      if (isCheckout(url)) paying.current = true;
      return true;
    }
    if (paying.current) return true;
    if (EXTERNAL_HOSTS.test(host)) {
      Linking.openURL(url).catch(() => {});
      return false;
    }
    // Blog link, carrier, partner site…: a browser tab shows its real address.
    WebBrowser.openBrowserAsync(url).catch(() => {});
    return false;
  };

  const webview = (
      <WebView
        key={webviewKey}
        ref={webviewRef}
        source={source}
        style={styles.container}
        injectedJavaScriptBeforeContentLoaded={APP_MODE_SCRIPT}
        injectedJavaScript={APP_MODE_SCRIPT}
        applicationNameForUserAgent={APP_USER_AGENT}
        webviewDebuggingEnabled={__DEV__}
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        domStorageEnabled
        pullToRefreshEnabled
        setSupportMultipleWindows={false}
        // Every address goes through onShouldStartLoadWithRequest. With the default (http/https only) the
        // library opens other schemes itself, which cannot open Android intent: links (bank / PayPal app
        // switch during checkout): they failed silently.
        originWhitelist={['*']}
        // Product videos play in the page, not full screen (iOS).
        allowsInlineMediaPlayback
        allowsBackForwardNavigationGestures
        // Android pull to refresh (the WebView's own one is iOS-only): allowed only while the page is at its top.
        nestedScrollEnabled
        onScroll={
          Platform.OS === 'android'
            ? (e) => {
                const top = e.nativeEvent.contentOffset.y <= 0;
                if (top !== atTopRef.current) {
                  atTopRef.current = top;
                  setAtTop(top);
                }
              }
            : undefined
        }
        onLoadStart={({ nativeEvent }) => {
          if (__DEV__ && firstLoadDone) loadStartedAt.current = Date.now();
          // Slow page change on the shop: its placeholder, after a short delay. Never stays more than a few seconds.
          if (firstLoadDone && isSiteUrl(nativeEvent.url)) {
            const kind = skeletonKindFor(nativeEvent.url);
            clearTimeout(skeletonTimer.current);
            skeletonTimer.current = setTimeout(() => {
              setNavSkeleton(kind);
              skeletonTimer.current = setTimeout(() => setNavSkeleton(null), SKELETON_MAX_MS);
            }, SKELETON_DELAY_MS);
          }
          // A new page starts at its top. (Only when it changes: the first load starts before the screen is mounted.)
          if (atTopRef.current) return;
          atTopRef.current = true;
          setAtTop(true);
        }}
        onLoadEnd={() => {
          setRefreshing(false);
          hideSkeleton();
        }}
        onLoadProgress={(e) => {
          setProgress(e.nativeEvent.progress);
          // The page is mostly painted: show it (the last images may still be coming).
          if (e.nativeEvent.progress >= 0.8) hideSkeleton();
          // Android may run the "before content" script too early: re-apply (idempotent).
          webviewRef.current?.injectJavaScript(APP_MODE_SCRIPT);
        }}
        onNavigationStateChange={onNavigationStateChange}
        onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
        onMessage={(e) => {
          // Only the store's own pages (iframes and other sites can post too on Android).
          if (!isSiteUrl(e.nativeEvent.url)) return;
          try {
            const msg = JSON.parse(e.nativeEvent.data);
            if (msg?.type === 'customer' && typeof msg.signedIn === 'boolean') noteSignedIn(msg.signedIn);
            // The page drew its first content: show it now, no need to wait for every image and script.
            if (msg?.type === 'shown') hideSkeleton();
            if (__DEV__ && (msg?.type === 'shown' || msg?.type === 'timings')) {
              const since = Date.now() - loadStartedAt.current;
              console.log(`[perf] ${msg.type} ${pageKey(currentUrl.current)} on-screen-after=${since}ms ttfb=${msg.ttfb} fcp=${msg.fcp} dcl=${msg.dcl} load=${msg.load}`);
            }
            if (msg?.type === 'cart' && typeof msg.count === 'number' && typeof msg.sig === 'string') {
              noteCartState(msg.count, msg.sig);
              noteCart(msg.count, msg.sig);
            }
            // The page's answer to Back: it closed a pop-up, or the app goes back itself.
            if (msg?.type === 'back' && msg.token === backToken.current) {
              backToken.current = 0;
              clearTimeout(backTimer.current);
              if (!msg.handled) nativeBack();
            }
          } catch {
            // not one of ours
          }
        }}
        onError={() => setFailed('load')}
        // The shop's server failed (reported for the page itself only, never for its images or trackers).
        onHttpError={({ nativeEvent }) => {
          if (nativeEvent.statusCode >= 500) setFailed('server');
        }}
        // Android killed the page's renderer (low memory): the WebView would stay blank.
        onRenderProcessGone={remount}
        // Same on iOS (the page's process was stopped in the background).
        onContentProcessDidTerminate={remount}
      />
  );

  return (
    <View style={styles.container}>
      {Platform.OS === 'android' ? (
        <ScrollView
          style={styles.container}
          contentContainerStyle={styles.fill}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              enabled={atTop && !failed && online}
              colors={[Brand.pink]}
              onRefresh={() => {
                setRefreshing(true);
                reload();
              }}
            />
          }
        >
          {webview}
        </ScrollView>
      ) : (
        webview
      )}
      {(!firstLoadDone || navSkeleton) && !failed && online && (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <PageSkeleton kind={firstLoadDone && navSkeleton ? navSkeleton : skeletonKindFor(source.uri)} />
        </View>
      )}
      {progress < 1 && <View style={[styles.progress, { width: `${Math.max(progress, 0.05) * 100}%` }]} />}
      {(failed || !online) && <OfflineScreen kind={online && failed === 'server' ? 'error' : 'offline'} onRetry={reload} />}
    </View>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Brand.white },
  fill: { flexGrow: 1 },
  progress: { position: 'absolute', top: 0, left: 0, height: 3, backgroundColor: Brand.pink },
});
