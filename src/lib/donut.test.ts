import { describe, expect, it } from 'vitest';

import { sliceAt } from './donut';

// a ring of radius 60 in a 140 square, centre (70, 70): a quarter, a quarter, a half
const at = (x: number, y: number) => sliceAt(x, y, 140, 60, 14, [1, 1, 2]);

describe('sliceAt', () => {
  it('goes clockwise from 12 o\'clock', () => {
    expect(at(80, 10)).toBe(0); // just right of the top
    expect(at(130, 75)).toBe(1); // just below 3 o'clock
    expect(at(70, 130)).toBe(2); // 6 o'clock
    expect(at(10, 70)).toBe(2); // 9 o'clock
    expect(at(60, 10)).toBe(2); // just left of the top: the end of the last slice
  });

  it('nothing in the hole or outside the ring', () => {
    expect(at(70, 70)).toBeNull();
    expect(at(70, 40)).toBeNull();
    expect(at(0, 0)).toBeNull();
  });

  it('a finger a little off the ring still counts', () => {
    expect(at(70, 0)).toBe(0);
  });

  it('nothing without values', () => {
    expect(sliceAt(70, 10, 140, 60, 14, [])).toBeNull();
  });
});
