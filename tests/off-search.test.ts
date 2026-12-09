import { describe, expect, it } from 'vitest';
import { auditPack } from '../src/audit';
import { categoryFromTags, productPack, searchProducts } from '../src/off';
import { searchDb, setDb } from '../src/productDb';

// These tests use a fake Open Food Facts; keep our product copy (data/products.json.gz) out of them.
setDb(null);

// A stand-in for Open Food Facts: answers every request with the given JSON, and records the URLs asked for.
const fakeOff = (body: unknown, status = 200) => {
  const urls: string[] = [];
  const fetcher = (async (url: string) => {
    urls.push(url);
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;
  return { fetcher, urls };
};

describe('product search (Open Food Facts)', () => {
  it('lists products sold in India, with brand tags made readable', async () => {
    const { fetcher, urls } = fakeOff({ hits: [
      { code: '8901063093478', product_name: 'Good day', brands: ['xx:britannia'], quantity: ' 75 g ', image_front_small_url: 'https://images.example/1.jpg' },
      { code: '123', product_name: '' }, // no name: left out
    ] });
    const hits = await searchProducts('good "day"', fetcher);
    expect(hits).toEqual([{ code: '8901063093478', name: 'Good day', brand: 'britannia', quantity: '75 g', image: 'https://images.example/1.jpg', sizes: [{ code: '8901063093478', size: '75 g' }] }]);
    // Quotes typed by the shopper can't break the query; the India filter is always added.
    expect(decodeURIComponent(urls[0]!)).toContain('q=good  day countries:"en:india"');
  });

  it('shows one product once, with its pack sizes, and never merges two makers (real search results)', async () => {
    const { fetcher } = fakeOff({ hits: [
      { code: '1', product_name: 'Good Day Cashew Cookies', brands: ['xx:britannia'], quantity: '200 g' },
      { code: '2', product_name: 'Good Day Cashew Cookies Medium Pack 600g', brands: ['xx:britannia'], quantity: '600 g' },
      { code: '3', product_name: 'good day cashew cookies', brands: ['xx:britannia'], quantity: '120g' },
      { code: '4', product_name: 'Good Day cashew cookie', brands: ['xx:britannia'], quantity: '30.2 g' },
      { code: '5', product_name: 'BRITANNIA Good day  BUTTER COOKIES', brands: ['xx:britannia'], quantity: '52.5 g' },
      { code: '6', product_name: 'Good Day Butter Cookies (25)', brands: ['xx:britannia'], quantity: '60g' },
      { code: '7', product_name: 'maggi', brands: ['xx:nestle'], quantity: '70' },
      { code: '8', product_name: 'Maggi', brands: ['xx:Neslé'] },
      { code: '9', product_name: 'Maggi Noodles Masala 70Grm Pc', brands: ['xx:maggi'], quantity: '1 unit' },
      { code: '10', product_name: 'Parle-G gold 75g', brands: ['xx:Parle'], quantity: '50 g' },
      { code: '11', product_name: 'Parle-G GOLD 1kg', brands: ['xx:Parle'], quantity: '1 Kg' },
      { code: '12', product_name: 'Amul cheese', brands: ['xx:Amul'], quantity: '200 g' },
      { code: '13', product_name: 'Cheese', brands: ['xx:Britannia'], quantity: '200 g' },
      { code: '14', product_name: 'Real Masala Mixed Fruit Juice', brands: ['xx:Real'], quantity: '1L' },
      { code: '15', product_name: 'Real masala mixed fruit juice 180ml' }, // no brand typed in
    ] });
    const hits = await searchProducts('x', fetcher);
    expect(hits.map((h) => [h.code, h.sizes.map((s) => s.size)])).toEqual([
      ['1', ['200 g', '600 g', '120 g', '30.2 g']],
      ['5', ['52.5 g', '60 g']],
      ['7', []],
      ['9', ['70 g']],
      ['10', ['50 g', '1 kg']],
      ['12', ['200 g']],
      ['13', ['200 g']],
      ['14', ['1 l', '180 ml']],
    ]);
  });

  it('turns a product record into a pack in our category', async () => {
    const { fetcher } = fakeOff({ status: 1, product: {
      code: '1', product_name: 'Classic Salted', brands: 'Acme', categories_tags: ['en:snacks', 'en:salty-snacks', 'en:crisps'],
      labels_tags: ['en:no-added-msg'], ingredients: [{ text: 'Potato', percent: 60 }, { text: 'Palm oil' }],
      nutriments: { 'energy-kcal_100g': 540, 'fat_100g': 33, 'sodium_100g': 0.6 }, serving_size: '30 g',
    } });
    const found = await productPack('1', fetcher);
    expect(found?.pack).toMatchObject({ productName: 'Acme Classic Salted', category: 'chips' });
    expect(found?.pack.claims.map((c) => c.text)).toEqual(['No added MSG']);
    expect(found?.pack.nutrition).toMatchObject({ energyKcal: 540, sodiumMg: 600, servingSizeG: 30 });
  });

  it('does not repeat a brand the product name already starts with', async () => {
    const { fetcher } = fakeOff({ status: 1, product: { code: '2', product_name: 'Maggi Masala Noodles', brands: 'Maggi,Nestle', nutriments: {} } });
    expect((await productPack('2', fetcher))?.pack.productName).toBe('Maggi Masala Noodles');
  });

  it('returns null for an unknown barcode', async () => {
    expect(await productPack('000', fakeOff({ status: 0 }).fetcher)).toBeNull();
  });

  it('picks the most specific category tag that we know', () => {
    expect(categoryFromTags(['en:snacks', 'en:biscuits-and-cakes', 'en:biscuits'])).toBe('biscuits');
    expect(categoryFromTags(['en:beverages', 'en:plant-based-beverages', 'en:fruit-based-beverages'])).toBe('fruit-based-beverages');
    expect(categoryFromTags(['en:snacks', 'en:salty-snacks', 'en:Namkeen'])).toBe('namkeen');
    expect(categoryFromTags(['en:salty-snacks', 'en:appetizers', 'en:chips-and-fries'])).toBe('chips-and-fries');
    expect(categoryFromTags(['en:cereals-and-their-products', 'en:pastas', 'en:noodles', 'en:instant-noodles'])).toBe('instant-noodles');
    expect(categoryFromTags(['en:chocolates'])).toBe('chocolates');
    // Staples: the most specific tag wins, so butter is dairy, ghee is oil and ghee, and peanut butter stays a spread.
    expect(categoryFromTags(['en:dairies', 'en:fats', 'en:animal-fats', 'en:butters'])).toBe('butters');
    expect(categoryFromTags(['en:dairies', 'en:fats', 'en:ghee'])).toBe('ghee');
    expect(categoryFromTags(['en:dairies', 'en:fats', 'en:milkfat', 'en:butters'], 'amul cow ghee')).toBe('ghee'); // a real record
    expect(categoryFromTags(['en:spreads', 'en:nut-butters', 'en:peanut-butters'])).toBe('peanut-butters');
    expect(categoryFromTags(['en:beverages', 'en:hot-beverages', 'en:teas', 'en:green-teas'])).toBe('green-teas');
    expect(categoryFromTags(['en:pickles'])).toBe('');
    expect(categoryFromTags(undefined)).toBe('');
  });

  it('still shows the nutrition of a food whose claims are not checked', () => {
    const report = auditPack({
      productName: 'Choco bar', category: 'other', claims: [{ text: 'Sugar free', location: 'front' }], ingredients: [],
      nutrition: { basis: 'per_100g', servingSizeG: null, energyKcal: 540, proteinG: 7, carbsG: 55, sugarsG: 45, fatG: 31, satFatG: 18, fibreG: 3, sodiumMg: 60 },
      ocrConfidence: 1,
    } as unknown as Parameters<typeof auditPack>[0]);
    expect(report.status).toBe('unsupported_category');
    expect(report.flags).toEqual([]);
    expect(report.nutritionView?.find((r) => r.key === 'sugars')?.per100).toBe(45);
  });

  it('gives total sugar the day share when a "no added sugar" claim is flagged on a pack printing 0 g added sugar', () => {
    const report = auditPack({
      productName: 'Cookie', category: 'biscuits', claims: [{ text: 'No added sugar', location: 'front' }],
      ingredients: [{ name: 'Wheat flour', declaredPercent: null, order: 0 }, { name: 'Jaggery', declaredPercent: null, order: 1 }],
      nutrition: { basis: 'per_100g', servingSizeG: 25, energyKcal: 480, proteinG: 7, carbsG: 65, sugarsG: 20, addedSugarsG: 0, fatG: 21, satFatG: 10, fibreG: 3, sodiumMg: 300 },
      ocrConfidence: 1,
    } as unknown as Parameters<typeof auditPack>[0]);
    expect(report.flags.map((f) => f.ruleId)).toContain('R-NO-ADDED-SUGAR');
    expect(report.nutritionView?.find((r) => r.key === 'sugars')?.percentOfDailyLimit).toBeGreaterThan(0);
  });
});

describe('our product copy (data/products.json.gz)', () => {
  const rec = (code: string, name: string, brands: string, completeness: number, quantity: string | null = null) => ({
    code, product_name: name, brands, offCategory: 'biscuits', labels_tags: ['en:no-added-sugar'], ingredients: [{ text: 'Wheat flour' }],
    nutriments: { 'energy-kcal_100g': 450 }, quantity, image: null, completeness,
  });
  it('answers search and barcode lookup without calling Open Food Facts, fullest record first', async () => {
    setDb([rec('1', 'Good Day Cashew Cookies', 'Britannia', 0.5, '75 g'), rec('2', 'Good Day Cashew Cookies', 'Britannia', 0.9, '200 g'), rec('3', 'Goodness Bar', 'Other', 1)]);
    const fetcher = (async () => { throw new Error('should not be called'); }) as any;
    try {
      const hits = await searchProducts('good day', fetcher);
      expect(hits.map((h) => [h.code, h.sizes.length])).toEqual([['2', 2]]); // whole-word starts: Goodness is not Good Day
      expect((await searchProducts('BRITANNIA cashew', fetcher))[0]?.code).toBe('2');
      const found = await productPack('1', fetcher);
      expect(found?.pack.category).toBe('biscuits');
      expect(found?.pack.claims.map((c) => c.text)).toEqual(['No added sugar']);
    } finally {
      setDb(null);
    }
  });
  it('lists products of a category the site checks before the rest ("maggi": noodles before ketchup)', async () => {
    setDb([{ ...rec('1', 'Maggi Tomato Ketchup', 'Maggi', 1), offCategory: 'sauces' }, { ...rec('2', 'Maggi Masala Crunch', 'Maggi', 0.5), offCategory: 'chips' }]);
    try {
      expect(searchDb('maggi').map((p) => p.code)).toEqual(['2', '1']);
    } finally {
      setDb(null);
    }
  });
});
