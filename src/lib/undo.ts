import { useSyncExternalStore } from 'react';

type Undo = { key: number; text: string; run: () => void };

let current: Undo | null = null;
let nextKey = 0;
const listeners = new Set<() => void>();

const set = (undo: Undo | null) => {
  current = undo;
  listeners.forEach((l) => l());
};

/** Offers to take back what was just done; the banner lives in the root layout, so it outlasts the screen. */
export const showUndo = (text: string, run: () => void) => set({ key: nextKey++, text, run });

export const dismissUndo = () => set(null);

export function useUndo(): Undo | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
