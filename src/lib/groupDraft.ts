import { useSyncExternalStore } from 'react';

import type { ManualInput } from '@/db/repo';

/** A new operation of a group that is not saved yet: nothing reaches the database before the group's Save. */
export type DraftLine = { key: number; input: ManualInput };

let lines: DraftLine[] = [];
let nextKey = 0;
const listeners = new Set<() => void>();

const set = (next: DraftLine[]) => {
  lines = next;
  listeners.forEach((l) => l());
};

export const resetDraft = () => set([]);
export const addDraftLine = (input: ManualInput) => set([...lines, { key: nextKey++, input }]);
export const updateDraftLine = (key: number, input: ManualInput) =>
  set(lines.map((line) => (line.key === key ? { key, input } : line)));
/** Tags of the whole group on its new operations: they show when one is opened. */
export function retagDraftLines(tagsOf: (tags: string[]) => string[]) {
  const next = lines.map((line) => ({ ...line, input: { ...line.input, tags: tagsOf(line.input.tags) } }));
  if (next.some((line, i) => line.input.tags.join() !== lines[i].input.tags.join())) set(next);
}
export const removeDraftLine = (key: number) => set(lines.filter((line) => line.key !== key));
export const getDraftLine = (key: number) => lines.find((line) => line.key === key);

export function useDraftLines(): DraftLine[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => lines,
  );
}
