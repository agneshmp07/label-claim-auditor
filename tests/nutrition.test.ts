import { describe, expect, it } from 'vitest';
import { checkConsistency, NUTRIENTS, toPer100g, type Per100g } from '../src/nutrition/normalise';
import type { NutritionPanel } from '../src/schema';

const blank = (over: Partial<Per100g> = {}): Per100g => {
  const out = {} as Per100g;
  for (const n of NUTRIENTS) out[n] = null;
  return { ...out, ...over };
};

const panel = (over: Partial<NutritionPanel> = {}): NutritionPanel => ({
  basis: 'per_100g',
  servingSizeG: null,
  servingUnit: 'g',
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

describe('toPer100g', () => {
  it('converts a per-serving label using the serving size', () => {
    const result = toPer100g(panel({ basis: 'per_serving', servingSizeG: 30, sugarsG: 6 }));
    expect(result.ok && result.per100g.sugarsG).toBe(20);
  });

  it('leaves a per-100 g label unchanged', () => {
    const result = toPer100g(panel({ sugarsG: 12.5 }));
    expect(result.ok && result.per100g.sugarsG).toBe(12.5);
  });

  it('refuses a per-serving label with no serving size', () => {
    const result = toPer100g(panel({ basis: 'per_serving', sugarsG: 6 }));
    expect(result.ok).toBe(false);
  });
});

describe('checkConsistency', () => {
  it('accepts energy within tolerance of the Atwater estimate', () => {
    // 4*10 + 4*60 + 9*15 = 415 kcal, declared 400: deviation 3.75%
    const p = blank({ energyKcal: 400, proteinG: 10, carbsG: 60, fatG: 15 });
    expect(checkConsistency(p, 0.15).ok).toBe(true);
  });

  it('flags energy far from the macronutrient estimate', () => {
    const p = blank({ energyKcal: 600, proteinG: 10, carbsG: 60, fatG: 15 });
    const result = checkConsistency(p, 0.15);
    expect(result.ok).toBe(false);
    expect(result.issues[0]).toContain('does not match');
  });

  it('flags sugars above total carbohydrate', () => {
    expect(checkConsistency(blank({ sugarsG: 30, carbsG: 20 })).issues).toContain(
      'Sugars are higher than total carbohydrate.',
    );
  });

  it('allows a part just above its whole when rounding explains it (sugars 6.4 g, carbohydrate 6.3 g, a real pack)', () => {
    expect(checkConsistency(blank({ sugarsG: 6.4, carbsG: 6.3 })).ok).toBe(true);
    expect(checkConsistency(blank({ sugarsG: 6.5, carbsG: 6.3 })).ok).toBe(false);
  });

  it('skips checks when a value is missing rather than failing', () => {
    expect(checkConsistency(blank({ energyKcal: 600, proteinG: 10 })).ok).toBe(true);
  });
});
