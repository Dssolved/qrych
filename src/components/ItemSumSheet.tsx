import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import type { Item } from '@/db/schema';
import { useLocale } from '@/i18n';
import { type CalcKey, evaluate, firstKeyOn, formatExpression, hasOperator, toExpression } from '@/lib/calc';
import { formatMoney } from '@/lib/money';
import { makeStyles, usePalette } from '@/lib/theme';
import { formatQuantity, isCountable, unitLabel } from '@/lib/units';

import { BottomSheet } from './BottomSheet';
import { Icon } from './Icon';
import { Keypad } from './Keypad';
import { Tap } from './Tap';

/**
 * A receipt line's sum on the same keypad as manual entry. It starts at the old sum: the first digit
 * replaces it, an operator goes on from it ("−150" → 1 050). The line's sum is edited, not its unit price.
 * A line in whole pieces gets «− 2 шт +» above: one of two bought for someone else, the sum follows the pieces.
 */
type Save = (sum: number, quantity: number) => void;

export function ItemSumSheet({ item, onSave, onClose }: { item: Item | undefined; onSave: Save; onClose: () => void }) {
  return (
    <BottomSheet visible={!!item} onClose={onClose}>
      {/* a fresh calculator for each line */}
      {item && <Calculator key={item.id} item={item} onSave={onSave} onClose={onClose} />}
    </BottomSheet>
  );
}

function Calculator({ item, onSave, onClose }: { item: Item; onSave: Save; onClose: () => void }) {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const loc = useLocale();
  const old = toExpression(item.sum / 100);
  const [expr, setExpr] = useState(old);
  const [fresh, setFresh] = useState(true);
  const [qty, setQty] = useState(item.quantity);
  const countable = isCountable(item.unit, item.quantity);

  // the sum follows the pieces at the line's own price per piece; typing a sum after it replaces it again
  const recount = (next: number) => {
    setQty(next);
    setExpr(toExpression(Math.round((item.sum / item.quantity) * next) / 100));
    setFresh(true);
  };

  const change = (next: string, key?: CalcKey) => {
    setExpr(fresh && key ? firstKeyOn(old, key) : next);
    setFresh(false);
  };

  const value = evaluate(expr);
  const sum = value != null ? Math.round(value * 100) : null;
  const enter = () => {
    // below zero or not an amount: the sheet stays, the sum on it says why
    if (sum == null || sum < 0) return;
    if (sum !== item.sum || qty !== item.quantity) onSave(sum, qty);
    onClose();
  };

  const unit = unitLabel(item.unit, t);
  const was =
    item.quantity !== 1
      ? t('tx.sumWasQty', { sum: formatMoney(item.sum), qty: `${formatQuantity(item.quantity, loc)} ${unit}`, price: formatMoney(item.price) })
      : t('tx.sumWas', { sum: formatMoney(item.sum) });
  const perUnit = qty > 1 && sum != null ? t('tx.perUnit', { sum: formatMoney(Math.round(sum / qty)), unit }) : null;

  return (
    <View style={s.wrap}>
      <Text style={s.name} numberOfLines={2}>
        {item.name}
      </Text>
      <Text style={s.was}>{was}</Text>
      {countable && (
        <View style={s.stepper}>
          <Tap style={[s.step, qty <= 1 && s.stepOff]} disabled={qty <= 1} onPress={() => recount(qty - 1)} accessibilityLabel={t('tx.qtyLess')}>
            <Icon name="minus" size={22} color={c.text} />
          </Tap>
          <Text style={s.qty}>{`${formatQuantity(qty, loc)} ${unit}`}</Text>
          <Tap style={s.step} onPress={() => recount(qty + 1)} accessibilityLabel={t('tx.qtyMore')}>
            <Icon name="add" size={22} color={c.text} />
          </Tap>
        </View>
      )}
      <View style={s.amountRow}>
        <Text style={[s.amount, { color: fresh && qty === item.quantity ? c.muted : c.text }]} numberOfLines={1} adjustsFontSizeToFit>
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
    stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 18, marginTop: 10 },
    step: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
    stepOff: { opacity: 0.35 },
    qty: { ...t.headline, color: c.text, minWidth: 64, textAlign: 'center', fontVariant: ['tabular-nums'] },
    amountRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 8, marginTop: 10 },
    amount: { ...t.amount, fontVariant: ['tabular-nums'], flexShrink: 1 },
    currency: { ...t.largeTitle, fontWeight: '500', color: c.muted },
    result: { ...t.subhead, color: c.muted, textAlign: 'center', fontVariant: ['tabular-nums'], marginBottom: 8 },
  }),
);
