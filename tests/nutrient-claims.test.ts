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

  it('reports, never flags, a figure failure on noodles cooked before eating', () => {
    const r = result(pack(['Low fat'], { fatG: 15 }, { category: 'noodles' }));
    expect(r.flags).toEqual([]);
    expect(r.notSettled).toEqual(['Low fat']);
  });

  it('does not read "90% fat-free" as "fat free" (a real pack with 10 g fat)', () => {
    const r = result(pack(['90% FAT-FREE#'], { fatG: 10 }));
    expect(r.flags).toEqual([]);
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

describe('Schedule I rows added from the text: trans fat, cholesterol, protein, vitamins and minerals', () => {
  it('checks "trans fat free" as strictly less than 0.2 g, and reports a printed 0.2', () => {
    expect(result(pack(['0g Trans Fat'], { transFatG: 0 })).passed).toEqual(['0g Trans Fat']);
    expect(result(pack(['Trans fat free'], { transFatG: 0.3 })).flags).toEqual(['Trans fat free']);
    expect(result(pack(['Trans fat free'], { transFatG: 0.2 })).notSettled).toEqual(['Trans fat free']);
  });

  it('needs low saturated fat as well for "cholesterol free"', () => {
    expect(result(pack(['Cholesterol free'], { cholesterolMg: 0, satFatG: 8, energyKcal: 480 })).flags).toEqual(['Cholesterol free']);
    expect(result(pack(['Cholesterol free'], { cholesterolMg: 0, satFatG: 1, energyKcal: 400 })).passed).toEqual(['Cholesterol free']);
    // No cholesterol row printed: reported, never assumed.
    expect(result(pack(['Zero cholesterol'], { satFatG: 1, energyKcal: 400 })).notSettled).toEqual(['Zero cholesterol']);
  });

  it('checks protein claims only from the pack\'s own %RDA, scaled when it is per serving', () => {
    const t = { energyKcal: 400, percentRI: { protein: 6 }, percentRIBasis: 'per_serving' as const, servingSizeG: 30 };
    // 6% per 30 g serving = 20% per 100 g: meets "high" (20%).
    expect(result(pack(['High Protein'], t)).passed).toEqual(['High Protein']);
    expect(result(pack(['High Protein'], { ...t, percentRI: { protein: 3 } })).flags).toEqual(['High Protein']);
    // No column given for the %: never guessed.
    expect(result(pack(['High Protein'], { ...t, percentRIBasis: null })).notSettled).toEqual(['High Protein']);
    // No %RDA printed at all: no RDA value of our own is used.
    expect(result(pack(['High Protein'], { energyKcal: 400, proteinG: 25 })).notSettled).toEqual(['High Protein']);
  });

  it('checks each vitamin or mineral named after "rich in" or "source of"', () => {
    const t = { micronutrients: [
      { name: 'Calcium', amount: 120, unit: 'mg', percentRI: 15, percentRIBasis: 'per_100g' as const },
      { name: 'Vitamin D3', amount: 1, unit: 'mcg', percentRI: 10, percentRIBasis: 'per_100g' as const },
    ] };
    const milk = (claims: string[]) => pack(claims, t, { category: 'dairy_drinks' });
    // Liquid: high is 15% per 100 ml, source 7.5%.
    expect(result(milk(['Rich in Calcium'])).passed).toEqual(['Rich in Calcium']);
    const both = evaluatePack(milk(['Rich in Calcium & Vitamin D']));
    expect(both.map((f) => f.evidence)).toHaveLength(1);
    expect(both[0]?.evidence).toContain('vitamin D');
    expect(result(milk(['Source of Vitamin D'])).passed).toEqual(['Source of Vitamin D']);
    expect(result(milk(['Rich in Iron'])).notSettled).toEqual(['Rich in Iron']);
  });

  it('does not stretch "high" across other words ("high protein with iron")', () => {
    const p = pack(['High protein with iron'], { percentRI: { protein: 25 }, percentRIBasis: 'per_100g', micronutrients: [{ name: 'Iron', amount: 1, unit: 'mg', percentRI: 2, percentRIBasis: 'per_100g' }] });
    expect(result(p).flags).toEqual([]);
  });

  it('reports, not flags, a shortfall behind "contains", which can be a plain statement', () => {
    const r = result(pack(['Contains protein'], { percentRI: { protein: 2 }, percentRIBasis: 'per_100g', energyKcal: 400 }));
    expect(r).toEqual({ flags: [], notSettled: ['Contains protein'], passed: [] });
  });

  it('reads Schedule II synonyms: "zero", "no", "without"', () => {
    expect(result(pack(['Zero Fat'], { fatG: 2 })).flags).toEqual(['Zero Fat']);
    expect(result(pack(['No sugar'], { sugarsG: 0 })).passed).toEqual(['No sugar']);
    // "No sugar added" is the non-addition claim, not "sugar free".
    expect(evaluatePack(pack(['No sugar added'], { sugarsG: 4 })).filter((f) => f.ruleId === 'R-NUTRIENT-CLAIM-THRESHOLDS')).toEqual([]);
  });
});

describe('claims that need a lab figure', () => {
  it('flags "gluten free" with wheat in the list, and reports it otherwise', () => {
    expect(result(pack(['Gluten Free'], null, { ingredients: ['Whole wheat flour', 'Sugar'] })).flags).toEqual(['Gluten Free']);
    expect(result(pack(['Gluten Free'], null, { ingredients: ['Rice flour', 'Buckwheat'] }))).toEqual({ flags: [], notSettled: ['Gluten Free'], passed: [] });
  });
  it('reports low GI and probiotic claims with their condition', () => {
    expect(result(pack(['Low GI', 'Probiotic'], null)).notSettled).toEqual(['Low GI', 'Probiotic']);
  });
});

describe('health claims need the nutrient at "source" level (regulation 7(1)(b))', () => {
  const t = { micronutrients: [{ name: 'Calcium', amount: 40, unit: 'mg', percentRI: 5, percentRIBasis: 'per_100g' as const }] };
  it('flags a calcium health claim when the pack\'s own %RDA is below "source"', () => {
    const flags = evaluatePack(pack(['Calcium helps build strong bones'], t));
    expect(flags.map((f) => f.ruleId)).toEqual(['R-HEALTH-CLAIM-SOURCE']);
  });
  it('passes a Schedule IV claim that meets "source"', () => {
    const p = pack(['Iron fights anaemia'], { micronutrients: [{ name: 'Iron', amount: 5, unit: 'mg', percentRI: 25, percentRIBasis: 'per_100g' }] });
    expect(result(p)).toEqual({ flags: [], notSettled: [], passed: ['Iron fights anaemia'] });
  });
});

describe('comparative claims (regulation 5(4), 5(5))', () => {
  it('flags a stated difference below 30% for a macronutrient', () => {
    const flags = evaluatePack(pack(['20% less sugar*'], { sugarsG: 20 }));
    expect(flags.map((f) => [f.ruleId, f.against])).toEqual([['R-COMPARATIVE-CLAIM', 'claim wording']]);
  });
  it('reports a difference that can only be checked against the compared food', () => {
    expect(result(pack(['30% less sugar than regular'], { sugarsG: 20 })).notSettled).toEqual(['30% less sugar than regular']);
    expect(result(pack(['Reduced fat'], { fatG: 10 })).notSettled).toEqual(['Reduced fat']);
    // Micronutrients and sodium use a different test, so a small stated % is reported, not flagged.
    expect(result(pack(['20% more calcium', '20% less salt'], null)).flags).toEqual([]);
  });
  it('ignores amount statements that only look comparative', () => {
    expect(result(pack(['Less than 1 g sugar per serve'], { sugarsG: 3 }))).toEqual({ flags: [], notSettled: [], passed: [] });
  });
});

describe('wordings that are not the claim they look like (real packs)', () => {
  it('does not read "no sugar alcohols" as sugar free', () => {
    expect(result(pack(['no sugar alcohols'], { sugarsG: 20 })).flags).toEqual([]);
    expect(result(pack(['No sugar'], { sugarsG: 20 })).flags).toEqual(['No sugar']);
  });
  it('reports, not flags, "low fat cream" and "low fat paneer", which are dairy standard names', () => {
    const r = result(pack(['Low Fat Cream'], { fatG: 25 }, { category: 'dairy', ingredients: ['Milk fat'] }));
    expect(r).toMatchObject({ flags: [], notSettled: ['Low Fat Cream'] });
    expect(result(pack(['LOW FAT PANEER'], { fatG: 9 }, { category: 'dairy' })).flags).toEqual([]);
    expect(result(pack(['LOW FAT'], { fatG: 9 }, { category: 'dairy' })).flags).toEqual(['LOW FAT']);
  });
  it('does not take low-lactose milk as a contradiction of "lactose free"', () => {
    const p = pack(['LACTOSE FREE'], null, { category: 'dairy', ingredients: ['Low Lactose Full Cream Milk'] });
    expect(result(p).flags).toEqual([]);
    expect(result(pack(['LACTOSE FREE'], null, { category: 'dairy', ingredients: ['Milk', 'Lactose'] })).flags).toEqual(['LACTOSE FREE']);
  });
  it('does not take a "No Added Sugar" compound as added sugar', () => {
    const p = pack(['ZERO ADDED SUGAR'], null, { ingredients: ['Oats', 'Dark Compound No Added Sugar (Maltitol, Cocoa Solids)'] });
    expect(result(p).flags).toEqual([]);
  });
});

describe('no added sugar (regulation 6(1))', () => {
  it('does not take FOS, a fibre, or a flavouring named after condensed milk as sugar (a real kulfi pack)', () => {
    const p = pack(['No added sugar'], null, { ingredients: ['Water', 'Milk Solids', 'Sweetener (Maltitol)', 'Fructose Oligo Saccharide', 'Contains added artificial flavouring substances (Kulfi, Condensed Milk, Rose)'] });
    expect(result(p).flags).toEqual([]);
    expect(result(pack(['No added sugar'], null, { ingredients: ['Milk', 'Fructose'] })).flags).toEqual(['No added sugar']);
  });

  it('reads the pack own "made with" line when no ingredient list was read (a real pack listed jaggery only there)', () => {
    const p = pack(['NO ADDED SUGAR', 'Made with Jowar Millet, Coconut, Pure Butter, Natural Jaggery, Whole Wheat, Milk, Salt and nothing else!'], null, { ingredients: [] });
    expect(result(p).flags).toEqual(['NO ADDED SUGAR']);
    expect(evaluatePack(p)[0]?.evidence).toContain('the pack says it is made with Natural Jaggery');
  });

  it('does not take a negated "made with" item as a sugar', () => {
    const p = pack(['No Added Sugar', 'Made with whole oats and no added sugar', 'Made without refined sugar'], null, { ingredients: [] });
    expect(result(p).flags).toEqual([]);
  });

  it('ignores the "made with" line when a real ingredient list was read', () => {
    const p = pack(['No Added Sugar', 'Made with jaggery-free goodness'], null, { ingredients: ['Oats', 'Milk'] });
    expect(result(p).flags).toEqual([]);
  });

  it('flags date paste used in place of sugar, and reports whole dates', () => {
    expect(result(pack(['No Added Sugar'], null, { ingredients: ['Oats', 'Date paste'] })).flags).toEqual(['No Added Sugar']);
    const r = result(pack(['No Added Sugar', 'Contains naturally occurring sugars'], { sugarsG: 20 }, { ingredients: ['Oats', 'Dates'] }));
    expect(r.flags).toEqual([]);
    expect(r.notSettled).toEqual(['No Added Sugar']);
  });
  it('does not treat a flavouring named after honey as honey', () => {
    expect(result(pack(['No Added Sugar'], null, { ingredients: ['Oats', 'Nature identical honey flavour'] })).flags).toEqual([]);
  });
  it('reads "Contains naturally occurring sugars" at the end of the ingredients as the 6(1)(b) statement, not a sugar', () => {
    const r = result(pack(['No Added Sugar'], { sugarsG: 4 }, { ingredients: ['Milk', 'Water', 'CONTAINS NATURALLY OCCURRING SUGARS'] }));
    expect(r.flags).toEqual([]);
    expect(r.notSettled).toEqual([]);
  });
  it('recognises jaggery and other Indian names for sugar', () => {
    expect(result(pack(['No Added Sugar'], null, { ingredients: ['Wheat flour', 'Jaggery'] })).flags).toEqual(['No Added Sugar']);
  });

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

describe('real protein powder labels', () => {
  it('does not read a figure or a disclaimer as a claim', () => {
    // "1.0 g Fat" is a figure, not "0 g fat"; "Not a significant source of dietary fiber" is a US-style disclaimer.
    const r = result(pack(['1.0 g Fat', 'Not a significant source of dietary fiber.'], { fatG: 3, fibreG: 0, energyKcal: 380 }));
    expect(r).toEqual({ flags: [], notSettled: [], passed: [] });
    expect(result(pack(['0 g Fat'], { fatG: 3 })).flags).toEqual(['0 g Fat']);
  });
  it('reports, never flags, a Schedule I failure on a powder', () => {
    const p = pack(['LOW CALORIES SERVING', 'No sugar'], { energyKcal: 337, sugarsG: 0.72 }, { category: 'protein_powders' });
    expect(result(p)).toMatchObject({ flags: [], notSettled: ['LOW CALORIES SERVING', 'No sugar'] });
    expect(evaluateNotSettled(p)[0]!.evidence).toMatch(/powder/);
    // The same claim on a biscuit is still flagged.
    expect(result(pack(['LOW CALORIES SERVING'], { energyKcal: 337 })).flags).toEqual(['LOW CALORIES SERVING']);
  });
});
