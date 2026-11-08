import { Fragment, memo, type ReactNode, useDeferredValue, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { type DonutSegment, DonutChart, SplitBar } from '@/components/charts';
import { Icon } from '@/components/Icon';
import { LazyTab } from '@/components/LazyTab';
import { PeriodBar } from '@/components/PeriodBar';
import { PeriodSwap } from '@/components/PeriodSwap';
import { ChangeBadge, LongTrendCard, TrendCard, useStatMoney, YearAveragesCard } from '@/components/StatsParts';
import { BiggestBlock, PlacesBlock, TagsBlock, WeekdaysBlock } from '@/components/StatsBlocks';
import { Tap } from '@/components/Tap';
import { Button, Card, EmojiTile, Segmented } from '@/components/ui';
import { firstDay, merchantSums, pendingTotal, periodTotal, receiptCount, topProducts } from '@/db/analytics';
import type { Kind } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { useAfterFirstFrame } from '@/hooks/useAfterFirstFrame';
import { useCategories } from '@/hooks/useCategories';
import { useMonthSwipe } from '@/hooks/useMonthSwipe';
import { type Timeline, useStatsTimeline } from '@/hooks/useStatsTimeline';
import { useLocale } from '@/i18n';
import { formatDate } from '@/lib/dates';
import { direction } from '@/lib/motion';
import { openScreen } from '@/lib/nav';
import {
  customPeriod,
  dayKey,
  fromPeriodKey,
  lengthInDays,
  parseDay,
  type Period,
  periodAt,
  periodKey,
  shiftPeriod,
} from '@/lib/period';
import { usePerfMount } from '@/lib/perf';
import { useSettings } from '@/lib/settings';
import type { StatsBlock } from '@/lib/statsBlocks';
import {
  badge,
  change,
  foldSmall,
  monthlyAverage,
  percent,
  rollUp,
  roundLevel,
  shades,
  type Step,
  stepRange,
  yearlyAverages,
  yearsCompared,
} from '@/lib/stats';
import { categoryColor, makeStyles, usePalette } from '@/lib/theme';

const ease = LinearTransition.duration(220);
/** key of the slice for receipts OFD has not given yet */
const PENDING = 'pending';
/** key of the gray slice of small categories */
const REST = 'rest';

export default function StatsTab() {
  return (
    <LazyTab>
      <StatsScreen />
    </LazyTab>
  );
}

/** What the donut shows: a slice picked (selected) and the section opened into subcategories (drill). */
type Focus = { selected: string | null; drill: number | null };
const NO_FOCUS: Focus = { selected: null, drill: null };

function StatsScreen() {
  usePerfMount('stats tab', 'tab');
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const s = useStyles();
  // "today" of this screen; the tab stays mounted, so a new day is picked up on the next period change
  const [today, setToday] = useState(() => new Date());
  const [nav, setNav] = useState(() => ({ period: periodAt('month', new Date()), dir: 0 as -1 | 0 | 1 }));
  // the new period is rendered in a deferred (interruptible) render and shown whole when ready:
  // its label and charts switch together, then slide in on the UI thread
  const shown = useDeferredValue(nav);
  const period = shown.period;
  // the label switches when the new period starts to show, not when it is requested
  const [label, setLabel] = useState(() => ({ key: periodKey(nav.period), dir: 0 as -1 | 0 | 1 }));
  const [kind, setKind] = useState<Kind>('expense');
  const [focus, setFocus] = useState<Focus>(NO_FOCUS);
  const setPeriod = (p: Period) => {
    setNav((n) => ({ period: p, dir: direction(n.period.start, p.start) }));
    setFocus(NO_FOCUS);
    setToday(new Date());
  };
  // the category list, stores and products are below the fold: render them a frame later
  const restReady = useAfterFirstFrame();
  // swipe steps the period of whatever kind is picked: month by month, week by week; a custom range stays
  const swipe = useMonthSwipe((delta) => {
    setNav((n) => (n.period.kind === 'custom' ? n : { period: shiftPeriod(n.period, delta), dir: delta }));
    setFocus(NO_FOCUS);
  });
  const first = useDbQuery(() => firstDay(), ['transactions']);
  const firstQr = useDbQuery(() => firstDay('qr'), ['transactions']);

  return (
    <View style={[s.screen, { paddingTop: insets.top }]} {...swipe}>
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[s.content, { paddingTop: 8 }]}>
        <PeriodBar period={fromPeriodKey(label.key)} dir={label.dir} onChange={setPeriod} firstDay={first} today={today} />
        <Segmented<Kind>
          value={kind}
          onChange={(k) => {
            setKind(k);
            setFocus(NO_FOCUS);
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
          layerStyle={s.periodContent}
          onShown={(key) => setLabel((prev) => ({ key, dir: direction(prev.key.split('|')[1], key.split('|')[1]) }))}
          render={(key) => (
            <PeriodStats
              period={fromPeriodKey(key)}
              kind={kind}
              today={today}
              focus={focus}
              onFocus={setFocus}
              onPeriod={setPeriod}
              firstQr={firstQr}
              restReady={restReady}
            />
          )}
        />
        <Button title={t('stats.customize')} icon="settings" onPress={() => openScreen('/stats-blocks')} />
      </ScrollView>
    </View>
  );
}

/**
 * One period's numbers: the total with its donut, the trend, categories, stores, products. Old and
 * new periods are separate layers while they swap; memoized, so the switch itself does not re-render them.
 */
const PeriodStats = memo(function PeriodStats({
  period,
  kind,
  today,
  focus,
  onFocus,
  onPeriod,
  firstQr,
  restReady,
}: {
  period: Period;
  kind: Kind;
  today: Date;
  focus: Focus;
  onFocus: (f: Focus) => void;
  onPeriod: (p: Period) => void;
  firstQr: string | null;
  /** the blocks below the fold are drawn a frame after the tab opens */
  restReady: boolean;
}) {
  const { t } = useTranslation();
  const loc = useLocale();
  const cats = useCategories();
  const c = usePalette();
  const s = useStyles();
  const money = useStatMoney();
  const key = `${period.start}|${period.end}|${kind}`;
  const tables = ['transactions', 'items'] as const;
  const tl = useStatsTimeline(period, kind, today);
  const pending = useDbQuery(() => pendingTotal(period, kind), [...tables], key);
  const other = useDbQuery(() => periodTotal(period, kind === 'expense' ? 'income' : 'expense'), [...tables], key);
  const expense = kind === 'expense';
  const { statsBlocks } = useSettings();
  const showStores = expense && statsBlocks.includes('stores');
  const showProducts = expense && statsBlocks.includes('products');
  const stores = useDbQuery(() => (showStores ? merchantSums(period) : []), [...tables], `${key}|${showStores}`);
  const products = useDbQuery(() => (showProducts ? topProducts(period) : []), [...tables], `${key}|${showProducts}`);
  const receipts = useDbQuery(() => (showStores || showProducts ? receiptCount(period) : 0), [...tables], `${key}|${showStores}|${showProducts}`);

  const long = period.kind === 'custom';
  const total = tl.total;
  const moneyColor = expense ? c.expense : c.income;
  const colorOf = (id: number | null) => (id == null ? c.faint : categoryColor(c, cats.colorKey(id)).color);
  const buckets = useMemo(() => rollUp(tl.sums, cats), [tl.sums, cats]);

  // subcategories of the opened section: the section itself (whole-section items) and its children
  const drill = focus.drill;
  const subs = useMemo(() => {
    if (drill == null) return [];
    return tl.sums.filter((x) => x.categoryId != null && cats.rootOf(x.categoryId)?.id === drill).sort((a, b) => b.sum - a.sum);
  }, [drill, tl.sums, cats]);
  const drillSum = subs.reduce((a, x) => a + x.sum, 0);
  const canDrill = (id: number | null) => id != null && cats.allChildren(id).length > 0;

  const { shown, rest } = useMemo(() => foldSmall(buckets, total), [buckets, total]);
  const restSum = rest.reduce((a, b) => a + b.sum, 0);
  // a tap on "the rest" lights up what it folded in
  const restKeys = useMemo(() => new Set(rest.map((b) => String(b.id))), [rest]);
  const lit = (key: string) => selected == null || selected === key || (selected === REST && restKeys.has(key));
  const shadeList = shades(subs.length);
  const segments: DonutSegment[] =
    drill != null
      ? subs.map((x, i) => ({ key: String(x.categoryId), value: x.sum, color: colorOf(drill), opacity: shadeList[i] }))
      : [
          ...shown.map((b) => ({ key: String(b.id), value: b.sum, color: colorOf(b.id) })),
          ...(restSum > 0 ? [{ key: REST, value: restSum, color: c.faint }] : []),
          ...(pending > 0 ? [{ key: PENDING, value: pending, color: c.muted }] : []),
        ];

  const selected = focus.selected;
  const onSlice = (k: string) => {
    if (drill != null) return onFocus({ drill, selected: selected === k ? null : k });
    // a second tap on the picked section opens it into subcategories
    if (k === selected && canDrill(Number(k))) return onFocus({ selected: null, drill: Number(k) });
    onFocus({ drill: null, selected: selected === k ? null : k });
  };
  const onSliceLong = (k: string) => {
    if (drill == null && k !== REST && k !== PENDING && canDrill(Number(k))) onFocus({ selected: null, drill: Number(k) });
  };
  const onCenter = drill != null ? () => onFocus(selected ? { drill, selected: null } : NO_FOCUS) : selected ? () => onFocus(NO_FOCUS) : undefined;

  const share = (v: number, of: number) => t(expense ? 'stats.ofExpenses' : 'stats.ofIncome', { percent: percent(v, of) });
  let center: { value: number; label: string; sub?: string; colored: boolean };
  if (drill != null) {
    const sub = subs.find((x) => String(x.categoryId) === selected);
    center = sub
      ? { value: sub.sum, label: cats.fullName(sub.categoryId), sub: percent(sub.sum, drillSum), colored: false }
      : { value: drillSum, label: `‹ ${cats.name(drill)}`, sub: share(drillSum, total), colored: false };
  } else if (selected === PENDING) center = { value: pending, label: t('stats.pending'), colored: false };
  else if (selected === REST) center = { value: restSum, label: t('stats.rest'), sub: share(restSum, total), colored: false };
  else {
    const b = buckets.find((x) => String(x.id) === selected);
    center = b
      ? { value: b.sum, label: cats.name(b.id), sub: share(b.sum, total), colored: false }
      : { value: total, label: expense ? t('summary.expenses') : t('summary.income'), colored: true };
  }

  const openCategory = (id: number | null) =>
    openScreen({
      pathname: '/category/[id]',
      params: { id: id == null ? 'none' : String(id), start: period.start, end: period.end, pk: period.kind, kind },
    });
  const openStep = (k: string, step: Step) => {
    if (step === 'year') return onPeriod(periodAt('year', parseDay(`${k}-01-01`)));
    if (step === 'month') return onPeriod(periodAt('month', parseDay(`${k}-01`)));
    const r = stepRange(k);
    const last = parseDay(r.end);
    last.setDate(last.getDate() - 1);
    onPeriod(customPeriod(parseDay(r.start), last < today ? last : today));
  };

  // receipts by QR cover only the end of a long history: stores and products would mislead
  const qrSince = firstQr && firstQr > period.start ? firstQr : null;
  const tomorrow = dayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1));
  const periodEnd = period.end < tomorrow ? period.end : tomorrow;
  const qrShare =
    qrSince == null ? 1 : Math.max(0, lengthInDays({ ...period, start: qrSince, end: periodEnd }) / Math.max(1, lengthInDays({ ...period, end: periodEnd })));
  // up to the period's last day, or to today when the period ended before the first receipt
  const lastDay = parseDay(periodEnd);
  lastDay.setDate(lastDay.getDate() - 1);
  const qrUntil = qrSince && dayKey(lastDay) >= qrSince ? lastDay : today;
  const qrSinceText = qrSince ? formatDate(parseDay(qrSince), { day: 'numeric', month: 'long', year: 'numeric' }, loc) : '';
  const fullCount = tl.fullMonths.length;

  const qrFew = !!qrSince && qrShare < 0.5;
  const qrNote = restReady && expense && qrSince && (
    <Animated.View entering={FadeIn} layout={ease}>
      <Card style={{ gap: 10 }}>
        <Text style={s.cardTitle}>{t('stats.stores')}</Text>
        <Text style={s.note}>{t('stats.qrOnly', { since: qrSinceText })}</Text>
        <Tap onPress={() => onPeriod(customPeriod(parseDay(qrSince), qrUntil))} style={s.link}>
          <Text style={s.linkText}>{`${t('stats.showSince', { since: qrSinceText })} ›`}</Text>
        </Tap>
      </Card>
    </Animated.View>
  );

  const blocks: Record<StatsBlock, ReactNode> = {
    overview: (
      <Card style={s.hero}>
        <View style={s.heroTop}>
          <DonutChart size={148} segments={segments} selectedKey={selected} onPress={onSlice} onLongPress={onSliceLong} onCenterPress={onCenter}>
            <Text style={[s.centerValue, { color: center.colored ? moneyColor : c.text }]} numberOfLines={1} adjustsFontSizeToFit>
              {money(center.value, { currency: false })}
            </Text>
            <Text style={s.centerLabel} numberOfLines={1}>
              {center.label}
            </Text>
            {center.sub && (
              <Text style={s.centerSub} numberOfLines={1}>
                {center.sub}
              </Text>
            )}
          </DonutChart>
          <View style={s.heroSide}>{long ? <LongNumbers tl={tl} kind={kind} /> : <UsualNumbers tl={tl} period={period} kind={kind} />}</View>
        </View>
        {expense && total > 0 && (
          <View style={{ gap: 6 }}>
            <SplitBar
              parts={[
                { key: 'fixed', value: tl.fixed, color: c.faint },
                { key: 'everyday', value: tl.everyday, color: c.expense },
              ]}
            />
            <View style={s.splitLabels}>
              <Text style={s.splitText}>
                {t('stats.fixed')} <Text style={s.splitSum}>{money(tl.fixed)}</Text>
              </Text>
              <Text style={s.splitText}>
                {t('stats.everyday')} <Text style={s.splitSum}>{money(tl.everyday)}</Text>
              </Text>
            </View>
          </View>
        )}
        <View style={s.divider} />
        <Text style={s.leftLine}>
          {expense ? t('summary.income') : t('summary.expenses')} <Text style={s.splitSum}>{money(other)}</Text>
          {' · '}
          <Text style={{ color: (expense ? other - total : total - other) >= 0 ? c.income : c.expense }}>
            {t('stats.left', { value: money(expense ? other - total : total - other, { sign: true }) })}
          </Text>
        </Text>
      </Card>
    ),
    trend: (
      <>
      <Animated.View layout={ease}>
        {long ? (
          <LongTrendCard start={period.start} end={period.end} data={tl} color={moneyColor} today={today} onOpen={openStep} />
        ) : (
          <TrendCard
            data={tl}
            kind={period.kind === 'custom' ? 'month' : period.kind}
            color={moneyColor}
            today={today}
            everydayToggle={expense}
            showForecast={period.kind === 'month' && tl.current}
            onPickMonth={(m) => onPeriod(periodAt('month', parseDay(`${m}-01`)))}
          />
        )}
      </Animated.View>

      {restReady && long && <YearAverages tl={tl} color={moneyColor} />}
      </>
    ),
    categories: !restReady ? null : buckets.length === 0 && pending === 0 ? (
        <Text style={s.empty}>{t('stats.empty')}</Text>
      ) : (
        <Animated.View entering={FadeIn.duration(150)} layout={ease}>
          <Card style={s.listCard}>
            {drill != null
              ? subs.map((x, i) => (
                  <CategoryLine
                    key={String(x.categoryId)}
                    first={i === 0}
                    id={x.categoryId}
                    name={cats.fullName(x.categoryId)}
                    sum={x.sum}
                    total={drillSum}
                    biggest={subs[0].sum}
                    color={colorOf(drill)}
                    opacity={shadeList[i]}
                    change={changeOf(tl, x.categoryId, x.sum, cats.isFixed(x.categoryId), 'category')}
                    perMonth={long && fullCount > 0 ? x.sum / fullCount : null}
                    dimmed={selected != null && selected !== String(x.categoryId)}
                    income={!expense}
                    onPress={() => onSlice(String(x.categoryId))}
                  />
                ))
              : buckets.map((b, i) => (
                  <Expandable
                    key={String(b.id)}
                    first={i === 0}
                    id={b.id}
                    sum={b.sum}
                    total={total}
                    biggest={Math.max(buckets[0]?.sum ?? 0, pending)}
                    tl={tl}
                    long={long}
                    fullCount={fullCount}
                    income={!expense}
                    dimmed={!lit(String(b.id))}
                    onOpen={() => openCategory(b.id)}
                    onLongPress={() => onFocus({ drill: null, selected: selected === String(b.id) ? null : String(b.id) })}
                  />
                ))}
            {drill == null && pending > 0 && (
              <Tap
                highlight
                scaleTo={1}
                onPress={() => onFocus({ drill: null, selected: selected === PENDING ? null : PENDING })}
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
                    <Text style={s.rowSum}>{money(pending)}</Text>
                  </View>
                  <View style={s.track}>
                    <View style={[s.fill, { width: `${(pending / Math.max(1, buckets[0]?.sum ?? 0, pending)) * 100}%`, backgroundColor: c.muted }]} />
                  </View>
                </View>
              </Tap>
            )}
          </Card>
        </Animated.View>
      ),
    // two blocks on few receipts would say the same thing: the note stands once
    stores: qrFew ? qrNote : (
      restReady && stores.length > 0 && (
        <Animated.View entering={FadeIn} layout={ease}>
          <Card style={s.listCard}>
            <CardHeader title={t('stats.stores')} note={t('stats.byReceipts', { count: receipts })} />
            {stores.map((m, i) => (
              <View key={`${m.name}${i}`} style={[s.simpleRow, s.rowBorder]}>
                <View style={{ flex: 1 }}>
                  <Text style={s.rowName} numberOfLines={1}>
                    {m.name ?? '…'}
                  </Text>
                  <Text style={s.rowCaption}>{t('stats.receipts', { count: m.receipts })}</Text>
                </View>
                <Text style={s.rowSum}>{money(m.sum)}</Text>
              </View>
            ))}
          </Card>
        </Animated.View>
      )
    ),
    products: qrFew ? (statsBlocks.includes('stores') ? null : qrNote) : (
      restReady && products.length > 0 && (
        <Animated.View entering={FadeIn} layout={ease}>
          <Card style={s.listCard}>
            <CardHeader title={t('stats.topProducts')} note={t('stats.byReceipts', { count: receipts })} />
            {products.map((p, i) => (
              <View key={`${p.name}${i}`} style={[s.simpleRow, s.rowBorder]}>
                <EmojiTile emoji={cats.icon(p.categoryId)} colorKey={cats.colorKey(p.categoryId)} size={32} />
                <Text style={[s.rowName, { flex: 1 }]} numberOfLines={1}>
                  {p.name}
                </Text>
                <Text style={s.rowPercent}>{t('stats.times', { count: p.times })}</Text>
                <Text style={s.rowSum}>{money(p.sum)}</Text>
              </View>
            ))}
          </Card>
        </Animated.View>
      )
    ),
    tags: restReady && <TagsBlock period={period} kind={kind} color={moneyColor} />,
    places: restReady && <PlacesBlock period={period} kind={kind} />,
    biggest: restReady && <BiggestBlock period={period} kind={kind} />,
    weekdays: restReady && <WeekdaysBlock period={period} kind={kind} color={moneyColor} />,
  };

  return (
    <>
      {statsBlocks.map((id) => (
        <Fragment key={id}>{blocks[id]}</Fragment>
      ))}
    </>
  );
});

