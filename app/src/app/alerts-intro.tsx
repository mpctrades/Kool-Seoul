import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState, type ComponentProps } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Brand } from '@/constants/brand';
import { t, type StringKey } from '@/lib/i18n';
import { turnOnNotifications } from '@/lib/notifications';

type Point = { icon: ComponentProps<typeof Ionicons>['name']; text: StringKey };
const FOLLOW: { title: StringKey; points: Point[] } = {
  title: 'intro.followTitle',
  points: [
    { icon: 'time-outline', text: 'intro.followPreorders' },
    { icon: 'musical-notes-outline', text: 'intro.followReleases' },
    { icon: 'calendar-outline', text: 'intro.followConcerts' },
  ],
};
const WISHLIST: { title: StringKey; points: Point[] } = {
  title: 'intro.wishlistTitle',
  points: [
    { icon: 'cube-outline', text: 'intro.wishlistStock' },
    { icon: 'pricetag-outline', text: 'intro.wishlistPrice' },
  ],
};

/**
 * What alerts are for, before the phone's own permission prompt (which iOS shows only once). iPhone only: opened by
 * explainThenAsk() (lib/notifications.ts) at the first follow and the first wishlist item, both already saved.
 */
export default function AlertsIntroRoute() {
  if (Platform.OS !== 'ios') return <Redirect href="/" />;
  return <AlertsIntroScreen />;
}

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

function AlertsIntroScreen() {
  const { reason } = useLocalSearchParams<{ reason?: string }>();
  const { title, points } = reason === 'follow' ? FOLLOW : WISHLIST;
  const [asking, setAsking] = useState(false);

  // The phone's prompt shows over this screen, which closes with the answer, whatever it is.
  const onContinue = () => {
    setAsking(true);
    void turnOnNotifications().then(close);
  };

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.icon}>
          <Ionicons name="notifications-outline" size={44} color={Brand.pink} />
        </View>
        <Text style={styles.title} accessibilityRole="header">
          {t(title)}
        </Text>
        <View style={styles.points}>
          {points.map((p) => (
            <View key={p.text} style={styles.point}>
              <Ionicons name={p.icon} size={22} color={Brand.pink} />
              <Text style={styles.pointText}>{t(p.text)}</Text>
            </View>
          ))}
        </View>
        <Text style={styles.note}>{t('intro.note')}</Text>
      </ScrollView>
      <View style={styles.buttons}>
        <Pressable
          onPress={onContinue}
          disabled={asking}
          style={({ pressed }) => [styles.button, (pressed || asking) && { opacity: 0.7 }]}
          accessibilityRole="button"
        >
          <Text style={styles.buttonText}>{t('intro.continue')}</Text>
        </Pressable>
        <Pressable onPress={close} disabled={asking} style={({ pressed }) => [styles.notNow, pressed && { opacity: 0.6 }]} accessibilityRole="button">
          <Text style={styles.notNowText}>{t('intro.notNow')}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Brand.white },
  content: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 20, padding: 24, paddingTop: 40 },
  icon: { width: 96, height: 96, borderRadius: 48, backgroundColor: Brand.pinkBg, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 24, fontWeight: '800', color: Brand.ink, textAlign: 'center' },
  points: { alignSelf: 'stretch', gap: 16, backgroundColor: Brand.pinkBg, borderRadius: 14, padding: 18 },
  point: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pointText: { flex: 1, fontSize: 15, color: Brand.ink },
  note: { fontSize: 13, color: Brand.muted, textAlign: 'center' },
  buttons: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 16, gap: 4 },
  button: { minHeight: 50, borderRadius: 999, backgroundColor: Brand.pink, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 12 },
  buttonText: { fontSize: 16, fontWeight: '700', color: Brand.white },
  notNow: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  notNowText: { fontSize: 15, fontWeight: '600', color: Brand.muted },
});
