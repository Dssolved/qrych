// Keyword guesses of a product type, for receipt items the national catalog does not place (services,
// items without a code, no network) and for imports. Matched against the item's text, lowercased.
// The longest matching keyword wins; a "!" prefix marks a word that names what the product is
// (milk, juice) and beats any descriptor, so "Молоко шоколадное" is milk and "Сок яблочный" juice.
// The dictionary answers "what type", not "which category": the type's category comes from
// productTypes.ts or the user's rule (DECISIONS «Автокатегории: Нацкаталог и типы товара»).

import { type ProductType, typeCategory } from './productTypes';

const DICTIONARY: Partial<Record<ProductType, string[]>> = {
  bread: ['хлеб', 'батон', 'лаваш', 'багет', 'булк', 'булочк', 'лепешк', 'лепёшк', 'тандыр', 'бородинск', ' нан ', 'сухари ', 'хлебц',
    // pastry of bakeries and cafés: a dish, whatever its filling
    'ватрушк', 'пирожок', 'пирожк', 'пирог', 'расстега', 'беляш', 'слойк', 'кулебяк', 'хачапури', 'калач', 'бублик', 'бейгл',
    'чиабатт', 'фокачч', 'шұжық-нан', 'бәліш', 'бауырсақ', 'баурсак',
  ],
  milk: ['!молок', 'молоч', 'сүт', 'сливк'],
  fermented: ['!кефир', 'йогурт', 'ряженк', 'айран', 'катык', 'шубат', 'кумыс', 'простокваш', ' тан ', 'снежок', 'варенец'],
  cottage_cheese: ['творог', 'творож', 'сүзбе', 'сырок'],
  sour_cream: ['сметан', 'қаймақ'],
  cheese: ['сыр ', 'сыр.', 'ірімшік', 'курт', 'моцарел', 'пармезан', 'брынз'],
  butter: ['масло слив', 'сливочн', 'маргарин', 'спред'],
  eggs: ['яйц', 'яйко', 'жұмыртқа'],
  meat: ['говядин', 'говяж', 'свинин', 'баранин', 'конин', 'фарш', 'стейк', 'карбонад', 'печень говяж', 'вырезк', 'рёбр', 'ребр'],
  poultry: ['куриц', 'курин', 'курят', 'цыпл', 'бройлер', 'грудк', 'окорочк', 'голен', 'крыл', 'филе', 'индейк', 'тауық'],
  sausage: ['колбас', 'сосиск', 'сардельк', 'ветчин', 'бекон', 'буженин', 'балык', 'казы', 'шужук', 'сервелат'],
  // canned meat is a pantry item, not fresh meat: "Говядина тушёная" goes here
  canned_meat: ['!тушенк', '!тушен', '!тушён', 'паштет'],
  fish: ['рыб', 'лосос', 'семг', 'форел', 'сельд', 'скумбри', 'тунец', 'минтай', 'хек', 'треск', 'шпрот', 'сардин'],
  seafood: ['кревет', 'краб', 'кальмар', 'икра', 'мидии'],
  groats: ['греч', 'рис ', 'рис.', 'овсян', 'хлопь', 'пшен', 'булгур', 'крупа', 'перлов', 'манк', 'кускус', 'киноа', 'мюсли', 'гранол', 'күріш'],
  pasta: ['макарон', 'спагетти', 'вермишел', 'лапш', 'паста ', 'рожки', 'перья'],
  legumes: ['нут', 'фасол', 'чечевиц', 'горох', 'маш ', 'бұршақ'],
  vegetables: [
    'картоф', 'картош', 'морков', 'лук ', 'лук-', 'помидор', 'томат', 'огур', 'капуст', 'перец', 'свекл', 'свёкл',
    'чеснок', 'кабач', 'баклажан', 'зелень', 'укроп', 'петрушк', 'кинза', 'салат', 'редис', 'тыкв', 'гриб', 'шампиньон',
    'брокколи', 'кукуруз', 'шпинат',
    // Kazakh, for loose produce with no catalog code ("САРЫМСАҚ КГ" at Magnum)
    'сарымсақ', 'пияз', 'картоп', 'сәбіз', 'қияр', 'қызанақ', 'қырыққабат', 'қызылша', 'асқабақ', 'саңырауқұлақ',
  ],
  fruit: [
    'банан', 'яблок', 'груш', 'апельсин', 'мандарин', 'лимон', 'лайм', 'грейпфрут', 'виноград', 'киви', 'персик',
    'нектарин', 'абрикос', 'слив', 'гранат', 'хурм', 'ананас', 'манго', 'авокадо', 'ягод', 'клубник', 'малин',
    'черешн', 'вишн', 'арбуз', 'дын', 'помело',
    'алмұрт', 'шабдалы', 'жүзім', 'құлпынай', 'таңқурай', 'қауын', 'қарбыз',
  ],
  nuts: ['орех', 'миндал', 'фисташ', 'арахис', 'кешью', 'фундук', 'семечк', 'семена'],
  dried_fruit: ['изюм', 'курага', 'чернослив', 'финик', 'сухофрукт'],
  // "перец" alone stays a vegetable; ground and black pepper are longer keywords and win
  spices: [
    'соль', 'перец молот', 'перец черн', 'перец душист', 'смесь перц', 'приправ', 'специ', 'паприк', 'куркум', 'кориц',
    'лавров', 'зира', 'кумин', 'хмели', 'ванилин', 'разрыхлит', 'сода пищ', 'тұз',
  ],
  sauces: ['кетчуп', 'майонез', 'горчиц', 'соус', 'аджик', 'уксус', 'васаби'],
  oil: ['масло подсолн', 'подсолнечн', 'масло растит', 'растительн', 'масло олив', 'оливков'],
  sugar: ['сахар', 'рафинад', 'қант'],
  flour: ['мука', 'дрожж', 'крахмал', 'ұн '],
  honey: ['мед ', 'мед.', 'мёд'],
  canned: ['консерв', 'горошек', 'оливк', 'маслин', 'томатная паста', 'паста томат', 'кукуруза консерв'],
  tea: ['чай', 'tea', 'greenfield', 'lipton', 'пиала', 'piala', 'тess', 'tess', 'ахмад', 'ahmad', 'шай', 'сенча', 'улун', 'пуэр', 'матча', 'matcha', 'масала'],
  // coffee to make at home; a sachet «Капучино 3в1» is this too, not a café cup
  coffee: ['кофе', 'coffee', 'nescafe', 'какао', '!3в1', '!3 в 1', '!кофе раствор', '!кофейный напиток'],
  // a cup at a coffee shop; the catalog knows packaged coffee by its code, so with a catalog card this
  // reads as coffee (catalogType)
  coffee_drink: ['капучино', 'латте',
    'флэт уайт', 'флет уайт', 'flat white', 'раф ', 'раф-', 'американо', 'americano', 'эспрессо', 'espresso', 'макиато',
    'macchiato', 'мокко', 'мокка', 'mocha', 'глясе', 'фраппе', 'frappe', 'колд брю', 'cold brew', 'лунго', 'ристретто',
    'кортадо', 'cappuccino', 'latte',
  ],
  water: ['!вода', 'минерал', 'borjomi', 'боржоми'],
  // "соки": the catalog's category "Соки фруктовые восстановленные"
  juice: ['!сок ', '!сок.', '!соки', '!сокосодерж', '!нектар', '!морс', '!шырын'],
  // iced tea is a drink, not tea or fruit: "Чай холодный манго-ананас"
  soft_drink: [
    'кола', 'cola', 'pepsi', 'fanta', 'sprite', '!лимонад', '!компот', 'квас', 'газ.', '!напиток', '!чай холодн',
    '!холодный чай', 'fuse tea', 'ice tea', 'icetea',
  ],
  energy_drink: ['энергет', 'қуаттандырғыш', 'red bull', 'adrenaline', 'burn', 'flash up'],
  // ТН ВЭД and catalog cards checked 2026-12-04 (docs/CATEGORIES.md «Что проверено»)
  beer: ['!пиво', ' эль ', 'лагер', 'сыра '],
  wine: ['!вино ', '!вино.', 'вина ', 'шампанск', 'игрист', 'вермут', 'сидр', 'портвейн', 'мартини', 'просекко'],
  spirits: ['!водка', '!коньяк', 'виски', 'whisky', 'бренди', 'текил', 'ликер', ' ром ', ' джин ', 'арақ'],
  alcohol: ['алкогол', 'слабоалкогол'],
  chocolate: ['шоколад', 'батончик', 'батончиг', 'бат.', 'snickers', 'mars', 'twix', 'kitkat', 'kit kat', 'bounty', 'milky way', 'kinder', 'киндер'],
  cookies: ['!печенье', 'печень', 'вафл', 'пряник', 'крекер', 'галет'],
  candy: ['конфет', 'мармелад', 'зефир', 'халва', 'леденц', 'chupa', 'карамел', 'пастил'],
  gum: ['!жвач', '!жеват', '!dirol', '!orbit', '!eclipse'],
  ice_cream: ['мороженое', 'пломбир', 'эскимо'],
  cakes: ['торт', 'пирожн', 'круассан', 'кекс', 'рулет', 'чизкейк', 'эклер', 'синнабон', 'корзинк', 'лукошк', 'штрудел', 'маффин', 'капкейк', 'донат',
    'пончик', 'тирамису', 'медовик', 'брауни',
  ],
  snacks: ['чипс', 'сухарик', 'попкорн', 'кириешк'],
  jam: ['сгущ', 'варенье', 'джем', 'нутелл', 'nutella', 'повидл', 'топпинг'],
  protein: ['без сахар', 'протеинов', 'protein bar', 'bombbar', 'fitkit', 'fit kit', 'snaq'],
  // protein in a jar, creatine: «протеин » and «protein » with the space, so a «протеиновый батончик» stays a bar
  sport_nutrition: ['протеин ', 'protein ', 'креатин', 'creatine', 'гейнер', 'gainer', 'bcaa', 'изолят', 'сывороточн', 'whey', 'л-карнитин', 'l-carnitin', 'аминокисл'],
  semis: ['пельмен', 'вареник', 'манты', 'хинкал', 'наггетс', 'полуфабрикат', 'блинчик', 'чебурек', 'замороженн', 'зам.'],
  ready_meal: [
    'пюре', 'картоп езбе', 'котлет', 'котл.', 'плов', 'сэндвич', 'сендвич', 'sandwich',
    'ролл', 'суши', 'пицц', 'самса', 'лагман', 'бешбармак', 'готовые блюд', 'вторые блюд', 'первые блюд',
  ],
  // what fast-food places sell: «Еда вне дома › Фастфуд» (Воппер at Burger King, 2026-11-17)
  fast_food: ['шаурм', 'донер', 'бургер', 'воппер', 'whopper', 'burger', 'хот-дог', 'хот дог', 'hot dog', 'картофель фри', 'картошка фри', 'фри '],
  // the store's carrier bag; whole word only, so "чай 25 пакетиков" or "сок в пакете" stay where they belong;
  // "пакеті" is Kazakh ("Magnum пакеті ақылы лого" at Magnum), its "і" keeps "пакетиков" out
  bags: ['пакет ', 'пакет-', 'пакет.', 'пакет майка', 'пакет-майка', 'полиэтилен', 'сумка-пакет', 'пакеті'],
  cleaning: [
    'порошок', 'стирал', 'стирк', 'моющ', 'средство для', 'fairy', 'domestos', 'ariel', 'tide', 'persil', 'losk',
    'освежит', 'чистящ', 'отбелив', 'кондиционер для белья',
  ],
  kitchenware: [
    'фольг', 'пищевая пленк', 'пленка пищ', 'пергамент', 'рукав для запек', 'посуд', 'тарелк', 'кружк', 'чашк',
    'сковород', 'кастрюл', 'контейнер', 'ланч-бокс', 'доска раздел', 'шумовк', 'половник', 'венчик',
  ],
  household_goods: [
    'губк', 'салфетк', 'туалетн', 'бумажн', 'полотенц', 'батарейк', 'лампоч', 'мешки для мусора', 'пакеты для мусора',
    'зубочист', 'спички', 'свеч', 'удлинител', 'вентилятор',
  ],
  care: [
    'шампун', 'бальзам для волос', 'гель для душа', 'мыло', 'зубн', 'дезодорант', 'антиперсп', 'крем', 'бритв', 'лезви', 'скраб',
    'прокладк', 'тампон', 'ватн', 'лосьон', 'краска для волос', 'карандаш для', 'colgate', 'blend-a-med', 'nivea', 'dove', 'gillette',
  ],
  medicine: [
    'таблет', 'капсул', 'сироп', 'мазь', 'капли', 'ибупрофен', 'парацетамол', 'нурофен', 'цитрамон', 'аспирин',
    'витамин', 'анальгин', 'спрей назал', 'пластыр', 'бинт',
  ],
  clothes: ['футболк', 'носк', 'трусы', 'куртк', 'джинс', 'брюк', 'шорты', 'шапк', 'толстовк', 'худи', 'свитер', 'перчатк'],
  shoes: ['кроссовк', 'ботинк', 'туфл', 'сапог', 'тапк', 'тапочк', 'сланц', 'кеды'],
  electronics: [
    'кабель', 'зарядн', 'наушник', 'usb', 'power bank', 'powerbank', 'адаптер', 'флешк', 'карта памяти', 'монитор',
    'клавиатур', 'клава', 'мышь', 'мышк', 'кулер', 'машинка для стрижки', 'триммер',
  ],
  // repairs of phones and laptops: a service, but it is spent on the device
  device_repair: [
    'ремонт устройств', 'ремонте устройств', 'ремонт телефон', 'ремонт ноутбук', 'замена аккумулятор', 'замена экран',
    'замена дисплея', 'замена стекла',
  ],
  gear: [
    'велосипед', 'грипс', 'шлем', 'фляг', 'термос', 'фонар', 'звонок', 'держател', 'треккинг', 'палки', 'рюкзак',
    'упоры', 'ракетк', 'бутылк',
  ],
  accessories: ['часы', 'ремешок', 'ремешк', 'очки', 'зонт', 'чехол', 'четки'],
  books: ['!книга', '!книги'],
  toys: ['игрушк', 'конструктор'],
  tools: [
    'отвертк', 'шуруповерт', 'дрель', 'перфоратор', 'молоток', 'плоскогубц', 'пассатиж', 'рулетк', 'гаечн', 'ключ рожков',
    'саморез', 'шуруп', 'дюбел', 'гвозд', 'изолент', 'малярн', 'краска', 'шпател', 'шпаклев', 'валик', 'ножовк', 'стройматериал',
  ],
  // fuel at a filling station; «Бензин АИ-95» once came with a furniture code: the name wins (catalogType)
  fuel: ['!бензин', 'аи-92', 'аи-95', 'аи-98', 'аи-100', 'аи 92', 'аи 95', 'аи 98', 'аи92', 'аи95', 'аи98', 'дизел', 'дизтоплив', 'дт-', 'пропан'],
  car_goods: ['моторн', 'антифриз', 'тосол', 'омывател', 'незамерзайк', 'тормозная жидк', 'автошампун', 'стеклоочист', 'автомобильн'],
  // the "!" beats «пюре» (a dish) and the fruit it is made of
  baby_food: ['!детское пюре', '!пюре детск', '!детское питан', '!детская смес', '!смесь детск', '!смесь молочн', '!молочная смесь', '!каша детск', '!детская каш', 'нутрилон', 'nutrilon', 'малютка', 'агуша', 'фрутоняня', 'gerber', 'hipp', 'humana', 'semper'],
  diapers: ['!подгузн', 'pampers', 'huggies', 'merries', 'libero', 'пеленк'],
  pet_food: ['!корм ', '!корм.', 'whiskas', 'felix', 'pedigree', 'kitekat', 'friskies', 'purina', 'royal canin', 'sheba', 'chappi'],
  // «наполнитель» alone is also a pastry filling and a bumper part: only for a cat's tray
  pet_goods: ['наполнитель для', 'наполнитель д/', 'кошачий туалет', 'лоток для', 'когтеточк', 'ошейник', 'поводок', 'шлейк', 'игрушка для кош', 'игрушка для соб'],
  stationery: ['тетрад', 'ручка шарик', 'ручка гел', 'карандаш', 'ластик', 'маркер', 'текстовыдел', 'линейк', 'блокнот', 'скрепк', 'степлер', 'фломастер', 'пенал', 'дневник школ', 'клей-карандаш'],
  tobacco: ['сигарет', 'табак', 'heets', 'iqos'],
};