/** Change of a category against its own usual level, if worth a badge. */
function changeOf(tl: Timeline, id: number | null, sum: number, fixed: boolean, by: 'root' | 'category') {
  if (!tl.usual || (tl.state !== 'pace' && tl.state !== 'done')) return null;
  const usual = (by === 'root' ? tl.usual.byRoot : tl.usual.byCategory).get(id) ?? 0;
  return badge(tl.comparable(sum, fixed, usual), usual);
}

/** Right of the donut for a week, month or year: against the usual level, and everyday spending per day. */
function UsualNumbers({ tl, period, kind }: { tl: Timeline; period: Period; kind: Kind }) {
  const { t } = useTranslation();
  const loc = useLocale();
  const s = useStyles();
  const c = usePalette();
  const money = useStatMoney();
  const expense = kind === 'expense';
  // a month or week with nothing recorded (a future one, or a gap) has nothing to compare: no "-100%"
  const empty = tl.total === 0 && period.kind !== 'year';
  const d = tl.usual && tl.state !== 'early' && !empty ? change(tl.totalComparable, tl.usual.total) : null;
  // less spending is good, more income is good
  const color = d == null || Math.round(d * 100) === 0 ? c.text : d < 0 === expense ? c.income : c.expense;
  let caption: string;
  let sub: string | null = null;
  if (tl.state === 'early') {
    caption =
      period.kind === 'week'
        ? t('stats.weekStarted')
        : t('stats.monthStarted', { month: formatDate(parseDay(period.start), { month: 'long' }, loc).replace(/^./, (x) => x.toUpperCase()) });
  } else if (tl.usual && empty) caption = t('stats.usually', { value: money(roundLevel(tl.usual.total), { currency: false }) });
  else if (!tl.usual || d == null) caption = t('stats.noPrev');
  else {
    caption =
      period.kind === 'year'
        ? t('stats.usualYear')
        : period.kind === 'week'
          ? t(tl.state === 'pace' ? 'stats.paceWeek' : 'stats.usualWeek')
          : t(tl.state === 'pace' ? 'stats.paceMonth' : 'stats.usualMonth');
    sub =
      period.kind === 'year'
        ? t('stats.lastYear', { value: money(roundLevel(tl.usual.total), { currency: false }) })
        : t('stats.usually', { value: money(roundLevel(tl.usual.total), { currency: false }) });
  }
  const perDay = (expense ? tl.everyday : tl.total) / tl.elapsed;
  return (
    <>
      <View>
        <Text style={[s.heroNumber, { color }]}>{d == null ? '—' : `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(Math.round(d * 100))}%`}</Text>
        <Text style={s.heroCaption}>{caption}</Text>
        {sub && <Text style={s.heroCaption}>{sub}</Text>}
      </View>
      <View>
        <Text style={s.heroNumber}>{money(perDay)}</Text>
        <Text style={s.heroCaption}>{expense ? t('stats.perDayEveryday') : t('stats.perDay')}</Text>
      </View>
    </>
  );
}

