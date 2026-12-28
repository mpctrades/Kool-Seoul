import Ionicons from '@expo/vector-icons/Ionicons';
import * as Notifications from 'expo-notifications';
import { router, useFocusEffect, useNavigation } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Brand } from '@/constants/brand';
import { useOnline } from '@/hooks/use-online';
import { loadAlerts, useUnreadCount } from '@/lib/alerts';
import { t } from '@/lib/i18n';
import { openSitePage } from '@/lib/navigation';
import { notificationState, turnOnNotifications } from '@/lib/notifications';
import { priceWhenAdded } from '@/lib/push-server';
import { formatPrice, loadCurrency, loadProduct, removeFromWishlist, useWishlist, type ProductResult } from '@/lib/wishlist';

/** Products loaded at the same time: the shop answers 429 (too many requests) to quick bursts. */
const LOADS_AT_ONCE = 3;

/** A product's row: its details, 'error' (not loaded, e.g. offline) or undefined (loading). */
type Row = ProductResult | 'error' | undefined;

/** Product details for `handles`, a few at a time. `force` skips the few-minutes cache (pull to refresh). */
function useProducts(handles: string[]) {
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [currency, setCurrency] = useState('USD');
  // Read by effects and callbacks: rows as last rendered, and products being loaded now.
  const rowsRef = useRef(rows);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);
  const loading = useRef(new Set<string>());

  const load = useCallback(async (list: string[], force: boolean) => {
    void loadCurrency().then(setCurrency);
    const todo = force ? list : list.filter((h) => !loading.current.has(h));
    todo.forEach((h) => loading.current.add(h));
    let next = 0;
    const worker = async () => {
      while (next < todo.length) {
        const handle = todo[next++];
        let row: Row;
        try {
          row = await loadProduct(handle, force);
        } catch {
          row = 'error';
        }
        loading.current.delete(handle);
        setRows((r) => ({ ...r, [handle]: row }));
      }
    };
    await Promise.all(Array.from({ length: Math.min(LOADS_AT_ONCE, todo.length) }, worker));
  }, []);

  const notLoaded = useCallback((list: string[]) => list.filter((h) => rowsRef.current[h] === undefined || rowsRef.current[h] === 'error'), []);

  // New products on the list: load them.
  useEffect(() => {
    const missing = notLoaded(handles);
    if (missing.length) void load(missing, false);
  }, [handles, load, notLoaded]);

  const refresh = useCallback(() => load(handles, true), [handles, load]);
  const retryFailed = useCallback(() => {
    const missing = notLoaded(handles);
    if (missing.length) void load(missing, false);
  }, [handles, load, notLoaded]);

  return { rows, currency, refresh, retryFailed };
}

/**
 * iPhone Wishlist tab: the products saved with the heart on the website, as a native list. Tap one to open its page.
 * Android keeps the website's wishlist page ((tabs)/wishlist.tsx).
 */
