// The numbers of one period over time, shared by the Stats tab and the category screen: the period's
// category sums, its usual level (6 months / 8 weeks), fixed vs everyday, how an unfinished period stands
// «usually by this day» (docs/STATS_USUAL_BY_DAY.md), the forecast of the current month and the months for
// the charts. A few indexed queries; the rest is plain JS.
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
  badge,
  FORECAST_FROM_DAY,
  fixedByUnit,
  forecastToDay,
  MIN_USUAL_UNITS,
  partialFirstMonth,
  shownBadge,
  shownChange,
  toDayBadge,
  USUAL_UNITS,
  type Usual,
  usualLevel,
  type UsualToDay,
  usualToDay,
  type UnitSums,
  yearWindow,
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
  while (rowsCache.size > 16) rowsCache.delete(rowsCache.keys().next().value as string);
  return rows;
}

/** A week is compared by this day from its third day. */
const WEEK_FROM_DAY = 3;

/**
 * How the period's total compares (docs, sections 2–3):
 * - none: nothing to compare with (a custom range, too little history, income by weeks);
 * - early: an unfinished period in its first days;
 * - empty: nothing recorded in it; `level` is what usually is there (by `day` in an unfinished one);
 * - toDay: an unfinished month or week against the usual by this day (`day`: day of the month or of the week, 1–7);
 *   plain fact against plain level, so it checks by hand — fixed spending not paid yet counts only in the forecast (Д1);
 * - usual: a finished month or week against the usual one;
 * - prev: income of a finished month against the month before (`change` null when there is none);
 * - incomeNow: income of an unfinished month or year — no percent, what came against what usually comes;
 * - year: a year against the one before over the same dates (`to`: the last day of an unfinished one).
 */
export type Compare =
  | { mode: 'none' | 'early' }
  | { mode: 'empty'; level: number; day: number | null }
  | { mode: 'toDay'; change: number | null; level: number; day: number }
  | { mode: 'usual'; change: number | null; level: number }
  | { mode: 'prev'; change: number | null; month: string; usual: number | null; prevTotal: number | null }
  | { mode: 'incomeNow'; fact: number; level: number | null; year: number | null; to: string | null }
  | { mode: 'year'; change: number | null; fact: number; level: number; prevYear: number; fromMonth: number; to: string | null };

/** A category's mark against its own level: a percent in a finished period, tenge in an unfinished one. */
export type Badge = { kind: 'pct' | 'tenge'; value: number };

export type Timeline = ReturnType<typeof useStatsTimeline>;

const sumRows = (rows: { unit: string; sum: number }[]) => {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.unit, (m.get(r.unit) ?? 0) + r.sum);
  return m;
};

const sumsBy = (rows: { categoryId: number | null; sum: number }[], keyOf: (id: number | null) => number | null) => {
  const m = new Map<number | null, number>();
  for (const r of rows) m.set(keyOf(r.categoryId), (m.get(keyOf(r.categoryId)) ?? 0) + r.sum);
  return m;
};

/**
 * ids: a category scope (a section and its subcategories, null = uncategorized); undefined = everything.
 * today: fixed by the caller for the screen's life (React Compiler: no Date.now() during render).
 */
