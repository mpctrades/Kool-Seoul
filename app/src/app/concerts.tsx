import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Platform, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConcertRow, RefreshFailed } from '@/components/kpop';
import { Brand } from '@/constants/brand';
import { useOnline } from '@/hooks/use-online';
import { t } from '@/lib/i18n';
import { loadKpopConcerts, useFollowedKeys, type KpopConcert } from '@/lib/kpop';

/** Concert calendar: iPhone only (from the K-pop tab, artist pages and concert alerts, which name one concert). */
export default function ConcertsRoute() {
  if (Platform.OS !== 'ios') return <Redirect href="/" />;
  return <ConcertsScreen />;
}

function ConcertsScreen() {
  const { focus, all: allParam } = useLocalSearchParams<{ focus?: string; all?: string }>();
  const followedKey = useFollowedKeys().join(',');
  const online = useOnline();
  // All artists when asked (from an artist not followed) or when nobody is followed yet, so the page is not empty.
  const [all, setAll] = useState(allParam === '1' || !followedKey);
  const [concerts, setConcerts] = useState<KpopConcert[] | null>(null);
  const [status, setStatus] = useState<'loading' | 'error' | 'ok'>('loading');
  const [refreshing, setRefreshing] = useState(false);
  const list = useRef<FlatList<KpopConcert>>(null);
  const scrolled = useRef(false);
  // Goes up with each load: an answer to an earlier one (the other tab, an older followed list) is ignored.
  const latestLoad = useRef(0);

  const load = useCallback(() => {
    const id = ++latestLoad.current;
    return loadKpopConcerts(all)
      .then(async (found) => {
        // The concert an alert named is shown even when its artist is not followed any more.
        if (focus && !all && !found.some((c) => c.id === focus)) {
          const named = (await loadKpopConcerts(true)).find((c) => c.id === focus);
          if (named) return [...found, named].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
        }
        return found;
      })
      .then(
        (found) => {
          if (id !== latestLoad.current) return;
          setConcerts(found);
          setStatus('ok');
        },
        () => {
          if (id === latestLoad.current) setStatus('error');
        },
      );
  }, [all, focus]);

  useEffect(() => {
    void load();
    // Following or unfollowing elsewhere changes the list.
  }, [load, followedKey]);
  useEffect(() => {
    if (online && status === 'error') void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);

  // Opened from an alert: bring that concert into view once.
  useEffect(() => {
    if (!focus || scrolled.current || !concerts) return;
    const index = concerts.findIndex((c) => c.id === focus);
    if (index < 0) return;
    scrolled.current = true;
    setTimeout(() => list.current?.scrollToIndex({ index, viewPosition: 0.3, animated: true }), 300);
  }, [concerts, focus]);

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
      <Stack.Screen options={{ title: t('concerts.title'), headerBackButtonDisplayMode: 'minimal', headerBackTitle: t('common.back') }} />
      <View style={styles.switcher} accessibilityRole="tablist">
        {([false, true] as const).map((value) => (
          <Pressable
            key={String(value)}
            onPress={() => {
              if (value === all) return; // already showing: nothing would load again
              setConcerts(null);
              setStatus('loading');
              setAll(value);
            }}
            style={[styles.switch, all === value && styles.switchOn]}
            accessibilityRole="tab"
            accessibilityState={{ selected: all === value }}
          >
            <Text style={[styles.switchText, all === value && styles.switchTextOn]}>{value ? t('concerts.all') : t('concerts.followed')}</Text>
          </Pressable>
        ))}
      </View>
      <FlatList
        ref={list}
        data={concerts ?? []}
        keyExtractor={(c) => c.id}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Brand.pink} colors={[Brand.pink]} />}
        renderItem={({ item }) => (
          <ConcertRow
            concert={item}
            showArtist
            highlighted={item.id === focus}
            onArtist={() => router.push({ pathname: '/artist/[key]', params: { key: item.group.key } })}
          />
        )}
        ListHeaderComponent={status === 'error' && concerts?.length ? <RefreshFailed /> : null}
        ItemSeparatorComponent={Separator}
        onScrollToIndexFailed={({ index }) => setTimeout(() => list.current?.scrollToIndex({ index, animated: false }), 200)}
        ListEmptyComponent={
          <View style={styles.empty}>
            {status === 'loading' ? (
              <Text style={styles.emptyText}>{t('common.loading')}…</Text>
            ) : (
              <>
                <Ionicons name={status === 'error' ? 'cloud-offline-outline' : 'calendar-outline'} size={40} color={Brand.pink} />
                <Text style={styles.emptyText}>
                  {status === 'error' ? t('concerts.error') : all ? t('concerts.emptyAll') : t('concerts.empty')}
                </Text>
                {status === 'error' && (
                  <Pressable onPress={() => void load()} style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]} accessibilityRole="button">
                    <Text style={styles.buttonText}>{t('kpop.retry')}</Text>
                  </Pressable>
                )}
              </>
            )}
          </View>
        }
      />
    </SafeAreaView>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Brand.white },
  switcher: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
  switch: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: Brand.surface },
  switchOn: { backgroundColor: Brand.ink },
  switchText: { fontSize: 14, fontWeight: '700', color: Brand.ink },
  switchTextOn: { color: Brand.white },
  content: { paddingHorizontal: 16, paddingBottom: 32, flexGrow: 1 },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: Brand.border, marginLeft: 64 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingVertical: 48 },
  emptyText: { fontSize: 15, color: Brand.muted, textAlign: 'center', paddingHorizontal: 24 },
  button: { backgroundColor: Brand.pink, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 999 },
  buttonText: { color: Brand.white, fontWeight: '700' },
});
