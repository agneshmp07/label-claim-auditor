import { describe, expect, it } from 'vitest';
import { evaluateAll } from '../src/rules/engine';
import { insNumbers } from '../src/rules/wordingClaims';
import type { ExtractedPack } from '../src/schema';

const pack = (claims: string[], ingredients: string[], productName: string | null = null): ExtractedPack => ({
  productName,
  category: 'biscuits',
  claims: claims.map((text) => ({ text, location: 'front' as const })),
  ingredients: ingredients.map((name, order) => ({ name, declaredPercent: null, order })),
  nutrition: null,
  ocrConfidence: 0.95,
});

/** Results for one rule only, as claim texts. */
const by = (ruleId: string, p: ExtractedPack) => {
  const r = evaluateAll(p);
  const pick = (xs: Array<{ ruleId: string; claimText: string }>) => xs.filter((x) => x.ruleId === ruleId).map((x) => x.claimText);
  return { flags: pick(r.flags), notSettled: pick(r.notSettled), passed: pick(r.passed), all: r };
};

const BISCUIT = ['Refined wheat flour (maida)', 'Sugar', 'Palm oil', 'Iodised salt', 'Raising agent (500(ii))'];

describe('insNumbers', () => {
  it('reads INS numbers in the forms packs print them, and skips amounts', () => {
    expect(insNumbers('Raising agents (500(ii), 503(ii))')).toEqual([500, 503]);
    expect(insNumbers('Preservatives (INS 202, INS 224)')).toEqual([202, 224]);
    expect(insNumbers('Colour (160a)')).toEqual([160]);
    expect(insNumbers('Vitamin C 500 mg')).toEqual([]);
  });
});

describe('no added salt (regulation 6(2))', () => {
  it('flags salt in the ingredient list', () => {
    expect(by('R-NO-ADDED-SALT', pack(['No added salt'], BISCUIT)).flags).toEqual(['No added salt']);
  });
  it('flags an ingredient that contains added salt (soya sauce) or replaces it (seaweed)', () => {
    expect(by('R-NO-ADDED-SALT', pack(['No salt added'], ['Rice', 'Soya sauce'])).flags).toEqual(['No salt added']);
    expect(by('R-NO-ADDED-SALT', pack(['No added salt'], ['Rice', 'Seaweed'])).flags).toEqual(['No added salt']);
  });
  it('reports, not flags, other sodium compounds such as baking soda', () => {
    const r = by('R-NO-ADDED-SALT', pack(['No added salt'], ['Oats', 'Raising agent (500(ii))']));
    expect(r.flags).toEqual([]);
    expect(r.notSettled).toEqual(['No added salt']);
  });
  it('does not read "unsalted butter" as salt', () => {
    expect(by('R-NO-ADDED-SALT', pack(['No added salt'], ['Oats', 'Unsalted butter'])).passed).toEqual(['No added salt']);
  });
});

describe('no added additives (regulation 6(3))', () => {
  it('flags a listed preservative, by name or by INS number', () => {
    expect(by('R-NO-ADDED-ADDITIVES', pack(['No preservatives'], ['Mango pulp', 'Preservative (INS 211)'])).flags).toEqual(['No preservatives']);
    expect(by('R-NO-ADDED-ADDITIVES', pack(['No preservatives'], ['Mango pulp', 'Sodium benzoate (211)'])).flags).toEqual(['No preservatives']);
  });
  it('does not take the tail of a "contains no colour, MSG, or preservatives" line as a preservative (a real spice pack)', () => {
    expect(by('R-NO-ADDED-ADDITIVES', pack(['No preservatives'], ['Cardamom. Contains No Added Colour', 'MSG', 'or Preservatives'])).flags).toEqual([]);
  });
  it('passes when none is listed, and says what the label cannot show', () => {
    const r = by('R-NO-ADDED-ADDITIVES', pack(['No preservatives'], ['Milk', 'Stabiliser (INS 407)']));
    expect(r.passed).toEqual(['No preservatives']);
    expect(r.all.passed[0]?.evidence).toContain('cannot show');
  });
  it('treats synthetic colours, not caramel or natural colours, as artificial', () => {
    expect(by('R-NO-ADDED-ADDITIVES', pack(['No artificial colours'], ['Sugar', 'Colour (INS 102)'])).flags).toEqual(['No artificial colours']);
    expect(by('R-NO-ADDED-ADDITIVES', pack(['No artificial colours'], ['Sugar', 'Caramel colour (150d)'])).flags).toEqual([]);
    expect(by('R-NO-ADDED-ADDITIVES', pack(['No added colours'], ['Sugar', 'Caramel colour (150d)'])).flags).toEqual(['No added colours']);
  });
  it('treats nature-identical flavouring as a flavour but not as an artificial one', () => {
    const ing = ['Milk', 'Nature identical flavouring substances'];
    expect(by('R-NO-ADDED-ADDITIVES', pack(['No artificial flavours'], ing)).flags).toEqual([]);
    expect(by('R-NO-ADDED-ADDITIVES', pack(['No added flavours'], ing)).flags).toEqual(['No added flavours']);
  });
});

