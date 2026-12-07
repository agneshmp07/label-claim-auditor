import { loadReferenceValues } from '../config.js';
import { roundingMargin } from '../rules/engine.js';
import type { NutritionPanel } from '../schema.js';

export const NUTRIENTS = [
  'energyKcal',
  'proteinG',
  'carbsG',
  'sugarsG',
  'addedSugarsG',
  'fatG',
  'satFatG',
  'fibreG',
  'sodiumMg',
  'transFatG',
  'cholesterolMg',
] as const;

export type Per100g = Record<(typeof NUTRIENTS)[number], number | null>;

export type NormaliseResult = { ok: true; per100g: Per100g } | { ok: false; reason: string };

const round2 = (x: number) => Math.round(x * 100) / 100;

function scale(panel: NutritionPanel, factor: number): Per100g {
  const out = {} as Per100g;
  for (const n of NUTRIENTS) {
    const v = panel[n];
    out[n] = v == null ? null : round2(v * factor);
  }
  return out;
}

/** Converts a label to a per-100 g basis. Per-serving labels need the serving size. */
export function toPer100g(panel: NutritionPanel): NormaliseResult {
  if (panel.basis === 'per_100g') return { ok: true, per100g: scale(panel, 1) };
  const serving = panel.servingSizeG;
  if (serving === null || serving <= 0) {
    return { ok: false, reason: 'Per-serving values cannot be converted without a serving size.' };
  }
  return { ok: true, per100g: scale(panel, 100 / serving) };
}

export interface ConsistencyResult {
  ok: boolean;
  issues: string[];
}

/**
 * Checks the printed numbers against each other. Energy uses the standard
 * Atwater factors (4 kcal/g protein, 4 kcal/g carbohydrate, 9 kcal/g fat).
 * A missing value skips that check: it is never treated as a failure.
 */
export function checkConsistency(
  p: Per100g,
  tolerance = loadReferenceValues().refusal.kcalReconciliationTolerance,
): ConsistencyResult {
  const issues: string[] = [];

  if (p.energyKcal !== null && p.energyKcal > 0 && p.proteinG !== null && p.carbsG !== null && p.fatG !== null) {
    const expected = 4 * p.proteinG + 4 * p.carbsG + 9 * p.fatG;
    const deviation = Math.abs(p.energyKcal - expected) / p.energyKcal;
    if (deviation > tolerance) {
      issues.push(
        `Declared energy ${p.energyKcal} kcal does not match the macronutrients (about ${round2(expected)} kcal).`,
      );
    }
  }
  // A part above its whole only counts when rounding can't explain it (sugars 6.4 g, carbohydrate 6.3 g can both be 6.35 g, a real pack).
  const above = (part: number | null, whole: number | null) =>
    part !== null && whole !== null && part - roundingMargin(part) > whole + roundingMargin(whole) + 1e-9;
  if (above(p.sugarsG, p.carbsG)) {
    issues.push('Sugars are higher than total carbohydrate.');
  }
  if (above(p.addedSugarsG, p.sugarsG)) {
    issues.push('Added sugars are higher than total sugars.');
  }
  if (above(p.satFatG, p.fatG)) {
    issues.push('Saturated fat is higher than total fat.');
  }

  return { ok: issues.length === 0, issues };
}
