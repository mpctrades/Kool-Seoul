import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { ComponentProps } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Brand } from '@/constants/brand';
import { BRANDS, CATEGORIES, CONCERNS, KPOP, type Label, type MenuLink } from '@/constants/shop-menu';
import { SKIN_ANALYSIS_ON_IPHONE } from '@/lib/app-mode';
import { language, t } from '@/lib/i18n';
import { openSitePage as openPage } from '@/lib/navigation';

const label = (l: Label) => l[language] ?? l.en;

/** Shop: the website's categories as a native menu; each one opens the website page. */
export default function ShopScreen() {
  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.logo}>
          Kool <Text style={{ color: Brand.pink }}>Seoul</Text>
        </Text>
        <Pressable onPress={() => (Platform.OS === 'ios' ? router.push('/search') : openPage('/search', t('shop.search')))} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('shop.search')}>
          <Ionicons name="search" size={22} color={Brand.ink} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {(Platform.OS !== 'ios' || SKIN_ANALYSIS_ON_IPHONE) && (
          <Pressable style={styles.hero} onPress={() => openPage('/pages/skin-analysis', t('shop.skinAnalysis'))} accessibilityRole="button">
            <Ionicons name="sparkles" size={20} color={Brand.white} />
            <Text style={styles.heroText}>{t('shop.skinAnalysis')}</Text>
            <Ionicons name="arrow-forward" size={18} color={Brand.white} />
          </Pressable>
        )}

        <Section title={t('shop.categories')}>
          <List links={CATEGORIES} />
        </Section>
        <Section title={t('shop.kpop')}>
          <Chips links={KPOP} />
        </Section>
        <Section title={t('shop.concerns')}>
          <Chips links={CONCERNS} />
        </Section>
        <Section title={t('shop.brands')} more={() => openPage('/pages/brands', t('shop.allBrands'))}>
          <Chips links={BRANDS} />
        </Section>
        <Section title={t('shop.more')}>
          <View style={styles.list}>
            <Row icon="grid-outline" text={t('shop.allProducts')} onPress={() => openPage('/collections/all', t('shop.allProducts'))} />
            <Row icon="pricetags-outline" text={t('shop.allBrands')} onPress={() => openPage('/pages/brands', t('shop.allBrands'))} />
            <Row icon="cube-outline" text={t('shop.track')} onPress={() => openPage('/pages/tracking', t('shop.track'))} />
            {/* iPhone only: the app's alert settings. */}
            {Platform.OS === 'ios' && <Row icon="notifications-outline" text={t('centre.settings')} onPress={() => router.push('/alert-settings')} />}
            <Row icon="help-circle-outline" text={t('shop.faq')} onPress={() => openPage('/pages/faq', t('shop.faq'))} />
            <Row icon="mail-outline" text={t('shop.contact')} onPress={() => openPage('/pages/contact', t('shop.contact'))} />
            {/* Google Play: the privacy policy and account deletion must be reachable inside the app (store/). */}
            <Row icon="shield-checkmark-outline" text={t('shop.privacy')} onPress={() => openPage('/pages/app-privacy', t('shop.privacy'))} />
            <Row icon="trash-outline" text={t('shop.deleteAccount')} onPress={() => (Platform.OS === 'ios' ? router.push('/delete-account') : openPage('/pages/delete-account', t('shop.deleteAccount')))} last />
          </View>
        </Section>
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({ title, more, children }: { title: string; more?: () => void; children: React.ReactNode }) {
  return (
    <View>
      <View style={styles.groupHead}>
        <Text style={styles.groupTitle}>{title.toUpperCase()}</Text>
        {more && (
          <Pressable onPress={more} hitSlop={10} accessibilityRole="button">
            <Text style={styles.seeAll}>{t('shop.seeAll')}</Text>
          </Pressable>
        )}
      </View>
      {children}
    </View>
  );
}

function List({ links }: { links: MenuLink[] }) {
  return (
    <View style={styles.list}>
      {links.map((link, i) => (
        <Row key={link.path} text={label(link.label)} onPress={() => openPage(link.path, label(link.label))} last={i === links.length - 1} />
      ))}
    </View>
  );
}

function Chips({ links }: { links: MenuLink[] }) {
  return (
    <View style={styles.chips}>
      {links.map((link) => (
        <Pressable key={link.path} style={styles.chip} onPress={() => openPage(link.path, label(link.label))} accessibilityRole="button">
          <Text style={styles.chipText}>{label(link.label)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Row({ icon, text, onPress, last }: { icon?: ComponentProps<typeof Ionicons>['name']; text: string; onPress: () => void; last?: boolean }) {
  return (
    <Pressable
      style={({ pressed }) => [styles.row, !last && styles.rowBorder, pressed && { backgroundColor: Brand.surface }]}
      onPress={onPress}
      accessibilityRole="button"
    >
      {icon && <Ionicons name={icon} size={20} color={Brand.pink} />}
      <Text style={styles.rowText}>{text}</Text>
      <Ionicons name="chevron-forward" size={18} color={Brand.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Brand.white },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12 },
  logo: { fontSize: 22, fontWeight: '800', color: Brand.ink },
  content: { paddingHorizontal: 16, paddingBottom: 32, gap: 22 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Brand.pink, borderRadius: 14, paddingHorizontal: 18, paddingVertical: 15 },
  heroText: { flex: 1, fontSize: 15, fontWeight: '800', color: Brand.white },
  groupHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  groupTitle: { fontSize: 12, fontWeight: '700', color: Brand.pink, letterSpacing: 0.5, marginBottom: 8, marginLeft: 4 },
  seeAll: { fontSize: 13, fontWeight: '700', color: Brand.muted, marginRight: 4 },
  list: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: Brand.border, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, paddingHorizontal: 16 },
  rowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Brand.border },
  rowText: { flex: 1, fontSize: 15, color: Brand.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, backgroundColor: Brand.pinkBg },
  chipText: { fontSize: 14, fontWeight: '600', color: Brand.ink },
});
