import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState, type ComponentProps } from 'react';
import { AppState, FlatList, Image, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Brand } from '@/constants/brand';
import { useOnline } from '@/hooks/use-online';
import { loadAlerts, markAllRead, openedAlert, useAlerts, type AlertFamily, type AlertItem } from '@/lib/alerts';
import { language, t, type StringKey } from '@/lib/i18n';
import { notificationState, openFromNotification, turnOnNotifications } from '@/lib/notifications';

type Filter = 'all' | AlertFamily;
const FILTERS: { key: Filter; label: StringKey }[] = [
  { key: 'all', label: 'centre.all' },
  { key: 'wishlist', label: 'centre.wishlist' },
  { key: 'orders', label: 'centre.orders' },
  { key: 'deals', label: 'centre.deals' },
  { key: 'kpop', label: 'centre.kpop' },
];
const ICONS: Record<AlertFamily, ComponentProps<typeof Ionicons>['name']> = {
  wishlist: 'heart',
  orders: 'cube',
  deals: 'pricetag',
  kpop: 'musical-notes',
};

/** Notification centre: iPhone only (opened from the bell on the Wishlist tab). */
export default function NotificationsRoute() {
  if (Platform.OS !== 'ios') return <Redirect href="/" />;
  return <NotificationsScreen />;
}

function NotificationsScreen() {
  const { items, status } = useAlerts();
  const online = useOnline();
  const [filter, setFilter] = useState<Filter>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [alerts, setAlerts] = useState<'on' | 'ask' | 'settings'>('on');

  const checkAlerts = useCallback(() => void notificationState().then(setAlerts), []);
  // Each time the screen shows: fresh list, and whether notifications are on.
  useFocusEffect(
    useCallback(() => {
      void loadAlerts();
      checkAlerts();
    }, [checkAlerts]),
  );
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        void loadAlerts();
        checkAlerts();
      }
    });
    return () => sub.remove();
  }, [checkAlerts]);
  // Back online: load again.
  useEffect(() => {
    if (online) void loadAlerts();
  }, [online]);

  // Only the filters that have something (and All).
  const filters = useMemo(() => FILTERS.filter((f) => f.key === 'all' || items?.some((n) => n.family === f.key)), [items]);
  const current = filters.some((f) => f.key === filter) ? filter : 'all';
  const list = useMemo(() => (items ?? []).filter((n) => current === 'all' || n.family === current), [items, current]);
  const unread = (items ?? []).some((n) => !n.readAt);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await loadAlerts();
    } finally {
      setRefreshing(false);
    }
  };

  const open = (n: AlertItem) => {
    openedAlert(n.id);
    if (n.path) openFromNotification(n.path);
  };

  const notice = !online
    ? { text: t('centre.offline'), icon: 'cloud-offline-outline' as const }
    : status === 'error' && items !== null
      ? { text: t('centre.error'), icon: 'alert-circle-outline' as const, retry: true }
      : null;

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen
        options={{
          title: t('centre.title'),
          headerBackButtonDisplayMode: 'minimal',
          headerBackTitle: t('common.back'),
          headerRight: () => (
            <Pressable
              onPress={() => router.push('/alert-settings')}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={t('centre.settings')}
            >
              <Ionicons name="settings-outline" size={22} color={Brand.ink} />
            </Pressable>
          ),
        }}
      />
      {items === null ? (
        status === 'error' || !online ? (
          <Problem text={online ? t('centre.error') : t('centre.offline')} onRetry={() => void loadAlerts()} />
        ) : (
          <Loading />
        )
      ) : (
        <FlatList
          data={list}
          keyExtractor={(n) => String(n.id)}
          renderItem={({ item }) => <AlertRow item={item} onPress={() => open(item)} />}
          ItemSeparatorComponent={Separator}
          contentContainerStyle={list.length ? styles.content : styles.emptyContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Brand.pink} colors={[Brand.pink]} />}
          ListHeaderComponent={
            <View>
              {notice && (
                <View style={styles.notice}>
                  <Ionicons name={notice.icon} size={18} color={Brand.muted} />
                  <Text style={styles.noticeText}>{notice.text}</Text>
                  {'retry' in notice && (
                    <Pressable onPress={() => void loadAlerts()} hitSlop={8} accessibilityRole="button">
                      <Text style={styles.link}>{t('centre.retry')}</Text>
                    </Pressable>
                  )}
                </View>
              )}
              {alerts !== 'on' && (
                <View style={styles.banner}>
                  <Ionicons name="notifications-outline" size={20} color={Brand.pink} />
                  <Text style={styles.bannerText}>{t('centre.alertsOff')}</Text>
                  <Pressable
                    onPress={() => void turnOnNotifications().then(checkAlerts)}
                    style={({ pressed }) => [styles.bannerButton, pressed && { opacity: 0.8 }]}
                    accessibilityRole="button"
                    hitSlop={8}
                  >
                    <Text style={styles.bannerButtonText}>{t('wishlist.alertsOn')}</Text>
                  </Pressable>
                </View>
              )}
              {filters.length > 1 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                  {filters.map((f) => (
                    <Pressable
                      key={f.key}
                      onPress={() => setFilter(f.key)}
                      style={[styles.chip, current === f.key && styles.chipOn]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: current === f.key }}
                    >
                      <Text style={[styles.chipText, current === f.key && styles.chipTextOn]}>{t(f.label)}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              )}
              {unread && (
                <Pressable onPress={markAllRead} hitSlop={8} accessibilityRole="button" style={styles.markAll}>
                  <Text style={styles.link}>{t('centre.markAll')}</Text>
                </Pressable>
              )}
            </View>
          }
          ListEmptyComponent={items.length ? <Text style={styles.emptyFiltered}>{t('centre.emptyFiltered')}</Text> : <Empty />}
        />
      )}
    </SafeAreaView>
  );
}

