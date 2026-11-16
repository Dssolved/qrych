// Measurement of the automatic placement of receipt items on a copy of real data (DECISIONS «Раскладка:
// пока без внешней модели»): what the catalog, the dictionary and the rules would say for each receipt
// item, against what the person picked by hand. Runs the app's own code (src/lib/itemGuess.ts), so a
// change to the dictionary shows up here as numbers. Prints to the console only; the backup stays
// outside the repository and nothing is written.
// Usage: node scripts/eval-autocat.mjs <path to qrych-backup-….json> [--all] [--store <name>]
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';

// src/lib imports its neighbours without an extension, as Metro does; Node needs ".ts"
registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (e) {
      if (specifier.startsWith('.')) return next(`${specifier}.ts`, context);
      throw e;
    }
  },
  // the files are ES modules in TypeScript; saying so spares Node a guess and its warning
  load(url, context, next) {
    return next(url, url.endsWith('.ts') ? { ...context, format: 'module-typescript' } : context);
  },
});

const file = process.argv[2];
const showAll = process.argv.includes('--all');
// --store <part of the name>: every item of the matching stores, right or wrong
const storeFilter = process.argv.includes('--store') ? process.argv[process.argv.indexOf('--store') + 1].toLowerCase() : null;
if (!file) {
  console.error('Usage: node scripts/eval-autocat.mjs <backup.json> [--all] [--store <name>]');
  process.exit(1);
}

const { addOnGuess, buildGuessContext, guessItem, isAddOn, productRuleKeys } = await import('../src/lib/itemGuess.ts');
const { catalogType } = await import('../src/lib/catalogType.ts');
const { cleanItemName } = await import('../src/lib/itemName.ts');
const { DICTIONARY_VERSION } = await import('../src/lib/autocat.ts');
const { ru } = await import('../src/i18n/ru.ts');

const backup = JSON.parse(readFileSync(file, 'utf8'));
const categories = backup.categories ?? [];
const rules = backup.categoryRules ?? [];
const merchants = new Map((backup.merchants ?? []).map((m) => [m.bin, m.name]));
const txById = new Map((backup.transactions ?? []).map((t) => [t.id, t]));
const catById = new Map(categories.map((c) => [c.id, c]));

// JSON columns come as arrays from the app and as text from older backups
const jsonList = (v) => (Array.isArray(v) ? v : typeof v === 'string' ? JSON.parse(v) : []);
// the catalog cards are typed again by today's code: a dictionary change moves catalog types too
const products = (backup.products ?? []).map((p) =>
  p.status === 'found' ? { ...p, type: catalogType({ name: p.name, tnved: p.tnved, categories: jsonList(p.categories) }) } : p,
);

const catName = (id) => {
  if (id == null) return '—';
  const c = catById.get(id);
  if (!c) return `#${id}`;
  const own = c.key && !c.renamed ? (ru.cat[c.key.replace('.', '/')] ?? c.name) : c.name;
  const parent = c.parentId != null ? catById.get(c.parentId) : null;
  return parent ? `${catName(parent.id)} › ${own}` : own;
};
const sectionOf = (id) => {
  const c = id != null ? catById.get(id) : null;
  return c ? (c.parentId ?? c.id) : null;
};
const storeOf = (tx) => (tx.storeBin && merchants.get(tx.storeBin)) || tx.storeName || tx.storeBin || '—';

// Two contexts per store, both blind to types picked by hand. «С правилами» keeps the person's rules and
// what they teach «похожим», but each item is guessed as if it were seen for the first time: its own
// product rules (`ntin:`, `name:`) are the answer and are set aside while it is guessed. «Только
// автоматика» is what a new person gets: catalog and dictionary.
const MODES = {
  rules: { label: 'с правилами и похожими (каждая позиция — как впервые)', rules },
  bare: { label: 'только автоматика (каталог и словарь)', rules: [] },
};
const autoProducts = products.filter((p) => p.status === 'found');
// every receipt line: those with a product rule teach «похожие», as in the app
const taughtLines = (backup.items ?? [])
  .filter((i) => txById.get(i.transactionId)?.source === 'qr')
  .map((i) => ({ ntin: i.ntin ?? null, nameRaw: i.nameRaw ?? i.name }));
const contexts = new Map();
const guess = (mode, tx, item) => {
  const k = `${mode}|${tx.storeBin}`;
  if (!contexts.has(k)) contexts.set(k, buildGuessContext({ categories, rules: MODES[mode].rules, products: autoProducts, storeBin: tx.storeBin ?? null, taughtLines }));
  const ctx = contexts.get(k);
  const line = { ntin: item.ntin ?? null, nameRaw: item.nameRaw ?? item.name };
  const own = productRuleKeys(line).filter((key) => ctx.rules.has(key)).map((key) => [key, ctx.rules.get(key)]);
  for (const [key] of own) ctx.rules.delete(key);
  try {
    return guessItem(ctx, line);
  } finally {
    for (const [key, id] of own) ctx.rules.set(key, id);
  }
};

const ruleByKey = new Map(rules.map((r) => [r.key, r.categoryId]));
// the answer: picked for this item by hand, or the product's rule learned from such a pick
const answerOf = (item) => {
  if (item.categorySource === 'user' && item.categoryId != null) return item.categoryId;
  for (const key of productRuleKeys({ ntin: item.ntin ?? null, nameRaw: item.nameRaw ?? item.name })) {
    const id = ruleByKey.get(key);
    if (id != null) return id;
  }
  return null;
};

const receiptItems = (backup.items ?? [])
  .map((item) => ({ item, tx: txById.get(item.transactionId) }))
  .filter(({ tx }) => tx && tx.source === 'qr')
  // in receipt order: an add-on line («-Без сиропа») follows the line above it, as in the app
  .sort((a, b) => a.item.transactionId - b.item.transactionId || (a.item.position ?? 0) - (b.item.position ?? 0));

