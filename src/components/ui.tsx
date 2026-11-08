import { type ReactNode, useEffect, useState } from 'react';
import { type PressableProps, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useDoubleTap } from '@/hooks/useDoubleTap';
import { formatMonth, type MonthKey, monthKey, shiftMonth } from '@/lib/dates';
import { categoryColor, makeStyles, usePalette } from '@/lib/theme';

import { Icon, type IconName } from './Icon';
import { PeriodSwap } from './PeriodSwap';
import { Tap } from './Tap';
import { useLocale } from '@/i18n';

/** ‹ month ›; the label swaps with the same slide + fade as the month's content (dir, see PeriodSwap), a double tap on it goes to the current month. */
export function MonthSwitcher({
  month,
  onChange,
  dir = 0,
}: {
  month: MonthKey;
  onChange: (m: MonthKey) => void;
  dir?: -1 | 0 | 1;
}) {
  const s = useStyles();
  const c = usePalette();
  const loc = useLocale();
  const doubleTap = useDoubleTap(() => onChange(monthKey(new Date())));
  return (
    <View style={s.monthRow}>
      <IconButton icon="chevronLeft" color={c.muted} onPress={() => onChange(shiftMonth(month, -1))} />
      <Tap onPress={doubleTap} scaleTo={1} hitSlop={8}>
        <PeriodSwap periodKey={month} dir={dir} render={(m) => <Text style={s.monthText}>{formatMonth(m, loc)}</Text>} />
      </Tap>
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
    <Tap onPress={onPress} hitSlop={8} accessibilityRole="button" accessibilityLabel={label} scaleTo={0.85} style={s.iconBtn}>
      <Icon name={icon} size={size} color={color ?? c.text} />
    </Tap>
  );
}

type ButtonProps = Omit<PressableProps, 'children' | 'style'> & {
  title: string;
  variant?: 'primary' | 'secondary' | 'danger';
  icon?: IconName;
  /** in place of an icon, when it has to be a picture */
  leading?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

export function Button({ title, variant = 'secondary', icon, leading, style, disabled, ...rest }: ButtonProps) {
  const s = useStyles();
  const c = usePalette();
  const fg = variant === 'primary' ? c.onAccent : variant === 'danger' ? c.danger : c.text;
  return (
    <Tap
      {...rest}
      disabled={disabled}
      scaleTo={0.97}
      style={[
        s.btn,
        variant === 'primary' && { backgroundColor: c.accent },
        variant === 'secondary' && { backgroundColor: c.surfaceAlt },
        variant === 'danger' && { backgroundColor: 'transparent', borderColor: c.danger, borderWidth: 1 },
        disabled && { opacity: 0.5 },
        style,
      ]}>
      {leading}
      {icon && <Icon name={icon} size={20} color={fg} />}
      {/* one line: Android measured a semibold label too short and wrapped its last word out of sight */}
      <Text style={[s.btnText, { color: fg }]} numberOfLines={1}>
        {title}
      </Text>
    </Tap>
  );
}

/** Segmented control with a sliding thumb. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string; color?: string; icon?: IconName }[];
  onChange: (v: T) => void;
}) {
  const s = useStyles();
  const c = usePalette();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const segment = width / options.length;
  const x = useSharedValue(0);
  const placed = useSharedValue(false);

  useEffect(() => {
    if (!segment) return;
    // first layout: just put the thumb in place; later: ease without overshoot so it never leaves the track
    if (!placed.get()) {
      x.set(index * segment);
      placed.set(true);
    } else {
      x.set(withTiming(index * segment, { duration: 220, easing: Easing.out(Easing.cubic) }));
    }
  }, [index, segment, x, placed]);

  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));

  return (
    <View style={s.segment} onLayout={(e) => setWidth(e.nativeEvent.layout.width - 6)}>
      {width > 0 && <Animated.View style={[s.thumb, { width: segment }, thumb]} />}
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Tap key={o.value} onPress={() => onChange(o.value)} scaleTo={0.97} style={s.segmentItem}>
            <View style={s.segmentLabel}>
              {o.icon && <Icon name={o.icon} size={16} color={active ? (o.color ?? c.text) : c.muted} />}
              <Text style={[s.segmentText, active && { color: o.color ?? c.text }]}>{o.label}</Text>
            </View>
          </Tap>
        );
      })}
    </View>
  );
}

/**
 * On / off switch in the palette: off — an outlined track with a muted knob, on — the accent
 * track with the onAccent knob, so both states read clearly in both themes (the system Switch's
 * track almost vanished on the dark background). Display only: the whole row it sits in is the
 * Tap, and that row carries the accessibility role.
 */
export function Toggle({ value }: { value: boolean }) {
  const s = useStyles();
  const c = usePalette();
  const on = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    on.set(withTiming(value ? 1 : 0, { duration: 150, easing: Easing.out(Easing.cubic) }));
  }, [value, on]);
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: on.get() * 20 }] }));
  return (
    <View style={[s.toggle, value ? { backgroundColor: c.accent, borderColor: c.accent } : { borderColor: c.muted }]}>
      <Animated.View style={[s.knob, { backgroundColor: value ? c.onAccent : c.muted }, knob]} />
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const s = useStyles();
  return <View style={[s.card, style]}>{children}</View>;
}

/** Emoji on a soft square tile tinted with the category color (neutral when no category). */
export function EmojiTile({ emoji, colorKey, size = 40 }: { emoji: string; colorKey?: string | null; size?: number }) {
  const c = usePalette();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        backgroundColor: colorKey ? categoryColor(c, colorKey).tint : c.surfaceAlt,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Text style={{ fontSize: size * 0.5 }}>{emoji}</Text>
    </View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
    monthText: { ...t.headline, color: c.text, minWidth: 150, textAlign: 'center' },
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
    btnText: { ...t.body, fontWeight: '600' },
    segment: { flexDirection: 'row', backgroundColor: c.surfaceAlt, borderRadius: 12, padding: 3, overflow: 'hidden' },
    thumb: { position: 'absolute', top: 3, bottom: 3, left: 3, borderRadius: 10, backgroundColor: c.surface },
    segmentItem: { flex: 1, paddingVertical: 8, alignItems: 'center' },
    segmentLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    segmentText: { ...t.callout, fontWeight: '600', color: c.muted },
    card: { backgroundColor: c.surface, borderRadius: 16, padding: 16 },
    toggle: { width: 52, height: 32, borderRadius: 16, borderWidth: 2, justifyContent: 'center', paddingHorizontal: 4 },
    knob: { width: 20, height: 20, borderRadius: 10 },
  }),
);
