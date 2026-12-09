import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Brand } from '@/constants/brand';
import { t } from '@/lib/i18n';

/**
 * Friendly full-screen message instead of the browser's own error page:
 *  - offline: no internet on the phone;
 *  - error: the page could not load, or the shop's server answered with an error (5xx).
 */
export function PageErrorScreen({ kind = 'offline', onRetry }: { kind?: 'offline' | 'error'; onRetry: () => void }) {
  const offline = kind === 'offline';
  return (
    <View style={styles.container}>
      <View style={styles.iconCircle}>
        <Ionicons name={offline ? 'cloud-offline-outline' : 'storefront-outline'} size={44} color={Brand.pink} />
      </View>
      <Text style={styles.title}>{t(offline ? 'offline.title' : 'error.title')}</Text>
      <Text style={styles.text}>{t(offline ? 'offline.text' : 'error.text')}</Text>
      <Pressable
        accessibilityRole="button"
        style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]}
        onPress={onRetry}
        hitSlop={8}
      >
        <Text style={styles.buttonText}>{t('offline.retry')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: 32, backgroundColor: Brand.white, gap: 12 },
  iconCircle: { width: 96, height: 96, borderRadius: 48, backgroundColor: Brand.pinkBg, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  title: { fontSize: 20, fontWeight: '700', color: Brand.ink, textAlign: 'center' },
  text: { fontSize: 15, color: Brand.muted, textAlign: 'center' },
  button: { marginTop: 8, backgroundColor: Brand.pink, paddingHorizontal: 28, paddingVertical: 13, borderRadius: 999 },
  buttonText: { color: Brand.white, fontWeight: '700' },
});