const pct = (n, of) => (of ? `${((100 * n) / of).toFixed(0)}%` : '—');
const line = (label, n, of) => console.log(`  ${label.padEnd(34)} ${String(n).padStart(5)}  ${pct(n, of).padStart(4)}`);

console.log(`Словарь v${DICTIONARY_VERSION}. Позиций в чеках: ${receiptItems.length}, из них размечено руками: ${receiptItems.filter(({ item }) => answerOf(item) != null).length}`);

const report = {};
for (const mode of Object.keys(MODES)) {
  const sources = { catalog: 0, dict: 0, similar: 0, store: 0, rule: 0, none: 0 };
  const verdicts = { exact: 0, section: 0, wrong: 0, none: 0 };
  const byStore = new Map();
  const misses = new Map();
  let above = null;
  for (const { item, tx } of receiptItems) {
    const raw = item.nameRaw ?? item.name;
    const g = isAddOn(raw) && above?.tx === tx.id ? addOnGuess(above.g) : guess(mode, tx, item);
    above = { tx: tx.id, g };
    sources[g.categorySource ?? 'none']++;
    const answer = answerOf(item);
    const store = storeOf(tx);
    const s = byStore.get(store) ?? { items: 0, answered: 0, wrong: 0, none: 0 };
    s.items++;
    if (g.categoryId == null) s.none++;
    let verdict = null;
    if (answer != null) {
      s.answered++;
      // an answer that is a whole section («Продукты» from the old «всё в одну категорию») takes any of its categories
      const inside = catById.get(answer)?.parentId == null && sectionOf(g.categoryId) === answer;
      verdict = g.categoryId == null ? 'none' : g.categoryId === answer || inside ? 'exact' : sectionOf(g.categoryId) === sectionOf(answer) ? 'section' : 'wrong';
      verdicts[verdict]++;
      if (verdict === 'wrong' || verdict === 'section') s.wrong++;
    }
    byStore.set(store, s);
    // misses: another category than the answer, or nothing guessed (answered or not); «≈» marks a
    // miss inside the same section — «Ватрушка» in Dairy instead of Bread is still a miss
    if (verdict === 'wrong' || verdict === 'section' || g.categoryId == null) {
      const raw = item.nameRaw ?? item.name;
      const key = `${store}|${raw}`;
      const m = misses.get(key) ?? {
        n: 0,
        store,
        raw,
        name: cleanItemName(raw).name,
        ntin: item.ntin,
        type: g.type,
        guessed: catName(g.categoryId),
        answer: answer != null ? catName(answer) : catName(item.categoryId),
        answered: answer != null,
        near: verdict === 'section',
      };
      m.n++;
      misses.set(key, m);
    }
  }
  report[mode] = { sources, verdicts, byStore, misses };
}

for (const [mode, { sources, verdicts }] of Object.entries(report)) {
  const total = receiptItems.length;
  const answered = Object.values(verdicts).reduce((a, b) => a + b, 0);
  console.log(`\n${MODES[mode].label}`);
  console.log(' откуда категория (все позиции):');
  line('Нацкаталог', sources.catalog, total);
  line('словарь', sources.dict, total);
  line('похожие из истории', sources.similar, total);
  line('правило магазина', sources.store, total);
  line('правило типа', sources.rule, total);
  line('без категории', sources.none, total);
  console.log(` против разметки руками (${answered}):`);
  line('та же категория', verdicts.exact, answered);
  line('тот же раздел, другая категория', verdicts.section, answered);
  line('другой раздел', verdicts.wrong, answered);
  line('без категории', verdicts.none, answered);
}

const { byStore, misses } = report.rules;
console.log('\nПо магазинам (с правилами): позиций · размечено · не та категория · без категории');
for (const [store, s] of [...byStore].sort((a, b) => b[1].wrong + b[1].none - (a[1].wrong + a[1].none)).slice(0, showAll ? undefined : 20)) {
  console.log(`  ${store.slice(0, 40).padEnd(40)} ${String(s.items).padStart(4)} ${String(s.answered).padStart(4)} ${String(s.wrong).padStart(4)} ${String(s.none).padStart(4)}`);
}

const list = [...misses.values()].sort((a, b) => Number(b.answered) - Number(a.answered) || Number(a.near) - Number(b.near) || b.n - a.n);
console.log(`\nПромахи (с правилами), ${list.length} названий${showAll ? '' : ', первые 80 — все: --all'}:`);
console.log('  ×n  магазин | строка чека → тип → угадано ⇒ правильно (≈ — тот же раздел, ◦ — руками не размечено)');
for (const m of list.slice(0, showAll ? undefined : 80)) {
  console.log(
    `${m.near ? '≈' : ' '} ×${m.n} ${m.store.slice(0, 20)} | ${m.raw}${m.ntin ? ' [NTIN]' : ''} → ${m.type ?? '?'} → ${m.guessed} ⇒ ${m.answered ? m.answer : `◦ ${m.answer}`}`,
  );
}

if (storeFilter) {
  console.log(`
Все позиции магазинов «${storeFilter}» (с правилами): строка → тип → угадано ⇒ размечено`);
  for (const { item, tx } of receiptItems) {
    if (!storeOf(tx).toLowerCase().includes(storeFilter)) continue;
    const g = guess('rules', tx, item);
    const answer = answerOf(item);
    console.log(`  ${storeOf(tx).slice(0, 20)} | ${item.nameRaw ?? item.name}${item.ntin ? ' [NTIN]' : ''} → ${g.type ?? '?'} → ${catName(g.categoryId)}${answer != null ? ` ⇒ ${catName(answer)}` : ''}`);
  }
}
