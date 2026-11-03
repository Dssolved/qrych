import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { formatMoney } from '@/lib/money';
import type { SummaryVariant } from '@/lib/settings';
import { makeStyles, usePalette } from '@/lib/theme';

import { Tap } from './Tap';

type Props = {
  expense: number;
  income: number;
  hidden: boolean;
  onToggleHidden: () => void;
  variant: SummaryVariant;
};

/**
 * Month totals on the main screen. The spent sum is in the plain text color (red stays in the
 * list's rows); tapping the block hides every amount on the screen as "•••• ₸" and back.
 * Three layouts are compared in QRych Dev (variants.ts).
 */
export function MonthSummary({ expense, income, hidden, onToggleHidden, variant }: Props) {
  const { t } = useTranslation();
  const s = useStyles();
  const c = usePalette();

  const spent = (
    <Text
      style={variant === 'row' ? s.amountRow : s.amount}
      numberOfLines={1}
      adjustsFontSizeToFit>
      {formatMoney(expense, { hidden })}
    </Text>
  );
  const incomeText = (
    <Text style={s.minor} numberOfLines={1}>
      {t('summary.income')} <Text style={{ color: c.income }}>{formatMoney(income, { hidden })}</Text>
    </Text>
  );
  const balanceText = (
    <Text style={s.minor} numberOfLines={1}>
      {t('summary.balance')}{' '}
      <Text style={{ color: c.text }}>{formatMoney(income - expense, { sign: true, hidden })}</Text>
    </Text>
  );

  return (
    <Tap
      onPress={onToggleHidden}
      scaleTo={0.98}
      accessibilityRole="button"
      accessibilityLabel={hidden ? t('summary.show') : t('summary.hide')}
      style={variant === 'bare' ? s.bare : variant === 'row' ? [s.card, s.rowCard] : s.card}>
      {variant === 'row' ? (
        <>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>{t('summary.expenses')}</Text>
            {spent}
          </View>
          <View style={s.rowSide}>
            {incomeText}
            {balanceText}
          </View>
        </>
      ) : (
        <>
          <Text style={s.label}>{t('summary.expenses')}</Text>
          {spent}
          <View style={[s.minorRow, variant === 'bare' && { justifyContent: 'center' }]}>
            {incomeText}
            {balanceText}
          </View>
        </>
      )}
    </Tap>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    card: {
      marginHorizontal: 16,
      marginTop: 6,
      paddingHorizontal: 16,
      paddingVertical: 12,
      backgroundColor: c.surface,
      borderRadius: 18,
    },
    rowCard: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    rowSide: { alignItems: 'flex-end', gap: 2 },
    bare: { alignItems: 'center', marginTop: 2, paddingHorizontal: 16, paddingVertical: 6 },
    label: { ...t.footnote, color: c.muted },
    amount: { ...t.largeTitle, color: c.text, fontVariant: ['tabular-nums'] },
    amountRow: { ...t.title, color: c.text, fontVariant: ['tabular-nums'] },
    minorRow: { flexDirection: 'row', gap: 16, marginTop: 4 },
    minor: { ...t.footnote, color: c.muted, fontVariant: ['tabular-nums'] },
  }),
);
