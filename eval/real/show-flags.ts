// Lists photo-run flags not yet in photo-review.json, keyed as the review file keys them: npx tsx eval/real/show-flags.ts
import { existsSync, readFileSync } from 'node:fs';
import { redact } from './redact';

const DIR = new URL('./', import.meta.url);
const results = JSON.parse(readFileSync(new URL('./photo-results.json', DIR), 'utf8'));
const file = new URL('./photo-review.json', DIR);
const review: Record<string, string> = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
for (const r of Object.values<any>(results)) {
  for (const f of r.report?.flags ?? []) {
    const key = `${r.code}|${redact(f.claimText, r.off, r.report.productName)}`;
    if (!review[key]) console.log(`${key}  [${r.photos}] ${f.ruleId}\n   ${redact(f.evidence, r.off, r.report.productName)}`);
  }
}
