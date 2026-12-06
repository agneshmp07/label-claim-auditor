// Builds a labelled dataset (one example per photo: photo -> the JSON the reader should give) from the real-photo
// run, for measuring the reader and for fine-tuning. Run: npx tsx eval/gold/build-gold.ts
//
// A label is trusted only when it is checked:
//   "agreed"         the photo read matches what Open Food Facts volunteers typed from the pack (two independent sources)
//   "person-checked" a person wrote the answer in eval/gold/corrections.json (overrides the read)
//   "needs-person"   the sources differ, or there is nothing to check against (front photos, claims)
// Only trusted examples go into train.jsonl / test.jsonl. Output is in eval/gold/out/ (git-ignored: it names brands).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { toPer100g } from '../../src/nutrition/normalise';
import { ExtractedPack } from '../../src/schema';
import { toPack } from '../real/audit-off';
import { cachedRead } from '../real/read-cache';

const REAL = new URL('../real/', import.meta.url);
const OUT = new URL('./out/', import.meta.url);
const FIELDS = ['energyKcal', 'proteinG', 'carbsG', 'sugarsG', 'fatG', 'satFatG', 'sodiumMg'] as const;

// Same closeness as photo-report.ts: within 15%, or 0.5 g / 5 kcal / 5 mg for small values.
const close = (a: number, b: number, f: string) => Math.abs(a - b) <= Math.max(0.15 * Math.max(a, b), f === 'energyKcal' || f === 'sodiumMg' ? 5 : 0.5);
const words = (s: string) => s.toLowerCase().replace(/[^a-z]+/g, ' ').trim();

/** Ingredient lists agree when most typed names appear in the read list and the lengths are similar. */
export function ingredientsAgree(read: string[], typed: string[]): boolean {
  const typedNames = typed.map(words).filter((w) => w.length >= 3);
  if (typedNames.length < 3 || read.length === 0) return false;
  const readText = read.map(words).join(' | ');
  const found = typedNames.filter((t) => readText.includes(t)).length;
  const ratio = read.length / typed.length;
  return found / typedNames.length >= 0.8 && ratio >= 0.7 && ratio <= 1.4;
}

if (!ingredientsAgree(['Wheat flour', 'Sugar', 'Palm oil', 'Salt'], ['wheat flour', 'sugar', 'palm oil', 'salt'])) throw new Error('self-check: same list');
if (ingredientsAgree(['Wheat flour', 'Sugar'], ['wheat flour', 'sugar', 'palm oil', 'salt', 'milk solids'])) throw new Error('self-check: cut-off list');

const results = JSON.parse(readFileSync(new URL('photo-results.json', REAL), 'utf8')) as Record<string, any>;
const cache = JSON.parse(readFileSync(new URL('photo-cache.json', REAL), 'utf8')) as Record<string, string>;
const correctionsFile = new URL('./corrections.json', import.meta.url);
const corrections: Record<string, Partial<ExtractedPack>> = existsSync(correctionsFile) ? JSON.parse(readFileSync(correctionsFile, 'utf8')) : {};

type Example = { id: string; code: string; role: string; image: string; prompt: string; status: 'agreed' | 'person-checked' | 'needs-person'; why: string; answer: unknown };
const examples: Example[] = [];

