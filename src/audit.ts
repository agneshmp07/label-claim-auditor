import { draftComplaint, licenceNumbers } from './complaint.js';
import { categoryStatus } from './config.js';
import { buildFoodFacts, type FoodFacts } from './nutrition/facts.js';
import { checkConsistency, toPer100g, type Per100g } from './nutrition/normalise.js';
import { buildNutritionView, type NutritionRow } from './nutrition/view.js';
import { describeFlag, evaluateAll, type Flag, type NotSettled } from './rules/engine.js';
import { isLiquid } from './rules/nutrientClaims.js';
import type { ExtractedPack, NutritionPanel } from './schema.js';
import { portionGuidance, type PortionResult, type Profile } from './screening/portion.js';

export interface AuditReport {
  status: 'audited' | 'unsupported_category';
  category: string;
  productName: string | null;
  /** 14-digit FSSAI licence or registration numbers read from the pack. FSSAI asks for one in a complaint. */
  fssaiLicences: string[];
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

  // A category the rules are not set up for: no claim is checked, but what the table says is still shown.
  if (categoryStatus(pack.category) !== 'demo') {
    return {
      status: 'unsupported_category',
      category: pack.category,
      productName,
      fssaiLicences: licenceNumbers(pack.fssaiLicences),
      claims,
      flags: [],
      notSettled: [],
      passed: [],
      nutritionView: per100g === null ? null : buildNutritionView(per100g, servingG, pack.nutrition?.percentRI),
      facts: buildFoodFacts(per100g, { isDrink, ingredients: pack.ingredients, micronutrients: pack.nutrition?.micronutrients ?? [] }),
      micronutrients: null,
      nutrition: { per100g, issues, note: note ?? 'This category is not enabled for auditing yet.', serving: servingG === null ? null : { size: servingG, unit: pack.nutrition?.servingUnit ?? 'g' } },
      portion,
    };
  }

  const results = evaluateAll(pack);
  const { notSettled, passed } = results;
  // A table whose own figures don't add up was likely misread (a real blurred pack: added sugars read above total
  // sugars), so nothing is flagged on its figures; the claim is reported with the reason.
  const tableFlags = issues.length > 0 ? results.flags.filter((f) => f.against === 'nutrition table') : [];
  for (const f of tableFlags) {
    notSettled.push({ ruleId: f.ruleId, claimText: f.claimText, evidence: `${f.evidence} But the table's own figures don't add up (${issues.join(' ')}), so it may have been misread or misprinted. Not flagged.` });
  }
  const flags = results.flags.filter((f) => !tableFlags.includes(f)).map((flag) => ({
    ...flag,
    description: describeFlag(flag),
    complaint: draftComplaint(flag, productName ?? 'this product', licenceNumbers(pack.fssaiLicences)),
  }));

  const micros = pack.nutrition?.micronutrients ?? [];
  return {
    status: 'audited',
    category: pack.category,
    productName,
    fssaiLicences: licenceNumbers(pack.fssaiLicences),
    claims,
    flags,
    notSettled,
    passed,
    nutritionView: per100g === null ? null : sugarShareWhenDisputed(buildNutritionView(per100g, servingG, pack.nutrition?.percentRI), flags, per100g, servingG),
    facts: buildFoodFacts(per100g, { isDrink, ingredients: pack.ingredients, micronutrients: micros }),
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

/**
 * The daily sugar limit is for added sugar, so total sugar stands in only when no added-sugar figure is printed.
 * When the pack's "no added sugar" claim is flagged, its printed added-sugar figure is the one in doubt (a real pack
 * prints 0 g and lists jaggery): total sugar then gets the day's share too, so the page doesn't show 0%.
 */
function sugarShareWhenDisputed(rows: NutritionRow[], flags: Flag[], per100g: Per100g, servingG: number | null): NutritionRow[] {
  if (!flags.some((f) => f.ruleId === 'R-NO-ADDED-SUGAR') || per100g.addedSugarsG === null) return rows;
  const standIn = buildNutritionView({ ...per100g, addedSugarsG: null }, servingG, undefined).find((r) => r.key === 'sugars');
  return rows.map((r) => (r.key === 'sugars' && standIn ? { ...r, percentOfDailyLimit: standIn.percentOfDailyLimit } : r));
}
