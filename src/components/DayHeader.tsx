import { type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { dayParts } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { makeStyles, usePalette } from '@/lib/theme';

type Props = {
  /** "YYYY-MM-DD" */
  day: string;
  expense: number;
  income: number;
  style?: StyleProp<ViewStyle>;
};

/**
 * Day header of the main list: a big day number (as tall as the two lines beside it and as wide
 * as the rows' icons), the weekday (weekends in their own color), month and year small, and the
 * day's totals — spent as before, income green when there was any.
 */
export function DayHeader({ day, expense, income, style }: Props) {
  const s = useStyles();
  const c = usePalette();
  const p = dayParts(day);
  const accent = p.weekend ? { color: c.weekend } : null;

  return (
    <View style={[s.wrap, style]}>
      <Text style={[s.number, accent]}>{p.day}</Text>
      <View style={{ flex: 1 }}>
        <Text style={[s.weekday, accent]} numberOfLines={1}>
          {p.weekday}
        </Text>
        <Text style={s.month} numberOfLines={1}>
          {p.monthYear}
        </Text>
      </View>
      <View style={s.totals}>
        {income > 0 && <Text style={[s.total, { color: c.income }]}>{formatMoney(income, { sign: true })}</Text>}
        {expense > 0 && <Text style={s.total}>{formatMoney(-expense)}</Text>}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    wrap: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
    number: { ...t.largeTitle, color: c.text, fontVariant: ['tabular-nums'], width: 40, textAlign: 'center' },
    weekday: { ...t.subhead, fontWeight: '600', color: c.text },
    month: { ...t.caption, color: c.muted },
    totals: { alignItems: 'flex-end' },
    total: { ...t.footnote, color: c.muted, fontVariant: ['tabular-nums'] },
  }),
);
