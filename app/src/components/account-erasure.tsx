import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { SiteWebView, type SiteWebViewHandle } from '@/components/site-webview';
import { Brand } from '@/constants/brand';
import { t } from '@/lib/i18n';
import { callServer, currentCustomerId, onAccountChange } from '@/lib/push-server';

/** Signing out, or the answer after signing in, takes no longer than this. */
const STEP_MS = 30_000;

/** Whether the server can erase the account by itself (older or not set up: the website's form is used instead). */
export async function erasureAvailable(): Promise<boolean> {
  try {
    return (await callServer<{ available?: boolean }>('GET', '/api/account/erasure'))?.available === true;
  } catch {
    return false;
  }
}

type Step =
  /** The request is sent, the website signs the customer out. */
  | 'signing-out'
  /** The customer signs in again (code by email), in the page. */
  | 'sign-in'
  /** Same person: the last question. */
  | 'confirm'
  | 'erasing'
  /** Nothing was deleted: the shop did not answer, or another account signed in. */
  | 'failed'
  | 'other-account';

/**
 * iPhone only: deleting the shop account inside the app (server/src/account-erasure.ts). The customer signs out and in
 * again first, so a phone left open is not enough, then confirms a last time.
 */
export function AccountErasure({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [step, setStep] = useState<Step>(() => (currentCustomerId() ? 'signing-out' : 'failed'));
  const [openOrders, setOpenOrders] = useState(0);
  const request = useRef<{ id: string; customerId: string } | null>(null);
  const stepRef = useRef<Step>(step);
  const webview = useRef<SiteWebViewHandle>(null);
  const [ready, setReady] = useState(false);

  const go = useCallback((next: Step) => {
    stepRef.current = next;
    setStep(next);
  }, []);

  // Ask first, then sign out: the server only counts a sign-out that comes after the request.
  useEffect(() => {
    let gone = false;
    const customerId = currentCustomerId();
    if (!customerId) return;
    callServer<{ requestId: string; openOrders: number | null }>('POST', '/api/account/erasure', {}).then(
      (r) => {
        if (gone) return;
        request.current = { id: r.requestId, customerId };
        setOpenOrders(r.openOrders ?? 0);
        setReady(true);
      },
      () => !gone && go('failed'),
    );
    return () => {
      gone = true;
    };
  }, [go]);

  // The website says who is signed in; each change is registered with the server before the next step.
  useEffect(
    () =>
      onAccountChange((customerId, registered) => {
        if (!request.current) return;
        const now = stepRef.current;
        void registered.then((ok) => {
          if (stepRef.current !== now) return;
          if (!ok) go('failed');
          else if (now === 'signing-out' && customerId === null) {
            go('sign-in');
            webview.current?.goTo(`/customer_authentication/login?return_to=${encodeURIComponent('/pages/my-account')}`);
          } else if (now === 'sign-in' && customerId) go(customerId === request.current?.customerId ? 'confirm' : 'other-account');
          // Signed out, or another account, while the last question is on screen.
          else if (now === 'confirm' && customerId !== request.current?.customerId) go('other-account');
        });
      }),
    [go],
  );

  // The website did not sign out (no connection, a page that never came).
  useEffect(() => {
    if (step !== 'signing-out') return;
    const timer = setTimeout(() => go('failed'), STEP_MS);
    return () => clearTimeout(timer);
  }, [step, go]);

  const cancel = () => {
    void callServer('DELETE', '/api/account/erasure').catch(() => {});
    onCancel();
  };

  const erase = async () => {
    go('erasing');
    try {
      await callServer('POST', '/api/account/erasure/confirm', { requestId: request.current?.id });
      onDone();
    } catch {
      go('failed');
    }
  };
  const ask = () =>
    Alert.alert(t('erase.lastAsk'), t('erase.lastText'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('delete.accountButton'), style: 'destructive', onPress: () => void erase() },
    ]);

  if (step === 'signing-out' || step === 'sign-in') {
    return (
      <View style={styles.fill}>
        <View style={styles.bar}>
          <Text style={styles.barText}>{t(step === 'sign-in' ? 'erase.signIn' : 'erase.signingOut')}</Text>
          <Pressable onPress={cancel} hitSlop={12} accessibilityRole="button">
            <Text style={styles.link}>{t('common.cancel')}</Text>
          </Pressable>
        </View>
        {ready && <SiteWebView ref={webview} path="/account/logout" subPage />}
        {step === 'signing-out' && (
          <View style={styles.cover}>
            <ActivityIndicator size="large" color={Brand.pink} />
          </View>
        )}
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      {step === 'failed' || step === 'other-account' ? (
        <>
          <Text style={styles.title} accessibilityRole="header">
            {t('erase.failedTitle')}
          </Text>
          <Text style={styles.text}>{t(step === 'failed' ? 'erase.failedText' : 'erase.otherAccount')}</Text>
          <Pressable onPress={cancel} style={({ pressed }) => [styles.outline, pressed && styles.pressed]} accessibilityRole="button">
            <Text style={styles.outlineText}>{t('common.back')}</Text>
          </Pressable>
        </>
      ) : (
        <>
          <Text style={styles.title} accessibilityRole="header">
            {t('erase.confirmTitle')}
          </Text>
          {openOrders > 0 && <Text style={styles.warning}>{t('erase.openOrders')}</Text>}
          <Text style={styles.text}>{t('erase.gone')}</Text>
          <Text style={styles.text}>{t('erase.kept')}</Text>
          <Pressable
            onPress={ask}
            disabled={step === 'erasing'}
            style={({ pressed }) => [styles.button, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityState={{ busy: step === 'erasing' }}
          >
            {step === 'erasing' ? <ActivityIndicator color={Brand.white} /> : <Text style={styles.buttonText}>{t('delete.accountButton')}</Text>}
          </Pressable>
          <Pressable
            onPress={cancel}
            disabled={step === 'erasing'}
            style={({ pressed }) => [styles.outline, (pressed || step === 'erasing') && styles.pressed]}
            accessibilityRole="button"
          >
            <Text style={styles.outlineText}>{t('erase.keep')}</Text>
          </Pressable>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: Brand.pinkBg },
  barText: { flex: 1, fontSize: 14, lineHeight: 20, color: Brand.ink },
  link: { fontSize: 14, fontWeight: '700', color: Brand.pink },
  cover: { ...StyleSheet.absoluteFill, top: 60, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.white },
  content: { padding: 20, gap: 16 },
  title: { fontSize: 20, fontWeight: '700', color: Brand.ink },
  text: { fontSize: 15, lineHeight: 22, color: Brand.ink },
  warning: { fontSize: 15, lineHeight: 22, fontWeight: '600', color: Brand.ink, backgroundColor: Brand.pinkBg, borderRadius: 12, padding: 12, overflow: 'hidden' },
  button: { minHeight: 50, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, borderRadius: 999, backgroundColor: Brand.pink },
  buttonText: { fontSize: 16, fontWeight: '700', color: Brand.white, textAlign: 'center' },
  outline: { minHeight: 50, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, borderRadius: 999, borderWidth: 1.5, borderColor: Brand.border },
  outlineText: { fontSize: 16, fontWeight: '700', color: Brand.ink, textAlign: 'center' },
  pressed: { opacity: 0.7 },
});
