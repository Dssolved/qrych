// Horizontal swipe between months (main list, stats). Pure decisions, the gesture lives in useMonthSwipe.

/** Touches starting this close to a screen edge belong to Android's back gesture. */
export const EDGE = 24;
/** Movement before a swipe takes the touch from the list and its rows. */
const CLAIM_DX = 14;
/** Distance that flips the month on release, or a shorter fling. */
const FLIP_DX = 64;
const FLING_DX = 24;
const FLING_VX = 0.35;

type Move = { dx: number; dy: number };

/**
 * Whether a move is a horizontal swipe worth taking over: clearly sideways (so a vertical scroll
 * that drifts never turns into a month change) and not started at a screen edge.
 */
export function isMonthSwipe({ dx, dy }: Move, startX: number, screenWidth: number): boolean {
  if (startX < EDGE || startX > screenWidth - EDGE) return false;
  return Math.abs(dx) > CLAIM_DX && Math.abs(dx) > Math.abs(dy) * 2;
}

/** Month step on release: swipe left = next month (+1), right = previous (−1), 0 = stay. */
export function swipeStep({ dx, vx }: { dx: number; vx: number }): -1 | 0 | 1 {
  const far = Math.abs(dx) >= FLIP_DX;
  const fling = Math.abs(dx) >= FLING_DX && Math.abs(vx) >= FLING_VX && Math.sign(vx) === Math.sign(dx);
  if (!far && !fling) return 0;
  return dx < 0 ? 1 : -1;
}

/** How far the content follows the finger: a fraction of the move, capped, so it hints without sliding away. */
export const dragOffset = (dx: number) => Math.max(-48, Math.min(48, dx * 0.25));
