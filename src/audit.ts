import { categoryStatus } from './config';
import { checkConsistency, toPer100g, type Per100g } from './nutrition/normalise';
import { buildNutritionView, type NutritionRow } from './nutrition/view';
import { describeFlag, evaluateNotSettled, evaluatePack, type Flag, type NotSettled } from './rules/engine';
import type { ExtractedPack } from './schema';
import { portionGuidance, type PortionResult, type Profile } from './screening/portion';

export interface AuditReport {
  status: 'audited' | 'unsupported_category';
  category: string;
  flags: Array<Flag & { description: string }>;
  /** Claims the rounding on the pack cannot settle. Shown to the reader, never flagged. */
  notSettled: NotSettled[];
  /** What the table says, on a shared basis. Numbers and plain definitions only. Null when no table was read. */
  nutritionView: NutritionRow[] | null;
  nutrition: {
    per100g: Per100g | null;
    issues: string[];
    note: string | null;
  };
  /** Null when no profile was given, so no portion is worked out. */
  portion: PortionResult | null;
}

/**
 * Runs every deterministic check on an extracted pack. Only categories enabled
 * in config/categories.yaml (status "demo") are audited; the rest are refused.
 */
export function auditPack(pack: ExtractedPack, opts: { profile?: Profile } = {}): AuditReport {
  if (categoryStatus(pack.category) !== 'demo') {
    return {
      status: 'unsupported_category',
      category: pack.category,
      flags: [],
      notSettled: [],
      nutritionView: null,
      nutrition: { per100g: null, issues: [], note: 'This category is not enabled for auditing yet.' },
      portion: null,
    };
  }

  const flags = evaluatePack(pack).map((flag) => ({ ...flag, description: describeFlag(flag) }));
  const notSettled = evaluateNotSettled(pack);

  let per100g: Per100g | null = null;
  let issues: string[] = [];
  let note: string | null = null;
  let servingG: number | null = pack.nutrition?.servingSizeG ?? null;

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
        ? { status: 'refused', reason: note ?? 'No nutrition panel was read from the pack.' }
        : portionGuidance(per100g, servingG, opts.profile);
  }

  return {
    status: 'audited',
    category: pack.category,
    flags,
    notSettled,
    nutritionView: per100g === null ? null : buildNutritionView(per100g, servingG, pack.nutrition?.percentRI),
    nutrition: { per100g, issues, note },
    portion,
  };
}
