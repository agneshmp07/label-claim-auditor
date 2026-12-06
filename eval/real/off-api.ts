// Shared helpers for reading Open Food Facts (open data, ODbL; photos CC BY-SA).
export const UA = 'LabelClaimAuditor/0.1 (portfolio test)';
const NUTRIENT_KEYS = ['energy-kcal_100g', 'proteins_100g', 'carbohydrates_100g', 'sugars_100g', 'added-sugars_100g', 'fat_100g', 'saturated-fat_100g', 'trans-fat_100g', 'cholesterol_100g', 'fiber_100g', 'sodium_100g'];

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function getJson(url: string): Promise<any> {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': UA } }).catch(() => null);
    if (res?.ok && (res.headers.get('content-type') ?? '').includes('json')) return res.json();
    if (attempt === 4) throw new Error(`HTTP ${res?.status ?? 'network error'} for ${url}`);
    await sleep(5000 * attempt);
  }
}

/** Keeps only what the converter reads, so saved files stay small. */
export function trim(p: any, offCategory: string) {
  const nutriments: Record<string, number> = {};
  for (const k of NUTRIENT_KEYS) if (typeof p.nutriments?.[k] === 'number') nutriments[k] = p.nutriments[k];
  const ing = (list: any[] | undefined): any[] | undefined =>
    list?.map((i) => ({ text: i.text, ...(typeof i.percent === 'number' ? { percent: i.percent } : {}), ...(i.ingredients ? { ingredients: ing(i.ingredients) } : {}) }));
  return { code: p.code, product_name: p.product_name, brands: p.brands, offCategory, labels_tags: p.labels_tags ?? [], ingredients: ing(p.ingredients) ?? [], nutriments, serving_size: p.serving_size };
}
