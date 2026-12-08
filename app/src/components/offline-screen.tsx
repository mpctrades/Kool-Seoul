import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Brand } from '@/constants/brand';
import { t } from '@/lib/i18n';

export function OfflineScreen({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={styles.container}>
      <Ionicons name="cloud-offline-outline" size={48} color={Brand.muted} />
      <Text style={styles.title}>{t('offline.title')}</Text>
      <Text style={styles.text}>{t('offline.text')}</Text>
      <Pressable accessibilityRole="button" style={styles.button} onPress={onRetry}>
        <Text style={styles.buttonText}>{t('offline.retry')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: 32, backgroundColor: Brand.white, gap: 12 },
  title: { fontSize: 20, fontWeight: '700', color: Brand.ink },
  text: { fontSize: 15, color: Brand.muted, textAlign: 'center' },
  button: { marginTop: 8, backgroundColor: Brand.pink, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 999 },
  buttonText: { color: Brand.white, fontWeight: '700' },
});
