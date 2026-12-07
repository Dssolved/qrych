import { Fragment, memo, type ReactNode, useDeferredValue, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { type DonutSegment, DonutChart } from '@/components/charts';
import { Icon, type IconName } from '@/components/Icon';
import { LazyTab } from '@/components/LazyTab';
import { PeriodBar } from '@/components/PeriodBar';
import { PeriodSwap } from '@/components/PeriodSwap';
import { ChangeBadge, LongTrendCard, percentText, TrendCard, useStatMoney, YearAveragesCard } from '@/components/StatsParts';
import { BiggestBlock, TagsBlock, WeekdaysBlock } from '@/components/StatsBlocks';
import { Tap } from '@/components/Tap';
import { Button, Card, EmojiTile, Segmented } from '@/components/ui';
import { firstDay, pendingTotal, periodTotal, placeSums, receiptCount, topProducts } from '@/db/analytics';
import type { Kind } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { useAfterFirstFrame } from '@/hooks/useAfterFirstFrame';
import { useCategories } from '@/hooks/useCategories';
import { useMonthSwipe } from '@/hooks/useMonthSwipe';
import { type Badge, type Timeline, useStatsTimeline } from '@/hooks/useStatsTimeline';
import { useLocale } from '@/i18n';
import { formatDate } from '@/lib/dates';
import { direction } from '@/lib/motion';
import { openScreen } from '@/lib/nav';
import { openSlice } from '@/lib/openSlice';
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
  foldSmall,
  averageMonth,
  percent,
  rollUp,
  roundLevel,
  shades,
  type Step,
  stepRange,
  yearlyAverages,
} from '@/lib/stats';
import { useTabBannerFloor, useTabBottomSpace } from '@/lib/bannerSpace';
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
  // the bottom banners stand on this tab's bottom edge, over the tab bar
  const [floorRef, onFloorLayout] = useTabBannerFloor();
  const bottomSpace = useTabBottomSpace();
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
  const firstPlace = useDbQuery(() => firstDay('place'), ['transactions']);

  return (
    <View ref={floorRef} onLayout={onFloorLayout} style={[s.screen, { paddingTop: insets.top }]} {...swipe}>
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[s.content, { paddingTop: 8, paddingBottom: s.content.paddingBottom + bottomSpace }]}>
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
              firstPlace={firstPlace}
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
  firstPlace,
  restReady,
}: {
  period: Period;
  kind: Kind;
  today: Date;
  focus: Focus;
  onFocus: (f: Focus) => void;
  onPeriod: (p: Period) => void;
  firstQr: string | null;
  firstPlace: string | null;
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
  const showStores = statsBlocks.includes('stores');
  const showProducts = expense && statsBlocks.includes('products');
  const stores = useDbQuery(() => (showStores ? placeSums(period, undefined, kind) : []), [...tables], `${key}|${showStores}`);
  const products = useDbQuery(() => (showProducts ? topProducts(period) : []), [...tables], `${key}|${showProducts}`);
  const receipts = useDbQuery(() => (showProducts ? receiptCount(period) : 0), [...tables], `${key}|${showProducts}`);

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
  // a hint under the donut (a tile's or the chip's meaning): one at a time, gone with a new focus
  const [hint, setHint] = useState<{ key: string; of: string } | null>(null);
  const focusKey = `${kind}|${drill}|${selected}`;
  const shownHint = hint && hint.of === focusKey ? hint.key : null;
  const toggleHint = (key: string) => setHint((h) => (h && h.of === focusKey && h.key === key ? null : { key, of: focusKey }));
  const onCenter =
    drill != null
      ? () => onFocus(selected ? { drill, selected: null } : NO_FOCUS)
      : selected
        ? () => onFocus(NO_FOCUS)
        : () => toggleHint('chip');

  const share = (v: number, of: number) => t(expense ? 'stats.ofExpenses' : 'stats.ofIncome', { percent: percent(v, of) });
  // what the top block is about: everything, or the picked category (its tiles and chip follow it)
  let heroFocus: { id: number | null; by: 'root' | 'category'; sum: number } | null = null;
  let center: { value: number; label: string | null; sub?: string; colored: boolean };
  if (drill != null) {
    const sub = subs.find((x) => String(x.categoryId) === selected);
    heroFocus = sub ? { id: sub.categoryId, by: 'category', sum: sub.sum } : { id: drill, by: 'root', sum: drillSum };
    center = sub
      ? { value: sub.sum, label: cats.fullName(sub.categoryId), colored: false }
      : { value: drillSum, label: `‹ ${cats.name(drill)}`, colored: false };
  } else if (selected === PENDING) center = { value: pending, label: t('stats.pending'), colored: false };
  else if (selected === REST) center = { value: restSum, label: t('stats.rest'), sub: share(restSum, total), colored: false };
  else {
    const b = buckets.find((x) => String(x.id) === selected);
    if (b) heroFocus = { id: b.id, by: 'root', sum: b.sum };
    center = b
      ? { value: b.sum, label: cats.name(b.id), colored: false }
      : // the tab says it is spending (income): the center needs no word for it, the chip says how it compares
        { value: total, label: null, colored: true };
  }
  const heroNumbers = heroFocus ? tl.focusOf(heroFocus.id, heroFocus.by, heroFocus.sum) : null;
  const chipChange = long || selected === PENDING || selected === REST ? null : heroFocus ? heroNumbers!.change : 'change' in tl.compare ? tl.compare.change : null;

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

  // receipts by QR, and places at all, cover only the end of a long history (the Money Manager import has
  // neither): places and products over it would mislead
  const tomorrow = dayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1));
  const periodEnd = period.end < tomorrow ? period.end : tomorrow;
  // up to the period's last day, or to today when the period ended before the first one
  const lastDay = parseDay(periodEnd);
  lastDay.setDate(lastDay.getDate() - 1);
  const coverage = (first: string | null) => {
    const since = first && first > period.start ? first : null;
    const share =
      since == null ? 1 : Math.max(0, lengthInDays({ ...period, start: since, end: periodEnd }) / Math.max(1, lengthInDays({ ...period, end: periodEnd })));
    return { since, few: !!since && share < 0.5, text: since ? formatDate(parseDay(since), { day: 'numeric', month: 'long', year: 'numeric' }, loc) : '' };
  };
  const qr = coverage(firstQr);
  const place = coverage(firstPlace);
  const sinceNote = (since: string | null, title: string, text: string, sinceText: string) =>
    restReady &&
    expense &&
    since && (
      <Animated.View entering={FadeIn} layout={ease}>
        <Card style={{ gap: 10 }}>
          <Text style={s.cardTitle}>{title}</Text>
          <Text style={s.note}>{text}</Text>
          <Tap onPress={() => onPeriod(customPeriod(parseDay(since), dayKey(lastDay) >= since ? lastDay : today))} style={s.link}>
            <Text style={s.linkText}>{`${t('stats.showSince', { since: sinceText })} ›`}</Text>
          </Tap>
        </Card>
      </Animated.View>
    );
  // both short: one note for the two blocks, with the later start (from there both have data)
  const bothFew = place.few && qr.few && statsBlocks.includes('stores') && showProducts;
  const placeNote = bothFew
    ? sinceNote(qr.since, t('stats.stores'), place.since === qr.since ? t('stats.placesProductsSince', { since: qr.text }) : t('stats.placesAndProductsSince', { places: place.text, products: qr.text }), qr.text)
    : sinceNote(place.since, t('stats.stores'), t('stats.placesSince', { since: place.text }), place.text);
  const productsNote = sinceNote(qr.since, t('stats.topProducts'), t('stats.qrOnly', { since: qr.text }), qr.text);

  const blocks: Record<StatsBlock, ReactNode> = {
    overview: (
      <Card style={s.hero}>
        <View style={[s.heroTop, s.heroCentered]}>
          <DonutChart size={168} segments={segments} selectedKey={selected} onPress={onSlice} onLongPress={onSliceLong} onCenterPress={onCenter}>
            <Text style={[s.centerValue, { color: center.colored ? moneyColor : c.text }]} numberOfLines={1} adjustsFontSizeToFit>
              {money(center.value, { currency: false })}
            </Text>
            {center.label && (
              <Text style={s.centerLabel} numberOfLines={1}>
                {center.label}
              </Text>
            )}
            {center.sub && (
              <Text style={s.centerSub} numberOfLines={1}>
                {center.sub}
              </Text>
            )}
            {chipChange != null && <ChangeChip change={chipChange} income={!expense} lit={shownHint === 'chip'} />}
          </DonutChart>
        </View>
        <HeroTiles
          tl={tl}
          period={period}
          kind={kind}
          other={other}
          focus={heroFocus}
          focusNumbers={heroNumbers}
          chipChange={chipChange}
          hint={shownHint}
          onHint={toggleHint}
        />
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
            quiet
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
                    change={changeOf(tl, x.categoryId, x.sum, 'category')}
                    perMonth={long ? tl.perMonthOf(x.categoryId, 'category') : null}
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
    // one block for every place: a receipt's store, a push's shop, "Где" of a manual entry
    stores:
      place.few && expense ? (
        placeNote
      ) : (
        restReady &&
        stores.length > 0 && (
          <Animated.View entering={FadeIn} layout={ease}>
            <Card style={s.listCard}>
              <CardHeader title={t('stats.stores')} />
              {stores.map((m, i) => (
                <Tap
                  key={`${m.name}${i}`}
                  highlight
                  scaleTo={1}
                  onPress={() => m.name && openSlice({ by: 'place', value: m.name }, { period, kind })}
                  style={[s.simpleRow, s.rowBorder]}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.rowName} numberOfLines={1}>
                      {m.name}
                    </Text>
                    <Text style={s.rowCaption}>{t('stats.visits', { count: m.times })}</Text>
                  </View>
                  <Text style={s.rowSum}>{money(m.sum)}</Text>
                </Tap>
              ))}
            </Card>
          </Animated.View>
        )
      ),
    // two notes on a short history would say the same thing: with both short the places' note stands for both
    products: qr.few ? (bothFew ? null : productsNote) : (
      restReady && products.length > 0 && (
        <Animated.View entering={FadeIn} layout={ease}>
          <Card style={s.listCard}>
            <CardHeader title={t('stats.topProducts')} note={t('stats.byReceipts', { count: receipts })} />
            {products.map((p, i) => (
              <Tap
                key={`${p.name}${i}`}
                highlight
                scaleTo={1}
                onPress={() => openSlice({ by: 'product', value: p.key }, { title: p.name, period, kind })}
                style={[s.simpleRow, s.rowBorder]}>
                <EmojiTile emoji={cats.icon(p.categoryId)} colorKey={cats.colorKey(p.categoryId)} size={32} />
                <Text style={[s.rowName, { flex: 1 }]} numberOfLines={1}>
                  {p.name}
                </Text>
                <Text style={s.rowPercent}>{t('stats.times', { count: p.times })}</Text>
                <Text style={s.rowSum}>{money(p.sum)}</Text>
              </Tap>
            ))}
          </Card>
        </Animated.View>
      )
    ),
    // each bar in its tag's color, not red: red is spent money, a row of red bars reads as an alarm (Artyom, 2026-11-15/16)
    tags: restReady && <TagsBlock period={period} kind={kind} />,
    biggest: restReady && <BiggestBlock period={period} kind={kind} />,
    weekdays: restReady && <WeekdaysBlock period={period} kind={kind} color={moneyColor} today={today} />,
  };

  return (
    <>
      {statsBlocks.map((id) => (
        <Fragment key={id}>{blocks[id]}</Fragment>
      ))}
    </>
  );
});

