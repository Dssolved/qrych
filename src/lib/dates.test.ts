import { describe, expect, it, vi } from 'vitest';

vi.mock('@/i18n', () => ({ locale: () => 'ru-RU' }));

const { dayParts, shiftMonth } = await import('./dates');

describe('day header parts', () => {
  it('pads the day and names it', () => {
    expect(dayParts('2026-11-02')).toEqual({
      day: '02',
      weekday: 'Понедельник',
      weekdayShort: 'пн',
      monthYear: 'ноябрь 2026',
      monthYearShort: 'нояб. 2026',
      weekend: false,
    });
  });

  it('marks Saturday and Sunday', () => {
    expect(dayParts('2026-11-07').weekend).toBe(true);
    expect(dayParts('2026-11-08').weekend).toBe(true);
    expect(dayParts('2026-11-09').weekend).toBe(false);
  });
});

describe('month step', () => {
  it('crosses years both ways', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });
});
