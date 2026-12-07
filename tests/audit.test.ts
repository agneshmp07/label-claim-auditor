import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { auditPack } from '../src/audit';
import { draftComplaint, licenceNumbers } from '../src/complaint';
import { mergePacks } from '../src/extract/merge';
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
    const report = auditPack(biscuit({ category: 'protein_powders' }));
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

  it('holds a nutrition-table flag when the table does not add up', () => {
    const lowFat = (satFatG: number) =>
      auditPack(
        biscuit({
          claims: [{ text: 'Low Fat', location: 'front' }],
          nutrition: { basis: 'per_100g', servingSizeG: null, energyKcal: 480, proteinG: 7, carbsG: 65, sugarsG: 20, addedSugarsG: null, fatG: 21, satFatG, fibreG: null, sodiumMg: null },
        }),
      );
    expect(lowFat(10).flags.map((f) => f.claimText)).toEqual(['Low Fat']);
    const held = lowFat(30);
    expect(held.flags).toHaveLength(0);
    expect(held.notSettled.find((n) => n.claimText === 'Low Fat')?.evidence).toContain("don't add up");
  });

  it('refuses portion guidance when no nutrition table was read', () => {
    const report = auditPack(biscuit(), { profile: { ageYears: 30 } });
    expect(report.portion?.status).toBe('refused');
  });

  it('carries the product name, every claim and a complaint draft on each flag', () => {
    const report = auditPack(biscuit({ productName: 'Test Biscuit', claims: [{ text: '100% Atta' }, { text: 'Crunchy' }] }));
    expect(report.productName).toBe('Test Biscuit');
    expect(report.claims).toEqual(['100% Atta', 'Crunchy']);
    expect(report.flags[0]?.complaint).toContain('Test Biscuit');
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
    expect(report.nutrition.serving).toEqual({ size: 180, unit: 'ml' });
    // Added sugar 6.9 g/100 ml x 180 ml = 12.42 g; a quarter of 50 g is 12.5 g, so 1 serving.
    expect(report.portion).toMatchObject({ status: 'ok', servingsPerDay: 1, limiting: 'sugarG' });
  });

  it('gives no portion when no profile is given', () => {
    expect(auditPack(biscuit()).portion).toBeNull();
  });
});

describe('juice from concentrate', () => {
  const juice = (claim: string) =>
    biscuit({
      category: 'juices',
      claims: [{ text: claim }],
      ingredients: [
        { name: 'Water', declaredPercent: null, order: 0 },
        { name: 'Concentrated Coconut Water', declaredPercent: 9, order: 1 },
      ],
    });

  it('never flags a juice claim against a concentrate percentage, and says why', () => {
    const report = auditPack(juice('99.99% Coconut Water'));
    expect(report.status).toBe('audited');
    expect(report.flags).toHaveLength(0);
    expect(report.notSettled[0]?.evidence).toContain('concentrate before water is added back');
  });

  it('still flags a juice whose fruit is declared as pulp, not concentrate', () => {
    const report = auditPack(
      biscuit({ category: 'juices', claims: [{ text: '100% Mango' }], ingredients: [{ name: 'Mango Pulp', declaredPercent: 35, order: 0 }] }),
    );
    expect(report.flags).toHaveLength(1);
  });
});

describe('draftComplaint', () => {
  it('names the product, quotes the claim and uses the conflict wording', () => {
    const flag = evaluatePack(biscuit())[0]!;
    const text = draftComplaint(flag, 'Test Biscuit');
    expect(text).toContain('Test Biscuit');
    expect(text).toContain('"100% Atta"');
    expect(text).toContain(describeFlag(flag));
    expect(text).not.toMatch(/lying|fraud|cheat/i);
  });

  it('carries what FSSAI asks for: licence number, shop link and the photos to attach', () => {
    const report = auditPack(biscuit({ fssaiLicences: ['100 1402 2002 711', '12345'] }));
    expect(report.fssaiLicences).toEqual(['10014022002711']);
    const text = report.flags[0]!.complaint;
    expect(text).toContain('printed on the pack: 10014022002711');
    expect(text).toContain('Bought online at:');
    expect(text).toContain('a photo of the ingredient list');
  });

  it('asks the shopper for the licence number when none was read', () => {
    const text = auditPack(biscuit()).flags[0]!.complaint;
    expect(text).toContain('[the 14-digit number next to the fssai logo on the pack]');
  });
});

describe('licence numbers', () => {
  it('keeps only 14-digit numbers, once each', () => {
    expect(licenceNumbers(['Lic. No. 10014022002711', '10014022002711', '1001402200271', null as never].filter(Boolean))).toEqual(['10014022002711']);
  });

  it('keeps the manufacturer and the marketer licence from different photos', () => {
    const front = biscuit({ fssaiLicences: ['12223999000031'] });
    const back = biscuit({ claims: [], fssaiLicences: ['10014022002711', '12223999000031'] });
    expect(mergePacks([front, back]).fssaiLicences).toEqual(['12223999000031', '10014022002711']);
  });
});

describe('runPipeline logging', () => {
  it('does not log a pack that was sent as JSON (sample or re-check)', async () => {
    let logged = 0;
    const result = await runPipeline({ pack: biscuit() }, { log: () => (logged += 1) });
    expect(result.status).toBe('done');
    expect(logged).toBe(0);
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
