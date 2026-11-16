// A place's page on top of the slice screen (ROADMAP wave 6, step 3): how it is gone to — the average receipt,
// how often, when last — and what is bought there most. Three looks of the numbers until Artyom picks one.
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import type { Kind } from '@/db/schema';
import { useCategories } from '@/hooks/useCategories';
import type { Period } from '@/lib/period';
import { openSlice } from '@/lib/openSlice';
import { type PlaceRow, placeHabits, placeProducts } from '@/lib/placeStats';
import { makeStyles, usePalette } from '@/lib/theme';

import { Icon, type IconName } from './Icon';
import { useStatMoney } from './StatsParts';
import { Tap } from './Tap';
import { Card, EmojiTile } from './ui';

export type PlaceLook = 'tiles' | 'line' | 'rows';

/** value and label: a tile; row and rowValue: a row; line: a piece of the line */
type Habit = { key: string; icon: IconName; value: string; label: string; row: string; rowValue: string; line: string };

/** The habits as words: what each look shows. Visits are in the line above already. */
function useHabits(rows: PlaceRow[], today: Date): Habit[] {
  const { t } = useTranslation();
  const money = useStatMoney();
  const h = placeHabits(rows, today);
  const out: Habit[] = [];
  // one visit has no «average» to speak of: it is the visit itself
  if (h.average != null && h.visits >= 2) {
    out.push({ key: 'average', icon: 'price', value: money(h.average), label: t('place.average'), row: t('place.averageRow'), rowValue: money(h.average), line: t('place.averageLine', { sum: money(h.average) }) });
  }
  if (h.every != null) {
    out.push({
      key: 'every',
      icon: 'calendar',
      value: t('place.every', { count: h.every }),
      label: t('place.everyLabel'),
      row: t('place.everyRow'),
      line: h.every === 1 ? t('place.everyDay') : t('place.everyLine', { count: h.every }),
      rowValue: h.every === 1 ? t('place.everyDay') : t('place.everyLine', { count: h.every }),
    });
  }
  if (h.sinceLast != null) {
    const when = h.sinceLast === 0 ? t('place.lastToday') : h.sinceLast === 1 ? t('place.lastYesterday') : t('place.lastDays', { count: h.sinceLast });
    out.push({ key: 'last', icon: 'history', value: when, label: t('place.lastLabel'), row: t('place.lastRow'), rowValue: when, line: t('place.lastLine', { when }) });
  }
  return out;
}

/** Under the place's total: its habits in the picked look. «line» joins them to the line of visits above. */
export function PlaceHabits({ rows, today, look }: { rows: PlaceRow[]; today: Date; look: PlaceLook }) {
  const c = usePalette();
  const s = useStyles();
  const habits = useHabits(rows, today);
  if (!habits.length) return null;
  if (look === 'line') return <Text style={s.line}>{habits.map((x) => x.line).join(' · ')}</Text>;
  if (look === 'rows') {
    return (
      <View style={s.rows}>
        {habits.map((x, i) => (
          <View key={x.key} style={[s.habitRow, i > 0 && s.divider]}>
            <Icon name={x.icon} size={18} color={c.muted} />
            <Text style={s.rowLabel}>{x.row}</Text>
            <Text style={s.rowValue} numberOfLines={1}>
              {x.rowValue}
            </Text>
          </View>
        ))}
      </View>
    );
  }
  return (
    <View style={s.tiles}>
      {habits.map((x) => (
        // three in a row: the icon above the number, so the number and its word get the tile's whole width
        <View key={x.key} style={s.tile}>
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
    line: { ...t.footnote, color: c.muted },
    tiles: { flexDirection: 'row', gap: 8, marginTop: 10 },
    tile: { flex: 1, minWidth: 0, gap: 2, backgroundColor: c.surfaceAlt, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8 },
    tileValue: { ...t.callout, fontWeight: '700', color: c.text, fontVariant: ['tabular-nums'] },
    tileLabel: { ...t.caption, color: c.muted },
    rows: { marginTop: 10 },
    habitRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9 },
    rowLabel: { ...t.callout, color: c.muted, flex: 1 },
    rowValue: { ...t.callout, fontWeight: '600', color: c.text, fontVariant: ['tabular-nums'] },
    divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    list: { padding: 0, overflow: 'hidden' },
    cardTitle: { ...t.headline, color: c.text, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 },
    productRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
    name: { ...t.callout, fontWeight: '500', color: c.text },
    times: { ...t.footnote, color: c.muted, fontVariant: ['tabular-nums'] },
    sum: { ...t.callout, fontWeight: '600', color: c.text, fontVariant: ['tabular-nums'] },
  }),
);
