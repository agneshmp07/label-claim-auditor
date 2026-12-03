import { loadYaml } from '../config';
import type { ExtractedPack } from '../schema';
import { CONCENTRATE, roundingMargin, type Flag, type NotSettled, type Rule } from './engine';

type NutrientField = 'energyKcal' | 'fatG' | 'satFatG' | 'sugarsG' | 'addedSugarsG' | 'sodiumMg' | 'fibreG';

interface ClaimDef {
  id: string;
  label: string;
  patterns: string[];
  nutrient: NutrientField;
  unit: string;
  max?: { solid?: number; liquid?: number };
  min?: { solid?: number; liquid?: number; per100kcal?: number };
  maxEnergyPercent?: { percent: number; kcalPerGram: number };
}

export interface NutrientClaimsConfig {
  schedule: string;
  claims: ClaimDef[];
  noAddedSugar: {
    patterns: string[];
    sugarIngredients: string[];
    sugarContainingIngredients: string[];
    naturalSugarsStatement: string;
  };
}

export const loadNutrientClaims = (): NutrientClaimsConfig => loadYaml<NutrientClaimsConfig>('rules/nutrient_claims.yaml');

const DRINK_CATEGORIES = new Set(['dairy_drinks', 'juices']);

/** Liquids use the per-100 ml limits. A serving printed in ml, or a drink category, means liquid. */
export function isLiquid(pack: ExtractedPack): boolean {
  return pack.nutrition?.servingUnit === 'ml' || DRINK_CATEGORIES.has(pack.category);
}

const NAMES: Record<NutrientField, string> = {
  energyKcal: 'energy',
  fatG: 'fat',
  satFatG: 'saturated fat',
  sugarsG: 'sugars',
  addedSugarsG: 'added sugars',
  sodiumMg: 'sodium',
  fibreG: 'fibre',
};

type Reading = { ok: true; value: number; margin: number } | { ok: false; reason: string };

/**
 * The per-100 g/ml figure and its rounding margin, from the table as printed.
 * A per-serving table is scaled by 100 / serving size, and so is its margin.
 */
function reading(pack: ExtractedPack, field: NutrientField): Reading {
  const table = pack.nutrition;
  if (!table) return { ok: false, reason: 'no nutrition table was read' };
  const raw = table[field];
  if (raw === null || raw === undefined) return { ok: false, reason: `the table does not print ${NAMES[field]}` };
  if (table.basis === 'per_100g') return { ok: true, value: raw, margin: roundingMargin(raw) };
  if (!table.servingSizeG) return { ok: false, reason: 'the table is per serving and no serving size is printed' };
  const factor = 100 / table.servingSizeG;
  return { ok: true, value: raw * factor, margin: roundingMargin(raw) * factor };
}

const fmt = (n: number) => String(Math.round(n * 100) / 100);
const matches = (patterns: string[], text: string) => patterns.some((p) => new RegExp(p, 'i').test(text));
const wordRe = (w: string) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?\\b`, 'i');

interface Results {
  flags: Flag[];
  notSettled: NotSettled[];
  /** Claims checked against the rule and found to hold, with the figures that show it. */
  passed: NotSettled[];
}

/**
 * Nutrient content claims ("low calorie", "low fat", "sugar free"...) against Schedule I.
 * A claim is flagged only when the printed figure breaks the limit even after rounding.
 */
export function nutrientClaimResults(pack: ExtractedPack, rule: Rule, cfg = loadNutrientClaims()): Results {
  const out: Results = { flags: [], notSettled: [], passed: [] };
  const liquid = isLiquid(pack);
  const state = liquid ? 'liquid' : 'solid';
  const per = liquid ? '100 ml' : '100 g';
  const flag = (claimText: string, evidence: string) =>
    out.flags.push({ ruleId: rule.id, claimText, evidence, clause: rule.clause, clauseVerified: rule.clauseVerified, sourceUrl: rule.sourceUrl, against: 'nutrition table' });
  const unsettled = (claimText: string, evidence: string) => out.notSettled.push({ ruleId: rule.id, claimText, evidence });
  const pass = (claimText: string, evidence: string) => out.passed.push({ ruleId: rule.id, claimText, evidence });

  for (const claim of pack.claims) {
    const def = cfg.claims.find((d) => matches(d.patterns, claim.text));
    if (!def) continue;
    const limit = def.max?.[state];
    const floor = def.min;
    if (def.max && limit === undefined) continue; // the Schedule sets no condition for this state
    const r = reading(pack, def.nutrient);
    if (!r.ok) {
      unsettled(claim.text, `"${claim.text}" could not be checked: ${r.reason}.`);
      continue;
    }
    const shown = `${fmt(r.value)} ${def.unit} of ${NAMES[def.nutrient]} per ${per}`;

    if (limit !== undefined) {
      if (r.value - r.margin > limit) {
        flag(claim.text, `Claim "${claim.text}" but the pack's own table gives ${shown}. ${cfg.schedule} allows "${def.label}" only up to ${limit} ${def.unit} per ${per}.`);
      } else if (r.value > limit) {
        unsettled(claim.text, `"${claim.text}": ${shown} is just over the ${limit} ${def.unit} limit, but within the rounding of the printed figure.`);
      } else {
        let energyOk = true;
        if (def.maxEnergyPercent) {
          const e = reading(pack, 'energyKcal');
          if (e.ok && e.value > 0) {
            const { percent, kcalPerGram } = def.maxEnergyPercent;
            const lowest = (((r.value - r.margin) * kcalPerGram) / (e.value + e.margin)) * 100;
            if (lowest > percent) {
              energyOk = false;
              flag(claim.text, `Claim "${claim.text}" but ${NAMES[def.nutrient]} gives about ${Math.round((r.value * kcalPerGram * 100) / e.value)}% of the energy. ${cfg.schedule} allows "${def.label}" only when it is no more than ${percent}% of the energy.`);
            }
          }
        }
        if (energyOk) pass(claim.text, `${shown}, within the ${limit} ${def.unit} limit for "${def.label}".`);
      }
      continue;
    }

    if (floor) {
      const base = floor[state];
      if (base !== undefined && r.value + r.margin >= base) {
        pass(claim.text, `${shown}, meeting the ${base} ${def.unit} minimum for "${def.label}".`);
        continue;
      }
      let energyChecked = floor.per100kcal === undefined;
      if (floor.per100kcal !== undefined) {
        const e = reading(pack, 'energyKcal');
        if (e.ok && e.value - e.margin > 0) {
          energyChecked = true;
          if (((r.value + r.margin) / (e.value - e.margin)) * 100 >= floor.per100kcal) {
            pass(claim.text, `${shown}, which meets the ${floor.per100kcal} ${def.unit} per 100 kcal minimum for "${def.label}".`);
            continue;
          }
        }
      }
      const needs = [base !== undefined ? `${base} ${def.unit} per ${per}` : null, floor.per100kcal !== undefined ? `${floor.per100kcal} ${def.unit} per 100 kcal` : null]
        .filter(Boolean)
        .join(' or ');
      if (!energyChecked) {
        unsettled(claim.text, `"${claim.text}": ${shown} is below ${needs.split(' or ')[0]}, and the energy needed for the other test is not printed.`);
      } else {
        flag(claim.text, `Claim "${claim.text}" but the pack's own table gives ${shown}. ${cfg.schedule} needs at least ${needs} for "${def.label}".`);
      }
    }
  }
  return out;
}

