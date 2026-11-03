import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, type TextStyle, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { formatMoney } from '@/lib/money';
import { makeStyles, usePalette } from '@/lib/theme';

import { Icon } from './Icon';
import { Tap } from './Tap';

type Props = {
  expense: number;
  income: number;
  /** amounts are hidden right now */
  hidden: boolean;
  /** null when the option is off: tapping does nothing */
  onToggleHidden: (() => void) | null;
};

const FADE = 140;

/**
 * Month totals on the main screen. The spent sum is in the plain text color (red stays in the
 * list's rows). With the option on, tapping hides the three amounts as "•••• ₸": only the numbers
 * crossfade, the card itself does not move; a crossed eye says why there are dots.
 */
export function MonthSummary({ expense, income, hidden, onToggleHidden }: Props) {
  const { t } = useTranslation();
  const s = useStyles();
  const c = usePalette();
  // 0 = amounts, 1 = dots; starts in place, animates only on a change
  const mask = useSharedValue(hidden ? 1 : 0);
  useEffect(() => {
    mask.set(withTiming(hidden ? 1 : 0, { duration: FADE }));
  }, [hidden, mask]);
  const eye = useAnimatedStyle(() => ({ opacity: mask.get() }));

  return (
    <View style={s.card}>
      <Tap
        highlight
        onPress={onToggleHidden ?? undefined}
        disabled={!onToggleHidden}
        accessibilityRole={onToggleHidden ? 'button' : undefined}
        accessibilityLabel={onToggleHidden ? (hidden ? t('summary.show') : t('summary.hide')) : undefined}
        style={s.inner}>
        <View style={s.labelRow}>
          <Text style={s.label}>{t('summary.expenses')}</Text>
          <Animated.View style={eye}>
            <Icon name="hidden" size={15} color={c.muted} />
          </Animated.View>
        </View>
        <Amount text={formatMoney(expense)} mask={mask} style={s.amount} fit />
        <View style={s.minorRow}>
          <View style={s.minorItem}>
            <Text style={s.minor}>{t('summary.income')}</Text>
            <Amount text={formatMoney(income)} mask={mask} style={[s.minor, { color: c.income }]} />
          </View>
          <View style={s.minorItem}>
            <Text style={s.minor}>{t('summary.balance')}</Text>
            <Amount text={formatMoney(income - expense, { sign: true })} mask={mask} style={[s.minor, { color: c.text }]} />
          </View>
        </View>
      </Tap>
    </View>
  );
}

/**
 * The amount and its dots crossfading in one place. Two invisible copies in the flow give the
 * slot the width of the wider of the two (the dots of "0 ₸" are wider than the number), so
 * neither gets cut, also mid-fade; the visible pair is laid over them.
 */
function Amount({ text, mask, style, fit }: { text: string; mask: SharedValue<number>; style: TextStyle | TextStyle[]; fit?: boolean }) {
  const shown = useAnimatedStyle(() => ({ opacity: 1 - mask.get() }));
  const dots = useAnimatedStyle(() => ({ opacity: mask.get() }));
  const masked = formatMoney(0, { hidden: true });
  return (
    <View>
      <Text style={[style, sizer.ghost]} numberOfLines={1} aria-hidden>
        {text}
      </Text>
      <Text style={[style, sizer.ghost, sizer.flat]} numberOfLines={1} aria-hidden>
        {masked}
      </Text>
      <Animated.Text style={[style, StyleSheet.absoluteFill, shown]} numberOfLines={1} adjustsFontSizeToFit={fit}>
        {text}
      </Animated.Text>
      <Animated.Text style={[style, StyleSheet.absoluteFill, dots]} numberOfLines={1}>
        {masked}
      </Animated.Text>
    </View>
  );
}

const sizer = StyleSheet.create({
  ghost: { opacity: 0 },
  // takes width, not height: the slot stays one line tall
  flat: { height: 0, overflow: 'hidden' },
});

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    // the ripple stays inside the rounded card
    card: { marginHorizontal: 16, marginTop: 6, backgroundColor: c.surface, borderRadius: 18, overflow: 'hidden' },
    inner: { paddingHorizontal: 16, paddingVertical: 12 },
    labelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    label: { ...t.footnote, color: c.muted },
    amount: { ...t.largeTitle, color: c.text, fontVariant: ['tabular-nums'] },
    minorRow: { flexDirection: 'row', gap: 16, marginTop: 4 },
    minorItem: { flexDirection: 'row', gap: 4 },
    minor: { ...t.footnote, color: c.muted, fontVariant: ['tabular-nums'] },
  }),
);
