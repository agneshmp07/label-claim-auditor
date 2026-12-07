import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { runPipeline, type PhotoInput, type PipelineInput } from './pipeline.js';
import { describeFlag } from './rules/engine.js';

const MEDIA_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

const USAGE = `Usage:
  npm run audit -- <photo> [<photo> ...]
  npm run audit -- --json <pack.json>
Up to 4 photos of one pack (front, back, nutrition panel).`;

function parseArgs(argv: string[]) {
  const photos: string[] = [];
  let json: string | null = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') json = argv[++i] ?? null;
    else if (arg && !arg.startsWith('--')) photos.push(arg);
    else throw new Error(`Unknown option: ${arg}\n${USAGE}`);
  }
  return { photos, json };
}

function readPhoto(path: string): PhotoInput {
  const mediaType = MEDIA_TYPES[extname(path).toLowerCase()];
  if (!mediaType) throw new Error(`Unsupported file type: ${path}. Use JPEG, PNG or WebP.`);
  return { data: readFileSync(path), mediaType };
}

async function main() {
  const { photos, json } = parseArgs(process.argv.slice(2));
  if (photos.length === 0 && !json) {
    console.error(USAGE);
    process.exit(1);
  }

  const input: PipelineInput = json
    // Strip a byte-order mark: Windows editors often add one when saving JSON.
    ? { pack: JSON.parse(readFileSync(json, 'utf8').replace(/^﻿/, '')) }
    : { images: photos.map(readPhoto) };

  const result = await runPipeline(input);
  if (result.status !== 'done') {
    console.log(`${result.status === 'retake' ? 'Retake needed' : 'Invalid input'}: ${result.reason}`);
    process.exit(2);
  }

  const { report } = result;
  if (report.status === 'unsupported_category') {
    console.log(`Category "${report.category}" is not enabled for auditing yet.`);
    return;
  }

  console.log(`Category: ${report.category}`);
  if (report.flags.length === 0) {
    console.log('Flags: none');
  } else {
    console.log(`Flags: ${report.flags.length}`);
    for (const flag of report.flags) console.log(`  - [${flag.ruleId}] ${describeFlag(flag)}`);
  }
  for (const n of report.notSettled) console.log(`${n.advisory ? 'FSSAI advice' : "Can't be settled from the label"}: ${n.evidence}`);
  for (const p of report.passed) console.log(`Checked, holds up: ${p.evidence}`);
  for (const issue of report.nutrition.issues) console.log(`Nutrition check: ${issue}`);
  if (report.nutrition.note) console.log(`Nutrition note: ${report.nutrition.note}`);
  if (report.nutritionView) {
    console.log('What the table says (numbers as printed, with plain definitions):');
    for (const r of report.nutritionView) {
      const serving = r.perServing === null ? '' : ` | ${r.perServing} ${r.unit} per serving`;
      const ri = r.printedRI === null ? '' : ` | ${r.printedRI}% RI printed`;
      console.log(`  ${r.label}: ${r.per100 ?? '-'} ${r.unit} per 100${serving}${ri}. ${r.definition}`);
    }
  }
  if (report.facts) {
    for (const b of report.facts.benefits) console.log(`Benefit: ${b.title}. ${b.text}`);
    for (const c of report.facts.cons) console.log(`Con: ${c.title}. ${c.text}`);
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
