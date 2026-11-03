import { describe, expect, it } from 'vitest';

import { isAfterDay, monthGrid } from './calendar';

describe('month grid', () => {
  it('starts weeks on Monday', () => {
    // 1 November 2026 is a Sunday: six gaps, then the 1st
    const nov = monthGrid(2026, 10);
    expect(nov[0].slice(0, 6)).toEqual([null, null, null, null, null, null]);
    expect(nov[0][6]?.getDate()).toBe(1);
    expect(nov.flat().filter(Boolean)).toHaveLength(30);
    expect(nov.every((w) => w.length === 7)).toBe(true);
  });

  it('a month starting on Monday has no leading gap', () => {
    // June 2026 starts on a Monday
    expect(monthGrid(2026, 5)[0][0]?.getDate()).toBe(1);
  });

  it('future days are after today, today is not', () => {
    const today = new Date(2026, 10, 3, 18, 30);
    expect(isAfterDay(new Date(2026, 10, 4), today)).toBe(true);
    expect(isAfterDay(new Date(2026, 10, 3, 23, 59), today)).toBe(false);
  });
});
