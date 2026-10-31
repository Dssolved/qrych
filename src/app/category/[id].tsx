import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { BarChart } from '@/components/charts';
import { Tap } from '@/components/Tap';
import { Card, EmojiTile } from '@/components/ui';
import { categoryPurchases, categorySums, monthlyTotals, periodTotal } from '@/db/analytics';
import type { Kind } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { formatDay } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { monthsEndingAt, type Period, type PeriodKind, periodLabel } from '@/lib/period';
import { percent, shortMonth } from '@/lib/stats';
import { categoryColor, makeStyles, usePalette } from '@/lib/theme';

/** One top-level category (or "uncategorized") within a period: subcategories, trend, every purchase. */
export default function CategoryScreen() {
  const params = useLocalSearchParams<{ id: string; start: string; end: string; pk: PeriodKind; kind: Kind }>();
  const { t } = useTranslation();
  const cats = useCategories();
  const c = usePalette();
  const s = useStyles();

  const period: Period = useMemo(
    () => ({ kind: params.pk, start: params.start, end: params.end }),
    [params.pk, params.start, params.end],
  );
  const kind = params.kind;
  const rootId = params.id === 'none' ? null : Number(params.id);
  const children = useMemo(() => (rootId == null ? [] : cats.children(rootId)), [rootId, cats]);
  // the section itself (items put on "whole section") plus its subcategories; null = uncategorized
  const ids = useMemo(() => (rootId == null ? null : [rootId, ...children.map((ch) => ch.id)]), [rootId, children]);

  const key = `${params.id}|${period.start}|${period.end}|${kind}`;
  const tables = ['transactions', 'items'] as const;
  const purchases = useDbQuery(() => categoryPurchases(period, ids, kind), [...tables], key);
  const allTotal = useDbQuery(() => periodTotal(period, kind), [...tables], key);
  const sums = useDbQuery(() => categorySums(period, kind), [...tables], key);
  const months = useMemo(() => monthsEndingAt(period, period.kind === 'year' ? 12 : 6), [period]);
  const trend = useDbQuery(() => monthlyTotals(months, kind, ids), [...tables], `${key}|${months.join()}`);

  const total = purchases.reduce((a, p) => a + p.sum, 0);
  const color = rootId == null ? c.faint : categoryColor(c, cats.colorKey(rootId)).color;
  const subs = useMemo(() => {
    if (!children.length) return [];
    const inThis = new Set(ids ?? []);
    return sums.filter((x) => x.categoryId != null && inThis.has(x.categoryId)).sort((a, b) => b.sum - a.sum);
  }, [sums, ids, children.length]);

  return (
    <>
      <Stack.Screen options={{ title: `${cats.icon(rootId)} ${cats.name(rootId)}` }} />
      <ScrollView contentContainerStyle={s.content}>
        <Card style={s.hero}>
          <Text style={s.period}>{periodLabel(period)}</Text>
          <Text style={[s.total, { color: kind === 'income' ? c.income : c.expense }]}>{formatMoney(total)}</Text>
          <Text style={s.caption}>
            {t(kind === 'income' ? 'stats.shareIncome' : 'stats.share', { percent: percent(total, allTotal) })}
          </Text>
        </Card>

        {subs.length > 1 && (
          <Card style={s.listCard}>
            <Text style={[s.cardTitle, s.cardTitleInList]}>{t('stats.subcategories')}</Text>
            {subs.map((x) => (
              <View key={String(x.categoryId)} style={[s.row, s.rowBorder]}>
                <Text style={s.rowIcon}>{cats.icon(x.categoryId)}</Text>
                <View style={{ flex: 1, gap: 6 }}>
                  <View style={s.rowTop}>
                    <Text style={s.rowName} numberOfLines={1}>
                      {x.categoryId === rootId ? cats.fullName(x.categoryId) : cats.name(x.categoryId)}
                    </Text>
                    <Text style={s.rowPercent}>{percent(x.sum, total)}</Text>
                    <Text style={s.rowSum}>{formatMoney(x.sum)}</Text>
                  </View>
                  <View style={s.track}>
                    <View style={[s.fill, { width: `${(x.sum / subs[0].sum) * 100}%`, backgroundColor: color }]} />
                  </View>
                </View>
              </View>
            ))}
          </Card>
        )}

        <Card style={{ gap: 12 }}>
          <Text style={s.cardTitle}>{t('stats.byMonth')}</Text>
          <BarChart
            bars={trend.map((m) => ({ key: m.month, label: shortMonth(m.month), value: m.sum }))}
            color={color}
            formatValue={(v) => formatMoney(v)}
            activeKey={period.kind === 'year' ? undefined : months.at(-1)}
          />
        </Card>

        {purchases.length > 0 && (
          <Card style={s.listCard}>
            <Text style={[s.cardTitle, s.cardTitleInList]}>{t('stats.purchases')}</Text>
            {purchases.map((p) => (
              <Tap
                key={p.itemId}
                highlight
                scaleTo={1}
                onPress={() => router.push(`/transaction/${p.transactionId}`)}
                style={[s.row, s.rowBorder]}>
                <EmojiTile emoji={cats.icon(p.categoryId)} colorKey={cats.colorKey(p.categoryId)} size={32} />
                <View style={{ flex: 1 }}>
                  <Text style={s.rowName} numberOfLines={1}>
                    {p.name}
                  </Text>
                  <Text style={s.caption} numberOfLines={1}>
                    {[formatDay(p.occurredAt), p.storeName ?? p.note].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <Text style={s.rowSum}>{formatMoney(p.sum)}</Text>
              </Tap>
            ))}
          </Card>
        )}
      </ScrollView>
    </>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    content: { padding: 16, gap: 12, paddingBottom: 40 },
    hero: { gap: 2 },
    period: { ...t.subhead, color: c.muted },
    total: { ...t.display, fontVariant: ['tabular-nums'] },
    caption: { ...t.footnote, color: c.muted },
    listCard: { padding: 0, overflow: 'hidden' },
    cardTitle: { ...t.headline, color: c.text },
    cardTitleInList: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
    rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    rowIcon: { fontSize: 20, width: 28, textAlign: 'center' },
    rowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    rowName: { ...t.callout, fontWeight: '500', color: c.text, flexShrink: 1 },
    rowPercent: { ...t.footnote, color: c.muted, fontVariant: ['tabular-nums'], marginLeft: 'auto' },
    rowSum: { ...t.callout, fontWeight: '600', color: c.text, fontVariant: ['tabular-nums'] },
    track: { height: 5, backgroundColor: c.surfaceAlt, borderRadius: 3, overflow: 'hidden' },
    fill: { height: 5, borderRadius: 3 },
  }),
);
