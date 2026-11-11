import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { ChangeBadge, LongTrendCard, TrendCard, useStatMoney, YearAveragesCard } from '@/components/StatsParts';
import { Tap } from '@/components/Tap';
import { Card, EmojiTile } from '@/components/ui';
import { categoryPurchases, periodTotal, placeSums, typeProducts, typeSums } from '@/db/analytics';
import type { Kind } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { useAfterFirstFrame } from '@/hooks/useAfterFirstFrame';
import { useCategories } from '@/hooks/useCategories';
import { useStatsTimeline } from '@/hooks/useStatsTimeline';
import { useLocale } from '@/i18n';
import { Icon } from '@/components/Icon';
import type { ProductType } from '@/lib/productTypes';
import { formatDay } from '@/lib/dates';
import { openScreen } from '@/lib/nav';
import { dayKey, parseDay, type Period, periodAt, type PeriodKind, periodLabel } from '@/lib/period';
import { BADGE_MIN_CHANGE, badge, biggestMover, change, monthlyAverage, percent, roundLevel, type Step, stepRange, yearlyAverages } from '@/lib/stats';
import { categoryColor, makeStyles, usePalette } from '@/lib/theme';
import { EMOJI } from '@/lib/typography';

/** Purchases shown before "show all": the screen's point is above them, and a big month is hundreds of rows. */
const PURCHASES_PREVIEW = 10;

