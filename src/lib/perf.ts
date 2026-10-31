// Timing marks for performance work. Active only when Metro runs with EXPO_PUBLIC_PERF=1
// (see docs/DEVELOPMENT.md → «Производительность»); otherwise every call is a no-op.
// Results go to console.log, i.e. `adb logcat -s ReactNativeJS`, also in production-mode JS.
import { useEffect } from 'react';

const enabled = process.env.EXPO_PUBLIC_PERF === '1';
const marks = new Map<string, number>();

export function perfMark(name: string) {
  if (enabled) marks.set(name, performance.now());
}

/** Logs time since mark `from`. */
export function perfReport(label: string, from: string) {
  if (!enabled) return;
  const start = marks.get(from);
  if (start != null) console.log(`[perf] ${label}: ${Math.round(performance.now() - start)}ms`);
}
const report = perfReport;

/** Logs time from mark `from` to this component's mount and to its first painted frame. */
export function usePerfMount(label: string, from: string) {
  useEffect(() => {
    if (!enabled) return;
    report(`${label} mounted`, from);
    requestAnimationFrame(() => requestAnimationFrame(() => report(`${label} first frame`, from)));
  }, [label, from]);
}
