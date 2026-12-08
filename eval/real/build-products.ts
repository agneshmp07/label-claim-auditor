// Downloads every product sold in India from Open Food Facts (open data, ODbL) into data/products.json.gz,
// which the site searches and looks up locally instead of calling Open Food Facts each time.
// Run: npx tsx eval/real/build-products.ts   (about 10 minutes)
// Uses search.openfoodfacts.org (the older API answers 503 for full records). It returns at most 10,000 hits per query,
// so the barcodes are fetched in chunks by prefix, each under that cap.
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { categoryFromTags, trim } from '../../src/off';
import type { DbProduct } from '../../src/productDb';
import { getJson, sleep } from './off-api';

const FIELDS = 'code,product_name,brands,quantity,categories,labels,ingredients_text,nutriments,serving_size,image_front_small_url,completeness';
const CHUNKS = [...Array.from({ length: 10 }, (_, d) => `code:890${d}*`), 'NOT code:890*'];

/** "A (48%), B (Palm Oil), C" -> top-level items, each with the first percentage printed in it. */
export function splitIngredients(text: string): { text: string; percent?: number }[] {
  const items: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of text.replace(/^ingredients?\s*:?\s*/i, '')) {
    if ('([{'.includes(ch)) depth++;
    if (')]}'.includes(ch)) depth = Math.max(0, depth - 1);
    if ((ch === ',' || ch === ';') && depth === 0) {
      items.push(cur);
      cur = '';
    } else cur += ch;
  }
  items.push(cur);
  return items.map((s) => s.trim().replace(/\.$/, '')).filter(Boolean).map((s) => {
    const m = /(\d+(?:\.\d+)?)\s*%/.exec(s);
    return m ? { text: s, percent: Number(m[1]) } : { text: s };
  });
}

const products = new Map<string, DbProduct>();
for (const chunk of CHUNKS) {
  const q = encodeURIComponent(`countries:"en:india" AND ${chunk}`);
  for (let page = 1, pages = 1; page <= pages; page++) {
    const data = await getJson(`https://search.openfoodfacts.org/search?q=${q}&page_size=100&page=${page}&fields=${FIELDS}`);
    if (data.count >= 10_000) throw new Error(`${chunk} has ${data.count} hits, over the 10,000 cap: split it further.`);
    pages = data.page_count;
    for (const h of data.hits ?? []) {
      if (!h.code || !h.product_name) continue; // a record with no name can't be searched or shown
      const brand = [h.brands].flat().filter(Boolean).map((b: string) => String(b).replace(/^[a-z]{2}:/, ''))[0];
      const off = trim(
        { ...h, brands: brand, labels_tags: h.labels ?? [], ingredients: h.ingredients_text ? splitIngredients(h.ingredients_text) : [] },
        categoryFromTags(h.categories, h.product_name),
      );
      products.set(String(h.code), {
        ...off,
        quantity: typeof h.quantity === 'string' && h.quantity.trim() ? h.quantity.trim() : null,
        image: typeof h.image_front_small_url === 'string' ? h.image_front_small_url : null,
        completeness: typeof h.completeness === 'number' ? Math.round(h.completeness * 100) / 100 : 0,
      });
    }
    await sleep(800);
  }
  console.log(`${chunk}: ${products.size} products so far`);
}
mkdirSync('data', { recursive: true });
const gz = gzipSync(JSON.stringify([...products.values()]));
writeFileSync('data/products.json.gz', gz);
console.log(`${products.size} products, ${(gz.length / 1e6).toFixed(1)} MB compressed`);
