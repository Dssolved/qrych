import { describe, expect, it, vi } from 'vitest';

// period.ts formats labels through i18n; the locale is all it needs
vi.mock('@/i18n', () => ({ locale: () => 'ru-RU' }));

const { customPeriod, elapsedDays, fromPeriodKey, lengthInDays, periodKey, monthsEndingAt, periodAt, shiftPeriod, trendWindow } = await import('./period');

const d = (s: string) => {
  const [y, m, day] = s.split('-').map(Number);
  return new Date(y, m - 1, day);
};

describe('periods', () => {
  it('week starts on Monday', () => {
    expect(periodAt('week', d('2026-10-31'))).toEqual({ kind: 'week', start: '2026-10-26', end: '2026-11-02' });
    expect(periodAt('week', d('2026-11-01'))).toMatchObject({ start: '2026-10-26' }); // Sunday
  });

  it('month and year', () => {
    expect(periodAt('month', d('2026-10-15'))).toMatchObject({ start: '2026-10-01', end: '2026-11-01' });
    expect(periodAt('year', d('2026-10-15'))).toMatchObject({ start: '2026-01-01', end: '2027-01-01' });
  });

  it('shifts across boundaries', () => {
    expect(shiftPeriod(periodAt('month', d('2026-01-10')), -1)).toMatchObject({ start: '2025-12-01', end: '2026-01-01' });
    expect(shiftPeriod(periodAt('week', d('2026-10-31')), 1)).toMatchObject({ start: '2026-11-02' });
    const custom = customPeriod(d('2026-10-15'), d('2026-10-01'));
    expect(custom).toEqual({ kind: 'custom', start: '2026-10-01', end: '2026-10-16' });
    expect(lengthInDays(custom)).toBe(15);
    expect(shiftPeriod(custom, -1)).toMatchObject({ start: '2026-09-16', end: '2026-10-01' });
  });

  it('elapsed days count only the past', () => {
    const oct = periodAt('month', d('2026-10-01'));
    expect(elapsedDays(oct, d('2026-10-31'))).toBe(31);
    expect(elapsedDays(oct, d('2026-10-10'))).toBe(10);
    expect(elapsedDays(periodAt('month', d('2026-12-01')), d('2026-10-10'))).toBe(1);
  });

  it('trend window stays put when a recent month is picked', () => {
    const today = d('2026-10-31');
    const may = periodAt('month', d('2026-05-01'));
    expect(trendWindow(may, today)).toEqual({
      months: ['2025-11', '2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10'],
      active: '2026-05',
    });
    // older than the window: the window follows the selection
    expect(trendWindow(periodAt('month', d('2025-09-01')), today).months.at(-1)).toBe('2025-09');
    expect(trendWindow(periodAt('year', d('2025-03-01')), today)).toEqual({
      months: ['2025-01', '2025-02', '2025-03', '2025-04', '2025-05', '2025-06', '2025-07', '2025-08', '2025-09', '2025-10', '2025-11', '2025-12'],
    });
  });

  it('months for the trend chart', () => {
    expect(monthsEndingAt(periodAt('month', d('2026-02-01')), 4)).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
  });

  it('a period survives a round trip through its key', () => {
    const p = periodAt('week', d('2026-10-31'));
    expect(fromPeriodKey(periodKey(p))).toEqual(p);
  });
});
