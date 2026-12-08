// Open Food Facts (open data, ODbL; photos CC BY-SA): product search, and its records turned into a pack the rules read.
// The data is typed in by volunteers, so a result from it describes the record, not necessarily the pack in a shopper's hand.
import { ExtractedPack } from './schema.js';
import { findProduct, searchDb } from './productDb.js';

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
  // Everyday foods recognised by name; their claims are checked once each category is enabled.
  'breakfast-cereals': 'breakfast_cereals', mueslis: 'breakfast_cereals', granolas: 'breakfast_cereals', 'corn-flakes': 'breakfast_cereals', 'oat-flakes': 'breakfast_cereals', 'rolled-oats': 'breakfast_cereals',
  breads: 'breads', rusks: 'breads', 'sliced-breads': 'breads', 'white-breads': 'breads', 'wholemeal-breads': 'breads',
  chocolates: 'chocolates', 'dark-chocolates': 'chocolates', 'milk-chocolates': 'chocolates', 'white-chocolates': 'chocolates',
  'peanut-butters': 'spreads', 'nut-butters': 'spreads', jams: 'spreads', marmalades: 'spreads', 'chocolate-spreads': 'spreads', 'hazelnut-spreads': 'spreads',
  ketchup: 'sauces', 'tomato-sauces': 'sauces', sauces: 'sauces',
  // Everyday staples and drinks: broad tags first; a more specific tag later in a product's list wins (butter is dairy, not oil).
  dairies: 'dairy', milks: 'dairy', yogurts: 'dairy', 'fermented-milk-products': 'dairy', cheeses: 'dairy', paneer: 'dairy', creams: 'dairy', butters: 'dairy',
  'ice-creams': 'ice_creams', 'frozen-desserts': 'ice_creams', 'ice-creams-and-sorbets': 'ice_creams',
  fats: 'oils_ghee', 'vegetable-oils': 'oils_ghee', 'vegetable-fats': 'oils_ghee', ghee: 'oils_ghee', 'clarified-butters': 'oils_ghee',
  spices: 'spices', 'spice-mixes': 'spices', 'mixed-spices': 'spices', masalas: 'spices',
  teas: 'tea_coffee', 'tea-bags': 'tea_coffee', 'green-teas': 'tea_coffee', 'black-teas': 'tea_coffee', coffees: 'tea_coffee', 'instant-coffees': 'tea_coffee',
  pastas: 'pasta', vermicelli: 'pasta', macaroni: 'pasta',
  flours: 'flours', 'cereal-flours': 'flours', 'wheat-flours': 'flours', 'whole-wheat-flours': 'flours',
  'frozen-foods': 'ready_meals', meals: 'ready_meals', 'prepared-meals': 'ready_meals', 'ready-to-eat-meals': 'ready_meals',
  'soft-drinks': 'soft_drinks', 'carbonated-drinks': 'soft_drinks', sodas: 'soft_drinks', 'energy-drinks': 'soft_drinks', 'iced-teas': 'soft_drinks',
  // The broadest tags: a snack no category above takes. A more specific tag comes later in a product's list, so it wins.
  snacks: 'snacks', 'sweet-snacks': 'snacks', cakes: 'snacks', popcorn: 'snacks', nuts: 'snacks', 'dried-fruits': 'snacks',
  'cereal-bars': 'snacks', confectioneries: 'snacks', candies: 'snacks',
  'cocoa-and-chocolate-powders': 'health_drinks', 'malted-milk-powders': 'health_drinks', 'malted-drinks': 'health_drinks',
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
export function categoryFromTags(tags: string[] | undefined, name?: string): string {
  // Open Food Facts files ghee under butters; the product's own name says which it is.
  if (/\bghee\b/i.test(name ?? '')) return 'ghee';
  for (const tag of [...(tags ?? [])].reverse()) {
    const key = tag.replace(/^en:/, '').toLowerCase();
    if (SEARCH_CATEGORIES[key]) return key;
  }
  return '';
}

export interface SearchHit {
  code: string; name: string; brand: string | null; quantity: string | null; image: string | null;
  /** Every pack size found for this product, each its own record ("70 g", "280 g"). The first is this record's. */
  sizes: { code: string; size: string }[];
}

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// Words that say how a product is packed, not which product it is.
const PACK_WORDS = new Set(['pack', 'pc', 'pcs', 'pouch', 'medium', 'small', 'large', 'family', 'value', 'new', 'extra', 'free', 'rs', 'mrp',
  'unit', 'combo', 'pet', 'pp', 'jar', 'bottle', 'box', 'of', 'biscuit', 'cookie', 'g', 'gm', 'kg', 'ml', 'l', 'x']);
const SIZE = /(\d+(?:\.\d+)?)\s*(kg|gms?|grms?|g|ml|ltrs?|l)\b/i;

