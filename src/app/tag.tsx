import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { OperationRow } from '@/components/OperationRow';
import { PeriodBar } from '@/components/PeriodBar';
import { LongTrendCard, TrendCard, useStatMoney } from '@/components/StatsParts';
import { Tap } from '@/components/Tap';
import { Card, EmojiTile } from '@/components/ui';
import { firstDay, operationCategorySums, operationPlaceSums, periodTotal, taggedOperations, withTopCategory } from '@/db/analytics';
import type { Kind } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { timelinePlan } from '@/hooks/useStatsTimeline';
import { useLocale } from '@/i18n';
import { formatDay } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { openScreen } from '@/lib/nav';
import { dayKey, monthOf, parseDay, type Period, periodAt, type PeriodKind } from '@/lib/period';
import { percent, rollUp } from '@/lib/stats';
import { categoryColor, makeStyles, usePalette } from '@/lib/theme';

const TABLES: ('transactions' | 'items')[] = ['transactions', 'items'];
const OPERATIONS_PREVIEW = 10;

/** One tag: how much went on it in a period and in all, over time, by category and place, its operations. */
export default function TagScreen() {
  const params = useLocalSearchParams<{ name: string; start: string; end: string; pk: PeriodKind; kind: Kind }>();
  const { t } = useTranslation();
  const loc = useLocale();
  const cats = useCategories();
  const c = usePalette();
  const s = useStyles();
  const money = useStatMoney();
  const [today] = useState(() => new Date());
  const [allShown, setAllShown] = useState(false);

  const { name, kind } = params;
  const period: Period = useMemo(() => ({ kind: params.pk, start: params.start, end: params.end }), [params.pk, params.start, params.end]);
  const key = `${period.start}|${period.end}|${kind}`;
  const first = useDbQuery(() => firstDay(), ['transactions']);
  const all = useDbQuery(() => taggedOperations(kind).filter((op) => op.tags.includes(name)), TABLES, `${name}|${kind}`);
  const allTotal = all.reduce((sum, op) => sum + op.total, 0);
  const ops = useMemo(() => withTopCategory(all.filter((op) => op.occurredAt >= period.start && op.occurredAt < period.end)), [all, period]);
  const total = ops.reduce((sum, op) => sum + op.total, 0);
  const ids = ops.map((op) => op.id);
  const idsKey = ids.join();
  const periodAll = useDbQuery(() => periodTotal(period, kind), TABLES, key);
  const categorySums = useDbQuery(() => operationCategorySums(ids), TABLES, idsKey);
  const places = useDbQuery(() => operationPlaceSums(ids), TABLES, idsKey);
  const buckets = useMemo(() => rollUp(categorySums, cats), [categorySums, cats]);

  const plan = useMemo(() => timelinePlan(period, today, first), [period, today, first]);
  const trend = useMemo(() => {
    const monthTotals = new Map<string, number>();
    for (const op of all) {
      const month = op.occurredAt.slice(0, 7);
      monthTotals.set(month, (monthTotals.get(month) ?? 0) + op.total);
    }
    return { months: plan.trend, strong: plan.strong, monthTotals, monthFixed: new Map<string, number>(), currentMonth: monthOf(dayKey(today)), usual: null, partialMonth: plan.partial };
  }, [all, plan, today]);

  const color = kind === 'income' ? c.income : c.expense;
  const setPeriod = (p: Period) => {
    setAllShown(false);
    router.setParams({ start: p.start, end: p.end, pk: p.kind });
  };
  const shownOps = allShown ? ops : ops.slice(0, OPERATIONS_PREVIEW);

  return (
    <>
      <Stack.Screen options={{ title: name }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content}>
        <PeriodBar period={period} onChange={setPeriod} firstDay={first} today={today} />

        <Card style={s.hero}>
          <Text style={[s.total, { color }]}>{money(total)}</Text>
          <Text style={s.caption}>
            {t('tags.shareLine', {
              share: t(kind === 'income' ? 'stats.shareOfIncome' : 'stats.shareOfExpenses', { percent: percent(total, periodAll) }),
              times: t('stats.timesCount', { count: ops.length }),
            })}
          </Text>
          <Text style={s.caption}>{t('tags.allTime', { sum: money(allTotal), times: t('stats.timesCount', { count: all.length }) })}</Text>
        </Card>

        {period.kind === 'custom' ? (
          <LongTrendCard start={period.start} end={period.end} data={trend} color={color} today={today} />
        ) : (
          <TrendCard
            data={trend}
            kind={period.kind}
            color={color}
            today={today}
            everydayToggle={false}
            showForecast={false}
            onPickMonth={(month) => setPeriod(periodAt('month', parseDay(`${month}-01`)))}
          />
        )}

        {buckets.length > 0 && (
          <Card style={s.list}>
            <Text style={s.cardTitle}>{t('stats.categories')}</Text>
            {buckets.map((b) => (
              <View key={String(b.id)} style={[s.row, s.divider]}>
                <EmojiTile emoji={cats.icon(b.id)} colorKey={cats.colorKey(b.id)} size={32} />
                <View style={{ flex: 1, gap: 6 }}>
                  <View style={s.rowTop}>
                    <Text style={s.rowName} numberOfLines={1}>
                      {cats.name(b.id)}
                    </Text>
                    <Text style={s.rowPercent}>{percent(b.sum, buckets.reduce((sum, x) => sum + x.sum, 0))}</Text>
                    <Text style={s.rowSum}>{money(b.sum)}</Text>
                  </View>
                  <View style={s.track}>
                    <View style={[s.fill, { width: `${(b.sum / buckets[0].sum) * 100}%`, backgroundColor: b.id == null ? c.faint : categoryColor(c, cats.colorKey(b.id)).color }]} />
                  </View>
                </View>
              </View>
            ))}
          </Card>
        )}

        {places.length > 0 && (
          <Card style={s.list}>
            <Text style={s.cardTitle}>{t('stats.where')}</Text>
            {places.map((p, i) => (
              <View key={`${p.name}${i}`} style={[s.row, s.divider]}>
                <View style={{ flex: 1 }}>
                  <Text style={s.rowName} numberOfLines={1}>
                    {p.name}
                  </Text>
                  <Text style={s.caption}>{t('stats.timesCount', { count: p.times })}</Text>
                </View>
                <Text style={s.rowSum}>{money(p.sum)}</Text>
              </View>
            ))}
          </Card>
        )}

        {ops.length > 0 && (
          <Card style={s.list}>
            <Text style={s.cardTitle}>{t('split.operations')}</Text>
            {shownOps.map((op) => (
              <OperationRow
                key={op.id}
                divider
                source={op.source}
                categoryId={op.categoryId}
                name={op.source === 'split' ? (op.title ?? t('split.title')) : op.source === 'qr' ? (op.storeName ?? cats.fullName(op.categoryId)) : cats.fullName(op.categoryId)}
                meta={[formatDay(op.occurredAt, loc), op.note].filter(Boolean).join(' · ')}
                amount={formatMoney(op.total)}
                onPress={() => openScreen(op.source === 'split' ? `/split/${op.id}` : `/transaction/${op.id}`)}
              />
            ))}
            {shownOps.length < ops.length && (
              <Tap highlight scaleTo={1} onPress={() => setAllShown(true)} style={[s.row, s.divider, s.showAll]}>
                <Text style={s.rowName}>{t('stats.showAll', { n: ops.length })}</Text>
              </Tap>
            )}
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
    total: { ...t.display, fontVariant: ['tabular-nums'] },
    caption: { ...t.footnote, color: c.muted },
    list: { padding: 0, overflow: 'hidden' },
    cardTitle: { ...t.headline, color: c.text, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
    divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    rowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    rowName: { ...t.callout, fontWeight: '500', color: c.text, flexShrink: 1 },
    rowPercent: { ...t.footnote, color: c.muted, fontVariant: ['tabular-nums'], marginLeft: 'auto' },
    rowSum: { ...t.callout, fontWeight: '600', color: c.text, fontVariant: ['tabular-nums'] },
    showAll: { justifyContent: 'center' },
    track: { height: 5, backgroundColor: c.surfaceAlt, borderRadius: 3, overflow: 'hidden' },
    fill: { height: 5, borderRadius: 3 },
  }),
);
