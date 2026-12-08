import { describe, expect, it } from 'vitest';
import { mergePacks, MergeConflictError } from '../src/extract/merge';
import { runPipeline } from '../src/pipeline';
import { ExtractedPack } from '../src/schema';

const front = ExtractedPack.parse({
  category: 'dairy_drinks',
  claims: [{ text: '100% Milk', location: 'front' }],
  ingredients: [],
  nutrition: null,
  ocrConfidence: 0.9,
});

const ingredients = ExtractedPack.parse({
  category: 'other',
  claims: [{ text: 'Café style indulgence', location: 'side' }],
  ingredients: [
    { name: 'Toned Milk', declaredPercent: 41, order: 0 },
    { name: 'Sugar', declaredPercent: null, order: 1 },
  ],
  nutrition: null,
  ocrConfidence: 0.95,
});

const nutrition = ExtractedPack.parse({
  category: 'other',
  claims: [],
  ingredients: [],
  nutrition: {
    basis: 'per_100g',
    servingSizeG: null,
    energyKcal: 60,
    proteinG: 2,
    carbsG: 10.1,
    sugarsG: 9.3,
    addedSugarsG: 6.9,
    fatG: 1.3,
    satFatG: 1.1,
    fibreG: null,
    sodiumMg: 63.9,
  },
  ocrConfidence: 0.8,
});

