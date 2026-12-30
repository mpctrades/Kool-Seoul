import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AccountErasure, erasureAvailable } from '@/components/account-erasure';
import { SiteWebView } from '@/components/site-webview';
import { Brand } from '@/constants/brand';
import { useSignedIn } from '@/lib/account';
import { forgetPrefs } from '@/lib/alert-prefs';
import { forgetAlerts } from '@/lib/alerts';
import { t } from '@/lib/i18n';
import { forgetFollows } from '@/lib/kpop';
import { openSitePage } from '@/lib/navigation';
import { forgetOrders } from '@/lib/orders';
import { deleteServerData } from '@/lib/push-server';
import { forgetPhotoConsent } from '@/lib/photo-consent';
import { clearRecentSearches } from '@/lib/recent-searches';
import { clearWishlist } from '@/lib/wishlist';

/** Delete my account: iPhone only (Android opens the website's page). */
export default function DeleteAccountRoute() {
  if (Platform.OS !== 'ios') return <Redirect href="/shop" />;
  return <DeleteAccountScreen />;
}

/**
 * Two different things, each with its own confirmation:
 *  - the shop account: erased by Shopify after a new sign-in (components/account-erasure.tsx) when the server offers it;
 *    otherwise the shop's team does it, from the form on the website's page, which this screen opens;
 *  - the app's data on the alerts server: erased at once by the server.
 */
function DeleteAccountScreen() {
  const [app, setApp] = useState<'idle' | 'deleting' | 'done' | 'failed'>('idle');

  // null: not known yet.
  const [automatic, setAutomatic] = useState<boolean | null>(null);
  const [account, setAccount] = useState<'idle' | 'erasing' | 'done'>('idle');
  const signedIn = useSignedIn();
  useEffect(() => {
    void erasureAvailable().then(setAutomatic);
  }, []);

  const startErasure = () =>
    signedIn
      ? Alert.alert(t('delete.accountAsk'), t('erase.askText'), [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('delete.continue'), style: 'destructive', onPress: () => setAccount('erasing') },
        ])
      : Alert.alert(t('erase.signInFirst'), t('erase.signInFirstText'), [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('prefs.signIn'), onPress: () => router.navigate('/account') },
        ]);

  /** The account is being erased: nothing of it stays on this iPhone either. */
  const accountErased = () => {
    clearWishlist();
    setAccount('done');
    void deleteApp();
  };

  const askAccount = () =>
    Alert.alert(t('delete.accountAsk'), t('delete.accountAskText'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('delete.continue'), style: 'destructive', onPress: () => openSitePage('/pages/delete-account#delete-request', t('shop.deleteAccount')) },
    ]);

  const deleteApp = async () => {
    setApp('deleting');
    try {
      await deleteServerData();
      forgetAlerts();
      forgetPrefs();
      forgetOrders();
      forgetFollows();
      clearRecentSearches();
      forgetPhotoConsent();
      setApp('done');
    } catch {
      setApp('failed');
    }
  };
  const askApp = () =>
    Alert.alert(t('delete.appAsk'), t('delete.appAskText'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('delete.appButton'), style: 'destructive', onPress: () => void deleteApp() },
    ]);

  const title = <Stack.Screen options={{ title: t('shop.deleteAccount'), headerBackButtonDisplayMode: 'minimal', headerBackTitle: t('common.back') }} />;
  if (account === 'erasing') {
    return (
      <SafeAreaView style={styles.screen} edges={['bottom']}>
        {title}
        <AccountErasure onDone={accountErased} onCancel={() => setAccount('idle')} />
      </SafeAreaView>
    );
  }
  if (account === 'done') {
    return (
      <SafeAreaView style={styles.screen} edges={['bottom']}>
        {title}
        <View style={styles.content}>
          <View style={styles.result} accessible accessibilityLiveRegion="polite">
            <Ionicons name="checkmark-circle" size={26} color={Brand.pink} />
            <Text style={styles.title}>{t('erase.doneTitle')}</Text>
          </View>
          <Text style={styles.text}>{t('erase.doneText')}</Text>
        </View>
        {/* Signs the customer out of the website on this iPhone. */}
        <View style={styles.hidden} pointerEvents="none" accessibilityElementsHidden>
          <SiteWebView path="/account/logout" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      {title}
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.title} accessibilityRole="header">
            {t('delete.accountTitle')}
          </Text>
          <Text style={styles.text}>{t('delete.accountText')}</Text>
          {(automatic ? [t('erase.step1'), t('erase.step2'), t('erase.step3')] : [t('delete.step1'), t('delete.step2'), t('delete.step3')]).map((step, i) => (
            <View key={i} style={styles.step} accessible>
              <Text style={styles.stepNumber}>{i + 1}</Text>
              <Text style={[styles.text, { flex: 1 }]}>{step}</Text>
            </View>
          ))}
          <Pressable
            onPress={automatic ? startErasure : askAccount}
            disabled={automatic === null}
            style={({ pressed }) => [styles.button, (pressed || automatic === null) && { opacity: 0.8 }]}
            accessibilityRole="button"
          >
            <Text style={styles.buttonText}>{t('delete.accountButton')}</Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.title} accessibilityRole="header">
            {t('delete.appTitle')}
          </Text>
          <Text style={styles.text}>{t('delete.appText')}</Text>
          <Text style={styles.text}>{t('delete.appAgain')}</Text>
          {app === 'done' ? (
            <View style={styles.result} accessible accessibilityLiveRegion="polite">
              <Ionicons name="checkmark-circle" size={22} color={Brand.pink} />
              <Text style={styles.resultText}>{t('delete.appDone')}</Text>
            </View>
          ) : (
            <>
              {app === 'failed' && <Text style={styles.failed}>{t('delete.appFailed')}</Text>}
              <Pressable
                onPress={askApp}
                disabled={app === 'deleting'}
                style={({ pressed }) => [styles.outline, pressed && { opacity: 0.7 }]}
                accessibilityRole="button"
                accessibilityState={{ busy: app === 'deleting' }}
              >
                {app === 'deleting' ? <ActivityIndicator color={Brand.pink} /> : <Text style={styles.outlineText}>{t('delete.appButton')}</Text>}
              </Pressable>
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Brand.white },
  content: { padding: 16, paddingBottom: 32, gap: 16 },
  card: { gap: 12, padding: 16, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: Brand.border },
  title: { fontSize: 18, fontWeight: '700', color: Brand.ink },
  step: { flexDirection: 'row', gap: 10 },
  stepNumber: { fontSize: 15, lineHeight: 22, fontWeight: '700', color: Brand.pink },
  text: { fontSize: 15, lineHeight: 22, color: Brand.muted },
  button: { minHeight: 50, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 12, borderRadius: 999, backgroundColor: Brand.pink },
  buttonText: { fontSize: 16, fontWeight: '700', color: Brand.white, textAlign: 'center' },
  outline: { minHeight: 50, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 12, borderRadius: 999, borderWidth: 1.5, borderColor: Brand.pink },
  outlineText: { fontSize: 16, fontWeight: '700', color: Brand.pink, textAlign: 'center' },
  result: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  resultText: { flex: 1, fontSize: 15, fontWeight: '600', color: Brand.ink },
  hidden: { height: 1, opacity: 0, overflow: 'hidden' },
  failed: { fontSize: 15, fontWeight: '600', color: Brand.ink },
});
