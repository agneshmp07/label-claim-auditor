import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { auditPack } from '../src/audit';
import { draftComplaint } from '../src/complaint';
import { appendFlagLog } from '../src/log/flagLog';
import { runPipeline } from '../src/pipeline';
import { describeFlag, evaluatePack } from '../src/rules/engine';
import { ExtractedPack } from '../src/schema';

const biscuit = (over: Record<string, unknown> = {}) =>
  ExtractedPack.parse({
    category: 'biscuits',
    claims: [{ text: '100% Atta', location: 'front' }],
    ingredients: [{ name: 'Atta (Whole Wheat Flour)', declaredPercent: 72.33, order: 0 }],
    nutrition: null,
    ocrConfidence: 0.95,
    ...over,
  });

describe('auditPack', () => {
  it('flags the FSSAI-style contradiction and uses conflict wording', () => {
    const report = auditPack(biscuit());
    expect(report.status).toBe('audited');
    expect(report.flags).toHaveLength(1);
    expect(report.flags[0]?.description).toContain('conflicts with the listed ingredients');
  });

  it('does not audit a category that is only planned', () => {
    const report = auditPack(biscuit({ category: 'juices' }));
    expect(report.status).toBe('unsupported_category');
    expect(report.flags).toHaveLength(0);
  });

  it('reports a per-serving panel with no serving size as a note, not a number', () => {
    const report = auditPack(
      biscuit({
        nutrition: {
          basis: 'per_serving',
          servingSizeG: null,
          energyKcal: 100,
          proteinG: 1,
          carbsG: 10,
          sugarsG: 3,
          addedSugarsG: null,
          fatG: 4,
          satFatG: null,
          fibreG: null,
          sodiumMg: null,
        },
      }),
    );
    expect(report.nutrition.per100g).toBeNull();
    expect(report.nutrition.note).toContain('serving size');
  });

  it('refuses portion guidance when a profile is given but the limits are unverified', () => {
    const report = auditPack(biscuit(), { profile: { ageYears: 30 } });
    expect(report.portion?.status).toBe('refused');
  });

  it('reads a printed ml serving and says it is treated as grams', () => {
    const report = auditPack(
      biscuit({
        category: 'dairy_drinks',
        nutrition: {
          basis: 'per_100g',
          servingSizeG: 180,
          servingUnit: 'ml',
          energyKcal: 60,
          proteinG: 2,
          carbsG: 10.1,
          sugarsG: 9.3,
          addedSugarsG: 6.9,
          fatG: 1.3,
          satFatG: 1.1,
          fibreG: null,
          sodiumMg: 63.9,
        },
      }),
      { profile: { ageYears: 30 } },
    );
    expect(report.nutrition.note).toContain('treated as grams');
    expect(report.nutrition.issues).toHaveLength(0);
    // Limits are still unverified, so portion stays refused even with the serving read.
    expect(report.portion?.status).toBe('refused');
  });

  it('gives no portion when no profile is given', () => {
    expect(auditPack(biscuit()).portion).toBeNull();
  });
});

describe('draftComplaint', () => {
  it('marks the draft as unsendable while the clause is unverified', () => {
    const flag = evaluatePack(biscuit())[0]!;
    const text = draftComplaint(flag, 'Test Biscuit');
    expect(text.startsWith('DRAFT:')).toBe(true);
    expect(text).toContain('"100% Atta"');
    expect(text).toContain(describeFlag(flag));
  });

  it('has no draft warning once the clause is verified', () => {
    const flag = { ...evaluatePack(biscuit())[0]!, clause: 'Clause 1', clauseVerified: true };
    expect(draftComplaint(flag, 'Test Biscuit').startsWith('DRAFT:')).toBe(false);
  });
});

describe('appendFlagLog', () => {
  it('writes one line per flag and nothing for a clean pack', () => {
    const dir = mkdtempSync(join(tmpdir(), 'flaglog-'));
    const path = join(dir, 'flag-log.jsonl');
    const flagged = auditPack(biscuit());
    expect(appendFlagLog(flagged, path, new Date('2026-12-04T00:00:00Z'))).toBe(1);
    expect(appendFlagLog(auditPack(biscuit({ claims: [] })), path)).toBe(0);
    const lines = readFileSync(path, 'utf8').trim().split('\n');
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!).ruleId).toBe('R-PCT-CLAIM-CONTRADICTION');
  });
});

describe('runPipeline', () => {
  it('rejects input with neither a photo nor a pack', async () => {
    const result = await runPipeline({});
    expect(result.status).toBe('invalid');
  });

  it('rejects a pack that breaks the schema', async () => {
    const result = await runPipeline({ pack: { category: 'biscuits' } });
    expect(result.status).toBe('invalid');
  });

  it('asks for a retake on a blurry photo', async () => {
    const send = async () =>
      JSON.stringify({ category: 'biscuits', claims: [], ingredients: [], nutrition: null, ocrConfidence: 0.2 });
    const result = await runPipeline(
      { images: [{ data: Buffer.from('img'), mediaType: 'image/jpeg' }] },
      { send, log: () => {} },
    );
    expect(result.status).toBe('retake');
  });

  it('audits a photo end to end with an injected reader', async () => {
    const send = async () =>
      JSON.stringify({
        category: 'biscuits',
        claims: [{ text: '100% Atta', location: 'front' }],
        ingredients: [{ name: 'Atta (Whole Wheat Flour)', declaredPercent: 72.33, order: 0 }],
        nutrition: null,
        ocrConfidence: 0.95,
      });
    let logged = 0;
    const result = await runPipeline(
      { images: [{ data: Buffer.from('img'), mediaType: 'image/png' }] },
      { send, log: () => (logged += 1) },
    );
    expect(result.status).toBe('done');
    expect(logged).toBe(1);
  });
});