function AlertRow({ item, onPress }: { item: AlertItem; onPress: () => void }) {
  const unread = !item.readAt;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
      accessibilityRole={item.path ? 'link' : 'button'}
      accessibilityLabel={`${unread ? t('centre.unread') + ', ' : ''}${item.title}. ${item.body}. ${timeAgo(item.createdAt)}`}
    >
      <View style={styles.imageBox}>
        {item.image ? (
          <Image source={{ uri: item.image }} style={styles.image} resizeMode="cover" />
        ) : (
          <Ionicons name={ICONS[item.family] ?? 'notifications'} size={24} color={Brand.pink} />
        )}
      </View>
      <View style={styles.info}>
        <Text style={[styles.title, unread && styles.titleUnread]} numberOfLines={2}>
          {item.title}
        </Text>
        <Text style={styles.body} numberOfLines={3}>
          {item.body}
        </Text>
        <Text style={styles.time}>{timeAgo(item.createdAt)}</Text>
      </View>
      {unread && <View style={styles.dot} />}
    </Pressable>
  );
}

/** "5 min ago", "Yesterday", then the date. */
function timeAgo(iso: string) {
  const at = new Date(iso);
  const minutes = Math.floor((Date.now() - at.getTime()) / 60000);
  if (!Number.isFinite(minutes)) return '';
  if (minutes < 1) return t('time.now');
  if (minutes < 60) return t('time.min', { n: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t('time.hour', { n: hours });
  const days = Math.floor(hours / 24);
  if (days === 1) return t('time.yesterday');
  if (days < 7) return t('time.days', { n: days });
  return at.toLocaleDateString(language === 'ja' ? 'ja-JP' : 'en-US', { month: 'short', day: 'numeric' });
}

function Separator() {
  return <View style={styles.separator} />;
}

function Loading() {
  return (
    <View style={styles.content}>
      {[0, 1, 2, 3].map((i) => (
        <View key={i} style={styles.row}>
          <View style={styles.imageBox} />
          <View style={styles.info}>
            <View style={[styles.placeholder, { width: '70%', height: 14 }]} />
            <View style={[styles.placeholder, { width: '90%' }]} />
            <View style={[styles.placeholder, { width: '25%' }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

function Problem({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <View style={styles.empty}>
      <Ionicons name="cloud-offline-outline" size={40} color={Brand.muted} />
      <Text style={styles.emptyText}>{text}</Text>
      <Pressable onPress={onRetry} style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]} accessibilityRole="button" hitSlop={8}>
        <Text style={styles.buttonText}>{t('centre.retry')}</Text>
      </Pressable>
    </View>
  );
}

function Empty() {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Ionicons name="notifications-outline" size={44} color={Brand.pink} />
      </View>
      <Text style={styles.emptyTitle}>{t('centre.emptyTitle')}</Text>
      <Text style={styles.emptyText}>{t('centre.emptyText')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Brand.white },
  content: { paddingHorizontal: 16, paddingBottom: 32, paddingTop: 8 },
  emptyContent: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 8 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Brand.surface, borderRadius: 14, padding: 12, marginBottom: 12 },
  noticeText: { flex: 1, fontSize: 13, color: Brand.ink },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Brand.pinkBg, borderRadius: 14, padding: 12, marginBottom: 12 },
  bannerText: { flex: 1, fontSize: 13, color: Brand.ink },
  bannerButton: { backgroundColor: Brand.pink, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  bannerButtonText: { color: Brand.white, fontSize: 13, fontWeight: '700' },
  chips: { gap: 8, paddingBottom: 8 },
  chip: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7, backgroundColor: Brand.surface },
  chipOn: { backgroundColor: Brand.pink },
  chipText: { fontSize: 13, fontWeight: '600', color: Brand.ink },
  chipTextOn: { color: Brand.white },
  markAll: { alignSelf: 'flex-end', paddingVertical: 6 },
  link: { fontSize: 13, fontWeight: '700', color: Brand.pink },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, paddingVertical: 12 },
  imageBox: { width: 56, height: 56, borderRadius: 12, backgroundColor: Brand.pinkBg, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  info: { flex: 1, gap: 3 },
  title: { fontSize: 15, fontWeight: '600', color: Brand.ink },
  titleUnread: { fontWeight: '800' },
  body: { fontSize: 14, color: Brand.muted },
  time: { fontSize: 12, color: Brand.muted, marginTop: 2 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: Brand.pink, marginTop: 6 },
  placeholder: { height: 11, borderRadius: 6, backgroundColor: Brand.surface, marginBottom: 6 },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: Brand.border, marginLeft: 70 },
  emptyFiltered: { fontSize: 15, color: Brand.muted, textAlign: 'center', marginTop: 32 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  emptyIcon: { width: 96, height: 96, borderRadius: 48, backgroundColor: Brand.pinkBg, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: Brand.ink, textAlign: 'center' },
  emptyText: { fontSize: 15, color: Brand.muted, textAlign: 'center' },
  button: { marginTop: 8, backgroundColor: Brand.pink, paddingHorizontal: 28, paddingVertical: 13, borderRadius: 999 },
  buttonText: { color: Brand.white, fontWeight: '700' },
});
