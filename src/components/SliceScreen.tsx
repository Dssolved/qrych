// One slice of spending on its own screen — a tag, a place, a product (DECISIONS «Магазин и место — одно»,
// ROADMAP wave 6): how much went in a period and in all, over time, by category and place, operation by operation.
import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { firstDay, periodTotal, type Slice, sliceItems } from '@/db/analytics';
import type { Kind } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { timelinePlan } from '@/hooks/useStatsTimeline';
import { useLocale } from '@/i18n';
import { formatDay } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { openScreen } from '@/lib/nav';
import { openSlice } from '@/lib/openSlice';
import { customPeriod, dayKey, monthOf, parseDay, type Period, periodAt, type PeriodKind } from '@/lib/period';
import { percent, rollUp } from '@/lib/stats';
import { updateSettings, useSettings } from '@/lib/settings';
import { shortStoreName } from '@/lib/stores';
import { categoryColor, makeStyles, usePalette } from '@/lib/theme';

import { OperationRow } from './OperationRow';
import { PeriodBar } from './PeriodBar';
import { type PlaceLook, PlaceHabits, PlaceProducts } from './PlaceParts';
import { LongTrendCard, TrendCard, useStatMoney } from './StatsParts';
import { Tap } from './Tap';
import { Card, EmojiTile, Segmented } from './ui';

const TABLES: ('transactions' | 'items')[] = ['transactions', 'items'];
const OPERATIONS_PREVIEW = 10;

type SliceItem = ReturnType<typeof sliceItems>[number];

/** The period a slice screen is opened with: from Stats — its own; from an operation — all time. */
export type SliceParams = { start?: string; end?: string; pk?: PeriodKind; kind?: Kind };

/** The items of one operation as a row: its part in the slice, under its biggest category there. */
function byOperation(rows: SliceItem[]) {
  const operations = new Map<number, SliceItem & { count: number; top: number; byCategory: Map<number | null, number> }>();
  for (const row of rows) {
    const prev = operations.get(row.transactionId);
    const op = prev
      ? { ...prev, sum: prev.sum + row.sum, quantity: prev.quantity + row.quantity, count: prev.count + 1, categoryId: row.sum > prev.top ? row.categoryId : prev.categoryId, top: Math.max(prev.top, row.sum) }
      : { ...row, count: 1, top: row.sum, byCategory: new Map<number | null, number>() };
    op.byCategory.set(row.categoryId, (op.byCategory.get(row.categoryId) ?? 0) + row.sum);
    operations.set(row.transactionId, op);
  }
  return [...operations.values()].map((op) => ({ ...op, categories: [...op.byCategory].sort((a, b) => b[1] - a[1]).map(([id]) => id) }));
}

type SliceOperation = ReturnType<typeof byOperation>[number];

/** Where the slice was spent, biggest first; money given back for a purchase is no visit. */
function byPlace(rows: SliceItem[]) {
  const places = new Map<string, { sum: number; visits: Set<number> }>();
  for (const { storeName, sum, transactionId, refundOf } of rows) {
    if (!storeName) continue;
    const prev = places.get(storeName) ?? { sum: 0, visits: new Set<number>() };
    if (refundOf == null) prev.visits.add(transactionId);
    places.set(storeName, { sum: prev.sum + sum, visits: prev.visits });
  }
  return [...places].map(([name, v]) => ({ name, sum: v.sum, times: v.visits.size })).sort((a, b) => b.sum - a.sum);
}

const visitsOf = (rows: SliceItem[]) => new Set(rows.filter((r) => r.refundOf == null).map((r) => r.transactionId)).size;

