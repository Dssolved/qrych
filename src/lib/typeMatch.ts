// «Что сюда класть?» after a category is created (wave 10): which product types have a name like the
// category's. Only an order for the list — a match turns nothing on by itself: «Напитки» meets several
// types, «Для бара» none, and a wrong guess would only sit higher in the list.
import type { ProductType } from './productTypes';

const SMALL = new Set(['для', 'и', 'в', 'во', 'на', 'с', 'со', 'по', 'от', 'из', 'за', 'the', 'and', 'for', 'of']);

/** The first letters of each word that carry its meaning: «Алкоголь» → «алког», «кофейне» → «кофей», «чай» → «чай». */
export function nameStems(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/ё/g, 'е')
    .split(/[^\p{L}]+/u)
    .filter((w) => w.length >= 3 && !SMALL.has(w))
    .map((w) => w.slice(0, Math.max(3, Math.min(5, w.length - 1))));
}

/** Types whose name shares a word stem with the category's name, in the order given. */
export function similarTypes(categoryName: string, typeNames: [ProductType, string][]): ProductType[] {
  const mine = nameStems(categoryName);
  if (!mine.length) return [];
  return typeNames
    .filter(([, name]) => nameStems(name).some((theirs) => mine.some((m) => m.startsWith(theirs) || theirs.startsWith(m))))
    .map(([type]) => type);
}