/** A category's mark against its own level (docs/STATS_USUAL_BY_DAY.md): percent in a finished period, tenge by this day. */
const changeOf = (tl: Timeline, id: number | null, sum: number, by: 'root' | 'category') => tl.badgeOf(id, by, sum);

/** The change in the donut's center: «−10%», green when spending is less than usual (income: more). */
function ChangeChip({ change, income, lit }: { change: number; income: boolean; lit: boolean }) {
  const s = useStyles();
  const c = usePalette();
  const pct = Math.round(change * 100);
  const good = pct !== 0 && pct < 0 !== income;
  const color = pct === 0 ? c.muted : good ? c.income : c.expense;
  return (
    <View style={[s.chip, { borderColor: lit ? color : 'transparent', backgroundColor: c.surfaceAlt }]}>
      <Text style={[s.chipText, { color }]}>{percentText(change)}</Text>
    </View>
  );
}

type Hint = { title: string; body: string };
type Tile = { key: string; icon: IconName; value: string; label: string; color?: string; bar?: number; hint: Hint; dim?: boolean };

/**
 * Under the donut: the period's numbers as tiles — an icon, a number, a word (docs/STATS_USUAL_BY_DAY.md, the top
 * block). A tap on a tile opens a small card: what the number is and what it stands on; a tap on the chip lights the
 * tile it was compared with and says by how much. A picked slice turns them into its own numbers.
 */
