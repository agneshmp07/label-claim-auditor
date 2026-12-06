import { z } from 'zod';
import { loadReferenceValues, type ReferenceValues } from '../config.js';
import type { Per100g } from '../nutrition/normalise.js';
import type { IngredientEntry } from '../schema.js';

export const ALLERGENS = ['milk', 'gluten', 'nuts', 'peanuts', 'soy', 'egg', 'sesame'] as const;

export const ProfileSchema = z.object({
  ageYears: z.number().int().min(0).max(120).optional(),
  pregnant: z.boolean().optional(),
  breastfeeding: z.boolean().optional(),
  conditions: z.array(z.string()).optional(),
  allergens: z.array(z.enum(ALLERGENS)).optional(),
});
export type Profile = z.infer<typeof ProfileSchema>;

type LimitKey = 'sugarG' | 'satFatG' | 'sodiumMg';

export type PortionResult =
  | { status: 'refused'; reason: string; allergenWarnings?: string[] }
  | {
      status: 'ok';
      /** Whole servings a day that fit the allowance, rounded down. */
      servingsPerDay: number;
      limiting: LimitKey;
      headline: string;
      maths: Array<{ limit: LimitKey; dailyLimit: number; share: number; perServing: number; servingsAllowed: number }>;
      tips: string[];
      allowance: number;
      note: string;
      allergenWarnings: string[];
    };

/** Ingredient words that signal each allergen. shortcut: plain substring match on English names; extend for regional names. */
const ALLERGEN_WORDS: Record<(typeof ALLERGENS)[number], string[]> = {
  milk: ['milk', 'whey', 'casein', 'lactose', 'butter', 'cream', 'cheese', 'ghee', 'curd', 'paneer'],
  gluten: ['wheat', 'atta', 'maida', 'barley', 'rye', 'oat', 'semolina', 'sooji', 'gluten'],
  nuts: ['almond', 'cashew', 'walnut', 'pistachio', 'hazelnut', 'nut'],
  peanuts: ['peanut', 'groundnut'],
  soy: ['soy', 'soya'],
  egg: ['egg'],
  sesame: ['sesame', 'til'],
};

export function findAllergens(ingredients: IngredientEntry[], allergens: Profile['allergens'] = []): string[] {
  const warnings: string[] = [];
  for (const allergen of allergens) {
    const hits = ingredients.filter((i) => ALLERGEN_WORDS[allergen].some((w) => new RegExp(`\\b${w}`, 'i').test(i.name)));
    if (hits.length > 0) {
      warnings.push(`Contains ${allergen}: the ingredient list includes ${hits.map((h) => h.name).join(', ')}.`);
    }
  }
  return warnings;
}

const LABEL: Record<LimitKey, string> = { sugarG: 'sugar', satFatG: 'saturated fat', sodiumMg: 'sodium' };

const TIPS: Record<LimitKey, string[]> = {
  sugarG: ['Skip it on days you have other sweets.', 'Pair it with protein or fibre, such as nuts or fruit.'],
  satFatG: ['Keep the rest of the day lower in fried and creamy foods.'],
  sodiumMg: ['Balance it with low-salt meals that day.'],
};

/**
 * Eat-it-Smart: a portion that fits within general daily limits, as set out in the brief.
 * servings_n = (DAILY_LIMIT[n] * ALLOWANCE) / per_serving[n]; servings = floor(min(servings_n)).
 * Refuses (never guesses) for people it must not advise and for data it cannot trust.
 */
export function portionGuidance(
  per100g: Per100g,
  servingG: number | null,
  profile: Profile,
  ref: ReferenceValues = loadReferenceValues(),
  opts: { dataIssues?: string[]; ingredients?: IngredientEntry[] } = {},
): PortionResult {
  const allergenWarnings = findAllergens(opts.ingredients ?? [], profile.allergens);
  const refuse = (reason: string): PortionResult => ({ status: 'refused', reason, allergenWarnings });

  if (profile.ageYears === undefined) return refuse('Add your age to see a portion.');
  if (profile.ageYears < 18) return refuse('Portions are not suggested for under-18s. Please ask a doctor or dietitian.');
  if (profile.pregnant || profile.breastfeeding) {
    return refuse('Portions are not suggested during pregnancy or breastfeeding. Please ask a doctor or dietitian.');
  }
  if (profile.conditions && profile.conditions.length > 0) {
    return refuse('Portions are not suggested when you have a health condition. Please ask a doctor or dietitian.');
  }
  if (allergenWarnings.length > 0) return refuse('This pack lists an ingredient you are allergic to, so no portion is suggested.');
  if (opts.dataIssues && opts.dataIssues.length > 0) {
    return refuse("The label's numbers don't add up, so a portion can't be trusted.");
  }
  if (servingG === null || servingG <= 0) return refuse('The pack prints no serving size, so a portion cannot be worked out.');

  // Use added sugars where printed; otherwise total sugars, which errs on the safe side.
  const sugarPer100 = per100g.addedSugarsG ?? per100g.sugarsG;
  // Saturated fat is part of total fat, so a printed 0 g fat with no saturated-fat row means 0 g.
  const satFat = per100g.satFatG ?? (per100g.fatG === 0 ? 0 : null);
  const amounts: Record<LimitKey, number | null> = { sugarG: sugarPer100, satFatG: satFat, sodiumMg: per100g.sodiumMg };
  if (Object.values(amounts).some((v) => v === null)) {
    return refuse('The nutrition table is missing sugar, saturated fat or sodium, so a portion cannot be worked out.');
  }
  const limits = ref.dailyLimits;
  if (limits.sugarG === null || limits.satFatG === null || limits.sodiumMg === null) {
    return refuse('Daily limits are not set, so no portion is shown.');
  }

  const allowance = ref.allowance.value;
  const maths = (Object.keys(amounts) as LimitKey[]).map((limit) => {
    const dailyLimit = limits[limit]!;
    const share = dailyLimit * allowance;
    const perServing = Math.round(((amounts[limit]! * servingG) / 100) * 100) / 100;
    const servingsAllowed = perServing > 0 ? Math.round((share / perServing) * 100) / 100 : Infinity;
    return { limit, dailyLimit, share, perServing, servingsAllowed };
  });
  const worst = maths.reduce((a, b) => (b.servingsAllowed < a.servingsAllowed ? b : a));
  const servingsPerDay = Number.isFinite(worst.servingsAllowed) ? Math.floor(worst.servingsAllowed) : 3;

  const name = LABEL[worst.limit];
  let headline: string;
  if (servingsPerDay === 0) {
    headline = `Less than one serving a day: one serving uses more than a quarter of a day's ${name} limit. Best as an occasional treat, or share it.`;
  } else if (servingsPerDay >= 3) {
    headline = `Even 3 servings stay within a quarter of the day's limits for sugar, saturated fat and sodium.`;
  } else {
    headline = `Up to ${servingsPerDay} serving${servingsPerDay > 1 ? 's' : ''} a day, limited by ${name}.`;
  }

  return {
    status: 'ok',
    servingsPerDay: Math.min(servingsPerDay, 3),
    limiting: worst.limit,
    headline,
    maths,
    tips: servingsPerDay >= 3 ? [] : TIPS[worst.limit],
    allowance,
    note:
      "A general guide from population limits, not medical advice. It can't see the rest of your day, your activity or your medication. Limits are not yet reviewed by a dietitian.",
    allergenWarnings,
  };
}
