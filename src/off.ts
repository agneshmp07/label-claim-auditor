// Open Food Facts (open data, ODbL; photos CC BY-SA): product search, and its records turned into a pack the rules read.
// The data is typed in by volunteers, so a result from it describes the record, not necessarily the pack in a shopper's hand.
import { ExtractedPack } from './schema.js';

export const UA = 'Unpackt/0.1 (portfolio test)';

// Open Food Facts category tag -> our category (the eval fetches these four by tag).
export const CATEGORIES: Record<string, string> = { biscuits: 'biscuits', 'flavoured-milks': 'dairy_drinks', 'dairy-drinks': 'dairy_drinks', 'fruit-juices': 'juices' };
// Search results carry any tags: these also map to enabled categories. The most specific tag is last in a product's list.
const SEARCH_CATEGORIES: Record<string, string> = { ...CATEGORIES, chips: 'chips', crisps: 'chips', 'potato-crisps': 'chips', 'protein-powders': 'protein_powders',
  // Savoury snacks that are not chips (a chips tag comes later in the list, so it wins). Off on the site until enabled.
  'chips-and-fries': 'chips', 'corn-chips': 'chips', 'salty-snacks-made-from-potato': 'chips',
  'stacked-extruded-potato-crisps': 'chips', 'flavoured-potato-crisps': 'chips',
  'salty-snacks': 'namkeen', namkeen: 'namkeen', 'puffed-salty-snacks': 'namkeen', 'salted-nuts': 'namkeen',
  noodles: 'noodles', 'instant-noodles': 'noodles',
  // Fruit drinks and nectars: photos of these are read as juices too, and the fruit-drink rule tells them apart by the pack's own name.
  'fruit-based-beverages': 'juices', 'fruit-drinks': 'juices', 'juices-and-nectars': 'juices', nectars: 'juices' };

// Open Food Facts label tag -> the claim wording our rules read. Tags not listed are not claims we check.
export const LABEL_CLAIMS: Record<string, string> = {
  'en:no-added-sugar': 'No added sugar', 'en:no-sugar-added': 'No added sugar', 'en:sugar-free': 'Sugar free', 'en:low-sugar': 'Low sugar',
  'en:no-preservatives': 'No preservatives', 'en:no-artificial-colors': 'No artificial colours', 'en:no-colorings': 'No added colours',
  'en:no-artificial-flavors': 'No artificial flavours', 'en:no-additives': 'No additives', 'en:no-added-msg': 'No added MSG',
  'en:gluten-free': 'Gluten free', 'en:low-fat': 'Low fat', 'en:fat-free': 'Fat free', 'en:no-trans-fat': 'Trans fat free',
  'en:trans-fat-free': 'Trans fat free', 'en:cholesterol-free': 'Cholesterol free', 'en:low-salt': 'Low sodium', 'en:low-sodium': 'Low sodium',
  'en:no-added-salt': 'No added salt', 'en:high-fibres': 'High fibre', 'en:high-fibre': 'High fibre', 'en:source-of-fibre': 'Source of fibre',
  'en:source-of-fibres': 'Source of fibre', 'en:high-proteins': 'High protein', 'en:high-protein': 'High protein',
  'en:source-of-proteins': 'Source of protein', 'en:100-natural': '100% Natural', 'en:no-maida': 'No maida',
};

export type Off = { code: string; product_name?: string; brands?: string; offCategory: string; labels_tags: string[]; ingredients: OffIng[]; nutriments: Record<string, number>; serving_size?: string };
type OffIng = { text: string; percent?: number; ingredients?: OffIng[] };

const NUTRIENT_KEYS = ['energy-kcal_100g', 'proteins_100g', 'carbohydrates_100g', 'sugars_100g', 'added-sugars_100g', 'fat_100g', 'saturated-fat_100g', 'trans-fat_100g', 'cholesterol_100g', 'fiber_100g', 'sodium_100g'];
const PRODUCT_FIELDS = 'code,product_name,brands,categories_tags,labels_tags,ingredients,nutriments,serving_size,image_front_small_url';

/** Keeps only what the converter reads, so saved files stay small. */
export function trim(p: any, offCategory: string): Off {
  const nutriments: Record<string, number> = {};
  for (const k of NUTRIENT_KEYS) if (typeof p.nutriments?.[k] === 'number') nutriments[k] = p.nutriments[k];
  const ing = (list: any[] | undefined): any[] | undefined =>
    list?.map((i) => ({ text: i.text, ...(typeof i.percent === 'number' ? { percent: i.percent } : {}), ...(i.ingredients ? { ingredients: ing(i.ingredients) } : {}) }));
  return { code: p.code, product_name: p.product_name, brands: p.brands, offCategory, labels_tags: p.labels_tags ?? [], ingredients: ing(p.ingredients) ?? [], nutriments, serving_size: p.serving_size };
}