describe('"healthy" (regulation 8)', () => {
  it('flags a food described as healthy', () => {
    expect(by('R-HEALTHY-DESCRIPTOR', pack(['Healthy snack'], BISCUIT)).flags).toEqual(['Healthy snack']);
  });
  it('reports, not flags, a slogan about the person ("SNACK WELL LIVE HEALTHY" on a real pack)', () => {
    const r = by('R-HEALTHY-DESCRIPTOR', pack(['SNACK WELL LIVE HEALTHY'], BISCUIT));
    expect(r.flags).toEqual([]);
    expect(r.notSettled).toEqual(['SNACK WELL LIVE HEALTHY']);
    // The idiom "a healthy dose of" (a real juice pack) is reported too.
    expect(by('R-HEALTHY-DESCRIPTOR', pack(['A HEALTHY DOSE OF FRESHNESS'], BISCUIT))).toMatchObject({ flags: [], notSettled: ['A HEALTHY DOSE OF FRESHNESS'] });
    expect(by('R-HEALTHY-DESCRIPTOR', pack(['We believe that healthy is happy.'], BISCUIT)).flags).toEqual([]);
    expect(by('R-HEALTHY-DESCRIPTOR', pack(['This juice is healthy'], BISCUIT)).flags).toEqual(['This juice is healthy']);
  });
  it('reports "part of a healthy diet" and leaves "healthy immune system" to the health-claim check', () => {
    expect(by('R-HEALTHY-DESCRIPTOR', pack(['Part of a healthy diet'], BISCUIT)).notSettled).toEqual(['Part of a healthy diet']);
    // A real pack: healthy is about the lifestyle, with one word between.
    const serves = '2 serves daily as part of a varied balanced diet and healthy active lifestyle';
    expect(by('R-HEALTHY-DESCRIPTOR', pack([serves], BISCUIT))).toMatchObject({ flags: [], notSettled: [serves] });
    expect(by('R-HEALTHY-DESCRIPTOR', pack(['Healthy tasty breakfast'], BISCUIT)).flags).toEqual(['Healthy tasty breakfast']);
    const r = by('R-HEALTHY-DESCRIPTOR', pack(['Zinc supports a healthy immune system'], BISCUIT));
    expect([...r.flags, ...r.notSettled]).toEqual([]);
  });
  it('reports, not flags, healthy cows, soil, family or life, and a "healthy, balanced diet" line (real packs)', () => {
    for (const t of ['Healthy cows in stress-free environment', 'Double Toned Milk for healthy family', 'Switch to a healthy life', 'HEALTHY CONSCIOUS LIVING']) {
      expect(by('R-HEALTHY-DESCRIPTOR', pack([t], BISCUIT))).toMatchObject({ flags: [], notSettled: [t] });
    }
    const diet = 'A HEALTHY, BALANCED DIET ALONG WITH REGULAR EXERCISE IS KEY TO PHYSICAL AND MENTAL WELLBEING.';
    expect(by('R-HEALTHY-DESCRIPTOR', pack([diet], BISCUIT))).toMatchObject({ flags: [], notSettled: [diet] });
  });
  it('treats the brand-name disclaimer ("does not represent its true nature") as a brand note', () => {
    const t = 'Disclaimer : "Healthy Life Lite" used as prefix with the product name & does not represent its true nature.';
    expect(by('R-HEALTHY-DESCRIPTOR', pack([t], BISCUIT)).flags).toEqual([]);
  });
  it('reports, not flags, "healthy" in the product name', () => {
    expect(by('R-HEALTHY-DESCRIPTOR', pack(['Healthy Bites'], BISCUIT, 'Healthy Bites Multigrain')).flags).toEqual([]);
  });
});

