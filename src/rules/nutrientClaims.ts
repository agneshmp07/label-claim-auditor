import { loadYaml } from '../config.js';
import type { ExtractedPack } from '../schema.js';
import { CONCENTRATE, roundingMargin, type Flag, type NotSettled, type Rule } from './engine.js';

type NutrientField =
  | 'energyKcal'
  | 'proteinG'
  | 'fatG'
  | 'satFatG'
  | 'transFatG'
  | 'cholesterolMg'
  | 'sugarsG'
  | 'addedSugarsG'
  | 'sodiumMg'
  | 'fibreG';
type State = 'solid' | 'liquid';
type ByState = { solid?: number; liquid?: number };
type Basis = 'per_100g' | 'per_serving';

interface ClaimDef {
  id: string;
  label: string;
  patterns: string[];
  /** Schedule II synonyms that can also be plain statements: a failing figure is reported, not flagged. */
  softPatterns?: string[];
  /** Wording that may be a standard product name ("low fat paneer"): reported, never flagged. */
  standardNames?: string;
  nutrient: NutrientField;
  unit: string;
  max?: ByState;
  lessThan?: ByState;
  min?: ByState & { per100kcal?: number };
  /** Minimum as % of RDA, read from the pack's own printed %RDA. */
  rda?: ByState & { riKey: string; per100kcal?: number };
  also?: Array<{ nutrient: NutrientField; unit: string; max: ByState }>;
  energyPercent?: { nutrient: NutrientField; percent: number; kcalPerGram: number };
}

interface LabOnlyDef {
  id: string;
  label: string;
  patterns: string[];
  condition: string;
  contradictedBy?: string[];
  notContradictedBy?: string[];
}

export interface NutrientClaimsConfig {
  schedule: string;
  claims: ClaimDef[];
  micronutrients: {
    high: Required<ByState>;
    source: Required<ByState>;
    highWords: string;
    highAfter: string;
    sourceWords: string;
    softSourceWords: string;
  };
  healthClaimWords: string;
  labOnly: LabOnlyDef[];
  comparative: { words: string; nutrients: string; amountStatement: string; macroMinPercent: number; microRDAPercent: number };
  noAddedSugar: {
    patterns: string[];
    sugarIngredients: string[];
    sugarContainingIngredients: string[];
    sugarSubstituteIngredients: string[];
    uncertainIngredients: string[];
    notSugar: string;
    naturalSugarsStatement: string;
  };
}

export const loadNutrientClaims = (): NutrientClaimsConfig => loadYaml<NutrientClaimsConfig>('rules/nutrient_claims.yaml');

const DRINK_CATEGORIES = new Set(['dairy_drinks', 'juices']);
// Foods made up before eating: whether Schedule I applies as sold or as prepared is a legal reading we do not have.
const PREPARED_BEFORE_EATING: Record<string, string> = {
  protein_powders: 'These figures are for the powder, which is mixed with water or milk before use; whether the Schedule I condition applies to the powder or to the drink as prepared needs a legal reading, so it is not flagged.',
  health_drinks: 'These figures are for the powder, which is mixed into milk or water before use; whether the Schedule I condition applies to the powder or to the drink as prepared needs a legal reading, so it is not flagged.',
  noodles: 'These figures are for the noodles as sold, which are cooked in water before eating; whether the Schedule I condition applies to them as sold or as cooked needs a legal reading, so it is not flagged.',
  pasta: 'These figures are for the pasta as sold, which is cooked in water before eating; whether the Schedule I condition applies to it as sold or as cooked needs a legal reading, so it is not flagged.',
};

/** Liquids use the per-100 ml limits. A serving printed in ml, or a drink category, means liquid. */
export function isLiquid(pack: ExtractedPack): boolean {
  return pack.nutrition?.servingUnit === 'ml' || DRINK_CATEGORIES.has(pack.category);
}

