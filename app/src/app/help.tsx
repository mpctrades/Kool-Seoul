import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MenuGroup, MenuRow } from '@/components/menu';
import { Brand, SUPPORT_EMAIL, SUPPORT_TELEGRAM } from '@/constants/brand';
import { t } from '@/lib/i18n';
import { openSitePage } from '@/lib/navigation';
import { loadOrders, useOrderAccount } from '@/lib/orders';

/** Help: iPhone only (from an order, `order` being its number, "#10482"). */
export default function HelpRoute() {
  if (Platform.OS !== 'ios') return <Redirect href="/shop" />;
  return <HelpScreen />;
}

function HelpScreen() {
  const { order } = useLocalSearchParams<{ order?: string }>();
  // The order the message is about, or null. Opened from an order: that one. Otherwise: the last ones to choose from.
  const [about, setAbout] = useState<string | null>(order || null);
  const [orders, setOrders] = useState<string[]>(order ? [order] : []);
  const account = useOrderAccount();
  useEffect(() => {
    if (order || !account) return;
    let open = true;
    // Best effort: without them, the message has no order number.
    loadOrders().then(
      (list) => open && setOrders(list.slice(0, 3).map((o) => o.name)),
      () => {},
    );
    return () => {
      open = false;
    };
  }, [order, account]);

  const message = about ? t('help.message', { name: about }) : '';
  const openTelegram = () => {
    const url = `https://t.me/${SUPPORT_TELEGRAM}${message ? `?text=${encodeURIComponent(message)}` : ''}`;
    Linking.openURL(url).catch(() => Alert.alert(t('help.failed'), `t.me/${SUPPORT_TELEGRAM}`));
  };
  const openEmail = () => {
    const subject = about ? t('orders.number', { name: about }) : t('help.subject');
    const url = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}${message ? `&body=${encodeURIComponent(message)}` : ''}`;
    // No mail app on the phone: say the address.
    Linking.openURL(url).catch(() => Alert.alert(t('help.failed'), SUPPORT_EMAIL));
  };

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen options={{ title: t('help.title'), headerBackButtonDisplayMode: 'minimal', headerBackTitle: t('common.back') }} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.intro}>{t('help.intro')}</Text>
        {orders.length > 0 && (
          <View style={{ gap: 10 }}>
            <Text style={styles.heading} accessibilityRole="header">
              {t('help.about')}
            </Text>
            <View style={styles.chips}>
              {[...orders, null].map((name) => {
                const selected = about === name;
                return (
                  <Pressable
                    key={name ?? 'other'}
                    onPress={() => setAbout(name)}
                    style={[styles.chip, selected && styles.chipOn]}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                  >
                    {selected && <Ionicons name="checkmark" size={16} color={Brand.pink} />}
                    <Text style={styles.chipText}>{name ? t('orders.number', { name }) : t('help.other')}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}
        <MenuGroup>
          <MenuRow icon="paper-plane-outline" text="Telegram" hint={t('help.telegramHint')} onPress={openTelegram} />
          <MenuRow icon="mail-outline" text={t('help.email')} hint={SUPPORT_EMAIL} onPress={openEmail} />
        </MenuGroup>
        <MenuGroup>
          <MenuRow icon="help-circle-outline" text={t('shop.faq')} onPress={() => openSitePage('/pages/faq', t('shop.faq'))} />
        </MenuGroup>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Brand.white },
  content: { padding: 16, paddingBottom: 32, gap: 20 },
  intro: { fontSize: 15, lineHeight: 22, color: Brand.muted },
  heading: { fontSize: 16, fontWeight: '700', color: Brand.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Brand.border,
  },
  chipOn: { borderColor: Brand.pink, backgroundColor: Brand.pinkBg },
  chipText: { flexShrink: 1, fontSize: 14, fontWeight: '600', color: Brand.ink },
});
