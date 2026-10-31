import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { Tap } from '@/components/Tap';
import { EmojiTile, MonthSwitcher, Segmented } from '@/components/ui';
import { listMonthItemSums } from '@/db/repo';
import type { Kind } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { type CategoryIndex, useCategories } from '@/hooks/useCategories';
import { monthKey } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { categoryColor, makeStyles, usePalette } from '@/lib/theme';

type Bucket = { id: number | null; sum: number; children: Bucket[] };

const ease = LinearTransition.duration(220);

const percent = (part: number, total: number) => {
  const p = (part / total) * 100;
  return p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`;
};

export default function StatsScreen() {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const cats = useCategories();
  const c = usePalette();
  const s = useStyles();
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [kind, setKind] = useState<Kind>('expense');
  const [open, setOpen] = useState<number | null | undefined>(undefined);
  const sums = useDbQuery(() => listMonthItemSums(month), ['transactions', 'items'], month);

  const { total, buckets } = useMemo(() => aggregate(sums, kind, cats), [sums, kind, cats]);

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ paddingTop: insets.top + 4, padding: 16, gap: 10 }}>
      <MonthSwitcher month={month} onChange={setMonth} />
      <Segmented
        value={kind}
        onChange={setKind}
        options={[
          { value: 'expense', label: t('summary.expenses') },
          { value: 'income', label: t('summary.income') },
        ]}
      />
      <Text style={[s.total, total > 0 && { color: kind === 'income' ? c.income : c.expense }]}>{formatMoney(total)}</Text>

      {buckets.length === 0 && <Text style={s.empty}>{t('stats.empty')}</Text>}

      {buckets.map((b) => {
        const expanded = open === b.id;
        const hasDetails = b.children.length > 1 || (b.children[0] && b.children[0].id !== b.id);
        return (
          <Animated.View key={String(b.id)} layout={ease} style={s.card}>
            <Tap
              disabled={!hasDetails}
              onPress={() => setOpen(expanded ? undefined : b.id)}
              scaleTo={0.98}
              style={s.row}>
              <EmojiTile emoji={cats.icon(b.id)} colorKey={cats.colorKey(b.id)} size={36} />
              <View style={{ flex: 1, gap: 6 }}>
                <View style={s.rowTop}>
                  <Text style={s.label} numberOfLines={1}>
                    {cats.name(b.id)}
                  </Text>
                  <Text style={s.percent}>{percent(b.sum, total)}</Text>
                  <Text style={s.sum}>{formatMoney(b.sum)}</Text>
                </View>
                <View style={s.barTrack}>
                  <View
                    style={[
                      s.bar,
                      {
                        width: `${(b.sum / buckets[0].sum) * 100}%`,
                        backgroundColor: b.id == null ? c.faint : categoryColor(c, cats.colorKey(b.id)).color,
                      },
                    ]}
                  />
                </View>
              </View>
              {/* keep the slot so bars line up whether or not a row expands */}
              <View style={{ width: 20 }}>
                {hasDetails && <Icon name={expanded ? 'collapse' : 'expand'} size={20} color={c.faint} />}
              </View>
            </Tap>
            {expanded && (
              <Animated.View entering={FadeIn.duration(200)} exiting={FadeOut.duration(120)}>
                {b.children.map((ch) => (
                  <View key={String(ch.id)} style={s.child}>
                    <Text style={s.childLabel}>
                      {cats.icon(ch.id)} {ch.id === b.id ? cats.fullName(ch.id) : cats.name(ch.id)}
                    </Text>
                    <Text style={s.childSum}>{formatMoney(ch.sum)}</Text>
                  </View>
                ))}
              </Animated.View>
            )}
          </Animated.View>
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
    const rootId = it.categoryId != null ? (cats.rootOf(it.categoryId)?.id ?? null) : null;
    const bucket = roots.get(rootId) ?? { id: rootId, sum: 0, children: [] };
    bucket.sum += it.sum;
    roots.set(rootId, bucket);
    let child = bucket.children.find((ch) => ch.id === it.categoryId);
    if (!child) {
      child = { id: it.categoryId, sum: 0, children: [] };
      bucket.children.push(child);
    }
    child.sum += it.sum;
  }
  const buckets = [...roots.values()].sort((a, b) => b.sum - a.sum);
  buckets.forEach((b) => b.children.sort((a, ch) => ch.sum - a.sum));
  return { total, buckets };
}

const useStyles = makeStyles((c) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bg },
    total: { color: c.text, fontSize: 32, fontWeight: '800', textAlign: 'center', marginVertical: 8, fontVariant: ['tabular-nums'] },
    empty: { color: c.muted, textAlign: 'center', marginTop: 40 },
    card: { backgroundColor: c.surface, borderRadius: 16, padding: 12 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    rowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    label: { color: c.text, fontSize: 15, fontWeight: '500', flex: 1 },
    percent: { color: c.muted, fontSize: 13, fontVariant: ['tabular-nums'] },
    sum: { color: c.text, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
    barTrack: { height: 6, backgroundColor: c.surfaceAlt, borderRadius: 3, overflow: 'hidden' },
    bar: { height: 6, borderRadius: 3 },
    child: { flexDirection: 'row', paddingTop: 10, paddingLeft: 48, paddingRight: 32 },
    childLabel: { color: c.muted, fontSize: 14, flex: 1 },
    childSum: { color: c.muted, fontSize: 14, fontVariant: ['tabular-nums'] },
  }),
);
