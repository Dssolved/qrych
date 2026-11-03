import { describe, expect, it, vi } from 'vitest';

vi.mock('@/i18n', () => ({ locale: () => 'ru-RU' }));

const { dayParts, formatMonth, shiftMonth, shortMonth } = await import('./dates');

describe('day header parts', () => {
  it('pads the day and names it', () => {
    expect(dayParts('2026-11-02')).toEqual({
      day: '02',
      weekday: 'Понедельник',
      monthYear: 'ноябрь 2026',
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

describe('language', () => {
  it('short months: three letters in both languages', () => {
    const months = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`);
    expect(months.map((m) => shortMonth(m, 'ru-RU')).join(' ')).toBe('янв фев мар апр май июн июл авг сен окт ноя дек');
    expect(months.map((m) => shortMonth(m, 'en-US')).join(' ')).toBe('Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec');
  });

  it('the locale passed in wins over the current one', () => {
    expect(dayParts('2026-11-02', 'en-US').weekday).toBe('Monday');
    expect(formatMonth('2025-10', 'en-US')).toBe('October 2025');
  });
});