/** Bump when the dictionary or the type list changes: receipt items get their type again on the next start. */
export const DICTIONARY_VERSION = 15;

// What decides, strongest first (DECISIONS «Раскладка: пока без внешней модели»):
// 1. a dish form — «… в тесте» is pastry whatever is inside, «… по-тайски» a dish;
// 2. a word in the head of the name, before its filling: in «Ватрушка с творогом» the filling starts at
//    «с», so it is pastry, not cottage cheese; a Kazakh name puts the filling first («тұзды карамель
//    қосылған синнабон», «сүтті шоколад»), up to «қосылған» or in a «with X» adjective;
// 3. in the head, a flavour adjective gives way to the noun: «Шоколадный эклер» is an éclair;
// 4. inside each piece, the "!" words, then the longest keyword.
/** The score of a word in the head of a name: what the item is, not its filling or flavour. */
export const HEAD_SCORE = 1000;
const HEAD = HEAD_SCORE;
const ADJECTIVE = 500;
const STRONG_BONUS = 100;
// «в тесте» beats everything; «по-…ски» only a name with no known noun in its head («Мясо по-тайски»):
// «Сметана по-деревенски» stays sour cream
const DISH_FORMS: [RegExp, ProductType, number][] = [
  [/ в тесте(?= |$)/, 'bread', 5000],
  [/ по[- ][а-я]+ск(и|ому)(?= |$)/, 'ready_meal', HEAD + 3],
];
// flavour adjectives: what an item tastes of, not what it is
const FLAVOUR = /^(?:шоколад|ванил|карамел|творож|мясн|ягодн|фруктов|клубнич|яблоч|апельсин|банан|вишнев|лимон|медов|орехов|курин|сырн|малин|черничн|кокос|мятн)[а-я]*(?:ый|ий|ой|ая|яя|ое|ее|ые|ие|ого|ую)$/;
const ENTRIES = Object.entries(DICTIONARY).flatMap(([type, words]) =>
  words.map((w) => {
    const strong = w.startsWith('!');
    const word = (strong ? w.slice(1) : w).replace(/ё/g, 'е');
    return { word, type: type as ProductType, score: word.length + (strong ? STRONG_BONUS : 0) };
  }),
);