/** "No added sugar" against regulation 6(1). Ingredients and the table can flag; what the label can't show is reported, not flagged. */
export function noAddedSugarResults(pack: ExtractedPack, rule: Rule, cfg = loadNutrientClaims()): Results {
  const out: Results = { flags: [], notSettled: [], passed: [] };
  const def = cfg.noAddedSugar;
  const per = isLiquid(pack) ? '100 ml' : '100 g';

  for (const claim of pack.claims) {
    if (!matches(def.patterns, claim.text)) continue;
    const reasons: string[] = [];
    let against: Flag['against'] = 'ingredients';

    // Sugar alcohols (polyols) and "sugar-free" ingredients are not added sugars; matching them would be a false flag.
    const sugars = pack.ingredients.filter(
      (i) => !/\bsugar[\s-]?(alcohols?|free)\b/i.test(i.name) && def.sugarIngredients.some((w) => wordRe(w).test(i.name)),
    );
    if (sugars.length) reasons.push(`the ingredient list includes ${sugars.map((i) => i.name).join(', ')}`);
    const containing = pack.ingredients.filter(
      (i) => !sugars.includes(i) && def.sugarContainingIngredients.some((w) => wordRe(w).test(i.name)),
    );
    if (containing.length) reasons.push(`the ingredient list includes ${containing.map((i) => i.name).join(', ')}, which contain sugars`);
    const added = reading(pack, 'addedSugarsG');
    if (added.ok && added.value - added.margin > 0) {
      reasons.push(`the nutrition table declares ${fmt(added.value)} g of added sugars per ${per}`);
      if (!reasons[0]?.startsWith('the ingredient')) against = 'nutrition table';
    }

    if (reasons.length) {
      out.flags.push({
        ruleId: rule.id,
        claimText: claim.text,
        evidence: `Claim "${claim.text}" but ${reasons.join(', and ')}. Regulation 6(1) allows this claim only when no sugars, and no ingredients containing sugars, have been added.`,
        clause: rule.clause,
        clauseVerified: rule.clauseVerified,
        sourceUrl: rule.sourceUrl,
        against,
      });
      continue;
    }

    const before = out.notSettled.length;
    // 6(1)(a)(iii): concentrated juice used in place of sugar. The label can't show whether it was reconstituted.
    const concentrates = pack.ingredients.filter((i) => CONCENTRATE.test(i.name));
    const reconstituted =
      pack.ingredients.some((i) => /^\s*water\b/i.test(i.name)) || pack.claims.some((c) => /reconstitut/i.test(c.text));
    if (concentrates.length && !reconstituted) {
      out.notSettled.push({
        ruleId: rule.id,
        claimText: claim.text,
        evidence: `"${claim.text}": the pack uses ${concentrates.map((i) => i.name).join(', ')}. Regulation 6(1) does not allow concentrated juice used in place of sugar, and the label does not show whether it was reconstituted.`,
      });
    }

    // 6(1)(b): naturally present sugars need a statement on the label.
    const total = reading(pack, 'sugarsG');
    const stated = pack.claims.some((c) => new RegExp(def.naturalSugarsStatement, 'i').test(c.text));
    if (total.ok && total.value - total.margin > 0 && !stated) {
      out.notSettled.push({
        ruleId: rule.id,
        claimText: claim.text,
        evidence: `"${claim.text}": the table shows ${fmt(total.value)} g of sugars per ${per}. When sugars occur naturally, regulation 6(1)(b) requires the label to say "CONTAINS NATURALLY OCCURRING SUGARS". We did not find that line in the photos, so check the pack.`,
      });
    }

    if (out.notSettled.length === before && pack.ingredients.length > 0) {
      const parts = ['No sugar or sugar-containing ingredient is listed'];
      if (added.ok) parts.push(`the table shows ${fmt(added.value)} g of added sugars per ${per}`);
      if (stated) parts.push('the label says the sugars occur naturally');
      out.passed.push({ ruleId: rule.id, claimText: claim.text, evidence: `${parts.join(', ')}.` });
    }
  }
  return out;
}