for (const r of Object.values(results)) {
  if (!r.photos?.length || !r.off) continue;
  const typed = toPack(r.off);
  const typedN = typed.nutrition ? toPer100g(typed.nutrition) : null;
  for (const role of r.photos as string[]) {
    const image = new URL(`photos/${r.code}/${role}.jpg`, REAL);
    if (!existsSync(image)) continue;
    const b64 = readFileSync(image).toString('base64');
    // The prompt that produced this read goes with it, so a training pair never mixes prompts.
    const hit = cachedRead(cache, b64);
    if (!hit) continue;
    const { raw, prompt } = hit;
    const parsed = ExtractedPack.safeParse(JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')));
    if (!parsed.success) continue;
    const id = `${r.code}/${role}`;
    const read = parsed.data;

    if (corrections[id]) {
      examples.push({ id, code: r.code, role, image: fileURLToPath(image), prompt, status: 'person-checked', why: 'corrected by a person', answer: { ...read, ...corrections[id] } });
      continue;
    }
    const checks: string[] = [];
    let ok = true;
    if (read.nutrition) {
      const readN = toPer100g(read.nutrition);
      const pairs = readN.ok && typedN?.ok ? FIELDS.filter((f) => readN.per100g[f] != null && typedN.per100g[f] != null) : [];
      const bad = pairs.filter((f) => !close(readN.ok ? readN.per100g[f]! : 0, typedN!.ok ? typedN!.per100g[f]! : 0, f));
      if (pairs.length >= 4 && bad.length === 0) checks.push(`nutrition agrees on ${pairs.length} figures`);
      else { ok = false; checks.push(pairs.length < 4 ? 'nutrition: too little typed data to compare' : `nutrition differs: ${bad.join(', ')}`); }
    }
    if (read.ingredients.length) {
      if (ingredientsAgree(read.ingredients.map((i) => i.name), typed.ingredients.map((i) => i.name))) checks.push('ingredients agree');
      else { ok = false; checks.push('ingredients differ or not typed'); }
    }
    if (!read.nutrition && !read.ingredients.length) { ok = false; checks.push('claims only: nothing typed to check against'); }
    if (read.claims.length && ok) checks.push('claims not checked');
    examples.push({ id, code: r.code, role, image: fileURLToPath(image), prompt, status: ok ? 'agreed' : 'needs-person', why: checks.join('; '), answer: read });
  }
}

// Split by product, so photos of one pack never sit on both sides. About 1 product in 5 is held out for testing.
const isTest = (code: string) => createHash('sha256').update(code).digest()[0]! % 5 === 0;
const trusted = examples.filter((e) => e.status !== 'needs-person');
const line = (e: Example) => JSON.stringify({ id: e.id, image: e.image, prompt: e.prompt, answer: JSON.stringify(e.answer) });
// Vertex AI Gemini tuning format. Upload the photos to a bucket and replace gs://YOUR_BUCKET.
const vertex = (e: Example) =>
  JSON.stringify({
    contents: [
      { role: 'user', parts: [{ fileData: { mimeType: 'image/jpeg', fileUri: `gs://YOUR_BUCKET/${e.id}.jpg` } }, { text: e.prompt }] },
      { role: 'model', parts: [{ text: JSON.stringify(e.answer) }] },
    ],
  });

mkdirSync(OUT, { recursive: true });
const write = (name: string, rows: string[]) => writeFileSync(new URL(name, OUT), rows.join('\n') + (rows.length ? '\n' : ''));
write('all.jsonl', examples.map((e) => JSON.stringify(e)));
write('train.jsonl', trusted.filter((e) => !isTest(e.code)).map(line));
write('test.jsonl', trusted.filter((e) => isTest(e.code)).map(line));
write('vertex-train.jsonl', trusted.filter((e) => !isTest(e.code)).map(vertex));
write('vertex-test.jsonl', trusted.filter((e) => isTest(e.code)).map(vertex));
write('review-queue.md', ['# Photos whose label needs a person', '', 'Write the right answer in eval/gold/corrections.json as "code/role": { ...fields to fix }.', '', ...examples.filter((e) => e.status === 'needs-person').map((e) => `- ${e.id}: ${e.why}`)]);

const count = (s: string) => examples.filter((e) => e.status === s).length;
const summary = { photos: examples.length, agreed: count('agreed'), personChecked: count('person-checked'), needsPerson: count('needs-person'), train: trusted.filter((e) => !isTest(e.code)).length, test: trusted.filter((e) => isTest(e.code)).length };
writeFileSync(new URL('summary.json', OUT), JSON.stringify(summary, null, 2) + '\n');
console.log(summary);
