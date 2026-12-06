// Compares what the photo pipeline read (photo-results.json) with the volunteers' typed data and writes
// eval/real/photo-report.md. Product codes only, no brand names. Run: npx tsx eval/real/photo-report.ts
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { auditPack } from '../../src/audit';
import { toPer100g } from '../../src/nutrition/normalise';
import { CATEGORIES, toPack } from './audit-off';
import { redact } from './redact';

const DIR = new URL('./', import.meta.url);
const results = JSON.parse(readFileSync(new URL('./photo-results.json', DIR), 'utf8')) as Record<string, any>;
// A person's verdict on each flag, keyed "code|claim". Filled in after looking at the photos.
const reviewFile = new URL('./photo-review.json', DIR);
const review: Record<string, string> = existsSync(reviewFile) ? JSON.parse(readFileSync(reviewFile, 'utf8')) : {};

const FIELDS = ['energyKcal', 'proteinG', 'carbsG', 'sugarsG', 'fatG', 'satFatG', 'sodiumMg'] as const;
// Close enough: within 15%, or within 0.5 g / 5 kcal / 5 mg for small values (rounding on the pack).
const close = (a: number, b: number, f: string) => Math.abs(a - b) <= Math.max(0.15 * Math.max(a, b), f === 'energyKcal' || f === 'sodiumMg' ? 5 : 0.5);
// US and UK spellings are the same claim (flavor/flavour, color/colour).
const norm = (s: string) => s.toLowerCase().replace(/(flav|col)our/g, '$1or').replace(/[^a-z0-9%]+/g, ' ').trim();

const all = Object.values(results);
const tally: Record<string, number> = {};
const bump = (k: string) => (tally[k] = (tally[k] ?? 0) + 1);
const fieldStats = Object.fromEntries(FIELDS.map((f) => [f, { agree: 0, differ: 0 }]));
const differences: string[] = [];
// Verdicts start with "Correct", "Wrong" or "Unconfirmed".
const verdicts: Record<string, number> = {};
const bumpVerdict = (v: string) => { const k = v.split(/[.:]/)[0]!; verdicts[k] = (verdicts[k] ?? 0) + 1; };
const flags: string[] = [];
const refusals: string[] = [];
let claimsRead = 0, tagClaims = 0, tagClaimsFound = 0, catAgree = 0, catDiffer = 0, typedOnlyFlags = 0;

for (const r of all) {
  if (r.skipped) { bump('skipped: no labelled photos'); continue; }
  if (r.status !== 'done') {
    bump(`refused: ${r.status}`);
    const reason = String(r.reason ?? '').replace(/\|/g, '/').slice(0, 140);
    refusals.push(`| ${r.code} | ${r.status} | ${reason} | ${review[`${r.code}|refused`] ?? 'NOT YET REVIEWED'} |`);
    continue;
  }
  const rep = r.report;
  if (rep.status === 'unsupported_category') bump(`read, but category "${rep.category}" not enabled`);
  else bump('read and audited');

  const typed = toPack(r.off);
  const expectedCat = CATEGORIES[r.offCategory];
  if (rep.category === expectedCat) catAgree++; else catDiffer++;

  // Nutrition: the photo read, normalised per 100, against the typed table.
  const typedN = typed.nutrition ? toPer100g(typed.nutrition) : null;
  const readN = rep.nutrition?.per100g;
  if (typedN?.ok && readN) {
    for (const f of FIELDS) {
      const a = readN[f], b = typedN.per100g[f];
      if (a == null || b == null) continue;
      if (close(a, b, f)) fieldStats[f]!.agree++;
      else { fieldStats[f]!.differ++; differences.push(`| ${r.code} | ${f} | ${a} | ${b} |`); }
    }
  }

  // Claims: how many were read, and whether the volunteers' claim tags show up in what was read.
  claimsRead += rep.claims.length;
  const readText = rep.claims.map(norm).join(' | ');
  for (const c of typed.claims) {
    tagClaims++;
    const words = norm(c.text).split(' ').filter((w) => !['no', 'added', 'free', 'of'].includes(w));
    if (words.every((w) => readText.includes(w.replace(/s$/, '')))) tagClaimsFound++;
  }

  // Flags from the photos, each with a person's verdict once reviewed.
  for (const f of rep.flags) {
    const hide = (t: string) => redact(t, r.off, rep.productName);
    const verdict = review[`${r.code}|${hide(f.claimText)}`] ?? 'NOT YET REVIEWED';
    bumpVerdict(verdict);
    const days = [...new Set(Object.values(r.photoDates ?? {}))];
    const editions = days.length > 1 ? `\n- **Photos uploaded on different days** (${Object.entries(r.photoDates).map(([k, v]) => `${k} ${v}`).join(', ')}): they may show different editions of the pack.` : '';
    flags.push(`### [${r.code}](https://world.openfoodfacts.org/product/${r.code}) · ${rep.category}\n\n- **Claim read from the photo:** "${hide(f.claimText)}" (${f.ruleId})\n- **Evidence:** ${hide(f.evidence)}${editions}\n- **Review:** ${verdict}\n`);
  }
  // Flags the typed data raises but the photo read does not (a miss by either side, worth a look).
  const typedFlags = auditPack(typed).flags.map((f) => f.ruleId);
  const photoRules = new Set(rep.flags.map((f: any) => f.ruleId));
  typedOnlyFlags += typedFlags.filter((id) => !photoRules.has(id)).length;
}

