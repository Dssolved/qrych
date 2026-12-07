// A Russian name for a receipt line the OFD gives only in Kazakh (Magnum: «Bonduelle қызыл үрмебұршақ т/қ 425 мл»),
// from the national catalog's card of the same product (its NTIN): the manufacturer's Russian name, tidied up.
// Nothing is translated: the card is already saved for the item's category (wave 14, ROADMAP «Раскладка»).
// From the card only the product's words are taken; the size and the count come from the receipt — a card may give
// another weight (400 г for 425 мл) or a wholesale pack («в мешках 30 кг»).

import { cleanItemName } from './itemName';

const KAZAKH = /[әғқңөұүһі]/iu;
/** A size: «450 г», «1 л», «10 шт», also glued and with a dot («450гр.», «1Л»). */
const SIZE = /\d+(?:[.,]\d+)?\s*(?:г|гр|кг|мл|л|шт)\.?(?=[\s,.;)]|$)/iu;
// what says how it is packed or sold, not what it is: cut there, with all after it
const TAIL = /\s(?:в\s+мешках|мешок|фасов|упак|ящик|коробк)/iu;
// Latin letters that look Cyrillic, inside a Cyrillic word («Cоль» with a Latin C)
const LOOKALIKE: Record<string, string> = { a: 'а', c: 'с', e: 'е', o: 'о', p: 'р', x: 'х', y: 'у', A: 'А', C: 'С', E: 'Е', O: 'О', P: 'Р', X: 'Х', Y: 'У' };
/** Longer card names are descriptions («… из цельнозерновых злаков с кремом и с ароматом …»): the start is enough. */
const MAX_WORDS = 8;
/** Words that cannot end a name: a cut after them leaves «с фундуком и». */
const CONNECTORS = new Set(['и', 'с', 'со', 'в', 'во', 'на', 'из', 'для', 'по', 'без', 'от', 'к']);

/** The shown name has Kazakh in it: only such names are replaced. */
export const isKazakhName = (name: string) => KAZAKH.test(name);

/**
 * The Russian name for an item shown in Kazakh, or null when the card gives nothing better (no card name, it is
 * Kazakh too, nothing is left once tidied). itemName: the item's name as shown (cleaned from the receipt line).
 */
export function nameFromCard(itemName: string, cardName: string | null | undefined): string | null {
  if (!cardName || !isKazakhName(itemName)) return null;
  // a brand in quotes («АЛЬПЕН ГОЛЬД») stays a name after the capitals are lowered
  const quoted = [...cardName.matchAll(/[«"“]([^»"”]+)[»"”]/gu)].flatMap((m) => m[1].toLowerCase().split(/\s+/));
  let s = cardName
    .replace(/\p{L}+/gu, (w) => (/[а-яё]/iu.test(w) && /[a-z]/i.test(w) ? w.replace(/[a-zA-Z]/g, (ch) => LOOKALIKE[ch] ?? ch) : w))
    .replace(/\([^)]*\)/g, ' ') // «(ФУЗИЛЛИ)»: the same again
    .replace(/[«»"“”]/g, ' ');
  // the product's words end where its size or its packing starts; the rest is codes and repeats
  const cut = Math.min(...[s.search(SIZE), s.search(TAIL)].filter((i) => i > 0), s.length);
  s = s.slice(0, cut);
  // cashier-style abbreviations with a dot («пищ.», «йод.фасов.») and trailing commas say little
  s = s
    .split(/\s+/)
    .filter((w) => w && !/^\p{L}{1,5}\.(\p{L}+\.?)*$/u.test(w))
    .join(' ')
    .replace(/[\s,.;:-]+$/u, '');
  let { name } = cleanItemName(s);
  const words = name.replace(/\s+,/g, ',').split(/\s+/).slice(0, MAX_WORDS);
  while (words.length > 1 && CONNECTORS.has(words[words.length - 1].toLowerCase())) words.pop();
  name = words
    .map((w) => (quoted.includes(w.toLowerCase()) ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(' ')
    .replace(/[\s,.;:-]+$/u, '');
  if (name.length < 3 || isKazakhName(name)) return null;
  const size = itemName.match(/\d+(?:[.,]\d+)?\s(?:г|кг|мл|л|шт)(?=\s|$)/u)?.[0];
  return size ? `${name} ${size}` : name;
}
