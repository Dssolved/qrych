// «Похожие из истории» (wave 7): an item neither the catalog nor the rules place takes the category of a
// product the person already taught — «Капучино 0,4» after «Капучино 0,3», «Салат Цезарь с курицей»
// after «Салат Цезарь». Careful by design (DECISIONS «Раскладка: по самой позиции, не по месту»): better
// no category than a wrong one, so only names that hold the taught one whole count, and taught products
// that disagree give nothing.

import { cleanItemName } from './itemName';

// sizes and counts say which pack, not what it is
const UNITS = new Set(['л', 'мл', 'г', 'гр', 'кг', 'шт', 'см', 'мм', 'уп', 'пак', 'пач', 'литр', 'ml', 'l', 'g', 'gr', 'kg', 'pcs']);
// small words that tell nothing on their own; «без» stays («без сахара» is a kind)
const STOP = new Set(['с', 'со', 'в', 'во', 'и', 'из', 'на', 'по', 'под', 'для', 'мен', 'және', 'with', 'and']);

// Russian case and number endings, longest first
const ENDING = /(ами|ями|ого|его|ому|ему|ыми|ими|ой|ей|ем|ом|ам|ям|ах|ях|ую|юю|ая|яя|ое|ее|ые|ие|ый|ий|ов|ев|а|я|о|е|ы|и|у|ю|ь|й)$/;

/** A word cut to its stem, so «лосось», «лосося» and «лососем», «сэндвич» and «сэндвича» meet. */
function stem(w: string): string {
  const cut = w.replace(ENDING, '');
  return cut.length >= 3 ? cut : w;
}

/** The words a name is made of, as stems: no sizes, numbers, units or small words. */
export function nameWords(raw: string): Set<string> {
  const name = cleanItemName(raw).name.toLowerCase().replace(/ё/g, 'е');
  const words = name
    .split(/[^\p{L}\d]+/u)
    .filter((w) => w && !/\d/.test(w) && !UNITS.has(w) && !STOP.has(w) && w.length > 1);
  return new Set(words.map(stem));
}

/** A product the person taught: its words and the category its rule points to. */
export type Taught = { words: Set<string>; categoryId: number; keys: string[] };

export type Similar = { categoryId: number; strong: boolean };

const within = (part: Set<string>, whole: Set<string>) => [...part].every((w) => whole.has(w));

/**
 * The category of taught products the item's name holds whole. Strong — the same words (another size),
 * or two words and more of a taught name («Салат Цезарь» in «Салат Цезарь с курицей»): it may stand above
 * the dictionary. Weak — a one-word taught name inside («Капучино» in «Капучино большой»): only for a name
 * the dictionary does not know. Taught products that disagree on the category give nothing.
 */
export function findSimilar(words: Set<string>, ownKeys: string[], taught: Taught[]): Similar | null {
  if (!words.size) return null;
  const strong = new Set<number>();
  const weak = new Set<number>();
  for (const t of taught) {
    if (!t.words.size || t.keys.some((k) => ownKeys.includes(k)) || !within(t.words, words)) continue;
    (t.words.size >= 2 || t.words.size === words.size ? strong : weak).add(t.categoryId);
  }
  if (strong.size) return strong.size === 1 ? { categoryId: [...strong][0], strong: true } : null;
  return weak.size === 1 ? { categoryId: [...weak][0], strong: false } : null;
}
