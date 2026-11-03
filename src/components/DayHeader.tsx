import { StyleSheet, Text, View } from 'react-native';

import { dayParts } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import type { DayHeaderVariant } from '@/lib/settings';
import { makeStyles, usePalette } from '@/lib/theme';

type Props = {
  /** "YYYY-MM-DD" */
  day: string;
  expense: number;
  income: number;
  hidden: boolean;
  variant: DayHeaderVariant;
};

/**
 * Day header of the main list: a big day number, the weekday (weekends in their own color),
 * month and year small, and the day's totals — spent as before, income green when there was any.
 * Three layouts are compared in QRych Dev (variants.ts).
 */
export function DayHeader({ day, expense, income, hidden, variant }: Props) {
  const s = useStyles();
  const c = usePalette();
  const p = dayParts(day);
  const accent = p.weekend ? { color: c.weekend } : null;
  const totals = <DayTotals expense={expense} income={income} hidden={hidden} inline={variant === 'line'} />;

  if (variant === 'line') {
    return (
      <View style={[s.wrap, s.lineWrap]}>
        <Text style={s.lineDate} numberOfLines={1}>
          <Text style={[s.lineNumber, accent]}>{p.day}</Text>
          <Text style={[s.lineWeekday, accent]}>{`  ${p.weekdayShort}`}</Text>
          <Text style={s.lineMonth}>{`  ${p.monthYearShort}`}</Text>
        </Text>
        {totals}
      </View>
    );
  }

  if (variant === 'tile') {
    return (
      <View style={[s.wrap, s.tileWrap]}>
        <View style={s.tile}>
          <Text style={[s.tileNumber, accent]}>{p.day}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[s.weekday, accent]} numberOfLines={1}>
            {p.weekday}
          </Text>
          <Text style={s.month} numberOfLines={1}>
            {p.monthYear}
          </Text>
        </View>
        {totals}
      </View>
    );
  }

  return (
    <View style={s.wrap}>
      <Text style={[s.stackNumber, accent]}>{p.day}</Text>
      <View style={{ flex: 1 }}>
        <Text style={[s.weekday, accent]} numberOfLines={1}>
          {p.weekday}
        </Text>
        <Text style={s.month} numberOfLines={1}>
          {p.monthYear}
        </Text>
      </View>
      {totals}
    </View>
  );
}

function DayTotals({ expense, income, hidden, inline }: { expense: number; income: number; hidden: boolean; inline: boolean }) {
  const s = useStyles();
  const c = usePalette();
  return (
    <View style={inline ? s.totalsInline : s.totals}>
      {income > 0 && (
        <Text style={[s.total, { color: c.income }]}>{formatMoney(income, { sign: true, hidden })}</Text>
      )}
      {expense > 0 && <Text style={s.total}>{formatMoney(-expense, { hidden })}</Text>}
    </View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    wrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 20,
      paddingTop: 18,
      paddingBottom: 6,
    },
    // stack: the number is as tall as the two lines beside it
    stackNumber: { ...t.largeTitle, color: c.text, fontVariant: ['tabular-nums'], minWidth: 36 },
    weekday: { ...t.subhead, fontWeight: '600', color: c.text },
    month: { ...t.caption, color: c.muted },
    // line: one compact line, baseline-aligned
    lineWrap: { alignItems: 'flex-end' },
    lineDate: { flex: 1 },
    lineNumber: { ...t.title, color: c.text, fontVariant: ['tabular-nums'] },
    lineWeekday: { ...t.subhead, fontWeight: '600', color: c.text },
    lineMonth: { ...t.caption, color: c.muted },
    // tile: the number sits in a tile in the column of the rows' icons
    tileWrap: { paddingHorizontal: 16, gap: 12 },
    tile: {
      width: 40,
      height: 40,
      borderRadius: 12,
      backgroundColor: c.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    tileNumber: { ...t.headline, fontWeight: '700', color: c.text, fontVariant: ['tabular-nums'] },
    totals: { alignItems: 'flex-end' },
    totalsInline: { flexDirection: 'row', gap: 10, paddingBottom: 2 },
    total: { ...t.footnote, color: c.muted, fontVariant: ['tabular-nums'] },
  }),
);
