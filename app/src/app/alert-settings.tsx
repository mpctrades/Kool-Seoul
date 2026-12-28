import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Brand } from '@/constants/brand';
import { useOnline } from '@/hooks/use-online';
import { isSignedIn } from '@/lib/account';
import { loadPrefs, savedPrefs, savePref, type PrefKey, type Prefs } from '@/lib/alert-prefs';
import { t, type StringKey } from '@/lib/i18n';
import { notificationState, turnOnNotifications } from '@/lib/notifications';

const SECTIONS: { title: StringKey; keys: PrefKey[] }[] = [
  { title: 'prefs.wishlist', keys: ['backInStock', 'priceDrop', 'almostSoldOut', 'newVariants', 'wishlistReminder'] },
  { title: 'prefs.kpop', keys: ['kpopReleases', 'kpopConcerts'] },
  { title: 'prefs.orders', keys: ['orderTracking', 'cartReminder'] },
  { title: 'prefs.news', keys: ['promotions'] },
  { title: 'prefs.quiet', keys: ['quietHours'] },
];

/** Alert settings: iPhone only (opened from the notification centre and Shop → More). */
export default function AlertSettingsRoute() {
  if (Platform.OS !== 'ios') return <Redirect href="/" />;
  return <AlertSettingsScreen />;
}