export function NativeWishlist() {
  const handles = useWishlist();
  const { rows, currency, refresh, retryFailed } = useProducts(handles);
  const online = useOnline();
  const [refreshing, setRefreshing] = useState(false);
  const [alerts, setAlerts] = useState<'on' | 'ask' | 'settings'>('on');
  const list = useRef<FlatList<string>>(null);
  const navigation = useNavigation();

  // Back online: load what could not be loaded.
  useEffect(() => {
    if (online) retryFailed();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);

  // Whether alerts are on, and the bell's unread count: when the tab shows, and when coming back to the app.
  const checkAlerts = useCallback(() => {
    void notificationState().then(setAlerts);
    void loadAlerts();
  }, []);
  useFocusEffect(checkAlerts);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && checkAlerts());
    return () => sub.remove();
  }, [checkAlerts]);
  // An alert arrived while the app is open: the bell counts it.
  useEffect(() => {
    const sub = Notifications.addNotificationReceivedListener(() => void loadAlerts());
    return () => sub.remove();
  }, []);

  // Tapping the tab again: back to the top.
  useEffect(() => {
    // @ts-expect-error tabPress exists on tab navigators.
    return navigation.addListener('tabPress', () => {
      if (navigation.isFocused()) list.current?.scrollToOffset({ offset: 0, animated: true });
    });
  }, [navigation]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <View style={styles.headerTitle}>
          <Text style={styles.title} accessibilityRole="header">
            {t('wishlist.title')}
          </Text>
          {handles.length > 0 && (
            <Text style={styles.count}>{handles.length === 1 ? t('wishlist.count1') : t('wishlist.countN', { n: handles.length })}</Text>
          )}
        </View>
        <Bell />
      </View>
      <FlatList
        ref={list}
        data={handles}
        keyExtractor={(h) => h}
        renderItem={({ item }) => <ProductRow handle={item} row={rows[item]} currency={currency} />}
        ItemSeparatorComponent={Separator}
        contentContainerStyle={handles.length ? styles.content : styles.emptyContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Brand.pink} colors={[Brand.pink]} />}
        ListHeaderComponent={
          handles.length > 0 && !online ? (
            <Text style={styles.offline}>{t('wishlist.offline')}</Text>
          ) : handles.length > 0 && alerts !== 'on' ? (
            <View style={styles.banner}>
              <Ionicons name="notifications-outline" size={20} color={Brand.pink} />
              <Text style={styles.bannerText}>{t('wishlist.alertsOff')}</Text>
              <Pressable
                onPress={() => void turnOnNotifications().then(checkAlerts)}
                style={({ pressed }) => [styles.bannerButton, pressed && { opacity: 0.8 }]}
                accessibilityRole="button"
                hitSlop={8}
              >
                <Text style={styles.bannerButtonText}>{t('wishlist.alertsOn')}</Text>
              </Pressable>
            </View>
          ) : null
        }
        ListFooterComponent={handles.length > 0 && alerts === 'on' ? <Text style={styles.footer}>{t('wishlist.alertsHint')}</Text> : null}
        ListEmptyComponent={<Empty />}
      />
    </SafeAreaView>
  );
}

function ProductRow({ handle, row, currency }: { handle: string; row: Row; currency: string }) {
  const product = typeof row === 'object' ? row : null;
  const title = product?.title ?? handle.replace(/-/g, ' ');
  const added = priceWhenAdded(handle);
  const dropped = !!product && added !== undefined && product.price < added;
  const price = product ? formatPrice(product.price, currency) : '';

  return (
    <View style={styles.row}>
      <Pressable
        style={({ pressed }) => [styles.rowMain, pressed && { opacity: 0.7 }]}
        onPress={() => openSitePage(`/products/${handle}`, title)}
        disabled={row === 'gone'}
        accessibilityRole="link"
      >
        <View style={styles.imageBox}>
          {product?.image ? (
            <Image source={{ uri: product.image }} style={[styles.image, !product.available && styles.imageSoldOut]} resizeMode="cover" />
          ) : (
            <Ionicons name={row === undefined ? 'image-outline' : 'heart-dislike-outline'} size={26} color={Brand.border} />
          )}
        </View>
        <View style={styles.info}>
          {row === undefined ? (
            <>
              <View style={[styles.placeholder, { width: '35%' }]} />
              <View style={[styles.placeholder, { width: '85%', height: 14 }]} />
              <View style={[styles.placeholder, { width: '25%' }]} />
            </>
          ) : (
            <>
              {!!product?.vendor && (
                <Text style={styles.vendor} numberOfLines={1}>
                  {product.vendor.toUpperCase()}
                </Text>
              )}
              <Text style={[styles.productTitle, !product && styles.muted]} numberOfLines={2}>
                {title}
              </Text>
              {product ? (
                <View style={styles.priceLine}>
                  <Text style={[styles.price, (!!product.compareAtPrice || dropped) && { color: Brand.pink }]}>
                    {product.priceVaries ? t('wishlist.from', { price }) : price}
                  </Text>
                  {!!product.compareAtPrice && <Text style={styles.compareAt}>{formatPrice(product.compareAtPrice, currency)}</Text>}
                </View>
              ) : (
                <Text style={styles.note}>{row === 'gone' ? t('wishlist.gone') : t('wishlist.notLoaded')}</Text>
              )}
              {product && (
                <View style={styles.badges}>
                  {!product.available && <Badge text={t('wishlist.soldOut')} kind="muted" />}
                  {product.available && dropped && <Badge text={t('wishlist.priceDropped')} kind="pink" />}
                  {product.available && !dropped && !!product.compareAtPrice && <Badge text={t('wishlist.sale')} kind="pink" />}
                </View>
              )}
            </>
          )}
        </View>
      </Pressable>
      <Pressable
        onPress={() => removeFromWishlist(handle)}
        hitSlop={12}
        style={({ pressed }) => [styles.heart, pressed && { opacity: 0.5 }]}
        accessibilityRole="button"
        accessibilityLabel={t('wishlist.remove', { title })}
      >
        <Ionicons name="heart" size={24} color={Brand.pink} />
      </Pressable>
    </View>
  );
}

