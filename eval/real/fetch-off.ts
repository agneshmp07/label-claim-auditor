// Downloads Indian biscuits, milk drinks and juices that carry a claim we check from Open Food Facts
// (open data, ODbL) into eval/real/off-packs.json. Run: npx tsx eval/real/fetch-off.ts
// Step 1 lists products through search.openfoodfacts.org (the older search API returns 503 under load);
// step 2 fetches each product that has a claim tag in full, because only the product API gives the parsed ingredient list.
import { writeFileSync } from 'node:fs';
import { CATEGORIES, LABEL_CLAIMS } from './audit-off';

const UA = 'LabelClaimAuditor/0.1 (portfolio test)';
const FIELDS = 'code,product_name,brands,labels_tags,ingredients,nutriments,serving_size';
const NUTRIENT_KEYS = ['energy-kcal_100g', 'proteins_100g', 'carbohydrates_100g', 'sugars_100g', 'added-sugars_100g', 'fat_100g', 'saturated-fat_100g', 'trans-fat_100g', 'cholesterol_100g', 'fiber_100g', 'sodium_100g'];
const PRODUCT_DELAY_MS = 800; // the product API allows 100 requests a minute

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJson(url: string): Promise<any> {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': UA } }).catch(() => null);
    if (res?.ok && (res.headers.get('content-type') ?? '').includes('json')) return res.json();
    if (attempt === 4) throw new Error(`HTTP ${res?.status ?? 'network error'} for ${url}`);
    await sleep(5000 * attempt);
  }
}

// Keeps only what the converter reads, so the file stays small.
function trim(p: any, offCategory: string) {
  const nutriments: Record<string, number> = {};
  for (const k of NUTRIENT_KEYS) if (typeof p.nutriments?.[k] === 'number') nutriments[k] = p.nutriments[k];
  const ing = (list: any[] | undefined): any[] | undefined =>
    list?.map((i) => ({ text: i.text, ...(typeof i.percent === 'number' ? { percent: i.percent } : {}), ...(i.ingredients ? { ingredients: ing(i.ingredients) } : {}) }));
  return { code: p.code, product_name: p.product_name, brands: p.brands, offCategory, labels_tags: p.labels_tags ?? [], ingredients: ing(p.ingredients) ?? [], nutriments, serving_size: p.serving_size };
}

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
