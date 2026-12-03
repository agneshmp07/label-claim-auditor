import { describe, expect, it } from 'vitest';
import { evaluateNotSettled, evaluatePack, evaluatePassed } from '../src/rules/engine';
import type { ExtractedPack, NutritionPanel } from '../src/schema';

const table = (over: Partial<NutritionPanel> = {}): NutritionPanel => ({
  basis: 'per_100g',
  servingSizeG: null,
  servingUnit: null,
  energyKcal: null,
  proteinG: null,
  carbsG: null,
  sugarsG: null,
  addedSugarsG: null,
  fatG: null,
  satFatG: null,
  fibreG: null,
  sodiumMg: null,
  ...over,
});

const pack = (claims: string[], nutrition: Partial<NutritionPanel> | null, opts: { category?: string; ingredients?: string[] } = {}): ExtractedPack => ({
  category: opts.category ?? 'biscuits',
  claims: claims.map((text) => ({ text, location: 'front' as const })),
  ingredients: (opts.ingredients ?? ['Wheat flour', 'Palm oil']).map((name, order) => ({ name, declaredPercent: null, order })),
  nutrition: nutrition === null ? null : table(nutrition),
  ocrConfidence: 0.95,
});

const result = (p: ExtractedPack) => ({
  flags: evaluatePack(p).map((f) => f.claimText),
  notSettled: evaluateNotSettled(p).map((n) => n.claimText),
  passed: evaluatePassed(p).map((n) => n.claimText),
});

describe('nutrient content claims (Schedule I)', () => {
  it('passes the real coconut water pack: 20 kcal per 100 ml and no added sugar', () => {
    const p = pack(
      ['LOW CALORIE JUICE', 'NO ADDED SUGARS+', '+Contains naturally occurring sugars'],
      { energyKcal: 20, sugarsG: 4.6, addedSugarsG: 0, fatG: 0, servingSizeG: 200, servingUnit: 'ml' },
      { category: 'juices', ingredients: ['Water', 'Concentrated Coconut Water', 'Preservatives (INS 202, INS 224)'] },
    );
    expect(result(p)).toEqual({ flags: [], notSettled: [], passed: ['LOW CALORIE JUICE', 'NO ADDED SUGARS+'] });
  });

  it('flags "low calorie" on a drink with 25 kcal per 100 ml', () => {
    const r = result(pack(['Low Calorie'], { energyKcal: 25 }, { category: 'juices' }));
    expect(r.flags).toEqual(['Low Calorie']);
    expect(evaluatePack(pack(['Low Calorie'], { energyKcal: 25 }, { category: 'juices' }))[0]?.against).toBe('nutrition table');
  });

  it('flags "low fat" at 3.4 g per 100 g but passes 3 g', () => {
    expect(result(pack(['Low Fat'], { fatG: 3.4 })).flags).toEqual(['Low Fat']);
    expect(result(pack(['Low Fat'], { fatG: 3 }))).toEqual({ flags: [], notSettled: [], passed: ['Low Fat'] });
  });

  it('uses the amended 6 g limit for "low sugar" on solids', () => {
    expect(result(pack(['Low Sugar'], { sugarsG: 5.8 })).passed).toEqual(['Low Sugar']);
  });

  it('does not settle a per-serving figure whose rounding reaches across the limit', () => {
    // 1 g per 30 g serving = 3.33 g per 100 g, but "1" could be anything from 0.5 to 1.5.
    const r = result(pack(['Low Fat'], { basis: 'per_serving', servingSizeG: 30, fatG: 1 }));
    expect(r).toEqual({ flags: [], notSettled: ['Low Fat'], passed: [] });
  });

  it('flags a per-serving figure that breaks the limit after scaling', () => {
    // 2 g per 30 g serving = 6.67 g per 100 g; even 1.5 g gives 5 g per 100 g.
    expect(result(pack(['Low Fat'], { basis: 'per_serving', servingSizeG: 30, fatG: 2 })).flags).toEqual(['Low Fat']);
  });

  it('reads "low saturated fat" as a saturated fat claim, not a fat claim', () => {
    const r = result(pack(['Low Saturated Fat'], { satFatG: 1, fatG: 20, energyKcal: 450 }));
    expect(r).toEqual({ flags: [], notSettled: [], passed: ['Low Saturated Fat'] });
  });

  it('does not read "saturated fat free" as "fat free"', () => {
    const r = result(pack(['Saturated Fat Free'], { satFatG: 0, fatG: 12 }));
    expect(r).toEqual({ flags: [], notSettled: [], passed: ['Saturated Fat Free'] });
  });

  it('flags "low saturated fat" when saturated fat is over 10% of the energy', () => {
    // 1.4 g is under 1.5 g, but 1.4 x 9 = 12.6 kcal of 80 kcal is about 16%.
    expect(result(pack(['Low Saturated Fat'], { satFatG: 1.4, energyKcal: 80 })).flags).toEqual(['Low Saturated Fat']);
  });

  it('reads "very low sodium" before "low sodium"', () => {
    expect(result(pack(['Very Low Sodium'], { sodiumMg: 100 })).flags).toEqual(['Very Low Sodium']);
    expect(result(pack(['Low Sodium'], { sodiumMg: 100 })).passed).toEqual(['Low Sodium']);
  });

  it('passes "high fibre" on the per 100 kcal test when the per 100 g test fails', () => {
    expect(result(pack(['High Fibre'], { fibreG: 4, energyKcal: 100 })).passed).toEqual(['High Fibre']);
    expect(result(pack(['High Fibre'], { fibreG: 2, energyKcal: 400 })).flags).toEqual(['High Fibre']);
    expect(result(pack(['High Fibre'], { fibreG: 4 })).notSettled).toEqual(['High Fibre']);
  });

  it('does not settle a claim when the table does not print the nutrient', () => {
    expect(result(pack(['Low Fat'], { energyKcal: 400 }))).toEqual({ flags: [], notSettled: ['Low Fat'], passed: [] });
    expect(result(pack(['Low Fat'], null))).toEqual({ flags: [], notSettled: ['Low Fat'], passed: [] });
  });
});

