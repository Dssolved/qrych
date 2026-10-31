import type { ReactNode } from 'react';
import { Pressable, type PressableProps, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { formatMonth, type MonthKey, shiftMonth } from '@/lib/dates';
import { makeStyles, usePalette } from '@/lib/theme';

import { Icon, type IconName } from './Icon';

export function MonthSwitcher({ month, onChange }: { month: MonthKey; onChange: (m: MonthKey) => void }) {
  const s = useStyles();
  const c = usePalette();
  return (
    <View style={s.monthRow}>
      <IconButton icon="chevronLeft" color={c.muted} onPress={() => onChange(shiftMonth(month, -1))} />
      <Text style={s.monthText}>{formatMonth(month)}</Text>
      <IconButton icon="chevronRight" color={c.muted} onPress={() => onChange(shiftMonth(month, 1))} />
    </View>
  );
}

export function IconButton({
  icon,
  onPress,
  color,
  size = 24,
  label,
}: {
  icon: IconName;
  onPress: () => void;
  color?: string;
  size?: number;
  label?: string;
}) {
  const s = useStyles();
  const c = usePalette();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [s.iconBtn, pressed && { backgroundColor: c.pressed }]}>
      <Icon name={icon} size={size} color={color ?? c.text} />
    </Pressable>
  );
}

type ButtonProps = Omit<PressableProps, 'children' | 'style'> & {
  title: string;
  variant?: 'primary' | 'secondary' | 'danger';
  icon?: IconName;
  style?: ViewStyle;
};

export function Button({ title, variant = 'secondary', icon, style, ...rest }: ButtonProps) {
  const s = useStyles();
  const c = usePalette();
  const fg = variant === 'primary' ? c.onAccent : variant === 'danger' ? c.danger : c.text;
  return (
    <Pressable
      {...rest}
      style={({ pressed }) => [
        s.btn,
        variant === 'primary' && { backgroundColor: c.accent },
        variant === 'secondary' && { backgroundColor: c.surfaceAlt },
        variant === 'danger' && { backgroundColor: 'transparent', borderColor: c.danger, borderWidth: 1 },
        pressed && { opacity: 0.75 },
        style,
      ]}>
      {icon && <Icon name={icon} size={20} color={fg} />}
      <Text style={[s.btnText, { color: fg }]}>{title}</Text>
    </Pressable>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const s = useStyles();
  const c = usePalette();
  return (
    <View style={s.segment}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            style={[s.segmentItem, active && { backgroundColor: c.surface }]}>
            <Text style={[s.segmentText, active && { color: c.text }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const s = useStyles();
  return <View style={[s.card, style]}>{children}</View>;
}

/** Emoji on a soft square tile: category icons in lists. */
export function EmojiTile({ emoji, size = 40 }: { emoji: string; size?: number }) {
  const c = usePalette();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        backgroundColor: c.surfaceAlt,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Text style={{ fontSize: size * 0.5 }}>{emoji}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) =>
  StyleSheet.create({
    monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
    monthText: { color: c.text, fontSize: 18, fontWeight: '600', minWidth: 150, textAlign: 'center' },
    iconBtn: { padding: 8, borderRadius: 20 },
    btn: {
      borderRadius: 14,
      paddingVertical: 14,
      paddingHorizontal: 18,
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'row',
      gap: 8,
    },
    btnText: { fontSize: 16, fontWeight: '600' },
    segment: { flexDirection: 'row', backgroundColor: c.surfaceAlt, borderRadius: 12, padding: 3 },
    segmentItem: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center' },
    segmentText: { color: c.muted, fontSize: 15, fontWeight: '600' },
    card: { backgroundColor: c.surface, borderRadius: 16, padding: 16 },
  }),
);
