import { roundingMargin } from '../rules/engine.js';
import { ExtractedPack, type Claim, type IngredientEntry, type NutritionPanel } from '../schema.js';

export class MergeConflictError extends Error {}

/** A table with at least this many printed values counts as a full nutrition table. */
const FULL_TABLE_MIN_VALUES = 5;
const VALUE_KEYS = ['energyKcal', 'proteinG', 'carbsG', 'sugarsG', 'addedSugarsG', 'fatG', 'satFatG', 'fibreG', 'sodiumMg', 'transFatG', 'cholesterolMg'] as const;
type ValueKey = (typeof VALUE_KEYS)[number];
/** Packs round derived columns (per serving from per 100 g) on their own; allow this much on top of print rounding. */
const DERIVED_ROUNDING = 0.03;

function countNutrients(n: NutritionPanel): number {
  return VALUE_KEYS.filter((k) => n[k] != null).length;
}

/** A printed figure per 100 g/ml with its rounding range, or null when it can't be put on that basis. */
function per100(n: NutritionPanel, key: ValueKey, servingSize: number | null): { value: number; margin: number } | null {
  const v = n[key];
  if (v == null) return null;
  if (n.basis === 'per_100g') return { value: v, margin: roundingMargin(v) };
  const size = n.servingSizeG ?? servingSize;
  if (!size) return null;
  return { value: (v * 100) / size, margin: (roundingMargin(v) * 100) / size };
}

/**
 * Two reads of nutrition agree when every figure both give, put per 100 g/ml, is the same within rounding.
 * Returns how many figures could be compared, or the first disagreement.
 */
function compareTables(a: NutritionPanel, b: NutritionPanel, servingSize: number | null): { compared: number } | { differs: ValueKey } {
  let compared = 0;
  for (const key of VALUE_KEYS) {
    const x = per100(a, key, servingSize);
    const y = per100(b, key, servingSize);
    if (!x || !y) continue;
    compared++;
    if (Math.abs(x.value - y.value) > x.margin + y.margin + DERIVED_ROUNDING * Math.max(x.value, y.value)) return { differs: key };
  }
  return { compared };
}

// A printed percentage is compared on its own (declaredPercent), so it is left out of the name.
const normName = (s: string) => s.toLowerCase().replace(/\d+(?:\.\d+)?\s*%/g, '').replace(/[^a-z0-9]+/g, '');
/** Edit distance between two strings (letters added, dropped or changed). */
function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length]!;
}
/**
 * The same name with a misread letter or two ("Jeera Chhas" and "Jeera Chaas", "Black Paper" and "Black Pepper", a real pack):
 * at most one letter in ten differs, and every digit is the same, so "INS 471" never matches "INS 472".
 */
const misread = (a: string, b: string) =>
  Math.min(a.length, b.length) >= 8 && a.replace(/\D/g, '') === b.replace(/\D/g, '') && editDistance(a, b) <= Math.floor(Math.max(a.length, b.length) / 10);
const nameWords = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
/** A cropped read can drop words from the middle of a name: every word it kept appears, in order, in the full name. */
function wordsInOrder(part: string[], full: string[]): boolean {
  let i = 0;
  for (const w of full) if (i < part.length && w.startsWith(part[i]!)) i++;
  return i === part.length;
}
/** Share of the shorter list's names that the longer list also has, used to tell a cropped read from a different list. */
const INGREDIENT_OVERLAP = 0.8;

/**
 * One ingredient list from several reads. The same printed list read twice may differ in case, punctuation or
 * how much of it was in frame; a different list, or a different declared percentage, is refused.
 */
function mergeIngredients(lists: IngredientEntry[][]): IngredientEntry[] {
  // The fullest read first: most entries, then most text (a cropped read has shorter names).
  const chars = (l: IngredientEntry[]) => l.reduce((n, i) => n + i.name.length, 0);
  const sorted = [...lists].sort((a, b) => b.length - a.length || chars(b) - chars(a));
  // A read that split compounds into their parts has the most entries but is not the fullest (a real pack):
  // the read with the most text is tried as the base too.
  const mostText = [...lists].sort((a, b) => chars(b) - chars(a))[0];
  try {
    return mergeOnto(sorted, INGREDIENT_OVERLAP);
  } catch (e) {
    if (!mostText || mostText === sorted[0]) throw e;
    // Stricter: every entry of every other read must be found in it.
    return mergeOnto([mostText, ...sorted.filter((l) => l !== mostText)], 1);
  }
}

