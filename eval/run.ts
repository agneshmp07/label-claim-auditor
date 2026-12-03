import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { ExtractedPack } from '../src/schema';
import { evaluatePack, pendingRules } from '../src/rules/engine';

const Case = z.object({
  id: z.string(),
  description: z.string(),
  pack: ExtractedPack,
  expectedFlags: z.array(z.object({ ruleId: z.string(), claimText: z.string() })),
});

const raw = JSON.parse(
  readFileSync(new URL('./golden/rule_cases.json', import.meta.url), 'utf8'),
) as { cases: unknown[] };
const cases = raw.cases.map((c) => Case.parse(c));

let passed = 0;
let falsePositives = 0;
let falseNegatives = 0;

for (const c of cases) {
  const actual = new Set(evaluatePack(c.pack).map((f) => `${f.ruleId}|${f.claimText}`));
  const expected = new Set(c.expectedFlags.map((f) => `${f.ruleId}|${f.claimText}`));
  const fp = [...actual].filter((k) => !expected.has(k));
  const fn = [...expected].filter((k) => !actual.has(k));
  falsePositives += fp.length;
  falseNegatives += fn.length;
  const ok = fp.length === 0 && fn.length === 0;
  if (ok) passed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${c.id}`);
  for (const k of fp) console.log(`      unexpected flag: ${k}`);
  for (const k of fn) console.log(`      missing flag:    ${k}`);
}

console.log('');
console.log('Stage                     Result');
console.log('------------------------  ------------------------------------------');
console.log(
  `Rule engine               ${passed}/${cases.length} cases, false flags: ${falsePositives}, missed flags: ${falseNegatives}`,
);
console.log('Reading the pack (OCR)    built (M1), live model not run in this eval');
console.log('Claim extraction          built (M1), schema-checked');
console.log('Nutrition maths           built (M3), see tests/nutrition-portion.test.ts');
console.log('Portion refusals          built (M4), refuses until limits are verified');
console.log(`Rules awaiting a human    ${pendingRules().length} (see rules/claims.yaml)`);

// Target: rule engine 100% and zero false flags.
process.exit(passed === cases.length && falsePositives === 0 ? 0 : 1);
