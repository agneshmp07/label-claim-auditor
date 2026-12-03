# Label Claim Auditor

Checks front-of-pack claims on Indian packaged food against the pack's own ingredient list and FSSAI rules. Node.js with TypeScript.

Status: **end-to-end pipeline built, with the parts that need human input still gated off.** A photo goes through the vision model, then the deterministic checks, then the web page or command line. Several rules and portion limits stay disabled until people supply the regulation text and dietitian-signed values. See [RISKS.md](RISKS.md).

## Design rules
1. A vision model only **reads** the pack and returns JSON that is validated against `src/schema.ts`. It never decides a flag, verdict or portion.
2. Every flag, comparison and portion is deterministic code that can be re-run and unit-tested.
3. Every flag shows its evidence and cites a rule id, clause and source URL.
4. Flag wording is always "this claim conflicts with the listed ingredients per [clause]", never an accusation.
5. No invented thresholds or clause numbers. Unverified rules stay disabled.

## Setup
```bash
npm install
```

Reading a photo calls the Anthropic API, so set a key first:
```powershell
$env:ANTHROPIC_API_KEY = "your-key-here"
```

## Run it
```bash
npm run serve                          # web page at http://127.0.0.1:3000 (phone-friendly)
npm run audit -- path/to/photo.jpg     # command line, from a photo
npm run audit -- --json pack.json --age 30   # command line, from pack JSON (no API key needed)
npm test          # unit tests (Vitest)
npm run eval      # golden rule cases; exits non-zero on any failure
npm run typecheck
```

Portion guidance needs `--age` (or the age field on the page). It is refused for under-18s, pregnancy and listed conditions, and for every pack until the daily limits in `config/reference_values.yaml` are verified.

## Layout
```
src/schema.ts              strict shape of what the model returns (Zod)
src/config.ts              YAML loading, category status, reference values
src/extract/extractPack.ts photo -> vision model -> schema check -> retake gate (M1)
src/rules/claimParser.ts   parses claims like "100% Atta"
src/rules/descriptors.ts   restricted-word and "100%" detectors (M2, disabled)
src/rules/engine.ts        deterministic rule engine and flag wording
src/nutrition/normalise.ts per-100 g conversion and energy consistency (M3)
src/screening/portion.ts   portion guidance and refusals (M4)
src/audit.ts               runs all checks; only enabled categories
src/pipeline.ts            photo or JSON -> audit, shared by CLI and web page
src/complaint.ts           drafts a complaint for a person to review (M6)
src/log/flagLog.ts         internal-only flag log, git-ignored (M7)
src/server.ts, public/     local web page and JSON API (M5)
src/cli.ts                 command-line audit
rules/claims.yaml          rules as data (one entry per clause)
config/                    categories, aliases, reference values (unverified)
eval/golden/               golden rule cases
eval/run.ts                eval runner
tests/                     Vitest unit tests
RISKS.md                   everything uncertain or assumed
```

## Categories
Biscuits is the demo category. Juices, chips and protein powders are planned and listed in `config/categories.yaml`. Only categories with status `demo` are audited. Enable one at a time, only after its golden cases pass.

## Milestones
- [x] M0 Scaffold, config, eval harness
- [x] M1 Extraction from a photo to the strict schema (needs an API key to run live; not yet run live)
- [~] M2 More rules: the detectors for restricted words and "100%" are built and disabled. Nutrient-claim thresholds are not built; they need the numbers from the regulation.
- [~] M3 Nutrition normalisation: built. Food Facts lookup is not built (no barcode is read from the pack yet).
- [x] M4 Screening and portion logic with refusals (portion values stay refused until limits are verified)
- [x] M5 Web page (phone layout, paste-JSON option for testing without a key)
- [x] M6 Complaint helper: drafts only, marked DRAFT until its clause is verified. Nothing is sent.
- [x] M7 Internal-only flag log (`internal/flag-log.jsonl`, git-ignored)
- [~] M8 Hardening: 51 unit tests and 5 golden cases pass; the Vitest run is blocked on this machine (see RISKS.md)

## Disclaimer
Gives information to help shoppers read labels. It is not medical or dietary advice, and a flag is not a legal finding.
