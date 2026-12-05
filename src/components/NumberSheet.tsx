import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { type CalcKey, evaluate, firstKeyOn, formatExpression, hasOperator, toExpression } from '@/lib/calc';
import { makeStyles, usePalette } from '@/lib/theme';

import { BottomSheet } from './BottomSheet';
import { Keypad } from './Keypad';

/**
 * A number on the same keypad as manual entry: an account's balance, a deposit's rate. It starts at the old value,
 * greyed: the first digit replaces it, an operator goes on from it. Below zero or not a number — the sheet stays.
 * value and onSave are in the shown unit (tenge, percent), not tiyn.
 */
export function NumberSheet({
  visible,
  title,
  value,
  unit,
  onSave,
  onClose,
}: {
  visible: boolean;
  title: string;
  value: number | null;
  unit: string;
  onSave: (value: number) => void;
  onClose: () => void;
}) {
  return (
    <BottomSheet visible={visible} onClose={onClose}>
      {/* a fresh calculator each time it opens */}
      {visible && <Calculator title={title} value={value} unit={unit} onSave={onSave} onClose={onClose} />}
    </BottomSheet>
  );
}

function Calculator({ title, value, unit, onSave, onClose }: { title: string; value: number | null; unit: string; onSave: (value: number) => void; onClose: () => void }) {
  const c = usePalette();
  const s = useStyles();
  const old = value != null ? toExpression(value) : '';
  const [expr, setExpr] = useState(old);
  const [fresh, setFresh] = useState(true);

  const change = (next: string, key?: CalcKey) => {
    setExpr(fresh && key && old ? firstKeyOn(old, key) : next);
    setFresh(false);
  };
  const result = evaluate(expr || '0');
  const enter = () => {
    if (result == null || result < 0) return;
    onSave(Math.round(result * 100) / 100);
    onClose();
  };

  return (
    <View style={s.wrap}>
      <Text style={s.title}>{title}</Text>
      <View style={s.amountRow}>
        <Text style={[s.amount, { color: fresh ? c.muted : c.text }]} numberOfLines={1} adjustsFontSizeToFit>
          {formatExpression(expr || '0')}
        </Text>
        <Text style={s.unit}>{unit}</Text>
      </View>
      <Text style={s.result} numberOfLines={1}>
        {hasOperator(expr) && result != null ? `= ${formatExpression(toExpression(Math.round(result * 100) / 100))}` : ' '}
      </Text>
      <Keypad value={expr} onChange={change} onEnter={enter} />
    </View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    wrap: { gap: 6, paddingBottom: 8 },
    title: { ...t.headline, color: c.text },
    amountRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 8, marginTop: 10 },
    amount: { ...t.amount, fontVariant: ['tabular-nums'], flexShrink: 1 },
    unit: { ...t.largeTitle, fontWeight: '500', color: c.muted },
    result: { ...t.subhead, color: c.muted, textAlign: 'center', fontVariant: ['tabular-nums'], marginBottom: 8 },
  }),
);
