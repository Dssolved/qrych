import { useMemo } from 'react';

import { listCategories } from '@/db/repo';
import type { Category, Kind } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';

export type CategoryIndex = {
  byId: Map<number, Category>;
  /** top-level categories of a kind, in display order */
  roots: (kind: Kind) => Category[];
  children: (parentId: number) => Category[];
  /** the top-level ancestor (itself for roots) */
  rootOf: (id: number) => Category | undefined;
  label: (id: number | null | undefined) => string;
};

export function useCategories(): CategoryIndex {
  const list = useDbQuery(listCategories, ['categories']);

  return useMemo(() => {
    const all = list ?? [];
    const byId = new Map(all.map((c) => [c.id, c]));
    const kids = new Map<number, Category[]>();
    for (const c of all) {
      if (c.parentId != null) kids.set(c.parentId, [...(kids.get(c.parentId) ?? []), c]);
    }
    const rootOf = (id: number) => {
      let c = byId.get(id);
      while (c?.parentId != null) c = byId.get(c.parentId);
      return c;
    };
    return {
      byId,
      roots: (kind) => all.filter((c) => c.parentId == null && c.kind === kind),
      children: (parentId) => kids.get(parentId) ?? [],
      rootOf,
      label: (id) => {
        const c = id != null ? byId.get(id) : undefined;
        return c ? `${c.icon} ${c.name}` : '❔ Без категории';
      },
    };
  }, [list]);
}
