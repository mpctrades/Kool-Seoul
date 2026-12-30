import { useFocusEffect, useNavigation } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Alert, BackHandler, Linking, Platform, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent, type WebViewNavigation } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';

import { CheckoutInSafari } from '@/components/checkout-in-safari';
import { PageErrorScreen } from '@/components/page-error-screen';
import { PageSkeleton } from '@/components/page-skeleton';
import { ProductPanel } from '@/components/product-panel';
import { Brand } from '@/constants/brand';
import { useOnline } from '@/hooks/use-online';
import { usePageSkeleton } from '@/hooks/use-page-skeleton';
import { noteSignedIn } from '@/lib/account';
import { noteCart, noteCustomerLink, noteWishlist } from '@/lib/push-server';
import { APP_MODE_SCRIPT, APP_USER_AGENT, backScript, EMAIL_SIGN_IN_ONLY_SCRIPT, isSkinAnalysisProgram, isTrackerUrl, parsePageMessage, GUEST_WISHLIST_SCRIPT, IOS_APP_SCRIPT, NO_TRACKERS_SCRIPT, PHOTO_ALLOWED_SCRIPT, PHOTO_ASK_SCRIPT, PRIVACY_CHOICE_SCRIPT, SUB_PAGE_SCRIPT } from '@/lib/app-mode';
import { checkoutLinkFor, noteCartReport } from '@/lib/cart';
import { t } from '@/lib/i18n';
import { decideLink, payingAfter } from '@/lib/links';
import { noteWishlistSize } from '@/lib/notifications';
import { askPhotoSearch } from '@/lib/photo-consent';
import { isSiteUrl, isWebUrl, pageKey, productHandleOf, siteUrl, startUrl } from '@/lib/site';
import { noteBagAnswer, noteWishlistMissing, noteWishlistReport, registerWishlistPage } from '@/lib/wishlist';

/** No answer from the page to Back within this time (busy or still loading): the app goes back itself. */
const BACK_ANSWER_MS = 600;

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
  /** A page opened over the tabs, under the app's title bar: the site's shipping bar and logo are hidden. */
  subPage?: boolean;
  /** The address shown now, on each page change. */
  onPageChange?: (url: string) => void;
  /** A script run once, in the first page. */
  firstPageScript?: string;
};

/**
 * The website in the app: one WebView with the app's rules for links, Back, loading, errors and offline.
 * The page talks to the app through APP_MODE_SCRIPT (lib/app-mode.ts); where links open: lib/links.ts.
 */
