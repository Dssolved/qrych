// The numbers of one period over time, shared by the Stats tab and the category screen: the period's
// category sums, its usual level (6 months / 8 weeks / last year), fixed vs everyday, the pace of an
// unfinished period and the months for the charts. Four indexed queries; the rest is plain JS.
import { useMemo } from 'react';

import { categorySums, firstDay, monthRange, periodTotal, unitCategorySums, unitTotals } from '@/db/analytics';
import type { Kind } from '@/db/schema';
import { getTablesVersion, type TableName, useDbQuery } from '@/db/useDbQuery';
import {
  dayKey,
  elapsedDays,
  fullMonths,
  isCurrent,
  lengthInDays,
  monthOf,
  monthsBetween,
  monthsEndingAt,
  parseDay,
  type Period,
  periodAt,
  periodsBefore,
  shiftPeriod,
  trendWindow,
} from '@/lib/period';
import {
  FORECAST_FROM_DAY,
  fixedByUnit,
  forecast,
  MIN_USUAL_UNITS,
  partialFirstMonth,
  USUAL_UNITS,
  type Usual,
  usualLevel,
  type UnitSums,
} from '@/lib/stats';

import { useCategories } from './useCategories';

const TABLES = ['transactions', 'items', 'categories'] as const;

// Rows over months are the same for neighbouring periods (the trend window stays anchored on the
// current month), but every period is a new layer with its own useDbQuery: keep the last few here.
const rowsCache = new Map<string, { version: number; rows: unknown }>();
function cached<T>(key: string, read: () => T): T {
  const version = getTablesVersion(TABLES as readonly TableName[]);
  const hit = rowsCache.get(key);
  if (hit && hit.version === version) return hit.rows as T;
  const rows = read();
  rowsCache.delete(key);
  rowsCache.set(key, { version, rows });
  while (rowsCache.size > 12) rowsCache.delete(rowsCache.keys().next().value as string);
  return rows;
}

/** A week is judged by its pace from its third day. */
const WEEK_PACE_FROM_DAY = 3;

export type Timeline = ReturnType<typeof useStatsTimeline>;

/**
 * ids: a category scope (a section and its subcategories, null = uncategorized); undefined = everything.
 * today: fixed by the caller for the screen's life (React Compiler: no Date.now() during render).
 */
