import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { dayParts } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { makeStyles, usePalette } from '@/lib/theme';

import { CONTENT_INSET } from './listLayout';
import { useLocale } from '@/i18n';

type Props = {
  /** "YYYY-MM-DD" */
  day: string;
  expense: number;
  income: number;
};

/**
 * Day header above the day's card; sticks to the top of the list while its day scrolls (opaque
 * background, so nothing shows through). The big day number sits in the column of the rows' icons,
 * the day's total in the column of their amounts (CONTENT_INSET on both sides): a small tag
 * centered on the date, spent in the text color; income green in a second tag under it.
 */
export const DayHeader = memo(function DayHeader({ day, expense, income }: Props) {
  const s = useStyles();
  const c = usePalette();
  const loc = useLocale();
  const p = dayParts(day, loc);
  const accent = p.weekend ? { color: c.weekend } : null;
  // spent first; a day with only income shows it in the spent's place
  const main = expense > 0 ? formatMoney(-expense) : income > 0 ? formatMoney(income, { sign: true }) : null;
  const mainIsIncome = expense === 0 && income > 0;
  const extraIncome = expense > 0 && income > 0 ? formatMoney(income, { sign: true }) : null;

  return (
    <View style={s.wrap}>
      <Text style={[s.number, accent]}>{p.day}</Text>
      <View style={s.fill}>
        <Text style={[s.weekday, accent]} numberOfLines={1}>
          {p.weekday}
        </Text>
        <Text style={s.month} numberOfLines={1}>
          {p.monthYear}
        </Text>
      </View>
      <View style={s.tags}>
        {main && (
          <View style={s.tag}>
            <Text style={[s.tagText, mainIsIncome && { color: c.income }]}>{main}</Text>
          </View>
        )}
        {extraIncome && (
          <View style={s.tag}>
            <Text style={[s.tagText, { color: c.income }]}>{extraIncome}</Text>
          </View>
        )}
      </View>
    </View>
  );
});

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    // full width with an opaque background: when stuck, the cards scroll under it unseen
    wrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: CONTENT_INSET,
      paddingTop: 10,
      paddingBottom: 8,
      backgroundColor: c.bg,
    },
    fill: { flex: 1 },
    number: { ...t.largeTitle, color: c.text, fontVariant: ['tabular-nums'], width: 40, textAlign: 'center' },
    weekday: { ...t.subhead, fontWeight: '600', color: c.text },
    month: { ...t.caption, color: c.muted },
    // the tag's right edge sits in the rows' amounts column
    tags: { alignItems: 'flex-end', gap: 4 },
    tag: { backgroundColor: c.surface, borderRadius: 999, paddingVertical: 2, paddingHorizontal: 8 },
    tagText: { ...t.caption, fontWeight: '500', color: c.text, fontVariant: ['tabular-nums'] },
  }),
);
