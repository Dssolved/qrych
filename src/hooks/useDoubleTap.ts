import * as Haptics from 'expo-haptics';
import { useRef } from 'react';

const DOUBLE_TAP_MS = 350;

/** Returns what to call on each tap: the second one in quick succession runs `action`. */
export function useDoubleTap(action: () => void) {
  const last = useRef(0);
  return () => {
    const now = Date.now();
    if (now - last.current > DOUBLE_TAP_MS) {
      last.current = now;
      return;
    }
    last.current = 0;
    Haptics.selectionAsync();
    action();
  };
}
