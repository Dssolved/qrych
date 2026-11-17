import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import type { Item } from '@/db/schema';
import { useLocale } from '@/i18n';
import { type CalcKey, evaluate, firstKeyOn, formatExpression, hasOperator, toExpression } from '@/lib/calc';
import { formatMoney } from '@/lib/money';
import { makeStyles, usePalette } from '@/lib/theme';
import { formatQuantity, unitLabel } from '@/lib/units';

import { BottomSheet } from './BottomSheet';
import { Keypad } from './Keypad';

/**
 * A receipt line's sum on the same keypad as manual entry. It starts at the old sum: the first digit
 * replaces it, an operator goes on from it ("−150" → 1 050). The line's sum is edited, not its unit price.
 */
export function ItemSumSheet({ item, onSave, onClose }: { item: Item | undefined; onSave: (sum: number) => void; onClose: () => void }) {
  return (
    <BottomSheet visible={!!item} onClose={onClose}>
      {/* a fresh calculator for each line */}
      {item && <Calculator key={item.id} item={item} onSave={onSave} onClose={onClose} />}
    </BottomSheet>
  );
}

function Calculator({ item, onSave, onClose }: { item: Item; onSave: (sum: number) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const loc = useLocale();
  const old = toExpression(item.sum / 100);
  const [expr, setExpr] = useState(old);
  const [fresh, setFresh] = useState(true);

  const change = (next: string, key?: CalcKey) => {
    setExpr(fresh && key ? firstKeyOn(old, key) : next);
    setFresh(false);
  };

  const value = evaluate(expr);
  const sum = value != null ? Math.round(value * 100) : null;
  const enter = () => {
    // below zero or not an amount: the sheet stays, the sum on it says why
    if (sum == null || sum < 0) return;
    if (sum !== item.sum) onSave(sum);
    onClose();
  };

  const unit = unitLabel(item.unit, t);
  const was =
    item.quantity !== 1
      ? t('tx.sumWasQty', { sum: formatMoney(item.sum), qty: `${formatQuantity(item.quantity, loc)} ${unit}`, price: formatMoney(item.price) })
      : t('tx.sumWas', { sum: formatMoney(item.sum) });
  const perUnit = item.quantity > 1 && sum != null ? t('tx.perUnit', { sum: formatMoney(Math.round(sum / item.quantity)), unit }) : null;

  return (
    <View style={s.wrap}>
      <Text style={s.name} numberOfLines={2}>
        {item.name}
      </Text>
      <Text style={s.was}>{was}</Text>
      <View style={s.amountRow}>
        <Text style={[s.amount, { color: fresh ? c.muted : c.text }]} numberOfLines={1} adjustsFontSizeToFit>
          {formatExpression(expr)}
        </Text>
        <Text style={s.currency}>₸</Text>
      </View>
      {/* what the expression comes to, and the unit price it makes: one line, so the keypad never jumps */}
      <Text style={s.result} numberOfLines={1}>
        {[hasOperator(expr) && sum != null ? `= ${formatMoney(sum)}` : null, perUnit].filter(Boolean).join(' · ') || ' '}
      </Text>
      <Keypad value={expr} onChange={change} onEnter={enter} />
    </View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    wrap: { gap: 6, paddingBottom: 8 },
    name: { ...t.headline, color: c.text },
    was: { ...t.footnote, color: c.muted, fontVariant: ['tabular-nums'] },
    amountRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 8, marginTop: 10 },
    amount: { ...t.amount, fontVariant: ['tabular-nums'], flexShrink: 1 },
    currency: { ...t.largeTitle, fontWeight: '500', color: c.muted },
    result: { ...t.subhead, color: c.muted, textAlign: 'center', fontVariant: ['tabular-nums'], marginBottom: 8 },
  }),
);