describe('mergePacks', () => {
  it('pools claims and takes the category from the photo that names one', () => {
    const merged = mergePacks([front, ingredients, nutrition]);
    expect(merged.category).toBe('dairy_drinks');
    expect(merged.claims.map((c) => c.text)).toEqual(['100% Milk', 'Café style indulgence']);
    expect(merged.ingredients).toHaveLength(2);
    expect(merged.nutrition?.energyKcal).toBe(60);
  });

  it('uses the weakest confidence so one blurry photo limits the whole pack', () => {
    expect(mergePacks([front, ingredients, nutrition]).ocrConfidence).toBe(0.8);
  });

  it('accepts two photos that agree on the ingredient list', () => {
    expect(() => mergePacks([ingredients, ingredients])).not.toThrow();
  });

  it('refuses two different ingredient lists rather than guessing', () => {
    const other = ExtractedPack.parse({ ...ingredients, ingredients: [{ name: 'Water', declaredPercent: null, order: 0 }] });
    expect(() => mergePacks([ingredients, other])).toThrow(/different ingredients/);
  });

  it('does not count a missing optional row (trans fat) as a disagreement', () => {
    const withTrans = ExtractedPack.parse({ ...nutrition, nutrition: { ...nutrition.nutrition!, transFatG: null } });
    expect(() => mergePacks([nutrition, withTrans])).not.toThrow();
  });

  it('keeps the %RDA figures with the column they were printed in', () => {
    const ri = ExtractedPack.parse({
      ...front,
      nutrition: { basis: 'per_100g', servingSizeG: null, energyKcal: 60, proteinG: null, carbsG: null, sugarsG: null, addedSugarsG: null, fatG: null, satFatG: null, fibreG: null, sodiumMg: null, percentRI: { protein: 4 }, percentRIBasis: 'per_serving' },
    });
    const merged = mergePacks([nutrition, ri]);
    expect(merged.nutrition?.percentRI).toEqual({ protein: 4 });
    expect(merged.nutrition?.percentRIBasis).toBe('per_serving');
  });

  it('refuses two different full nutrition tables', () => {
    const other = ExtractedPack.parse({ ...nutrition, nutrition: { ...nutrition.nutrition!, energyKcal: 90 } });
    expect(() => mergePacks([nutrition, other])).toThrow(/different nutrition table/);
  });

  it('ignores a partial front headline instead of treating it as a conflict', () => {
    const headline = ExtractedPack.parse({
      ...front,
      nutrition: { basis: 'per_serving', servingSizeG: null, energyKcal: 108, proteinG: null, carbsG: null, sugarsG: null, addedSugarsG: null, fatG: null, satFatG: null, fibreG: null, sodiumMg: null },
    });
    const merged = mergePacks([headline, nutrition]);
    expect(merged.nutrition?.basis).toBe('per_100g');
    expect(merged.nutrition?.energyKcal).toBe(60);
  });

  it('merges a per-serving front strip that agrees with the per 100 g table, and takes its serving size', () => {
    // A real pack: front "121 kcal, sat fat 1.5 g, added sugar 6 g, sodium 18 mg" for 25 g; back 485 kcal, 6 g, 24 g, 73 mg per 100 g.
    const strip = ExtractedPack.parse({ ...front, nutrition: { basis: 'per_serving', servingSizeG: 25, servingUnit: 'g', energyKcal: 121, proteinG: null, carbsG: null, sugarsG: null, addedSugarsG: 6, fatG: null, satFatG: 1.5, fibreG: null, sodiumMg: 18, transFatG: 0 } });
    const table = ExtractedPack.parse({ ...nutrition, category: 'biscuits', nutrition: { basis: 'per_100g', servingSizeG: null, energyKcal: 485, proteinG: 8, carbsG: 67, sugarsG: 24, addedSugarsG: 24, fatG: 22, satFatG: 6, fibreG: 7, sodiumMg: 73, transFatG: 0.1 } });
    const merged = mergePacks([{ ...strip, category: 'biscuits' }, table]);
    expect(merged.nutrition).toMatchObject({ basis: 'per_100g', energyKcal: 485, servingSizeG: 25, servingUnit: 'g' });
  });

  it('refuses a front strip that disagrees with the table', () => {
    const strip = ExtractedPack.parse({ ...front, nutrition: { basis: 'per_serving', servingSizeG: 25, servingUnit: 'g', energyKcal: 200, proteinG: null, carbsG: null, sugarsG: null, addedSugarsG: null, fatG: null, satFatG: null, fibreG: null, sodiumMg: null } });
    expect(() => mergePacks([strip, nutrition])).toThrow(/different nutrition table/);
  });

  it('accepts the same ingredient list read twice with different case and punctuation, keeping the fuller read', () => {
    const again = ExtractedPack.parse({ ...ingredients, ingredients: [{ name: 'TONED MILK', declaredPercent: 41, order: 0 }] });
    expect(mergePacks([again, ingredients]).ingredients.map((i) => i.name)).toEqual(['Toned Milk', 'Sugar']);
  });

  it('does not compare a part found inside a compound with the compound\'s percentage (a real pack)', () => {
    const ing = (list: Array<[string, number | null]>) => ExtractedPack.parse({ ...ingredients, ingredients: list.map(([name, declaredPercent], order) => ({ name, declaredPercent, order })) });
    const full = ing([['Refined wheat flour (Maida)', null], ['Milk choco covering {Sugar, Milk solids (2.75%), Cocoa solids (1.37%)} 22.9%', 22.9], ['Sugar', null], ['Liquid glucose', null]]);
    const split = ing([['Wheat flour (Maida)', null], ['Milk choco covering', 22.9], ['Cocoa solids', 1.37], ['Sugar', null]]);
    expect(mergePacks([full, split]).ingredients).toHaveLength(4);
    // The same ingredient with a different percentage is still refused.
    expect(() => mergePacks([full, ing([['Milk choco covering', 30], ['Sugar', null], ['Liquid glucose', null]])])).toThrow(/different ingredients/);
  });

  it('accepts a longest read whose left edge cut the start of names (a real pack)', () => {
    const ing = (names: string[]) => ExtractedPack.parse({ ...ingredients, ingredients: names.map((name, order) => ({ name, declaredPercent: null, order })) });
    const leftCut = ing(['Wheat Flour (Atta)', 'Sugar', 'Ragi Flour', 'Sugar syrup', 'Cocoa Powder', 'Milk Powder', 'Common Salt', 'Sodium Bicarbonate']);
    const bottomCut = ing(['Whole Wheat Flour (Atta)', 'Sugar', 'Ragi Flour', 'Invert Sugar syrup', 'Cocoa Powder', 'Milk Powder', 'Salt']);
    expect(mergePacks([leftCut, bottomCut]).ingredients).toHaveLength(8);
  });

  it('accepts a read cropped through the middle of the lines, whose pieces run across two entries (a real pack)', () => {
    const ing = (names: string[]) => ExtractedPack.parse({ ...ingredients, ingredients: names.map((name, order) => ({ name, declaredPercent: null, order })) });
    const full = ing(['Refined Wheat Flour (Maida)', 'Sugar', 'Preservative (INS 202)', 'Antioxidants (INS 320 and INS 330)', 'Sesame Oil and Vitamin A', 'Milk Solids', 'Iodised Salt']);
    const cut = ing(['REFINED', 'SUGAR', '202), ANTIOXIDANTS', 'VITAMIN A}, MILK S', 'IODISED SALT']);
    expect(mergePacks([cut, full]).ingredients).toHaveLength(7);
    // A piece whose text does not run on in the full list is still a different list.
    expect(() => mergePacks([ing(['REFINED', 'SUGAR', '211), COLOUR (INS 150', 'TARTRAZINE}, EGG', 'IODISED SALT']), full])).toThrow(/different ingredients/);
  });

  it('accepts a read that split compounds into parts and missed the top line, checked against the fuller read (a real pack)', () => {
    const ing = (names: string[]) => ExtractedPack.parse({ ...ingredients, ingredients: names.map((name, order) => ({ name, declaredPercent: null, order })) });
    const full = ing(['Almonds', 'Dark Compound [Sugar, Edible Vegetable Fat, Cocoa Solids, Emulsifiers (INS 322)]', 'Peanuts', 'Honey', 'Rice Crispies (Rice Flour, Sugar, Malt Extract, Calcium Carbonate)', 'Sunflower Oil', 'Cocoa Powder']);
    const split = ing(['Dark Compound', 'Edible Vegetable Fat', 'Cocoa Solids', 'Emulsifiers', 'Peanuts', 'Honey', 'Rice Flour', 'Sugar', 'Calcium']);
    expect(mergePacks([split, full]).ingredients).toHaveLength(7);
  });

  it('accepts a short list read twice with a misread letter, but not a different INS number (a real pack)', () => {
    const ing = (names: string[]) => ExtractedPack.parse({ ...ingredients, ingredients: names.map((name, order) => ({ name, declaredPercent: null, order })) });
    const a = ing(['Curd', 'Water', 'Sugar', 'Jeera Chhas Masala', 'Salt', 'Spices & Condiments (Cumin Seed, Black Paper, Asafoetida)']);
    const b = ing(['Curd', 'Water', 'Sugar', 'Jeera Chaas Masala', 'Salt', 'Spices & Condiments (Cumin Seed, Black Pepper, Asafoetida)']);
    expect(mergePacks([a, b]).ingredients).toHaveLength(6);
    const c = ing(['Curd', 'Water', 'Sugar', 'Emulsifier (INS 471)', 'Stabiliser (INS 412)', 'Salt']);
    const d = ing(['Curd', 'Water', 'Sugar', 'Emulsifier (INS 472)', 'Stabiliser (INS 415)', 'Salt']);
    expect(() => mergePacks([c, d])).toThrow(/different ingredients/);
    // A real pack: one entry differs only in its INS numbers, the rest match: refused, though 6 of 7 match.
    const e = ing(['Milk solids', 'Water', 'Sweetener (965, 960)', 'Blueberry preparation [stabilizer (440)]', 'Acidity regulator (330)', 'Stabilizers (440, 412)', 'Flavouring (blueberry)']);
    const f = ing(['Milk solids', 'Water', 'Sweetener (965, 960)', 'Blueberry preparation [stabiliser (440)]', 'Acidity regulator (330)', 'Stabilisers (466, 407)', 'Flavouring (blueberry)']);
    expect(() => mergePacks([e, f])).toThrow(/different ingredients/);
    // A list cut at the photo edge keeps the first numbers of an entry: not a disagreement.
    const full = ing(['Water', 'Sugar', 'Milk solids', 'Cocoa solids', 'Emulsifiers (471, 322)', 'Salt']);
    const cut = ing(['Water', 'Sugar', 'Milk solids', 'Cocoa solids', 'Emulsifiers (471', 'Salt']);
    expect(mergePacks([full, cut]).ingredients).toHaveLength(6);
  });

  it('refuses two recipes even when compounds end with the same item (a real pack)', () => {
    const ing = (names: string[]) => ExtractedPack.parse({ ...ingredients, ingredients: names.map((name, order) => ({ name, declaredPercent: null, order })) });
    const old = ing(['Greek Yogurt (Toned Milk, Milk Solids, Permitted Lactic Acid Cultures)', 'Blueberry Pulp (Sugar, Blueberry, Natural Color (INS 163 (ii)), Lemon Juice Concentrate)']);
    const recent = ing(['Greek Yogurt', 'Toned Milk', 'Milk Solids', 'Permitted Lactic Acid Cultures', 'Sugar', 'Blueberry', 'Natural Colour (Grape Skin Extract)', 'Lemon Juice Concentrate']);
    expect(() => mergePacks([old, recent])).toThrow(/different ingredients/);
  });

  it('accepts a list cut off at the edge of another photo', () => {
    // A real pack: the nutrition photo caught "Refined W", "Chocochips", "Milk Solids", "Iodised Salt" of the full list.
    const full = ExtractedPack.parse({ ...ingredients, ingredients: ['Refined Wheat Flour (Maida)', 'Choco Chips {Chocochips [Sweetener]}', 'Oats', 'Milk Solids', 'Iodised Salt'].map((name, order) => ({ name, declaredPercent: null, order })) });
    const edge = ExtractedPack.parse({ ...ingredients, ingredients: ['Refined W', 'Chocochips', 'Milk Solids', 'Iodised Salt'].map((name, order) => ({ name, declaredPercent: null, order })) });
    expect(mergePacks([edge, full]).ingredients).toHaveLength(5);
    // "Hydrogenat" is the start of one name and also inside another that has a percentage: the start wins.
    const withFat = ExtractedPack.parse({ ...full, ingredients: [{ name: 'Choco Chips {Fat (Hydrogenated)}', declaredPercent: 18, order: 0 }, { name: 'Hydrogenated Oil (Palm)', declaredPercent: null, order: 1 }, { name: 'Oats', declaredPercent: 5, order: 2 }] });
    const cut = ExtractedPack.parse({ ...full, ingredients: [{ name: 'Hydrogenat', declaredPercent: null, order: 0 }, { name: 'Oats', declaredPercent: null, order: 1 }] });
    expect(() => mergePacks([cut, withFat])).not.toThrow();
    // A real pack: the edge of the nutrition photo read "SWEETENED CONDENSED SOLIDS" for the full milk products entry.
    const milk = ExtractedPack.parse({ ...full, ingredients: [{ name: 'Milk products [sweetened condensed partly skimmed milk & milk solids] 4%', declaredPercent: 4, order: 0 }, { name: 'Sugar', declaredPercent: null, order: 1 }] });
    const gap = ExtractedPack.parse({ ...full, ingredients: [{ name: 'SWEETENED CONDENSED SOLIDS', declaredPercent: null, order: 0 }, { name: 'SUGAR', declaredPercent: null, order: 1 }] });
    expect(() => mergePacks([gap, milk])).not.toThrow();
  });

  it('refuses the same ingredient with a different declared percentage', () => {
    const other = ExtractedPack.parse({ ...ingredients, ingredients: [{ name: 'Toned milk', declaredPercent: 14, order: 0 }, { name: 'Sugar', declaredPercent: null, order: 1 }] });
    expect(() => mergePacks([ingredients, other])).toThrow(/different ingredients/);
  });

  it('keeps a claim printed on two sides once', () => {
    const side = ExtractedPack.parse({ ...front, claims: [{ text: '100%  milk', location: 'side' }] });
    expect(mergePacks([front, side]).claims.map((c) => c.text)).toEqual(['100% Milk']);
  });

  it('keeps a claim as brand text when any photo read it as part of the logo', () => {
    const logo = ExtractedPack.parse({ ...front, claims: [{ text: '100% Milk', location: 'front', brand: true }] });
    expect(mergePacks([front, logo]).claims).toEqual([{ text: '100% Milk', location: 'front', brand: true }]);
  });

  it('refuses photos that name two different categories', () => {
    const biscuit = ExtractedPack.parse({ ...front, category: 'biscuits' });
    expect(() => mergePacks([front, biscuit])).toThrow(/disagree on the category/);
  });

  it('reads a bag split between chips and namkeen as one snack, by the larger share', () => {
    const chips = ExtractedPack.parse({ ...front, category: 'chips' });
    const namkeen = ExtractedPack.parse({ ...front, category: 'namkeen' });
    expect(mergePacks([chips, namkeen]).category).toBe('namkeen');
    expect(mergePacks([chips, namkeen, chips]).category).toBe('chips');
  });

  it('reads a fruit drink split between juice and soft drink as juice on a tie (a real overnight-run refusal)', () => {
    const juice = ExtractedPack.parse({ ...front, category: 'juices' });
    const soft = ExtractedPack.parse({ ...front, category: 'soft_drinks' });
    expect(mergePacks([juice, soft]).category).toBe('juices');
    expect(mergePacks([soft, juice, soft]).category).toBe('soft_drinks');
    // Kinds that are not neighbours still disagree.
    expect(() => mergePacks([juice, ExtractedPack.parse({ ...front, category: 'biscuits' })])).toThrow(/disagree/);
  });
});

