import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { useMoney } from '@/hooks/useMoney';
import type { SummaryVariant } from '@/lib/settings';
import { makeStyles, usePalette } from '@/lib/theme';

import { Icon } from './Icon';
import { Tap } from './Tap';

type Props = {
  expense: number;
  income: number;
  /** amounts are hidden right now: show why there are dots */
  hidden: boolean;
  /** null when the option is off: tapping does nothing */
  onToggleHidden: (() => void) | null;
  variant: SummaryVariant;
};

/**
 * Month totals on the main screen. The spent sum is in the plain text color (red stays in the
 * list's rows). With the option on, tapping the block hides every amount in the app as "•••• ₸";
 * a crossed eye says so, and another tap shows them. Layouts are compared in QRych Dev (variants.ts).
 */
export function MonthSummary({ expense, income, hidden, onToggleHidden, variant }: Props) {
  const { t } = useTranslation();
  const s = useStyles();
  const c = usePalette();
  const money = useMoney();

  const label = (
    <View style={s.labelRow}>
      <Text style={s.label}>{t('summary.expenses')}</Text>
      {hidden && <Icon name="hidden" size={15} color={c.muted} />}
    </View>
  );
  const spent = (
    <Text style={variant === 'row' ? s.amountRow : s.amount} numberOfLines={1} adjustsFontSizeToFit>
      {money(expense)}
    </Text>
  );
  const incomeText = (
    <Text style={s.minor} numberOfLines={1}>
      {t('summary.income')} <Text style={{ color: c.income }}>{money(income)}</Text>
    </Text>
  );
  const balanceText = (
    <Text style={s.minor} numberOfLines={1}>
      {t('summary.balance')} <Text style={{ color: c.text }}>{money(income - expense, { sign: true })}</Text>
    </Text>
  );

  return (
    <Tap
      onPress={onToggleHidden ?? undefined}
      disabled={!onToggleHidden}
      scaleTo={0.98}
      accessibilityRole={onToggleHidden ? 'button' : undefined}
      accessibilityLabel={onToggleHidden ? (hidden ? t('summary.show') : t('summary.hide')) : undefined}
      style={variant === 'row' ? [s.card, s.rowCard] : s.card}>
      {variant === 'row' ? (
        <>
          <View style={{ flex: 1 }}>
            {label}
            {spent}
          </View>
          <View style={s.rowSide}>
            {incomeText}
            {balanceText}
          </View>
        </>
      ) : (
        <>
          {label}
          {spent}
          <View style={s.minorRow}>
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
    labelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    label: { ...t.footnote, color: c.muted },
    amount: { ...t.largeTitle, color: c.text, fontVariant: ['tabular-nums'] },
    amountRow: { ...t.title, color: c.text, fontVariant: ['tabular-nums'] },
    minorRow: { flexDirection: 'row', gap: 16, marginTop: 4 },
    minor: { ...t.footnote, color: c.muted, fontVariant: ['tabular-nums'] },
  }),
);
