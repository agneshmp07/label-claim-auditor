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
  /** Each additive as printed on the pack, with what its class does. From the ingredient list alone. */
  additives: Array<{ printed: string; meaning: string }>;
}

interface FactsConfig {
  cons: Record<'sugarsG' | 'satFatG' | 'fatG' | 'saltG', { food: number; drink: number; unit: string; title: string }>;
  addedSugarWords: string[];
  benefits: {
    protein: { minPercentEnergy: number; title: string; text: string };
    fibre: { minPer100: number; title: string; text: string };
  };
  micronutrients: { minPercentRI: number; text: Record<string, string> };
  hydrogenatedFat: { pattern: string; title: string; text: string };
  ultraProcessed: { markers: Record<string, string>; minMarkers: number; title: string; text: string };
  additiveClasses: Record<string, string>;
}

// An ingredient that only says something is absent ("no added colour") is not that thing.
const NEGATED = /\b(no|free|without)\b|\bnon[\s-]?hydrogenat/i;

type Micros = NonNullable<NutritionPanel['micronutrients']>;

/**
 * The matching parts of the ingredient list, once each. A long compound ingredient
 * ("Choco covering [Sugar, Hydrogenated fat, ...]") gives only its matching parts, so the text stays readable.
 */
export function pieces(ingredients: IngredientEntry[], re: RegExp): string[] {
  const out = ingredients.flatMap((i) =>
    !re.test(i.name) ? [] : i.name.length <= 80 ? [i.name] : i.name.split(/[,[\]]/).map((p) => p.trim()).filter((p) => re.test(p)),
  );
  return [...new Set(out)];
}

/**
 * Benefits and cons from the reviewed-style lookup table in config/nutrient_facts.yaml.
 * Every line is triggered by a printed number crossing a stated threshold, never by free text.
 */
export function buildFoodFacts(
  per100: Per100g | null,
  opts: { isDrink: boolean; ingredients: IngredientEntry[]; micronutrients?: Micros | null },
  cfg: FactsConfig = loadYaml<FactsConfig>('config/nutrient_facts.yaml'),
): FoodFacts {
  const basis = opts.isDrink ? '100 ml' : '100 g';
  const kind = opts.isDrink ? 'drink' : 'food';
  const cons: FactItem[] = [];
  const values = {
    sugarsG: per100?.sugarsG ?? null,
    satFatG: per100?.satFatG ?? null,
    fatG: per100?.fatG ?? null,
    saltG: per100?.sodiumMg == null ? null : Math.round(((per100.sodiumMg * 2.5) / 1000) * 100) / 100,
  };
  for (const [key, rule] of Object.entries(cfg.cons) as Array<[keyof typeof values, FactsConfig['cons']['sugarsG']]>) {
    const v = values[key];
    const limit = rule[kind];
    if (v !== null && v > limit) {
      cons.push({ title: rule.title, text: `${v} ${rule.unit} per ${basis}. "High" starts above ${limit} ${rule.unit}.` });
    }
  }
  const sugarRe = new RegExp(cfg.addedSugarWords.map((w) => `\\b${w}`).join('|'), 'i');
  const sugarHits = pieces(opts.ingredients, sugarRe);
  if (sugarHits.length > 0) {
    cons.push({ title: 'Has added sugar', text: `The ingredient list includes ${sugarHits.join(', ')}.` });
  }
  const named = opts.ingredients.filter((i) => !NEGATED.test(i.name));
  const hydro = pieces(named, new RegExp(cfg.hydrogenatedFat.pattern, 'i'));
  if (hydro.length > 0) {
    const trans = per100?.transFatG;
    const printed = trans == null ? '' : ` The table shows ${trans} g of trans fat per ${basis}.`;
    cons.push({ title: cfg.hydrogenatedFat.title, text: `The ingredient list includes ${hydro.join(', ')}. ${cfg.hydrogenatedFat.text}${printed}` });
  }
  const markers = Object.entries(cfg.ultraProcessed.markers)
    .filter(([, pattern]) => named.some((i) => new RegExp(pattern, 'i').test(i.name)))
    .map(([name]) => name);
  if (markers.length >= cfg.ultraProcessed.minMarkers) {
    cons.push({ title: cfg.ultraProcessed.title, text: `It contains ${markers.join(', ')}. ${cfg.ultraProcessed.text}` });
  }
  const classes = Object.entries(cfg.additiveClasses);
  const additives = named.flatMap((i) => {
    const hit = classes.find(([pattern]) => new RegExp(`\\b${pattern}`, 'i').test(i.name));
    return hit ? [{ printed: i.name, meaning: hit[1] }] : [];
  });

  const benefits: FactItem[] = [];
  const { protein, fibre } = cfg.benefits;
  if (per100 && per100.proteinG !== null && per100.energyKcal) {
    const pct = ((per100.proteinG * 4) / per100.energyKcal) * 100;
    if (pct >= protein.minPercentEnergy) {
      benefits.push({ title: protein.title, text: `${protein.text} About ${Math.round(pct)}% of this ${kind}'s energy comes from protein.` });
    }
  }
  if (per100 && per100.fibreG !== null && per100.fibreG >= fibre.minPer100) {
    benefits.push({ title: fibre.title, text: `${fibre.text} ${per100.fibreG} g per ${basis}.` });
  }
  // Longest names first so "vitamin b12" wins over a shorter match.
  const microKeys = Object.keys(cfg.micronutrients.text).sort((a, b) => b.length - a.length);
  for (const m of opts.micronutrients ?? []) {
    if (m.percentRI == null || m.percentRI < cfg.micronutrients.minPercentRI) continue;
    const key = microKeys.find((k) => m.name.toLowerCase().includes(k));
    if (key) benefits.push({ title: `Source of ${m.name}`, text: `${cfg.micronutrients.text[key]} ${m.percentRI}% RI printed.` });
  }

  return { benefits, cons, additives };
}
