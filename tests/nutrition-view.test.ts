import { describe, expect, it } from 'vitest';
import { loadYaml } from '../src/config';
import { NUTRIENTS, type Per100g } from '../src/nutrition/normalise';
import { buildNutritionView } from '../src/nutrition/view';

const per100 = (over: Partial<Per100g> = {}): Per100g => {
  const out = {} as Per100g;
  for (const n of NUTRIENTS) out[n] = null;
  return { ...out, ...over };
};

const row = (rows: ReturnType<typeof buildNutritionView>, key: string) => rows.find((r) => r.key === key)!;

describe('buildNutritionView', () => {
  const values = per100({ energyKcal: 60, proteinG: 2, sugarsG: 9.3, fatG: 1.3, sodiumMg: 63.9 });

  it('gives the per-100 figure and the per-serving figure worked out from the serving size', () => {
    const rows = buildNutritionView(values, 180, null);
    expect(row(rows, 'energy').per100).toBe(60);
    expect(row(rows, 'energy').perServing).toBe(108);
    expect(row(rows, 'sugars').perServing).toBe(16.74);
  });

  it('shows one serving as a share of the daily limit for sugar, saturated fat and sodium only', () => {
    const rows = buildNutritionView(values, 180, null, undefined, { sugarG: 50, satFatG: 22, sodiumMg: 2000 });
    // 16.74 g of a 50 g limit is about 33%.
    expect(row(rows, 'sugars').percentOfDailyLimit).toBe(33);
    expect(row(rows, 'energy').percentOfDailyLimit).toBeNull();
  });

  it('moves the sugar share to added sugars when the pack prints them', () => {
    const limits = { sugarG: 50, satFatG: 22, sodiumMg: 2000 };
    const rows = buildNutritionView({ ...values, addedSugarsG: 5 }, 200, null, undefined, limits);
    expect(row(rows, 'sugars').percentOfDailyLimit).toBeNull();
    expect(row(rows, 'addedSugars').percentOfDailyLimit).toBe(20);
  });

  it('leaves the per-serving figure empty when no serving size is printed', () => {
    expect(row(buildNutritionView(values, null, null), 'energy').perServing).toBeNull();
  });

  it('works out salt from sodium (sodium × 2.5, in grams)', () => {
    expect(row(buildNutritionView(values, null, null), 'salt').per100).toBe(0.16);
  });

  it('passes through only the % reference intake the pack printed', () => {
    const rows = buildNutritionView(values, 180, { energy: 5, sugars: 19 });
    expect(row(rows, 'energy').printedRI).toBe(5);
    expect(row(rows, 'sugars').printedRI).toBe(19);
    expect(row(rows, 'fat').printedRI).toBeNull();
  });

  it('shows a row for every nutrient, each with a definition', () => {
    const rows = buildNutritionView(values, null, null);
    expect(rows).toHaveLength(10);
    for (const r of rows) expect(r.definition.length).toBeGreaterThan(0);
  });
});

describe('nutrient definitions', () => {
  it('describe what is measured and never what a food does for the body', () => {
    const glossary = loadYaml<{ nutrients: Record<string, { definition: string }> }>('config/nutrient_glossary.yaml');
    const forbidden = /health|benefit|boost|improv|good for|gain|build|muscle|weight|immun|heart|diabet|prevent|cure|nutritious|strengthen/i;
    for (const [key, entry] of Object.entries(glossary.nutrients)) {
      expect(`${key}: ${entry.definition}`).not.toMatch(forbidden);
    }
  });
});