const fieldRows = FIELDS.map((f) => `| ${f} | ${fieldStats[f]!.agree} | ${fieldStats[f]!.differ} |`).join('\n');
const reviewed = flags.filter((f) => !f.includes('NOT YET REVIEWED')).length;
const md = `# Real label photos through the photo check

Label photos of Indian biscuits, milk drinks and juices from [Open Food Facts](https://world.openfoodfacts.org)
(photos CC BY-SA, data ODbL, © Open Food Facts contributors), run through the same pipeline the website uses
(\`runPipeline\`: Gemini reads the photos, then the rules run). Photos and raw results stay local and are not committed.
Regenerate with \`npx tsx eval/real/photo-test.ts\` then \`npx tsx eval/real/photo-report.ts\`.

## Summary

| | |
|---|---|
${Object.entries(tally).sort().map(([k, v]) => `| ${k} | ${v} |`).join('\n')}
| Category read as expected | ${catAgree} of ${catAgree + catDiffer} |
| Claims read from the photos | ${claimsRead} |
| Volunteers' claim tags also read from the photos | ${tagClaimsFound} of ${tagClaims} |
| Flags | ${flags.length} (${reviewed} reviewed) |
${Object.entries(verdicts).sort().map(([k, v]) => `| Flags reviewed: ${k} | ${v} |`).join('\n')}
| Flags in the typed data that the photo read did not raise | ${typedOnlyFlags} |

## Nutrition read from the photo vs typed by volunteers

Per 100 g/ml. "Differ" means more than 15% apart (or more than 0.5 g / 5 kcal / 5 mg): either the photo read or the typed data is wrong.

| Figure | Agree | Differ |
|---|---|---|
${fieldRows}

${differences.length ? `<details><summary>Every difference (${differences.length})</summary>\n\n| Product | Figure | Photo read | Typed |\n|---|---|---|---|\n${differences.join('\n')}\n\n</details>` : ''}

## Refused (${refusals.length})

${refusals.length ? `| Product | Status | Reason | Review |\n|---|---|---|---|\n${refusals.join('\n')}` : 'None.'}

## Flags (${flags.length})

${flags.join('\n') || 'None.'}
`;
writeFileSync(new URL('./photo-report.md', DIR), md);
console.log(JSON.stringify(tally), `flags ${flags.length}, reviewed ${reviewed}, refusals ${refusals.length}, nutrition differences ${differences.length}`);
