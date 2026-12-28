import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, router, useFocusEffect, useNavigation } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ArtistAvatar, ConcertRow, FollowButton, RefreshFailed, SectionTitle } from '@/components/kpop';
import { Brand } from '@/constants/brand';
import { useOnline } from '@/hooks/use-online';
import { t } from '@/lib/i18n';
import { loadKpopConcerts, loadKpopGroups, useFollowedKeys, useKpopGroups, type KpopConcert, type KpopGroup } from '@/lib/kpop';
import { openSitePage } from '@/lib/navigation';

/** K-pop tab: iPhone only (Android hides the tab; the website's K-pop pages are in Shop there). */
export default function KpopTab() {
  if (Platform.OS !== 'ios') return <Redirect href="/" />;
  return <KpopScreen />;
}

const openShop = () => openSitePage('/collections/k-pop', t('kpop.title'));
const openArtist = (key: string) => router.push({ pathname: '/artist/[key]', params: { key } });

function KpopScreen() {
  const { groups, status, failed } = useKpopGroups();
  const hasArtists = !!groups?.length;
  const followed = useFollowedKeys();
  const online = useOnline();
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [concerts, setConcerts] = useState<KpopConcert[] | null>(null);
  const [concertsFailed, setConcertsFailed] = useState(false);
  const list = useRef<FlatList<KpopGroup>>(null);
  // While searching, only the search box and its results show, so the keyboard never covers them.
  const [searchFocused, setSearchFocused] = useState(false);
  const navigation = useNavigation();

  const loadConcerts = useCallback(() => {
    loadKpopConcerts(false).then(
      (found) => {
        setConcerts(found);
        setConcertsFailed(false);
      },
      () => setConcertsFailed(true),
    );
  }, []);
  const followedKey = followed.join(',');

  // Each time the tab shows: fresh artists. Concerts follow the followed list.
  useFocusEffect(
    useCallback(() => {
      void loadKpopGroups();
    }, []),
  );
  useEffect(() => {
    if (followedKey) loadConcerts();
  }, [followedKey, loadConcerts]);
  useEffect(() => {
    if (online && status === 'error') void loadKpopGroups();
    if (online && concertsFailed && followedKey) loadConcerts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);

  // Tapping the tab again: back to the top.
  useEffect(() => {
    // @ts-expect-error tabPress exists on tab navigators.
    return navigation.addListener('tabPress', () => {
      if (navigation.isFocused()) list.current?.scrollToOffset({ offset: 0, animated: true });
    });
  }, [navigation]);

  const byKey = useMemo(() => new Map((groups ?? []).map((g) => [g.key, g])), [groups]);
  const mine = followed.map((k) => byKey.get(k)).filter((g): g is KpopGroup => !!g);
  const q = query.trim().toLowerCase();
  const searching = searchFocused || !!q;
  const shown = (groups ?? []).filter((g) => !q || g.name.toLowerCase().includes(q));

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await loadKpopGroups();
      if (followedKey) loadConcerts();
    } finally {
      setRefreshing(false);
    }
  };

  const header = (
    <View style={styles.headerContent}>
      {!online && hasArtists && <Text style={styles.notice}>{t('kpop.offline')}</Text>}
      {online && hasArtists && (status === 'error' || (concertsFailed && !!followedKey)) && <RefreshFailed />}

      {hasArtists && !searching && (
        <View>
          <SectionTitle title={t('kpop.myArtists')} />
          {mine.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.mine}>
              {mine.map((g) => (
                <Pressable key={g.key} style={styles.mineItem} onPress={() => openArtist(g.key)} accessibilityRole="link" accessibilityLabel={g.name}>
                  <ArtistAvatar name={g.name} image={g.image} size={72} />
                  <Text style={styles.mineName} numberOfLines={2}>
                    {g.name}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : (
            <View style={styles.hintBox}>
              <Ionicons name="heart-circle-outline" size={26} color={Brand.pink} />
              <Text style={styles.hintText}>{t('kpop.myArtistsEmpty')}</Text>
            </View>
          )}
        </View>
      )}

      {!searching && !!followedKey && !!concerts?.length && (
        <View>
          <SectionTitle title={t('kpop.concerts')} more={() => router.push('/concerts')} />
          {concerts.slice(0, 3).map((c) => (
            <ConcertRow key={c.id} concert={c} showArtist onArtist={() => openArtist(c.group.key)} />
          ))}
        </View>
      )}

      {hasArtists && (
        <View>
          <SectionTitle title={t('kpop.allArtists')} />
          <View style={styles.search}>
            <Ionicons name="search" size={18} color={Brand.muted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t('kpop.search')}
              placeholderTextColor={Brand.muted}
              style={styles.searchInput}
              autoCorrect={false}
              autoCapitalize="none"
              clearButtonMode="while-editing"
              returnKeyType="search"
              onFocus={() => {
                setSearchFocused(true);
                list.current?.scrollToOffset({ offset: 0, animated: false });
              }}
              onBlur={() => setSearchFocused(false)}
              accessibilityLabel={t('kpop.search')}
            />
          </View>
        </View>
      )}
    </View>
  );

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          {t('kpop.title')}
        </Text>
        {/* With no artists, the button in the middle of the screen says it instead. */}
        {hasArtists && (
          <Pressable onPress={openShop} hitSlop={10} accessibilityRole="link">
            <Text style={styles.shopLink}>{t('kpop.shopKpop')}</Text>
          </Pressable>
        )}
      </View>
      <FlatList
        ref={list}
        data={shown}
        keyExtractor={(g) => g.key}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Brand.pink} colors={[Brand.pink]} />}
        ListHeaderComponent={header}
        renderItem={({ item }) => <ArtistRow group={item} followed={followed.includes(item.key)} />}
        ItemSeparatorComponent={Separator}
        ListEmptyComponent={<Empty loading={status === 'loading' || status === 'idle'} loaded={groups !== null} failed={failed} query={q ? query.trim() : ''} />}
      />
    </SafeAreaView>
  );
}