describe('runPipeline with several photos', () => {
  it('reads each photo and audits the merged pack', async () => {
    // Answers by photo, so the confirming second read of a flagged pack gets the same reads.
    const replies: Record<string, string> = { a: JSON.stringify(front), b: JSON.stringify(ingredients), c: JSON.stringify(nutrition) };
    let call = 0;
    const send = async (image: { data: string }) => (call++, replies[Buffer.from(image.data, 'base64').toString()]!);
    const result = await runPipeline(
      {
        images: [
          { data: Buffer.from('a'), mediaType: 'image/jpeg' },
          { data: Buffer.from('b'), mediaType: 'image/jpeg' },
          { data: Buffer.from('c'), mediaType: 'image/jpeg' },
        ],
      },
      { send, log: () => {} },
    );
    expect(result.status).toBe('done');
    // Three reads, and three more only if the first raised a flag.
    expect(call).toBe(result.status === 'done' && result.report.flags.length > 0 ? 6 : 3);
  });

  it('says which photo needs a retake', async () => {
    const blurry = JSON.stringify({ ...front, ocrConfidence: 0.2 });
    const replies = [JSON.stringify(front), blurry];
    let call = 0;
    const result = await runPipeline(
      {
        images: [
          { data: Buffer.from('a'), mediaType: 'image/jpeg' },
          { data: Buffer.from('b'), mediaType: 'image/jpeg' },
        ],
      },
      { send: async () => replies[call++]!, log: () => {} },
    );
    expect(result.status).toBe('retake');
    if (result.status === 'retake') { expect(result.reason.startsWith('Photo 2:')).toBe(true); expect(result.photo).toBe(2); }
  });

  it('refuses more than four photos', async () => {
    const photo = { data: Buffer.from('a'), mediaType: 'image/jpeg' };
    const result = await runPipeline({ images: [photo, photo, photo, photo, photo] });
    expect(result.status).toBe('invalid');
  });
});
