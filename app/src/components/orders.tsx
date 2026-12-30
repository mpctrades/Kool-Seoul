import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Fragment, useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { Brand } from '@/constants/brand';
import { t } from '@/lib/i18n';
import { useOrderAccount, type OrderStep } from '@/lib/orders';

/** iPhone only, on top of the Account tab: opens the app's order tracking. */
/** iPhone, above the website's account page: order tracking, help, and deleting the account (Apple: easy to find). */
export function AccountBar() {
  return (
    <View>
      <MyOrdersBar />
      <View style={styles.links}>
        <AccountLink text={t('help.title')} onPress={() => router.push('/help')} />
        <AccountLink text={t('shop.deleteAccount')} onPress={() => router.push('/delete-account')} />
      </View>
    </View>
  );
}

function AccountLink({ text, onPress }: { text: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.link, pressed && { opacity: 0.6 }]} accessibilityRole="link">
      <Text style={styles.linkText} maxFontSizeMultiplier={1.6}>
        {text}
      </Text>
    </Pressable>
  );
}

function MyOrdersBar() {
  return (
    <Pressable onPress={() => router.push('/orders')} style={({ pressed }) => [styles.bar, pressed && { opacity: 0.7 }]} accessibilityRole="link">
      <Ionicons name="cube-outline" size={20} color={Brand.pink} />
      <Text style={styles.barText} maxFontSizeMultiplier={1.6}>
        {t('orders.title')}
      </Text>
      <Ionicons name="chevron-forward" size={18} color={Brand.muted} />
    </Pressable>
  );
}

/** A store page says who is signed in within seconds of the launch; after this long, something is wrong. */
const ACCOUNT_WAIT_MS = 15_000;

/**
 * Shows an order screen only to the account signed in, and starts it afresh for another account. Signed out: asks to
 * sign in. Just launched (an order alert tapped): waits for a store page to say, rather than say "no orders".
 */
export function ForAccount({ children }: { children: ReactNode }) {
  const account = useOrderAccount();
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (account !== undefined) return;
    const timer = setTimeout(() => setLate(true), ACCOUNT_WAIT_MS);
    return () => clearTimeout(timer);
  }, [account]);

  if (account) return <Fragment key={account}>{children}</Fragment>;
  const openAccount = () => router.navigate('/account');
  if (account === null) {
    return <OrdersMessage icon="person-outline" title={t('orders.signInTitle')} text={t('orders.signInText')} button={t('prefs.signIn')} onPress={openAccount} />;
  }
  return late ? (
    <OrdersMessage icon="cloud-offline-outline" text={t('orders.error')} button={t('tabs.account')} onPress={openAccount} />
  ) : (
    <Text style={styles.waiting}>{t('common.loading')}…</Text>
  );
}

export function OrderPicture({ image, size }: { image: string | null; size: number }) {
  return (
    <View style={[styles.picture, { width: size, height: size }]}>
      {image ? (
        <Image source={{ uri: image }} style={styles.image} resizeMode="cover" accessibilityIgnoresInvertColors />
      ) : (
        <Ionicons name="cube-outline" size={size * 0.45} color={Brand.pink} />
      )}
    </View>
  );
}

/** A picture, a sentence and a button, for a screen with nothing to show. */
export function OrdersMessage({ icon, title, text, button, onPress }: {
  icon: ComponentProps<typeof Ionicons>['name'];
  title?: string;
  text: string;
  button: string;
  onPress: () => void;
}) {
  return (
    <View style={styles.message}>
      <Ionicons name={icon} size={44} color={Brand.pink} />
      {!!title && <Text style={styles.messageTitle}>{title}</Text>}
      <Text style={styles.messageText}>{text}</Text>
      <Pressable onPress={onPress} style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]} accessibilityRole="button">
        <Text style={styles.buttonText}>{button}</Text>
      </Pressable>
    </View>
  );
}

export function stepColor(step: OrderStep) {
  if (step === 'cancelled') return Brand.muted;
  return step === 'problem' ? Brand.orange : Brand.pink;
}

const styles = StyleSheet.create({
  waiting: { fontSize: 15, color: Brand.muted, textAlign: 'center', paddingVertical: 32 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: Brand.pinkBg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Brand.border,
  },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', paddingHorizontal: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Brand.border },
  link: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  linkText: { fontSize: 14, fontWeight: '600', color: Brand.muted },
  barText: { flex: 1, fontSize: 15, fontWeight: '700', color: Brand.ink },
  picture: { borderRadius: 12, backgroundColor: Brand.pinkBg, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  message: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 32 },
  messageTitle: { fontSize: 20, fontWeight: '700', color: Brand.ink, textAlign: 'center' },
  messageText: { fontSize: 15, color: Brand.muted, textAlign: 'center' },
  button: { marginTop: 8, backgroundColor: Brand.pink, paddingHorizontal: 28, paddingVertical: 13, borderRadius: 999 },
  buttonText: { color: Brand.white, fontWeight: '700' },
});
