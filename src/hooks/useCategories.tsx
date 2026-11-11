import { createContext, type ReactNode, use, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { listCategories } from '@/db/repo';
import type { Category, Kind } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';

export type CategoryIndex = {
  /** every category, archived and deleted too (history still points at them) */
  byId: Map<number, Category>;
  /** top-level categories of a kind that can be picked, in display order */
  roots: (kind: Kind) => Category[];
  /** subcategories that can be picked */
  children: (parentId: number) => Category[];
  /** for stats: archived and deleted ones included; category management leaves out the deleted */
  allRoots: (kind: Kind) => Category[];
  allChildren: (parentId: number) => Category[];
  /** the built-in translated name, ignoring a rename (null for user-created categories) */
  defaultName: (id: number) => string | null;
  /** the top-level ancestor (itself for roots) */
  rootOf: (id: number) => Category | undefined;
  /** translated name of a built-in category, or the user's own name */
  name: (id: number | null | undefined) => string;
  /** like name, but "Groceries · Other" for generic subcategories that mean nothing alone */
  fullName: (id: number | null | undefined) => string;
  icon: (id: number | null | undefined) => string;
  /** palette key that decides the color: the section's chosen color or built-in key (subcategories inherit) */
  colorKey: (id: number | null | undefined) => string | null;
  /** fixed spending (rent, subscriptions): a fixed section makes all its subcategories fixed, otherwise each subcategory has its own mark */
  isFixed: (id: number | null | undefined) => boolean;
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
    const activeKids = new Map([...kids].map(([id, cs]) => [id, cs.filter((c) => !c.archived && !c.deleted)]));
    const allRootsByKind: Record<Kind, Category[]> = {
      expense: list.filter((c) => c.parentId == null && c.kind === 'expense'),
      income: list.filter((c) => c.parentId == null && c.kind === 'income'),
    };
    const rootsByKind: Record<Kind, Category[]> = {
      expense: allRootsByKind.expense.filter((c) => !c.archived && !c.deleted),
      income: allRootsByKind.income.filter((c) => !c.archived && !c.deleted),
    };
    const rootOf = (id: number) => {
      let c = byId.get(id);
      while (c?.parentId != null) c = byId.get(c.parentId);
      return c;
    };
    // DB keys are dotted ("food.meat"); i18next treats dots as nesting, so resources use "food/meat"
    const translated = (c: Category) =>
      c.key ? t(`cat.${c.key.replaceAll('.', '/')}` as 'cat.food', { defaultValue: c.name }) : null;
    const nameOf = (c: Category) => (c.renamed ? c.name : (translated(c) ?? c.name));
    const name = (id: number | null | undefined) => {
      const c = id != null ? byId.get(id) : undefined;
      return c ? nameOf(c) : t('category.none');
    };
    return {
      byId,
      roots: (kind) => rootsByKind[kind],
      children: (parentId) => activeKids.get(parentId) ?? [],
      allRoots: (kind) => allRootsByKind[kind],
      allChildren: (parentId) => kids.get(parentId) ?? [],
      defaultName: (id) => {
        const c = byId.get(id);
        return c ? translated(c) : null;
      },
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
      // subcategories take their section's color: the one picked by the user, else the built-in one
      colorKey: (id) => {
        const root = id != null ? rootOf(id) : undefined;
        return root ? (root.color ?? root.key) : null;
      },
      // a subcategory is fixed on its own, or with its whole section (DECISIONS «Обязательные подкатегории»)
      isFixed: (id) => (id != null ? !!byId.get(id)?.fixed || (rootOf(id)?.fixed ?? false) : false),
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
