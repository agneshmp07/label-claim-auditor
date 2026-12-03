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
