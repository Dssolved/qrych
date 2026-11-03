import { Easing, withTiming } from 'react-native-reanimated';

/** How far a new month's content slides in, and how long it takes. */
const SHIFT = 14;
const DURATION = 180;

/**
 * Entering animation for a new month or period: a short slide from the side it came from plus a
 * fade, run on the UI thread. 1 = the next one (comes from the right), −1 = the previous one,
 * 0 = no animation (first show, or the same period).
 */
export function periodEnter(dir: -1 | 0 | 1) {
  if (dir === 0) return undefined;
  return () => {
    'worklet';
    const cfg = { duration: DURATION, easing: Easing.out(Easing.cubic) };
    return {
      initialValues: { opacity: 0, transform: [{ translateX: dir * SHIFT }] },
      animations: { opacity: withTiming(1, cfg), transform: [{ translateX: withTiming(0, cfg) }] },
    };
  };
}

/** Direction from one month / period start ("YYYY-MM" or "YYYY-MM-DD") to another. */
export const direction = (from: string, to: string): -1 | 0 | 1 => (to > from ? 1 : to < from ? -1 : 0);