describe('restricted words (regulation 9(2), Schedule V)', () => {
  it('flags the phrases the regulation bans outright', () => {
    const r = by('R-RESTRICTED-DESCRIPTORS', pack(['Natural goodness', "Nature's way", 'Home-made taste'], BISCUIT));
    expect(r.flags).toEqual(['Natural goodness', "Nature's way", 'Home-made taste']);
  });
  it('flags "natural" for a food of several ingredients, but not "made from natural ingredients"', () => {
    expect(by('R-RESTRICTED-DESCRIPTORS', pack(['100% Natural'], BISCUIT)).flags).toEqual(['100% Natural']);
    expect(by('R-RESTRICTED-DESCRIPTORS', pack(['Made from natural ingredients'], BISCUIT)).flags).toEqual([]);
    expect(by('R-RESTRICTED-DESCRIPTORS', pack(['Contains naturally occurring sugars'], BISCUIT)).flags).toEqual([]);
    // A real pack: "natural" is one of a list of words describing the ingredients.
    expect(by('R-RESTRICTED-DESCRIPTORS', pack(['100% natural, simple & familiar ingredients'], BISCUIT)).flags).toEqual([]);
    expect(by('R-RESTRICTED-DESCRIPTORS', pack(['Natural and wholesome ingredients'], BISCUIT)).flags).toEqual([]);
    expect(by('R-RESTRICTED-DESCRIPTORS', pack(['Natural biscuits with real ingredients'], BISCUIT)).flags).toEqual(['Natural biscuits with real ingredients']);
  });
  it('reports, not flags, "natural" naming one ingredient the list gives only by INS number', () => {
    // A real pack: "100% NATURAL STEVIA" on biscuits whose list says "Sweetener (INS 965(i), INS 960)".
    const r = by('R-RESTRICTED-DESCRIPTORS', pack(['100% NATURAL STEVIA', '100% natural biscuits', 'Natural and tasty'], ['Oats', 'Wheat Flour', 'Sweetener (INS 965(i), INS 960)']));
    expect(r.flags).toEqual(['100% natural biscuits', 'Natural and tasty']);
    expect(r.notSettled).toEqual(['100% NATURAL STEVIA']);
  });

  it('reports, not flags, a tagline the photo read marks as part of the logo', () => {
    // A real pack: "Healthy | Tasty | Natural" printed under the brand logo.
    const tagline = { ...pack([], BISCUIT), claims: [{ text: 'Healthy | Tasty | Natural', location: 'front' as const, brand: true }] };
    expect(by('R-RESTRICTED-DESCRIPTORS', tagline).flags).toEqual([]);
    expect(by('R-RESTRICTED-DESCRIPTORS', tagline).notSettled).toEqual(['Healthy | Tasty | Natural']);
    expect(by('R-HEALTHY-DESCRIPTOR', tagline).flags).toEqual([]);
  });

  it('reports, not flags, "natural" for a single-ingredient food', () => {
    expect(by('R-RESTRICTED-DESCRIPTORS', pack(['All natural'], ['Almonds'])).notSettled).toEqual(['All natural']);
  });
  it('reports "pure" that may describe one ingredient ("pure ghee cookies")', () => {
    const r = by('R-RESTRICTED-DESCRIPTORS', pack(['Pure ghee cookies'], ['Wheat flour', 'Ghee', 'Sugar']));
    expect(r.flags).toEqual([]);
    expect(r.notSettled).toEqual(['Pure ghee cookies']);
  });
  it('flags "freshly packed" when additives are listed, and reports plain "fresh"', () => {
    expect(by('R-RESTRICTED-DESCRIPTORS', pack(['Freshly packed'], BISCUIT)).flags).toEqual(['Freshly packed']);
    expect(by('R-RESTRICTED-DESCRIPTORS', pack(['Fresh taste'], BISCUIT)).notSettled).toEqual(['Fresh taste']);
    expect(by('R-RESTRICTED-DESCRIPTORS', pack(['Frozen from fresh'], BISCUIT)).notSettled).toEqual([]);
  });
  it('reports, never flags, "real", "traditional" and "original", and skips trademark notes', () => {
    const r = by('R-RESTRICTED-DESCRIPTORS', pack(['Real fruit', 'Traditional recipe', 'Original taste', 'Real is only a trademark'], BISCUIT));
    expect(r.flags).toEqual([]);
    expect(r.notSettled).toEqual(['Real fruit', 'Traditional recipe', 'Original taste']);
  });
});