function AlertSettingsScreen() {
  const online = useOnline();
  // Last values seen, shown at once; replaced by the server's.
  const [prefs, setPrefs] = useState<Prefs | null>(savedPrefs);
  const [status, setStatus] = useState<'loading' | 'ok' | 'error'>('loading');
  const [saving, setSaving] = useState<Partial<Record<PrefKey, boolean>>>({});
  const [message, setMessage] = useState('');
  const [alerts, setAlerts] = useState<'on' | 'ask' | 'settings'>('on');
  const messageTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Loads from the server. The status changes only when it answers (the first one starts as 'loading').
  const load = useCallback(() => {
    loadPrefs()
      .then((p) => {
        setPrefs(p);
        setStatus('ok');
      })
      .catch(() => setStatus('error'));
  }, []);
  const retry = () => {
    setStatus('loading');
    load();
  };
  const checkAlerts = useCallback(() => void notificationState().then(setAlerts), []);

  useFocusEffect(
    useCallback(() => {
      load();
      checkAlerts();
    }, [load, checkAlerts]),
  );
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && checkAlerts());
    return () => sub.remove();
  }, [checkAlerts]);
  useEffect(() => {
    if (online && status === 'error') load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);
  useEffect(() => () => clearTimeout(messageTimer.current), []);

  const showMessage = (text: string) => {
    setMessage(text);
    clearTimeout(messageTimer.current);
    messageTimer.current = setTimeout(() => setMessage(''), 4000);
  };

  // Saved at once; put back with a short message when the server did not take it.
  const toggle = async (key: PrefKey, value: boolean) => {
    if (!prefs) return;
    const before = prefs[key];
    setPrefs((p) => (p ? { ...p, [key]: value } : p));
    setSaving((s) => ({ ...s, [key]: true }));
    try {
      const saved = await savePref(key, value);
      setPrefs((p) => (p ? { ...p, [key]: saved[key] } : saved));
    } catch {
      setPrefs((p) => (p ? { ...p, [key]: before } : p));
      showMessage(t('prefs.saveFailed'));
    } finally {
      setSaving((s) => ({ ...s, [key]: false }));
    }
  };

  // Changes need the server: not while offline, nor before it has answered once.
  const canChange = online && status === 'ok';
  const signedIn = isSignedIn();

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen options={{ title: t('prefs.title'), headerBackButtonDisplayMode: 'minimal' }} />
      {!prefs ? (
        <View style={styles.center}>
          {status === 'error' || !online ? (
            <>
              <Ionicons name="cloud-offline-outline" size={40} color={Brand.muted} />
              <Text style={styles.centerText}>{online ? t('prefs.error') : t('prefs.offline')}</Text>
              <Pressable onPress={retry} style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]} accessibilityRole="button" hitSlop={8}>
                <Text style={styles.buttonText}>{t('centre.retry')}</Text>
              </Pressable>
            </>
          ) : (
            <ActivityIndicator color={Brand.pink} />
          )}
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {!online ? (
            <Notice icon="cloud-offline-outline" text={t('prefs.offline')} />
          ) : status === 'error' ? (
            <Notice icon="alert-circle-outline" text={t('prefs.error')} onRetry={retry} />
          ) : null}
          {!!message && <Notice icon="alert-circle-outline" text={message} pink />}
          {alerts !== 'on' && (
            <View style={styles.banner}>
              <Ionicons name="notifications-outline" size={20} color={Brand.pink} />
              <Text style={styles.bannerText}>{t('prefs.alertsOff')}</Text>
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
          {SECTIONS.map((section) => (
            <View key={section.title}>
              <Text style={styles.groupTitle}>{t(section.title).toUpperCase()}</Text>
              <View style={styles.list}>
                {section.keys.map((key, i) => (
                  <View key={key} style={[styles.row, i === section.keys.length - 1 && styles.rowLast]}>
                    <View style={styles.rowText}>
                      <Text style={styles.label}>{t(`prefs.${key}` as StringKey)}</Text>
                      <Text style={styles.hint}>{t(`prefs.${key}Hint` as StringKey)}</Text>
                      {key === 'orderTracking' && !signedIn && (
                        <View style={styles.signInLine}>
                          <Text style={styles.hint}>{t('prefs.orderSignIn')} </Text>
                          <Pressable
                            onPress={() => {
                              if (router.canDismiss()) router.dismissAll();
                              router.navigate('/account');
                            }}
                            hitSlop={8}
                            accessibilityRole="link"
                          >
                            <Text style={styles.link}>{t('prefs.signIn')}</Text>
                          </Pressable>
                        </View>
                      )}
                    </View>
                    <Switch
                      value={prefs[key]}
                      onValueChange={(v) => void toggle(key, v)}
                      disabled={!canChange || !!saving[key]}
                      trackColor={{ true: Brand.pink, false: Brand.border }}
                      accessibilityLabel={t(`prefs.${key}` as StringKey)}
                    />
                  </View>
                ))}
              </View>
            </View>
          ))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function Notice({ icon, text, onRetry, pink }: { icon: 'cloud-offline-outline' | 'alert-circle-outline'; text: string; onRetry?: () => void; pink?: boolean }) {
  return (
    <View style={[styles.notice, pink && { backgroundColor: Brand.pinkBg }]} accessibilityLiveRegion="polite" accessibilityRole="alert">
      <Ionicons name={icon} size={18} color={pink ? Brand.pink : Brand.muted} />
      <Text style={styles.noticeText}>{text}</Text>
      {onRetry && (
        <Pressable onPress={onRetry} hitSlop={8} accessibilityRole="button">
          <Text style={styles.link}>{t('centre.retry')}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Brand.white },
  content: { padding: 16, paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  centerText: { fontSize: 15, color: Brand.muted, textAlign: 'center' },
  button: { marginTop: 8, backgroundColor: Brand.pink, paddingHorizontal: 28, paddingVertical: 13, borderRadius: 999 },
  buttonText: { color: Brand.white, fontWeight: '700' },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Brand.surface, borderRadius: 14, padding: 12, marginBottom: 12 },
  noticeText: { flex: 1, fontSize: 13, color: Brand.ink },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Brand.pinkBg, borderRadius: 14, padding: 12, marginBottom: 12 },
  bannerText: { flex: 1, fontSize: 13, color: Brand.ink },
  bannerButton: { backgroundColor: Brand.pink, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  bannerButtonText: { color: Brand.white, fontSize: 13, fontWeight: '700' },
  groupTitle: { fontSize: 12, fontWeight: '700', color: Brand.muted, letterSpacing: 0.5, marginTop: 16, marginBottom: 8 },
  list: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: Brand.border, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Brand.border },
  rowLast: { borderBottomWidth: 0 },
  rowText: { flex: 1, gap: 2 },
  label: { fontSize: 15, fontWeight: '600', color: Brand.ink },
  hint: { fontSize: 13, color: Brand.muted },
  signInLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', marginTop: 4 },
  link: { fontSize: 13, fontWeight: '700', color: Brand.pink },
});
