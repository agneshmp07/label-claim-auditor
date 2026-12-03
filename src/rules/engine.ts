import { loadYaml } from '../config';
import type { ExtractedPack } from '../schema';
import { parsePercentClaim } from './claimParser';
import { findRestrictedDescriptors, findUnqualifiedHundred } from './descriptors';
import { noAddedSugarResults, nutrientClaimResults } from './nutrientClaims';

export type RuleStatus = 'active' | 'NEEDS_HUMAN_VERIFICATION';

export interface Rule {
  id: string;
  type: string;
  status: RuleStatus;
  description: string;
  /** Clause reference. null until a person fills it in from the regulation text. */
  clause: string | null;
  /** Where the clause text was checked (document and page). Set before a person confirms it. */
  clauseSource?: string;
  /** True only after a person has confirmed the clause. */
  clauseVerified: boolean;
  sourceUrl: string;
  effectiveDate: string | null;
  version: number;
  notes?: string;
  /** Restricted words, for restricted-descriptor rules only. */
  terms?: string[];
}

export interface Flag {
  ruleId: string;
  claimText: string;
  evidence: string;
  clause: string | null;
  clauseVerified: boolean;
  sourceUrl: string;
  /** What on the pack the claim conflicts with. Defaults to the ingredient list. */
  against?: 'ingredients' | 'nutrition table';
}

/** A claim the rules looked at but the printed figures cannot settle. Never a flag. */
export interface NotSettled {
  ruleId: string;
  claimText: string;
  evidence: string;
}

export function loadRules(): Rule[] {
  return loadYaml<{ rules: Rule[] }>('rules/claims.yaml').rules;
}

export function loadAliases(): Record<string, string[]> {
  return loadYaml<{ aliases: Record<string, string[]> }>('config/aliases.yaml').aliases;
}

/** Rules that exist but are switched off until a human verifies them. */
export function pendingRules(rules: Rule[] = loadRules()): Rule[] {
  return rules.filter((r) => r.status !== 'active');
}

/**
 * Half a unit of the last printed decimal. A printed "41" means somewhere in [40.5, 41.5).
 * Trailing zeros are invisible in a number ("41.0" reads as 41), so the margin can only be
 * too wide, never too narrow. That errs towards "not settled", not towards a false flag.
 * ASSUMPTION: the margin for ingredient percentages is not set by any rule we have checked.
 */
export function roundingMargin(value: number): number {
  const decimals = Number.isInteger(value) ? 0 : (String(value).split('.')[1] ?? '').length;
  return 0.5 * 10 ** -decimals;
}

export type PercentVerdict = 'supported' | 'contradicted' | 'within_rounding' | 'concentrate';

/**
 * A declared percentage of a concentrate measures the concentrate, not the drink once water is
 * added back ("Concentrated Coconut Water (9%)" can make 99.99% reconstituted coconut water).
 * Comparing the two would be a false flag, so such claims are never settled from the label.
 */
export const CONCENTRATE = /concentrat|\bconc\b/i;

/**
 * supported: the printed figure meets the claim.
 * contradicted: the whole rounding range is below the claim.
 * within_rounding: below the claim, but the rounding range reaches it, so nothing can be said.
 */
export function percentVerdict(declared: number, claimed: number): PercentVerdict {
  if (declared >= claimed) return 'supported';
  if (declared + roundingMargin(declared) < claimed) return 'contradicted';
  return 'within_rounding';
}

interface PercentMatch {
  claimText: string;
  percent: number;
  subject: string;
  ingredientName: string;
  declared: number;
  verdict: PercentVerdict;
}

/** Every front claim of the form "N% X" that is matched to a declared ingredient, with its verdict. */
function percentMatches(pack: ExtractedPack, aliases: Record<string, string[]>): PercentMatch[] {
  const out: PercentMatch[] = [];
  for (const claim of pack.claims) {
    const parsed = parsePercentClaim(claim.text);
    if (!parsed) continue;
    const terms = aliases[parsed.subject] ?? [parsed.subject];
    const match = pack.ingredients.find(
      (ing) => ing.declaredPercent !== null && terms.some((term) => ing.name.toLowerCase().includes(term)),
    );
    if (!match || match.declaredPercent === null) continue;
    out.push({
      claimText: claim.text,
      percent: parsed.percent,
      subject: parsed.subject,
      ingredientName: match.name,
      declared: match.declaredPercent,
      verdict: CONCENTRATE.test(match.name) ? 'concentrate' : percentVerdict(match.declaredPercent, parsed.percent),
    });
  }
  return out;
}

/**
 * Deterministic claim check. Only active rules run. A rule fires only when the whole
 * rounding range of the pack's own numbers contradicts the claim. A missing declared
 * percentage never produces a flag (we cannot verify it, so we stay silent).
 */
