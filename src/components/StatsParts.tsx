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
  roundLevel,
  monthlyAverage,
  type Step,
  stepBars,
  wholeTenge,
  type YearAverage,
} from '@/lib/stats';
import { makeStyles, usePalette } from '@/lib/theme';

import type { Kind } from '@/db/schema';
import type { Badge, Compare } from '@/hooks/useStatsTimeline';
import type { Period } from '@/lib/period';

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
export function ChangeBadge({ badge, income }: { badge: Badge; income?: boolean }) {
  const s = useStyles();
  const c = usePalette();
  const money = useStatMoney();
  const bad = badge.value > 0 !== !!income;
  const color = bad ? c.expense : c.income;
  // an unfinished period says it in tenge: a percent of a small «by this day» scares (docs, section 12)
  const amount = badge.kind === 'pct' ? `${Math.round(Math.abs(badge.value) * 100)}%` : money(Math.abs(badge.value));
  return (
    <View style={[s.badge, { borderColor: color }]}>
      <Text style={[s.badgeText, { color }]}>{`${badge.value > 0 ? '↑' : '↓'} ${amount}`}</Text>
    </View>
  );
}

/** A change as a hero number: «+12%», «−8%», «0%». */
export const percentText = (d: number) => `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(Math.round(d * 100))}%`;

/**
 * What the comparison of a period's total says (docs/STATS_USUAL_BY_DAY.md, sections 2–3 and 12): the big number,
 * its color (less spending and more income are good) and two lines under it. One place for the Stats tab and the
 * category screen, so they never say it differently.
 */
export type CompareView = { big: string; color: string; caption: string; sub: string | null };

export function useCompareView(compare: Compare, period: Period, kind: Kind): CompareView {
  const { t } = useTranslation();
  const loc = useLocale();
  const c = usePalette();
  const money = useStatMoney();
  const expense = kind === 'expense';
  const level = (v: number) => money(roundLevel(v), { currency: false });
  const dayText = (day: number) => (period.kind === 'week' ? t('compare.weekdaysTo').split(',')[day - 1] : t('compare.dayOfMonth', { day }));
  const dateText = (day: string) => formatDate(parseDay(day), { day: 'numeric', month: 'long' }, loc);
  const tone = (d: number | null) => (d == null || Math.round(d * 100) === 0 ? c.text : d < 0 === expense ? c.income : c.expense);
  const none = { big: '—', color: c.text, caption: t('stats.noPrev'), sub: null as string | null };
  switch (compare.mode) {
    case 'none':
      return none;
    case 'early':
      return {
        ...none,
        caption:
          period.kind === 'week'
            ? t('stats.weekStarted')
            : t('stats.monthStarted', { month: capitalize(formatDate(parseDay(period.start), { month: 'long' }, loc)) }),
      };
    case 'empty':
      return {
        ...none,
        caption: compare.day
          ? t('compare.usuallyToDay', { day: dayText(compare.day), value: level(compare.level) })
          : t('stats.usually', { value: level(compare.level) }),
      };
    case 'toDay':
      return {
        big: compare.change == null ? '—' : percentText(compare.change),
        color: tone(compare.change),
        caption: compare.change == null ? t('stats.noPrev') : t('compare.toDay', { day: dayText(compare.day) }),
        sub: t('compare.usuallyToDay', { day: dayText(compare.day), value: level(compare.level) }),
      };
    case 'usual':
      return {
        big: compare.change == null ? '—' : percentText(compare.change),
        color: tone(compare.change),
        caption: t(period.kind === 'week' ? 'stats.usualWeek' : 'stats.usualMonth'),
        sub: t('stats.usually', { value: level(compare.level) }),
      };
    case 'prev':
      return {
        big: compare.change == null ? '—' : percentText(compare.change),
        color: tone(compare.change),
        caption:
          compare.change == null ? t('stats.noPrev') : t('compare.toMonth', { month: t('compare.monthsTo').split(',')[Number(compare.month.slice(5, 7)) - 1] }),
        sub: compare.usual != null ? t('stats.usually', { value: level(compare.usual) }) : null,
      };
    case 'incomeNow': {
      if (compare.level == null) return none;
      const diff = compare.fact - compare.level;
      return {
        big: `~${level(compare.level)}`,
        color: c.text,
        caption:
          compare.year != null && compare.to
            ? t('compare.inYearByShort', { year: compare.year, date: dateText(compare.to) })
            : t('compare.incomeUsualMonth'),
        sub:
          compare.fact === 0
            ? t('compare.incomeNothing')
            : diff < 0
              ? t('compare.incomeLeft', { value: level(-diff) })
              : t('compare.incomeMore', { value: level(diff) }),
      };
    }
    case 'year': {
      const from =
        compare.fromMonth !== 1
          ? t('compare.fromDate', { date: formatDate(new Date(compare.prevYear + 1, compare.fromMonth - 1, 1), { day: 'numeric', month: 'long' }, loc) })
          : null;
      const vs = compare.to ? t('compare.toYearBy', { year: compare.prevYear, date: dateText(compare.to) }) : t('compare.toYear', { year: compare.prevYear });
      return {
        big: compare.change == null ? '—' : percentText(compare.change),
        color: tone(compare.change),
        caption: [from, vs].filter(Boolean).join(' · '),
        sub: compare.to
          ? t('compare.inYearBy', { year: compare.prevYear, date: dateText(compare.to), value: level(compare.level) })
          : t('compare.inYear', { year: compare.prevYear, value: level(compare.level) }),
      };
    }
  }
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
  /** the current month «usually by this day»: where it ends up (all / everyday) and its usual month; null — no outline */
  forecast: { all: number; everyday: number; usualMonth: number } | null;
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
  quiet = false,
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
  /** the Stats tab: the month's sum, its usual level and forecast are said in the top block — not again here */
  quiet?: boolean;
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
  const forecast = showForecast && data.forecast ? (everyday ? data.forecast.everyday : data.forecast.all) : null;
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
      {!quiet && (
        <Text style={s.head} numberOfLines={1}>
          {head || ' '}
        </Text>
      )}
      <BarChart
        bars={bars}
        color={color}
        average={level}
        averageLabel={t(kind === 'month' ? 'stats.usualShort' : 'stats.avgShort')}
        onPress={onPickMonth}
      />
      {/* "has just started" is said right of the donut; here only the forecast once there is one */}
      {forecast != null && !quiet && <Text style={s.caption}>{t('stats.forecast', { month: monthName, value: money(roundLevel(forecast), { currency: false }) })}</Text>}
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
    if (b.partial && data.forecast) {
      // the current month where it ends up, and the months after it in the bucket at a usual month (docs, 2.7)
      const month = today.getMonth();
      const after = step === 'month' ? 0 : step === 'quarter' ? 2 - (month % 3) : 11 - month;
      forecast = b.value + (data.forecast.all - (data.monthTotals.get(data.currentMonth) ?? 0)) + data.forecast.usualMonth * after;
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
