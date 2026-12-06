// Downloads Indian biscuits, milk drinks and juices that carry a claim we check from Open Food Facts
// (open data, ODbL) into eval/real/off-packs.json. Run: npx tsx eval/real/fetch-off.ts
// Step 1 lists products through search.openfoodfacts.org (the older search API returns 503 under load);
// step 2 fetches each product that has a claim tag in full, because only the product API gives the parsed ingredient list.
import { writeFileSync } from 'node:fs';
import { CATEGORIES, LABEL_CLAIMS } from './audit-off';
import { getJson, sleep, trim } from './off-api';

const FIELDS = 'code,product_name,brands,labels_tags,ingredients,nutriments,serving_size';
const PRODUCT_DELAY_MS = 800; // the product API allows 100 requests a minute

// Step 1: list every product, keep those with a claim tag.
const wanted = new Map<string, string>(); // code -> Open Food Facts category
let scanned = 0;
for (const tag of Object.keys(CATEGORIES)) {
  for (let page = 1; ; page++) {
    const q = encodeURIComponent(`countries:"en:india" AND categories:"en:${tag}"`);
    const data = await getJson(`https://search.openfoodfacts.org/search?q=${q}&page_size=100&page=${page}&fields=code,labels`);
    for (const h of data.hits) {
      if (!wanted.has(h.code)) scanned++;
      if ((h.labels ?? []).some((l: string) => LABEL_CLAIMS[l]) && !wanted.has(h.code)) wanted.set(h.code, tag);
    }
    if (page >= data.page_count || data.hits.length === 0) break;
    await sleep(1000);
  }
  console.log(`${tag}: ${wanted.size} with a claim tag so far`);
}

// Step 2: fetch those products in full.
const products = [];
const failed: string[] = [];
for (const [code, tag] of wanted) {
  try {
    const data = await getJson(`https://world.openfoodfacts.org/api/v2/product/${code}?fields=${FIELDS}`);
    if (data.status === 1) products.push(trim({ ...data.product, code }, tag));
  } catch {
    failed.push(code);
  }
  await sleep(PRODUCT_DELAY_MS);
}
const out = { source: 'Open Food Facts (https://world.openfoodfacts.org), data under the Open Database License (ODbL)', fetched: new Date().toISOString(), scanned, failed, products };
writeFileSync(new URL('./off-packs.json', import.meta.url), JSON.stringify(out));
console.log(`scanned ${scanned}, saved ${products.length} with a claim tag, failed ${failed.length}`);
