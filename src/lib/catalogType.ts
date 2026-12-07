// The product type of a national catalog card: by its catalog category (ОКТРУ), its customs code
// (ТН ВЭД ЕАЭС), then the dictionary over its full name. Pure, tested on synthetic cards.

import { guessType, HEAD_SCORE, scoreType } from './autocat';
import type { ProductType } from './productTypes';

/** What the catalog tells about a product (src/lib/nkt.ts reads it from the site). */
export type CatalogCard = {
  name: string | null;
  /** ТН ВЭД ЕАЭС code, 10 digits */
  tnved: string | null;
  /** ОКТРУ category names from the top level down; "Без ОКТРУ" (none) is dropped */
  categories: string[];
};

// ТН ВЭД by the longest matching prefix (8, 6, 4 or 2 digits); the codes of 2026-12-04 checked against the
// ТН ВЭД ЕАЭС reference and real catalog cards (docs/CATEGORIES.md «Что проверено»). Codes too broad to tell a type
// (2106 "food preparations" holds both gum and protein bars) are left out: the name decides.
const TNVED: Record<string, ProductType> = {
  '0201': 'meat', '0202': 'meat', '0203': 'meat', '0204': 'meat', '0205': 'meat', '0206': 'meat', '0208': 'meat', '0209': 'meat',
  '0207': 'poultry',
  '0210': 'sausage',
  '0301': 'fish', '0302': 'fish', '0303': 'fish', '0304': 'fish', '0305': 'fish',
  '0306': 'seafood', '0307': 'seafood', '0308': 'seafood',
  '0401': 'milk', '0402': 'milk', '0403': 'fermented', '0404': 'fermented', '0405': 'butter', '0406': 'cheese',
  '0407': 'eggs', '0409': 'honey',
  '07': 'vegetables', '0713': 'legumes',
  '0801': 'nuts', '0802': 'nuts', '0813': 'dried_fruit', '080410': 'dried_fruit', '08': 'fruit',
  '0901': 'coffee', '0902': 'tea', '09': 'spices',
  '10': 'groats', '1101': 'flour', '1102': 'flour', '1103': 'groats', '1104': 'groats',
  '15': 'oil',
  '1601': 'sausage', '1602': 'canned_meat', '160210': 'baby_food', '1604': 'fish', '1605': 'seafood',
  '1701': 'sugar', '1704': 'candy', '170410': 'gum',
  '1806': 'chocolate',
  '190110': 'baby_food', '1902': 'pasta', '190220': 'semis', '1904': 'groats',
  '1905': 'bread', '190520': 'cookies', '190531': 'cookies', '190532': 'cookies',
  '20': 'canned', '2007': 'jam', '2008': 'canned', '200811': 'nuts', '200819': 'nuts',
  '2009': 'juice',
  '2101': 'coffee', '2103': 'sauces', '2104': 'canned', '2105': 'ice_cream',
  '2201': 'water', '2202': 'soft_drink', '2203': 'beer', '2204': 'wine', '2205': 'wine', '2206': 'wine', '2208': 'spirits',
  '2309': 'pet_food',
  '24': 'tobacco',
  '271012': 'fuel', '27101982': 'car_goods',
  '2501': 'spices',
  '3003': 'medicine', '3004': 'medicine', '3005': 'medicine', '3006': 'medicine',
  '3303': 'care', '3304': 'care', '3305': 'care', '3306': 'care', '3307': 'care', '3401': 'care',
  '3402': 'cleaning',
  '3923': 'bags', '3924': 'kitchenware',
  '4818': 'household_goods',
  // 9619 (diapers) also holds pads: diapers go by their name
  '4820': 'stationery', '9608': 'stationery', '9609': 'stationery',
  '8205': 'tools', '8467': 'tools',
  '4901': 'books',
  '61': 'clothes', '62': 'clothes', '64': 'shoes',
  '6911': 'kitchenware', '6912': 'kitchenware', '7013': 'kitchenware', '7323': 'kitchenware',
  '8211': 'kitchenware', '8215': 'kitchenware',
  '8506': 'household_goods', '8507': 'household_goods',
  '8471': 'electronics', '8504': 'electronics', '8510': 'electronics', '8516': 'electronics', '8517': 'electronics',
  '8518': 'electronics', '8523': 'electronics', '8544': 'electronics',
  '9401': 'furniture', '9403': 'furniture',
  '9004': 'accessories', '9102': 'accessories', '4202': 'accessories', '7113': 'accessories', '7117': 'accessories',
  '9503': 'toys',
};

/** The type of a ТН ВЭД code, by its longest known prefix. */
export function tnvedType(code: string | null | undefined): ProductType | null {
  const digits = (code ?? '').replace(/\D/g, '');
  // the catalog drops a leading zero now and then: "407210000" is 0407 21 000 0 (eggs)
  const full = digits.length === 9 ? `0${digits}` : digits;
  for (const len of [8, 6, 4, 2]) {
    const type = full.length >= len ? TNVED[full.slice(0, len)] : undefined;
    if (type) return type;
  }
  return null;
}

// ОКТРУ categories the dictionary would miss or misread
const CATEGORIES: Record<string, ProductType> = {
  'пакеты (одноразовые)': 'bags',
};

/** The type of a catalog card, or null when neither its category, its code nor its name tell. */
export function catalogType(card: CatalogCard): ProductType | null {
  // the two most specific levels, the deepest first: "Творог" beats "Кисломолочные продукты"; the top
  // ones are too broad ("Молоко/Масло/Сливки/Йогурты/Сыры/Яйца") and would mislead the dictionary
  for (const name of card.categories.slice(-2).reverse()) {
    const key = name.trim().toLowerCase();
    const type = CATEGORIES[key] ?? guessType(key);
    if (type) return asPackaged(type);
  }
  // a bakery or a café codes its pastry and dishes as it likes («Сосиска в тесте», «Эклер ванильный» —
  // 1806, chocolate, at a bakery 2026-11-17): a name whose head names prepared food wins over the code.
  // Only prepared food: elsewhere the code knows better («ФАСОЛЬ … Ж/Б» is canned, not dry beans)
  const named = card.name ? scoreType(card.name) : null;
  if (named && named.score >= HEAD_SCORE && (PREPARED.has(named.type) || SAID_PLAINLY.has(named.type))) return named.type;
  return asPackaged(tnvedType(card.tnved) ?? named?.type ?? null);
}

/** A catalog card is a packaged product: a «Капучино» that has one is a sachet, coffee to make at home. */
const asPackaged = (type: ProductType | null): ProductType | null => (type === 'coffee_drink' ? 'coffee' : type);

// what a name says outright and a seller's code gets wrong: «ПИВО ИРБИС» with the code of soft drinks,
// vodka with 2106 («food preparations»), «Бензин АИ-95» with a furniture code (catalog cards, 2026-12-04)
const SAID_PLAINLY = new Set<ProductType>(['beer', 'wine', 'spirits', 'fuel', 'baby_food', 'diapers', 'pet_food', 'sport_nutrition']);

const PREPARED = new Set<ProductType>(['bread', 'cakes', 'ready_meal', 'fast_food', 'semis']);