// a name is parts — «Казахское - Русское - БРЕНД» at Small, «Шұжық-нан (Сосиска в тесте)» — and each has
// its own head; the filling of a Russian part starts at its first preposition
const PARTS = /\s[-–—]\s|[(),;]/;
const FILLING = / (?:с|со|в|во|из|на|по|под) /;
// Kazakh: «… қосылған X» (X with … added) and «with X» adjectives seen on receipts
const KZ_ADDED = /^(.*?)(?:^| )(?:қосылған|қос-н)\s/;
const KZ_WITH = /(?:^| )(?:сүтті|шоколадты|ванильді|карамельді|етті|ірімшікті|жемісті|жидекті|тауықты|сарымсақты|қаймақты|балды|жаңғақты|кокосты|бананды|құлпынайлы|таңқурайлы|алмалы|өрікті|мейізді|тұзды)(?= |$)/g;

/** A part of a name as pieces, the surest first: its head, the head's flavour adjectives, its filling. */
function split(part: string): [piece: string, bonus: number][] {
  let head: string;
  let filling: string;
  const added = part.match(KZ_ADDED);
  if (added) {
    head = part.slice(added[0].length);
    filling = added[1];
  } else {
    const withWords = part.match(KZ_WITH);
    const rest = withWords ? part.replace(KZ_WITH, ' ') : part;
    const at = ` ${rest}`.search(FILLING);
    head = at < 0 ? rest : rest.slice(0, at);
    filling = (at < 0 ? '' : rest.slice(at)) + (withWords ? ` ${withWords.join(' ')}` : '');
  }
  const words = head.split(' ');
  const nouns = words.filter((w) => !FLAVOUR.test(w)).join(' ');
  const flavours = words.filter((w) => FLAVOUR.test(w)).join(' ');
  return [
    [nouns, HEAD],
    [flavours, ADJECTIVE],
    [filling, 0],
  ];
}

/** The product type a text names and how sure the dictionary is (higher wins), or null if nothing matches. */
export function scoreType(text: string): { type: ProductType; score: number } | null {
  // trailing space lets short stems like "рис " match only whole words at the end of a name too
  const name = text.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
  let best: { type: ProductType; score: number } | null = null;
  for (const [form, type, score] of DISH_FORMS) if (score > (best?.score ?? 0) && form.test(` ${name} `)) best = { type, score };
  for (const part of name.split(PARTS)) {
    for (const [text, bonus] of split(part.trim())) {
      const piece = ` ${text.trim()} `;
      if (!piece.trim()) continue;
      for (const e of ENTRIES) {
        const score = e.score + bonus;
        if (score > (best?.score ?? 0) && piece.includes(e.word)) best = { type: e.type, score };
      }
    }
  }
  return best;
}

/** The product type a text names, or null if nothing matches. */
export const guessType = (text: string): ProductType | null => scoreType(text)?.type ?? null;

/** The built-in category key of the type a text names, or null: for imports, which have no catalog. */
export const guessCategoryKey = (text: string): string | null => typeCategory(guessType(text));
