// Product types: what a receipt item is ("milk", "juice", "canned meat"), apart from where it goes.
// Types are shared by everyone; the type → category link is a default here and the user's own after
// a correction (DECISIONS «Автокатегории: Нацкаталог и типы товара»). Keys are stable: they are stored
// on items and in rules (`type:<key>`), so rename only with a data migration.

/** type → the built-in category key it goes to by default */
export const PRODUCT_TYPES = {
  // food
  bread: 'food.bread',
  milk: 'food.dairy',
  fermented: 'food.dairy', // kefir, yogurt, ayran, ryazhenka
  cottage_cheese: 'food.dairy',
  sour_cream: 'food.dairy',
  cheese: 'food.dairy',
  butter: 'food.dairy',
  eggs: 'food.eggs',
  meat: 'food.meat',
  poultry: 'food.meat',
  sausage: 'food.meat',
  canned_meat: 'food.grocery',
  fish: 'food.fish',
  seafood: 'food.fish',
  groats: 'food.groats',
  pasta: 'food.groats',
  legumes: 'food.groats',
  vegetables: 'food.vegetables',
  fruit: 'food.fruit',
  nuts: 'food.nuts',
  dried_fruit: 'food.nuts',
  spices: 'food.spices',
  sauces: 'food.spices',
  oil: 'food.grocery',
  sugar: 'food.grocery',
  flour: 'food.grocery',
  honey: 'food.grocery',
  canned: 'food.grocery',
  tea: 'food.tea',
  coffee: 'food.drinks',
  water: 'food.drinks',
  juice: 'food.drinks',
  soft_drink: 'food.drinks', // sodas, lemonades, iced tea, kvass
  energy_drink: 'food.drinks',
  alcohol: 'food.drinks',
  chocolate: 'food.sweets',
  cookies: 'food.sweets',
  candy: 'food.sweets',
  gum: 'food.sweets',
  ice_cream: 'food.sweets',
  cakes: 'food.sweets',
  snacks: 'food.sweets',
  jam: 'food.sweets',
  protein: 'food.nosugar',
  semis: 'food.semis',
  ready_meal: 'cafe.ready',
  // home
  bags: 'household.bags',
  cleaning: 'household.chemicals',
  kitchenware: 'household.kitchen',
  household_goods: 'household.goods',
  furniture: 'household.furniture',
  // health
  medicine: 'health.medicine',
  care: 'health.care',
  // things
  clothes: 'things.clothes',
  shoes: 'things.shoes',
  electronics: 'things.electronics',
  device_repair: 'things.electronics',
  gear: 'things.gear',
  accessories: 'things.misc',
  // leisure and the rest
  books: 'fun.books',
  toys: 'gifts',
  tobacco: 'other',
} as const satisfies Record<string, string>;

export type ProductType = keyof typeof PRODUCT_TYPES;

export const isProductType = (key: string | null | undefined): key is ProductType => !!key && key in PRODUCT_TYPES;

/**
 * The type a text names, kept only when it belongs to the same section as the category the item is in:
 * an import's category comes from its own mapping, and a note like «кофе с Сашей» under Transport must
 * not show up as «Coffee» inside Transport. categoryKey: the item's built-in category key (null: own one).
 */
export function typeWithin(type: ProductType | null, categoryKey: string | null | undefined): ProductType | null {
  if (!type || !categoryKey) return null;
  return PRODUCT_TYPES[type].split('.')[0] === categoryKey.split('.')[0] ? type : null;
}

/** The default category key of a type. */
export const typeCategory = (type: ProductType | null | undefined): string | null => (type ? PRODUCT_TYPES[type] : null);