const NAMES: Record<NutrientField, string> = {
  energyKcal: 'energy',
  proteinG: 'protein',
  fatG: 'fat',
  satFatG: 'saturated fat',
  transFatG: 'trans fat',
  cholesterolMg: 'cholesterol',
  sugarsG: 'sugars',
  addedSugarsG: 'added sugars',
  sodiumMg: 'sodium',
  fibreG: 'fibre',
};
const UNITS: Record<NutrientField, string> = {
  energyKcal: 'kcal',
  proteinG: 'g',
  fatG: 'g',
  satFatG: 'g',
  transFatG: 'g',
  cholesterolMg: 'mg',
  sugarsG: 'g',
  addedSugarsG: 'g',
  sodiumMg: 'mg',
  fibreG: 'g',
};

/* ---------- shared helpers, also used by wordingClaims.ts ---------- */

export interface Results {
  flags: Flag[];
  notSettled: NotSettled[];
  /** Claims checked against the rule and found to hold, with the figures that show it. */
  passed: NotSettled[];
}

/** Collects results for one rule, filling in the rule's citation on every flag. */
export function collector(rule: Rule) {
  const out: Results = { flags: [], notSettled: [], passed: [] };
  return {
    out,
    flag: (claimText: string, evidence: string, against: NonNullable<Flag['against']>) =>
      out.flags.push({ ruleId: rule.id, claimText, evidence, clause: rule.clause, clauseVerified: rule.clauseVerified, sourceUrl: rule.sourceUrl, against }),
    unsettled: (claimText: string, evidence: string, advisory = false) =>
      out.notSettled.push({ ruleId: rule.id, claimText, evidence, ...(advisory ? { advisory: true } : {}) }),
    pass: (claimText: string, evidence: string) => out.passed.push({ ruleId: rule.id, claimText, evidence }),
  };
}

