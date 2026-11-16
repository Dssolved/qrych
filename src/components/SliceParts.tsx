// Parts of a slice's page (components/SliceScreen; ROADMAP wave 6, step 3): its top as tiles, and for a place
// what is bought there most.
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import type { Slice } from '@/db/analytics';
import type { Kind } from '@/db/schema';
import { useCategories } from '@/hooks/useCategories';
import type { Period } from '@/lib/period';
import { openSlice } from '@/lib/openSlice';
import { type PlaceRow, placeHabits, placeProducts } from '@/lib/placeStats';
import { percent } from '@/lib/stats';
import { makeStyles, usePalette } from '@/lib/theme';

import { Icon, type IconName } from './Icon';
import { useStatMoney } from './StatsParts';
import { Tap } from './Tap';
import { Card, EmojiTile } from './ui';

type Tile = { key: string; icon: IconName; value: string; label: string };

const PER_ROW = 3;

/**
 * The top of a slice's page (Artyom picked tiles, 2026-11-16): the period's sum, and under it its numbers as
 * tiles, three in a row — an icon, a number, a word, as the Stats tab's top block. A tag: its share, operations,
 * all time; a place and a product also how they are gone to: the average receipt, how often, when last.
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
  rows: PlaceRow[];
  /** all of them */
  ever: PlaceRow[];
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

  if (rows.length) {
    tiles.push({ key: 'share', icon: 'portion', value: percent(total, periodAll), label: t(kind === 'income' ? 'slice.ofIncome' : 'slice.ofExpenses') });
    tiles.push(
      by === 'tag'
        ? { key: 'times', icon: 'tag', value: String(operations), label: t('slice.operations', { count: operations }) }
        : { key: 'times', icon: by === 'place' ? 'place' : 'pushPurchase', value: String(h.visits), label: t(by === 'place' ? 'slice.visits' : 'slice.purchases', { count: h.visits }) },
    );
  }
  if (by !== 'tag') {
    // one visit has no «average» to speak of: it is the visit itself
    if (h.average != null && h.visits >= 2) tiles.push({ key: 'average', icon: 'price', value: money(h.average), label: t(by === 'place' ? 'slice.averageReceipt' : 'slice.averagePurchase') });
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
export function PlaceProducts({ rows, period, kind }: { rows: PlaceRow[]; period: Period; kind: Kind }) {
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
        <Tap key={p.key} highlight scaleTo={1} onPress={() => openSlice({ by: 'product', value: p.key }, { title: p.name, period, kind })} style={[s.productRow, s.divider]}>
          <EmojiTile emoji={cats.icon(p.categoryId)} colorKey={cats.colorKey(p.categoryId)} size={32} />
          <Text style={[s.name, { flex: 1 }]} numberOfLines={1}>
            {p.name}
          </Text>
          <Text style={s.times}>{t('stats.times', { count: p.times })}</Text>
          <Text style={s.sum}>{money(p.sum)}</Text>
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
    productRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
    name: { ...t.callout, fontWeight: '500', color: c.text },
    times: { ...t.footnote, color: c.muted, fontVariant: ['tabular-nums'] },
    sum: { ...t.callout, fontWeight: '600', color: c.text, fontVariant: ['tabular-nums'] },
  }),
);