export function evaluatePack(
  pack: ExtractedPack,
  rules: Rule[] = loadRules(),
  aliases: Record<string, string[]> = loadAliases(),
): Flag[] {
  const flags: Flag[] = [];
  const claimTexts = pack.claims.map((c) => c.text);

  for (const rule of rules) {
    if (rule.status !== 'active') continue;

    if (rule.type === 'percent-claim-contradiction') {
      for (const m of percentMatches(pack, aliases)) {
        if (m.verdict !== 'contradicted') continue;
        flags.push({
          ruleId: rule.id,
          claimText: m.claimText,
          evidence: `Front claim "${m.claimText}" but the ingredient list declares "${m.ingredientName}" at ${m.declared}%.`,
          clause: rule.clause,
          clauseVerified: rule.clauseVerified,
          sourceUrl: rule.sourceUrl,
        });
      }
    } else if (rule.type === 'restricted-descriptor') {
      for (const hit of findRestrictedDescriptors(claimTexts, rule.terms ?? [])) {
        flags.push({
          ruleId: rule.id,
          claimText: hit.claimText,
          evidence: `Front claim "${hit.claimText}" uses the word "${hit.term}", which the labelling rules restrict.`,
          clause: rule.clause,
          clauseVerified: rule.clauseVerified,
          sourceUrl: rule.sourceUrl,
        });
      }
    } else if (rule.type === 'nutrient-content-claim') {
      flags.push(...nutrientClaimResults(pack, rule).flags);
    } else if (rule.type === 'no-added-sugar') {
      flags.push(...noAddedSugarResults(pack, rule).flags);
    } else if (rule.type === 'unqualified-hundred-percent') {
      for (const claimText of findUnqualifiedHundred(claimTexts)) {
        flags.push({
          ruleId: rule.id,
          claimText,
          evidence: `Claim "${claimText}" uses "100%", a term FSSAI has advised businesses to stop using.`,
          clause: rule.clause,
          clauseVerified: rule.clauseVerified,
          sourceUrl: rule.sourceUrl,
        });
      }
    }
  }

  return flags;
}

/** Claims the printed figures cannot settle (rounding, or a concentrate). Reported, never flagged. */
export function evaluateNotSettled(
  pack: ExtractedPack,
  rules: Rule[] = loadRules(),
  aliases: Record<string, string[]> = loadAliases(),
): NotSettled[] {
  const out: NotSettled[] = [];
  for (const rule of rules) {
    if (rule.status !== 'active') continue;
    if (rule.type === 'nutrient-content-claim') out.push(...nutrientClaimResults(pack, rule).notSettled);
    if (rule.type === 'no-added-sugar') out.push(...noAddedSugarResults(pack, rule).notSettled);
    if (rule.type !== 'percent-claim-contradiction') continue;
    for (const m of percentMatches(pack, aliases)) {
      if (m.verdict === 'within_rounding') {
        out.push({
          ruleId: rule.id,
          claimText: m.claimText,
          evidence: `Front claim "${m.claimText}" and the declared ${m.declared}% for "${m.ingredientName}" are within rounding of each other, so the pack's figures neither support nor contradict the claim.`,
        });
      } else if (m.verdict === 'concentrate') {
        out.push({
          ruleId: rule.id,
          claimText: m.claimText,
          evidence: `"${m.ingredientName}" is declared at ${m.declared}%, but that is the concentrate before water is added back, so it cannot be compared with the claim.`,
        });
      }
    }
  }
  return out;
}

/** Claims a rule checked and found to hold, with the figures that show it. */
export function evaluatePassed(
  pack: ExtractedPack,
  rules: Rule[] = loadRules(),
  aliases: Record<string, string[]> = loadAliases(),
): NotSettled[] {
  const out: NotSettled[] = [];
  for (const rule of rules) {
    if (rule.status !== 'active') continue;
    if (rule.type === 'nutrient-content-claim') out.push(...nutrientClaimResults(pack, rule).passed);
    if (rule.type === 'no-added-sugar') out.push(...noAddedSugarResults(pack, rule).passed);
    if (rule.type === 'percent-claim-contradiction') {
      for (const m of percentMatches(pack, aliases)) {
        if (m.verdict === 'supported') {
          out.push({ ruleId: rule.id, claimText: m.claimText, evidence: `The ingredient list declares "${m.ingredientName}" at ${m.declared}%.` });
        }
      }
    }
  }
  return out;
}

/** Required wording: a conflict between claim and listed values, never an accusation. */
export function describeFlag(flag: Flag): string {
  const clause = flag.clause ?? 'a clause that is pending verification';
  const what = flag.against === 'nutrition table' ? "the pack's nutrition table" : 'the listed ingredients';
  return `This claim conflicts with ${what} per ${clause}. ${flag.evidence}`;
}