describe('prohibited claims (regulation 10)', () => {
  it('flags cure claims and doctor endorsements', () => {
    const r = by('R-PROHIBITED-CLAIMS', pack(['Cures diabetes', 'Doctor recommended', 'Recommended by nutritionists'], BISCUIT));
    expect(r.flags).toEqual(['Cures diabetes', 'Doctor recommended', 'Recommended by nutritionists']);
  });
  it('does not flag Schedule IV wording, risk-reduction wording, or everyday words', () => {
    const r = by('R-PROHIBITED-CLAIMS', pack(['Iron fights anaemia', 'May reduce the risk of osteoporosis', 'Treat yourself to a cold coffee'], BISCUIT));
    expect(r.flags).toEqual([]);
  });
  it('reports "diabetic friendly" for a person to decide', () => {
    expect(by('R-PROHIBITED-CLAIMS', pack(['Diabetic friendly'], BISCUIT)).notSettled).toEqual(['Diabetic friendly']);
  });
});

describe('"100%" (FSSAI advisory)', () => {
  it('shows "100%" as advice, never as a flag', () => {
    const r = by('R-UNQUALIFIED-100', pack(['100% Atta', '100 % crunchy', 'Crunchy'], ['Atta']));
    expect(r.flags).toEqual([]);
    expect(r.notSettled).toEqual(['100% Atta', '100 % crunchy']);
    expect(r.all.notSettled.filter((n) => n.ruleId === 'R-UNQUALIFIED-100').every((n) => n.advisory)).toBe(true);
  });
});

describe('real protein powder labels (wording)', () => {
  it('does not flag healthy about people or the body, a flavour declaration or a taste comparison', () => {
    const rda = 'As per ICMR, RDA of Protein is 0.83g/kg/day for Healthy Indian Adults)';
    expect(by('R-HEALTHY-DESCRIPTOR', pack([rda, 'Supports Healthy Metabolism and Lean Muscle Recovery'], BISCUIT)).flags).toEqual([]);
    const flavour = 'CONTAINS ADDED FLAVOUR - MALAI KULFI (NATURAL AND ARTIFICIAL FLAVOURING SUBSTANCES)';
    const taste = "That tastes like mom's homemade mango milkshake!";
    expect(by('R-RESTRICTED-DESCRIPTORS', pack([flavour, taste], BISCUIT)).flags).toEqual([]);
    // Still flagged: the food described as healthy, home-made or pure.
    expect(by('R-HEALTHY-DESCRIPTOR', pack(['PURE & HEALTHY SUPPLEMENTS'], BISCUIT)).flags).toEqual(['PURE & HEALTHY SUPPLEMENTS']);
    expect(by('R-RESTRICTED-DESCRIPTORS', pack(['Homemade taste', 'FRESH AND PURE'], BISCUIT)).flags).toEqual(['Homemade taste', 'FRESH AND PURE']);
  });
});
