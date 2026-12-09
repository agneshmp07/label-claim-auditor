import { describe, expect, it } from 'vitest';
import { categoryStatus } from '../src/config';
import { parsePercentClaim } from '../src/rules/claimParser';
import { describeFlag, evaluateAll, evaluatePack, loadRules, pendingRules } from '../src/rules/engine';
import { ExtractedPack } from '../src/schema';

const pack = (claim: string, ingredientName: string, declaredPercent: number | null) =>
  ExtractedPack.parse({
    category: 'biscuits',
    claims: [{ text: claim, location: 'front' }],
    ingredients: [{ name: ingredientName, declaredPercent, order: 0 }],
    nutrition: null,
    ocrConfidence: 0.95,
  });

describe('parsePercentClaim', () => {
  it('parses "100% Atta"', () => {
    expect(parsePercentClaim('100% Atta')).toEqual({ percent: 100, subject: 'atta' });
  });
  it('parses decimals and extra spaces', () => {
    expect(parsePercentClaim(' 99.5 %  Whole   Wheat ')).toEqual({
      percent: 99.5,
      subject: 'whole wheat',
    });
  });
  it('returns null for non-percentage text', () => {
    expect(parsePercentClaim('Crunchy and tasty')).toBeNull();
  });
  it('returns null for out-of-range percentages', () => {
    expect(parsePercentClaim('150% Atta')).toBeNull();
    expect(parsePercentClaim('0% Sugar')).toBeNull();
  });
});

describe('evaluatePack', () => {
  it('flags a claim above the declared percentage and cites the evidence', () => {
    const flags = evaluatePack(pack('100% Atta', 'Atta (Whole Wheat Flour)', 72.33));
    expect(flags).toHaveLength(1);
    expect(flags[0]?.evidence).toContain('72.33%');
    expect(flags[0]?.ruleId).toBe('R-PCT-CLAIM-CONTRADICTION');
  });
  it('does not flag when the claim matches', () => {
    expect(evaluatePack(pack('100% Atta', 'Atta (Whole Wheat Flour)', 100))).toHaveLength(0);
  });
  it('does not read "100% veg" as an amount of vegetable fat (a real pack)', () => {
    expect(evaluatePack(pack('100% VEG', 'Dark Compound (Sugar, Hydrogenated Vegetable Fat)', 20))).toHaveLength(0);
  });
  it('stays silent when no percentage is declared', () => {
    expect(evaluatePack(pack('100% Atta', 'Atta (Whole Wheat Flour)', null))).toHaveLength(0);
  });
  it('uses conflict wording, never an accusation', () => {
    const [flag] = evaluatePack(pack('100% Atta', 'Atta (Whole Wheat Flour)', 72.33));
    const text = describeFlag(flag!).toLowerCase();
    expect(text).toContain('conflicts with the listed ingredients');
    expect(text).not.toMatch(/lying|lies|fraud|cheat/);
  });
});

describe('a percentage the pack says counts only the flour', () => {
  it('reports, not flags, "100% Atta" when the pack notes the claim is on a flour basis', () => {
    // A real pack: front "100% ATTA", back "Made with wheat flour (Atta). On % flour basis.", atta declared at 63%.
    const p = { ...pack('100% Atta', 'Wheat flour (Atta)', 63), claims: [{ text: '100% Atta', location: 'front' as const }, { text: 'Made with wheat flour (Atta). On % flour basis.', location: 'back' as const }] };
    expect(evaluatePack(p)).toHaveLength(0);
    expect(evaluateAll(p).notSettled.map((r) => r.ruleId)).toContain('R-PCT-CLAIM-CONTRADICTION');
  });

  it('reports, not flags, "100% ATTA#" when the # footnote was not in the photos (a real pack)', () => {
    const p = pack('100% ATTA#', 'Wheat flour (Atta)', 65.5);
    expect(evaluatePack(p)).toHaveLength(0);
    expect(evaluateAll(p).notSettled.some((n) => n.evidence.includes('footnote was not in the photos'))).toBe(true);
  });

  it('reports "100% ATTA#" when the footnote says no maida was added (a real pack)', () => {
    const p = { ...pack('100% ATTA#', 'Wheat flour (Atta)', 49), claims: [{ text: '100% ATTA#', location: 'front' as const }, { text: '#Made from wheat flour (atta). No maida added in the recipe', location: 'back' as const }] };
    expect(evaluatePack(p)).toHaveLength(0);
    expect(evaluateAll(p).notSettled.some((n) => n.evidence.includes('counts only the flour'))).toBe(true);
  });

  it('still flags "100% Atta*" when its footnote was read and does not limit the claim', () => {
    const p = { ...pack('100% Atta*', 'Wheat flour (Atta)', 65.5), claims: [{ text: '100% Atta*', location: 'front' as const }, { text: '*Image for illustration only', location: 'front' as const }] };
    expect(evaluatePack(p)).toHaveLength(1);
  });
});

describe('rules and config', () => {
  it('never runs rules that need human verification', () => {
    const rules = loadRules().map((r) => ({ ...r, status: 'NEEDS_HUMAN_VERIFICATION' as const }));
    expect(pendingRules(rules)).toHaveLength(rules.length);
    expect(evaluatePack(pack('100% Atta', 'Atta (Whole Wheat Flour)', 72.33), rules)).toHaveLength(0);
  });
  it('knows every rule type it ships with', () => {
    expect(() => evaluatePack(pack('100% Atta', 'Atta', 50), loadRules())).not.toThrow();
    const odd = { ...loadRules()[0]!, type: 'no-such-type' };
    expect(() => evaluatePack(pack('100% Atta', 'Atta', 50), [odd])).toThrow(/unknown type/);
  });
  it('has no invented clause numbers: an unverified clause must cite the text it was checked against', () => {
    for (const rule of loadRules()) {
      if (!rule.clauseVerified && rule.clause !== null) {
        expect(rule.clauseSource ?? '').toMatch(/compendium|gazette|regulation|press release/i);
      }
    }
  });
  it('treats unknown categories as unsupported', () => {
    expect(categoryStatus('biscuits')).toBe('demo');
    expect(categoryStatus('protein_powders')).toBe('demo');
    expect(categoryStatus('baby_food')).toBe('unsupported');
  });
});

describe('schema', () => {
  it('rejects out-of-range model output', () => {
    expect(() =>
      ExtractedPack.parse({
        category: 'biscuits',
        claims: [],
        ingredients: [{ name: 'Atta', declaredPercent: 140, order: 0 }],
        nutrition: null,
        ocrConfidence: 0.9,
      }),
    ).toThrow();
  });
});