export const fmt = (n: number) => String(Math.round(n * 100) / 100);
export const re = (p: string) => new RegExp(p, 'i');
export const matchesAny = (patterns: string[] | undefined, text: string) => (patterns ?? []).some((p) => re(p).test(text));
/** Whole-word (or whole-phrase) match, allowing a plural "s". */
export const wordRe = (w: string) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?\\b`, 'i');
export const namesWith = (pack: ExtractedPack, words: string[]) =>
  pack.ingredients.filter((i) => words.some((w) => wordRe(w).test(i.name)));
/**
 * The items of the pack's own "Made with A, B and C (and nothing else)" line. Used only when no ingredient
 * list was read, so a sugar named there is not missed. Negated items ("without sugar", "no added sugar") are dropped.
 */
export function madeWithItems(pack: ExtractedPack): ExtractedPack['ingredients'] {
  return pack.claims
    .flatMap((c) => /\bmade\s+(?:with|from|using)\b(.*)/i.exec(c.text)?.[1]?.replace(/\band\s+nothing\s+else\b.*/i, '').split(/,|&|\band\b/i) ?? [])
    .map((name) => name.replace(/[!.*]+$/, '').trim())
    .filter((name) => name && !/\b(no|not|without|zero|free|less|added)\b/i.test(name))
    .map((name, order) => ({ name, declaredPercent: null, order }));
}

const list = (items: string[]) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

/* ---------- reading the pack's figures ---------- */

type Reading = { ok: true; value: number; margin: number } | { ok: false; reason: string };

/**
 * A printed figure on a per-100 basis, with its rounding margin. A per-serving figure is scaled by
 * 100 / serving size, and so is its margin.
 */
function per100(raw: number, basis: Basis, servingSize: number | null | undefined): Reading {
  if (basis === 'per_100g') return { ok: true, value: raw, margin: roundingMargin(raw) };
  if (!servingSize) return { ok: false, reason: 'the figure is per serving and no serving size is printed' };
  const factor = 100 / servingSize;
  return { ok: true, value: raw * factor, margin: roundingMargin(raw) * factor };
}

function reading(pack: ExtractedPack, field: NutrientField): Reading {
  const table = pack.nutrition;
  if (!table) return { ok: false, reason: 'no nutrition table was read' };
  const raw = table[field];
  if (raw == null) return { ok: false, reason: `the table does not print ${NAMES[field]}` };
  return per100(raw, table.basis, table.servingSizeG);
}

/** The pack's printed % of RDA on a per-100 basis. No RDA value of our own is ever used. */
function rdaReading(pack: ExtractedPack, percent: number | null | undefined, basis: Basis | null | undefined, what: string): Reading {
  if (percent == null) {
    return { ok: false, reason: `the pack does not print ${what} as a % of the RDA, and Schedule I sets this claim as a share of the RDA (we hold no RDA values of our own)` };
  }
  if (!basis) return { ok: false, reason: `the pack does not make clear whether its %RDA for ${what} is per 100 g/ml or per serving` };
  return per100(percent, basis, pack.nutrition?.servingSizeG);
}

/* ---------- conditions ---------- */

interface Verdict {
  state: 'pass' | 'fail' | 'near' | 'unknown';
  /** What the pack's figures show, e.g. "3.4 g of fat per 100 g". */
  shown: string;
  /** What the Schedule needs, e.g. "up to 3 g of fat per 100 g". */
  need: string;
}

function maxVerdict(r: Reading, limit: number, unit: string, name: string, per: string, strict = false): Verdict {
  const need = `${strict ? 'less than' : 'up to'} ${limit} ${unit} of ${name} per ${per}`;
  if (!r.ok) return { state: 'unknown', shown: r.reason, need };
  const shown = `${fmt(r.value)} ${unit} of ${name} per ${per}`;
  const over = (x: number) => (strict ? x >= limit : x > limit);
  if (over(r.value - r.margin)) return { state: 'fail', shown, need };
  if (over(r.value)) return { state: 'near', shown, need };
  return { state: 'pass', shown, need };
}

/** "At least" conditions met by ANY of the alternatives (per 100 g/ml, or per 100 kcal). */
function minVerdict(r: Reading, e: Reading, base: number | undefined, perKcal: number | undefined, unit: string, name: string, per: string): Verdict {
  const needs = [base !== undefined ? `${amount(base, unit)} of ${name} per ${per}` : null, perKcal !== undefined ? `${amount(perKcal, unit)} per 100 kcal` : null].filter(Boolean);
  const need = `at least ${needs.join(', or ')}`;
  if (!r.ok) return { state: 'unknown', shown: r.reason, need };
  const shown = `${amount(fmt(r.value), unit)} of ${name} per ${per}`;
  const alts: Array<{ point: number; best: number } | null> = [];
  if (base !== undefined) alts.push({ point: r.value, best: r.value + r.margin });
  if (perKcal !== undefined) {
    alts.push(e.ok && e.value - e.margin > 0 ? { point: (r.value / e.value) * 100, best: ((r.value + r.margin) / (e.value - e.margin)) * 100 } : null);
  }
  const limits = [base, perKcal].filter((x): x is number => x !== undefined);
  const known = alts.map((a, i) => (a ? { ...a, limit: limits[i]! } : null));
  if (known.some((a) => a && a.point >= a.limit)) return { state: 'pass', shown, need };
  if (known.some((a) => a && a.best >= a.limit)) return { state: 'near', shown, need };
  if (known.some((a) => a === null)) return { state: 'unknown', shown: `${shown}, and the energy needed for the per 100 kcal test is not printed`, need };
  return { state: 'fail', shown, need };
}

function energyVerdict(pack: ExtractedPack, ep: NonNullable<ClaimDef['energyPercent']>): Verdict {
  const need = `no more than ${ep.percent}% of the energy from ${NAMES[ep.nutrient]}`;
  const n = reading(pack, ep.nutrient);
  const e = reading(pack, 'energyKcal');
  if (!n.ok) return { state: 'unknown', shown: n.reason, need };
  if (!e.ok || e.value + e.margin <= 0) return { state: 'unknown', shown: e.ok ? 'the table prints no energy' : e.reason, need };
  const point = e.value > 0 ? ((n.value * ep.kcalPerGram) / e.value) * 100 : Infinity;
  const lowest = (((n.value - n.margin) * ep.kcalPerGram) / (e.value + e.margin)) * 100;
  const shown = `${NAMES[ep.nutrient]} gives about ${Math.round(point)}% of the energy`;
  if (lowest > ep.percent) return { state: 'fail', shown, need };
  if (point > ep.percent) return { state: 'near', shown, need };
  return { state: 'pass', shown, need };
}

function defVerdicts(pack: ExtractedPack, def: ClaimDef, state: State, per: string): Verdict[] | null {
  const out: Verdict[] = [];
  const unit = def.unit;
  if (def.max) {
    const limit = def.max[state];
    if (limit === undefined) return null; // the Schedule sets no condition for this state
    out.push(maxVerdict(reading(pack, def.nutrient), limit, unit, NAMES[def.nutrient], per));
  }
  if (def.lessThan) {
    const limit = def.lessThan[state];
    if (limit === undefined) return null;
    out.push(maxVerdict(reading(pack, def.nutrient), limit, unit, NAMES[def.nutrient], per, true));
  }
  if (def.min) out.push(minVerdict(reading(pack, def.nutrient), reading(pack, 'energyKcal'), def.min[state], def.min.per100kcal, unit, NAMES[def.nutrient], per));
  if (def.rda) {
    const t = pack.nutrition;
    const r = rdaReading(pack, t?.percentRI?.[def.rda.riKey], t?.percentRIBasis, NAMES[def.nutrient]);
    out.push(minVerdict(r, reading(pack, 'energyKcal'), def.rda[state], def.rda.per100kcal, unit, NAMES[def.nutrient], per));
  }
  for (const a of def.also ?? []) {
    const limit = a.max[state];
    if (limit !== undefined) out.push(maxVerdict(reading(pack, a.nutrient), limit, a.unit, NAMES[a.nutrient], per));
  }
  if (def.energyPercent) out.push(energyVerdict(pack, def.energyPercent));
  return out;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "15% of the RDA" for %RDA units, "3 g" otherwise. */
const amount = (n: number | string, unit: string) => (unit.startsWith('%') ? `${n}% of the RDA` : `${n} ${unit}`);
/** "vitamin b12" -> "vitamin B12" for display. */
const display = (name: string) => name.replace(/^vitamin (\w+)/, (_, l: string) => `vitamin ${l.toUpperCase()}`);

/**
 * Turns the verdicts for one claim into a flag, a "not settled" or a pass.
 * soft: the wording may be a plain statement ("contains protein"), so a failure is only reported.
 */
function settle(
  c: ReturnType<typeof collector>,
  claimText: string,
  label: string,
  where: string,
  verdicts: Verdict[],
  soft: boolean,
  against: NonNullable<Flag['against']> = 'nutrition table',
  /** Why a failure is reported instead of flagged (a powder), or undefined. */
  held?: string,
) {
  const fails = verdicts.filter((v) => v.state === 'fail');
  const unknown = verdicts.filter((v) => v.state === 'unknown');
  const near = verdicts.filter((v) => v.state === 'near');
  if (fails.length) {
    const body = `the pack's own figures give ${list(fails.map((v) => v.shown))}. ${where} allows "${label}" only with ${list(fails.map((v) => v.need))}.`;
    if (held) {
      c.unsettled(claimText, `"${claimText}": ${body} ${held}`);
    } else if (soft) {
      c.unsettled(claimText, `"${claimText}": Schedule II treats this wording as "${label}", but it can also be a plain statement. If it is meant as a claim, ${body}`);
    } else {
      c.flag(claimText, `Claim "${claimText}" but ${body}`, against);
    }
  } else if (unknown.length) {
    c.unsettled(claimText, `"${claimText}" could not be checked fully: ${list(unknown.map((v) => v.shown))}. "${cap(label)}" needs ${list(unknown.map((v) => v.need))}.`);
  } else if (near.length) {
    c.unsettled(claimText, `"${claimText}": ${list(near.map((v) => v.shown))}, which is just outside ${list(near.map((v) => v.need))}, but within the rounding of the printed figure.`);
  } else {
    c.pass(claimText, `${cap(list(verdicts.map((v) => v.shown)))}. That meets ${where} for "${label}", which needs ${list(verdicts.map((v) => v.need))}.`);
  }
}

