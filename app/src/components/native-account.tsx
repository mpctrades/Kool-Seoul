import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppBar } from '@/components/app-bar';
import { MenuGroup, MenuRow } from '@/components/menu';
import { Brand } from '@/constants/brand';
import { useSignedIn } from '@/lib/account';
import { useUnreadCount } from '@/lib/alerts';
import { t } from '@/lib/i18n';
import { openSitePage } from '@/lib/navigation';

/** iPhone Account tab. The website opens only to sign in and for personal details. Android keeps the website's page. */
export function NativeAccount() {
  const signedIn = useSignedIn();
  const unread = useUnreadCount();
  // The website's page asks to sign in when nobody is. Not known yet (no store page has loaded): "My account" fits both.
  const account = t(signedIn === false ? 'account.signIn' : 'account.mine');
  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <StatusBar style="dark" />
      <AppBar title={t('tabs.account')} bell />
      <ScrollView contentContainerStyle={styles.content}>
        <MenuGroup>
          <MenuRow
            icon="person-circle-outline"
            text={account}
            hint={t(signedIn === false ? 'account.signInHint' : 'account.mineHint')}
            onPress={() => openSitePage('/pages/my-account', account)}
          />
          <MenuRow icon="cube-outline" text={t('orders.title')} onPress={() => router.push('/orders')} />
        </MenuGroup>
        <MenuGroup>
          <MenuRow
            icon="notifications-outline"
            text={t('centre.title')}
            badge={unread}
            label={unread ? t('centre.openUnread', { n: unread }) : undefined}
            onPress={() => router.push('/notifications')}
          />
          <MenuRow icon="options-outline" text={t('centre.settings')} onPress={() => router.push('/alert-settings')} />
        </MenuGroup>
        <MenuGroup>
          <MenuRow icon="chatbubble-ellipses-outline" text={t('help.title')} hint={t('help.hint')} onPress={() => router.push('/help')} />
          <MenuRow icon="shield-checkmark-outline" text={t('shop.privacy')} onPress={() => openSitePage('/pages/app-privacy', t('shop.privacy'))} />
          <MenuRow icon="trash-outline" text={t('shop.deleteAccount')} onPress={() => router.push('/delete-account')} />
        </MenuGroup>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Brand.white },
  content: { padding: 16, paddingBottom: 32, gap: 20 },
});
