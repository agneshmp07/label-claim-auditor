import { describe, expect, it } from 'vitest';
import { auditPack } from '../src/audit';
import { evaluateNotSettled, evaluatePack, loadRules, percentVerdict, roundingMargin } from '../src/rules/engine';
import { ExtractedPack } from '../src/schema';

const pack = (claim: string, declared: number) =>
  ExtractedPack.parse({
    category: 'biscuits',
    claims: [{ text: claim, location: 'front' }],
    ingredients: [{ name: 'Atta (Whole Wheat Flour)', declaredPercent: declared, order: 0 }],
    nutrition: null,
    ocrConfidence: 0.95,
  });

describe('roundingMargin', () => {
  it('is half a unit of the last printed decimal', () => {
    expect(roundingMargin(41)).toBe(0.5);
    expect(Math.abs(roundingMargin(99.6) - 0.05) < 1e-9).toBe(true);
    expect(Math.abs(roundingMargin(72.33) - 0.005) < 1e-9).toBe(true);
  });
});

describe('percentVerdict', () => {
  it('supports a claim the declared figure meets', () => {
    expect(percentVerdict(100, 100)).toBe('supported');
    expect(percentVerdict(72.33, 50)).toBe('supported');
  });

  it('contradicts a claim the whole rounding range is below', () => {
    expect(percentVerdict(72.33, 100)).toBe('contradicted');
    expect(percentVerdict(99.6, 100)).toBe('contradicted');
  });

  it('is within rounding when the rounding range reaches the claim', () => {
    // 99.6 printed means [99.55, 99.65); a claim of 99.62 could still be true.
    expect(percentVerdict(99.6, 99.62)).toBe('within_rounding');
  });
});

describe('flags and not-settled claims', () => {
  const rules = loadRules();

  it('does not flag a claim that rounding could explain', () => {
    expect(evaluatePack(pack('99.62% Atta', 99.6), rules, {})).toHaveLength(0);
  });

  it('reports that claim as not settled instead', () => {
    const notSettled = evaluateNotSettled(pack('99.62% Atta', 99.6), rules, {});
    expect(notSettled).toHaveLength(1);
    expect(notSettled[0]?.evidence).toContain('within rounding');
  });

  it('still flags a clear contradiction', () => {
    expect(evaluatePack(pack('100% Atta', 72.33), rules, {})).toHaveLength(1);
    // Only FSSAI's "100%" advisory note remains, which is advice, not an unsettled check.
    expect(evaluateNotSettled(pack('100% Atta', 72.33), rules, {}).filter((n) => !n.advisory)).toHaveLength(0);
  });

  it('carries not-settled claims into the audit report', () => {
    const report = auditPack(pack('99.62% Atta', 99.6));
    expect(report.flags).toHaveLength(0);
    expect(report.notSettled).toHaveLength(1);
  });
});
