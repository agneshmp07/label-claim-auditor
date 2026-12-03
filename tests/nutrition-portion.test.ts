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
  extraction: { minOcrConfidence: 0.7, status: 'ASSUMPTION' },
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

  it('skips checks when a value is missing rather than failing', () => {
    expect(checkConsistency(blank({ energyKcal: 600, proteinG: 10 })).ok).toBe(true);
  });
});

describe('portionGuidance', () => {
  const per = blank({ sugarsG: 20, satFatG: 5, sodiumMg: 400 });

  it('refuses when age is not given', () => {
    expect(portionGuidance(per, 30, {}, ref()).status).toBe('refused');
  });

  it('refuses for under-18s, pregnancy and listed conditions', () => {
    expect(portionGuidance(per, 30, { ageYears: 16 }, ref())).toMatchObject({ status: 'refused' });
    expect(portionGuidance(per, 30, { ageYears: 30, pregnant: true }, ref())).toMatchObject({ status: 'refused' });
    expect(
      portionGuidance(per, 30, { ageYears: 30, conditions: ['diabetes'] }, ref()),
    ).toMatchObject({ status: 'refused' });
  });

  it('refuses while the shipped daily limits are unverified (all null)', () => {
    const shipped: ReferenceValues = ref({ sugarG: null, satFatG: null, sodiumMg: null });
    const result = portionGuidance(per, 30, { ageYears: 30 }, shipped);
    expect(result).toMatchObject({ status: 'refused' });
    if (result.status === 'refused') expect(result.reason).toContain('not been verified');
  });

  it('refuses when the serving size is missing', () => {
    expect(portionGuidance(per, null, { ageYears: 30 }, ref())).toMatchObject({ status: 'refused' });
  });

  it('works out the share of each daily limit for an adult', () => {
    const result = portionGuidance(per, 30, { ageYears: 30 }, ref());
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    const sugar = result.shares.find((s) => s.limit === 'sugarG');
    // 20 g per 100 g over 30 g = 6 g; 6 / 50 g = 12%
    expect(sugar?.percentOfDailyLimit).toBe(12);
    expect(sugar?.overAllowance).toBe(false);
  });

  it('marks a share above the allowance', () => {
    const heavy = blank({ sugarsG: 100 });
    const result = portionGuidance(heavy, 100, { ageYears: 30 }, ref());
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.shares[0]?.overAllowance).toBe(true);
  });
});