/** Right of the donut for a custom (long) period: a month on average, the first full year against the last. */
function LongNumbers({ tl, kind }: { tl: Timeline; kind: Kind }) {
  const { t } = useTranslation();
  const s = useStyles();
  const c = usePalette();
  const money = useStatMoney();
  const expense = kind === 'expense';
  const avg = monthlyAverage(tl.fullMonths, tl.monthTotals);
  const years = useMemo(() => yearsCompared(yearlyAverages(tl.fullMonths, tl.monthTotals)), [tl.fullMonths, tl.monthTotals]);
  const perDay = (
    <View>
      <Text style={s.heroNumber}>{money((expense ? tl.everyday : tl.total) / tl.elapsed)}</Text>
      <Text style={s.heroCaption}>{expense ? t('stats.perDayEveryday') : t('stats.perDay')}</Text>
    </View>
  );
  const yearColor = years && Math.round(years.change * 100) !== 0 ? (years.change < 0 === expense ? c.income : c.expense) : c.text;
  return (
    <>
      {avg != null ? (
        <View>
          <Text style={s.heroNumber}>{money(roundLevel(avg))}</Text>
          <Text style={s.heroCaption}>{t('stats.perMonth')}</Text>
        </View>
      ) : (
        perDay
      )}
      {years ? (
        <View>
          <Text style={[s.heroNumber, { color: yearColor }]}>{`${years.change > 0 ? '+' : years.change < 0 ? '−' : ''}${Math.abs(Math.round(years.change * 100))}%`}</Text>
          <Text style={s.heroCaption}>{t('stats.yearsVs', { to: years.to.year, from: years.from.year })}</Text>
          <Text style={s.heroCaption}>
            {t('stats.yearsVsSums', { to: money(roundLevel(years.to.avg), { currency: false }), from: money(roundLevel(years.from.avg), { currency: false }) })}
          </Text>
        </View>
      ) : avg != null ? (
        perDay
      ) : null}
    </>
  );
}

