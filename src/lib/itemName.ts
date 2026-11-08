// Readable item names from receipt lines. Pure, tested on synthetic names.
// Receipts come in different shapes: Small gives "Kazakh name - short Russian name - BRAND", Magnum a
// barcode, capitals and Kazakh words ("4870000000000 BRAND СҮТІ 2,5% 1Л ТТ/Б"), Astore capitals and a
// unit tail ("ЧАЙ ... 1Л ПЭТ (шт)"). The raw line stays in items.name_raw: rules and the dictionary
// read it, and the receipt screen shows it on tap (DECISIONS «Названия позиций из чека»).

/** Bump when the rules change: saved receipt items get their names again from name_raw on the next start. */
export const ITEM_NAME_VERSION = 1;

/** "Kazakh name - Short russian name - BRAND" */
export function splitItemName(raw: string): { name: string; brand: string | null } {
  const parts = raw.split(' - ');
  if (parts.length >= 3) {
    const brand = parts.pop()!.trim();
    const name = parts.pop()!.trim();
    // a brand with no letter ("." on loose vegetables) is no brand
    return { name: name || raw.trim(), brand: /\p{L}/u.test(brand) ? brand : null };
  }
  return { name: raw.trim(), brand: null };
}

// what the product is: moved to the front, words before it are the brand ("MILEO СҮТІ" → "Молоко Mileo")
const HEADS: Record<string, string> = {
  сүт: 'молоко', сүті: 'молоко', сүтті: 'молоко',
  сүзбе: 'творог', сүзбесі: 'творог',
  шырын: 'сок', шырыны: 'сок',
  ірімшік: 'сыр', ірімшігі: 'сыр',
  қаймақ: 'сметана', қаймағы: 'сметана',
  нан: 'хлеб', наны: 'хлеб',
  жұмыртқа: 'яйцо', жұмыртқасы: 'яйцо',
  су: 'вода', суы: 'вода',
  шай: 'чай', шайы: 'чай',
  қант: 'сахар', ұн: 'мука', күріш: 'рис', тұз: 'соль',
  печеньесі: 'печенье',
  // Russian heads are not translated, only put first
  молоко: 'молоко', кефир: 'кефир', творог: 'творог', сметана: 'сметана', сыр: 'сыр', йогурт: 'йогурт',
  сок: 'сок', нектар: 'нектар', вода: 'вода', чай: 'чай', кофе: 'кофе', хлеб: 'хлеб', батон: 'батон', печенье: 'печенье',
};
// flavors and kinds: translated in place, two in a row are joined ("алма қарақат" → "яблоко-смородина")
const FLAVORS: Record<string, string> = {
  алма: 'яблоко', қарақат: 'смородина', шие: 'вишня', жүзім: 'виноград', апельсин: 'апельсин', өрік: 'абрикос',
  құлпынай: 'клубника', таңқурай: 'малина', алмұрт: 'груша', банан: 'банан', шабдалы: 'персик',
  тауық: 'курица', сиыр: 'говядина', қой: 'баранина', жылқы: 'конина',
  пияз: 'лук', картоп: 'картофель', сәбіз: 'морковь', қияр: 'огурец', қызанақ: 'помидор',
};
// cashier abbreviations, matched at the start of a word, case-insensitive
const ABBREVIATIONS: [RegExp, string][] = [
  [/(^|\s)жев\.\s*рез\.?(?=\s|$)/giu, '$1жевательная резинка'],
  [/(^|\s)печ\.\s*/giu, '$1печенье '],
  [/(^|\s)припр\.?(?=\s|$)/giu, '$1приправа'],
  [/(^|\s)в\/с(?=\s|$)/giu, '$1высший сорт'],
  [/(^|\s)[сc]-1(?=\s|$)/giu, '$1С1'],
];
// packaging and container marks: say nothing about the product
const PACKAGING = new Set(['пэт', 'тт/б', 'т/б', 'tga', 'ж/б', 'ст/б', 'с/б', 'м/у', 'пл/б', 'д/п', 'пэт.']);
const UNITS: Record<string, string> = { гр: 'г', г: 'г', кг: 'кг', мл: 'мл', л: 'л', шт: 'шт', ш: 'шт' };

const isUpper = (w: string) => /\p{L}/u.test(w) && w === w.toUpperCase();
const isLatin = (w: string) => /^[a-z0-9'&.\-]+$/i.test(w) && /[a-z]/i.test(w);
const capitalize = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
const titleCase = (w: string) => w.split('-').map((p) => capitalize(p.toLowerCase())).join('-');

/** A readable name and the brand, from a raw receipt line. */
export function cleanItemName(raw: string): { name: string; brand: string | null } {
  const split = splitItemName(raw);
  let s = split.name;
  // capitals are read as a cashier's caps lock, unless the name was mixed case to begin with
  const lettered = s.split(/\s+/).filter((w) => /\p{L}/u.test(w));
  const shouting = lettered.filter(isUpper).length > lettered.length / 2;
  s = s.replace(/^\d{8,14}\s+/, ''); // a barcode in front
  s = s.replace(/\s*\((?:шт|кг|г|л|уп|упак)\.?\)\s*$/iu, ''); // "(шт)" at the end
  s = s.replace(/\s+\d+(?:\*\d+){2,}/g, ''); // bag sizes "380*2*80*600*17"
  for (const [re, to] of ABBREVIATIONS) s = s.replace(re, to);
  s = s.replace(/%(?=\d)/g, '% '); // "5%200гр"
  s = s.replace(/(\d)(?=сорт)/giu, '$1 ');
  s = s.replace(/(\d+(?:[.,]\d+)?)\s*(гр|кг|мл|шт|г|л|ш)\.?(?=\s|$|[^\p{L}])/giu, (_, n: string, u: string) => `${n} ${UNITS[u.toLowerCase()]}`);

  const words = s.split(/\s+/).filter((w) => w && !PACKAGING.has(w.toLowerCase()));

  type Word = { text: string; head?: boolean; flavor?: boolean };
  const out: Word[] = words.map((w) => {
    const low = w.toLowerCase();
    if (HEADS[low]) return { text: HEADS[low], head: true };
    if (FLAVORS[low]) return { text: FLAVORS[low], flavor: true };
    if (shouting) return { text: isLatin(w) ? titleCase(w) : low };
    return { text: w };
  });

  // the brand from the receipt, when it is in the name, is written as a name ("выгодно" → "Выгодно")
  if (split.brand) {
    const b = split.brand.toLowerCase();
    for (const w of out) if (w.text.toLowerCase() === b) w.text = isLatin(w.text) ? titleCase(w.text) : capitalize(w.text.toLowerCase());
  }

  // join neighbouring flavors with a hyphen
  const joined: Word[] = [];
  for (const w of out) {
    const prev = joined[joined.length - 1];
    if (w.flavor && prev?.flavor) prev.text = `${prev.text}-${w.text}`;
    else joined.push({ ...w });
  }

  // the first head word goes in front; what stood before it is the brand
  const h = joined.findIndex((w) => w.head);
  if (h > 0) {
    const brand = joined.slice(0, h).map((w) => (shouting && !w.flavor ? w.text.split(' ').map(titleCase).join(' ') : w.text));
    const head = joined[h];
    joined.splice(0, h + 1, head, ...brand.map((text) => ({ text })));
  }

  const name = capitalize(
    joined
      .map((w) => w.text)
      .join(' ')
      .replace(/\s+/g, ' ')
      .replace(/[\s,.;:-]+$/, '')
      .trim(),
  );
  return { name: name || split.name, brand: split.brand };
}
