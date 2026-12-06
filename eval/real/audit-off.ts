// Runs the audit on the Open Food Facts packs saved by fetch-off.ts and writes eval/real/report.md.
// Every flag here needs a person to look at the pack: Open Food Facts is typed in by volunteers,
// so a flag may come from a typing error in the data, not from the pack. Run: npx tsx eval/real/audit-off.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { auditPack } from '../../src/audit';
import { ExtractedPack } from '../../src/schema';

// Open Food Facts category tag -> our category
export const CATEGORIES: Record<string, string> = { biscuits: 'biscuits', 'flavoured-milks': 'dairy_drinks', 'dairy-drinks': 'dairy_drinks', 'fruit-juices': 'juices' };

// Open Food Facts label tag -> the claim wording our rules read. Tags not listed are not claims we check.
export const LABEL_CLAIMS: Record<string, string> = {
  'en:no-added-sugar': 'No added sugar', 'en:no-sugar-added': 'No added sugar', 'en:sugar-free': 'Sugar free', 'en:low-sugar': 'Low sugar',
  'en:no-preservatives': 'No preservatives', 'en:no-artificial-colors': 'No artificial colours', 'en:no-colorings': 'No added colours',
  'en:no-artificial-flavors': 'No artificial flavours', 'en:no-additives': 'No additives', 'en:no-added-msg': 'No added MSG',
  'en:gluten-free': 'Gluten free', 'en:low-fat': 'Low fat', 'en:fat-free': 'Fat free', 'en:no-trans-fat': 'Trans fat free',
  'en:trans-fat-free': 'Trans fat free', 'en:cholesterol-free': 'Cholesterol free', 'en:low-salt': 'Low sodium', 'en:low-sodium': 'Low sodium',
  'en:no-added-salt': 'No added salt', 'en:high-fibres': 'High fibre', 'en:high-fibre': 'High fibre', 'en:source-of-fibre': 'Source of fibre',
  'en:source-of-fibres': 'Source of fibre', 'en:high-proteins': 'High protein', 'en:high-protein': 'High protein',
  'en:source-of-proteins': 'Source of protein', 'en:100-natural': '100% Natural', 'en:no-maida': 'No maida',
};

type Off = { code: string; product_name?: string; brands?: string; offCategory: string; labels_tags: string[]; ingredients: OffIng[]; nutriments: Record<string, number>; serving_size?: string };
type OffIng = { text: string; percent?: number; ingredients?: OffIng[] };

const num = (v: number | undefined, scale = 1) => (typeof v === 'number' && v >= 0 ? Math.round(v * scale * 1000) / 1000 : null);

