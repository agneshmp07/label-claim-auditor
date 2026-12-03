# Label Claim Auditor

A shopper photographs an Indian packaged food and gets three answers on one phone screen:

1. **Claim Check**: does the front claim ("100% Milk") agree with the pack's own ingredient list? Conflicts show the evidence, cite the FSSAI rule and offer copy-ready complaint text.
2. **Food Facts**: what one serving gives, the good and the watch-outs in plain words, and each serving's share of a day's sugar, saturated fat and sodium.
3. **Eat-it-Smart**: a portion that fits within general daily limits, with a short screening first and refusals when it isn't sensible to suggest one.

Node.js with TypeScript, no front-end framework. Works for biscuits and milk drinks.

Status: **portfolio build, end to end.** The daily limits come from the project brief and the benefit and con wording from public UK and EU references, all marked not dietitian-reviewed. The clause citation is marked awaiting legal review. See [RISKS.md](RISKS.md) for what a production version needs.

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

Reading a photo calls the Gemini API (or the Anthropic API if only that key is set). Put the key in a `.env` file in the project folder (git-ignored), or set it in the shell:
```
GEMINI_API_KEY=your-key-here
```
Without a key the page still works with its built-in example pack.

## Run it
```bash
npm run serve                          # web page at http://127.0.0.1:3000 (phone-friendly)
npm run audit -- front.jpg back.jpg    # command line, up to 4 photos of one pack
npm run audit -- --json pack.json --age 30   # command line, from already-read pack JSON (no API key needed)
npm test          # unit tests (Vitest)
npm run eval      # golden rule cases; exits non-zero on any failure
npm run typecheck
```

Portion guidance needs an age. Following the brief, servings = (daily limit × 25%) ÷ amount per serving, for sugar, saturated fat and sodium; the smallest wins and is rounded down. It is refused for under-18s, pregnancy or breastfeeding, listed conditions, a matching allergen, and labels whose numbers don't reconcile.

## Layout
```
src/schema.ts              strict shape of what the model returns (Zod)
src/config.ts              YAML loading, category status, reference values
src/extract/extractPack.ts photo -> vision model -> schema check -> retake gate (M1)
src/rules/claimParser.ts   parses claims like "100% Atta"
src/rules/descriptors.ts   restricted-word and "100%" detectors (M2, disabled)
src/rules/engine.ts        deterministic rule engine and flag wording
src/rules/nutrientClaims.ts nutrient content claims (Schedule I) and "no added sugar" (reg. 6(1))
src/nutrition/normalise.ts per-100 g conversion and energy consistency (M3)
src/screening/portion.ts   Eat-it-Smart portion, screening, allergen warnings (M4)
src/nutrition/facts.ts     Food Facts benefits and cons from config/nutrient_facts.yaml
src/audit.ts               runs all checks; only enabled categories
src/pipeline.ts            photo or JSON -> audit, shared by CLI and web page
src/complaint.ts           drafts a complaint for a person to review (M6)
src/log/flagLog.ts         internal-only flag log, git-ignored (M7)
src/server.ts, public/     local web page and JSON API (M5)
src/cli.ts                 command-line audit
rules/claims.yaml          rules as data (one entry per clause)
rules/nutrient_claims.yaml Schedule I limits and claim wordings
config/                    categories, aliases, reference values (unverified)
eval/golden/               golden rule cases
eval/run.ts                eval runner
tests/                     Vitest unit tests
RISKS.md                   everything uncertain or assumed
```

## Categories
Biscuits, dairy drinks and juices are enabled. Chips and protein powders are planned and listed in `config/categories.yaml`. Only categories with status `demo` are audited. Enable one at a time, only after its golden cases pass.

## Milestones
- [x] M0 Scaffold, config, eval harness
- [x] M1 Extraction from a photo to the strict schema (needs an API key to run live; not yet run live)
- [~] M2 More rules: the detectors for restricted words and "100%" are built and disabled. Nutrient content claims ("low calorie", "low fat", "sugar free", "high fibre"...) and "no added sugar" are checked against Schedule I and regulation 6(1); claims that hold are shown as checked.
- [~] M3 Nutrition normalisation: built. Food Facts lookup is not built (no barcode is read from the pack yet).
- [x] M4 Screening and portion logic with refusals (limits from the brief, not dietitian-reviewed)
- [x] M5 Mobile web page: photo capture, result card with three tabs, retake flow, example pack
- [x] M6 Complaint helper: drafts only, for the shopper to review and copy. Nothing is sent.
- [x] M7 Internal-only flag log (`internal/flag-log.jsonl`, git-ignored)
- [~] M8 Hardening: 51 unit tests and 5 golden cases pass; the Vitest run is blocked on this machine (see RISKS.md)

## Disclaimer
Gives information to help shoppers read labels. It is not medical or dietary advice, and a flag is not a legal finding.
