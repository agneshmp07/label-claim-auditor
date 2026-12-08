import { loadYaml } from '../config.js';
import type { Claim, ExtractedPack } from '../schema.js';
import type { Rule } from './engine.js';
import { collector, matchesAny, namesWith, re, wordRe, type Results } from './nutrientClaims.js';

interface AdditiveDef {
  id: string;
  label: string;
  patterns: string[];
  words: string;
  ins?: number[];
  insRange?: [number, number];
}

export interface WordingClaimsConfig {
  noAddedSalt: {
    patterns: string[];
    saltIngredients: string[];
    notSalt: string;
    saltContainingIngredients: string[];
    saltSubstituteIngredients: string[];
    otherSodium: string;
    otherSodiumIns: number[];
  };
  additives: AdditiveDef[];
  healthy: { pattern: string; dietPattern: string; bodyPattern: string; lifestylePattern: string };
  scheduleV: {
    banned: Array<{ pattern: string; text: string }>;
    natural: string;
    naturalAllowed: string;
    pure: string;
    pureAllowed: string;
    describesFood: string;
    freshPacked: string;
    freshAllowed: string;
    fresh: string;
    reported: Array<{ pattern: string; text: string }>;
    brandNote: string;
  };
  prohibited: {
    diseaseVerbs: string;
    diseases: string;
    riskWording: string;
    permitted: string[];
    suitability: string;
    professionals: string;
    endorsements: string;
  };
  hundred: { pattern: string };
}

export const loadWordingClaims = (): WordingClaimsConfig => loadYaml<WordingClaimsConfig>('rules/wording_claims.yaml');

const list = (items: string[]) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

/** INS numbers in an ingredient name ("Raising agent (500(ii))", "INS 211", "160a"), skipping amounts ("500 mg"). */
export function insNumbers(name: string): number[] {
  const out: number[] = [];
  for (const m of name.matchAll(/\b(\d{3,4})(?=[a-z]?\b)(?!\s*(?:%|mg|mcg|µg|g\b|ml|kcal|kj|iu))/gi)) out.push(Number(m[1]));
  return out;
}

/** True when the claim line is the product's own name, its logo or tagline, or a brand note, not a claim about the food. */
function isBrand(pack: ExtractedPack, claim: Claim, brandNote: string): boolean {
  const name = (pack.productName ?? '').toLowerCase().trim();
  const t = claim.text.toLowerCase().trim();
  return claim.brand === true || re(brandNote).test(claim.text) || (name !== '' && (name.includes(t) || t.includes(name)));
}

/* ---------- R-NO-ADDED-SALT: regulation 6(2) ---------- */

export function noAddedSaltResults(pack: ExtractedPack, rule: Rule, cfg = loadWordingClaims()): Results {
  const c = collector(rule);
  const def = cfg.noAddedSalt;
  for (const claim of pack.claims) {
    if (!matchesAny(def.patterns, claim.text)) continue;
    const reasons: string[] = [];
    const salt = namesWith(pack, def.saltIngredients).filter((i) => !re(def.notSalt).test(i.name));
    if (salt.length) reasons.push(`the ingredient list includes ${list(salt.map((i) => i.name))}`);
    const containing = namesWith(pack, def.saltContainingIngredients).filter((i) => !salt.includes(i));
    if (containing.length) reasons.push(`the ingredient list includes ${list(containing.map((i) => i.name))}, which contain added salt`);
    const substitute = namesWith(pack, def.saltSubstituteIngredients).filter((i) => !salt.includes(i) && !containing.includes(i));
    if (substitute.length) reasons.push(`the ingredient list includes ${list(substitute.map((i) => i.name))}, which contain sodium salts used in place of salt`);
    if (reasons.length) {
      c.flag(
        claim.text,
        `Claim "${claim.text}" but ${reasons.join(', and ')}. Regulation 6(2) allows this claim only when no sodium salts, no ingredients containing added sodium salts, and nothing used in place of salt have been added.`,
        'ingredients',
      );
      continue;
    }
    const sodium = pack.ingredients.filter(
      (i) => re(def.otherSodium).test(i.name) || insNumbers(i.name).some((n) => def.otherSodiumIns.includes(n)),
    );
    if (sodium.length) {
      c.unsettled(
        claim.text,
        `"${claim.text}": the pack uses ${list(sodium.map((i) => i.name))}, which contain sodium compounds. Regulation 6(2) covers added sodium salts "including but not limited to sodium chloride, sodium tripolyphosphate". Whether it reaches these needs a person to decide.`,
      );
    } else if (pack.ingredients.length > 0) {
      c.pass(claim.text, 'No salt, sodium salt or salt-containing ingredient is listed. The label cannot show salt carried in by other ingredients.');
    }
  }
  return c.out;
}

/* ---------- R-NO-ADDED-ADDITIVES: regulation 6(3) ---------- */

