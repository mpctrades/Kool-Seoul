import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { Brand } from '@/constants/brand';
import { isSignedIn } from '@/lib/account';
import { savedPrefs } from '@/lib/alert-prefs';
import { t } from '@/lib/i18n';
import { askOnProductAlert, notificationState, turnOnNotifications } from '@/lib/notifications';
import { setAlertsOf, useProductAlerts, type ProductAlertKey } from '@/lib/product-alerts';
import { saveProductAlert } from '@/lib/push-server';
import { removeFromWishlist, saveOnPage, useWishlist } from '@/lib/wishlist';

/** The page has this long to report the saved product. */
const SAVE_MS = 4000;

const SWITCHES = [
  { key: 'backInStock', text: 'product.backInStock' },
  { key: 'priceDrop', text: 'product.priceDrop' },
] as const;

/**
 * iPhone only, under a product's web page (never over it, so the page's own buttons stay reachable): the wishlist heart
 * and this product's alerts. Alerts belong to saved products: switching one on saves the product with that alert.
 */
export function ProductPanel({ handle, run }: { handle: string; run: (js: string) => void }) {
  const saved = useWishlist().includes(handle);
  const alerts = useProductAlerts(handle);
  const [open, setOpen] = useState(false);
  // Asked the page to save it: shown as saved until the page's answer, or the time is up.
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [phone, setPhone] = useState<'on' | 'ask' | 'settings'>('on');
  const [shopOff, setShopOff] = useState<Record<ProductAlertKey, boolean>>({ backInStock: false, priceDrop: false });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  // What can stop an alert: notifications off on the phone, or this kind of alert off in Alert settings.
  const check = useCallback(() => {
    void notificationState().then(setPhone);
    const prefs = savedPrefs();
    setShopOff({ backInStock: prefs?.backInStock === false, priceDrop: prefs?.priceDrop === false });
  }, []);
  useFocusEffect(check);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => sub.remove();
  }, [check]);

  const on = saved || saving;
  const save = () => {
    // A guest is asked to sign in by the page: not saved until then.
    if (isSignedIn()) {
      setSaving(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setSaving(false), SAVE_MS);
    }
    saveOnPage(handle, run);
  };
  const toggleHeart = () => {
    setFailed(false);
    if (saved) {
      clearTimeout(timer.current);
      setSaving(false);
      removeFromWishlist(handle);
    } else if (!saving) {
      setAlertsOf(handle, { backInStock: true, priceDrop: true });
      save();
    }
  };
  const toggleAlert = (key: ProductAlertKey, value: boolean) => {
    setFailed(false);
    if (!on) {
      setAlertsOf(handle, { backInStock: key === 'backInStock', priceDrop: key === 'priceDrop' });
      save(); // the first product saved also explains alerts, then asks (lib/notifications.ts)
      return;
    }
    void saveProductAlert(handle, key, value).catch(() => setFailed(true));
    if (value) void askOnProductAlert();
  };

  const active = SWITCHES.filter((s) => on && alerts[s.key]);
  const blocked = active.some((s) => shopOff[s.key]);
  return (
    <View style={styles.panel}>
      <View style={styles.bar}>
        <Pressable
          onPress={toggleHeart}
          style={({ pressed }) => [styles.heart, pressed && { opacity: 0.6 }]}
          accessibilityRole="button"
          accessibilityState={{ selected: on }}
          accessibilityLabel={t(on ? 'product.unsaveA11y' : 'product.saveA11y')}
        >
          <Ionicons name={on ? 'heart' : 'heart-outline'} size={24} color={Brand.pink} />
          <Text style={styles.text} maxFontSizeMultiplier={1.6}>
            {t(on ? 'product.saved' : 'product.save')}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setOpen(!open)}
          style={({ pressed }) => [styles.alerts, pressed && { opacity: 0.6 }]}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
        >
          <Ionicons name={active.length ? 'notifications' : 'notifications-outline'} size={22} color={active.length ? Brand.pink : Brand.ink} />
          <Text style={styles.text} maxFontSizeMultiplier={1.6}>
            {t('product.alerts')}
          </Text>
          <Ionicons name={open ? 'chevron-down' : 'chevron-up'} size={18} color={Brand.muted} />
        </Pressable>
      </View>
      {open && (
        <View style={styles.switches}>
          {SWITCHES.map((s) => (
            <View key={s.key} style={styles.row}>
              <Text style={styles.rowText} maxFontSizeMultiplier={1.8} accessible={false}>
                {t(s.text)}
              </Text>
              <Switch
                value={on && alerts[s.key]}
                onValueChange={(v) => toggleAlert(s.key, v)}
                trackColor={{ true: Brand.pink }}
                accessibilityLabel={t(s.text)}
              />
            </View>
          ))}
          {failed ? (
            <Text style={styles.note} accessibilityLiveRegion="polite">
              {t('prefs.saveFailed')}
            </Text>
          ) : active.length > 0 && phone !== 'on' ? (
            <NoteLink
              text={t('product.phoneOff')}
              link={t('wishlist.alertsOn')}
              onPress={() => (phone === 'ask' ? router.push({ pathname: '/alerts-intro', params: { reason: 'wishlist' } }) : void turnOnNotifications())}
            />
          ) : blocked ? (
            <NoteLink text={t('product.shopOff')} link={t('centre.settings')} onPress={() => router.push('/alert-settings')} />
          ) : (
            !on && <Text style={styles.note}>{t('product.hint')}</Text>
          )}
        </View>
      )}
    </View>
  );
}

function NoteLink({ text, link, onPress }: { text: string; link: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.noteLink, pressed && { opacity: 0.6 }]} accessibilityRole="button">
      <Text style={styles.note} maxFontSizeMultiplier={1.8}>
        {text} <Text style={styles.link}>{link}</Text>
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Brand.border, backgroundColor: Brand.white },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 },
  heart: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingHorizontal: 8 },
  alerts: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingHorizontal: 8 },
  text: { flexShrink: 1, fontSize: 15, fontWeight: '600', color: Brand.ink },
  switches: { paddingHorizontal: 16, paddingBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 46 },
  rowText: { flex: 1, fontSize: 15, color: Brand.ink },
  note: { fontSize: 13, color: Brand.muted },
  noteLink: { minHeight: 44, justifyContent: 'center' },
  link: { fontWeight: '700', color: Brand.pink },
});
