// Parts of a slice's page (components/SliceScreen; ROADMAP wave 6, steps 3–4): its top as tiles; for a place what
// is bought there most; for a product how its price went and the stores side by side.
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import type { Slice, SliceItem } from '@/db/analytics';
import type { Kind } from '@/db/schema';
import { useCategories } from '@/hooks/useCategories';
import { useLocale } from '@/i18n';
import { formatDate } from '@/lib/dates';
import { openSlice } from '@/lib/openSlice';
import { parseDay, type Period } from '@/lib/period';
import { placeHabits, placeProducts } from '@/lib/placeStats';
import { byWeight, measureOf, priceTrend, purchasesOf, storePrices } from '@/lib/productPrices';
import { percent } from '@/lib/stats';
import { makeStyles, usePalette } from '@/lib/theme';

import { PriceLine } from './charts';
import { Icon, type IconName } from './Icon';
import { useStatMoney } from './StatsParts';
import { Tap } from './Tap';
import { Card, EmojiTile } from './ui';

type Tile = { key: string; icon: IconName; value: string; label: string };

const PER_ROW = 3;

/**
 * The top of a slice's page (Artyom picked tiles, 2026-11-16): the period's sum, and under it its numbers as
 * tiles, three in a row — an icon, a number, a word, as the Stats tab's top block. A tag: its share, operations,
 * all time; a place also how it is gone to: the average receipt, how often, when last; a product what one costs
 * now and a kilo or a litre of it, how often it is bought, when last.
 */
export function SliceHero({
  by,
  rows,
  ever,
  total,
  periodAll,
  kind,
  today,
}: {
  by: Slice['by'];
  /** the period's rows */
  rows: SliceItem[];
  /** all of them */
  ever: SliceItem[];
  total: number;
  /** all spending (or income) of the period: the share is of it */
  periodAll: number;
  kind: Kind;
  today: Date;
}) {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const money = useStatMoney();
  const h = placeHabits(rows, today, ever);
  const operations = new Set(rows.map((r) => r.transactionId)).size;
  const tiles: Tile[] = [];

  if (by === 'product') {
    // what one costs now — the latest purchase ever — and a kilo or a litre of it; by weight the price is a kilo's
    const latest = purchasesOf(ever).at(-1);
    const measure = measureOf(ever);
    const weighed = byWeight(ever[0]?.unit ?? null);
    if (latest) {
      tiles.push({ key: 'price', icon: 'price', value: money(latest.price), label: t(weighed ? 'product.perKg' : 'product.price') });
      // a kilo or a litre of a 1 kg / 1 l pack is its price: the tile would repeat it
      if (measure && !weighed && Math.abs(measure.factor - 1) > 0.001) tiles.push({ key: 'measure', icon: 'balance', value: money(Math.round(latest.price * measure.factor)), label: t(measure.per === 'kg' ? 'product.perKg' : 'product.perL') });
    }
    if (rows.length) tiles.push({ key: 'times', icon: 'pushPurchase', value: String(h.visits), label: t('slice.purchases', { count: h.visits }) });
  } else if (rows.length) {
    // a product's share of all spending is always «<1%» and says nothing: a place and a tag have it
    tiles.push({ key: 'share', icon: 'portion', value: percent(total, periodAll), label: t(kind === 'income' ? 'slice.ofIncome' : 'slice.ofExpenses') });
    tiles.push(
      by === 'tag'
        ? { key: 'times', icon: 'tag', value: String(operations), label: t('slice.operations', { count: operations }) }
        : { key: 'times', icon: 'place', value: String(h.visits), label: t('slice.visits', { count: h.visits }) },
    );
  }
  if (by !== 'tag') {
    // one visit has no «average» to speak of: it is the visit itself; a product has its price instead
    if (by === 'place' && h.average != null && h.visits >= 2) tiles.push({ key: 'average', icon: 'price', value: money(h.average), label: t('slice.averageReceipt') });
    if (h.every != null) tiles.push({ key: 'every', icon: 'calendar', value: h.every === 1 ? t('slice.everyDay') : t('slice.every', { count: h.every }), label: t('slice.howOften') });
    if (h.sinceLast != null) {
      const when = h.sinceLast === 0 ? t('slice.today') : h.sinceLast === 1 ? t('slice.yesterday') : t('slice.daysAgo', { count: h.sinceLast });
      tiles.push({ key: 'last', icon: 'history', value: when, label: t('slice.lastTime') });
    }
  }
  // the period is all there is (opened from an operation): «all time» would repeat the sum
  if (ever.length > rows.length) {
    const allTotal = ever.reduce((sum, r) => sum + r.sum, 0);
    tiles.push({ key: 'all', icon: 'allTime', value: money(allTotal), label: t('slice.allTime') });
  }

  const lines: Tile[][] = [];
  for (let i = 0; i < tiles.length; i += PER_ROW) lines.push(tiles.slice(i, i + PER_ROW));
  return (
    <Card style={s.hero}>
      <Text style={[s.total, { color: kind === 'income' ? c.income : c.expense }]}>{money(total)}</Text>
      {lines.map((line, i) => (
        <View key={i} style={s.tiles}>
          {line.map((x, k) => (
            <View key={x.key} style={[s.tile, k < PER_ROW - 1 && s.tileSpace]}>
              <Icon name={x.icon} size={16} color={c.muted} />
              <Text style={s.tileValue} numberOfLines={1} adjustsFontSizeToFit>
                {x.value}
              </Text>
              <Text style={s.tileLabel} numberOfLines={1} adjustsFontSizeToFit>
                {x.label}
              </Text>
            </View>
          ))}
        </View>
      ))}
    </Card>
  );
}

