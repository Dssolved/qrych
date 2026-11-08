// Which slice of a ring chart a touch landed on. The slices are drawn as dashed full circles, and iOS hit-tests a
// stroke without its dashes: every touch on the ring went to the top circle. So the slice is found from the angle.

/** Extra room around the ring a finger may land in. */
const SLOP = 10;

/**
 * The index of the slice at (x, y) inside a square of `size`, or null off the ring.
 * Slices go clockwise from 12 o'clock in the order given.
 */
export function sliceAt(x: number, y: number, size: number, radius: number, thickness: number, values: number[]): number | null {
  const dx = x - size / 2;
  const dy = y - size / 2;
  const distance = Math.hypot(dx, dy);
  if (distance < radius - thickness / 2 - SLOP || distance > radius + thickness / 2 + SLOP) return null;
  const total = values.reduce((a, v) => a + v, 0);
  if (total <= 0) return null;
  // 0 at 12 o'clock, growing clockwise
  const turn = ((Math.atan2(dx, -dy) / (2 * Math.PI)) + 1) % 1;
  let end = 0;
  for (let i = 0; i < values.length; i++) {
    end += values[i] / total;
    if (turn < end) return i;
  }
  return values.length - 1;
}