/** "A month on average" by year, when the period spans more than one year. */
function YearAverages({ tl, color }: { tl: Timeline; color: string }) {
  const years = useMemo(() => yearlyAverages(tl.fullMonths, tl.monthTotals), [tl.fullMonths, tl.monthTotals]);
  if (years.length < 2) return null;
  return (
    <Animated.View entering={FadeIn} layout={ease}>
      <YearAveragesCard years={years} color={color} />
    </Animated.View>
  );
}

function CardHeader({ title, note }: { title: string; note?: string }) {
  const s = useStyles();
  return (
    <View style={s.cardHeader}>
      <Text style={s.cardTitle}>{title}</Text>
      {note && <Text style={s.cardNote}>{note}</Text>}
    </View>
  );
}

/** A category row: tile, name, badge, share, sum, bar; "~65 000 a month" on long periods. */
function CategoryLine({
  first,
  id,
  name,
  sum,
  total,
  biggest,
  color,
  opacity = 1,
  change: delta,
  perMonth,
  dimmed,
  income,
  onPress,
  onLongPress,
}: {
  first: boolean;
  id: number | null;
  name: string;
  sum: number;
  total: number;
  biggest: number;
  color: string;
  opacity?: number;
  change: number | null;
  perMonth: number | null;
  dimmed: boolean;
  income: boolean;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const { t } = useTranslation();
  const cats = useCategories();
  const s = useStyles();
  const money = useStatMoney();
  return (
    <Tap highlight scaleTo={1} onPress={onPress} onLongPress={onLongPress} style={[s.row, !first && s.rowBorder, dimmed && { opacity: 0.45 }]}>
      <EmojiTile emoji={cats.icon(id)} colorKey={cats.colorKey(id)} size={36} />
      <View style={{ flex: 1, gap: 6 }}>
        <View style={s.rowTop}>
          <Text style={s.rowName} numberOfLines={1}>
            {name}
          </Text>
          {delta != null && <ChangeBadge change={delta} income={income} />}
          <Text style={s.rowPercent}>{percent(sum, total)}</Text>
          <Text style={s.rowSum}>{money(sum)}</Text>
        </View>
        <View style={s.track}>
          <View style={[s.fill, { width: `${(sum / Math.max(1, biggest)) * 100}%`, backgroundColor: color, opacity }]} />
        </View>
        {perMonth != null && <Text style={s.rowCaption}>{t('stats.catPerMonth', { value: money(roundLevel(perMonth), { currency: false }) })}</Text>}
      </View>
    </Tap>
  );
}

/** A top-level category that opens into its subcategories right in the list, with a link to its screen. */
function Expandable({
  first,
  id,
  sum,
  total,
  biggest,
  tl,
  long,
  fullCount,
  income,
  dimmed,
  onOpen,
  onLongPress,
}: {
  first: boolean;
  id: number | null;
  sum: number;
  total: number;
  biggest: number;
  tl: Timeline;
  long: boolean;
  fullCount: number;
  income: boolean;
  dimmed: boolean;
  onOpen: () => void;
  onLongPress: () => void;
}) {
  const { t } = useTranslation();
  const cats = useCategories();
  const c = usePalette();
  const s = useStyles();
  const money = useStatMoney();
  const [open, setOpen] = useState(false);
  const color = id == null ? c.faint : categoryColor(c, cats.colorKey(id)).color;
  const subs = useMemo(
    () => (id == null ? [] : tl.sums.filter((x) => x.categoryId != null && cats.rootOf(x.categoryId)?.id === id).sort((a, b) => b.sum - a.sum)),
    [id, tl.sums, cats],
  );
  const hasSubs = subs.some((x) => x.categoryId !== id);
  return (
    <View>
      <CategoryLine
        first={first}
        id={id}
        name={cats.name(id)}
        sum={sum}
        total={total}
        biggest={biggest}
        color={color}
        change={changeOf(tl, id, sum, cats.isFixed(id), 'root')}
        perMonth={long && fullCount > 0 ? sum / fullCount : null}
        dimmed={dimmed}
        income={income}
        onPress={hasSubs ? () => setOpen((o) => !o) : onOpen}
        onLongPress={onLongPress}
      />
      {open && (
        <Animated.View entering={FadeIn.duration(150)} style={s.subs}>
          {/* no badges here: they would cut the names short */}
          {subs.map((x) => {
            return (
              <View key={String(x.categoryId)} style={s.subRow}>
                <Text style={s.subIcon}>{cats.icon(x.categoryId)}</Text>
                <Text style={s.subName} numberOfLines={1}>
                  {x.categoryId === id ? cats.fullName(x.categoryId) : cats.name(x.categoryId)}
                </Text>
                <Text style={s.rowPercent}>{percent(x.sum, sum)}</Text>
                <Text style={s.subSum}>{money(x.sum)}</Text>
              </View>
            );
          })}
          <Tap onPress={onOpen} style={s.link}>
            <Text style={s.linkText}>{`${t('stats.open', { name: cats.name(id) })} ›`}</Text>
          </Tap>
        </Animated.View>
      )}
    </View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bg },
    content: { padding: 16, gap: 12, paddingBottom: 40 },
    periodContent: { gap: 12 },
    hero: { gap: 14 },
    heroTop: { flexDirection: 'row', alignItems: 'center', gap: 18 },
    heroSide: { flex: 1, gap: 14 },
    heroNumber: { ...t.title, color: c.text, fontVariant: ['tabular-nums'] },
    heroCaption: { ...t.footnote, color: c.muted },
    centerValue: { ...t.headline, fontWeight: '700', fontVariant: ['tabular-nums'], maxWidth: 104 },
    centerLabel: { ...t.caption, color: c.muted, maxWidth: 100, textAlign: 'center' },
    centerSub: { ...t.caption, color: c.muted, maxWidth: 100, textAlign: 'center', fontVariant: ['tabular-nums'] },
    splitLabels: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
    splitText: { ...t.footnote, color: c.muted },
    splitSum: { color: c.text, fontWeight: '600', fontVariant: ['tabular-nums'] },
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: c.border },
    leftLine: { ...t.footnote, color: c.muted, fontVariant: ['tabular-nums'] },
    empty: { ...t.subhead, color: c.muted, textAlign: 'center', marginVertical: 24 },
    listCard: { padding: 0, overflow: 'hidden' },
    cardTitle: { ...t.headline, color: c.text },
    cardHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 },
    cardNote: { ...t.caption, color: c.muted, flexShrink: 1, textAlign: 'right' },
    note: { ...t.subhead, color: c.muted },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 10 },
    rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    rowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    rowName: { ...t.callout, fontWeight: '500', color: c.text, flexShrink: 1 },
    rowCaption: { ...t.caption, color: c.muted, marginTop: -2 },
    rowPercent: { ...t.footnote, color: c.muted, fontVariant: ['tabular-nums'], marginLeft: 'auto' },
    rowSum: { ...t.callout, fontWeight: '600', color: c.text, fontVariant: ['tabular-nums'] },
    track: { height: 5, backgroundColor: c.surfaceAlt, borderRadius: 3, overflow: 'hidden' },
    fill: { height: 5, borderRadius: 3 },
    pendingTile: { width: 36, height: 36, borderRadius: 11, backgroundColor: c.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
    simpleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 11 },
    subs: { paddingLeft: 60, paddingRight: 12, paddingBottom: 8, gap: 2 },
    subRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5 },
    subIcon: { ...t.subhead, width: 20, textAlign: 'center' },
    subName: { ...t.subhead, color: c.text, flexShrink: 1 },
    subSum: { ...t.subhead, fontWeight: '600', color: c.text, fontVariant: ['tabular-nums'] },
    link: { alignSelf: 'flex-start', paddingVertical: 6 },
    linkText: { ...t.subhead, fontWeight: '600', color: c.accent },
  }),
);
