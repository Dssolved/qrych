// Rehearsal of an in-place upgrade on a copy of real data, before a build of the real QRych goes on the
// phone: a database at the backup's schema is filled with the backup, the newer migrations run over it,
// and counts and sums are compared before and after. The backup stays outside the repository.
// Usage: node scripts/rehearse-migrations.mjs <path to qrych-backup-….json>
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const file = process.argv[2];
if (!file) {
  console.error('Usage: node scripts/rehearse-migrations.mjs <backup.json>');
  process.exit(1);
}
const files = readdirSync('drizzle').filter((f) => f.endsWith('.sql')).sort();
const migrate = (db, from, to) => {
  for (const f of files) {
    const n = Number(f.slice(0, 4));
    if (n < from || n > to) continue;
    for (const s of readFileSync(`drizzle/${f}`, 'utf8').split('--> statement-breakpoint')) if (s.trim()) db.exec(s);
  }
};

const backup = JSON.parse(readFileSync(file, 'utf8'));
const db = new DatabaseSync(':memory:');
migrate(db, 0, backup.schema);

// Every table of the database is taken from the database itself, not from a list here: a table a
// new migration adds can't be skipped silently (an «all same» that never looked at it).
const userTables = () =>
  db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '__drizzle%' ORDER BY name")
    .all()
    .map((r) => r.name);
const snake = (s) => s.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());
const camel = (s) => s.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
// in the backup: tables under camelCase keys, plus the app fields and the settings (not tables)
const NOT_TABLES = new Set(['app', 'version', 'schema', 'exportedAt', 'settings']);

db.exec('PRAGMA foreign_keys = ON; PRAGMA defer_foreign_keys = ON; BEGIN');
// rows a migration seeded (built-in categories) give way to the backup's own
for (const t of userTables()) db.exec(`DELETE FROM ${t}`);
const loaded = new Set();
for (const table of userTables()) {
  const rows = backup[camel(table)];
  if (!Array.isArray(rows)) continue;
  loaded.add(camel(table));
  for (const row of rows) {
    const cols = Object.keys(row).filter((c) => row[c] !== undefined);
    const values = cols.map((c) => (typeof row[c] === 'boolean' ? +row[c] : row[c] !== null && typeof row[c] === 'object' ? JSON.stringify(row[c]) : row[c]));
    db.prepare(`INSERT INTO ${table} (${cols.map(snake).join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...values);
  }
}
db.exec('COMMIT');
// an empty list for a table the old schema did not have yet is fine; rows with nowhere to go are not
const unloaded = Object.keys(backup).filter((k) => !NOT_TABLES.has(k) && !loaded.has(k) && !(Array.isArray(backup[k]) && backup[k].length === 0));
if (unloaded.length) console.log(`NOT LOADED: the backup has ${unloaded.join(', ')}, the database at schema ${backup.schema} has no such table`);

const rowCounts = () => Object.fromEntries(userTables().map((t) => [t, db.prepare(`SELECT count(*) n FROM ${t}`).get().n]));

const fingerprint = () => ({
  operations: db.prepare('SELECT count(*) n, sum(total) s FROM transactions').get(),
  byKindSource: db.prepare('SELECT kind, source, count(*) n, sum(total) s FROM transactions GROUP BY 1, 2 ORDER BY 1, 2').all(),
  items: db.prepare('SELECT count(*) n, sum(sum) s FROM items').get(),
  byCategory: JSON.stringify(db.prepare('SELECT category_id c, count(*) n, sum(sum) s FROM items GROUP BY 1 ORDER BY 1').all()),
  categories: db.prepare('SELECT count(*) n, sum(fixed) fixed FROM categories').get(),
  notes: db.prepare('SELECT count(note) n FROM transactions').get(),
  pending: db.prepare("SELECT count(*) n FROM transactions WHERE status = 'pending'").get(),
  rules: db.prepare('SELECT count(*) n FROM category_rules').get(),
  merchants: db.prepare('SELECT count(*) n FROM merchants').get(),
});
const before = fingerprint();
const countsBefore = rowCounts();
db.exec('BEGIN');
migrate(db, backup.schema + 1, 9999);
db.exec('COMMIT');
const after = fingerprint();
const countsAfter = rowCounts();

const last = Number(files[files.length - 1].slice(0, 4));
console.log(`schema ${backup.schema} → ${last}`);
let changed = unloaded.length;
for (const key of Object.keys(before)) {
  const same = JSON.stringify(before[key]) === JSON.stringify(after[key]);
  if (!same) changed++;
  console.log(same ? 'same' : 'DIFF', key, same ? '' : `${JSON.stringify(before[key])} → ${JSON.stringify(after[key])}`);
}
// rows in every table: a table that lost rows or vanished is a DIFF; a new table is only reported
for (const t of [...new Set([...Object.keys(countsBefore), ...Object.keys(countsAfter)])].sort()) {
  if (!(t in countsAfter)) {
    changed++;
    console.log(`DIFF table ${t} is gone (had ${countsBefore[t]} rows)`);
  } else if (!(t in countsBefore)) {
    console.log(`new table ${t}: ${countsAfter[t]} rows`);
  } else if (countsBefore[t] !== countsAfter[t]) {
    changed++;
    console.log(`DIFF rows in ${t}: ${countsBefore[t]} → ${countsAfter[t]}`);
  } else {
    console.log(`same rows in ${t}: ${countsAfter[t]}`);
  }
}
const fk = db.prepare('PRAGMA foreign_key_check').all().length;
const integrity = db.prepare('PRAGMA integrity_check').get().integrity_check;
console.log(`foreign key errors: ${fk}, integrity: ${integrity}`);
console.log(`operations ${after.operations.n}, items ${after.items.n}, categories ${after.categories.n}`);
process.exit(changed || fk || integrity !== 'ok' ? 1 : 0);