const num = (v: number | undefined, scale = 1) => (typeof v === 'number' && v >= 0 ? Math.round(v * scale * 1000) / 1000 : null);

/** Brand then name, without repeating a brand the name already starts with ("Maggi Masala Noodles", not "Maggi Maggi ..."). */
const productName = (brand?: string, name?: string) =>
  (brand && name?.toLowerCase().startsWith(brand.toLowerCase()) ? name : [brand, name].filter(Boolean).join(' ')) || null;

export function toPack(p: Off): ExtractedPack {
  const n = p.nutriments;
  const serving = /([\d.]+)\s*(g|ml)\b/i.exec(p.serving_size ?? '');
  const flat = (i: OffIng): string => (i.ingredients?.length ? `${i.text} (${i.ingredients.map(flat).join(', ')})` : i.text);
  return ExtractedPack.parse({
    productName: productName(p.brands?.split(',')[0]?.trim(), p.product_name?.trim()),
    category: SEARCH_CATEGORIES[p.offCategory] ?? 'other',
    claims: [...new Set(p.labels_tags.map((t) => LABEL_CLAIMS[t]).filter(Boolean))].map((text) => ({ text, location: 'front' })),
    ingredients: p.ingredients
      .filter((i) => i.text)
      .map((i, order) => ({ name: flat(i), declaredPercent: typeof i.percent === 'number' && i.percent <= 100 ? i.percent : null, order })),
    nutrition: Object.keys(n).length === 0 ? null : {
      basis: 'per_100g',
      servingSizeG: serving ? Number(serving[1]) : null,
      servingUnit: serving ? (serving[2]!.toLowerCase() as 'g' | 'ml') : null,
      energyKcal: num(n['energy-kcal_100g']), proteinG: num(n['proteins_100g']), carbsG: num(n['carbohydrates_100g']),
      sugarsG: num(n['sugars_100g']), addedSugarsG: num(n['added-sugars_100g']), fatG: num(n['fat_100g']),
      satFatG: num(n['saturated-fat_100g']), fibreG: num(n['fiber_100g']), sodiumMg: num(n['sodium_100g'], 1000),
      transFatG: num(n['trans-fat_100g']), cholesterolMg: num(n['cholesterol_100g'], 1000),
    },
    ocrConfidence: 1,
  });
}

/** Our category for a product's category tags: the most specific tag that maps to one. */
export function categoryFromTags(tags: string[] | undefined): string {
  for (const tag of [...(tags ?? [])].reverse()) {
    const key = tag.replace(/^en:/, '').toLowerCase();
    if (SEARCH_CATEGORIES[key]) return key;
  }
  return '';
}

export interface SearchHit { code: string; name: string; brand: string | null; quantity: string | null; image: string | null }

async function offJson(url: string, fetcher: typeof fetch): Promise<any> {
  const res = await fetcher(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Open Food Facts answered ${res.status}.`);
  return res.json();
}

/** Products sold in India whose name or brand matches the words typed, fullest records first (many are only a photo). */
export async function searchProducts(query: string, fetcher: typeof fetch = fetch): Promise<SearchHit[]> {
  const q = encodeURIComponent(`${query.replace(/["\\:()]/g, ' ').trim()} countries:"en:india"`);
  const data = await offJson(`https://search.openfoodfacts.org/search?q=${q}&page_size=12&sort_by=-completeness&fields=code,product_name,brands,quantity,image_front_small_url`, fetcher);
  return (data.hits ?? [])
    .filter((h: any) => h.code && h.product_name)
    .map((h: any) => ({
      code: String(h.code),
      name: String(h.product_name),
      // The search index keeps brands as tags ("xx:britannia").
      brand: [h.brands].flat().filter(Boolean).map((b: string) => String(b).replace(/^[a-z]{2}:/, ''))[0] ?? null,
      // Pack size tells apart the many records of one product ("Good Day 75 g", "Good Day 250 g").
      quantity: typeof h.quantity === 'string' && h.quantity.trim() ? h.quantity.trim() : null,
      image: typeof h.image_front_small_url === 'string' ? h.image_front_small_url : null,
    }));
}

/** One product's record as a pack, or null when Open Food Facts has no such product. */
export async function productPack(code: string, fetcher: typeof fetch = fetch): Promise<{ pack: ExtractedPack; image: string | null } | null> {
  const data = await offJson(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}?fields=${PRODUCT_FIELDS}`, fetcher);
  if (data.status !== 1 || !data.product) return null;
  const p = data.product;
  return { pack: toPack(trim(p, categoryFromTags(p.categories_tags))), image: typeof p.image_front_small_url === 'string' ? p.image_front_small_url : null };
}
