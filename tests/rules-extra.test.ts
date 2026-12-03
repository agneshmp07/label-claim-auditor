import { describe, expect, it } from 'vitest';
import { findRestrictedDescriptors, findUnqualifiedHundred } from '../src/rules/descriptors';
import { evaluatePack, loadRules, type Rule } from '../src/rules/engine';
import { ExtractedPack } from '../src/schema';

const pack = (claims: string[]) =>
  ExtractedPack.parse({
    category: 'biscuits',
    claims: claims.map((text) => ({ text, location: 'front' })),
    ingredients: [{ name: 'Atta', declaredPercent: null, order: 0 }],
    nutrition: null,
    ocrConfidence: 0.95,
  });

const restricted: Rule = {
  id: 'TEST-RESTRICTED',
  type: 'restricted-descriptor',
  status: 'active',
  description: 'test only',
  clause: null,
  clauseVerified: false,
  sourceUrl: 'https://example.test',
  effectiveDate: null,
  version: 1,
  terms: ['natural', 'fresh'],
};

const unqualified: Rule = { ...restricted, id: 'TEST-100', type: 'unqualified-hundred-percent', terms: undefined };

describe('restricted descriptors', () => {
  it('matches whole words only', () => {
    expect(findRestrictedDescriptors(['Natural and fresh'], ['natural', 'fresh'])).toHaveLength(2);
    expect(findRestrictedDescriptors(['Naturally sweet'], ['natural'])).toHaveLength(0);
  });

  it('flags when the rule is active', () => {
    const flags = evaluatePack(pack(['Made with natural goodness']), [restricted], {});
    expect(flags).toHaveLength(1);
    expect(flags[0]?.evidence).toContain('"natural"');
    expect(flags[0]?.ruleId).toBe('TEST-RESTRICTED');
  });

  it('never flags while the shipped rule is disabled for human verification', () => {
    const shipped = loadRules();
    const flags = evaluatePack(pack(['100% natural and fresh']), shipped, {});
    expect(flags.some((f) => f.ruleId === 'R-RESTRICTED-DESCRIPTORS')).toBe(false);
    expect(flags.some((f) => f.ruleId === 'R-UNQUALIFIED-100')).toBe(false);
  });
});

describe('unqualified 100%', () => {
  it('finds "100%" in any spacing', () => {
    expect(findUnqualifiedHundred(['100% pure', '100 % crunchy', 'Crunchy'])).toEqual([
      '100% pure',
      '100 % crunchy',
    ]);
  });

  it('flags when the rule is active', () => {
    const flags = evaluatePack(pack(['100% crunchy']), [unqualified], {});
    expect(flags).toHaveLength(1);
    expect(flags[0]?.evidence).toContain('FSSAI has advised');
  });
});
