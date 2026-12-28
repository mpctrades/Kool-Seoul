import Ionicons from '@expo/vector-icons/Ionicons';
import * as Notifications from 'expo-notifications';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, type ComponentProps } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';

import { Brand } from '@/constants/brand';
import { loadAlerts, useUnreadCount } from '@/lib/alerts';
import { t } from '@/lib/i18n';

type Props = {
  /** The tab's name; without it, the shop's name. */
  title?: string;
  /** Shows a back arrow. */
  onBack?: () => void;
  search?: boolean;
  bell?: boolean;
};

/** iPhone only: the app's own bar on top of a tab. Under the status bar: the screen leaves room for it. */
export function AppBar({ title, onBack, search = false, bell = false }: Props) {
  return (
    <View style={styles.bar}>
      {onBack && <BarButton icon="chevron-back" label={t('common.back')} onPress={onBack} />}
      {title ? (
        <Text style={styles.title} accessibilityRole="header" numberOfLines={1} maxFontSizeMultiplier={1.4}>
          {title}
        </Text>
      ) : (
        <Text style={styles.title} accessibilityRole="header" accessibilityLabel="Kool Seoul" numberOfLines={1} maxFontSizeMultiplier={1.4}>
          Kool <Text style={{ color: Brand.pink }}>Seoul</Text>
        </Text>
      )}
      {search && <BarButton icon="search" label={t('shop.search')} onPress={() => router.push('/search')} />}
      {bell && <FreshBell />}
    </View>
  );
}

function BarButton({ icon, label, onPress }: { icon: ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.button, pressed && { opacity: 0.6 }]} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={24} color={Brand.ink} />
    </Pressable>
  );
}

/** The bell with a count kept up to date: when its tab shows, on coming back to the app, and when an alert arrives. */
function FreshBell() {
  useFocusEffect(useCallback(() => void loadAlerts(), []));
  useEffect(() => {
    const state = AppState.addEventListener('change', (s) => s === 'active' && void loadAlerts());
    const alert = Notifications.addNotificationReceivedListener(() => void loadAlerts());
    return () => {
      state.remove();
      alert.remove();
    };
  }, []);
  return <NotificationBell />;
}

/** Opens the notification centre; the pink number is the unread alerts. */
export function NotificationBell() {
  const unread = useUnreadCount();
  return (
    <Pressable
      onPress={() => router.push('/notifications')}
      style={({ pressed }) => [styles.button, pressed && { opacity: 0.6 }]}
      accessibilityRole="button"
      accessibilityLabel={unread ? t('centre.openUnread', { n: unread }) : t('centre.open')}
    >
      <Ionicons name="notifications-outline" size={24} color={Brand.ink} />
      {unread > 0 && (
        <View style={styles.badge}>
          <Text style={styles.badgeText} maxFontSizeMultiplier={1.3}>
            {unread > 99 ? '99+' : unread}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingLeft: 16,
    paddingRight: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Brand.border,
    backgroundColor: Brand.white,
  },
  title: { flex: 1, fontSize: 22, fontWeight: '800', color: Brand.ink },
  button: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: 3,
    right: 1,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: Brand.pink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 11, fontWeight: '700', color: Brand.white },
});
