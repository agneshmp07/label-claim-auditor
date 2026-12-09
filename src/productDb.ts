// Our own copy of Open Food Facts' Indian products (data/products.json.gz, built by eval/real/build-products.ts),
// so search and barcode lookup don't call Open Food Facts each time. Products added since the copy fall back to the live API.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { categoryStatus } from './config.js';
import type { Off } from './off.js';

export type DbProduct = Off & { quantity: string | null; image: string | null; completeness: number };

interface Db {
  byCode: Map<string, DbProduct>;
  /** Lower-case name and brand, accents and punctuation removed, for word matching. */
  text: string[];
  list: DbProduct[];
}

const plain = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function build(products: DbProduct[]): Db {
  const list = [...products].sort((a, b) => b.completeness - a.completeness);
  return { list, byCode: new Map(list.map((p) => [p.code, p])), text: list.map((p) => plain(`${p.product_name ?? ''} ${p.brands ?? ''}`)) };
}

let db: Db | null | undefined;
/** Loaded once per server instance. shortcut: whole file in memory (tens of MB); move to a database if it outgrows that. */
export function loadDb(path = join(process.cwd(), 'data', 'products.json.gz')): Db | null {
  if (db !== undefined) return db;
  if (!existsSync(path)) return (db = null);
  return (db = build(JSON.parse(gunzipSync(readFileSync(path)).toString('utf8')) as DbProduct[]));
}

/** For tests: use this list instead of the file. */
export function setDb(list: DbProduct[] | null) {
  db = list && build(list);
}

export function findProduct(code: string): DbProduct | null {
  return loadDb()?.byCode.get(code) ?? null;
}

/**
 * Products whose name or brand contains every word typed (as a word start). Products of a category the site
 * checks come first ("maggi" lists the noodles before the ketchup), then the fullest records.
 */
export function searchDb(query: string, limit = 40): DbProduct[] {
  const d = loadDb();
  const words = plain(query).split(' ').filter(Boolean);
  if (!d || words.length === 0) return [];
  const tests = words.map((w) => new RegExp(`(^| )${w}`));
  const checked = new Map<string, boolean>();
  const isChecked = (c: string) => checked.get(c) ?? checked.set(c, categoryStatus(c) === 'demo').get(c)!;
  const known: DbProduct[] = [];
  const other: DbProduct[] = [];
  for (let i = 0; i < d.list.length && known.length < limit; i++) {
    if (tests.every((t) => t.test(d.text[i]!))) (isChecked(d.list[i]!.offCategory) ? known : other).push(d.list[i]!);
  }
  return [...known, ...other].slice(0, limit);
}
