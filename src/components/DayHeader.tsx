import { StyleSheet, Text, View } from 'react-native';

import { dayParts } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import type { DayTotalVariant } from '@/lib/settings';
import { makeStyles, usePalette } from '@/lib/theme';

import { CARD_BORDER, CONTENT_INSET } from './listLayout';

type Props = {
  /** "YYYY-MM-DD" */
  day: string;
  expense: number;
  income: number;
  /**
   * 'aligned' — plain text on the weekday's baseline; tags centered on the date: 'pill' (filled,
   * text in the amounts' column), 'line' (outlined like the card), 'edge' (as pill, the tag's edge
   * in the column), 'small' (compact, filled, text in the text color)
   */
  total: DayTotalVariant;
};

/**
 * Day header above the day's card; sticks to the top of the list while its day scrolls (opaque
 * background, so nothing shows through). The big day number sits in the column of the rows' icons,
 * the day's total in the column of their amounts (CONTENT_INSET on both sides). Spent is muted,
 * a step smaller than a row's amount; income green under it when there was any.
 */
export function DayHeader({ day, expense, income, total }: Props) {
  const s = useStyles();
  const c = usePalette();
  const p = dayParts(day);
  const accent = p.weekend ? { color: c.weekend } : null;
  // spent first; a day with only income shows it in the spent's place
  const main = expense > 0 ? formatMoney(-expense) : income > 0 ? formatMoney(income, { sign: true }) : null;
  const mainIsIncome = expense === 0 && income > 0;
  const extraIncome = expense > 0 && income > 0 ? formatMoney(income, { sign: true }) : null;

  const weekday = (
    <Text style={[s.weekday, accent]} numberOfLines={1}>
      {p.weekday}
    </Text>
  );
  const month = (
    <Text style={s.month} numberOfLines={1}>
      {p.monthYear}
    </Text>
  );

  if (total !== 'aligned') {
    const tag = [s.pill, total === 'line' && s.tagLine, total === 'small' && s.tagSmall];
    const text = [s.pillText, total === 'small' && s.tagSmallText];
    return (
      <View style={[s.wrap, s.center]}>
        <Text style={[s.number, accent]}>{p.day}</Text>
        <View style={s.fill}>
          {weekday}
          {month}
        </View>
        <View style={[s.pills, total === 'pill' && s.pillsOut]}>
          {main && (
            <View style={tag}>
              <Text style={[text, mainIsIncome && { color: c.income }]}>{main}</Text>
            </View>
          )}
          {extraIncome && (
            <View style={tag}>
              <Text style={[text, { color: c.income }]}>{extraIncome}</Text>
            </View>
          )}
        </View>
      </View>
    );
  }

  // aligned: two lines, each baseline-aligned with its amount
  return (
    <View style={[s.wrap, s.center]}>
      <Text style={[s.number, accent]}>{p.day}</Text>
      <View style={s.fill}>
        <View style={s.line}>
          <View style={s.fill}>{weekday}</View>
          {main && <Text style={[s.total, mainIsIncome && { color: c.income }]}>{main}</Text>}
        </View>
        <View style={s.line}>
          <View style={s.fill}>{month}</View>
          {extraIncome && <Text style={[s.totalSmall, { color: c.income }]}>{extraIncome}</Text>}
        </View>
      </View>
    </View>
  );
}

const PILL_X = 10;

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    // full width with an opaque background: when stuck, the cards scroll under it unseen
    wrap: {
      flexDirection: 'row',
      gap: 12,
      paddingHorizontal: CONTENT_INSET,
      paddingTop: 10,
      paddingBottom: 8,
      backgroundColor: c.bg,
    },
    center: { alignItems: 'center' },
    fill: { flex: 1 },
    line: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
    number: { ...t.largeTitle, color: c.text, fontVariant: ['tabular-nums'], width: 40, textAlign: 'center' },
    weekday: { ...t.subhead, fontWeight: '600', color: c.text },
    month: { ...t.caption, color: c.muted },
    // a step below the rows' amounts (body)
    total: { ...t.callout, fontWeight: '500', color: c.muted, fontVariant: ['tabular-nums'] },
    totalSmall: { ...t.caption, fontVariant: ['tabular-nums'] },
    // the tag's edge sits in the amounts' column; for 'pill' its text does (the tag sticks out)
    pills: { alignItems: 'flex-end', gap: 4 },
    pillsOut: { marginRight: -PILL_X },
    pill: { backgroundColor: c.surfaceAlt, borderRadius: 999, paddingVertical: 4, paddingHorizontal: PILL_X },
    pillText: { ...t.subhead, fontWeight: '500', color: c.muted, fontVariant: ['tabular-nums'] },
    // line: no fill, the day card's border
    tagLine: { backgroundColor: 'transparent', borderWidth: CARD_BORDER, borderColor: c.border },
    // small: the month line's size, tighter, text in the text color
    tagSmall: { backgroundColor: c.surface, paddingVertical: 2, paddingHorizontal: 8 },
    tagSmallText: { ...t.caption, fontWeight: '500', color: c.text },
  }),
);
