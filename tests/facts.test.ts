import { describe, expect, it } from 'vitest';
import { buildFoodFacts } from '../src/nutrition/facts';
import { NUTRIENTS, type Per100g } from '../src/nutrition/normalise';

const per100 = (over: Partial<Per100g> = {}): Per100g => {
  const out = {} as Per100g;
  for (const n of NUTRIENTS) out[n] = null;
  return { ...out, ...over };
};
const titles = (items: Array<{ title: string }>) => items.map((i) => i.title);

describe('buildFoodFacts', () => {
  it('lists cons above the food thresholds and names the added sugars', () => {
    const facts = buildFoodFacts(per100({ sugarsG: 30, satFatG: 8, fatG: 20, sodiumMg: 700 }), {
      isDrink: false,
      ingredients: [
        { name: 'Wheat flour', declaredPercent: null, order: 0 },
        { name: 'Sugar', declaredPercent: null, order: 1 },
        { name: 'Liquid glucose', declaredPercent: null, order: 2 },
      ],
    });
    expect(titles(facts.cons)).toEqual(['High in sugar', 'High in saturated fat', 'High in fat', 'High in salt', 'Has added sugar']);
    expect(facts.cons.at(-1)?.text).toContain('Sugar, Liquid glucose');
  });

  it('uses the lower drink thresholds for drinks', () => {
    const values = per100({ sugarsG: 12 });
    expect(titles(buildFoodFacts(values, { isDrink: false, ingredients: [] }).cons)).toEqual([]);
    expect(titles(buildFoodFacts(values, { isDrink: true, ingredients: [] }).cons)).toEqual(['High in sugar']);
  });

  it('shows protein, fibre and printed vitamins as benefits only above the source thresholds', () => {
    const facts = buildFoodFacts(per100({ energyKcal: 100, proteinG: 4, fibreG: 3.5 }), {
      isDrink: false,
      ingredients: [],
      micronutrients: [
        { name: 'Calcium', amount: 120, unit: 'mg', percentRI: 15 },
        { name: 'Vitamin B12', amount: 0.3, unit: 'mcg', percentRI: 12 },
      ],
    });
    // 4 g protein x 4 kcal = 16% of 100 kcal, above the 12% source threshold.
    expect(titles(facts.benefits)).toEqual(['Source of protein', 'Source of fibre', 'Source of Calcium']);
  });

  it('gives no benefit for low protein', () => {
    expect(buildFoodFacts(per100({ energyKcal: 500, proteinG: 5 }), { isDrink: false, ingredients: [] }).benefits).toEqual([]);
  });
});

describe('what the ingredient list says (works without a nutrition table)', () => {
  const ing = (...names: string[]) => names.map((name, order) => ({ name, declaredPercent: null, order }));

  it('warns about hydrogenated fat, including the misprint "hydrogented", and adds the printed trans fat', () => {
    const facts = buildFoodFacts(per100({ transFatG: 0.1 }), { isDrink: false, ingredients: ing('Wheat flour', 'EDIBLE VEGETABLE FAT (HYDROGENTED COCONUT OIL, INS 322)') });
    const hydro = facts.cons.find((c) => c.title === 'Contains hydrogenated fat');
    expect(hydro?.text).toContain('HYDROGENTED COCONUT OIL');
    expect(hydro?.text).toContain('0.1 g of trans fat per 100 g');
  });

  it('does not take "non-hydrogenated" or "no added colour" as the thing itself', () => {
    const facts = buildFoodFacts(null, { isDrink: false, ingredients: ing('Non-hydrogenated palm oil', 'No added colour', 'Emulsifier (322)') });
    expect(titles(facts.cons)).toEqual([]);
    expect(facts.additives.map((a) => a.printed)).toEqual(['Emulsifier (322)']);
  });

  it('calls a food ultra-processed only with two or more NOVA markers, and names them', () => {
    const one = buildFoodFacts(null, { isDrink: false, ingredients: ing('Wheat flour', 'Emulsifier (471)') });
    expect(titles(one.cons)).not.toContain('Shows signs of ultra-processing');
    const two = buildFoodFacts(null, { isDrink: false, ingredients: ing('Wheat flour', 'Emulsifier (471)', 'Artificial flavouring substances (vanilla)') });
    expect(two.cons.find((c) => c.title === 'Shows signs of ultra-processing')?.text).toContain('flavourings, emulsifiers');
  });

  it('explains each additive by what its class does, flavour enhancer before flavour', () => {
    const facts = buildFoodFacts(null, { isDrink: false, ingredients: ing('Raising agents [500(ii)]', 'Flavour enhancer (627)', 'Flour treatment agent (223)', 'Polyols [965]') });
    expect(facts.additives.map((a) => a.meaning)).toEqual([
      'Makes the dough rise, like baking soda.',
      'Makes it taste stronger (for example MSG).',
      'Helps the dough handle and bake.',
      'Sugar alcohols. Sweet with fewer calories; eating a lot can upset the stomach.',
    ]);
  });

  it('names only the matching part of a long compound ingredient', () => {
    const facts = buildFoodFacts(null, {
      isDrink: false,
      ingredients: ing('Dark chocolate chips [Sugar, Hydrogenated vegetable oil (Vanaspati), Cocoa solids, Emulsifier (322), Nature identical flavouring substances]'),
    });
    expect(facts.cons.find((c) => c.title === 'Has added sugar')?.text).toBe('The ingredient list includes Sugar.');
    expect(facts.cons.find((c) => c.title === 'Contains hydrogenated fat')?.text).toContain('includes Hydrogenated vegetable oil (Vanaspati).');
  });

  it('gives no number-based facts without a table', () => {
    const facts = buildFoodFacts(null, { isDrink: false, ingredients: ing('Wheat flour') });
    expect(facts).toEqual({ benefits: [], cons: [], additives: [] });
  });
});
