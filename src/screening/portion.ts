import { z } from 'zod';
import { loadReferenceValues, type ReferenceValues } from '../config';
import type { Per100g } from '../nutrition/normalise';

export const ProfileSchema = z.object({
  ageYears: z.number().int().min(0).max(120).optional(),
  pregnant: z.boolean().optional(),
  conditions: z.array(z.string()).optional(),
});
export type Profile = z.infer<typeof ProfileSchema>;

export type PortionResult =
  | { status: 'refused'; reason: string }
  | {
      status: 'ok';
      shares: Array<{ limit: 'sugarG' | 'satFatG' | 'sodiumMg'; percentOfDailyLimit: number; overAllowance: boolean }>;
      allowance: number;
      note: string;
    };

const LIMIT_TO_NUTRIENT = [
  { limit: 'sugarG', nutrient: 'sugarsG' },
  { limit: 'satFatG', nutrient: 'satFatG' },
  { limit: 'sodiumMg', nutrient: 'sodiumMg' },
] as const;

/**
 * General portion guidance. Refuses (never guesses) when a person is excluded,
 * when the profile is incomplete, when the daily limits are unverified, or when data is missing.
 */
export function portionGuidance(
  per100g: Per100g,
  servingG: number | null,
  profile: Profile,
  ref: ReferenceValues = loadReferenceValues(),
): PortionResult {
  if (profile.ageYears === undefined) {
    return { status: 'refused', reason: 'Age is needed before portion guidance can be shown.' };
  }
  if (profile.ageYears < 18) {
    return { status: 'refused', reason: 'Portion guidance is not shown for under-18s.' };
  }
  if (profile.pregnant) {
    return { status: 'refused', reason: 'Portion guidance is not shown during pregnancy.' };
  }
  if (profile.conditions && profile.conditions.length > 0) {
    return { status: 'refused', reason: 'Portion guidance is not shown for listed health conditions.' };
  }
  if (servingG === null || servingG <= 0) {
    return { status: 'refused', reason: 'The serving size is missing, so a portion cannot be worked out.' };
  }
  const limits = ref.dailyLimits;
  if (Object.values(limits).every((v) => v === null)) {
    return {
      status: 'refused',
      reason: 'Daily reference limits have not been verified yet, so no portion guidance is shown.',
    };
  }

  const allowance = ref.allowance.value;
  const shares: Array<{ limit: 'sugarG' | 'satFatG' | 'sodiumMg'; percentOfDailyLimit: number; overAllowance: boolean }> = [];
  for (const { limit, nutrient } of LIMIT_TO_NUTRIENT) {
    const limitValue = limits[limit];
    const per100 = per100g[nutrient];
    if (limitValue === null || limitValue <= 0 || per100 === null) continue;
    const eaten = (per100 * servingG) / 100;
    const share = eaten / limitValue;
    shares.push({
      limit,
      percentOfDailyLimit: Math.round(share * 1000) / 10,
      overAllowance: share > allowance,
    });
  }

  if (shares.length === 0) {
    return { status: 'refused', reason: 'The nutrition values needed for a portion are missing.' };
  }
  return {
    status: 'ok',
    shares,
    allowance,
    note: `Allowance of ${allowance} of a day's limit is an unverified assumption. General guidance, not medical advice.`,
  };
}
