import { describe, expect, it, vi } from 'vitest';

vi.mock('@/i18n', () => ({ locale: () => 'ru-RU' }));
vi.mock('@/db/analytics', () => ({
  monthRange: (m: string) => {
    const [y, mo] = m.split('-').map(Number);
    return { start: `${m}-01`, end: mo === 12 ? `${y + 1}-01-01` : `${y}-${String(mo + 1).padStart(2, '0')}-01` };
  },
}));
vi.mock('@/db/useDbQuery', () => ({}));
vi.mock('./useCategories', () => ({}));

const { timelinePlan } = await import('./useStatsTimeline');
const { periodAt, customPeriod } = await import('@/lib/period');

const today = new Date(2026, 10, 3);

describe('what the stats read for a period', () => {
  it('a month: twelve months of trend, six before it for the usual level', () => {
    const plan = timelinePlan(periodAt('month', new Date(2026, 9, 1)), today);
    expect(plan.trend).toHaveLength(12);
    expect(plan.trend.at(-1)).toBe('2026-11');
    expect(plan.strong).toEqual(['2026-10']);
    expect(plan.baseline).toEqual(['2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09']);
    expect([plan.monthStart, plan.monthEnd]).toEqual(['2025-12-01', '2026-12-01']);
  });

  it('an old month reads back far enough for its usual level', () => {
    const plan = timelinePlan(periodAt('month', new Date(2025, 0, 1)), today);
    expect(plan.trend.at(-1)).toBe('2025-01');
    expect(plan.monthStart).toBe('2024-02-01');
  });

  it('a week: days of the eight weeks before it', () => {
    const plan = timelinePlan(periodAt('week', today), today);
    expect(plan.baseline).toHaveLength(8);
    expect(plan.dayStart).toBe('2026-09-07');
  });

  it('a year: its own months, the year before for the usual level', () => {
    const plan = timelinePlan(periodAt('year', today), today);
    expect(plan.strong).toHaveLength(12);
    expect(plan.baseline[0]).toBe('2025-01');
    expect(plan.monthStart).toBe('2025-01-01');
  });

  it('a custom range: every month of it, no usual level', () => {
    const plan = timelinePlan(customPeriod(new Date(2022, 11, 5), today), today);
    expect(plan.trend).toHaveLength(48);
    expect(plan.baseline).toEqual([]);
    expect(plan.monthStart).toBe('2022-12-05');
    expect(plan.full[0]).toBe('2023-01');
    expect(plan.full.at(-1)).toBe('2026-10');
  });

  it('an incomplete first month of history is left out of the usual level and the averages', () => {
    const plan = timelinePlan(periodAt('month', new Date(2023, 3, 1)), today, '2022-12-26');
    expect(plan.partial).toBe('2022-12');
    expect(plan.baseline).toEqual(['2022-10', '2022-11', '2023-01', '2023-02', '2023-03']);
    const all = timelinePlan(customPeriod(new Date(2022, 11, 26), today), today, '2022-12-26');
    expect(all.full[0]).toBe('2023-01');
    // begun on the 3rd: the month counts
    expect(timelinePlan(periodAt('month', new Date(2023, 3, 1)), today, '2022-12-03').baseline).toContain('2022-12');
  });

  it('a week baseline skips weeks begun before the history', () => {
    const plan = timelinePlan(periodAt('week', today), today, '2026-09-30');
    expect(plan.baseline[0]).toBe('2026-10-05');
  });
});