export const SiteWebView = forwardRef<SiteWebViewHandle, Props>(function SiteWebView({ path, backToPathFirst = false, onCanGoBackChange, onTitleChange, subPage = false, onPageChange, firstPageScript }, ref) {
  const webviewRef = useRef<WebView>(null);
  const pageScript = Platform.OS === 'ios' ? NO_TRACKERS_SCRIPT + PRIVACY_CHOICE_SCRIPT + EMAIL_SIGN_IN_ONLY_SCRIPT + IOS_APP_SCRIPT + GUEST_WISHLIST_SCRIPT + PHOTO_ASK_SCRIPT + APP_MODE_SCRIPT : subPage ? SUB_PAGE_SCRIPT + APP_MODE_SCRIPT : APP_MODE_SCRIPT;
  const firstScriptSent = useRef(false);
  const navigation = useNavigation();
  const online = useOnline();
  const [source, setSource] = useState(() => ({ uri: startUrl(path) }));
  const [webviewKey, setWebviewKey] = useState(0);
  // Why the page is not showing: it could not load at all ('load'), or the shop's server answered with an error ('server').
  const [failed, setFailed] = useState<false | 'load' | 'server'>(false);
  const [progress, setProgress] = useState(0);
  const skeleton = usePageSkeleton(source.uri);
  // iPhone, on the checkout page: the address that opens it in Safari (CheckoutInSafari).
  const [safariCheckout, setSafariCheckout] = useState<string | null>(null);

  // iPhone, on a product's page: the product, for the panel under it.
  const [product, setProduct] = useState<string | null>(null);

  // Read by callbacks that outlive a render (Back button, timers).
  const currentUrl = useRef(source.uri);
  const canGoBack = useRef(false);
  const onlineRef = useRef(online);
  onlineRef.current = online;
  const failedRef = useRef(failed);
  failedRef.current = failed;
  // Inside a checkout (and the payment pages it opens), every site stays in the page (lib/links.ts).
  const paying = useRef(false);
  // The page script runs in the current page (it said 'ready'): no need to send it again.
  const scriptRunning = useRef(false);
  const googleNoticeAt = useRef(0);
  // Testing only: when the latest page started loading (for the [perf] logs).
  const loadStartedAt = useRef(Date.now());

  // New path for this screen (a link opened while it is already showing).
  const shownPath = useRef(path);
  useEffect(() => {
    if (shownPath.current === path) return;
    shownPath.current = path;
    if (pageKey(currentUrl.current) !== pageKey(siteUrl(path))) setSource({ uri: startUrl(path) });
  }, [path]);

  /** Like tapping a link (keeps the history). */
  const navigate = (url: string) => webviewRef.current?.injectJavaScript(`location.href = ${JSON.stringify(url)}; true;`);

  // Open the same address in a fresh WebView (after a failed load or a killed renderer).
  const remount = useCallback(() => {
    setSource({ uri: isWebUrl(currentUrl.current) ? currentUrl.current : source.uri });
    setWebviewKey((k) => k + 1);
  }, [source.uri]);

  const reload = useCallback(() => {
    const wasFailed = failedRef.current;
    setFailed(false);
    if (wasFailed) remount();
    else webviewRef.current?.reload();
  }, [remount]);

  useImperativeHandle(ref, () => ({
    goTo: (p) => {
      const url = startUrl(p);
      // The same address twice would not load again: then make it differ.
      setSource({ uri: url !== source.uri ? url : `${url}&_r=${Date.now()}` });
    },
    goBack: () => webviewRef.current?.goBack(),
    reload,
    url: () => currentUrl.current,
  }));

  // iPhone: a removal made on the native Wishlist tab is written into the website through an open store page.
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    return registerWishlistPage({
      url: () => currentUrl.current,
      run: (js) => webviewRef.current?.injectJavaScript(js),
    });
  }, []);

  // ---- Android Back ----------------------------------------------------------------------------------
  // Order: close the page's pop-up (photo search, wishlist sign-in…), then go back in the website, then
  // leave the screen (previous tab or screen, else the app).

  /** Back inside the website: previous page, else this screen's first page (Home tab). False: nothing left here. */
  const backInSite = () => {
    if (canGoBack.current) {
      webviewRef.current?.goBack();
      return true;
    }
    if (backToPathFirst && isWebUrl(currentUrl.current) && pageKey(currentUrl.current) !== pageKey(siteUrl(path))) {
      navigate(startUrl(path));
      return true;
    }
    return false;
  };
  /** What Back does when the page had no pop-up to close (the key press was already taken, so done by hand). */
  const backWithoutPopup = () => {
    if (backInSite()) return;
    if (navigation.canGoBack()) navigation.goBack();
    else BackHandler.exitApp();
  };
  const backActions = useRef({ backInSite, backWithoutPopup });
  backActions.current = { backInSite, backWithoutPopup };
  // The Back press waiting for the page's answer (0: none).
  const backToken = useRef(0);
  const backTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        // No page that could answer: decide here.
        if (failedRef.current || !onlineRef.current || !isSiteUrl(currentUrl.current)) return backActions.current.backInSite();
        const token = Date.now();
        backToken.current = token;
        clearTimeout(backTimer.current);
        backTimer.current = setTimeout(() => {
          if (backToken.current !== token) return;
          backToken.current = 0;
          backActions.current.backWithoutPopup();
        }, BACK_ANSWER_MS);
        webviewRef.current?.injectJavaScript(backScript(token));
        return true;
      });
      return () => {
        sub.remove();
        backToken.current = 0;
        clearTimeout(backTimer.current);
      };
    }, []),
  );

  // ---- Offline and errors -------------------------------------------------------------------------------

  // Back online: reload by itself.
  const wasOffline = useRef(false);
  useEffect(() => {
    if (!online) wasOffline.current = true;
    else if (wasOffline.current) {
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

  // ---- Android pull to refresh (the WebView's own one is iOS-only): only while the page is at its top ----
  const [atTop, setAtTop] = useState(true);
  const atTopRef = useRef(true);
  const [refreshing, setRefreshing] = useState(false);
  const noteAtTop = (top: boolean) => {
    if (top === atTopRef.current) return;
    atTopRef.current = top;
    setAtTop(top);
  };

  // ---- WebView events -----------------------------------------------------------------------------------

  const onNavigationStateChange = (nav: WebViewNavigation) => {
    paying.current = payingAfter(nav.url, paying.current);
    if (canGoBack.current !== nav.canGoBack) {
      canGoBack.current = nav.canGoBack;
      onCanGoBackChange?.(nav.canGoBack);
    }
    currentUrl.current = nav.url;
    onPageChange?.(nav.url);
    if (Platform.OS === 'ios') {
      setSafariCheckout(checkoutLinkFor(nav.url));
      setProduct(productHandleOf(nav.url));
    }
    // A new page is loading: the old page's title no longer fits (the screen shows its menu name meanwhile).
    if (nav.loading) onTitleChange?.('');
    else if (nav.title && !isWebUrl(nav.title)) onTitleChange?.(nav.title.replace(/\s*[–|-]\s*Kool Seoul\s*$/i, '').trim());
  };

  const onShouldStartLoadWithRequest = ({ url, isTopFrame: top }: ShouldStartLoadRequest) => {
    const isTopFrame = top !== false;
    // iPhone: no tracker frames (their scripts and requests: NO_TRACKERS_SCRIPT).
    if (Platform.OS === 'ios' && !isTopFrame && isTrackerUrl(url)) return false;
    // Not part of the iPhone app (SKIN_ANALYSIS_ON_IPHONE).
    if (Platform.OS === 'ios' && isSkinAnalysisProgram(url)) return false;
    const decision = decideLink(url, isTopFrame, paying.current);
    switch (decision.kind) {
      case 'load':
        if (isTopFrame) paying.current = payingAfter(url, paying.current);
        return true;
      case 'intent': {
        const { appUrl, fallback, store } = decision.intent;
        const openFallback = () => {
          if (fallback) navigate(fallback);
          else if (store) Linking.openURL(store).catch(() => {});
        };
        if (appUrl) Linking.openURL(appUrl).catch(openFallback);
        else openFallback();
        return false;
      }
      case 'system':
        Linking.openURL(decision.url).catch(() => {});
        return false;
      case 'browser':
        WebBrowser.openBrowserAsync(decision.url).catch(() => {});
        return false;
      case 'google-sign-in':
        if (isTopFrame && Date.now() - googleNoticeAt.current > 3000) {
          googleNoticeAt.current = Date.now();
          Alert.alert(t('login.googleTitle'), t('login.googleText'), [{ text: t('common.ok') }]);
        }
        return false;
      case 'ignore':
        return false;
    }
  };

  const onMessage = (e: WebViewMessageEvent) => {
    // Only the store's own pages (iframes and other sites can post too on Android).
    if (!isSiteUrl(e.nativeEvent.url)) return;
    const msg = parsePageMessage(e.nativeEvent.data);
    switch (msg?.type) {
      case 'ready':
        scriptRunning.current = true;
        if (firstPageScript && !firstScriptSent.current) {
          firstScriptSent.current = true;
          webviewRef.current?.injectJavaScript(firstPageScript);
        }
        break;
      case 'customer':
        noteSignedIn(msg.signedIn);
        break;
      case 'cart':
        noteCartReport(msg.count, msg.sig);
        if (msg.token && msg.total !== undefined) noteCart({ token: msg.token, itemCount: msg.count, total: msg.total, image: msg.image ?? null });
        break;
      case 'wishlist':
        noteWishlist(msg.handles);
        void noteWishlistSize(msg.handles.length);
        // iPhone: the native Wishlist tab's copy of the list.
        if (Platform.OS === 'ios') noteWishlistReport(msg.handles, e.nativeEvent.url, (js) => webviewRef.current?.injectJavaScript(js));
        break;
      case 'wishlistMissing':
        noteWishlistMissing((js) => webviewRef.current?.injectJavaScript(js));
        break;
      case 'photoAsk':
        if (Platform.OS === 'ios') askPhotoSearch(() => webviewRef.current?.injectJavaScript(PHOTO_ALLOWED_SCRIPT));
        break;
      case 'bag':
        noteBagAnswer(msg.token, msg.added);
        break;
      case 'customerLink':
        noteCustomerLink(msg.customerId && msg.ts && msg.sig ? { customerId: msg.customerId, ts: msg.ts, sig: msg.sig } : null);
        break;
      case 'shown':
      case 'timings':
        // The page drew its first content: show it now, no need to wait for every image and script.
        if (msg.type === 'shown') skeleton.pageShown();
        if (__DEV__) {
          console.log(`[perf] ${msg.type} ${pageKey(currentUrl.current)} on-screen-after=${Date.now() - loadStartedAt.current}ms ttfb=${msg.ttfb} fcp=${msg.fcp} dcl=${msg.dcl} load=${msg.load}`);
        }
        break;
      case 'back':
        // The page's answer to Back: it closed a pop-up, or the app goes back itself.
        if (msg.token !== backToken.current) break;
        backToken.current = 0;
        clearTimeout(backTimer.current);
        if (!msg.handled) backWithoutPopup();
        break;
    }
  };

  const webview = (
    <WebView
      key={webviewKey}
      ref={webviewRef}
      source={source}
      style={styles.container}
      injectedJavaScriptBeforeContentLoaded={pageScript}
      injectedJavaScript={pageScript}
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
      nestedScrollEnabled
      onScroll={Platform.OS === 'android' ? (e) => noteAtTop(e.nativeEvent.contentOffset.y <= 0) : undefined}
      onLoadStart={({ nativeEvent }) => {
        scriptRunning.current = false;
        if (__DEV__) loadStartedAt.current = Date.now();
        skeleton.pageStarting(nativeEvent.url);
        // A new page starts at its top.
        noteAtTop(true);
      }}
      onLoadProgress={({ nativeEvent }) => {
        setProgress(nativeEvent.progress);
        // Android may run the "before content" script too early (in the previous page): send it again until
        // this page says it runs. Once is usually enough; this used to be sent on every progress step.
        if (!scriptRunning.current) webviewRef.current?.injectJavaScript(pageScript);
      }}
      onLoadEnd={() => {
        setRefreshing(false);
        // Pages that never report (a payment page on another site): shown once loaded.
        skeleton.pageShown();
      }}
      onNavigationStateChange={onNavigationStateChange}
      onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
      onMessage={onMessage}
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
      {product && !skeleton.kind && !failed && online && <ProductPanel key={product} handle={product} run={(js) => webviewRef.current?.injectJavaScript(js)} />}
      {safariCheckout && !failed && online && (
        // Closed again, paid or not: the cart page shows what is left to buy.
        <CheckoutInSafari url={safariCheckout} onClosed={() => navigate(startUrl('/cart'))} />
      )}
      {skeleton.kind && !failed && online && (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <PageSkeleton kind={skeleton.kind} />
        </View>
      )}
      {progress < 1 && <View style={[styles.progress, { width: `${Math.max(progress, 0.05) * 100}%` }]} />}
      {(failed || !online) && <PageErrorScreen kind={online && failed === 'server' ? 'error' : 'offline'} onRetry={reload} />}
    </View>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Brand.white },
  fill: { flexGrow: 1 },
  progress: { position: 'absolute', top: 0, left: 0, height: 3, backgroundColor: Brand.pink },
});