export function additiveResults(pack: ExtractedPack, rule: Rule, cfg = loadWordingClaims()): Results {
  const c = collector(rule);
  for (const claim of pack.claims) {
    for (const def of cfg.additives) {
      if (!matchesAny(def.patterns, claim.text)) continue;
      const hits = pack.ingredients.filter((i) => {
        const nums = insNumbers(i.name);
        const byIns =
          nums.some((n) => def.ins?.includes(n)) || (def.insRange !== undefined && nums.some((n) => n >= def.insRange![0] && n <= def.insRange![1]));
        // An ingredient that only says the class is absent ("preservative free milk") doesn't count.
        // "Contains no added colour, MSG, or preservatives" split at its commas leaves "or preservatives": still a negation.
        const negated = (/\b(no|free|without)\b/i.test(i.name) || /^\s*n?or\b/i.test(i.name)) && !byIns;
        return !negated && (re(def.words).test(i.name) || byIns);
      });
      if (hits.length) {
        c.flag(
          claim.text,
          `Claim "${claim.text}" but the ingredient list includes ${list(hits.map((i) => i.name))}. Regulation 6(3) allows a claim that ${def.label} have not been added only when none has been added.`,
          'ingredients',
        );
      } else if (pack.ingredients.length > 0) {
        c.pass(claim.text, `No ${def.label} appear in the ingredient list. The label cannot show any carried in by other ingredients (regulation 6(3)(b)).`);
      } else {
        c.unsettled(claim.text, `"${claim.text}": no ingredient list was read, so the claim could not be checked.`);
      }
    }
  }
  return c.out;
}

/* ---------- R-HEALTHY-DESCRIPTOR: regulation 8 ---------- */

export function healthyResults(pack: ExtractedPack, rule: Rule, cfg = loadWordingClaims()): Results {
  const c = collector(rule);
  for (const claim of pack.claims) {
    const text = claim.text;
    if (!re(cfg.healthy.pattern).test(text) || re(cfg.healthy.bodyPattern).test(text)) continue;
    if (re(cfg.healthy.dietPattern).test(text)) {
      c.unsettled(text, `"${text}" relates the food to a healthy diet. Regulation 8(1) allows this only with a statement relating the food to the ICMR Dietary Guidelines for Indians. Check the pack for that statement.`);
    } else if (re(cfg.healthy.lifestylePattern).test(text)) {
      c.unsettled(text, `"${text}" uses "healthy" about the person or as a figure of speech, not to describe the food. Regulation 8(3) says a food shall not be presented as if it will by itself impart health; whether this slogan does that needs a person to decide.`);
    } else if (isBrand(pack, claim, cfg.scheduleV.brandNote)) {
      c.unsettled(text, `"${text}" uses "healthy" as part of the product or brand name. Regulation 8(3) says foods shall not be described as "healthy"; whether a brand name counts needs a person to decide.`);
    } else {
      c.flag(text, `Claim "${text}" describes the food as healthy. Regulation 8(3) says foods shall not be described as "healthy" or presented as if the food by itself will impart health.`, 'claim wording');
    }
  }
  return c.out;
}

/* ---------- R-RESTRICTED-DESCRIPTORS: regulation 9(2) and Schedule V ---------- */

