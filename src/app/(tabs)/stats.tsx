import { memo, useDeferredValue, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BarChart, DonutChart } from '@/components/charts';
import { LazyTab } from '@/components/LazyTab';
import { PeriodBar } from '@/components/PeriodBar';
import { PeriodSwap } from '@/components/PeriodSwap';
import { Tap } from '@/components/Tap';
import { Icon } from '@/components/Icon';
import { Card, EmojiTile, Segmented } from '@/components/ui';
import { categorySums, merchantSums, monthlyTotals, pendingTotal, periodTotal, topProducts } from '@/db/analytics';
import type { Kind } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { useAfterFirstFrame } from '@/hooks/useAfterFirstFrame';
import { useCategories } from '@/hooks/useCategories';
import { useMonthSwipe } from '@/hooks/useMonthSwipe';
import { formatMoney } from '@/lib/money';
import { direction } from '@/lib/motion';
import { elapsedDays, fromPeriodKey, parseDay, type Period, periodAt, periodKey, shiftPeriod, trendWindow } from '@/lib/period';
import { usePerfMount } from '@/lib/perf';
import { useMonthAnim } from '@/lib/settings';
import { percent, rollUp, shortMonth } from '@/lib/stats';
import { categoryColor, makeStyles, usePalette } from '@/lib/theme';
import { openScreen } from '@/lib/nav';

const ease = LinearTransition.duration(220);
/** key of the slice for receipts OFD has not given yet */
const PENDING = 'pending';

export default function StatsTab() {
  return (
    <LazyTab>
      <StatsScreen />
    </LazyTab>
  );
}

function StatsScreen() {
  usePerfMount('stats tab', 'tab');
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const s = useStyles();
  const [nav, setNav] = useState(() => ({ period: periodAt('month', new Date()), dir: 0 as -1 | 0 | 1 }));
  // the new period is rendered in a deferred (interruptible) render and shown whole when ready:
  // its label and charts switch together, then slide in on the UI thread
  const shown = useDeferredValue(nav);
  const period = shown.period;
  // the label switches when the new period starts to show, not when it is requested
  const [label, setLabel] = useState(() => ({ key: periodKey(nav.period), dir: 0 as -1 | 0 | 1 }));
  const setPeriod = (p: Period) => setNav((n) => ({ period: p, dir: direction(n.period.start, p.start) }));
  const [kind, setKind] = useState<Kind>('expense');
  const monthAnim = useMonthAnim();
  const [selected, setSelected] = useState<string | null>(null);
  // the category list, stores and products are below the fold: render them a frame later
  const restReady = useAfterFirstFrame();
  // swipe steps the period of whatever kind is picked: month by month, week by week...
  const swipe = useMonthSwipe((delta) => {
    setNav((n) => ({ period: shiftPeriod(n.period, delta), dir: delta }));
    setSelected(null);
  });

  return (
    <View style={[s.screen, { paddingTop: insets.top }]} {...swipe}>
    <ScrollView contentContainerStyle={[s.content, { paddingTop: 8 }]}>
      <PeriodBar
        period={fromPeriodKey(label.key)}
        dir={label.dir}
        onChange={(p) => {
          setPeriod(p);
          setSelected(null);
        }}
      />
      <Segmented<Kind>
        value={kind}
        onChange={(k) => {
          setKind(k);
          setSelected(null);
        }}
        options={[
          { value: 'expense', label: t('summary.expenses') },
          { value: 'income', label: t('summary.income') },
        ]}
      />

      {/* the period on screen stays until the new one is laid out, then they swap with a slide + fade;
          switching kind does not swap */}
      <PeriodSwap
        periodKey={periodKey(period)}
        dir={shown.dir}
        mode={monthAnim}
        layerStyle={s.periodContent}
        onShown={(key) => setLabel((prev) => ({ key, dir: direction(prev.key.split('|')[1], key.split('|')[1]) }))}
        render={(key) => (
          <PeriodStats
            period={fromPeriodKey(key)}
            kind={kind}
            selected={selected}
            onSelect={setSelected}
            onPickMonth={(m) => {
              setPeriod(periodAt('month', parseDay(`${m}-01`)));
              setSelected(null);
            }}
            restReady={restReady}
          />
        )}
      />
    </ScrollView>
    </View>
  );
}

/**
 * One period's numbers: hero, trend, categories, stores, products. Old and new periods are
 * separate layers while they swap; memoized, so the switch itself does not re-render them.
 */
