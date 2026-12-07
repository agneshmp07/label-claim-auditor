import { describe, expect, it } from 'vitest';
import { evaluateAll } from '../src/rules/engine';
import { readHindi } from '../src/rules/hindi';
import type { ExtractedPack } from '../src/schema';

const BISCUIT = ['Refined wheat flour (maida)', 'Sugar', 'Palm oil', 'Iodised salt', 'Preservative (INS 202)'];
const pack = (claims: string[], ingredients = BISCUIT): ExtractedPack => ({
  productName: 'Test Biscuit',
  category: 'biscuits',
  claims: claims.map((text) => ({ text, location: 'front' as const })),
  ingredients: ingredients.map((name, order) => ({ name, declaredPercent: null, order })),
  nutrition: { basis: 'per_100g', servingSizeG: null, energyKcal: 480, proteinG: 7, carbsG: 65, sugarsG: 20, fatG: 20, satFatG: 9, fibreG: 2, sodiumMg: 300 } as ExtractedPack['nutrition'],
  ocrConfidence: 0.95,
});
const flagged = (claims: string[], ingredients?: string[]) => evaluateAll(pack(claims, ingredients)).flags.map((f) => `${f.ruleId} ${f.claimText}`);

describe('readHindi', () => {
  it('reads plain Hindi claim wording as the English the rules check', () => {
    expect(readHindi('100% प्राकृतिक')).toBe('100% natural');
    expect(readHindi('चीनी नहीं मिलाई गई')).toBe('no added sugar');
    expect(readHindi('अधिक  फाइबर')).toBe('high fibre');
    expect(readHindi('100% आटा')).toBe('100% atta');
  });
  it('matches whole words only, and both spellings of a dotted letter', () => {
    // "शुद्धता" (purity) is a different word from "शुद्ध" (pure).
    expect(readHindi('शुद्धता की गारंटी')).toBe('शुद्धता की गारंटी');
    expect(readHindi('ताज़ा')).toBe('fresh');
    expect(readHindi('ताज़ा')).toBe('fresh');
  });
  it('leaves text with no Hindi, and Hindi it does not know, as printed', () => {
    expect(readHindi('No Added Sugar')).toBe('No Added Sugar');
    expect(readHindi('स्वाद से सेहत तक')).toBe('स्वाद से सेहत तक');
  });
});

describe('Hindi claims through the rules', () => {
  it('flags what the English wording flags, quoting the pack in Hindi', () => {
    const got = flagged(['100% प्राकृतिक', 'सेहतमंद नाश्ता', 'चीनी नहीं मिलाई गई', 'कोई परिरक्षक नहीं', 'अधिक फाइबर']);
    for (const want of [
      'R-RESTRICTED-DESCRIPTORS 100% प्राकृतिक',
      'R-HEALTHY-DESCRIPTOR सेहतमंद नाश्ता',
      'R-NO-ADDED-SUGAR चीनी नहीं मिलाई गई',
      'R-NO-ADDED-ADDITIVES कोई परिरक्षक नहीं',
      'R-NUTRIENT-CLAIM-THRESHOLDS अधिक फाइबर',
    ]) expect(got).toContain(want);
    const f = evaluateAll(pack(['चीनी नहीं मिलाई गई'])).flags[0]!;
    expect(f.evidence).toContain('"चीनी नहीं मिलाई गई" (read as "no added sugar")');
  });
  it('does not flag "pure vegetarian", slogans, or Hindi it does not know (real packs)', () => {
    expect(flagged(['शुद्ध शाकाहारी', 'स्वाद से सेहत तक', 'हक से माँगो', 'Lite खाओ Lite रहो'])).toEqual([]);
    expect(evaluateAll(pack(['शुद्ध शाकाहारी'])).notSettled.map((n) => n.claimText)).toContain('शुद्ध शाकाहारी');
  });
  it('passes a Hindi claim the pack keeps', () => {
    expect(flagged(['चीनी नहीं मिलाई गई'], ['Whole wheat flour', 'Palm oil', 'Iodised salt'])).toEqual([]);
  });
});