/* ---------- vitamins and minerals ---------- */

const MICRO_SOURCE =
  '\\b(?:vitamins?|vit\\.?)\\s*([a-k]\\d{0,2}\\b(?:\\s*(?:,|&|and)\\s*[a-k]\\d{0,2}\\b)*)|\\b(calcium|iron|zinc|magnesium|potassium|phosphorus|iodine|selenium|copper|manganese|chromium|folate|folic acid|niacin|riboflavin|thiamine?|biotin|pantothenic acid|pyridoxine|cobalamin)\\b';
const B_VITAMINS: Record<string, string> = {
  thiamin: 'vitamin b1',
  thiamine: 'vitamin b1',
  riboflavin: 'vitamin b2',
  niacin: 'vitamin b3',
  'pantothenic acid': 'vitamin b5',
  pyridoxine: 'vitamin b6',
  biotin: 'vitamin b7',
  folate: 'vitamin b9',
  'folic acid': 'vitamin b9',
  cobalamin: 'vitamin b12',
};

/** Vitamins and minerals named in a text, canonical ("vitamin d", "calcium"), with where each was found. */
function microMentions(text: string): Array<{ name: string; index: number; end: number }> {
  const out: Array<{ name: string; index: number; end: number }> = [];
  for (const m of text.matchAll(new RegExp(MICRO_SOURCE, 'gi'))) {
    const end = m.index + m[0].length;
    if (m[1]) {
      for (const letter of m[1].split(/\s*(?:,|&|and)\s*/i)) if (letter) out.push({ name: `vitamin ${letter.toLowerCase()}`, index: m.index, end });
    } else if (m[2]) {
      const w = m[2].toLowerCase();
      out.push({ name: B_VITAMINS[w] ?? w, index: m.index, end });
    }
  }
  return out;
}

