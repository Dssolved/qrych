import { createContext, type ReactNode, use, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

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
  /** translated name of a built-in category, or the user's own name */
  name: (id: number | null | undefined) => string;
  /** like name, but "Groceries · Other" for generic subcategories that mean nothing alone */
  fullName: (id: number | null | undefined) => string;
  icon: (id: number | null | undefined) => string;
  /** built-in key that decides the color: own key, else the root's (custom subcategories inherit) */
  colorKey: (id: number | null | undefined) => string | null;
};

/** Builds the index once; screens read it through useCategories() from the provider. */
function useCategoryIndex(): CategoryIndex {
  const { t, i18n } = useTranslation();
  const list = useDbQuery(listCategories, ['categories']);

  return useMemo(() => {
    const byId = new Map(list.map((c) => [c.id, c]));
    const kids = new Map<number, Category[]>();
    for (const c of list) {
      if (c.parentId != null) kids.set(c.parentId, [...(kids.get(c.parentId) ?? []), c]);
    }
    const rootsByKind: Record<Kind, Category[]> = {
      expense: list.filter((c) => c.parentId == null && c.kind === 'expense'),
      income: list.filter((c) => c.parentId == null && c.kind === 'income'),
    };
    const rootOf = (id: number) => {
      let c = byId.get(id);
      while (c?.parentId != null) c = byId.get(c.parentId);
      return c;
    };
    // DB keys are dotted ("food.meat"); i18next treats dots as nesting, so resources use "food/meat"
    const nameOf = (c: Category) =>
      c.key ? t(`cat.${c.key.replaceAll('.', '/')}` as 'cat.food', { defaultValue: c.name }) : c.name;
    const name = (id: number | null | undefined) => {
      const c = id != null ? byId.get(id) : undefined;
      return c ? nameOf(c) : t('category.none');
    };
    return {
      byId,
      roots: (kind) => rootsByKind[kind],
      children: (parentId) => kids.get(parentId) ?? [],
      rootOf,
      name,
      fullName: (id) => {
        const c = id != null ? byId.get(id) : undefined;
        if (!c || c.parentId == null) return name(id);
        const parent = byId.get(c.parentId)!;
        const generic = c.key?.endsWith('.other') || c.key?.endsWith('.general') || nameOf(c) === nameOf(parent);
        return generic ? `${nameOf(parent)} · ${nameOf(c)}` : nameOf(c);
      },
      icon: (id) => (id != null ? byId.get(id)?.icon : undefined) ?? '❔',
      colorKey: (id) => {
        if (id == null) return null;
        const c = byId.get(id);
        if (!c) return null;
        if (c.kind === 'income') return c.key ?? rootOf(id)?.key ?? null;
        return rootOf(id)?.key ?? null;
      },
    };
    // i18n.language makes names re-translate when the language changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, t, i18n.language]);
}

const CategoriesContext = createContext<CategoryIndex | null>(null);

/** One categories query and one index for the whole app (mounted once the DB is migrated). */
export function CategoriesProvider({ children }: { children: ReactNode }) {
  const index = useCategoryIndex();
  return <CategoriesContext value={index}>{children}</CategoriesContext>;
}

export function useCategories(): CategoryIndex {
  const index = use(CategoriesContext);
  if (!index) throw new Error('useCategories() outside <CategoriesProvider>');
  return index;
}