export function useStatsTimeline(period: Period, kind: Kind, today: Date, ids?: number[] | null) {
  const cats = useCategories();
  const scoped = ids !== undefined;
  const scopeKey = ids === undefined ? 'all' : ids === null ? 'none' : ids.join(',');
  const key = `${period.kind}|${period.start}|${period.end}|${kind}|${scopeKey}`;
  const expense = kind === 'expense';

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

  // ---- the current month «by this day»: the selected month, or the current month of a custom range (its forecast)
  const now = dayKey(today);
  const tomorrow = dayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1));
  const currentMonth = monthOf(now);
  const current = isCurrent(period, today);
  const cmWanted = expense && current && (period.kind === 'month' || period.kind === 'custom');
  const cm = useMemo(() => (cmWanted ? currentMonthPlan(today, first) : null), [cmWanted, today, first]);
  const cmKey = cm ? `${kind}|${scopeKey}|${cm.baseStart}|${cm.day}|${now}` : '';
  const cmIds = scoped ? ids : undefined;
  const cmRows = useDbQuery(
    () =>
      cm
        ? cached(`cm|${cmKey}`, () => ({
            totals: scoped ? [] : unitTotals(cm.baseStart, cm.monthStart, kind, 'month'),
            sums: unitCategorySums(cm.baseStart, cm.monthStart, kind, 'month', cmIds),
            totalsToDay: scoped ? [] : unitTotals(cm.baseStart, cm.monthStart, kind, 'month', cm.day),
            sumsToDay: unitCategorySums(cm.baseStart, cm.monthStart, kind, 'month', cmIds, cm.day),
            factPaid: scoped ? 0 : periodTotal({ kind: 'custom', start: cm.monthStart, end: tomorrow }, kind),
            factSums: categorySums({ kind: 'custom', start: cm.monthStart, end: tomorrow }, kind),
          }))
        : null,
    [...TABLES],
    cmKey,
  );
  // a current week: what is paid by today (days later than today, entered ahead, are not «by this day»)
  const weekNow = expense && current && period.kind === 'week';
  const weekFact = useDbQuery(
    () =>
      weekNow
        ? {
            paid: scoped ? 0 : periodTotal({ kind: 'custom', start: period.start, end: tomorrow }, kind),
            sums: categorySums({ kind: 'custom', start: period.start, end: tomorrow }, kind),
          }
        : null,
    [...TABLES],
    `${key}|${weekNow}|${now}`,
  );
  // a long period: category sums over its full months only, for «~X в месяц» (its partial months would inflate it)
  const fullStart = period.kind === 'custom' && plan.full.length ? `${plan.full[0]}-01` : null;
  const fullEnd = fullStart ? monthRange(plan.full.at(-1)!).end : null;
  const fullSums = useDbQuery(
    () => (fullStart && fullEnd ? categorySums({ kind: 'custom', start: fullStart, end: fullEnd }, kind) : []),
    [...TABLES],
    `${key}|${fullStart}|${fullEnd}`,
  );
  // a year: the same dates of it and of the year before
  const win = useMemo(() => (period.kind === 'year' ? yearWindow(Number(period.start.slice(0, 4)), today, first) : null), [period, today, first]);
  const winKey = win ? `${kind}|${win.cur.start}|${win.cur.end}` : '';
  const winRows = useDbQuery(
    () =>
      win
        ? cached(`win|${winKey}`, () => ({
            curPaid: periodTotal({ kind: 'custom', ...win.cur }, kind),
            prevPaid: periodTotal({ kind: 'custom', ...win.prev }, kind),
            curSums: categorySums({ kind: 'custom', ...win.cur }, kind),
            prevSums: categorySums({ kind: 'custom', ...win.prev }, kind),
            prevMonths: unitTotals(win.prev.start, win.prev.end, kind, 'month'),
          }))
        : null,
    [...TABLES],
    winKey,
  );

  return useMemo(() => {
    const rootOf = (id: number) => cats.rootOf(id)?.id ?? null;
    const rootKey = (id: number | null) => (id == null ? null : rootOf(id));
    const isFixed = (id: number) => cats.isFixed(id);
    const inScope = scoped ? new Set(ids ?? [null]) : null;
    const within = <T extends { categoryId: number | null }>(rows: T[]) => (inScope ? rows.filter((s) => inScope.has(s.categoryId)) : rows);
    const sums = within(allSums);
    const itemTotal = sums.reduce((a, s) => a + s.sum, 0);
    const total = scoped ? itemTotal : paid;
    const fixed = sums.reduce((a, s) => a + (s.categoryId != null && cats.isFixed(s.categoryId) ? s.sum : 0), 0);

    const monthTotals = scoped ? sumRows(monthSums) : sumRows(monthPaid);
    const monthFixed = fixedByUnit(monthSums, isFixed);

    // the usual level, by the period's kind
    let usual: Usual | null = null;
    let weekOf: ((day: string) => string) | null = null;
    if (period.kind === 'month') {
      usual = usualLevel(plan.baseline, monthTotals, monthSums, rootOf, isFixed, MIN_USUAL_UNITS);
    } else if (period.kind === 'week') {
      weekOf = (day: string) => periodAt('week', parseDay(day)).start;
      const wk = weekOf;
      const weekSums: UnitSums = daySums.map((r) => ({ ...r, unit: wk(r.unit) }));
      const weekTotals = scoped ? sumRows(weekSums) : sumRows(dayPaid.map((r) => ({ ...r, unit: wk(r.unit) })));
      usual = usualLevel(plan.baseline, weekTotals, weekSums, rootOf, isFixed, MIN_USUAL_UNITS);
    }

    const elapsed = elapsedDays(period, today);
    const days = lengthInDays(period);
    const empty = total === 0;

    // ---- by this day: the current month (from its own rows) or the current week (from the days already read)
    let toDay: UsualToDay | null = null;
    let fact = total;
    let factByCategory = new Map<number | null, number>();
    let cmUsual: Usual | null = null;
    let forecast: { all: number; everyday: number; usualMonth: number } | null = null;
    if (cm && cmRows) {
      const base = cm.baseline;
      const totalsFull = scoped ? sumRows(cmRows.sums) : sumRows(cmRows.totals);
      cmUsual = usualLevel(base, totalsFull, cmRows.sums, rootOf, isFixed, MIN_USUAL_UNITS);
      if (cmUsual) {
        const totalsToDay = scoped ? sumRows(cmRows.sumsToDay) : sumRows(cmRows.totalsToDay);
        const cmToDay = usualToDay(cmUsual, totalsToDay, cmRows.sumsToDay, rootOf, isFixed);
        const cmFactSums = within(cmRows.factSums);
        const cmFact = scoped ? cmFactSums.reduce((a, s) => a + s.sum, 0) : cmRows.factPaid;
        const cmByCategory = sumsBy(cmFactSums, (id) => id);
        if (cm.day >= FORECAST_FROM_DAY && cm.day < cm.days && cmFact > 0) {
          const f = (everyday: boolean) => forecastToDay({ fact: cmFact, factByCategory: cmByCategory, usual: cmUsual!, toDay: cmToDay, isFixed, everyday });
          forecast = { all: f(false), everyday: f(true), usualMonth: cmUsual.total };
        }
        if (period.kind === 'month') {
          toDay = cmToDay;
          fact = cmFact;
          factByCategory = cmByCategory;
        }
      }
    }
    if (period.kind === 'week' && weekNow && usual && weekOf && weekFact) {
      const wk = weekOf;
      const weekday = (day: string) => (parseDay(day).getDay() + 6) % 7; // Monday 0
      const cut = (r: { unit: string }) => weekday(r.unit) < elapsed;
      const sumsToDay: UnitSums = daySums.filter(cut).map((r) => ({ ...r, unit: wk(r.unit) }));
      const totalsToDay = scoped ? sumRows(sumsToDay) : sumRows(dayPaid.filter(cut).map((r) => ({ ...r, unit: wk(r.unit) })));
      toDay = usualToDay(usual, totalsToDay, sumsToDay, rootOf, isFixed);
      const weekSums = within(weekFact.sums);
      fact = scoped ? weekSums.reduce((a, s) => a + s.sum, 0) : weekFact.paid;
      factByCategory = sumsBy(weekSums, (id) => id);
    }

    // ---- how the total compares
    const fromDay = period.kind === 'week' ? WEEK_FROM_DAY : FORECAST_FROM_DAY;
    let compare: Compare = { mode: 'none' };
    const prevKey = period.kind === 'month' ? monthOf(shiftPeriod(period, -1).start) : null;
    const prevOk = prevKey != null && prevKey !== plan.partial && (first == null || prevKey >= first.slice(0, 7)) && (monthTotals.get(prevKey) ?? 0) > 0;
    let year: { cur: Map<number | null, number>; prev: Map<number | null, number>; curRoot: Map<number | null, number>; prevRoot: Map<number | null, number> } | null =
      null;
    if (period.kind === 'custom') compare = { mode: 'none' };
    else if (period.kind === 'year') {
      if (win && winRows) {
        // the year before needs three full months with data inside the window
        const prevMonths = sumRows(winRows.prevMonths);
        const fullPrev = monthsBetween(win.prev.start, win.prev.end).filter((m) => monthRange(m).end <= win.prev.end && (prevMonths.get(m) ?? 0) > 0);
        const curSums = within(winRows.curSums);
        const prevSums = within(winRows.prevSums);
        const f = scoped ? curSums.reduce((a, s) => a + s.sum, 0) : winRows.curPaid;
        const b = scoped ? prevSums.reduce((a, s) => a + s.sum, 0) : winRows.prevPaid;
        const finished = !current;
        const to = finished ? null : now;
        const prevYear = Number(period.start.slice(0, 4)) - 1;
        const daysIn = Math.round((parseDay(now).getTime() - parseDay(win.cur.start).getTime()) / 86_400_000) + 1;
        if (fullPrev.length < MIN_USUAL_UNITS || b <= 0) compare = { mode: 'none' };
        else if (!finished && daysIn < FORECAST_FROM_DAY) compare = { mode: 'early' };
        else if (!expense && !finished) compare = { mode: 'incomeNow', fact: f, level: b, year: prevYear, to };
        else compare = { mode: 'year', change: shownChange(f, b), fact: f, level: b, prevYear, fromMonth: win.fromMonth, to };
        year = { cur: sumsBy(curSums, (id) => id), prev: sumsBy(prevSums, (id) => id), curRoot: sumsBy(curSums, rootKey), prevRoot: sumsBy(prevSums, rootKey) };
      }
    } else if (!expense && period.kind === 'week') compare = { mode: 'none' };
    else if (!expense && period.kind === 'month') {
      if (current) compare = { mode: 'incomeNow', fact: total, level: usual?.total ?? null, year: null, to: null };
      else if (!usual && !prevOk) compare = { mode: 'none' };
      else
        compare = {
          mode: 'prev',
          change: prevOk ? (total - monthTotals.get(prevKey!)!) / monthTotals.get(prevKey!)! : null,
          month: prevKey!,
          usual: usual?.total ?? null,
          prevTotal: prevOk ? monthTotals.get(prevKey!)! : null,
        };
    } else if (usual) {
      const finished = !current || elapsed >= days;
      if (finished) compare = empty ? { mode: 'empty', level: usual.total, day: null } : { mode: 'usual', change: shownChange(total, usual.total), level: usual.total };
      else if (elapsed < fromDay) compare = { mode: 'early' };
      else if (toDay && fact === 0) compare = { mode: 'empty', level: toDay.total, day: elapsed };
      else if (toDay)
        compare = { mode: 'toDay', change: shownChange(fact, toDay.total), level: toDay.total, day: elapsed };
    }

    // ---- a category's mark against its own level
    const prevMonthSums = prevKey && prevOk ? monthSums.filter((r) => r.unit === prevKey) : [];
    const prevBy = { root: sumsBy(prevMonthSums, rootKey), category: sumsBy(prevMonthSums, (id) => id) };
    const factBy = { root: sumsBy([...factByCategory].map(([categoryId, sum]) => ({ categoryId, sum })), rootKey), category: factByCategory };
    /** sum: the category's sum in the period (by root: its section with subcategories). */
    const badgeOf = (id: number | null, by: 'root' | 'category', sum: number): Badge | null => {
      const pick = <V,>(m: { root: Map<number | null, V>; category: Map<number | null, V> }) => (by === 'root' ? m.root : m.category).get(id);
      switch (compare.mode) {
        case 'toDay': {
          if (!toDay) return null;
          const v = toDayBadge(pick(factBy) ?? 0, pick({ root: toDay.byRoot, category: toDay.byCategory }), pick({ root: toDay.spreadRoot, category: toDay.spreadCategory }));
          return v == null ? null : { kind: 'tenge', value: v };
        }
        case 'usual': {
          const v = shownBadge(sum, pick({ root: usual!.byRoot, category: usual!.byCategory }) ?? 0);
          return v == null ? null : { kind: 'pct', value: v };
        }
        case 'prev': {
          const v = badge(sum, pick(prevBy));
          return v == null ? null : { kind: 'pct', value: v };
        }
        case 'year': {
          if (!year) return null;
          const v = shownBadge(pick({ root: year.curRoot, category: year.cur }) ?? 0, pick({ root: year.prevRoot, category: year.prev }) ?? 0);
          return v == null ? null : { kind: 'pct', value: v };
        }
        default:
          return null;
      }
    };
    /**
     * The numbers of one category for the Stats tab's tiles when its slice is picked (by: a section with its
     * subcategories, or one category): its comparison as the period's total has, the level it is compared with
     * (by this day, usual, the month before, last year), and where it ends up in the current month.
     */
    const focusOf = (id: number | null, by: 'root' | 'category', sum: number): { change: number | null; level: number | null; forecast: number | null } => {
      const pick = <V,>(root: Map<number | null, V>, category: Map<number | null, V>) => (by === 'root' ? root : category).get(id);
      switch (compare.mode) {
        case 'toDay': {
          if (!toDay || !usual) return { change: null, level: null, forecast: null };
          const fact = pick(factBy.root, factBy.category) ?? 0;
          const level = pick(toDay.byRoot, toDay.byCategory) ?? 0;
          const whole = pick(usual.byRoot, usual.byCategory) ?? 0;
          // a fixed category ends up at least at its usual month (Д1); another adds what usually comes after today.
          // A section goes category by category, as the month's forecast does: its fixed subcategory («Аренда» in
          // «Жильё») keeps its usual month even when the section itself is not fixed (wave 13)
          const ends = (c: number | null, f: number, lv: number, wh: number) => (c != null && isFixed(c) ? Math.max(f, wh) : f + Math.max(0, wh - lv));
          let forecast: number | null = null;
          if (period.kind === 'month') {
            if (by === 'root') {
              const inSection = new Set([...usual.byCategory.keys(), ...factBy.category.keys()].filter((c) => rootKey(c) === id));
              forecast = [...inSection].reduce<number>(
                (a, c) => a + ends(c, factBy.category.get(c) ?? 0, toDay.byCategory.get(c) ?? 0, usual.byCategory.get(c) ?? 0),
                0,
              );
            } else forecast = ends(id, fact, level, whole);
          }
          return { change: shownChange(fact, level), level, forecast };
        }
        case 'usual':
        case 'empty': {
          const level = usual ? (pick(usual.byRoot, usual.byCategory) ?? 0) : null;
          return { change: compare.mode === 'usual' && level != null ? shownChange(sum, level) : null, level, forecast: null };
        }
        case 'incomeNow':
          return { change: null, level: usual ? (pick(usual.byRoot, usual.byCategory) ?? 0) : null, forecast: null };
        case 'prev': {
          const level = compare.change != null ? (pick(prevBy.root, prevBy.category) ?? 0) : null;
          return { change: level ? (sum - level) / level : null, level, forecast: null };
        }
        case 'year': {
          if (!year) return { change: null, level: null, forecast: null };
          const level = pick(year.prevRoot, year.prev) ?? 0;
          return { change: shownChange(pick(year.curRoot, year.cur) ?? 0, level), level, forecast: null };
        }
        default:
          return { change: null, level: null, forecast: null };
      }
    };
    /** What a subcategory is compared by and against, for «больше всего выросли» (null when nothing compares). */
    const levels: { fact: (id: number | null, sum: number) => number; level: Map<number | null, number> } | null =
      compare.mode === 'toDay' && toDay
        ? { fact: (id) => factByCategory.get(id) ?? 0, level: toDay.byCategory }
        : compare.mode === 'usual'
          ? { fact: (_id, sum) => sum, level: usual!.byCategory }
          : compare.mode === 'prev' && compare.change != null
            ? { fact: (_id, sum) => sum, level: prevBy.category }
            : compare.mode === 'year' && year
              ? { fact: (id) => year!.cur.get(id) ?? 0, level: year.prev }
              : null;

    const inFull = within(fullSums);
    const perMonth = { root: sumsBy(inFull, rootKey), category: sumsBy(inFull, (id) => id) };
    /** A category's «~X в месяц» on a long period: its sum over the full months, by their count; null without any. */
    const perMonthOf = (id: number | null, by: 'root' | 'category') =>
      plan.full.length ? ((by === 'root' ? perMonth.root : perMonth.category).get(id) ?? 0) / plan.full.length : null;

    return {
      /** category sums of the period (within the scope) */
      sums,
      total,
      fixed,
      everyday: Math.max(0, total - fixed),
      usual,
      compare,
      badgeOf,
      focusOf,
      levels,
      perMonthOf,
      /** the current month: where it ends up (expense only), and its usual month */
      forecast,
      current,
      elapsed,
      days,
      /** months of the trend (12 for month / week / year, every month of a custom period) and the highlighted ones */
      months: plan.trend,
      strong: plan.strong,
      monthTotals,
      monthFixed,
      monthSums,
      currentMonth,
      fullMonths: plan.full,
      /** the month of the first operation ("YYYY-MM"): averages start there */
      firstMonth: first ? first.slice(0, 7) : null,
      partialMonth: plan.partial,
    };
  }, [
    cats,
    allSums,
    paid,
    monthSums,
    monthPaid,
    daySums,
    dayPaid,
    period,
    plan,
    today,
    scoped,
    ids,
    expense,
    cm,
    cmRows,
    weekNow,
    weekFact,
    win,
    winRows,
    fullSums,
    current,
    now,
    currentMonth,
    first,
  ]);
}

/** The current month and the six before it its «usually by this day» stands on (an incomplete first month left out). */
export function currentMonthPlan(today: Date, first: string | null) {
  const month = periodAt('month', today);
  const partial = partialFirstMonth(first);
  const baseline = monthsEndingAt(shiftPeriod(month, -1), USUAL_UNITS.month).filter((m) => m !== partial);
  return {
    monthStart: month.start,
    baseStart: `${monthsEndingAt(shiftPeriod(month, -1), USUAL_UNITS.month)[0]}-01`,
    baseline,
    day: today.getDate(),
    days: lengthInDays(month),
  };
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