/** "vitamin d" in a claim matches "Vitamin D3" in the table; "vitamin b1" does not match "B12". */
function sameMicro(claimName: string, tableName: string): boolean {
  if (claimName === tableName) return true;
  return /^vitamin [dk]$/.test(claimName) && new RegExp(`^${claimName}\\d$`).test(tableName);
}

type Level = 'high' | 'source' | 'soft';

/** The claim level for each vitamin or mineral named right after (or before "-rich") a claim word. */
function microClaims(text: string, cfg: NutrientClaimsConfig['micronutrients']): Array<{ name: string; level: Level }> {
  const mentions = microMentions(text);
  const out: Array<{ name: string; level: Level }> = [];
  const levels: Array<[Level, string]> = [
    ['high', cfg.highWords],
    ['source', cfg.sourceWords],
    ['soft', cfg.softSourceWords],
  ];
  for (const m of mentions) {
    let level: Level | null = null;
    for (const [lv, words] of levels) {
      for (const w of text.matchAll(new RegExp(words, 'gi'))) {
        const start = w.index + w[0].length;
        if (start > m.index) continue;
        // Only other nutrient names and list words may sit between the claim word and this name:
        // "rich in protein & calcium" names calcium, "high protein with iron" does not.
        const gap = text.slice(start, m.index).replace(new RegExp(MICRO_SOURCE, 'gi'), '').replace(/\b(and|in|of|protein|fib(?:re|er))\b|[,&\s-]/gi, '');
        if (gap === '') level = level ?? lv;
      }
    }
    if (!level && re(`^${cfg.highAfter}`).test(text.slice(m.end))) level = 'high';
    if (level && !out.some((o) => o.name === m.name)) out.push({ name: m.name, level });
  }
  return out;
}

function microVerdict(pack: ExtractedPack, name: string, level: 'high' | 'source', cfg: NutrientClaimsConfig['micronutrients'], state: State, per: string): Verdict {
  const limit = cfg[level][state];
  const need = `at least ${limit}% of the RDA of ${display(name)} per ${per}`;
  const item = (pack.nutrition?.micronutrients ?? []).find((m) => {
    const found = microMentions(m.name)[0];
    return found !== undefined && sameMicro(name, found.name);
  });
  if (!item) return { state: 'unknown', shown: `no ${display(name)} row was read from the nutrition table`, need };
  const r = rdaReading(pack, item.percentRI, item.percentRIBasis, name);
  if (!r.ok) return { state: 'unknown', shown: r.reason, need };
  const shown = `${fmt(r.value)}% of the RDA of ${display(name)} per ${per}, from the pack's printed %RDA`;
  if (r.value >= limit) return { state: 'pass', shown, need };
  if (r.value + r.margin >= limit) return { state: 'near', shown, need };
  return { state: 'fail', shown, need };
}

/* ---------- R-NUTRIENT-CLAIM-THRESHOLDS ---------- */