function ArtistRow({ group, followed }: { group: KpopGroup; followed: boolean }) {
  const count = group.products === 1 ? t('kpop.products1') : t('kpop.productsN', { n: group.products });
  return (
    <View style={styles.row}>
      <Pressable style={({ pressed }) => [styles.rowMain, pressed && { opacity: 0.7 }]} onPress={() => openArtist(group.key)} accessibilityRole="link">
        <ArtistAvatar name={group.name} image={group.image} size={52} />
        <View style={styles.rowInfo}>
          <Text style={styles.rowName} numberOfLines={1}>
            {group.name}
          </Text>
          <Text style={styles.rowMeta} numberOfLines={1}>
            {group.preorders > 0 ? `${count} · ${(group.preorders === 1 ? t('kpop.preorders1') : t('kpop.preordersN', { n: group.preorders }))}` : count}
          </Text>
        </View>
      </Pressable>
      <FollowButton name={group.name} groupKey={group.key} followed={followed} />
    </View>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

/** No artists to list: loading, an error with "Try again", or none in the shop. The shop's K-pop page is always one tap away. */
function Empty({ loading, loaded, failed, query }: { loading: boolean; loaded: boolean; failed: boolean; query: string }) {
  if (query) return <Text style={styles.emptyText}>{t('kpop.noMatch', { q: query })}</Text>;
  if (loading && (!loaded || failed)) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>{t('common.loading')}…</Text>
      </View>
    );
  }
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Ionicons name={failed ? 'cloud-offline-outline' : 'musical-notes-outline'} size={40} color={Brand.pink} />
      </View>
      <Text style={styles.emptyTitle}>{failed ? t('kpop.error') : t('kpop.noArtists')}</Text>
      <Text style={styles.emptyHint}>{failed ? t('kpop.errorHint') : t('kpop.noArtistsHint')}</Text>
      {failed && (
        <Pressable onPress={() => void loadKpopGroups()} style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]} accessibilityRole="button">
          <Text style={styles.buttonText}>{t('kpop.retry')}</Text>
        </Pressable>
      )}
      <Pressable onPress={openShop} style={({ pressed }) => [styles.button, failed && styles.buttonLight, pressed && { opacity: 0.8 }]} accessibilityRole="link">
        <Text style={[styles.buttonText, failed && { color: Brand.pink }]}>{t('kpop.shopKpop')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Brand.white },
  header: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12 },
  title: { fontSize: 22, fontWeight: '800', color: Brand.ink },
  shopLink: { fontSize: 14, fontWeight: '700', color: Brand.pink },
  content: { paddingHorizontal: 16, paddingBottom: 32 },
  headerContent: { gap: 22, paddingBottom: 6 },
  notice: { fontSize: 13, color: Brand.muted, textAlign: 'center' },
  mine: { gap: 14, paddingRight: 16 },
  mineItem: { width: 80, alignItems: 'center', gap: 6 },
  mineName: { fontSize: 12, fontWeight: '700', color: Brand.ink, textAlign: 'center' },
  hintBox: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Brand.pinkBg, borderRadius: 14, padding: 14 },
  hintText: { flex: 1, fontSize: 14, color: Brand.ink },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Brand.surface, borderRadius: 999, paddingHorizontal: 14, height: 42 },
  searchInput: { flex: 1, fontSize: 15, color: Brand.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowInfo: { flex: 1, gap: 2 },
  rowName: { fontSize: 15, fontWeight: '700', color: Brand.ink },
  rowMeta: { fontSize: 13, color: Brand.muted },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: Brand.border, marginLeft: 64 },
  empty: { alignItems: 'center', paddingVertical: 40, gap: 12 },
  emptyIcon: { width: 88, height: 88, borderRadius: 44, backgroundColor: Brand.pinkBg, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: Brand.ink, textAlign: 'center' },
  emptyHint: { fontSize: 14, color: Brand.muted, textAlign: 'center', paddingHorizontal: 16 },
  emptyText: { fontSize: 15, color: Brand.muted, textAlign: 'center', paddingVertical: 20 },
  button: { marginTop: 4, backgroundColor: Brand.pink, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 999 },
  buttonLight: { backgroundColor: Brand.white, borderWidth: 1.5, borderColor: Brand.pink },
  buttonText: { color: Brand.white, fontWeight: '700' },
});
