import { ExtractedPack, type Claim, type IngredientEntry, type NutritionPanel } from '../schema.js';

export class MergeConflictError extends Error {}

/** A table with at least this many printed values counts as a full nutrition table. */
const FULL_TABLE_MIN_VALUES = 5;
const NON_VALUE_KEYS = new Set(['basis', 'servingSizeG', 'servingUnit', 'percentRI', 'percentRIBasis', 'micronutrients']);

/** Printed % RI and vitamins are not part of the table that must agree between photos. Optional rows count as null when absent. */
const withoutRI = (n: NutritionPanel): string =>
  JSON.stringify({
    ...n,
    transFatG: n.transFatG ?? null,
    cholesterolMg: n.cholesterolMg ?? null,
    percentRI: undefined,
    percentRIBasis: undefined,
    micronutrients: undefined,
  });

function countNutrients(n: NutritionPanel): number {
  return Object.entries(n).filter(
    ([key, value]) => !NON_VALUE_KEYS.has(key) && value !== null,
  ).length;
}

/**
 * Combines the reads of several photos of one pack (front, back, nutrition).
 * Claims are pooled. Ingredients and nutrition come from the one photo that has them.
 * Two photos that disagree on the same thing are an error, never silently merged.
 */
export function mergePacks(packs: ExtractedPack[]): ExtractedPack {
  if (packs.length === 0) throw new MergeConflictError('No photos were read.');

  const categories = [...new Set(packs.map((p) => p.category).filter((c) => c !== 'other'))];
  if (categories.length > 1) {
    throw new MergeConflictError(`The photos disagree on the category: ${categories.join(', ')}.`);
  }

  const withIngredients = packs.filter((p) => p.ingredients.length > 0);
  const ingredientLists = withIngredients.map((p) => JSON.stringify(p.ingredients));
  if (new Set(ingredientLists).size > 1) {
    throw new MergeConflictError('More than one photo lists different ingredients. Send one photo of the ingredient list.');
  }

  // A front-of-pack headline ("Energy 108 kcal") is a partial read, not a table.
  // Only full tables are compared; partial reads are ignored unless nothing else exists.
  const reads = packs.map((p) => p.nutrition).filter((n): n is NutritionPanel => n !== null);
  const fullTables = reads.filter((n) => countNutrients(n) >= FULL_TABLE_MIN_VALUES);
  if (new Set(fullTables.map(withoutRI)).size > 1) {
    throw new MergeConflictError('More than one photo has a different nutrition table. Send one photo of the nutrition panel.');
  }
  const chosen = fullTables[0] ?? [...reads].sort((a, b) => countNutrients(b) - countNutrients(a))[0] ?? null;
  // The % figures and the column they belong to travel together, from the same photo.
  const riRead = reads.find((n) => n.percentRI);
  const percentRI = riRead?.percentRI ?? null;
  const percentRIBasis = riRead?.percentRIBasis ?? null;
  const micronutrients = reads.map((n) => n.micronutrients ?? []).sort((a, b) => b.length - a.length)[0] ?? [];
  const nutrition = chosen ? { ...chosen, percentRI, percentRIBasis, micronutrients } : null;

  const claims: Claim[] = packs.flatMap((p) => p.claims);
  const ingredients: IngredientEntry[] = withIngredients[0]?.ingredients ?? [];

  return ExtractedPack.parse({
    productName: packs.find((p) => p.productName)?.productName ?? null,
    category: categories[0] ?? packs[0]!.category,
    claims,
    ingredients,
    nutrition,
    // The weakest read limits the whole pack, so one blurry photo cannot hide behind a sharp one.
    ocrConfidence: Math.min(...packs.map((p) => p.ocrConfidence)),
  });
}
