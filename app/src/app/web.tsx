import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Platform, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SiteWebView, type SiteWebViewHandle } from '@/components/site-webview';
import { Brand } from '@/constants/brand';
import { PHOTO_SEARCH_SCRIPT } from '@/lib/app-mode';
import { t } from '@/lib/i18n';

/** Any page of the website opened from the Shop menu. Only paths on koolseoul.com. */
export default function WebScreen() {
  const { path = '/', title, open } = useLocalSearchParams<{ path?: string; title?: string; open?: string }>();
  const safePath = path.startsWith('/') && !path.startsWith('//') ? path : '/';
  const webview = useRef<SiteWebViewHandle>(null);
  // The header arrow goes back in the website first, like the phone's Back button.
  const [canGoBack, setCanGoBack] = useState(false);
  // After a tap inside the page (a product, another list), the header shows that page's name, not the menu's.
  const [pageTitle, setPageTitle] = useState('');
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: Brand.white }} edges={['bottom']}>
      <Stack.Screen
        options={{
          title: (canGoBack && pageTitle) || title || 'Kool Seoul',
          headerLeft: canGoBack
            ? () => (
                <Pressable
                  onPress={() => webview.current?.goBack()}
                  hitSlop={12}
                  accessibilityRole="button"
                  accessibilityLabel={t('common.back')}
                  style={{ marginRight: Platform.OS === 'android' ? 24 : 8 }}
                >
                  <Ionicons name={Platform.OS === 'ios' ? 'chevron-back' : 'arrow-back'} size={24} color={Brand.ink} />
                </Pressable>
              )
            : undefined,
          // iPhone: no "(tabs)" next to the back arrow, and swiping from the left edge goes back in the website
          // first, like the arrow (the screen itself closes by swipe once there is no page left to go back to).
          // The site's header is hidden on iPhone: search is the app's.
          ...(Platform.OS === 'ios' && {
            headerBackButtonDisplayMode: 'minimal' as const,
            gestureEnabled: !canGoBack,
            headerRight: () => (
              <Pressable
                onPress={() => router.push('/search')}
                style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
                accessibilityRole="button"
                accessibilityLabel={t('shop.search')}
              >
                <Ionicons name="search" size={22} color={Brand.ink} />
              </Pressable>
            ),
          }),
        }}
      />
      <SiteWebView ref={webview} path={safePath} onCanGoBackChange={setCanGoBack} onTitleChange={setPageTitle} subPage firstPageScript={Platform.OS === 'ios' && open === 'photo' ? PHOTO_SEARCH_SCRIPT : undefined} />
    </SafeAreaView>
  );
}