/**
 * Nutrient content claims ("low calorie", "low fat", "high protein", "rich in calcium"...) against
 * Schedule I, with Schedule II wordings. Flagged only when the pack's own figures break the
 * condition even after rounding. Rows that need lab figures are reported, never passed.
 */
export function nutrientClaimResults(pack: ExtractedPack, rule: Rule, cfg = loadNutrientClaims()): Results {
  const c = collector(rule);
  const state: State = isLiquid(pack) ? 'liquid' : 'solid';
  const per = state === 'liquid' ? '100 ml' : '100 g';
  // A failure on the figures of a food made up before eating is reported, never flagged.
  const held = PREPARED_BEFORE_EATING[pack.category];

  for (const claim of pack.claims) {
    const text = claim.text;
    // A US-style disclaimer ("Not a significant source of dietary fiber") is not a claim to be a source.
    const said = text.replace(/\bnot\s+a\s+significant\s+source\s+of\b[^.;]*/gi, '');
    for (const def of cfg.claims) {
      const strong = matchesAny(def.patterns, said);
      if (strong && def.standardNames && re(def.standardNames).test(said)) {
        c.unsettled(text, `"${text}": "${def.label}" here may be part of a product name defined in FSSAI's food product standards, not a nutrient claim. ${cfg.schedule} sets limits for "${def.label}" as a claim; whether they apply to a standard product name needs a person to decide.`);
        continue;
      }
      if (!strong && !matchesAny(def.softPatterns, said)) continue;
      const verdicts = defVerdicts(pack, def, state, per);
      if (verdicts) settle(c, text, def.label, cfg.schedule, verdicts, !strong, undefined, held);
    }

    for (const { name, level } of microClaims(said, cfg.micronutrients)) {
      const v = microVerdict(pack, name, level === 'high' ? 'high' : 'source', cfg.micronutrients, state, per);
      settle(c, text, `${level === 'high' ? 'high in' : 'source of'} ${display(name)}`, cfg.schedule, [v], level === 'soft', undefined, held);
    }

    for (const def of cfg.labOnly) {
      if (!matchesAny(def.patterns, text)) continue;
      const blockers = namesWith(pack, def.contradictedBy ?? []).filter(
        (i) => !(def.notContradictedBy ?? []).some((w) => i.name.toLowerCase().includes(w)),
      );
      if (blockers.length) {
        c.flag(text, `Claim "${text}" but the ingredient list includes ${list(blockers.map((i) => i.name))}. ${cfg.schedule} allows "${def.label}" only with ${def.condition}.`, 'ingredients');
      } else {
        c.unsettled(text, `"${text}": ${cfg.schedule} allows "${def.label}" only with ${def.condition}. That needs a lab figure that a label does not carry, so it can't be checked here.`);
      }
    }
  }
  return c.out;
}

/* ---------- R-HEALTH-CLAIM-SOURCE ---------- */

/**
 * Regulation 7(1)(b): a claim about what a nutrient does ("calcium helps build strong bones") needs
 * the food to be at least a "source" of it under Schedule I. Claims that already make a content claim
 * ("rich in calcium") are left to the content-claim check.
 */
export function healthClaimResults(pack: ExtractedPack, rule: Rule, cfg = loadNutrientClaims()): Results {
  const c = collector(rule);
  const state: State = isLiquid(pack) ? 'liquid' : 'solid';
  const per = state === 'liquid' ? '100 ml' : '100 g';
  const where = 'Regulation 7(1)(b) with Schedule I';
  const contentWords = /\b(high|rich|source|contains|provides|low|free|zero|no|without|more|less|reduced|extra|increased)\b/i;

  for (const claim of pack.claims) {
    const text = claim.text;
    if (!re(cfg.healthClaimWords).test(text) || contentWords.test(text)) continue;
    for (const m of microMentions(text).filter((x, i, a) => a.findIndex((y) => y.name === x.name) === i)) {
      settle(c, text, `source of ${display(m.name)}`, where, [microVerdict(pack, m.name, 'source', cfg.micronutrients, state, per)], false);
    }
    for (const id of ['source-of-protein', 'source-of-fibre']) {
      const def = cfg.claims.find((d) => d.id === id);
      const named = id === 'source-of-fibre' ? /\bfib(re|er)\b/i.test(text) : /\bprotein\b/i.test(text);
      if (!def || !named) continue;
      const verdicts = defVerdicts(pack, def, state, per);
      // Whether fibre has an RDA under ICMR was not checked, so a fibre shortfall is reported, not flagged.
      if (verdicts) settle(c, text, def.label, where, verdicts, id === 'source-of-fibre');
    }
  }
  return c.out;
}