function HeroTiles({
  tl,
  period,
  kind,
  other,
  focus,
  focusNumbers,
  chipChange,
  hint,
  onHint,
}: {
  tl: Timeline;
  period: Period;
  kind: Kind;
  other: number;
  focus: { id: number | null; by: 'root' | 'category'; sum: number } | null;
  focusNumbers: ReturnType<Timeline['focusOf']> | null;
  chipChange: number | null;
  hint: string | null;
  onHint: (key: string) => void;
}) {
  const { t } = useTranslation();
  const loc = useLocale();
  const s = useStyles();
  const c = usePalette();
  const money = useStatMoney();
  const cats = useCategories();
  const expense = kind === 'expense';
  const cmp = tl.compare;
  const long = period.kind === 'custom';
  const amount = (v: number) => money(v, { currency: false });
  const level = (v: number) => money(roundLevel(v), { currency: false });
  const sum = focus ? focus.sum : tl.total;
  const days = Math.max(1, tl.elapsed);
  const dayText = cmp.mode === 'toDay' ? (period.kind === 'week' ? t('compare.weekdaysTo').split(',')[cmp.day - 1] : t('compare.dayOfMonth', { day: cmp.day })) : '';
  const dateText = (day: string, month: 'long' | 'short') => formatDate(parseDay(day), { day: 'numeric', month }, loc);
  const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
  const name = focus ? cats.name(focus.id) : null;
  const tiles: Tile[] = [];

  // ---- what it is compared with, and the chip's words for it
  const lv = focus
    ? focusNumbers?.level
    : cmp.mode === 'toDay' || cmp.mode === 'usual' || cmp.mode === 'empty' || cmp.mode === 'year' || cmp.mode === 'incomeNow'
      ? cmp.level
      : cmp.mode === 'prev'
        ? cmp.prevTotal
        : null;
  let vs = ''; // «чем обычно к 15-му», «чем месяцем раньше», «чем в 2025 к 15 ноября»
  if (lv != null && cmp.mode !== 'none' && cmp.mode !== 'early') {
    const avgBody = t(period.kind === 'week' ? 'hint.avgWeeks' : 'hint.avgMonths', { fact: amount(sum) });
    if (cmp.mode === 'toDay') {
      vs = t('hint.vsByDay', { day: dayText, value: level(lv) });
      tiles.push({ key: 'usual', icon: 'usualByDay', value: level(lv), label: t('compare.byDay', { day: dayText }), hint: { title: t('hint.byDay', { day: dayText, value: level(lv) }), body: avgBody } });
    } else if (cmp.mode === 'year') {
      const when = cmp.to ? dateText(cmp.to, 'long') : null;
      vs = when ? t('hint.vsYearBy', { year: cmp.prevYear, date: when, value: amount(lv) }) : t('hint.vsYear', { year: cmp.prevYear, value: amount(lv) });
      tiles.push({
        key: 'usual',
        icon: 'usualByDay',
        value: amount(lv),
        label: cmp.to ? `${cmp.prevYear} · ${dateText(cmp.to, 'short')}` : String(cmp.prevYear),
        hint: {
          title: cap(when ? t('compare.inYearBy', { year: cmp.prevYear, date: when, value: amount(lv) }) : t('compare.inYear', { year: cmp.prevYear, value: amount(lv) })),
          body: t(when ? 'hint.yearBodyBy' : 'hint.yearBody', { fact: amount(sum) }),
        },
      });
    } else if (cmp.mode === 'prev') {
      vs = t('hint.vsPrev', { value: amount(lv) });
      tiles.push({ key: 'usual', icon: 'usualByDay', value: amount(lv), label: t('compare.monthBefore'), hint: { title: t('hint.prev', { value: amount(lv) }), body: t('hint.now', { fact: amount(sum) }) } });
    } else if (cmp.mode === 'incomeNow') {
      tiles.push({ key: 'usual', icon: 'usualByDay', value: `~${level(lv)}`, label: t('compare.usual'), hint: { title: t('hint.usualIncome', { value: level(lv) }), body: t('hint.avgMonthsIncome', { fact: amount(sum) }) } });
    } else {
      vs = t(period.kind === 'week' ? 'hint.vsUsualWeek' : 'hint.vsUsualMonth', { value: level(lv) });
      tiles.push({
        key: 'usual',
        icon: 'usualByDay',
        value: level(lv),
        label: t('compare.usual'),
        hint: { title: t(period.kind === 'week' ? 'hint.usualWeek' : 'hint.usualMonth', { value: level(lv) }), body: avgBody },
      });
    }
  }
  // a long period: an average month instead
  if (long && !focus) {
    const avg = averageMonth(tl.fullMonths, tl.monthTotals, tl.firstMonth);
    if (avg != null)
      tiles.push({
        key: 'usual',
        icon: 'usualByDay',
        value: level(avg),
        label: t('compare.perMonth'),
        hint: { title: t('hint.perMonth', { value: level(avg) }), body: t('hint.perMonthBody', { count: tl.fullMonths.length }) },
      });
  }

  // ---- where the month ends up (spending), what is left to the usual (income)
  const forecast = focus ? focusNumbers?.forecast : tl.forecast?.all;
  if (expense && cmp.mode === 'toDay' && forecast != null && period.kind === 'month')
    tiles.push({
      key: 'forecast',
      icon: 'forecast',
      value: `~${level(forecast)}`,
      label: t('compare.forecast'),
      hint: { title: t('hint.forecast', { value: level(forecast) }), body: t('hint.forecastBody', { fact: amount(sum), rest: level(Math.max(0, forecast - sum)) }) },
    });
  if (!expense && cmp.mode === 'incomeNow' && lv != null && !focus && cmp.fact > 0) {
    const diff = lv - cmp.fact;
    tiles.push({
      key: 'forecast',
      icon: 'forecast',
      value: `${diff > 0 ? '~' : '+'}${level(Math.abs(diff))}`,
      label: t(diff > 0 ? 'compare.toUsual' : 'compare.overUsual'),
      hint: {
        title: t(diff > 0 ? 'hint.toUsual' : 'hint.overUsual', { value: level(Math.abs(diff)) }),
        body: t('hint.cameOf', { fact: amount(cmp.fact), usual: level(lv) }),
      },
    });
  }

  // ---- everyday spending and per day; income and a picked slice — the sum per day
  if (expense && !focus)
    tiles.push({
      key: 'everyday',
      icon: 'everyday',
      value: amount(tl.everyday),
      label: `${amount(tl.everyday / days)}/${t('compare.day')}`,
      bar: tl.total > 0 ? tl.everyday / tl.total : 0,
      hint: {
        title: t('hint.everyday', { value: amount(tl.everyday) }),
        body:
          tl.fixed > 0
            ? t('hint.everydayBody', { fixed: amount(tl.fixed), perDay: amount(tl.everyday / days) })
            : t('hint.everydayNoFixed', { perDay: amount(tl.everyday / days) }),
      },
    });
  else
    tiles.push({
      key: 'everyday',
      icon: expense ? 'everyday' : 'price',
      value: amount(sum / days),
      label: `/${t('compare.day')}`,
      hint: { title: t('hint.perDay', { value: amount(sum / days) }), body: t('hint.perDayBody', { sum: amount(sum), days }) },
    });

  // ---- the balance: income minus spending; not a category's, so it fades when a slice is picked
  const balance = expense ? other - tl.total : tl.total - other;
  tiles.push({
    key: 'balance',
    icon: 'balance',
    value: money(balance, { currency: false, sign: true }),
    label: t('compare.balance'),
    color: balance >= 0 ? c.income : c.expense,
    hint: {
      title: t('hint.balance', { value: money(balance, { currency: false, sign: true }) }),
      body: t('hint.balanceBody', { income: amount(expense ? other : tl.total), spent: amount(expense ? tl.total : other) }),
    },
    dim: !!focus,
  });

  // ---- the chip's card: by how much, against what
  let card = tiles.find((x) => x.key === hint)?.hint ?? null;
  if (hint === 'chip' && chipChange != null && lv != null) {
    const shown = cmp.mode === 'prev' ? lv : roundLevel(lv);
    const fact = focus ? (cmp.mode === 'toDay' ? (focusNumbers?.level ?? 0) * (1 + chipChange) : sum) : cmp.mode === 'year' ? cmp.fact : tl.total;
    const diff = Math.round(fact - shown);
    const pct = Math.round(chipChange * 100);
    card = {
      title: pct === 0 ? t('hint.chipSame') : t(diff < 0 ? 'hint.chipLess' : 'hint.chipMore', { value: amount(Math.abs(diff)) }),
      body: vs,
    };
  }
  const lit = hint === 'chip' ? 'usual' : hint;
  const litTile = tiles.find((x) => x.key === lit);

  return (
    <View style={{ gap: 8 }}>
      <View style={s.tiles}>
        {tiles.map((x) => (
          <Tap
            key={x.key}
            onPress={() => onHint(x.key)}
            scaleTo={0.97}
            accessibilityRole="button"
            accessibilityHint={x.hint.title}
            style={[s.tile, lit === x.key && { borderColor: c.text }, ((lit && lit !== x.key) || x.dim) && { opacity: 0.45 }]}>
            <Icon name={x.icon} size={18} color={c.muted} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[s.tileValue, x.color && { color: x.color }]} numberOfLines={1} adjustsFontSizeToFit>
                {x.value}
              </Text>
              {x.bar != null && (
                <View style={s.tileBar}>
                  <View style={{ width: `${Math.round(x.bar * 100)}%`, backgroundColor: c.expense }} />
                </View>
              )}
              <Text style={s.tileLabel} numberOfLines={1}>
                {x.label}
              </Text>
            </View>
          </Tap>
        ))}
      </View>
      {card && (
        <Animated.View entering={FadeIn.duration(150)} style={s.hintCard}>
          {litTile && <Icon name={hint === 'chip' ? 'usualByDay' : litTile.icon} size={20} color={c.text} />}
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.hintTitle}>{name && hint !== 'balance' ? `${name} · ${card.title}` : card.title}</Text>
            {!!card.body && <Text style={s.hintBody}>{card.body}</Text>}
          </View>
        </Animated.View>
      )}
    </View>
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
  change: Badge | null;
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
          {delta != null && <ChangeBadge badge={delta} income={income} />}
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
        change={changeOf(tl, id, sum, 'root')}
        perMonth={long ? tl.perMonthOf(id, 'root') : null}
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
                {/* of all spending (income), like the rows around it: two kinds of percent in one column read wrong */}
                <Text style={s.rowPercent}>{percent(x.sum, total)}</Text>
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
    // the top block: the donut alone in the middle, a chip in it, tiles under it
    heroCentered: { justifyContent: 'center' },
    chip: { marginTop: 4, borderRadius: 10, borderWidth: 1.5, paddingHorizontal: 8, paddingVertical: 1 },
    chipText: { ...t.footnote, fontWeight: '700', fontVariant: ['tabular-nums'] },
    tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    tile: { flexBasis: '47%', flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.surfaceAlt, borderRadius: 12, borderWidth: 1.5, borderColor: 'transparent', paddingHorizontal: 10, paddingVertical: 8 },
    tileValue: { ...t.callout, fontWeight: '700', color: c.text, fontVariant: ['tabular-nums'] },
    tileLabel: { ...t.caption, color: c.muted },
    tileBar: { flexDirection: 'row', height: 3, borderRadius: 2, overflow: 'hidden', backgroundColor: c.border, marginVertical: 3 },
    hintCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.surfaceAlt, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 },
    // prose, not a column: tabular digits made «1» as wide as «8» and «141 079» read as «1 4 1  0 7 9»
    hintTitle: { ...t.subhead, fontWeight: '600', color: c.text },
    hintBody: { ...t.footnote, color: c.muted },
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
