import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MonthSwitcher, Segmented } from '@/components/ui';
import { listMonthItemSums } from '@/db/repo';
import type { Kind } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { type CategoryIndex, useCategories } from '@/hooks/useCategories';
import { monthKey } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { colors } from '@/lib/theme';

type Bucket = { id: number | null; label: string; sum: number; children: Bucket[] };

export default function StatsScreen() {
  const insets = useSafeAreaInsets();
  const cats = useCategories();
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [kind, setKind] = useState<Kind>('expense');
  const [open, setOpen] = useState<number | null | undefined>(undefined);
  const sums = useDbQuery(() => listMonthItemSums(month), ['transactions', 'items'], month);

  const { total, buckets } = useMemo(() => aggregate(sums ?? [], kind, cats), [sums, kind, cats]);
  const color = kind === 'income' ? colors.income : colors.expense;

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ paddingTop: insets.top + 8, padding: 16, gap: 12 }}>
      <MonthSwitcher month={month} onChange={setMonth} />
      <Segmented
        value={kind}
        onChange={setKind}
        options={[
          { value: 'expense', label: 'Расходы', color: colors.expense },
          { value: 'income', label: 'Доходы', color: colors.income },
        ]}
      />
      <Text style={[s.total, { color }]}>{formatMoney(total)}</Text>

      {buckets.length === 0 && <Text style={s.empty}>Нет операций за этот месяц</Text>}

      {buckets.map((b) => {
        const expanded = open === b.id;
        return (
          <View key={String(b.id)}>
            <Pressable
              onPress={() => setOpen(expanded ? undefined : b.id)}
              style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.cardPressed }]}>
              <View style={s.rowTop}>
                <Text style={s.label}>{b.label}</Text>
                <Text style={s.percent}>{Math.round((b.sum / total) * 100)}%</Text>
                <Text style={s.sum}>{formatMoney(b.sum)}</Text>
              </View>
              <View style={s.barTrack}>
                <View style={[s.bar, { width: `${(b.sum / buckets[0].sum) * 100}%`, backgroundColor: color }]} />
              </View>
            </Pressable>
            {expanded &&
              b.children.map((c) => (
                <View key={String(c.id)} style={s.child}>
                  <Text style={s.childLabel}>{c.label}</Text>
                  <Text style={s.childSum}>{formatMoney(c.sum)}</Text>
                </View>
              ))}
          </View>
        );
      })}
    </ScrollView>
  );
}

function aggregate(sums: ReturnType<typeof listMonthItemSums>, kind: Kind, cats: CategoryIndex) {
  const roots = new Map<number | null, Bucket>();
  let total = 0;
  for (const it of sums) {
    if (it.kind !== kind) continue;
    total += it.sum;
    const root = it.categoryId != null ? cats.rootOf(it.categoryId) : undefined;
    const rootId = root?.id ?? null;
    const bucket = roots.get(rootId) ?? { id: rootId, label: cats.label(rootId), sum: 0, children: [] };
    bucket.sum += it.sum;
    roots.set(rootId, bucket);

    // the root itself shows up as "<name> (без уточнения)" when items sit on the parent
    const childId = it.categoryId;
    let child = bucket.children.find((c) => c.id === childId);
    if (!child) {
      const label =
        childId === rootId && cats.children(rootId ?? -1).length ? `${cats.label(childId)} (общее)` : cats.label(childId);
      child = { id: childId, label, sum: 0, children: [] };
      bucket.children.push(child);
    }
    child.sum += it.sum;
  }
  const buckets = [...roots.values()].sort((a, b) => b.sum - a.sum);
  buckets.forEach((b) => b.children.sort((a, c) => c.sum - a.sum));
  return { total, buckets };
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  total: { fontSize: 30, fontWeight: '800', textAlign: 'center', marginVertical: 8 },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 40 },
  row: { backgroundColor: colors.card, borderRadius: 12, padding: 12, gap: 8 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { color: colors.text, fontSize: 16, flex: 1 },
  percent: { color: colors.muted, fontSize: 13 },
  sum: { color: colors.text, fontSize: 15, fontWeight: '600' },
  barTrack: { height: 6, backgroundColor: colors.bg, borderRadius: 3, overflow: 'hidden' },
  bar: { height: 6, borderRadius: 3 },
  child: { flexDirection: 'row', paddingVertical: 8, paddingLeft: 28, paddingRight: 12 },
  childLabel: { color: colors.muted, fontSize: 14, flex: 1 },
  childSum: { color: colors.muted, fontSize: 14 },
});
