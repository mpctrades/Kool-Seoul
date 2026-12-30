import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { SectionTitle } from '@/components/kpop';
import { Brand } from '@/constants/brand';
import { savedPrefs } from '@/lib/alert-prefs';
import { t } from '@/lib/i18n';
import type { ArtistAlertKey, ArtistAlerts } from '@/lib/kpop';

// The server also has "last day of a pre-order" (preorderLastDay). Not offered: no product has a closing date, so it never comes.
const SWITCHES = [
  { key: 'releases', text: 'kpop.alertReleases', hint: null },
  { key: 'merch', text: 'kpop.alertMerch', hint: null },
  { key: 'backInStock', text: 'kpop.alertBackInStock', hint: 'kpop.alertBackInStockHint' },
] as const;

/** iPhone only: the alert switches of one followed artist, on its page. */
export function ArtistAlertSwitches({ alerts, failed, onChange }: { alerts: ArtistAlerts; failed: boolean; onChange: (key: ArtistAlertKey, value: boolean) => void }) {
  // The switch for all artists in Alert settings stops these whatever is chosen here.
  const [allOff, setAllOff] = useState(false);
  useFocusEffect(useCallback(() => setAllOff(savedPrefs()?.kpopReleases === false), []));

  return (
    <View>
      <SectionTitle title={t('kpop.artistAlerts')} />
      <View style={styles.box}>
        {SWITCHES.map((s) => (
          <View key={s.key} style={styles.row}>
            <View style={styles.texts} accessible={false}>
              <Text style={styles.text}>{t(s.text)}</Text>
              {s.hint && <Text style={styles.note}>{t(s.hint)}</Text>}
            </View>
            <Switch
              value={alerts[s.key]}
              onValueChange={(v) => onChange(s.key, v)}
              trackColor={{ true: Brand.pink }}
              accessibilityLabel={t(s.text)}
              accessibilityHint={s.hint ? t(s.hint) : undefined}
            />
          </View>
        ))}
        {failed && (
          <Text style={[styles.note, styles.failed]} accessibilityLiveRegion="polite">
            {t('prefs.saveFailed')}
          </Text>
        )}
        {allOff && (
          <Pressable onPress={() => router.push('/alert-settings')} style={({ pressed }) => [styles.link, pressed && { opacity: 0.6 }]} accessibilityRole="button">
            <Text style={styles.note}>
              {t('kpop.alertsShopOff')} <Text style={styles.linkText}>{t('centre.settings')}</Text>
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: Brand.surface, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 4 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 50, paddingVertical: 6 },
  texts: { flex: 1, gap: 2 },
  text: { fontSize: 15, color: Brand.ink },
  note: { fontSize: 13, color: Brand.muted },
  failed: { paddingBottom: 10 },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { fontWeight: '700', color: Brand.pink },
});
