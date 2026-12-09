import { loadYaml } from '../config.js';
import type { ExtractedPack } from '../schema.js';
import { parsePercentClaim } from './claimParser.js';
import { withHindiRead } from './hindi.js';
import { fruitDrinkResults } from './fruitDrink.js';
import {
  comparativeResults,
  healthClaimResults,
  noAddedSugarResults,
  nutrientClaimResults,
  type Results,
} from './nutrientClaims.js';
import { additiveResults, healthyResults, hundredResults, noAddedSaltResults, prohibitedResults, scheduleVResults } from './wordingClaims.js';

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
}

export interface Flag {
  ruleId: string;
  claimText: string;
  evidence: string;
  clause: string | null;
  clauseVerified: boolean;
  sourceUrl: string;
  /** What on the pack the claim conflicts with. Defaults to the ingredient list. 'claim wording': the words themselves. */
  against?: 'ingredients' | 'nutrition table' | 'claim wording';
}

/** A claim the rules looked at but the printed figures cannot settle. Never a flag. */
export interface NotSettled {
  ruleId: string;
  claimText: string;
  evidence: string;
  /** Official advice rather than a rule with conditions (FSSAI's "100%" advisory). Shown for information. */
  advisory?: boolean;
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
    // "100% veg" says the food is vegetarian; it is not an amount of an ingredient ("vegetable fat").
    if (!parsed || /^(pure\s+)?(veg|vegetarian|vegan)$/.test(parsed.subject)) continue;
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


/** Rule types whose check lives in its own module and returns flags, "not settled" and passes together. */
const MODULES: Record<string, (pack: ExtractedPack, rule: Rule) => Results> = {
  'nutrient-content-claim': (p, r) => nutrientClaimResults(p, r),
  'health-claim-source': (p, r) => healthClaimResults(p, r),
  'comparative-claim': (p, r) => comparativeResults(p, r),
  'no-added-sugar': (p, r) => noAddedSugarResults(p, r),
  'no-added-salt': (p, r) => noAddedSaltResults(p, r),
  'no-added-additives': (p, r) => additiveResults(p, r),
  'healthy-descriptor': (p, r) => healthyResults(p, r),
  'restricted-descriptor': (p, r) => scheduleVResults(p, r),
  'prohibited-claims': (p, r) => prohibitedResults(p, r),
  'unqualified-hundred-percent': (p, r) => hundredResults(p, r),
  'fruit-drink-content': (p, r) => fruitDrinkResults(p, r),
};

/** The pack's own note that a percentage counts only the flour ("On % flour basis"), not the whole food. */
// "No maida added" says the 100% is about which flour (a real footnote: "#Made from wheat flour (atta). No maida added").
const FLOUR_BASIS = /\bflour[\s-]basis\b|\b(?:of|in)\s+(?:the\s+)?total\s+flour\b|%\s*of\s+(?:the\s+)?flour\b|\bno\s+maida\s+(?:is\s+)?added\b/i;

/** A footnote mark on a claim ("100% ATTA#"). The footnote can limit the claim, so it must be read before flagging. */
const FOOTNOTE = /[*#^†]/;
/** True when another claim starts with the same mark, i.e. the footnote itself was read. */
function footnoteRead(pack: ExtractedPack, claimText: string): boolean {
  const mark = FOOTNOTE.exec(claimText)![0];
  return pack.claims.some((c) => c.text !== claimText && c.text.trim().startsWith(mark));
}

/** The percentage-claim rule, in the same shape as the modules. */
function percentResults(pack: ExtractedPack, rule: Rule, aliases: Record<string, string[]>): Results {
  const out: Results = { flags: [], notSettled: [], passed: [] };
  const basisNote = pack.claims.find((c) => FLOUR_BASIS.test(c.text));
  for (const m of percentMatches(pack, aliases)) {
    if (m.verdict === 'contradicted' && basisNote) {
      out.notSettled.push({
        ruleId: rule.id,
        claimText: m.claimText,
        evidence: `Front claim "${m.claimText}" and "${m.ingredientName}" declared at ${m.declared}%, but the pack says "${basisNote.text}": the claim counts only the flour, and ${m.declared}% of the whole food can be all of its flour. Whether that note is enough to stop the claim misleading needs a person to decide.`,
      });
    } else if (m.verdict === 'contradicted' && FOOTNOTE.test(m.claimText) && !footnoteRead(pack, m.claimText)) {
      out.notSettled.push({
        ruleId: rule.id,
        claimText: m.claimText,
        evidence: `Front claim "${m.claimText}" and "${m.ingredientName}" declared at ${m.declared}%, but the claim carries a footnote mark and the footnote was not in the photos. It may limit the claim (for example "on flour basis"). Add a photo of the footnote to settle it.`,
      });
    } else if (m.verdict === 'contradicted') {
      out.flags.push({
        ruleId: rule.id,
        claimText: m.claimText,
        evidence: `Front claim "${m.claimText}" but the ingredient list declares "${m.ingredientName}" at ${m.declared}%.`,
        clause: rule.clause,
        clauseVerified: rule.clauseVerified,
        sourceUrl: rule.sourceUrl,
        against: 'ingredients',
      });
    } else if (m.verdict === 'within_rounding') {
      out.notSettled.push({
        ruleId: rule.id,
        claimText: m.claimText,
        evidence: `Front claim "${m.claimText}" and the declared ${m.declared}% for "${m.ingredientName}" are within rounding of each other, so the pack's figures neither support nor contradict the claim.`,
      });
    } else if (m.verdict === 'concentrate') {
      out.notSettled.push({
        ruleId: rule.id,
        claimText: m.claimText,
        evidence: `"${m.ingredientName}" is declared at ${m.declared}%, but that is the concentrate before water is added back, so it cannot be compared with the claim.`,
      });
    } else {
      out.passed.push({ ruleId: rule.id, claimText: m.claimText, evidence: `The ingredient list declares "${m.ingredientName}" at ${m.declared}%.` });
    }
  }
  return out;
}

/**
 * Runs every active rule once. A rule flags only when the pack's own figures or words contradict
 * the claim even after rounding. What the label can't settle is reported, never flagged.
 */
export function evaluateAll(
  pack: ExtractedPack,
  rules: Rule[] = loadRules(),
  aliases: Record<string, string[]> = loadAliases(),
): Results {
  const all: Results = { flags: [], notSettled: [], passed: [] };
  const { pack: read, back } = withHindiRead(pack);
  for (const rule of rules) {
    if (rule.status !== 'active') continue;
    const run = rule.type === 'percent-claim-contradiction' ? percentResults(read, rule, aliases) : MODULES[rule.type]?.(read, rule);
    if (!run) throw new Error(`Rule ${rule.id} has an unknown type "${rule.type}".`);
    all.flags.push(...run.flags.map(back));
    all.notSettled.push(...run.notSettled.map(back));
    all.passed.push(...run.passed.map(back));
  }
  return all;
}

export const evaluatePack = (pack: ExtractedPack, rules?: Rule[], aliases?: Record<string, string[]>): Flag[] => evaluateAll(pack, rules, aliases).flags;
export const evaluateNotSettled = (pack: ExtractedPack, rules?: Rule[], aliases?: Record<string, string[]>): NotSettled[] =>
  evaluateAll(pack, rules, aliases).notSettled;
export const evaluatePassed = (pack: ExtractedPack, rules?: Rule[], aliases?: Record<string, string[]>): NotSettled[] =>
  evaluateAll(pack, rules, aliases).passed;

/** Required wording: a conflict between claim and listed values, never an accusation. */
export function describeFlag(flag: Flag): string {
  const clause = flag.clause ?? 'a clause that is pending verification';
  if (flag.against === 'claim wording') return `This claim's wording conflicts with ${clause}. ${flag.evidence}`;
  const what = flag.against === 'nutrition table' ? "the pack's nutrition table" : 'the listed ingredients';
  return `This claim conflicts with ${what} per ${clause}. ${flag.evidence}`;
}