export function SliceScreen({ slice, title, params }: { slice: Slice; title: string; params: SliceParams }) {
  const { t } = useTranslation();
  const loc = useLocale();
  const cats = useCategories();
  const c = usePalette();
  const s = useStyles();
  const money = useStatMoney();
  const [today] = useState(() => new Date());
  const [allShown, setAllShown] = useState(false);
  const { devPlaceLook } = useSettings();
  const look: PlaceLook = devPlaceLook;
  const place = slice.by === 'place';

  const kind = params.kind ?? 'expense';
  const first = useDbQuery(() => firstDay(), ['transactions']);
  const all = useDbQuery(() => sliceItems(slice, kind), TABLES, `${slice.by}|${slice.value}|${kind}`);
  // all time: from the slice's first purchase (or the first operation) to today
  const since = all.length ? all[all.length - 1].occurredAt.slice(0, 10) : first;
  const period: Period = useMemo(
    () => (params.start && params.end && params.pk ? { kind: params.pk, start: params.start, end: params.end } : customPeriod(parseDay(since ?? dayKey(today)), today)),
    [params.pk, params.start, params.end, since, today],
  );
  const key = `${period.start}|${period.end}|${kind}`;
  const inPeriod = useMemo(() => all.filter((row) => row.occurredAt >= period.start && row.occurredAt < period.end), [all, period]);
  const allTotal = all.reduce((sum, row) => sum + row.sum, 0);
  const total = inPeriod.reduce((sum, row) => sum + row.sum, 0);
  const ops = useMemo(() => byOperation(inPeriod), [inPeriod]);
  const places = useMemo(() => (slice.by === 'place' ? [] : byPlace(inPeriod)), [inPeriod, slice.by]);
  const buckets = useMemo(() => rollUp(inPeriod, cats), [inPeriod, cats]);
  const periodAll = useDbQuery(() => periodTotal(period, kind), TABLES, key);

  // a tag counts operations; a place and a product — visits, money given back is none
  const timesOf = (rows: SliceItem[]) =>
    slice.by === 'tag' ? t('stats.operationsCount', { count: new Set(rows.map((r) => r.transactionId)).size }) : t('stats.visits', { count: visitsOf(rows) });

  const plan = useMemo(() => timelinePlan(period, today, first), [period, today, first]);
  const trend = useMemo(() => {
    const monthTotals = new Map<string, number>();
    for (const row of all) {
      const month = row.occurredAt.slice(0, 7);
      monthTotals.set(month, (monthTotals.get(month) ?? 0) + row.sum);
    }
    // no outline of the current month here: the pace it drew is gone, «by this day» for a slice is a later step (ROADMAP)
    return { months: plan.trend, strong: plan.strong, monthTotals, monthFixed: new Map<string, number>(), currentMonth: monthOf(dayKey(today)), usual: null, partialMonth: plan.partial, forecast: null };
  }, [all, plan, today]);

  const color = kind === 'income' ? c.income : c.expense;
  const setPeriod = (p: Period) => {
    setAllShown(false);
    router.setParams({ start: p.start, end: p.end, pk: p.kind });
  };
  const shownOps = allShown ? ops : ops.slice(0, OPERATIONS_PREVIEW);

  // a product's row says where and how much; a place's — when, and what went there (the receipt's categories,
  // as on the main list); a tag's — where, or what
  const opName = (op: SliceOperation) =>
    slice.by === 'product'
      ? (op.storeName ?? cats.fullName(op.categoryId))
      : slice.by === 'place'
        ? formatDay(op.occurredAt, loc)
        : op.source === 'qr'
          ? (op.storeName ?? cats.fullName(op.categoryId))
          : cats.fullName(op.categoryId);
  const opMeta = (op: SliceOperation) => {
    if (slice.by === 'place') return [op.categories.map((id) => cats.name(id)).join(', '), op.note].filter(Boolean).join(' · ');
    const qty = slice.by === 'product' && op.quantity !== 1 ? `${op.quantity} ${op.unit ?? ''} × ${formatMoney(op.price)}` : null;
    const part = slice.by !== 'product' && op.count < op.itemCount ? t('tags.itemsOf', { n: op.count, total: op.itemCount }) : null;
    return [formatDay(op.occurredAt, loc), qty, part, op.note].filter(Boolean).join(' · ');
  };

  return (
    <>
      {/* a store's legal name is long: the header shows its short form, the stats and lists keep it whole */}
      <Stack.Screen options={{ title: place ? shortStoreName(title) : title }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content}>
        <PeriodBar period={period} onChange={setPeriod} firstDay={first} today={today} />
        {__DEV__ && place && (
          <Segmented<PlaceLook>
            value={look}
            onChange={(devPlaceLook) => updateSettings({ devPlaceLook })}
            options={[
              { value: 'tiles', label: 'A · tiles' },
              { value: 'line', label: 'B · line' },
              { value: 'rows', label: 'C · rows' },
            ]}
          />
        )}

        <Card style={s.hero}>
          <Text style={[s.total, { color }]}>{money(total)}</Text>
          <Text style={s.caption}>
            {t('tags.shareLine', {
              share: t(kind === 'income' ? 'stats.shareOfIncome' : 'stats.shareOfExpenses', { percent: percent(total, periodAll) }),
              times: timesOf(inPeriod),
            })}
          </Text>
          {place && look === 'line' && <PlaceHabits rows={inPeriod} today={today} look={look} />}
          <Text style={s.caption}>{t('tags.allTime', { sum: money(allTotal), times: timesOf(all) })}</Text>
          {place && look !== 'line' && <PlaceHabits rows={inPeriod} today={today} look={look} />}
        </Card>

        {place && <PlaceProducts rows={inPeriod} period={period} kind={kind} />}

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

        {/* one product is mostly in one category: the block would only repeat it */}
        {buckets.length > (slice.by === 'product' ? 1 : 0) && (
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
              <Tap
                key={`${p.name}${i}`}
                highlight
                scaleTo={1}
                onPress={() => openSlice({ by: 'place', value: p.name }, { period, kind })}
                style={[s.row, s.divider]}>
                <View style={{ flex: 1 }}>
                  <Text style={s.rowName} numberOfLines={1}>
                    {p.name}
                  </Text>
                  <Text style={s.caption}>{t('stats.visits', { count: p.times })}</Text>
                </View>
                <Text style={s.rowSum}>{money(p.sum)}</Text>
              </Tap>
            ))}
          </Card>
        )}

        {ops.length > 0 && (
          <Card style={s.list}>
            <Text style={s.cardTitle}>{t('group.operations')}</Text>
            {shownOps.map((op) => (
              <OperationRow
                key={op.transactionId}
                divider
                source={op.source}
                categoryId={op.categoryId}
                name={opName(op)}
                meta={opMeta(op)}
                amount={formatMoney(op.sum)}
                onPress={() => openScreen(`/transaction/${op.transactionId}`)}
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
