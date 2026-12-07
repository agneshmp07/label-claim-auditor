// Runs the audit on the Open Food Facts packs saved by fetch-off.ts and writes eval/real/report.md.
// Every flag here needs a person to look at the pack: Open Food Facts is typed in by volunteers,
// so a flag may come from a typing error in the data, not from the pack. Run: npx tsx eval/real/audit-off.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { auditPack } from '../../src/audit';

// The converter lives in src/off.ts, shared with the website's product search.
import { LABEL_CLAIMS, toPack, type Off } from '../../src/off';
export { CATEGORIES, LABEL_CLAIMS, toPack } from '../../src/off';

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

**What this is and isn't.** Claims come from the label tags volunteers added, mapped to our wording (\`LABEL_CLAIMS\` in \`src/off.ts\`);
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
