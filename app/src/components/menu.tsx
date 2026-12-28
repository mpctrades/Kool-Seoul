import Ionicons from '@expo/vector-icons/Ionicons';
import { Children, type ComponentProps, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Brand } from '@/constants/brand';

/** iPhone only: a rounded list of rows (Account, Help). */
export function MenuGroup({ children }: { children: ReactNode }) {
  return (
    <View style={styles.group}>
      {Children.toArray(children).map((row, i) => (
        <View key={i} style={i > 0 && styles.line}>
          {row}
        </View>
      ))}
    </View>
  );
}

type RowProps = {
  icon: ComponentProps<typeof Ionicons>['name'];
  text: string;
  hint?: string;
  /** A number to notice (unread notifications), with what VoiceOver says for the row. */
  badge?: number;
  label?: string;
  onPress: () => void;
};

export function MenuRow({ icon, text, hint, badge = 0, label, onPress }: RowProps) {
  return (
    <Pressable style={({ pressed }) => [styles.row, pressed && { backgroundColor: Brand.surface }]} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={22} color={Brand.pink} />
      <View style={styles.texts}>
        <Text style={styles.text}>{text}</Text>
        {!!hint && <Text style={styles.hint}>{hint}</Text>}
      </View>
      {badge > 0 && (
        <View style={styles.badge}>
          <Text style={styles.badgeText} maxFontSizeMultiplier={1.4}>
            {badge > 99 ? '99+' : badge}
          </Text>
        </View>
      )}
      <Ionicons name="chevron-forward" size={18} color={Brand.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: Brand.border, overflow: 'hidden' },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Brand.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, paddingHorizontal: 16, paddingVertical: 10 },
  texts: { flex: 1, gap: 2 },
  text: { fontSize: 16, color: Brand.ink },
  hint: { fontSize: 13, color: Brand.muted },
  badge: { minWidth: 22, borderRadius: 11, paddingHorizontal: 6, paddingVertical: 2, backgroundColor: Brand.pink, alignItems: 'center' },
  badgeText: { fontSize: 12, fontWeight: '700', color: Brand.white },
});
