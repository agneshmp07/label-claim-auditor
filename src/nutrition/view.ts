import { loadYaml } from '../config';
import type { Per100g } from './normalise';

/**
 * What a pack's nutrition table says, shown on a shared basis. It describes the
 * numbers only. It never says what a food does for a person (see config/nutrient_glossary.yaml).
 */
export interface NutritionRow {
  key: string;
  label: string;
  unit: string;
  /** Amount per 100 g or 100 ml. */
  per100: number | null;
  /** Amount per serving, worked out from the printed serving size. Null when no serving size is printed. */
  perServing: number | null;
  /** The "% reference intake" printed on the pack, if the pack prints one for this row. */
  printedRI: number | null;
  definition: string;
}

interface Glossary {
  nutrients: Record<string, { label: string; unit: string; definition: string }>;
}

type PrintedRI = Record<string, number | null | undefined> | null | undefined;

const ROWS: Array<{ key: string; field: keyof Per100g | 'salt'; riKey?: string }> = [
  { key: 'energy', field: 'energyKcal', riKey: 'energy' },
  { key: 'protein', field: 'proteinG', riKey: 'protein' },
  { key: 'carbohydrate', field: 'carbsG' },
  { key: 'sugars', field: 'sugarsG', riKey: 'sugars' },
  { key: 'addedSugars', field: 'addedSugarsG' },
  { key: 'fat', field: 'fatG', riKey: 'fat' },
  { key: 'saturates', field: 'satFatG', riKey: 'saturates' },
  { key: 'fibre', field: 'fibreG' },
  { key: 'sodium', field: 'sodiumMg' },
  { key: 'salt', field: 'salt', riKey: 'salt' },
];

const round2 = (x: number) => Math.round(x * 100) / 100;

/** Salt in grams from sodium in milligrams: sodium × 2.5, then mg to g. */
function saltGramsPer100(p: Per100g): number | null {
  return p.sodiumMg === null ? null : round2((p.sodiumMg * 2.5) / 1000);
}

export function buildNutritionView(
  per100: Per100g,
  servingG: number | null,
  printedRI: PrintedRI,
  glossary: Glossary = loadYaml<Glossary>('config/nutrient_glossary.yaml'),
): NutritionRow[] {
  return ROWS.map(({ key, field, riKey }) => {
    const def = glossary.nutrients[key];
    if (!def) throw new Error(`No glossary definition for ${key}`);
    const value = field === 'salt' ? saltGramsPer100(per100) : per100[field];
    const ri = riKey ? printedRI?.[riKey] : undefined;
    return {
      key,
      label: def.label,
      unit: def.unit,
      per100: value,
      perServing: value === null || servingG === null || servingG <= 0 ? null : round2((value * servingG) / 100),
      printedRI: ri ?? null,
      definition: def.definition,
    };
  });
}