/* ---------- R-COMPARATIVE-CLAIM ---------- */

/**
 * Regulation 5(4) and 5(5): comparative claims ("30% less sugar", "reduced fat"). The compared food
 * is not on the pack, so the difference itself can't be checked. Only a difference the claim states
 * itself, below the 30% minimum for energy and macronutrients, conflicts on the pack's own words.
 */
export function comparativeResults(pack: ExtractedPack, rule: Rule, cfg = loadNutrientClaims()): Results {
  const c = collector(rule);
  const k = cfg.comparative;
  const forward = re(`\\b${k.words}\\b[\\s-]+(?:in[\\s-]+)?${k.nutrients}\\b`);
  const backward = re(`\\b${k.nutrients}[\\s-]+${k.words}\\b`);

  for (const claim of pack.claims) {
    const text = claim.text;
    if (re(k.amountStatement).test(text)) continue;
    const m = forward.exec(text) ?? backward.exec(text);
    if (!m) continue;
    const nutrient = m[0];
    const micro = /calcium|iron|zinc|vitamin|mineral/i.test(nutrient);
    const sodium = /salt|sodium/i.test(nutrient);
    const stated = re(`(\\d+(?:\\.\\d+)?)\\s*%\\s*(?:${k.words})`).exec(text) ?? /\bby\s+(?:up\s*to\s+)?(\d+(?:\.\d+)?)\s*%/i.exec(text);
    const pct = stated ? Number(stated[1]) : null;

    if (pct !== null && !micro && !sodium && pct < k.macroMinPercent) {
      c.flag(text, `Claim "${text}" states a ${pct}% difference. Regulation 5(4)(a) allows a comparative claim about energy or a nutrient only when the difference is at least ${k.macroMinPercent}%.`, 'claim wording');
      continue;
    }
    const minimum = micro ? `${k.microRDAPercent}% of the RDA per 100 g or 100 ml` : `${k.macroMinPercent}%`;
    c.unsettled(
      text,
      `"${text}" compares this food with another. Regulation 5(4) needs a difference of at least ${minimum}, and 5(5) needs the compared food and the size of the difference printed next to the claim. ${
        pct !== null ? `The claim states ${pct}%.` : 'We did not find the size of the difference in the claim.'
      } The compared food's figures are not on this pack, so the claim can't be checked here.`,
    );
  }
  return c.out;
}

/* ---------- R-NO-ADDED-SUGAR ---------- */

