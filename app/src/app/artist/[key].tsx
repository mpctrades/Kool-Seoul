import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ArtistAvatar, ConcertRow, FollowButton, ProductCard, RefreshFailed, SectionTitle } from '@/components/kpop';
import { ArtistAlertSwitches } from '@/components/artist-alerts';
import { Brand } from '@/constants/brand';
import { useOnline } from '@/hooks/use-online';
import { t } from '@/lib/i18n';
import { loadKpopGroup, saveArtistAlert, useFollowedKeys, useKpopGroups, type ArtistAlertKey, type KpopGroupPage, type KpopProduct } from '@/lib/kpop';
import { notificationState, turnOnNotifications } from '@/lib/notifications';

/** An artist's page: iPhone only (from the K-pop tab and from K-pop alerts). */
export default function ArtistRoute() {
  if (Platform.OS !== 'ios') return <Redirect href="/" />;
  return <ArtistScreen />;
}

function ArtistScreen() {
  const { key = '' } = useLocalSearchParams<{ key?: string }>();
  const followed = useFollowedKeys().includes(key);
  const online = useOnline();
  // From the artist list, shown at once while the page loads.
  const listed = useKpopGroups().groups?.find((g) => g.key === key);
  const [page, setPage] = useState<KpopGroupPage | 'unknown' | null>(null);
  const [status, setStatus] = useState<'loading' | 'error' | 'ok'>('loading');
  const [refreshing, setRefreshing] = useState(false);
  const [alerts, setAlerts] = useState<'on' | 'ask' | 'settings'>('on');

  const [saveFailed, setSaveFailed] = useState(false);
  // Goes up with each switch tap: a page asked for before the tap does not put the old value back.
  const taps = useRef(0);

  const load = useCallback(
    () => {
      const before = taps.current;
      return loadKpopGroup(key).then(
        (p) => {
          setPage((shown) =>
            before !== taps.current && p !== 'unknown' && shown && shown !== 'unknown' ? { ...p, alerts: shown.alerts } : p,
          );
          setStatus('ok');
        },
        () => setStatus('error'),
      );
    },
    [key],
  );
  const toggleAlert = (alert: ArtistAlertKey, value: boolean) => {
    const show = (v: boolean) =>
      setPage((p) => (p && p !== 'unknown' && p.alerts ? { ...p, alerts: { ...p.alerts, [alert]: v } } : p));
    const tap = ++taps.current;
    setSaveFailed(false);
    show(value);
    saveArtistAlert(key, alert, value).catch(() => {
      setSaveFailed(true);
      // Tapped again since: that tap decides what is shown.
      if (tap === taps.current) show(!value);
    });
  };
  const checkAlerts = useCallback(() => void notificationState().then(setAlerts), []);

  useEffect(() => {
    void load();
    // Following or unfollowing resets this artist's alert switches on the server.
  }, [load, followed]);
  useFocusEffect(checkAlerts);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && checkAlerts());
    return () => sub.remove();
  }, [checkAlerts]);
  useEffect(() => {
    if (online && status === 'error') void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);

  const data = page && page !== 'unknown' ? page : null;
  const name = data?.name ?? listed?.name ?? '';
  const image = data?.image ?? listed?.image ?? null;

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen options={{ title: name || t('kpop.title'), headerBackButtonDisplayMode: 'minimal', headerBackTitle: t('common.back') }} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Brand.pink} colors={[Brand.pink]} />}
      >
        {page === 'unknown' ? (
          <Message icon="musical-notes-outline" text={t('kpop.unknown')} />
        ) : (
          <>
            {status === 'error' && data && <RefreshFailed />}
            <View style={styles.hero}>
              <ArtistAvatar name={name || '?'} image={image} size={112} />
              {!!name && (
                <Text style={styles.name} accessibilityRole="header">
                  {name}
                </Text>
              )}
              {!!name && <FollowButton name={name} groupKey={key} followed={followed} large />}
              {!(followed && data?.alerts) && <Text style={styles.hint}>{t('kpop.followHint')}</Text>}
              {followed && alerts !== 'on' && (
                <View style={styles.banner}>
                  <Ionicons name="notifications-outline" size={20} color={Brand.pink} />
                  <Text style={styles.bannerText}>{t('kpop.alertsOff')}</Text>
                  <Pressable
                    onPress={() => void turnOnNotifications().then(checkAlerts)}
                    style={({ pressed }) => [styles.bannerButton, pressed && { opacity: 0.8 }]}
                    accessibilityRole="button"
                    hitSlop={8}
                  >
                    <Text style={styles.bannerButtonText}>{t('kpop.turnOn')}</Text>
                  </Pressable>
                </View>
              )}
            </View>

            {followed && data?.alerts && <ArtistAlertSwitches alerts={data.alerts} failed={saveFailed} onChange={toggleAlert} />}

            {status === 'error' && !data ? (
              <Message icon="cloud-offline-outline" text={t('kpop.error')} retry={() => void load()} />
            ) : !data ? (
              <Text style={styles.loading}>{t('common.loading')}…</Text>
            ) : (
              <>
                <Row title={t('kpop.preorders')} products={data.preorders} />
                <Row title={t('kpop.latest')} products={data.latest} />
                <Row title={t('kpop.lightsticks')} products={data.lightsticks} />
                {data.concerts.length > 0 && (
                  <View>
                    <SectionTitle title={t('kpop.concerts')} more={() => router.push({ pathname: '/concerts', params: followed ? {} : { all: '1' } })} />
                    {data.concerts.map((c) => (
                      <ConcertRow key={c.id} concert={c} showArtist={false} />
                    ))}
                  </View>
                )}
                {!data.preorders.length && !data.latest.length && !data.lightsticks.length && !data.concerts.length && (
                  <Text style={styles.loading}>{t('kpop.noProducts')}</Text>
                )}
              </>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ title, products }: { title: string; products: KpopProduct[] }) {
  if (!products.length) return null;
  return (
    <View>
      <SectionTitle title={title} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {products.map((p) => (
          <ProductCard key={p.handle} product={p} />
        ))}
      </ScrollView>
    </View>
  );
}

function Message({ icon, text, retry }: { icon: 'musical-notes-outline' | 'cloud-offline-outline'; text: string; retry?: () => void }) {
  return (
    <View style={styles.message}>
      <Ionicons name={icon} size={40} color={Brand.pink} />
      <Text style={styles.messageText}>{text}</Text>
      {retry && (
        <Pressable onPress={retry} style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]} accessibilityRole="button">
          <Text style={styles.buttonText}>{t('kpop.retry')}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Brand.white },
  content: { padding: 16, paddingBottom: 40, gap: 24 },
  hero: { alignItems: 'center', gap: 10, paddingTop: 8 },
  name: { fontSize: 24, fontWeight: '800', color: Brand.ink, textAlign: 'center' },
  hint: { fontSize: 13, color: Brand.muted, textAlign: 'center', paddingHorizontal: 24 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Brand.pinkBg, borderRadius: 14, padding: 12, alignSelf: 'stretch' },
  bannerText: { flex: 1, fontSize: 13, color: Brand.ink },
  bannerButton: { backgroundColor: Brand.pink, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  bannerButtonText: { color: Brand.white, fontSize: 13, fontWeight: '700' },
  row: { gap: 12, paddingRight: 16 },
  loading: { fontSize: 15, color: Brand.muted, textAlign: 'center', paddingVertical: 24 },
  message: { alignItems: 'center', gap: 12, paddingVertical: 40 },
  messageText: { fontSize: 16, color: Brand.ink, textAlign: 'center' },
  button: { backgroundColor: Brand.pink, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 999 },
  buttonText: { color: Brand.white, fontWeight: '700' },
});
