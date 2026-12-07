import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

/** Resolve a path relative to the project root (one level above src/). */
function fromRoot(relPath: string): string {
  return fileURLToPath(new URL(`../${relPath}`, import.meta.url));
}

export function loadYaml<T = unknown>(relPath: string): T {
  return parse(readFileSync(fromRoot(relPath), 'utf8')) as T;
}

export type CategoryStatus = 'demo' | 'planned' | 'unsupported';

interface CategoriesFile {
  categories: Record<string, { status: CategoryStatus; notes?: string }>;
}

/** Unknown categories are unsupported, never guessed. */
export function categoryStatus(name: string): CategoryStatus {
  const data = loadYaml<CategoriesFile>('config/categories.yaml');
  // Test runs only (eval/real/photo-test.ts --only): audit a planned category without enabling it on the site.
  if (data.categories[name]?.status === 'planned' && (process.env.TRY_CATEGORIES ?? '').split(',').includes(name)) return 'demo';
  return data.categories[name]?.status ?? 'unsupported';
}

export interface ReferenceValues {
  status: string;
  dailyLimits: { sugarG: number | null; satFatG: number | null; sodiumMg: number | null };
  allowance: { value: number; status: string };
  refusal: { kcalReconciliationTolerance: number };
  extraction: { minOcrConfidence: number; minFlagPhotoEdgePx: number; status: string };
}

export function loadReferenceValues(): ReferenceValues {
  return loadYaml<ReferenceValues>('config/reference_values.yaml');
}
