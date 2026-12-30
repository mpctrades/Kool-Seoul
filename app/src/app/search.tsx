import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, router, Stack } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Brand } from '@/constants/brand';
import { BRANDS } from '@/constants/shop-menu';
import { language, t } from '@/lib/i18n';
import { openSitePage } from '@/lib/navigation';
import { askPhotoSearch } from '@/lib/photo-consent';
import { addRecentSearch, clearRecentSearches, recentSearches } from '@/lib/recent-searches';

/** Search: iPhone only (Android uses the website's search page). The results are the website's page. */
export default function SearchRoute() {
  if (Platform.OS !== 'ios') return <Redirect href="/shop" />;
  return <SearchScreen />;
}

function SearchScreen() {
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState(recentSearches);

  const search = (text: string) => {
    const q = text.trim().slice(0, 100);
    if (!q) return;
    setQuery(q);
    setRecent(addRecentSearch(q));
    openSitePage(`/search?q=${encodeURIComponent(q)}`, q);
  };

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen options={{ title: t('shop.search'), headerBackButtonDisplayMode: 'minimal', headerBackTitle: t('common.back') }} />
      <View style={styles.box}>
        <Ionicons name="search" size={20} color={Brand.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => search(query)}
          placeholder={t('search.placeholder')}
          placeholderTextColor={Brand.muted}
          accessibilityLabel={t('search.placeholder')}
          style={styles.input}
          autoFocus
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          enablesReturnKeyAutomatically
          clearButtonMode="while-editing"
        />
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <Pressable
          onPress={() => askPhotoSearch(() => router.push({ pathname: '/web', params: { path: '/search', title: t('search.photo'), open: 'photo' } }))}
          style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
          accessibilityRole="button"
        >
          <Ionicons name="camera-outline" size={22} color={Brand.pink} />
          <Text style={styles.rowText}>{t('search.photo')}</Text>
          <Ionicons name="chevron-forward" size={18} color={Brand.muted} />
        </Pressable>

        {recent.length > 0 && (
          <View>
            <View style={styles.head}>
              <Text style={styles.heading} accessibilityRole="header">
                {t('search.recent')}
              </Text>
              <Pressable
                onPress={() => {
                  clearRecentSearches();
                  setRecent([]);
                }}
                style={({ pressed }) => [styles.clear, pressed && { opacity: 0.6 }]}
                accessibilityRole="button"
                accessibilityLabel={t('search.clearA11y')}
              >
                <Text style={styles.clearText}>{t('search.clear')}</Text>
              </Pressable>
            </View>
            {recent.map((q) => (
              <Pressable key={q} onPress={() => search(q)} style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]} accessibilityRole="button">
                <Ionicons name="time-outline" size={22} color={Brand.muted} />
                <Text style={styles.rowText} numberOfLines={2}>
                  {q}
                </Text>
              </Pressable>
            ))}
          </View>
        )}

        <View style={{ gap: 10 }}>
          <Text style={styles.heading} accessibilityRole="header">
            {t('shop.brands')}
          </Text>
          <View style={styles.chips}>
            {BRANDS.slice(0, 10).map((b) => {
              const name = b.label[language];
              return (
                <Pressable key={b.path} onPress={() => openSitePage(b.path, name)} style={({ pressed }) => [styles.chip, pressed && { opacity: 0.6 }]} accessibilityRole="button">
                  <Text style={styles.chipText}>{name}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Brand.white },
  box: { flexDirection: 'row', alignItems: 'center', gap: 10, margin: 16, marginBottom: 4, paddingHorizontal: 14, borderRadius: 999, backgroundColor: Brand.surface },
  input: { flex: 1, minHeight: 46, paddingVertical: 10, fontSize: 16, color: Brand.ink },
  content: { paddingHorizontal: 16, paddingBottom: 32, gap: 16 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heading: { flexShrink: 1, fontSize: 16, fontWeight: '700', color: Brand.ink },
  clear: { minHeight: 44, justifyContent: 'center', paddingLeft: 16 },
  clearText: { fontSize: 14, fontWeight: '600', color: Brand.muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingVertical: 8 },
  rowText: { flex: 1, fontSize: 15, color: Brand.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999, backgroundColor: Brand.pinkBg },
  chipText: { fontSize: 14, fontWeight: '600', color: Brand.ink },
});
