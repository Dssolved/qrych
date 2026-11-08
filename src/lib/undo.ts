import { useSyncExternalStore } from 'react';

/** action: the button's label, «Отменить» when not given */
type Undo = { key: number; text: string; run: () => void; action?: string };

let current: Undo | null = null;
let nextKey = 0;
const listeners = new Set<() => void>();

const set = (undo: Undo | null) => {
  current = undo;
  listeners.forEach((l) => l());
};

/** Offers to take back what was just done; the banner lives in the root layout, so it outlasts the screen. */
export const showUndo = (text: string, run: () => void) => set({ key: nextKey++, text, run });

/** The same banner as a question with one answer: «„Соки“ — всегда в „Напитки“? · Да». Not tapping is «no». */
export const showOffer = (text: string, action: string, run: () => void) => set({ key: nextKey++, text, run, action });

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
