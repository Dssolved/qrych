import type { CategoryIndex } from '@/hooks/useCategories';
import { locale } from '@/i18n';

import { parseDay } from './period';

export type Bucket = { id: number | null; sum: number };

/** Sums per category rolled up to their top-level category, biggest first. */
export function rollUp(sums: { categoryId: number | null; sum: number }[], cats: CategoryIndex): Bucket[] {
  const roots = new Map<number | null, number>();
  for (const s of sums) {
    const root = s.categoryId != null ? (cats.rootOf(s.categoryId)?.id ?? null) : null;
    roots.set(root, (roots.get(root) ?? 0) + s.sum);
  }
  return [...roots.entries()].map(([id, sum]) => ({ id, sum })).sort((a, b) => b.sum - a.sum);
}

export const percent = (part: number, total: number) => {
  const p = total ? (part / total) * 100 : 0;
  return p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`;
};

/** "2026-10" -> "окт" */
export const shortMonth = (key: string) =>
  parseDay(`${key}-01`)
    .toLocaleDateString(locale(), { month: 'short' })
    .replace('.', '');