const PeriodStats = memo(function PeriodStats({
  period,
  kind,
  selected,
  onSelect,
  onPickMonth,
  restReady,
}: {
  period: Period;
  kind: Kind;
  selected: string | null;
  onSelect: (key: string | null) => void;
  onPickMonth: (month: string) => void;
  /** the blocks below the fold are drawn a frame after the tab opens */
  restReady: boolean;
}) {
  const { t } = useTranslation();
  const cats = useCategories();
  const c = usePalette();
  const s = useStyles();
  const key = `${period.start}|${period.end}|${kind}`;
  const tables = ['transactions', 'items'] as const;
  const sums = useDbQuery(() => categorySums(period, kind), [...tables], key);
  const pending = useDbQuery(() => pendingTotal(period, kind), [...tables], key);
  const total = useDbQuery(() => periodTotal(period, kind), [...tables], key);
  const prevTotal = useDbQuery(() => periodTotal(shiftPeriod(period, -1), kind), [...tables], key);
  const { months, active: activeMonth } = useMemo(() => trendWindow(period), [period]);
  const trend = useDbQuery(() => monthlyTotals(months, kind), [...tables], `${months.join()}|${kind}`);
  const stores = useDbQuery(() => (kind === 'expense' ? merchantSums(period) : []), [...tables], key);
  const products = useDbQuery(() => (kind === 'expense' ? topProducts(period) : []), [...tables], key);

  const buckets = useMemo(() => rollUp(sums, cats), [sums, cats]);
  const biggest = Math.max(buckets[0]?.sum ?? 0, pending);
  const colorOf = (id: number | null) => (id == null ? c.faint : categoryColor(c, cats.colorKey(id)).color);
  const selectedBucket = buckets.find((b) => String(b.id) === selected);
  const selectedSum = selected === PENDING ? pending : selectedBucket?.sum;

  const change = prevTotal > 0 ? (total - prevTotal) / prevTotal : null;
  // more spending is bad, more income is good
  const changeColor = change == null || change === 0 ? c.muted : (change > 0) === (kind === 'expense') ? c.expense : c.income;
  const moneyColor = kind === 'income' ? c.income : c.expense;

  const openCategory = (id: number | null) =>
    openScreen({
      pathname: '/category/[id]',
      params: { id: id == null ? 'none' : String(id), start: period.start, end: period.end, pk: period.kind, kind },
    });

  return (
    <>
      <Card style={s.hero}>
        <DonutChart
          size={148}
          segments={[
            ...buckets.map((b) => ({ key: String(b.id), value: b.sum, color: colorOf(b.id) })),
            ...(pending > 0 ? [{ key: PENDING, value: pending, color: c.muted }] : []),
          ]}
          selectedKey={selected}
          onSelect={onSelect}>
          <Text style={[s.centerValue, { color: selectedSum != null ? c.text : moneyColor }]} numberOfLines={1} adjustsFontSizeToFit>
            {formatMoney(selectedSum ?? total, { currency: false })}
          </Text>
          <Text style={s.centerLabel} numberOfLines={1}>
            {selected === PENDING
              ? t('stats.pending')
              : selectedBucket
                ? cats.name(selectedBucket.id)
                : kind === 'income'
                  ? t('summary.income')
                  : t('summary.expenses')}
          </Text>
        </DonutChart>
        <View style={s.heroSide}>
          <View>
            <Text style={[s.heroNumber, { color: changeColor }]}>
              {change == null ? '—' : `${change > 0 ? '+' : ''}${Math.round(change * 100)}%`}
            </Text>
            <Text style={s.heroCaption}>{change == null ? t('stats.noPrev') : t('stats.vsPrev')}</Text>
          </View>
          <View>
            <Text style={s.heroNumber}>{formatMoney(Math.round(total / elapsedDays(period) / 100) * 100)}</Text>
            <Text style={s.heroCaption}>{t('stats.perDay')}</Text>
          </View>
        </View>
      </Card>

      <Animated.View layout={ease}>
        <Card style={{ gap: 12 }}>
          <Text style={s.cardTitle}>{t('stats.byMonth')}</Text>
          <BarChart
            bars={trend.map((m) => ({ key: m.month, label: shortMonth(m.month), value: m.sum }))}
            color={moneyColor}
            formatValue={(v) => formatMoney(v)}
            activeKey={activeMonth}
            onPress={onPickMonth}
          />
        </Card>
      </Animated.View>

      {!restReady ? null : buckets.length === 0 && pending === 0 ? (
        <Text style={s.empty}>{t('stats.empty')}</Text>
      ) : (
        <Animated.View entering={FadeIn.duration(150)} layout={ease}>
          <Card style={s.listCard}>
            {buckets.map((b, i) => {
              const active = selected === String(b.id);
              return (
                <Tap
                  key={String(b.id)}
                  highlight
                  scaleTo={1}
                  onPress={() => openCategory(b.id)}
                  onLongPress={() => onSelect(active ? null : String(b.id))}
                  style={[s.row, i > 0 && s.rowBorder, selected != null && !active && { opacity: 0.45 }]}>
                  <EmojiTile emoji={cats.icon(b.id)} colorKey={cats.colorKey(b.id)} size={36} />
                  <View style={{ flex: 1, gap: 6 }}>
                    <View style={s.rowTop}>
                      <Text style={s.rowName} numberOfLines={1}>
                        {cats.name(b.id)}
                      </Text>
                      <Text style={s.rowPercent}>{percent(b.sum, total)}</Text>
                      <Text style={s.rowSum}>{formatMoney(b.sum)}</Text>
                    </View>
                    <View style={s.track}>
                      <View style={[s.fill, { width: `${(b.sum / biggest) * 100}%`, backgroundColor: colorOf(b.id) }]} />
                    </View>
                  </View>
                </Tap>
              );
            })}
            {pending > 0 && (
              <Tap
                highlight
                scaleTo={1}
                onPress={() => onSelect(selected === PENDING ? null : PENDING)}
                style={[s.row, buckets.length > 0 && s.rowBorder, selected != null && selected !== PENDING && { opacity: 0.45 }]}>
                <View style={s.pendingTile}>
                  <Icon name="pending" size={20} color={c.muted} />
                </View>
                <View style={{ flex: 1, gap: 6 }}>
                  <View style={s.rowTop}>
                    <Text style={s.rowName} numberOfLines={1}>
                      {t('stats.pending')}
                    </Text>
                    <Text style={s.rowPercent}>{percent(pending, total)}</Text>
                    <Text style={s.rowSum}>{formatMoney(pending)}</Text>
                  </View>
                  <View style={s.track}>
                    <View style={[s.fill, { width: `${(pending / biggest) * 100}%`, backgroundColor: c.muted }]} />
                  </View>
                </View>
              </Tap>
            )}
          </Card>
        </Animated.View>
      )}


      {restReady && stores.length > 0 && (
        <Animated.View entering={FadeIn} layout={ease}>
          <Card style={s.listCard}>
            <Text style={[s.cardTitle, s.cardTitleInList]}>{t('stats.stores')}</Text>
            {stores.map((m, i) => (
              <View key={`${m.name}${i}`} style={[s.simpleRow, s.rowBorder]}>
                <View style={{ flex: 1 }}>
                  <Text style={s.rowName} numberOfLines={1}>
                    {m.name ?? '…'}
                  </Text>
                  <Text style={s.rowCaption}>{t('stats.receipts', { count: m.receipts })}</Text>
                </View>
                <Text style={s.rowSum}>{formatMoney(m.sum)}</Text>
              </View>
            ))}
          </Card>
        </Animated.View>
      )}

      {restReady && products.length > 0 && (
        <Animated.View entering={FadeIn} layout={ease}>
          <Card style={s.listCard}>
            <Text style={[s.cardTitle, s.cardTitleInList]}>{t('stats.topProducts')}</Text>
            {products.map((p, i) => (
              <View key={`${p.name}${i}`} style={[s.simpleRow, s.rowBorder]}>
                <EmojiTile emoji={cats.icon(p.categoryId)} colorKey={cats.colorKey(p.categoryId)} size={32} />
                <Text style={[s.rowName, { flex: 1 }]} numberOfLines={1}>
                  {p.name}
                </Text>
                <Text style={s.rowPercent}>{t('stats.times', { count: p.times })}</Text>
                <Text style={s.rowSum}>{formatMoney(p.sum)}</Text>
              </View>
            ))}
          </Card>
        </Animated.View>
      )}
    </>
  );
});

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bg },
    content: { padding: 16, gap: 12, paddingBottom: 40 },
    periodContent: { gap: 12 },
    hero: { flexDirection: 'row', alignItems: 'center', gap: 18 },
    heroSide: { flex: 1, gap: 16 },
    heroNumber: { ...t.title, color: c.text, fontVariant: ['tabular-nums'] },
    heroCaption: { ...t.footnote, color: c.muted },
    centerValue: { ...t.headline, fontWeight: '700', fontVariant: ['tabular-nums'], maxWidth: 104 },
    centerLabel: { ...t.caption, color: c.muted, maxWidth: 100, textAlign: 'center' },
    empty: { ...t.subhead, color: c.muted, textAlign: 'center', marginVertical: 24 },
    listCard: { padding: 0, overflow: 'hidden' },
    cardTitle: { ...t.headline, color: c.text },
    cardTitleInList: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 10 },
    rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    rowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    rowName: { ...t.callout, fontWeight: '500', color: c.text, flexShrink: 1 },
    rowCaption: { ...t.caption, color: c.muted, marginTop: 2 },
    rowPercent: { ...t.footnote, color: c.muted, fontVariant: ['tabular-nums'], marginLeft: 'auto' },
    rowSum: { ...t.callout, fontWeight: '600', color: c.text, fontVariant: ['tabular-nums'] },
    track: { height: 5, backgroundColor: c.surfaceAlt, borderRadius: 3, overflow: 'hidden' },
    fill: { height: 5, borderRadius: 3 },
    pendingTile: { width: 36, height: 36, borderRadius: 11, backgroundColor: c.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
    simpleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 11 },
  }),
);
