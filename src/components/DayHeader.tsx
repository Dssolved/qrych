import { useTranslation } from 'react-i18next';
import { type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { dayParts } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import type { DayTotalVariant } from '@/lib/settings';
import { makeStyles, usePalette } from '@/lib/theme';

type Totals = { expense: number; income: number };

type Props = Totals & {
  /** "YYYY-MM-DD" */
  day: string;
  /** transactions that day */
  count: number;
  /** where the day's total sits; 'footer' leaves it to DayFooter inside the card */
  total: DayTotalVariant;
  style?: StyleProp<ViewStyle>;
};

/**
 * Day header of the main list, above the day's card: a big day number (as tall as the two lines
 * beside it and as wide as the rows' icons), the weekday (weekends in their own color), month and
 * year small. The day's total sits next to the date instead of hanging alone at the right edge:
 * on the weekday's baseline ('beside'), in the small line under it ('caption'), or at the bottom
 * of the card ('footer'). Spent is muted, income green when there was any.
 */
export function DayHeader({ day, expense, income, count, total, style }: Props) {
  const { t } = useTranslation();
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
          {total === 'beside' && (
            <>
              {'   '}
              <DayAmounts expense={expense} income={income} />
            </>
          )}
        </Text>
        <Text style={s.month} numberOfLines={1}>
          {p.monthYear}
          {total === 'caption' && (
            <>
              {` · ${t('list.ops', { count })} · `}
              <DayAmounts expense={expense} income={income} small />
            </>
          )}
        </Text>
      </View>
    </View>
  );
}

/** "За день  +150 000 ₸  −7 973 ₸" at the bottom of the day's card, under a hairline. */
export function DayFooter({ expense, income }: Totals) {
  const { t } = useTranslation();
  const s = useStyles();
  return (
    <View style={s.footer}>
      <Text style={s.footerLabel}>{t('list.dayTotal')}</Text>
      <Text style={s.footerAmounts} numberOfLines={1}>
        <DayAmounts expense={expense} income={income} />
      </Text>
    </View>
  );
}

/** Income (green, when there was any) and spent (muted), as nested text: keeps the line's baseline. */
function DayAmounts({ expense, income, small }: Totals & { small?: boolean }) {
  const s = useStyles();
  const c = usePalette();
  const style = small ? s.amountSmall : s.amount;
  return (
    <>
      {income > 0 && <Text style={[style, { color: c.income }]}>{formatMoney(income, { sign: true })}</Text>}
      {income > 0 && expense > 0 && '  '}
      {expense > 0 && <Text style={style}>{formatMoney(-expense)}</Text>}
    </>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    wrap: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 8 },
    number: { ...t.largeTitle, color: c.text, fontVariant: ['tabular-nums'], width: 40, textAlign: 'center' },
    weekday: { ...t.subhead, fontWeight: '600', color: c.text },
    month: { ...t.caption, color: c.muted },
    amount: { ...t.footnote, fontWeight: '400', color: c.muted, fontVariant: ['tabular-nums'] },
    amountSmall: { ...t.caption, color: c.muted, fontVariant: ['tabular-nums'] },
    footer: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      marginHorizontal: 16,
      marginTop: 4,
      paddingTop: 8,
      paddingBottom: 6,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.border,
    },
    footerLabel: { ...t.caption, color: c.muted },
    footerAmounts: { ...t.footnote },
  }),
);