/** "No added sugar" against regulation 6(1). Ingredients and the table can flag; what the label can't show is reported, not flagged. */
export function noAddedSugarResults(pack: ExtractedPack, rule: Rule, cfg = loadNutrientClaims()): Results {
  const c = collector(rule);
  const def = cfg.noAddedSugar;
  const per = isLiquid(pack) ? '100 ml' : '100 g';
  const notSugar = re(def.notSugar);
  // The 6(1)(b) statement is sometimes printed at the end of the ingredient list. It is the statement, not a sugar.
  const statement = re(def.naturalSugarsStatement);

  for (const claim of pack.claims) {
    if (!matchesAny(def.patterns, claim.text)) continue;
    const reasons: string[] = [];
    let against: NonNullable<Flag['against']> = 'ingredients';

    // With no ingredient list read, the pack's own "made with" line is the next best list.
    const fromMadeWith = pack.ingredients.length === 0;
    const src = fromMadeWith ? { ...pack, ingredients: madeWithItems(pack) } : pack;
    const where = fromMadeWith ? 'the pack says it is made with' : 'the ingredient list includes';
    // Sugar alcohols, "sugar-free" ingredients and flavourings named after a sugar are not added sugars.
    const sugarLike = namesWith(src, def.sugarIngredients).filter((i) => !notSugar.test(i.name) && !statement.test(i.name));
    // At half the pack or more it is the food itself (a real pack: "Sugarcane Juice (99%)"), not something added to it.
    const base = sugarLike.filter((i) => i.declaredPercent !== null && i.declaredPercent >= 50);
    const sugars = sugarLike.filter((i) => !base.includes(i));
    if (base.length) {
      c.unsettled(claim.text, `"${claim.text}": ${list(base.map((i) => `${i.name} (${i.declaredPercent}%)`))} is the food itself rather than something added to it, so it is not counted as added sugar. Whether the claim may be made for such a food needs a person to decide.`);
    }
    if (sugars.length) reasons.push(`${where} ${list(sugars.map((i) => i.name))}`);
    // A flavouring named after a sweet food ("flavouring substances (kulfi, condensed milk)") is not that food.
    const containing = namesWith(src, def.sugarContainingIngredients).filter((i) => !sugars.includes(i) && !notSugar.test(i.name));
    if (containing.length) reasons.push(`${where} ${list(containing.map((i) => i.name))}, which contain sugars`);
    const substitutes = namesWith(src, def.sugarSubstituteIngredients).filter((i) => !sugars.includes(i) && !containing.includes(i));
    if (substitutes.length) reasons.push(`${where} ${list(substitutes.map((i) => i.name))}, which contain sugars that stand in for added sugar`);
    const added = reading(pack, 'addedSugarsG');
    if (added.ok && added.value - added.margin > 0) {
      reasons.push(`the nutrition table declares ${fmt(added.value)} g of added sugars per ${per}`);
      if (reasons.length === 1) against = 'nutrition table';
    }

    if (reasons.length) {
      c.flag(
        claim.text,
        `Claim "${claim.text}" but ${reasons.join(', and ')}. Regulation 6(1) allows this claim only when no sugars, no ingredients containing sugars, and nothing used in place of sugar have been added.`,
        against,
      );
      continue;
    }

    const before = c.out.notSettled.length;
    // 6(1)(a)(iii): concentrated juice used in place of sugar. The label can't show whether it was reconstituted.
    const concentrates = pack.ingredients.filter((i) => CONCENTRATE.test(i.name));
    const reconstituted =
      pack.ingredients.some((i) => /^\s*water\b/i.test(i.name)) || pack.claims.some((x) => /reconstitut/i.test(x.text));
    if (concentrates.length && !reconstituted) {
      c.unsettled(claim.text, `"${claim.text}": the pack uses ${list(concentrates.map((i) => i.name))}. Regulation 6(1) does not allow concentrated juice used in place of sugar, and the label does not show whether it was reconstituted.`);
    }
    // 6(1)(a)(iii) and (iv): dried fruit, malt extract or enzymes may stand in for sugar or release it. The label can't say which.
    const uncertain = namesWith(pack, def.uncertainIngredients);
    if (uncertain.length) {
      c.unsettled(claim.text, `"${claim.text}": the pack uses ${list(uncertain.map((i) => i.name))}. Regulation 6(1) does not allow ingredients used in place of sugar, or processing that releases sugars (such as enzymes breaking down starch). The label does not show how these are used.`);
    }

    // 6(1)(b): naturally present sugars need a statement on the label.
    const total = reading(pack, 'sugarsG');
    const stated = pack.claims.some((x) => statement.test(x.text)) || pack.ingredients.some((i) => statement.test(i.name));
    if (total.ok && total.value - total.margin > 0 && !stated) {
      c.unsettled(claim.text, `"${claim.text}": the table shows ${fmt(total.value)} g of sugars per ${per}. When sugars occur naturally, regulation 6(1)(b) requires the label to say "CONTAINS NATURALLY OCCURRING SUGARS". We did not find that line in the photos, so check the pack.`);
    }

    if (c.out.notSettled.length === before && pack.ingredients.length > 0) {
      const parts = ['No sugar or sugar-containing ingredient is listed'];
      if (added.ok) parts.push(`the table shows ${fmt(added.value)} g of added sugars per ${per}`);
      if (stated) parts.push('the label says the sugars occur naturally');
      c.pass(claim.text, `${parts.join(', ')}.`);
    }
  }
  return c.out;
}