/** One top-level category (or "uncategorized") within a period: against its usual level, trend, subcategories, places, purchases. */
export default function CategoryScreen() {
  const params = useLocalSearchParams<{ id: string; start: string; end: string; pk: PeriodKind; kind: Kind }>();
  const { t } = useTranslation();
  const loc = useLocale();
  const cats = useCategories();
  const c = usePalette();
  const s = useStyles();
  const money = useStatMoney();
  const [today] = useState(() => new Date());
  const restReady = useAfterFirstFrame();

  const period: Period = useMemo(
    () => ({ kind: params.pk, start: params.start, end: params.end }),
    [params.pk, params.start, params.end],
  );
  const kind = params.kind;
  const income = kind === 'income';
  const rootId = params.id === 'none' ? null : Number(params.id);
  const children = useMemo(() => (rootId == null ? [] : cats.allChildren(rootId)), [rootId, cats]);
  // the section itself (items put on "whole section") plus its subcategories; null = uncategorized
  const ids = useMemo(() => (rootId == null ? null : [rootId, ...children.map((ch) => ch.id)]), [rootId, children]);

  const key = `${params.id}|${period.start}|${period.end}|${kind}`;
  const tables = ['transactions', 'items'] as const;
  const tl = useStatsTimeline(period, kind, today, ids);
  const allTotal = useDbQuery(() => periodTotal(period, kind), [...tables], key);
  const places = useDbQuery(() => placeSums(period, ids, kind), [...tables], key);
  const purchases = useDbQuery(() => (restReady ? categoryPurchases(period, ids, kind) : []), [...tables], `${key}|${restReady}`);
  // «Что покупал»: by product type; a tap opens the products of one type bought most often
  const types = useDbQuery(() => (restReady ? typeSums(period, ids, kind) : []), [...tables], `${key}|${restReady}`);
  const [openType, setOpenType] = useState<{ key: string; type: ProductType } | null>(null);
  const openedType = openType?.key === key ? openType.type : null;
  const typeTop = useDbQuery(() => (openedType ? typeProducts(period, ids, kind, openedType) : []), [...tables], `${key}|${openedType}`);
  const typed = types.filter((x) => x.type != null);
  const untyped = types.find((x) => x.type == null);

  // back to the short list when the period changes
  const [allShownFor, setAllShownFor] = useState<string | null>(null);
  const shownPurchases = allShownFor === key ? purchases : purchases.slice(0, PURCHASES_PREVIEW);

  const total = tl.total;
  const long = period.kind === 'custom';
  const color = rootId == null ? c.faint : categoryColor(c, cats.colorKey(rootId)).color;
  const subs = useMemo(() => [...tl.sums].sort((a, b) => b.sum - a.sum), [tl.sums]);
  const fullCount = tl.fullMonths.length;

  // against the usual level of this category, and which subcategory moved it most
  const usual = tl.usual;
  const delta = usual && (tl.state === 'pace' || tl.state === 'done') ? change(tl.totalComparable, usual.total) : null;
  let plate: string | null = null;
  if (delta != null && usual) {
    if (Math.abs(delta) < BADGE_MIN_CHANGE) plate = t('stats.asUsual');
    else {
      const caption =
        period.kind === 'year'
          ? `${t('stats.usualYear')} · ${t('stats.lastYear', { value: money(roundLevel(usual.total), { currency: false }) })}`
          : `${t(period.kind === 'week' ? 'stats.usualWeek' : 'stats.usualMonth')} — ${t('stats.usually', { value: money(roundLevel(usual.total), { currency: false }) })}`;
      plate = `${delta > 0 ? '↑' : '↓'} ${Math.round(Math.abs(delta) * 100)}% ${caption}`;
      if (children.length > 0) {
        const comparable = subs.map((x) => ({ categoryId: x.categoryId, sum: tl.comparable(x.sum, cats.isFixed(x.categoryId), usual.byCategory.get(x.categoryId)) }));
        const mover = biggestMover(comparable, usual.byCategory, ids ?? [], delta > 0 ? 1 : -1);
        if (mover != null && mover !== rootId) plate += `. ${t(delta > 0 ? 'stats.grewMost' : 'stats.fellMost', { name: cats.name(mover) })}`;
      }
    }
  }
  const plateColor = delta == null || Math.abs(delta) < BADGE_MIN_CHANGE ? c.muted : delta > 0 !== income ? c.expense : c.income;

  const avgMonth = long ? monthlyAverage(tl.fullMonths, tl.monthTotals) : null;
  const years = useMemo(() => (long ? yearlyAverages(tl.fullMonths, tl.monthTotals) : []), [long, tl.fullMonths, tl.monthTotals]);

  // stays on this screen: the period changes in place
  const setPeriod = (p: Period) => router.setParams({ start: p.start, end: p.end, pk: p.kind });
  const openStep = (k: string, step: Step) => {
    if (step === 'year') return setPeriod(periodAt('year', parseDay(`${k}-01-01`)));
    if (step === 'month') return setPeriod(periodAt('month', parseDay(`${k}-01`)));
    const r = stepRange(k);
    const tomorrow = dayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1));
    setPeriod({ kind: 'custom', start: r.start, end: r.end < tomorrow ? r.end : tomorrow });
  };

  return (
    <>
      <Stack.Screen options={{ title: `${cats.icon(rootId)} ${cats.name(rootId)}` }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content}>
        <Card style={s.hero}>
          <Text style={s.period}>{periodLabel(period, loc, today)}</Text>
          <Text style={[s.total, { color: income ? c.income : c.expense }]}>{money(total)}</Text>
          <Text style={s.caption}>
            {t('stats.shareDay', {
              share: t(income ? 'stats.shareOfIncome' : 'stats.shareOfExpenses', { percent: percent(total, allTotal) }),
              perDay: money(total / tl.elapsed),
            })}
          </Text>
          {avgMonth != null && <Text style={s.caption}>{t('stats.catPerMonth', { value: money(roundLevel(avgMonth)) })}</Text>}
          {plate && (
            <View style={[s.plate, { borderColor: plateColor }]}>
              <Text style={[s.plateText, { color: plateColor }]}>{plate}</Text>
            </View>
          )}
        </Card>

        {long ? (
          <LongTrendCard start={period.start} end={period.end} data={tl} color={color} today={today} onOpen={openStep} />
        ) : (
          <TrendCard
            data={tl}
            kind={period.kind === 'custom' ? 'month' : period.kind}
            color={color}
            today={today}
            everydayToggle={false}
            showForecast={period.kind === 'month' && tl.current}
            onPickMonth={(m) => setPeriod(periodAt('month', parseDay(`${m}-01`)))} />
        )}

        {long && years.length > 1 && <YearAveragesCard years={years} color={color} />}

        {subs.length > 1 && (
          <Card style={s.listCard}>
            <Text style={[s.cardTitle, s.cardTitleInList]}>{t('stats.subcategories')}</Text>
            {subs.map((x) => {
              const u = usual?.byCategory.get(x.categoryId);
              const d = usual && (tl.state === 'pace' || tl.state === 'done') ? badge(tl.comparable(x.sum, cats.isFixed(x.categoryId), u), u) : null;
              return (
                <View key={String(x.categoryId)} style={[s.row, s.rowBorder]}>
                  <Text style={s.rowIcon}>{cats.icon(x.categoryId)}</Text>
                  <View style={{ flex: 1, gap: 6 }}>
                    <View style={s.rowTop}>
                      <Text style={s.rowName} numberOfLines={1}>
                        {x.categoryId === rootId ? cats.fullName(x.categoryId) : cats.name(x.categoryId)}
                      </Text>
                      {d != null && <ChangeBadge change={d} income={income} />}
                      <Text style={s.rowPercent}>{percent(x.sum, total)}</Text>
                      <Text style={s.rowSum}>{money(x.sum)}</Text>
                    </View>
                    <View style={s.track}>
                      <View style={[s.fill, { width: `${(x.sum / subs[0].sum) * 100}%`, backgroundColor: color }]} />
                    </View>
                    {long && fullCount > 0 && <Text style={s.caption}>{t('stats.catPerMonth', { value: money(roundLevel(x.sum / fullCount), { currency: false }) })}</Text>}
                  </View>
                </View>
              );
            })}
          </Card>
        )}

        {typed.length > 0 && (
          <Card style={s.listCard}>
            <Text style={[s.cardTitle, s.cardTitleInList]}>{t('stats.whatBought')}</Text>
            {typed.map((x) => {
              const type = x.type!;
              const open = openedType === type;
              return (
                <View key={type} style={s.rowBorder}>
                  <Tap highlight scaleTo={1} onPress={() => setOpenType(open ? null : { key, type })} accessibilityRole="button" accessibilityState={{ expanded: open }} style={s.row}>
                    <View style={{ flex: 1, gap: 6 }}>
                      <View style={s.rowTop}>
                        <Text style={s.rowName} numberOfLines={1}>
                          {t(`ptype.${type}`)}
                        </Text>
                        <Text style={s.caption}>{t('stats.timesBought', { count: x.times })}</Text>
                        <Text style={s.rowPercent}>{percent(x.sum, total)}</Text>
                        <Text style={s.rowSum}>{money(x.sum)}</Text>
                      </View>
                      <View style={s.track}>
                        <View style={[s.fill, { width: `${(x.sum / typed[0].sum) * 100}%`, backgroundColor: color }]} />
                      </View>
                    </View>
                    <Icon name={open ? 'collapse' : 'expand'} size={20} color={c.faint} />
                  </Tap>
                  {open &&
                    typeTop.map((p, i) => (
                      <View key={`${p.name}${i}`} style={s.product}>
                        <Text style={s.productName} numberOfLines={1}>
                          {p.name}
                        </Text>
                        <Text style={s.caption}>{`×${p.times}`}</Text>
                        <Text style={s.productSum}>{money(p.sum)}</Text>
                      </View>
                    ))}
                </View>
              );
            })}
            {untyped && (
              <View style={[s.row, s.rowBorder]}>
                <Text style={[s.rowName, { color: c.muted, flex: 1 }]} numberOfLines={1}>
                  {t('stats.whatBoughtNoType')}
                </Text>
                <Text style={s.rowPercent}>{percent(untyped.sum, total)}</Text>
                <Text style={[s.rowSum, { color: c.muted }]}>{money(untyped.sum)}</Text>
              </View>
            )}
          </Card>
        )}

        {places.length > 0 && (
          <Card style={s.listCard}>
            <Text style={[s.cardTitle, s.cardTitleInList]}>{t('stats.where')}</Text>
            {places.map((p, i) => (
              <View key={`${p.name}${i}`} style={[s.row, s.rowBorder]}>
                <View style={{ flex: 1 }}>
                  <Text style={s.rowName} numberOfLines={1}>
                    {p.name}
                  </Text>
                  <Text style={s.caption}>{t('stats.operationsCount', { count: p.times })}</Text>
                </View>
                <Text style={s.rowSum}>{money(p.sum)}</Text>
              </View>
            ))}
          </Card>
        )}

        {purchases.length > 0 && (
          <Card style={s.listCard}>
            <Text style={[s.cardTitle, s.cardTitleInList]}>{t('stats.purchases')}</Text>
            {shownPurchases.map((p) => (
              <Tap
                key={p.itemId}
                highlight
                scaleTo={1}
                onPress={() => openScreen(`/transaction/${p.transactionId}`)}
                style={[s.row, s.rowBorder]}>
                <EmojiTile emoji={cats.icon(p.categoryId)} colorKey={cats.colorKey(p.categoryId)} size={32} />
                <View style={{ flex: 1 }}>
                  <Text style={s.rowName} numberOfLines={1}>
                    {p.name || cats.name(p.categoryId)}
                  </Text>
                  <Text style={s.caption} numberOfLines={1}>
                    {[formatDay(p.occurredAt, loc), p.storeName ?? p.note].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <Text style={s.rowSum}>{money(p.sum)}</Text>
              </Tap>
            ))}
            {shownPurchases.length < purchases.length && (
              <Tap highlight scaleTo={1} onPress={() => setAllShownFor(key)} style={[s.row, s.rowBorder, s.showAll]}>
                <Text style={s.showAllText}>{t('stats.showAll', { n: purchases.length })}</Text>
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
    period: { ...t.subhead, color: c.muted },
    total: { ...t.display, fontVariant: ['tabular-nums'] },
    caption: { ...t.footnote, color: c.muted },
    plate: { marginTop: 10, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
    plateText: { ...t.subhead },
    listCard: { padding: 0, overflow: 'hidden' },
    cardTitle: { ...t.headline, color: c.text },
    cardTitleInList: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
    rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    rowIcon: { fontSize: EMOJI.row, width: 28, textAlign: 'center' },
    rowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    rowName: { ...t.callout, fontWeight: '500', color: c.text, flexShrink: 1 },
    rowPercent: { ...t.footnote, color: c.muted, fontVariant: ['tabular-nums'], marginLeft: 'auto' },
    rowSum: { ...t.callout, fontWeight: '600', color: c.text, fontVariant: ['tabular-nums'] },
    showAll: { justifyContent: 'center' },
    showAllText: { ...t.callout, fontWeight: '500', color: c.text },
    track: { height: 5, backgroundColor: c.surfaceAlt, borderRadius: 3, overflow: 'hidden' },
    fill: { height: 5, borderRadius: 3 },
    product: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 28, paddingRight: 48, paddingVertical: 8 },
    productName: { ...t.subhead, color: c.text, flex: 1 },
    productSum: { ...t.subhead, color: c.text, fontVariant: ['tabular-nums'] },
  }),
);