/** What is bought there most in the period; a tap opens the product over the same period. */
export function PlaceProducts({ rows, period, kind }: { rows: SliceItem[]; period: Period; kind: Kind }) {
  const { t } = useTranslation();
  const cats = useCategories();
  const s = useStyles();
  const money = useStatMoney();
  const products = placeProducts(rows);
  // one line bought once says nothing «most»: the operations below show it
  if (!products.length || products[0].times < 2) return null;
  return (
    <Card style={s.list}>
      <Text style={s.cardTitle}>{t('stats.topProducts')}</Text>
      {products.map((p) => (
        <Tap key={p.key} highlight scaleTo={1} onPress={() => openSlice({ by: 'product', value: p.key }, { title: p.name, period, kind })} style={[s.row, s.divider]}>
          <EmojiTile emoji={cats.icon(p.categoryId)} colorKey={cats.colorKey(p.categoryId)} size={32} />
          <Text style={[s.name, { flex: 1 }]} numberOfLines={1}>
            {p.name}
          </Text>
          <Text style={s.small}>{t('stats.times', { count: p.times })}</Text>
          <Text style={s.sum}>{money(p.sum)}</Text>
        </Tap>
      ))}
    </Card>
  );
}

/**
 * How a product's price went (ROADMAP wave 6, step 4): «было → стало» with the change — up in the color of
 * spending, down in the color of income — a line over its purchases in the period, the lowest and the highest.
 */
export function ProductPrice({ rows }: { rows: SliceItem[] }) {
  const { t } = useTranslation();
  const loc = useLocale();
  const c = usePalette();
  const s = useStyles();
  const money = useStatMoney();
  const purchases = purchasesOf(rows);
  const trend = priceTrend(purchases);
  // one purchase is no history: the tile «цена» says it
  if (!trend || purchases.length < 2) return null;
  const pct = trend.change == null ? null : Math.round(trend.change * 100);
  const day = (at: string) => formatDate(parseDay(at.slice(0, 10)), { day: 'numeric', month: 'short' }, loc);
  return (
    <Card style={{ gap: 10 }}>
      <View style={s.priceHead}>
        <Text style={s.blockTitle}>{t('product.priceTitle')}</Text>
        {pct != null && (
          <Text style={[s.change, { color: pct > 0 ? c.expense : pct < 0 ? c.income : c.muted }]}>
            {pct === 0 ? t('product.same') : `${pct > 0 ? '+' : '−'}${Math.abs(pct)}%`}
          </Text>
        )}
      </View>
      <Text style={s.priceLine}>
        {trend.first === trend.last ? t('product.always', { price: money(trend.last) }) : t('product.wasNow', { was: money(trend.first), now: money(trend.last) })}
      </Text>
      <PriceLine values={purchases.map((p) => p.price)} color={c.text} />
      <View style={s.priceAxis}>
        <Text style={s.small}>{day(purchases[0].at)}</Text>
        <Text style={s.small}>{day(purchases[purchases.length - 1].at)}</Text>
      </View>
      {trend.min !== trend.max && <Text style={s.small}>{t('product.minMax', { min: money(trend.min), max: money(trend.max) })}</Text>}
    </Card>
  );
}

/** The stores side by side: the latest price at each, the cheapest marked, how much dearer the rest; a tap opens the store. */
export function ProductStores({ rows, period, kind }: { rows: SliceItem[]; period: Period; kind: Kind }) {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const money = useStatMoney();
  const stores = storePrices(purchasesOf(rows));
  if (!stores.length) return null;
  const several = stores.length > 1;
  return (
    <Card style={s.list}>
      <Text style={s.cardTitle}>{t(several ? 'product.storesTitle' : 'stats.where')}</Text>
      {stores.map((x, i) => (
        <Tap key={x.store} highlight scaleTo={1} onPress={() => openSlice({ by: 'place', value: x.store }, { period, kind })} style={[s.row, s.divider]}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.name} numberOfLines={1}>
              {x.store}
            </Text>
            <Text style={s.small}>{t('slice.purchasesCount', { count: x.times })}</Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 2 }}>
            <Text style={s.sum}>{money(x.price)}</Text>
            {several && <Text style={[s.small, i === 0 && { color: c.income }]}>{i === 0 ? t('product.cheapest') : `+${Math.max(1, Math.round(x.over * 100))}%`}</Text>}
          </View>
        </Tap>
      ))}
    </Card>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    hero: { gap: 8 },
    total: { ...t.display, fontVariant: ['tabular-nums'], marginBottom: 4 },
    tiles: { flexDirection: 'row' },
    // a third of the row whatever its text: a short last row keeps the grid (flex let the longer text widen it)
    tile: { width: '32%', gap: 2, backgroundColor: c.surfaceAlt, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8 },
    tileSpace: { marginRight: '2%' },
    tileValue: { ...t.callout, fontWeight: '700', color: c.text, fontVariant: ['tabular-nums'] },
    tileLabel: { ...t.caption, color: c.muted },
    divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    list: { padding: 0, overflow: 'hidden' },
    cardTitle: { ...t.headline, color: c.text, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 },
    blockTitle: { ...t.headline, color: c.text },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
    name: { ...t.callout, fontWeight: '500', color: c.text },
    small: { ...t.footnote, color: c.muted, fontVariant: ['tabular-nums'] },
    sum: { ...t.callout, fontWeight: '600', color: c.text, fontVariant: ['tabular-nums'] },
    priceHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
    change: { ...t.callout, fontWeight: '700', fontVariant: ['tabular-nums'] },
    priceLine: { ...t.callout, color: c.text, fontVariant: ['tabular-nums'] },
    priceAxis: { flexDirection: 'row', justifyContent: 'space-between' },
  }),
);
