// Pieces the Stats tab and the category screen share: money in whole tenge (millions shortened),
// the deviation badge, small chips, the 12-month trend card and the cards of long periods.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { useLocale } from '@/i18n';
import { formatDate, shortMonth } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { parseDay } from '@/lib/period';
import {
  chartStep,
  millions,
  monthForecast,
  roundLevel,
  monthlyAverage,
  type Step,
  stepBars,
  wholeTenge,
  type YearAverage,
} from '@/lib/stats';
import { makeStyles, usePalette } from '@/lib/theme';

import { type Bar, BarChart } from './charts';
import { Tap } from './Tap';
import { Card } from './ui';

/** Money as stats show it: whole tenge, millions as "9,56 млн". */
export function useStatMoney() {
  const { t } = useTranslation();
  const loc = useLocale();
  return (tiyn: number, { currency = true, sign = false }: { currency?: boolean; sign?: boolean } = {}) => {
    const m = millions(tiyn, loc);
    if (m) {
      const text = t('stats.millions', { value: m });
      const signed = sign && tiyn > 0 ? `+${text}` : text;
      return currency ? `${signed} ₸` : signed;
    }
    return formatMoney(wholeTenge(tiyn), { currency, sign });
  };
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** ↑ 38% (red for spending) / ↓ 45% (green); income the other way round. */
export function ChangeBadge({ change, income }: { change: number; income?: boolean }) {
  const s = useStyles();
  const c = usePalette();
  const bad = change > 0 !== !!income;
  const color = bad ? c.expense : c.income;
  return (
    <View style={[s.badge, { borderColor: color }]}>
      <Text style={[s.badgeText, { color }]}>{`${change > 0 ? '↑' : '↓'} ${Math.round(Math.abs(change) * 100)}%`}</Text>
    </View>
  );
}

/** A small toggle of two or three words, for card headers. */
export function Chips<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const s = useStyles();
  return (
    <View style={s.chips}>
      {options.map((o) => (
        <Tap key={o.value} onPress={() => onChange(o.value)} scaleTo={0.95} style={[s.chip, o.value === value && s.chipActive]}>
          <Text style={[s.chipText, o.value === value && s.chipTextActive]}>{o.label}</Text>
        </Tap>
      ))}
    </View>
  );
}

type TrendData = {
  months: string[];
  strong: string[];
  monthTotals: Map<string, number>;
  monthFixed: Map<string, number>;
  currentMonth: string;
  /** the usual level of the selected month or week (total and its fixed part) */
  usual: { total: number; fixed: number } | null;
  /** the incomplete first month of history: not part of any average */
  partialMonth: string | null;
};

/**
 * "By month": twelve months, the selected one in full color, the rest a muted shade of it, months
 * still ahead only labeled. The dashed line is the one "usual" number of the hero (a month), or the
 * selected year's average month; the forecast shows only for the current month itself.
 * everydayToggle: "All / Everyday" in the header (spending of everything only).
 */
export function TrendCard({
  data,
  kind,
  color,
  today,
  everydayToggle,
  showForecast,
  onPickMonth,
}: {
  data: TrendData;
  /** kind of the selected period */
  kind: 'week' | 'month' | 'year';
  color: string;
  today: Date;
  everydayToggle: boolean;
  /** the selected period is the current month: outline + "at this pace" under the chart */
  showForecast: boolean;
  onPickMonth?: (month: string) => void;
}) {
  const { t } = useTranslation();
  const loc = useLocale();
  const s = useStyles();
  const money = useStatMoney();
  const [mode, setMode] = useState<'all' | 'everyday'>('all');
  const everyday = everydayToggle && mode === 'everyday';
  const value = (m: string) => {
    const total = data.monthTotals.get(m) ?? 0;
    return everyday ? Math.max(0, total - (data.monthFixed.get(m) ?? 0)) : total;
  };
  const values = new Map(data.months.map((m) => [m, value(m)]));
  const forecast = showForecast ? monthForecast(data.currentMonth, data.monthTotals, data.monthFixed, today, everyday) : null;
  // one level, the same as the hero's: the usual month; a year shows its own average month; a week
  // (its usual level is a week's, not a month's) shows none
  let level: number | null = null;
  let levelText: string | null = null;
  if (kind === 'month' && data.usual) {
    level = roundLevel(everyday ? Math.max(0, data.usual.total - data.usual.fixed) : data.usual.total);
    levelText = t('stats.usually', { value: money(level, { currency: false }) });
  } else if (kind === 'year') {
    const avg = monthlyAverage(
      data.months.filter((m) => m < data.currentMonth && m !== data.partialMonth),
      values,
    );
    if (avg != null) {
      level = roundLevel(avg);
      levelText = t('stats.onAverage', { value: money(level, { currency: false }) });
    }
  }
  const bars: Bar[] = data.months.map((m) => ({
    key: m,
    label: shortMonth(m, loc),
    value: value(m),
    strong: data.strong.includes(m),
    future: m > data.currentMonth,
    forecast: m === data.currentMonth && forecast != null ? forecast : undefined,
  }));
  const focus = data.strong.length === 1 ? data.strong[0] : null;
  const head = [focus ? `${shortMonth(focus, loc)} · ${money(value(focus))}` : null, levelText].filter(Boolean).join(' · ');
  const monthName = capitalize(formatDate(parseDay(`${data.currentMonth}-01`), { month: 'long' }, loc));

  return (
    <Card style={{ gap: 12 }}>
      <View style={s.header}>
        <Text style={s.title}>{t('stats.byMonth')}</Text>
        {everydayToggle && (
          <Chips
            value={mode}
            onChange={setMode}
            options={[
              { value: 'all', label: t('stats.all') },
              { value: 'everyday', label: t('stats.everyday') },
            ]}
          />
        )}
      </View>
      <Text style={s.head} numberOfLines={1}>
        {head || ' '}
      </Text>
      <BarChart
        bars={bars}
        color={color}
        average={level}
        averageLabel={t(kind === 'month' ? 'stats.usualShort' : 'stats.avgShort')}
        onPress={onPickMonth}
      />
      {/* "has just started" is said right of the donut; here only the forecast once there is one */}
      {forecast != null && <Text style={s.caption}>{t('stats.forecast', { month: monthName, value: money(roundLevel(forecast), { currency: false }) })}</Text>}
    </Card>
  );
}

