import Ionicons from '@expo/vector-icons/Ionicons';
import * as WebBrowser from 'expo-web-browser';
import { Pressable, StyleSheet, Text } from 'react-native';

import { Brand } from '@/constants/brand';
import { t } from '@/lib/i18n';
import { privateCheckoutUrl } from '@/lib/private-checkout';

/**
 * iPhone only, under the checkout page: opens this same checkout in a Safari sheet over the app, for when
 * Apple Pay or the PayPal window does not work inside the WebView.
 */
export function CheckoutInSafari({ url, onClosed }: { url: string; onClosed: () => void }) {
  const open = async () => {
    try {
      await WebBrowser.openBrowserAsync(await privateCheckoutUrl(url), { controlsColor: Brand.pink, dismissButtonStyle: 'done' });
      onClosed();
    } catch {
      // The sheet could not open: the checkout in the page is still there.
    }
  };
  return (
    <Pressable onPress={open} accessibilityRole="button" style={({ pressed }) => [styles.bar, pressed && { opacity: 0.7 }]}>
      <Ionicons name="compass-outline" size={18} color={Brand.pink} />
      <Text style={styles.text} maxFontSizeMultiplier={1.4}>
        {t('checkout.safari')}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: Brand.pinkBg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Brand.border,
  },
  text: { flexShrink: 1, fontSize: 13, fontWeight: '600', color: Brand.ink },
});
