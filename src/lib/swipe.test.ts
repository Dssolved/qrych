import { describe, expect, it } from 'vitest';

import { dragOffset, isMonthSwipe, swipeStep } from './swipe';

const W = 400;

describe('month swipe', () => {
  it('takes over only clearly sideways moves', () => {
    expect(isMonthSwipe({ dx: 30, dy: 4 }, 200, W)).toBe(true);
    expect(isMonthSwipe({ dx: -30, dy: 10 }, 200, W)).toBe(true);
    // a vertical scroll that drifts sideways stays a scroll
    expect(isMonthSwipe({ dx: 30, dy: 20 }, 200, W)).toBe(false);
    expect(isMonthSwipe({ dx: 4, dy: 40 }, 200, W)).toBe(false);
    // a tap's jitter is not a swipe
    expect(isMonthSwipe({ dx: 8, dy: 0 }, 200, W)).toBe(false);
  });

  it('leaves the screen edges to the system back gesture', () => {
    expect(isMonthSwipe({ dx: 60, dy: 0 }, 10, W)).toBe(false);
    expect(isMonthSwipe({ dx: -60, dy: 0 }, W - 10, W)).toBe(false);
  });

  it('left = next month, right = previous', () => {
    expect(swipeStep({ dx: -80, vx: 0 })).toBe(1);
    expect(swipeStep({ dx: 80, vx: 0 })).toBe(-1);
  });

  it('a short move stays, a short fling flips', () => {
    expect(swipeStep({ dx: -40, vx: -0.1 })).toBe(0);
    expect(swipeStep({ dx: -30, vx: -0.8 })).toBe(1);
    // flung back the other way: stay
    expect(swipeStep({ dx: -30, vx: 0.8 })).toBe(0);
  });

  it('content follows the finger a little', () => {
    expect(dragOffset(40)).toBe(10);
    expect(dragOffset(-1000)).toBe(-48);
  });
});
