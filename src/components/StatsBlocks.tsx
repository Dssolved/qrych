// Blocks of the Stats tab that are added on request (see lib/statsBlocks.ts); each reads its own data.
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';

import { biggestOperations, placeSums, tagSums, unitCategorySums } from '@/db/analytics';
import type { Kind } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { useTagColor } from '@/hooks/useTagColor';
import { useLocale } from '@/i18n';
import { formatDate, formatDay } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { openScreen } from '@/lib/nav';
import { dayKey, type Period } from '@/lib/period';
import { weekdayAverages } from '@/lib/stats';
import { makeStyles } from '@/lib/theme';

import { BarChart } from './charts';
import { OperationRow } from './OperationRow';
import { useStatMoney } from './StatsParts';
import { TagPills } from './TagPills';
import { Tap } from './Tap';
import { Card } from './ui';

const ease = LinearTransition.duration(220);
const TABLES: ('transactions' | 'items')[] = ['transactions', 'items'];
const keyOf = (p: Period, kind: Kind) => `${p.start}|${p.end}|${kind}`;

type BlockProps = { period: Period; kind: Kind };

function Block({ title, children }: { title: string; children: ReactNode }) {
  const s = useStyles();
  return (
    <Animated.View entering={FadeIn} layout={ease}>
      <Card style={s.card}>
        <Text style={s.title}>{title}</Text>
        {children}
      </Card>
    </Animated.View>
  );
}

const TAGS_SHOWN = 5;

/** What went on each tag, the five largest until "Show all"; a bar in its pill's color; a tap opens the tag. */
export function TagsBlock({ period, kind }: BlockProps) {
  const { t } = useTranslation();
  const s = useStyles();
  const money = useStatMoney();
  const colorOf = useTagColor();
  const tags = useDbQuery(() => tagSums(period, kind), TABLES, keyOf(period, kind));
  const [allShown, setAllShown] = useState(false);
  if (tags.length === 0) return null;
  const shown = allShown ? tags : tags.slice(0, TAGS_SHOWN);
  return (
    <Block title={t('statsBlocks.tags')}>
      {shown.map((x) => (
        <Tap
          key={x.tag}
          highlight
          scaleTo={1}
          onPress={() => openScreen({ pathname: '/tag', params: { name: x.tag, start: period.start, end: period.end, pk: period.kind, kind } })}
          style={[s.row, s.divider]}>
          <View style={s.tagBody}>
            <View style={s.top}>
              <TagPills tags={[x.tag]} small />
              <Text style={s.caption}>{t('stats.operationsCount', { count: x.times })}</Text>
              <Text style={s.sum}>{money(x.sum)}</Text>
            </View>
            <View style={s.track}>
              <View style={[s.fill, { width: `${(x.sum / tags[0].sum) * 100}%`, backgroundColor: colorOf(x.tag) }]} />
            </View>
          </View>
        </Tap>
      ))}
      {shown.length < tags.length && (
        <Tap highlight scaleTo={1} onPress={() => setAllShown(true)} style={[s.row, s.divider, s.showAll]}>
          <Text style={s.name}>{t('stats.showAll', { n: tags.length })}</Text>
        </Tap>
      )}
    </Block>
  );
}

/** Where the money went, manual operations included. */
export function PlacesBlock({ period, kind }: BlockProps) {
  const { t } = useTranslation();
  const s = useStyles();
  const money = useStatMoney();
  const places = useDbQuery(() => placeSums(period, undefined, kind), TABLES, keyOf(period, kind));
  if (places.length === 0) return null;
  return (
    <Block title={t('statsBlocks.places')}>
      {places.map((p, i) => (
        <View key={`${p.name}${i}`} style={[s.row, s.divider]}>
          <View style={{ flex: 1 }}>
            <Text style={s.name} numberOfLines={1}>
              {p.name}
            </Text>
            <Text style={s.caption}>{t('stats.operationsCount', { count: p.times })}</Text>
          </View>
          <Text style={s.sum}>{money(p.sum)}</Text>
        </View>
      ))}
    </Block>
  );
}

/** The largest operations of the period. */
export function BiggestBlock({ period, kind }: BlockProps) {
  const { t } = useTranslation();
  const loc = useLocale();
  const cats = useCategories();
  const rows = useDbQuery(() => biggestOperations(period, kind), TABLES, keyOf(period, kind));
  if (rows.length === 0) return null;
  return (
    <Block title={t('statsBlocks.biggest')}>
      {rows.map((row) => (
        <OperationRow
          key={row.id}
          divider
          source={row.source}
          categoryId={row.categoryId}
          name={row.source === 'qr' ? (row.storeName ?? cats.fullName(row.categoryId)) : cats.fullName(row.categoryId)}
          meta={[formatDay(row.occurredAt, loc), row.note].filter(Boolean).join(' · ')}
          amount={formatMoney(row.total)}
          onPress={() => openScreen(`/transaction/${row.id}`)}
        />
      ))}
    </Block>
  );
}

/** A known Monday: where the weekdays' short names come from. */
const MONDAY = new Date(2024, 0, 1);

/**
 * Everyday spending on an average day of the week of the period, Monday first (lib/stats weekdayAverages): not a sum,
 * which counts five Mondays against four Sundays and makes the rent day the dearest. Spending only — income comes on
 * paydays, which is no habit of the week. today: an unfinished period counts its days up to today.
 */
export function WeekdaysBlock({ period, kind, color, today }: BlockProps & { color: string; today: Date }) {
  const { t } = useTranslation();
  const loc = useLocale();
  const s = useStyles();
  const cats = useCategories();
  const tomorrow = dayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1));
  const end = period.end < tomorrow ? period.end : tomorrow;
  const days = useDbQuery(() => (kind === 'expense' ? unitCategorySums(period.start, end, kind, 'day') : []), TABLES, `${keyOf(period, kind)}|${end}`);
  if (days.length === 0 || end <= period.start) return null;
  const averages = weekdayAverages(days, period.start, end, (id) => cats.isFixed(id));
  const bars = averages.map((value, i) => ({
    key: String(i),
    label: formatDate(new Date(MONDAY.getFullYear(), MONDAY.getMonth(), MONDAY.getDate() + i), { weekday: 'short' }, loc),
    value: value ?? 0,
    strong: value != null,
  }));
  return (
    <Block title={t('statsBlocks.weekdays')}>
      <Text style={s.note}>{t('statsBlocks.weekdaysNote')}</Text>
      <View style={s.chart}>
        <BarChart bars={bars} color={color} />
      </View>
    </Block>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    card: { padding: 0, overflow: 'hidden' },
    title: { ...t.headline, color: c.text, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 11 },
    divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    // the categories keep 6 under a line of text; a pill's outline sits right on the bar at 6, so 8 reads as the same air
    tagBody: { flex: 1, gap: 8 },
    showAll: { justifyContent: 'center' },
    top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    name: { ...t.callout, fontWeight: '500', color: c.text },
    caption: { ...t.caption, color: c.muted, flexShrink: 1 },
    sum: { ...t.callout, fontWeight: '600', color: c.text, fontVariant: ['tabular-nums'], marginLeft: 'auto' },
    track: { height: 5, backgroundColor: c.surfaceAlt, borderRadius: 3, overflow: 'hidden' },
    fill: { height: 5, borderRadius: 3 },
    chart: { paddingHorizontal: 16, paddingBottom: 14, paddingTop: 4 },
    note: { ...t.caption, color: c.muted, paddingHorizontal: 16, marginTop: -4, paddingBottom: 6 },
  }),
);