/** A pack size in one spelling ("70Grm" -> "70 g"), from the quantity or else the name; null when neither gives one. */
export function packSize(quantity: string | null, name: string): string | null {
  const m = SIZE.exec(quantity ?? '') ?? SIZE.exec(name);
  if (!m) return null;
  const unit = m[2]!.toLowerCase();
  return `${Number(m[1])} ${unit === 'kg' ? 'kg' : unit === 'ml' ? 'ml' : unit.startsWith('l') ? 'l' : 'g'}`;
}

/** A name's words once sizes, packing words and plural endings are set aside ("Parle-G" is one word). */
function nameWords(name: string): string[] {
  return plain(name)
    .replace(/(\p{L})-(\p{L})/gu, '$1$2')
    .replace(/\d+(?:\.\d+)?\s*(?:kg|gms?|grms?|g|ml|ltrs?|l|pcs?|x)?(?![\p{L}])/gu, ' ')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((w) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w))
    .filter((w) => !PACK_WORDS.has(w));
}
const brandWordsOf = (brand: string | null) => new Set(plain(brand ?? '').split(/[^\p{L}\p{N}]+/u).filter(Boolean));
/** The words that name the product, without its brand's own words (unless nothing else is left). */
function productWords(words: string[], brandWords: Set<string>): string {
  const own = words.filter((w) => !brandWords.has(w));
  return [...new Set(own.length ? own : words)].sort().join(' ');
}

interface Group { hit: SearchHit; maker: string; brandWords: Set<string>; words: string[] }

/**
 * Records of one product are listed once. They match when they have the same maker (first letters of the brand, so "Nestle"
 * and "Neslé" agree) and the same product words. Different makers never match, so two brands' "Cheese" stay apart, and a
 * misspelt name ("Maggie") stays apart too. A record with no brand joins a product whose words it has once that product's
 * brand words are set aside ("Real masala mixed fruit juice" with no brand, and brand Real's "Masala Mixed Fruit Juice").
 */
export function groupRecords(records: Omit<SearchHit, 'sizes'>[]): SearchHit[] {
  const groups: Group[] = [];
  for (const r of records) {
    const words = nameWords(r.name);
    const brandWords = brandWordsOf(r.brand);
    const maker = plain(r.brand ?? '').replace(/[^a-z]/g, '').slice(0, 3);
    const found = groups.find((g) => {
      if (maker && g.maker && maker !== g.maker) return false;
      const shared = maker ? brandWords : g.brandWords;
      return productWords(words, shared) === productWords(g.words, shared);
    });
    const size = packSize(r.quantity, r.name);
    if (!found) {
      groups.push({ hit: { ...r, sizes: size ? [{ code: r.code, size }] : [] }, maker, brandWords, words });
      continue;
    }
    if (size && !found.hit.sizes.some((s) => s.size === size)) found.hit.sizes.push({ code: r.code, size });
    found.hit.image ??= r.image;
    // A brandless product takes the brand of the first branded record that joins it.
    if (!found.maker && maker) { found.maker = maker; found.brandWords = brandWords; found.hit.brand = r.brand; }
  }
  return groups.map((g) => g.hit);
}

async function offJson(url: string, fetcher: typeof fetch): Promise<any> {
  const res = await fetcher(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Open Food Facts answered ${res.status}.`);
  return res.json();
}

/** Products sold in India whose name or brand matches the words typed, fullest records first (many are only a photo). */
export async function searchProducts(query: string, fetcher: typeof fetch = fetch): Promise<SearchHit[]> {
  // Our copy first: no call to Open Food Facts. Only a query it has nothing for goes to the live search.
  const local = searchDb(query).map((p) => ({ code: p.code, name: p.product_name!, brand: p.brands?.split(',')[0]?.trim() || null, quantity: p.quantity, image: p.image }));
  if (local.length) return groupRecords(local).slice(0, 12);
  const q = encodeURIComponent(`${query.replace(/["\\:()]/g, ' ').trim()} countries:"en:india"`);
  const data = await offJson(`https://search.openfoodfacts.org/search?q=${q}&page_size=40&sort_by=-completeness&fields=code,product_name,brands,quantity,image_front_small_url`, fetcher);
  const records: Omit<SearchHit, 'sizes'>[] = (data.hits ?? [])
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
  // One row per product: the fullest record leads (records come fullest first), the others add their pack sizes.
  return groupRecords(records).slice(0, 12);
}

/** One product's record as a pack, or null when Open Food Facts has no such product. */
export async function productPack(code: string, fetcher: typeof fetch = fetch): Promise<{ pack: ExtractedPack; image: string | null } | null> {
  const saved = findProduct(code);
  if (saved) return { pack: toPack(saved), image: saved.image };
  const data = await offJson(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}?fields=${PRODUCT_FIELDS}`, fetcher);
  if (data.status !== 1 || !data.product) return null;
  const p = data.product;
  return { pack: toPack(trim(p, categoryFromTags(p.categories_tags, p.product_name))), image: typeof p.image_front_small_url === 'string' ? p.image_front_small_url : null };
}
