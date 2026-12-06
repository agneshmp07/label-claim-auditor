import { describe, expect, it } from 'vitest';
import { toPack } from '../eval/real/audit-off';

describe('Open Food Facts converter', () => {
  const pack = toPack({
    code: '1', brands: 'Acme, Acme Foods', product_name: 'Oat Cookies', offCategory: 'biscuits',
    labels_tags: ['en:no-added-sugar', 'en:vegetarian', 'en:no-sugar-added'],
    ingredients: [
      { text: 'Oats', percent: 40 },
      { text: 'Edible vegetable oil', ingredients: [{ text: 'Palm oil' }] },
      { text: 'Preservative (INS 211)' },
    ],
    nutriments: { 'energy-kcal_100g': 450, 'sodium_100g': 0.25, 'cholesterol_100g': 0.004 },
    serving_size: '25 g (3 biscuits)',
  });

  it('maps claim tags to our wording once and skips tags that are not claims', () => {
    expect(pack.claims.map((c) => c.text)).toEqual(['No added sugar']);
  });

  it('keeps only declared percentages and keeps sub-ingredients in the name', () => {
    expect(pack.ingredients.map((i) => [i.name, i.declaredPercent])).toEqual([
      ['Oats', 40], ['Edible vegetable oil (Palm oil)', null], ['Preservative (INS 211)', null],
    ]);
  });

  it('converts grams of sodium and cholesterol to mg and reads the serving', () => {
    expect(pack.nutrition).toMatchObject({ basis: 'per_100g', energyKcal: 450, sodiumMg: 250, cholesterolMg: 4, fatG: null, servingSizeG: 25, servingUnit: 'g' });
    expect(pack.productName).toBe('Acme Oat Cookies');
    expect(pack.category).toBe('biscuits');
  });
});
