import { describe, expect, it } from 'vitest';
import type { ReferenceValues } from '../src/config';
import { checkConsistency, NUTRIENTS, toPer100g, type Per100g } from '../src/nutrition/normalise';
import { portionGuidance } from '../src/screening/portion';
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

const ref = (over: Partial<ReferenceValues['dailyLimits']> = {}): ReferenceValues => ({
  status: 'TEST',
  dailyLimits: { sugarG: 50, satFatG: 20, sodiumMg: 2000, ...over },
  allowance: { value: 0.25, status: 'ASSUMPTION' },
  refusal: { kcalReconciliationTolerance: 0.15 },
  extraction: { minOcrConfidence: 0.7, minFlagPhotoEdgePx: 800, status: 'ASSUMPTION' },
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

describe('portionGuidance', () => {
  // The brief's worked example: a 30 g serving with 8 g sugar, 3 g saturated fat and 120 mg sodium.
  const per = blank({ sugarsG: 80 / 3, satFatG: 10, sodiumMg: 400 });
  const adult = { ageYears: 30 };

  it("matches the brief's worked example: 1 serving a day, limited by sugar", () => {
    const result = portionGuidance(per, 30, adult, ref({ satFatG: 22 }));
    expect(result).toMatchObject({ status: 'ok', servingsPerDay: 1, limiting: 'sugarG' });
    if (result.status !== 'ok') return;
    expect(result.headline).toContain('Up to 1 serving a day');
    expect(result.maths.find((m) => m.limit === 'sugarG')?.servingsAllowed).toBe(1.56);
    expect(result.maths.find((m) => m.limit === 'satFatG')?.servingsAllowed).toBe(1.83);
  });

  it('says less than one serving when one serving is over the allowance', () => {
    const result = portionGuidance(blank({ sugarsG: 100, satFatG: 1, sodiumMg: 10 }), 100, adult, ref());
    expect(result).toMatchObject({ status: 'ok', servingsPerDay: 0 });
    if (result.status === 'ok') expect(result.headline).toContain('Less than one serving');
  });

  it('refuses when age is not given', () => {
    expect(portionGuidance(per, 30, {}, ref()).status).toBe('refused');
  });

  it('refuses for under-18s, pregnancy, breastfeeding and listed conditions', () => {
    expect(portionGuidance(per, 30, { ageYears: 16 }, ref())).toMatchObject({ status: 'refused' });
    expect(portionGuidance(per, 30, { ageYears: 30, pregnant: true }, ref())).toMatchObject({ status: 'refused' });
    expect(portionGuidance(per, 30, { ageYears: 30, breastfeeding: true }, ref())).toMatchObject({ status: 'refused' });
    expect(portionGuidance(per, 30, { ageYears: 30, conditions: ['diabetes'] }, ref())).toMatchObject({ status: 'refused' });
  });

  it('refuses and warns when an allergen is in the ingredient list', () => {
    const ingredients = [{ name: 'Wheat flour (Atta)', declaredPercent: null, order: 0 }];
    const result = portionGuidance(per, 30, { ageYears: 30, allergens: ['gluten'] }, ref(), { ingredients });
    expect(result.status).toBe('refused');
    expect(result.allergenWarnings?.[0]).toContain('Wheat flour');
  });

  it("refuses when the label's numbers don't add up", () => {
    const result = portionGuidance(per, 30, adult, ref(), { dataIssues: ['Declared energy does not match.'] });
    expect(result.status).toBe('refused');
  });

  it('refuses when daily limits are not set', () => {
    const result = portionGuidance(per, 30, adult, ref({ sugarG: null, satFatG: null, sodiumMg: null }));
    expect(result).toMatchObject({ status: 'refused' });
  });

  it('treats saturated fat as 0 when the pack prints 0 g total fat and no saturated-fat row', () => {
    // Real coconut water pack: 150 ml, 4.6 g sugars (0 added), 0 g fat, 25 mg sodium per 100 ml.
    const coconut = blank({ sugarsG: 4.6, addedSugarsG: 0, fatG: 0, sodiumMg: 25 });
    const result = portionGuidance(coconut, 150, adult, ref());
    expect(result).toMatchObject({ status: 'ok', servingsPerDay: 3 });
  });

  it('refuses when the serving size or a needed nutrient is missing', () => {
    expect(portionGuidance(per, null, adult, ref())).toMatchObject({ status: 'refused' });
    expect(portionGuidance(blank({ sugarsG: 10, satFatG: 1 }), 30, adult, ref())).toMatchObject({ status: 'refused' });
  });
});