/** Opens the notification centre; the pink number is the unread alerts. */
function Bell() {
  const unread = useUnreadCount();
  return (
    <Pressable
      onPress={() => router.push('/notifications')}
      hitSlop={12}
      style={({ pressed }) => [styles.bell, pressed && { opacity: 0.6 }]}
      accessibilityRole="button"
      accessibilityLabel={unread ? t('centre.openUnread', { n: unread }) : t('centre.open')}
    >
      <Ionicons name="notifications-outline" size={24} color={Brand.ink} />
      {unread > 0 && (
        <View style={styles.bellBadge}>
          <Text style={styles.bellBadgeText} maxFontSizeMultiplier={1.3}>
            {unread > 99 ? '99+' : unread}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

function Badge({ text, kind }: { text: string; kind: 'pink' | 'muted' }) {
  return (
    <View style={[styles.badge, kind === 'pink' ? { backgroundColor: Brand.pinkBg } : { backgroundColor: Brand.surface }]}>
      <Text style={[styles.badgeText, { color: kind === 'pink' ? Brand.pink : Brand.muted }]}>{text}</Text>
    </View>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

function Empty() {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Ionicons name="heart-outline" size={44} color={Brand.pink} />
      </View>
      <Text style={styles.emptyTitle}>{t('wishlist.emptyTitle')}</Text>
      <Text style={styles.emptyText}>{t('wishlist.emptyText')}</Text>
      <Pressable
        onPress={() => router.navigate('/shop')}
        style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]}
        accessibilityRole="button"
        hitSlop={8}
      >
        <Text style={styles.buttonText}>{t('wishlist.browse')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Brand.white },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12 },
  headerTitle: { flexDirection: 'row', alignItems: 'baseline', gap: 10, flexShrink: 1 },
  bell: { padding: 4 },
  bellBadge: { position: 'absolute', top: -2, right: -4, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: Brand.pink, alignItems: 'center', justifyContent: 'center' },
  bellBadgeText: { color: Brand.white, fontSize: 10, fontWeight: '700' },
  title: { fontSize: 22, fontWeight: '800', color: Brand.ink },
  count: { fontSize: 14, fontWeight: '600', color: Brand.muted },
  content: { paddingHorizontal: 16, paddingBottom: 32 },
  emptyContent: { flexGrow: 1 },
  offline: { fontSize: 13, color: Brand.muted, textAlign: 'center', marginBottom: 12 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Brand.pinkBg, borderRadius: 14, padding: 12, marginBottom: 12 },
  bannerText: { flex: 1, fontSize: 13, color: Brand.ink },
  bannerButton: { backgroundColor: Brand.pink, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  bannerButtonText: { color: Brand.white, fontSize: 13, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14 },
  imageBox: { width: 84, height: 84, borderRadius: 12, backgroundColor: Brand.surface, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  imageSoldOut: { opacity: 0.5 },
  info: { flex: 1, gap: 4 },
  vendor: { fontSize: 11, fontWeight: '700', color: Brand.muted, letterSpacing: 0.5 },
  productTitle: { fontSize: 15, fontWeight: '600', color: Brand.ink },
  muted: { color: Brand.muted },
  priceLine: { flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' },
  price: { fontSize: 15, fontWeight: '800', color: Brand.ink },
  compareAt: { fontSize: 13, color: Brand.muted, textDecorationLine: 'line-through' },
  note: { fontSize: 13, color: Brand.muted },
  badges: { flexDirection: 'row', gap: 6 },
  badge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  placeholder: { height: 11, borderRadius: 6, backgroundColor: Brand.surface },
  heart: { paddingLeft: 12, paddingVertical: 8 },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: Brand.border, marginLeft: 98 },
  footer: { fontSize: 12, color: Brand.muted, textAlign: 'center', marginTop: 16 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  emptyIcon: { width: 96, height: 96, borderRadius: 48, backgroundColor: Brand.pinkBg, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: Brand.ink, textAlign: 'center' },
  emptyText: { fontSize: 15, color: Brand.muted, textAlign: 'center' },
  button: { marginTop: 8, backgroundColor: Brand.pink, paddingHorizontal: 28, paddingVertical: 13, borderRadius: 999 },
  buttonText: { color: Brand.white, fontWeight: '700' },
});