export function useStatsTimeline(period: Period, kind: Kind, today: Date, ids?: number[] | null) {
  const cats = useCategories();
  const scoped = ids !== undefined;
  const scopeKey = ids === undefined ? 'all' : ids === null ? 'none' : ids.join(',');
  const key = `${period.kind}|${period.start}|${period.end}|${kind}|${scopeKey}`;

  // the first month of history, begun late, is not a usual month: averages skip it
  const first = useDbQuery(() => firstDay(), ['transactions']);
  const plan = useMemo(() => timelinePlan(period, today, first), [period, today, first]);

  // the period itself: category sums and what was paid
  const allSums = useDbQuery(() => categorySums(period, kind), [...TABLES], key);
  const paid = useDbQuery(() => (scoped ? 0 : periodTotal(period, kind)), [...TABLES], key);

  // months around it: the trend chart and, for months and years, the usual level
  const monthKey = `${key}|${plan.monthStart}|${plan.monthEnd}`;
  // a long custom period only needs the fixed part per month (the everyday chart), not every category
  const fixedIds = useMemo(
    () => [...cats.byId.values()].filter((c) => c.kind === kind && cats.isFixed(c.id)).map((c) => c.id),
    [cats, kind],
  );
  const monthIds = scoped ? ids : period.kind === 'custom' ? fixedIds : undefined;
  const idsKey = monthIds === undefined ? 'all' : monthIds === null ? 'none' : monthIds.join(',');
  const rangeKey = `${kind}|${plan.monthStart}|${plan.monthEnd}`;
  const monthSums = useDbQuery(
    () => cached(`sums|${rangeKey}|${idsKey}`, () => unitCategorySums(plan.monthStart, plan.monthEnd, kind, 'month', monthIds)),
    [...TABLES],
    `${monthKey}|${idsKey}`,
  );
  const monthPaid = useDbQuery(
    () => (scoped ? [] : cached(`paid|${rangeKey}`, () => unitTotals(plan.monthStart, plan.monthEnd, kind, 'month'))),
    [...TABLES],
    monthKey,
  );
  // a week's usual level stands on days of the 8 weeks before it
  const dayStart = plan.dayStart;
  const daySums = useDbQuery(
    () => (dayStart ? unitCategorySums(dayStart, period.end, kind, 'day', scoped ? ids : undefined) : []),
    [...TABLES],
    `${key}|${dayStart}`,
  );
  const dayPaid = useDbQuery(() => (dayStart && !scoped ? unitTotals(dayStart, period.end, kind, 'day') : []), [...TABLES], `${key}|${dayStart}`);

  return useMemo(() => {
    const rootOf = (id: number) => cats.rootOf(id)?.id ?? null;
    const isFixedRoot = (root: number | null) => root != null && cats.isFixed(root);
    const inScope = scoped ? new Set(ids ?? [null]) : null;
    const sums = inScope ? allSums.filter((s) => inScope.has(s.categoryId)) : allSums;
    const itemTotal = sums.reduce((a, s) => a + s.sum, 0);
    const total = scoped ? itemTotal : paid;
    const fixed = sums.reduce((a, s) => a + (s.categoryId != null && cats.isFixed(s.categoryId) ? s.sum : 0), 0);

    const sumRows = (rows: { unit: string; sum: number }[]) => {
      const m = new Map<string, number>();
      for (const r of rows) m.set(r.unit, (m.get(r.unit) ?? 0) + r.sum);
      return m;
    };
    const monthTotals = scoped ? sumRows(monthSums) : sumRows(monthPaid);
    const monthFixed = fixedByUnit(monthSums, rootOf, isFixedRoot);

    // the usual level, by the period's kind
    let usual: Usual | null = null;
    if (period.kind === 'month' || period.kind === 'year') {
      usual = usualLevel(plan.baseline, monthTotals, monthSums, rootOf, isFixedRoot, MIN_USUAL_UNITS);
    } else if (period.kind === 'week') {
      const weekOf = (day: string) => periodAt('week', parseDay(day)).start;
      const weekSums: UnitSums = daySums.map((r) => ({ ...r, unit: weekOf(r.unit) }));
      const weekTotals = scoped ? sumRows(weekSums) : sumRows(dayPaid.map((r) => ({ ...r, unit: weekOf(r.unit) })));
      usual = usualLevel(plan.baseline, weekTotals, weekSums, rootOf, isFixedRoot, MIN_USUAL_UNITS);
    }

    // an unfinished month or week is compared by where it is heading; a year by its average month
    const current = isCurrent(period, today);
    const elapsed = elapsedDays(period, today);
    const days = lengthInDays(period);
    const paceFrom = period.kind === 'week' ? WEEK_PACE_FROM_DAY : FORECAST_FROM_DAY;
    const yearMonths = period.kind === 'year' ? yearMonthCount(period, monthTotals, today) : 1;
    const state: 'none' | 'early' | 'pace' | 'done' =
      period.kind === 'custom' || !usual
        ? 'none'
        : period.kind === 'year'
          ? yearMonths > 0
            ? 'done'
            : 'early'
          : !current
            ? 'done'
            : // an empty period has no pace yet: "-69% by the pace" on zero spent misleads
              elapsed >= paceFrom && total > 0
              ? 'pace'
              : 'early';
    /** What the selected period counts as against a usual unit: actual, its pace, or a month of the year. */
    const comparable = (actual: number, isFixed: boolean, usualValue: number | null | undefined): number => {
      if (period.kind === 'year') return yearMonths > 0 ? actual / yearMonths : actual;
      if (state !== 'pace') return actual;
      return isFixed ? Math.max(actual, usualValue ?? 0) : (actual / elapsed) * days;
    };
    const totalComparable =
      period.kind === 'year'
        ? comparable(total, false, null)
        : state === 'pace'
          ? scoped
            ? comparable(total, ids != null && ids.length > 0 && cats.isFixed(ids[0]), usual?.total)
            : forecast({ total, fixed, usualFixed: usual?.fixed, elapsed, days })
          : total;

    return {
      /** category sums of the period (within the scope) */
      sums,
      total,
      fixed,
      everyday: Math.max(0, total - fixed),
      usual,
      state,
      /** the period's total as it compares with `usual.total` */
      totalComparable,
      comparable,
      current,
      elapsed,
      days,
      /** months of the trend (12 for month / week / year, every month of a custom period) and the highlighted ones */
      months: plan.trend,
      strong: plan.strong,
      monthTotals,
      monthFixed,
      monthSums,
      currentMonth: monthOf(dayKey(today)),
      fullMonths: plan.full,
      partialMonth: plan.partial,
    };
  }, [cats, allSums, paid, monthSums, monthPaid, daySums, dayPaid, period, plan, today, scoped, ids]);
}

/** Which months and days to read for a period, and which of them make the usual level. */
export function timelinePlan(period: Period, today: Date, first: string | null = null) {
  let trend: string[];
  let strong: string[];
  let baseline: string[] = [];
  let dayStart: string | null = null;
  if (period.kind === 'custom') {
    trend = monthsBetween(period.start, period.end);
    strong = trend;
  } else {
    const w = trendWindow(period, today);
    trend = w.months;
    strong = w.active ? [w.active] : w.months;
  }
  if (period.kind === 'month') baseline = monthsEndingAt(shiftPeriod(period, -1), USUAL_UNITS.month);
  if (period.kind === 'year') baseline = monthsEndingAt(shiftPeriod(period, -1), 12);
  if (period.kind === 'week') {
    const weeks = periodsBefore(period, USUAL_UNITS.week);
    baseline = weeks.map((w) => w.start);
    dayStart = weeks[0].start;
  }
  const earliest = [trend[0], baseline[0]].filter(Boolean).sort()[0];
  const lastEnd = monthRange(trend.at(-1)!).end;
  const partial = partialFirstMonth(first);
  // an incomplete first month (or week) of history counts as one without data
  const usable =
    period.kind === 'week' ? baseline.filter((w) => first == null || w >= first) : baseline.filter((m) => m !== partial);
  return {
    trend,
    strong,
    baseline: usable,
    /** the incomplete first month of history, if any: left out of averages */
    partial,
    monthStart: period.kind === 'custom' ? period.start : `${earliest}-01`,
    monthEnd: lastEnd > period.end ? lastEnd : period.end,
    dayStart,
    full: fullMonths(period, today).filter((m) => m !== partial),
  };
}

/** Months a year's total is spread over: its months with data, the current one by the share gone by. */
function yearMonthCount(period: Period, totals: Map<string, number>, today: Date): number {
  const now = monthOf(dayKey(today));
  let n = 0;
  for (const m of monthsBetween(period.start, period.end)) {
    if ((totals.get(m) ?? 0) <= 0) continue;
    if (m === now) {
      const p = periodAt('month', today);
      n += elapsedDays(p, today) / lengthInDays(p);
    } else if (m < now) n += 1;
  }
  return n;
}