/** Checks every other read against the first one and returns the first. */
function mergeOnto(sorted: IngredientEntry[][], overlap: number): IngredientEntry[] {
  const longest = sorted[0] ?? [];
  const names = longest.map((i) => ({ key: normName(i.name), words: nameWords(i.name), entry: i }));
  // A photo's edge can cut a name ("Refined W") or catch only a nested item ("Chocochips" inside "Choco Chips {...}").
  const find = (name: string) => {
    const key = normName(name);
    if (key.length < 4) return names.find((n) => n.key === key);
    const words = nameWords(name);
    return names.find((n) => n.key === key) ?? names.find((n) => n.key.startsWith(key)) ?? names.find((n) => n.key.includes(key))
      ?? (words.length >= 2 ? names.find((n) => wordsInOrder(words, n.words)) : undefined)
      // The longest list can itself be the cropped one: its left edge cut "Whole Wheat Flour" to "Wheat Flour" (a real pack).
      // Only a cut at the start of the name: matching any part of it let a sub-item match a whole compound
      // and merged two different recipes (tested on the real refusals).
      // A cut loses a word or two, never a whole compound before its last item.
      ?? names.find((n) => n.key.length >= 8 && key.length - n.key.length <= 15 && key.endsWith(n.key))
      ?? names.find((n) => misread(key, n.key));
  };
  // A crop through the middle of the lines reads pieces that run across two entries ("202), ANTIOXIDANTS", a real pack).
  // An unbalanced bracket marks such a piece; it is the same list when its text runs on in the full list.
  const joined = longest.map((i) => normName(i.name)).join('');
  const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;
  const spansEntries = (name: string) =>
    count(name, /[([{]/g) !== count(name, /[)\]}]/g) && normName(name).length >= 8 && joined.includes(normName(name));
  for (const other of sorted.slice(1)) {
    const matched = other.filter((i) => find(i.name) || spansEntries(i.name));
    const samePercents = other.filter((i) => find(i.name)).every((i) => {
      const hit = find(i.name)!;
      // A part found inside a compound ("Cocoa solids 1.37%" inside "Choco covering {...} 22.9%") has its own percentage.
      if (!hit.key.startsWith(normName(i.name)) && !misread(hit.key, normName(i.name))) return true;
      const a = i.declaredPercent;
      const b = hit.entry.declaredPercent;
      // A percentage one read missed (often cut off) is not a disagreement; two different ones are.
      return a === null || b === null || Math.abs(a - b) <= roundingMargin(a) + roundingMargin(b);
    });
    // The same name with different numbers ("Stabilisers (466, 407)" against "(440, 412)", a real pack) is a disagreement,
    // not a cropped or misread entry: one read is wrong, and nothing says which.
    // A photo edge that cut the list short keeps the first numbers and leaves a bracket open ("Emulsifiers (471" for
    // "(471, 322)"): not a disagreement. A closed "[270, 296]" against "[270, 296, 330]" is a different list (a real pack).
    const open = (s: string) => count(s, /[([{]/g) > count(s, /[)\]}]/g);
    const otherNumbers = other.some((i) => !find(i.name) && names.some((n) => {
      const [a, b] = [normName(i.name), n.key];
      const [la, lb, da, db] = [a.replace(/\d/g, ''), b.replace(/\d/g, ''), a.replace(/\D/g, ''), b.replace(/\D/g, '')];
      const cut = (db.startsWith(da) && open(i.name)) || (da.startsWith(db) && open(n.entry.name));
      return (la === lb || misread(la, lb)) && da !== db && !cut;
    }));
    if (matched.length < overlap * other.length || !samePercents || otherNumbers) {
      throw new MergeConflictError('More than one photo lists different ingredients. Send one photo of the ingredient list.');
    }
  }
  return longest;
}

/**
 * Combines the reads of several photos of one pack (front, back, nutrition).
 * Claims are pooled. Ingredients and nutrition come from the fullest read, checked against every other read.
 * Two photos that disagree on the same thing are an error, never silently merged.
 */
