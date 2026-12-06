import { loadYaml } from '../config.js';
import type { IngredientEntry, NutritionPanel } from '../schema.js';
import type { Per100g } from './normalise.js';

export interface FactItem {
  title: string;
  text: string;
}

export interface FoodFacts {
  benefits: FactItem[];
  cons: FactItem[];
}

interface FactsConfig {
  cons: Record<'sugarsG' | 'satFatG' | 'fatG' | 'saltG', { food: number; drink: number; unit: string; title: string }>;
  addedSugarWords: string[];
  benefits: {
    protein: { minPercentEnergy: number; title: string; text: string };
    fibre: { minPer100: number; title: string; text: string };
  };
  micronutrients: { minPercentRI: number; text: Record<string, string> };
}

type Micros = NonNullable<NutritionPanel['micronutrients']>;

/**
 * Benefits and cons from the reviewed-style lookup table in config/nutrient_facts.yaml.
 * Every line is triggered by a printed number crossing a stated threshold, never by free text.
 */
export function buildFoodFacts(
  per100: Per100g,
  opts: { isDrink: boolean; ingredients: IngredientEntry[]; micronutrients?: Micros | null },
  cfg: FactsConfig = loadYaml<FactsConfig>('config/nutrient_facts.yaml'),
): FoodFacts {
  const basis = opts.isDrink ? '100 ml' : '100 g';
  const kind = opts.isDrink ? 'drink' : 'food';
  const cons: FactItem[] = [];
  const values = {
    sugarsG: per100.sugarsG,
    satFatG: per100.satFatG,
    fatG: per100.fatG,
    saltG: per100.sodiumMg === null ? null : Math.round(((per100.sodiumMg * 2.5) / 1000) * 100) / 100,
  };
  for (const [key, rule] of Object.entries(cfg.cons) as Array<[keyof typeof values, FactsConfig['cons']['sugarsG']]>) {
    const v = values[key];
    const limit = rule[kind];
    if (v !== null && v > limit) {
      cons.push({ title: rule.title, text: `${v} ${rule.unit} per ${basis}. "High" starts above ${limit} ${rule.unit}.` });
    }
  }
  const sugarHits = opts.ingredients.filter((i) => cfg.addedSugarWords.some((w) => new RegExp(`\\b${w}`, 'i').test(i.name)));
  if (sugarHits.length > 0) {
    cons.push({ title: 'Has added sugar', text: `The ingredient list includes ${sugarHits.map((i) => i.name).join(', ')}.` });
  }

  const benefits: FactItem[] = [];
  const { protein, fibre } = cfg.benefits;
  if (per100.proteinG !== null && per100.energyKcal) {
    const pct = ((per100.proteinG * 4) / per100.energyKcal) * 100;
    if (pct >= protein.minPercentEnergy) {
      benefits.push({ title: protein.title, text: `${protein.text} About ${Math.round(pct)}% of this ${kind}'s energy comes from protein.` });
    }
  }
  if (per100.fibreG !== null && per100.fibreG >= fibre.minPer100) {
    benefits.push({ title: fibre.title, text: `${fibre.text} ${per100.fibreG} g per ${basis}.` });
  }
  // Longest names first so "vitamin b12" wins over a shorter match.
  const microKeys = Object.keys(cfg.micronutrients.text).sort((a, b) => b.length - a.length);
  for (const m of opts.micronutrients ?? []) {
    if (m.percentRI == null || m.percentRI < cfg.micronutrients.minPercentRI) continue;
    const key = microKeys.find((k) => m.name.toLowerCase().includes(k));
    if (key) benefits.push({ title: `Source of ${m.name}`, text: `${cfg.micronutrients.text[key]} ${m.percentRI}% RI printed.` });
  }

  return { benefits, cons };
}
