import type { ReactNode } from 'react';
import { Pressable, type PressableProps, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { formatMonth, type MonthKey, shiftMonth } from '@/lib/dates';
import { colors } from '@/lib/theme';

export function MonthSwitcher({ month, onChange }: { month: MonthKey; onChange: (m: MonthKey) => void }) {
  return (
    <View style={styles.monthRow}>
      <IconButton label="‹" onPress={() => onChange(shiftMonth(month, -1))} />
      <Text style={styles.monthText}>{formatMonth(month)}</Text>
      <IconButton label="›" onPress={() => onChange(shiftMonth(month, 1))} />
    </View>
  );
}

export function IconButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={12} style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}>
      <Text style={styles.iconBtnText}>{label}</Text>
    </Pressable>
  );
}

type ButtonProps = Omit<PressableProps, 'children' | 'style'> & {
  title: string;
  variant?: 'primary' | 'secondary' | 'danger';
  style?: ViewStyle;
};

export function Button({ title, variant = 'primary', style, disabled, ...rest }: ButtonProps) {
  return (
    <Pressable
      {...rest}
      disabled={disabled}
      style={({ pressed }) => [
        styles.btn,
        variant === 'primary' && { backgroundColor: colors.accent },
        variant === 'secondary' && { backgroundColor: colors.card },
        variant === 'danger' && { backgroundColor: 'transparent', borderColor: colors.danger, borderWidth: 1 },
        pressed && styles.pressed,
        disabled && { opacity: 0.4 },
        style,
      ]}>
      <Text style={[styles.btnText, variant === 'danger' && { color: colors.danger }]}>{title}</Text>
    </Pressable>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string; color?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <View style={styles.segment}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            style={[styles.segmentItem, active && { backgroundColor: colors.cardPressed }]}>
            <Text style={[styles.segmentText, active && { color: o.color ?? colors.text }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16 },
  monthText: { color: colors.text, fontSize: 18, fontWeight: '600', minWidth: 140, textAlign: 'center' },
  iconBtn: { paddingHorizontal: 12, paddingVertical: 4 },
  iconBtnText: { color: colors.text, fontSize: 26 },
  btn: { borderRadius: 12, paddingVertical: 14, paddingHorizontal: 18, alignItems: 'center' },
  btnText: { color: colors.text, fontSize: 16, fontWeight: '600' },
  segment: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: 10, padding: 3 },
  segmentItem: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center' },
  segmentText: { color: colors.muted, fontSize: 15, fontWeight: '600' },
  card: { backgroundColor: colors.card, borderRadius: 14, padding: 16 },
});
