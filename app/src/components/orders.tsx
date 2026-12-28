import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { Brand } from '@/constants/brand';
import type { OrderStep } from '@/lib/orders';

export function OrderPicture({ image, size }: { image: string | null; size: number }) {
  return (
    <View style={[styles.picture, { width: size, height: size }]}>
      {image ? (
        <Image source={{ uri: image }} style={styles.image} resizeMode="cover" accessibilityIgnoresInvertColors />
      ) : (
        <Ionicons name="cube-outline" size={size * 0.45} color={Brand.pink} />
      )}
    </View>
  );
}

/** A picture, a sentence and a button, for a screen with nothing to show. */
export function OrdersMessage({ icon, title, text, button, onPress }: {
  icon: ComponentProps<typeof Ionicons>['name'];
  title?: string;
  text: string;
  button: string;
  onPress: () => void;
}) {
  return (
    <View style={styles.message}>
      <Ionicons name={icon} size={44} color={Brand.pink} />
      {!!title && <Text style={styles.messageTitle}>{title}</Text>}
      <Text style={styles.messageText}>{text}</Text>
      <Pressable onPress={onPress} style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]} accessibilityRole="button">
        <Text style={styles.buttonText}>{button}</Text>
      </Pressable>
    </View>
  );
}

export function stepColor(step: OrderStep) {
  if (step === 'cancelled') return Brand.muted;
  return step === 'problem' ? Brand.orange : Brand.pink;
}

const styles = StyleSheet.create({
  picture: { borderRadius: 12, backgroundColor: Brand.pinkBg, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  message: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 32 },
  messageTitle: { fontSize: 20, fontWeight: '700', color: Brand.ink, textAlign: 'center' },
  messageText: { fontSize: 15, color: Brand.muted, textAlign: 'center' },
  button: { marginTop: 8, backgroundColor: Brand.pink, paddingHorizontal: 28, paddingVertical: 13, borderRadius: 999 },
  buttonText: { color: Brand.white, fontWeight: '700' },
});