const NEIGHBOURS: Array<[string, string]> = [
  ['chips', 'namkeen'],
  ['soft_drinks', 'juices'],
  ['dairy', 'dairy_drinks'],
  ['dairy', 'ice_creams'],
  ['pasta', 'noodles'],
];

export function mergePacks(packs: ExtractedPack[]): ExtractedPack {
  if (packs.length === 0) throw new MergeConflictError('No photos were read.');

  let categories = [...new Set(packs.map((p) => p.category).filter((c) => c !== 'other'))];
  // Neighbouring kinds the photos of one pack often split between: the larger share wins, a tie goes to the second.
  // Chips and namkeen are both savoury snacks no rule tells apart; a fruit drink reads as juice or soft drink (the
  // fruit-drink rule then decides by the pack's own name); a flavoured milk as dairy or milk drink.
  const pair = categories.length === 2 && NEIGHBOURS.find(([a, b]) => categories.includes(a) && categories.includes(b));
  if (pair) {
    const count = (c: string) => packs.filter((p) => p.category === c).length;
    categories = [count(pair[0]) > count(pair[1]) ? pair[0] : pair[1]];
  }
  if (categories.length > 1) {
    throw new MergeConflictError(`The photos disagree on the category: ${categories.join(', ')}.`);
  }

  const ingredients = mergeIngredients(packs.map((p) => p.ingredients).filter((l) => l.length > 0));

  // The fullest read is the table. Every other read (a second photo of it, or a front-of-pack strip printed
  // per serving) must agree with it figure by figure once both are per 100 g/ml.
  const reads = packs.map((p) => p.nutrition).filter((n): n is NutritionPanel => n !== null);
  const [primary, ...others] = [...reads].sort((a, b) => countNutrients(b) - countNutrients(a));
  const servingRead = reads.find((n) => n.servingSizeG);
  const servingSize = servingRead?.servingSizeG ?? null;
  for (const other of others) {
    const result = compareTables(primary!, other, servingSize);
    if ('differs' in result) {
      throw new MergeConflictError('More than one photo has a different nutrition table. Send one photo of the nutrition panel.');
    }
    // Two full tables that can't be put on the same basis can't be checked against each other.
    if (result.compared === 0 && countNutrients(other) >= FULL_TABLE_MIN_VALUES) {
      throw new MergeConflictError('More than one photo has a different nutrition table. Send one photo of the nutrition panel.');
    }
  }
  // A serving size printed on another photo of the same pack (often the front strip) still describes this pack.
  const chosen = primary && !primary.servingSizeG && servingRead
    ? { ...primary, servingSizeG: servingRead.servingSizeG, servingUnit: servingRead.servingUnit ?? null }
    : primary ?? null;
  // The % figures and the column they belong to travel together, from the same photo.
  const riRead = reads.find((n) => n.percentRI);
  const percentRI = riRead?.percentRI ?? null;
  const percentRIBasis = riRead?.percentRIBasis ?? null;
  const micronutrients = reads.map((n) => n.micronutrients ?? []).sort((a, b) => b.length - a.length)[0] ?? [];
  const nutrition = chosen ? { ...chosen, percentRI, percentRIBasis, micronutrients } : null;

  // The same claim is often printed on more than one side; keep it once.
  // Brand text on any side stays brand text.
  const byText = new Map<string, Claim>();
  for (const c of packs.flatMap((p) => p.claims)) {
    const key = c.text.toLowerCase().replace(/\s+/g, ' ').trim();
    const prev = byText.get(key);
    if (!prev) byText.set(key, { ...c });
    else prev.brand ||= c.brand;
  }
  const claims: Claim[] = [...byText.values()];

  return ExtractedPack.parse({
    productName: packs.find((p) => p.productName)?.productName ?? null,
    category: categories[0] ?? packs[0]!.category,
    claims,
    ingredients,
    nutrition,
    // Manufacturer and marketer often print different licences: keep every one.
    fssaiLicences: [...new Set(packs.flatMap((p) => p.fssaiLicences ?? []))],
    // The weakest read limits the whole pack, so one blurry photo cannot hide behind a sharp one.
    ocrConfidence: Math.min(...packs.map((p) => p.ocrConfidence)),
  });
}
