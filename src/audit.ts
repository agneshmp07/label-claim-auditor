import { draftComplaint } from './complaint';
import { categoryStatus } from './config';
import { buildFoodFacts, type FoodFacts } from './nutrition/facts';
import { checkConsistency, toPer100g, type Per100g } from './nutrition/normalise';
import { buildNutritionView, type NutritionRow } from './nutrition/view';
import { describeFlag, evaluateNotSettled, evaluatePack, evaluatePassed, type Flag, type NotSettled } from './rules/engine';
import { isLiquid } from './rules/nutrientClaims';
import type { ExtractedPack, NutritionPanel } from './schema';
import { portionGuidance, type PortionResult, type Profile } from './screening/portion';

export interface AuditReport {
  status: 'audited' | 'unsupported_category';
  category: string;
  productName: string | null;
  /** Every claim read from the pack, so the reader sees what was found. */
  claims: string[];
  /** Each flag carries a complaint draft the shopper can copy. Nothing is sent. */
  flags: Array<Flag & { description: string; complaint: string }>;
  /** Claims the rounding on the pack cannot settle. Shown to the reader, never flagged. */
  notSettled: NotSettled[];
  /** Claims a rule checked and found to hold, with the evidence. */
  passed: NotSettled[];
  /** What the table says, on a shared basis. Null when no table was read. */
  nutritionView: NutritionRow[] | null;
  /** Benefits and cons from the lookup table. Null when no table was read. */
  facts: FoodFacts | null;
  /** Vitamins and minerals exactly as printed, on the table's own basis. */
  micronutrients: { basis: NutritionPanel['basis']; items: NonNullable<NutritionPanel['micronutrients']> } | null;
  nutrition: {
    per100g: Per100g | null;
    issues: string[];
    note: string | null;
    /** Serving size as printed, or null when the pack prints none. */
    serving: { size: number; unit: 'g' | 'ml' } | null;
  };
  /** Null when no profile was given, so no portion is worked out. */
  portion: PortionResult | null;
}

/**
 * Runs every deterministic check on an extracted pack. Only categories enabled
 * in config/categories.yaml (status "demo") are audited; the rest are refused.
 */
export function auditPack(pack: ExtractedPack, opts: { profile?: Profile } = {}): AuditReport {
  const claims = pack.claims.map((c) => c.text);
  const productName = pack.productName ?? null;
  if (categoryStatus(pack.category) !== 'demo') {
    return {
      status: 'unsupported_category',
      category: pack.category,
      productName,
      claims,
      flags: [],
      notSettled: [],
      passed: [],
      nutritionView: null,
      facts: null,
      micronutrients: null,
      nutrition: { per100g: null, issues: [], note: 'This category is not enabled for auditing yet.', serving: null },
      portion: null,
    };
  }

  const flags = evaluatePack(pack).map((flag) => ({
    ...flag,
    description: describeFlag(flag),
    complaint: draftComplaint(flag, productName ?? 'this product'),
  }));
  const notSettled = evaluateNotSettled(pack);
  const passed = evaluatePassed(pack);

  let per100g: Per100g | null = null;
  let issues: string[] = [];
  let note: string | null = null;
  const servingG: number | null = pack.nutrition?.servingSizeG ?? null;
  const isDrink = isLiquid(pack);

  if (pack.nutrition) {
    const normalised = toPer100g(pack.nutrition);
    if (normalised.ok) {
      per100g = normalised.per100g;
      issues = checkConsistency(per100g).issues;
    } else {
      note = normalised.reason;
    }
    if (pack.nutrition.servingUnit === 'ml' && servingG !== null) {
      // Density is assumed to be 1 g/ml, which is close for milk-based drinks.
      note = 'The serving is printed in ml and is treated as grams for portion maths.';
    }
  }

  let portion: PortionResult | null = null;
  if (opts.profile) {
    portion =
      per100g === null
        ? { status: 'refused', reason: note ?? 'No nutrition table was read from the pack.' }
        : portionGuidance(per100g, servingG, opts.profile, undefined, { dataIssues: issues, ingredients: pack.ingredients });
  }

  const micros = pack.nutrition?.micronutrients ?? [];
  return {
    status: 'audited',
    category: pack.category,
    productName,
    claims,
    flags,
    notSettled,
    passed,
    nutritionView: per100g === null ? null : buildNutritionView(per100g, servingG, pack.nutrition?.percentRI),
    facts: per100g === null ? null : buildFoodFacts(per100g, { isDrink, ingredients: pack.ingredients, micronutrients: micros }),
    micronutrients: pack.nutrition && micros.length > 0 ? { basis: pack.nutrition.basis, items: micros } : null,
    nutrition: {
      per100g,
      issues,
      note,
      serving: servingG === null ? null : { size: servingG, unit: pack.nutrition?.servingUnit ?? 'g' },
    },
    portion,
  };
}
