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

  it('refuses photos that name two different categories', () => {
    const biscuit = ExtractedPack.parse({ ...front, category: 'biscuits' });
    expect(() => mergePacks([front, biscuit])).toThrow(/disagree on the category/);
  });
});

describe('runPipeline with several photos', () => {
  it('reads each photo and audits the merged pack', async () => {
    const replies = [JSON.stringify(front), JSON.stringify(ingredients), JSON.stringify(nutrition)];
    let call = 0;
    const send = async () => replies[call++]!;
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
    expect(call).toBe(3);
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
    if (result.status === 'retake') expect(result.reason.startsWith('Photo 2:')).toBe(true);
  });

  it('refuses more than four photos', async () => {
    const photo = { data: Buffer.from('a'), mediaType: 'image/jpeg' };
    const result = await runPipeline({ images: [photo, photo, photo, photo, photo] });
    expect(result.status).toBe('invalid');
  });
});
