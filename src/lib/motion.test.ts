import { describe, expect, it, vi } from 'vitest';

// only the pure direction helper is tested; the animation itself runs in Reanimated
vi.mock('react-native-reanimated', () => ({ Easing: {}, withTiming: () => 0 }));

const { direction, periodEnter } = await import('./motion');

describe('month change motion', () => {
  it('next month comes from the right, previous from the left', () => {
    expect(direction('2026-11', '2026-12')).toBe(1);
    expect(direction('2026-01', '2025-12')).toBe(-1);
    expect(direction('2026-10-26', '2026-11-02')).toBe(1);
    expect(direction('2026-11', '2026-11')).toBe(0);
  });

  it('no animation on first show', () => {
    expect(periodEnter(0)).toBeUndefined();
    expect(periodEnter(1)).toBeTypeOf('function');
  });
});
