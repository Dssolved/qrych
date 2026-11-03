import { StyleSheet, Text, View } from 'react-native';

import { useMoney } from '@/hooks/useMoney';
import { dayParts } from '@/lib/dates';
import type { DayGroupVariant, DayHeaderVariant } from '@/lib/settings';
import { makeStyles, usePalette } from '@/lib/theme';

type Props = {
  /** "YYYY-MM-DD" */
  day: string;
  expense: number;
  income: number;
  /** the month's first day in the list: no divider above it */
  first: boolean;
  variant: DayHeaderVariant;
  group: DayGroupVariant;
};

/**
 * Day header of the main list: a big day number, the weekday (weekends in their own color),
 * month and year small, and the day's totals — spent as before, income green when there was any.
 * Layouts and the way days are set apart are compared in QRych Dev (variants.ts).
 */
export function DayHeader({ day, expense, income, first, variant, group }: Props) {
  const s = useStyles();
  const c = usePalette();
  const money = useMoney();
  const p = dayParts(day);
  const accent = p.weekend ? { color: c.weekend } : null;

  return (
    <View
      style={[
        s.wrap,
        group === 'card' && s.card,
        group === 'divider' && !first && s.divider,
        group === 'sticky' && s.sticky,
      ]}>
      {variant === 'tile' ? (
        <View style={s.tile}>
          <Text style={[s.tileNumber, accent]}>{p.day}</Text>
        </View>
      ) : (
        // stack: the number is as tall as the two lines beside it
        <Text style={[s.stackNumber, accent]}>{p.day}</Text>
      )}
      <View style={{ flex: 1 }}>
        <Text style={[s.weekday, accent]} numberOfLines={1}>
          {p.weekday}
        </Text>
        <Text style={s.month} numberOfLines={1}>
          {p.monthYear}
        </Text>
      </View>
      <View style={s.totals}>
        {income > 0 && <Text style={[s.total, { color: c.income }]}>{money(income, { sign: true })}</Text>}
        {expense > 0 && <Text style={s.total}>{money(-expense)}</Text>}
      </View>
    </View>
  );
}

/** Corner radius of a day card; rows of the last item round the bottom with the same value. */
export const DAY_CARD_RADIUS = 18;

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    // paddingHorizontal 16 = the rows' padding: the number or its tile lines up with row icons
    wrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 16,
      paddingTop: 18,
      paddingBottom: 6,
    },
    // card: the header is the top of a rounded surface; the rows continue it
    card: {
      marginHorizontal: 12,
      marginTop: 12,
      paddingTop: 12,
      backgroundColor: c.surface,
      borderTopLeftRadius: DAY_CARD_RADIUS,
      borderTopRightRadius: DAY_CARD_RADIUS,
    },
    // divider: a hairline between days, the gap above it a little larger
    divider: {
      marginTop: 10,
      marginHorizontal: 16,
      paddingHorizontal: 0,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.border,
    },
    // sticky: the header stays on top while its day scrolls under it
    sticky: { backgroundColor: c.bg, paddingTop: 12, paddingBottom: 8 },
    stackNumber: { ...t.largeTitle, color: c.text, fontVariant: ['tabular-nums'], minWidth: 40, textAlign: 'center' },
    weekday: { ...t.subhead, fontWeight: '600', color: c.text },
    month: { ...t.caption, color: c.muted },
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
    total: { ...t.footnote, color: c.muted, fontVariant: ['tabular-nums'] },
  }),
);
