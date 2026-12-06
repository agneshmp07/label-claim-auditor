// Prints each photo's cached read for one product: npx tsx eval/real/show-reads.ts <code> [ingredients|nutrition|claims|all]
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { EXTRACTION_PROMPT, GEMINI_MODEL } from '../../src/extract/extractPack';

const DIR = new URL('./', import.meta.url);
const results = JSON.parse(readFileSync(new URL('./photo-results.json', DIR), 'utf8'));
const cache = JSON.parse(readFileSync(new URL('./photo-cache.json', DIR), 'utf8'));
const [code, what = 'all'] = process.argv.slice(2);
const r = results[code!];
console.log(code, r.offCategory, r.status, r.reason ?? '', JSON.stringify(r.photoDates ?? {}));
for (const role of r.photos as string[]) {
  const b64 = readFileSync(new URL(`./photos/${code}/${role}.jpg`, DIR)).toString('base64');
  const raw = cache[createHash('sha256').update(EXTRACTION_PROMPT).update(GEMINI_MODEL).update(b64).digest('hex')];
  if (!raw) { console.log(`--- ${role}: not read with the current prompt`); continue; }
  const read = JSON.parse(raw.replace(/^\s*```(json)?|```\s*$/g, ''));
  console.log(`--- ${role}: ${read.category}, confidence ${read.ocrConfidence}`);
  if (what === 'all' || what === 'claims') console.log(' claims', JSON.stringify(read.claims.map((c: any) => c.text + (c.brand ? ' [brand]' : ''))));
  if (what === 'all' || what === 'ingredients') console.log(' ingredients', JSON.stringify(read.ingredients.map((i: any) => i.name + (i.declaredPercent != null ? ` ${i.declaredPercent}%` : ''))));
  if (what === 'all' || what === 'nutrition') console.log(' nutrition', JSON.stringify(read.nutrition));
}