describe('no added sugar (regulation 6(1))', () => {
  it('flags the claim when sugar is in the ingredient list', () => {
    const flags = evaluatePack(pack(['No Added Sugar'], { sugarsG: 20 }, { ingredients: ['Oats', 'Sugar'] }));
    expect(flags.map((f) => f.claimText)).toEqual(['No Added Sugar']);
    expect(flags[0]?.against).toBe('ingredients');
  });

  it('flags the claim when an ingredient contains sugars (jam)', () => {
    expect(result(pack(['No Added Sugar'], null, { ingredients: ['Wheat flour', 'Strawberry jam'] })).flags).toEqual(['No Added Sugar']);
  });

  it('flags against the table when only the table shows added sugars', () => {
    const flags = evaluatePack(pack(['No Added Sugar'], { addedSugarsG: 4 }));
    expect(flags[0]?.against).toBe('nutrition table');
  });

  it('does not treat sugar alcohols or unsweetened ingredients as added sugar', () => {
    const r = result(pack(['No Added Sugar', 'Contains naturally occurring sugars'], { sugarsG: 2 }, { ingredients: ['Cocoa', 'Sugar alcohol (maltitol)', 'Unsweetened cocoa'] }));
    expect(r).toEqual({ flags: [], notSettled: [], passed: ['No Added Sugar'] });
  });

  it('reports, not flags, sugars present without the "naturally occurring" line', () => {
    const r = result(pack(['No Added Sugar'], { sugarsG: 9 }, { ingredients: ['Milk', 'Cocoa'] }));
    expect(r).toEqual({ flags: [], notSettled: ['No Added Sugar'], passed: [] });
  });

  it('reports a concentrate with no water listed, since the label cannot show it was reconstituted', () => {
    const r = result(pack(['No Added Sugar', 'Contains naturally occurring sugars'], { sugarsG: 10 }, { category: 'juices', ingredients: ['Apple juice concentrate', 'Oats'] }));
    expect(r.flags).toEqual([]);
    expect(r.notSettled).toEqual(['No Added Sugar']);
  });
});