export function toPack(p: Off): ExtractedPack {
  const n = p.nutriments;
  const serving = /([\d.]+)\s*(g|ml)\b/i.exec(p.serving_size ?? '');
  const flat = (i: OffIng): string => (i.ingredients?.length ? `${i.text} (${i.ingredients.map(flat).join(', ')})` : i.text);
  return ExtractedPack.parse({
    productName: [p.brands?.split(',')[0], p.product_name].filter(Boolean).join(' ') || null,
    category: CATEGORIES[p.offCategory] ?? 'other',
    claims: [...new Set(p.labels_tags.map((t) => LABEL_CLAIMS[t]).filter(Boolean))].map((text) => ({ text, location: 'front' })),
    ingredients: p.ingredients
      .filter((i) => i.text)
      .map((i, order) => ({ name: flat(i), declaredPercent: typeof i.percent === 'number' && i.percent <= 100 ? i.percent : null, order })),
    nutrition: Object.keys(n).length === 0 ? null : {
      basis: 'per_100g',
      servingSizeG: serving ? Number(serving[1]) : null,
      servingUnit: serving ? (serving[2]!.toLowerCase() as 'g' | 'ml') : null,
      energyKcal: num(n['energy-kcal_100g']), proteinG: num(n['proteins_100g']), carbsG: num(n['carbohydrates_100g']),
      sugarsG: num(n['sugars_100g']), addedSugarsG: num(n['added-sugars_100g']), fatG: num(n['fat_100g']),
      satFatG: num(n['saturated-fat_100g']), fibreG: num(n['fiber_100g']), sodiumMg: num(n['sodium_100g'], 1000),
      transFatG: num(n['trans-fat_100g']), cholesterolMg: num(n['cholesterol_100g'], 1000),
    },
    ocrConfidence: 1,
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const data = JSON.parse(readFileSync(new URL('./off-packs.json', import.meta.url), 'utf8')) as { fetched: string; scanned: number; products: Off[] };
  const tally = { products: data.products.length, withClaims: 0, claims: 0, flags: 0, notSettled: 0, passed: 0, unchecked: 0 };
  const byRule = new Map<string, { flags: number; notSettled: number; passed: number }>();
  const bump = (rule: string, k: 'flags' | 'notSettled' | 'passed') => { const r = byRule.get(rule) ?? { flags: 0, notSettled: 0, passed: 0 }; r[k]++; byRule.set(rule, r); };
  const unmapped = new Map<string, number>();
  const flagged: string[] = [];

  for (const p of data.products) {
    for (const t of p.labels_tags) if (!LABEL_CLAIMS[t]) unmapped.set(t, (unmapped.get(t) ?? 0) + 1);
    const pack = toPack(p);
    const r = auditPack(pack);
    // The "100%" advisory is advice, not a check of the claim; leave it out of the counts.
    const notSettled = r.notSettled.filter((x) => !x.advisory);
    if (pack.claims.length) tally.withClaims++;
    tally.claims += pack.claims.length;
    tally.flags += r.flags.length; tally.notSettled += notSettled.length; tally.passed += r.passed.length;
    const touched = new Set([...r.flags, ...notSettled, ...r.passed].map((x) => x.claimText));
    tally.unchecked += r.claims.filter((c) => !touched.has(c)).length;
    for (const f of r.flags) bump(f.ruleId, 'flags');
    for (const x of notSettled) bump(x.ruleId, 'notSettled');
    for (const x of r.passed) bump(x.ruleId, 'passed');
    for (const f of r.flags) {
      // Product code only: a flag here is an unreviewed lead, so the report names no brand.
      flagged.push(`### [Open Food Facts ${p.code}](https://world.openfoodfacts.org/product/${p.code}) · ${pack.category}\n\n- **Claim:** "${f.claimText}" (${f.ruleId})\n- **Evidence:** ${f.evidence}\n`);
    }
  }

  const rules = [...byRule].sort().map(([id, c]) => `| ${id} | ${c.flags} | ${c.notSettled} | ${c.passed} |`).join('\n');
  const topUnmapped = [...unmapped].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([t, c]) => `${t} (${c})`).join(', ');
  const md = `# Real packs from Open Food Facts

Indian biscuits, milk drinks and juices from [Open Food Facts](https://world.openfoodfacts.org), fetched ${data.fetched.slice(0, 10)}.
Data © Open Food Facts contributors, under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/).

**What this is and isn't.** Claims come from the label tags volunteers added, mapped to our wording (\`LABEL_CLAIMS\` in \`audit-off.ts\`);
ingredients and the nutrition table are as typed in. Volunteers make typing mistakes, so a flag below is a lead for a person
to check against the pack photo on Open Food Facts, not a finding. Regenerate with \`npx tsx eval/real/fetch-off.ts\` then \`npx tsx eval/real/audit-off.ts\`.

## Summary

| | |
|---|---|
| Products scanned (India, these categories) | ${data.scanned} |
| Products with a claim tag we check | ${tally.products} |
| Claims | ${tally.claims} |
| Flagged | ${tally.flags} |
| Can't be settled from the data | ${tally.notSettled} |
| Checked, holds up | ${tally.passed} |
| No rule for it | ${tally.unchecked} |

| Rule | Flagged | Not settled | Holds up |
|---|---|---|---|
${rules}

Most common label tags not mapped to a claim: ${topUnmapped || 'none'}.

## Flags to review (${flagged.length})

${flagged.join('\n') || 'None.'}
`;
  writeFileSync(new URL('./report.md', import.meta.url), md);
  console.log(JSON.stringify(tally), `\n${rules}`);
}
