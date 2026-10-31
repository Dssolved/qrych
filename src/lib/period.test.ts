import { describe, expect, it, vi } from 'vitest';

// period.ts formats labels through i18n; the locale is all it needs
vi.mock('@/i18n', () => ({ locale: () => 'ru-RU' }));

const { customPeriod, elapsedDays, lengthInDays, monthsEndingAt, periodAt, shiftPeriod } = await import('./period');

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

  it('months for the trend chart', () => {
    expect(monthsEndingAt(periodAt('month', d('2026-02-01')), 4)).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
  });
});