/**
 * "How it changed" over a long period: the step picks itself (months up to 2 years, quarters up to 8,
 * years after), can be switched; bars of one year sit together; the unfinished bar is an outline.
 */
export function LongTrendCard({
  start,
  end,
  data,
  color,
  today,
  onOpen,
}: {
  start: string;
  end: string;
  data: TrendData;
  color: string;
  today: Date;
  onOpen?: (key: string, step: Step) => void;
}) {
  const { t } = useTranslation();
  const loc = useLocale();
  const s = useStyles();
  const [picked, setPicked] = useState<Step | null>(null);
  const step = picked ?? chartStep(data.months.length);
  const raw = stepBars(start, end, data.monthTotals, step, data.currentMonth);
  const fewMonths = step === 'month' && raw.length <= 12;
  const bars: Bar[] = raw.map((b) => {
    let forecast: number | undefined;
    if (b.partial) {
      if (step === 'month') forecast = monthForecast(b.key, data.monthTotals, data.monthFixed, today) ?? undefined;
      else {
        // the share of the bucket gone by: its months before this one, and this one by its days
        const done = b.months.filter((m) => m < data.currentMonth).length;
        const days = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
        const share = (done + today.getDate() / days) / (step === 'quarter' ? 3 : 12);
        forecast = share >= 0.2 ? b.value / share : undefined;
      }
    }
    return {
      key: b.key,
      value: b.value,
      strong: true,
      forecast,
      group: step === 'year' ? undefined : b.year,
      label: step === 'year' ? b.key : fewMonths ? shortMonth(b.key, loc) : undefined,
    };
  });
  return (
    <Card style={{ gap: 12 }}>
      <View style={s.header}>
        <Text style={s.title}>{t('stats.howChanged')}</Text>
        <Chips
          value={step}
          onChange={setPicked}
          options={[
            { value: 'month', label: t('stats.stepMonth') },
            { value: 'quarter', label: t('stats.stepQuarter') },
            { value: 'year', label: t('stats.stepYear') },
          ]}
        />
      </View>
      <BarChart bars={bars} color={color} onPress={onOpen ? (key) => onOpen(key, step) : undefined} />
    </Card>
  );
}

/** "A month on average" by year: year, bar, sum. */
export function YearAveragesCard({ years, color }: { years: YearAverage[]; color: string }) {
  const { t } = useTranslation();
  const s = useStyles();
  const money = useStatMoney();
  const max = Math.max(1, ...years.map((y) => y.avg));
  return (
    <Card style={{ gap: 10 }}>
      <Text style={s.title}>{t('stats.avgByYear')}</Text>
      {years.map((y) => (
        <View key={y.year} style={s.yearRow}>
          <Text style={s.year}>{y.year}</Text>
          <View style={s.track}>
            <View style={[s.fill, { width: `${(y.avg / max) * 100}%`, backgroundColor: color }]} />
          </View>
          <Text style={s.yearSum}>{money(roundLevel(y.avg))}</Text>
        </View>
      ))}
    </Card>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    title: { ...t.headline, color: c.text },
    head: { ...t.subhead, fontWeight: '600', color: c.text, fontVariant: ['tabular-nums'], marginTop: -4 },
    caption: { ...t.footnote, color: c.muted },
    badge: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 5, paddingVertical: 1 },
    badgeText: { ...t.caption, fontWeight: '600', fontVariant: ['tabular-nums'] },
    chips: { flexDirection: 'row', backgroundColor: c.surfaceAlt, borderRadius: 10, padding: 2 },
    chip: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8 },
    chipActive: { backgroundColor: c.surface },
    chipText: { ...t.caption, color: c.muted },
    chipTextActive: { color: c.text, fontWeight: '600' },
    yearRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    year: { ...t.subhead, color: c.muted, width: 40, fontVariant: ['tabular-nums'] },
    yearSum: { ...t.subhead, fontWeight: '600', color: c.text, fontVariant: ['tabular-nums'], minWidth: 84, textAlign: 'right' },
    track: { flex: 1, height: 6, backgroundColor: c.surfaceAlt, borderRadius: 3, overflow: 'hidden' },
    fill: { height: 6, borderRadius: 3 },
  }),
);