export function scheduleVResults(pack: ExtractedPack, rule: Rule, cfg = loadWordingClaims()): Results {
  const c = collector(rule);
  const v = cfg.scheduleV;
  const composite = pack.ingredients.length >= 2;
  // Not a count: a read can keep "water and salt" as one entry, and the rule only needs "more than one".
  const ingredientNote = `the ingredient list has more than one ingredient (${list(pack.ingredients.slice(0, 4).map((i) => i.name))}${pack.ingredients.length > 4 ? ', ...' : ''})`;

  for (const claim of pack.claims) {
    const text = claim.text;
    const brand = isBrand(pack, claim, v.brandNote);

    const banned = v.banned.find((b) => re(b.pattern).test(text));
    if (banned) {
      if (brand) c.unsettled(text, `"${text}" looks like part of the product or brand name. ${banned.text}`);
      else c.flag(text, `Claim "${text}": ${banned.text}`, 'claim wording');
      continue;
    }

    const naturalUse = re(v.natural).test(text) && !re(v.naturalAllowed).test(text);
    const pureUse = re(v.pure).test(text) && !re(v.pureAllowed).test(text);
    for (const [word, used, item, allowed] of [
      ['natural', naturalUse, '1(c)', '"made from natural ingredients"'],
      ['pure', pureUse, '3(b)', '"made with pure ingredients"'],
    ] as const) {
      if (!used) continue;
      const condition = `Schedule V, item ${item} says a food made of more than one ingredient shall not be described as "${word}"; it may say ${allowed} if every ingredient qualifies.`;
      // "Pure ghee cookies": the word may describe one ingredient (ghee), not the food. Reported, not flagged.
      const next = re(`\\b${word}\\b[\\s-]+([a-z]+)(?:[\\s-]+([a-z]+))?`).exec(text);
      const nextWords = [next?.[1], next?.[2]].filter((w): w is string => !!w && w.length >= 3);
      const ingredient = pack.ingredients.find((i) => nextWords.some((w) => wordRe(w).test(i.name)));
      if (brand) c.unsettled(text, `"${text}" uses "${word}" in what looks like the product or brand name. ${condition}`);
      else if (ingredient) c.unsettled(text, `"${text}": "${word}" may describe the ingredient "${ingredient.name}" rather than the whole food. ${condition} Whether this wording crosses that line needs a person to decide.`);
      else if (nextWords[0] && !re(v.describesFood).test(nextWords[0])) {
        c.unsettled(text, `"${text}": "${word}" may describe "${nextWords.join(' ')}", one ingredient, rather than the whole food. ${condition} Whether this wording crosses that line needs a person to decide.`);
      } else if (composite) c.flag(text, `Claim "${text}" but ${ingredientNote}. ${condition}`, 'ingredients');
      else if (pack.ingredients.length === 1) {
        c.unsettled(text, `"${text}": a single-ingredient food may be called "${word}" only if nothing has been added and it has had only minimal processing (Schedule V, items 1(a) and 3(a)). The label doesn't show the processing.`);
      } else c.unsettled(text, `"${text}": no ingredient list was read, so whether the food is a single ingredient is not known (Schedule V, item ${item}).`);
    }

    if (re(v.freshPacked).test(text)) {
      const additives = pack.ingredients.filter((i) => insNumbers(i.name).length > 0 || /\b(preservative|antioxidant|stabili[sz]er|emulsifier|acidity regulator)s?\b/i.test(i.name));
      const freshRule = 'Schedule V, item 2(b) says a food containing additives, or packed or stored in ways that control freshness, shall not be called "freshly packed" or "freshly stored".';
      if (additives.length) c.flag(text, `Claim "${text}" but the ingredient list includes ${list(additives.map((i) => i.name))}. ${freshRule}`, 'ingredients');
      else c.unsettled(text, `"${text}": ${freshRule} The label does not show how the food was packed or stored.`);
    } else if (re(v.fresh).test(text) && !re(v.freshAllowed).test(text) && !brand) {
      c.unsettled(text, `"${text}": Schedule V, item 2 allows "fresh" only for food not processed beyond washing, peeling, chilling, trimming, cutting or what is needed for safety, and "fresh" may mean nothing but how recently it happened. The label does not show the processing.`);
    }

    if (!brand) {
      for (const r of v.reported) if (re(r.pattern).test(text)) c.unsettled(text, `"${text}": ${r.text} That can't be checked from the label.`);
    }
  }
  return c.out;
}

/* ---------- R-PROHIBITED-CLAIMS: regulation 10(1) and 10(2) ---------- */

export function prohibitedResults(pack: ExtractedPack, rule: Rule, cfg = loadWordingClaims()): Results {
  const c = collector(rule);
  const p = cfg.prohibited;
  const cure = re(`${p.diseaseVerbs}[\\w\\s,-]{0,15}?\\b${p.diseases}`);
  const byPro = re(`\\b${p.professionals}\\b[\\s-]*(?:\\w+[\\s-]+){0,2}?${p.endorsements}\\b`);
  const proBy = re(`\\b${p.endorsements}\\s+by\\s+(?:\\w+\\s+){0,2}?${p.professionals}\\b`);

  for (const claim of pack.claims) {
    const text = claim.text;
    if (cure.test(text) && !re(p.riskWording).test(text) && !matchesAny(p.permitted, text)) {
      c.flag(text, `Claim "${text}" refers to preventing, relieving, treating or curing a disease. Regulation 10(1) says no claim shall refer to a food's suitability for that unless another regulation permits it.`, 'claim wording');
    } else if (re(p.suitability).test(text)) {
      c.unsettled(text, `"${text}" presents the food as suitable for people with diabetes. Regulation 10(1) bars claims about a food's suitability for treating a disease, and 10(4) limits claims on foods for special dietary use. Whether this wording crosses that line needs a person to decide.`);
    }
    if (byPro.test(text) || proBy.test(text)) {
      c.flag(text, `Claim "${text}" says the food is recommended or approved by doctors or health professionals. Regulation 10(2) says no label shall carry words implying that a food is recommended, prescribed or approved by medical practitioners.`, 'claim wording');
    }
  }
  return c.out;
}

/* ---------- R-UNQUALIFIED-100: FSSAI advisory ---------- */

/** Shown for information, never flagged: an advisory is not a rule with conditions. */
export function hundredResults(pack: ExtractedPack, rule: Rule, cfg = loadWordingClaims()): Results {
  const c = collector(rule);
  for (const claim of pack.claims) {
    if (!re(cfg.hundred.pattern).test(claim.text)) continue;
    c.unsettled(
      claim.text,
      `"${claim.text}" uses "100%". FSSAI has advised food businesses not to use "100%" on labels, calling the term undefined and likely to mislead (press release, 30 May 2025, citing regulations 4(1) and 10(7)). This is advice, not a rule with set conditions, so it is shown for information and not flagged.`,
      true,
    );
  }
  return c.out;
}
