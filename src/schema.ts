import { z } from 'zod';

/**
 * Strict shape of what the vision model must return after reading a pack.
 * The model only READS the pack. It never decides a flag, verdict or portion.
 */

export const IngredientEntry = z.object({
  name: z.string().min(1),
  /** Declared percentage of this ingredient, or null when the pack gives none. */
  declaredPercent: z.number().min(0).max(100).nullable(),
  /** Position in the ingredient list (0 = first). */
  order: z.number().int().nonnegative(),
});

export const Claim = z.object({
  text: z.string().min(1),
  location: z.enum(['front', 'back', 'side', 'unknown']).default('unknown'),
  /** Part of the brand or product name, the logo, a trade mark or a tagline printed with the logo. */
  brand: z.boolean().optional(),
});

const nullableNumber = z.number().nonnegative().nullable();
// Any other word the model returns ("per_serve", a real reply) means the column is not clear: null, never a guess.
const RIBasis = z.enum(['per_100g', 'per_serving']).nullish().catch(null);

export const NutritionPanel = z.object({
  basis: z.enum(['per_100g', 'per_serving']),
  servingSizeG: nullableNumber,
  /** Unit printed with the serving size. Liquids are often printed in ml. */
  /** Null when no serving size is printed. Treated as grams. */
  servingUnit: z.enum(['g', 'ml']).nullish(),
  energyKcal: nullableNumber,
  proteinG: nullableNumber,
  carbsG: nullableNumber,
  sugarsG: nullableNumber,
  addedSugarsG: nullableNumber,
  fatG: nullableNumber,
  satFatG: nullableNumber,
  fibreG: nullableNumber,
  sodiumMg: nullableNumber,
  /** Optional rows: older reads and many packs don't print them. */
  transFatG: nullableNumber.nullish(),
  cholesterolMg: nullableNumber.nullish(),
  /** The "% reference intake" figures printed on the pack, if any. Printed values only. */
  percentRI: z.record(z.string(), nullableNumber).nullish(),
  /** Which column the % RI / % RDA figures are printed in. Null when the pack doesn't make it clear. */
  percentRIBasis: RIBasis,
  /** Vitamins and minerals as printed, on the same basis as the table. */
  micronutrients: z
    .array(
      z.object({
        name: z.string().min(1),
        amount: nullableNumber,
        unit: z.string().nullish(),
        percentRI: nullableNumber.nullish(),
        percentRIBasis: RIBasis,
      }),
    )
    .nullish(),
});

export const ExtractedPack = z.object({
  /** Brand and product name as printed on the front, if readable. */
  productName: z.string().nullish(),
  category: z.string().min(1),
  claims: z.array(Claim),
  ingredients: z.array(IngredientEntry),
  nutrition: NutritionPanel.nullable(),
  /** FSSAI licence or registration numbers printed on the pack (manufacturer, marketer). FSSAI asks for one in a complaint. */
  fssaiLicences: z.array(z.string()).nullish(),
  /** 0 to 1. Low values must lead to a retake request, not a guess. */
  ocrConfidence: z.number().min(0).max(1),
});

export type ExtractedPack = z.infer<typeof ExtractedPack>;
export type IngredientEntry = z.infer<typeof IngredientEntry>;
export type Claim = z.infer<typeof Claim>;
export type NutritionPanel = z.infer<typeof NutritionPanel>;
