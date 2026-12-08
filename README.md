# Unpackt

[![CI](https://github.com/agneshmp07/unpackt/actions/workflows/ci.yml/badge.svg)](https://github.com/agneshmp07/unpackt/actions/workflows/ci.yml)

**Live demo: https://unpackt.vercel.app** (try the example pack, or photograph a real one). Unpackt was called Label Claim Auditor; the old address, label-claim-auditor.vercel.app, still works.

A shopper photographs an Indian packaged food and gets two answers on one phone screen:

1. **Claim Check**: does each claim ("100% Milk", "low fat", "rich in calcium", "no added sugar", "no preservatives", "natural") hold up against the pack's own ingredient list, nutrition table and the FSSAI claims regulations? Each claim gets a card: conflicts show the evidence, cite the rule and offer copy-ready complaint text; claims that hold say why; what a label can't settle says what is missing.
2. **Food Facts**: what one serving gives, the good and the watch-outs in plain words, and each serving's share of a day's sugar, saturated fat and sodium.

Or search a product by name or barcode: the details come from [Open Food Facts](https://world.openfoodfacts.org) (`/api/search`), are checked the same way, and are labelled as a volunteer record that may not match the pack in hand (no complaint draft is offered for them). Foods outside the six categories show their nutrition and ingredients with no claim check.

Node.js with TypeScript, no front-end framework. Works for biscuits, milk drinks, juices, chips, namkeen and protein powders. The page is in English and Hindi (the evidence, rule citations and complaint drafts stay in English, since they quote the regulations and the pack).

Status: **portfolio build, end to end.** The daily limits come from the project brief and the benefit and con wording from public UK and EU references, all marked not dietitian-reviewed. Every rule cites its regulation from the official FSSAI compendium and is marked awaiting legal review. See [RISKS.md](RISKS.md) for what a production version needs.

## Design rules
1. A vision model only **reads** the pack and returns JSON that is validated against `src/schema.ts`. It never decides a flag or verdict.
2. Every flag and comparison is deterministic code that can be re-run and unit-tested.
3. Every flag shows its evidence and cites a rule id, clause and source URL.
4. Flag wording is always "this claim conflicts with [the listed ingredients / the nutrition table] per [clause]" (or "this claim's wording conflicts with [clause]"), never an accusation. FSSAI advice (the "100%" advisory) is shown as advice and never flagged.
5. No invented thresholds or clause numbers: every number is copied from the regulation text, and no RDA value of our own is used. A rule flags only when the pack's own figures or words contradict the claim even after rounding; what a label can't settle is reported, never flagged. Every citation is marked awaiting legal review.

## Setup
```bash
npm install
```

Reading a photo calls the Gemini API (or the Anthropic API if only that key is set). Put the key in a `.env` file in the project folder (git-ignored), or set it in the shell:
```
GEMINI_API_KEY=your-key-here
```
Without a key the page still works with its built-in example pack.

Optional: to save shoppers' photo reads by barcode (only when they tick the consent box), create a Supabase project, run `docs/supabase.sql` in its SQL editor, and set these in `.env` and in Vercel:
```
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-secret-key
```
Without them the consent box is hidden, nothing is saved, and lookups use Open Food Facts only.

## Run it
```bash
npm run serve                          # web page at http://127.0.0.1:3000 (phone-friendly)
npm run audit -- front.jpg back.jpg    # command line, up to 4 photos of one pack
npm run audit -- --json pack.json   # command line, from already-read pack JSON (no API key needed)
npm test          # unit tests (Vitest)
npm run eval      # golden rule cases; exits non-zero on any failure
npm run typecheck
```

### Deployment

Hosted on Vercel: `public/index.html` is served as a static page and `api/audit.ts` runs the check as a function (settings in `vercel.json`). Every push to `main` deploys. The function reads `GEMINI_API_KEY` from the project's environment variables, keeps no flag log, and allows `PHOTO_CHECKS_PER_HOUR` photo checks per visitor (default 10) so the public demo can't run through the key.

## Layout
```
src/schema.ts              strict shape of what the model returns (Zod)
src/config.ts              YAML loading, category status, reference values
src/extract/extractPack.ts photo -> vision model -> schema check -> retake gate (M1)
src/rules/claimParser.ts   parses claims like "100% Atta"
src/rules/engine.ts        deterministic rule engine and flag wording
src/rules/nutrientClaims.ts nutrition claims: Schedule I/II, health claims 7(1)(b), comparative 5(4), "no added sugar" 6(1)
src/rules/wordingClaims.ts  wording rules: no added salt 6(2), additives 6(3), "healthy" 8, Schedule V 9(2), prohibited 10, "100%" advisory
src/nutrition/normalise.ts per-100 g conversion and energy consistency (M3)
src/nutrition/facts.ts     Food Facts benefits and cons from config/nutrient_facts.yaml
src/audit.ts               runs all checks; only enabled categories
src/pipeline.ts            photo or JSON -> audit, shared by CLI and web page
src/complaint.ts           drafts a complaint for a person to review (M6)
src/log/flagLog.ts         internal-only flag log, git-ignored (M7)
src/http.ts                /api/audit handler shared by the local server and Vercel
api/audit.ts               Vercel function
src/server.ts, public/     local web page and JSON API (M5)
src/cli.ts                 command-line audit
rules/claims.yaml          rules as data (one entry per clause)
rules/nutrient_claims.yaml Schedule I limits, Schedule II wordings, sugar lists
rules/wording_claims.yaml  word lists for regulations 6(2), 6(3), 8, 9 and 10
config/                    categories, aliases, reference values (unverified)
eval/golden/               golden rule cases
eval/run.ts                eval runner
eval/real/                 real packs from Open Food Facts: fetch-off.ts, audit-off.ts, report.md
tests/                     Vitest unit tests
RISKS.md                   everything uncertain or assumed
```

## Real-pack check

`npm run real:fetch` downloads Indian biscuits, milk drinks and juices from [Open Food Facts](https://world.openfoodfacts.org) and keeps the ones tagged with a claim we check; `npm run real:audit` runs the audit on them and writes `eval/real/report.md` for a person to review. Open Food Facts data is typed in by volunteers, so a flag there is a lead to check against the pack photo, not a finding.

Product data © Open Food Facts contributors, available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/) (`eval/real/off-packs.json`).

### Real label photos (December 2026)

`npx tsx eval/real/photo-test.ts --extra all` runs the label photos of 1,274 Indian biscuits, milk drinks and juices from Open Food Facts through the same pipeline the website uses (Gemini reads, the rules decide); `npx tsx eval/real/photo-report.ts` writes `eval/real/photo-report.md`. With a paid Gemini key, `PHOTO_WORKERS=4 PHOTO_GAP_MS=0` runs four products at once. Photos and raw results stay local.

| Result | Products |
|---|---|
| Read and checked | 1,110 |
| Read, category not enabled (other) | 25 |
| Asked for a sharper photo | 46 |
| Refused: photos disagree (mostly different editions of a pack under one barcode) | 28 |
| No label photos on Open Food Facts | 65 |

Every one of the 26 flags and 74 refusals was checked against the photos by a person (`eval/real/photo-review.json`): 22 flags are correct, 3 can't be confirmed because the claim and the list come from photos taken years apart, 1 comes from two different products filed under one barcode, and none is known to be wrong. The review found and fixed about 20 problems on the way (wrong flags, wrong refusals, one crash), each with a test.

## Categories
Biscuits, dairy drinks, juices and chips are enabled. Chips were enabled after their 13 real packs from the photo check were read (one flag, "Low Calorie" at 500 kcal per 100 g, confirmed on the photos) and two golden cases were added. Protein powders were enabled after 134 of them from Open Food Facts were run with `TRY_CATEGORIES=protein_powders npx tsx eval/real/photo-test.ts --only protein-powders,protein-shakes`: the first run gave 17 flags, 11 of them wrong (a figure "1.0 g Fat" read as "0 g fat", a "Not a significant source of" disclaimer, "healthy" describing people or metabolism, the mandatory "natural and artificial flavouring substances" line, "tastes like homemade"); each was fixed with a test, the 1,274-product run was replayed with no change, and the 6 flags left were all confirmed on the photos (`eval/real/protein-review.json`). Namkeen (bhujia, sev, mixtures, chivda, salted nuts, khakhra) was enabled after 250 Open Food Facts records gave no flags and 250 of them were run with `TRY_CATEGORIES=namkeen npx tsx eval/real/photo-test.ts --codes namkeen=<file of barcodes>`: 225 read, 13 flags on 10 packs, every one confirmed on the photos (mostly "no cholesterol" on 4.9 to 8.4 g saturated fat, and "healthy"), verdicts in `eval/real/photo-review.json`. One wrong flag was found and fixed first: "90% fat-free" read as "fat free". Photos of one bag split between chips and namkeen are read as one snack. Nutrient figures on a powder are reported, never flagged, because the powder is mixed before use. Only categories with status `demo` are audited. Enable one at a time, only after its golden cases pass.

## Milestones
- [x] M0 Scaffold, config, eval harness
- [x] M1 Extraction from a photo to the strict schema (run live with Gemini on two real packs)
- [x] M2 Rules: 11 active rules covering regulations 4(1), 5 with Schedules I and II, 6(1)-(3), 7(1)(b), 8, 9(2) with Schedule V, 10(1)-(2), and the FSSAI "100%" advisory (shown as advice, never flagged). Citations await legal review.
- [x] M3 Nutrition normalisation and Food Facts (benefits and cons from a lookup table, not dietitian-reviewed)
- [x] M4 Screening and portion logic with refusals (removed 2026-12-07: how much a person should eat depends on the person, so the page no longer suggests a portion)
- [x] M5 Mobile web page: photo capture, result card with three tabs, retake flow, example pack
- [x] M6 Complaint helper: drafts only, for the shopper to review and copy. Nothing is sent.
- [x] M7 Internal-only flag log (`internal/flag-log.jsonl`, git-ignored)
- [x] M8 Hardening: 190 unit tests (148 at M8) and 41 golden cases (two from real packs) pass with no false flags; 56 real Indian packs from Open Food Facts checked and every flag reviewed (eval/real/report.md); GitHub Actions runs the typecheck, tests and eval on every push
- [x] M13 Product search by name or barcode (Open Food Facts), fullest records first; any food shows its nutrition, the five categories also get the claim check
- [x] M17 Search lists each product once with its pack sizes (records of one product share a maker and the same name words once sizes, packing words and plurals are set aside; a record with no brand joins a matching product; two makers never merge). Serving shares and the "What 100 g is made of" chart are back under the verdict. Breakfast cereals, bread, chocolates, spreads, sauces and health drinks are recognised by name but not yet checked: free check of 1,660 Open Food Facts records gave 6 flags, to be checked on photos first
- [x] M18 Shared reads: a shopper can tick a box to save their photo read under the pack's barcode (typed, or read from the photo by the phone's own barcode reader where the browser has one; the check digit is verified on both sides). A barcode search uses Open Food Facts first and falls back to a saved read, labelled "From a shopper's photo" and "nobody has checked them yet". Only the read is saved, never the photos. Stored in Supabase (`docs/supabase.sql`); the consent box shows only when it is configured
- [x] M19 Staples and drinks recognised by name (claims not checked yet): dairy, ice cream, oils and ghee, spices and masalas, tea and coffee, pasta, atta and flours, ready meals and frozen food, soft drinks. Free check of 3,617 Open Food Facts India records found two checker mistakes, now fixed with tests: fructo-oligosaccharide (a fibre) read as a sugar, and a flavouring named after condensed milk read as a sugar-containing ingredient; and the tail of a "contains no colour, MSG, or preservatives" line read as a preservative. 5 flags remain, to be checked on photos before any of these categories is enabled
- [x] M20 Own product copy: `data/products.json.gz` holds the 21,715 named Indian products on Open Food Facts (of 26,642), built by `npx tsx eval/real/build-products.ts` (about 10 minutes; rerun to refresh). Search and barcode lookup read it (about 3 ms a search) and call Open Food Facts only for a barcode it lacks or a search it has nothing for. The data is Open Food Facts' (ODbL): keep the credit on the page, and share any changed copy under the same licence
- [x] M16 Verdict-first results: one verdict card with a count of claims that don't match, can't be settled or hold up (tap to jump), the record's source folded into it, nutrition moved into Food Facts, and no empty Claim Check tab for foods we don't check. Noodles recognised but not yet checked (260 Open Food Facts records: 5 with claims, 0 flags; a photo test comes first)
- [x] M15 Namkeen: 225 real packs read from photos, 13 flags, all confirmed on the photos; "90% fat-free" no longer read as "fat free"; chips and namkeen photos of one bag merge
- [x] M14 Fruit drinks: a pack that calls itself a fruit drink, fruit beverage or ready-to-serve beverage must declare at least 10% fruit (5% lime or lemon), FSSAI 2.3.10 / 2.3.30. Replayed on 54 real fruit-drink photos: 0 flags, 13 meet it, 41 cannot be settled from the label (mostly concentrate figures). Searched fruit drinks open as juices
- [x] M12 Hindi claim wording on packs read by the rules (`rules/hindi_claims.yaml`); unknown Hindi is left unchecked, never flagged. A "What 100 g is made of" donut chart on the results page
- [x] M11 Protein powders enabled after a 134-product photo check
- [x] M10 Chips enabled; Hindi page; photo tips, a small-photo warning and a retake that keeps the other photos; an "In one serving" strip of sugar, saturated fat and sodium
- [x] M9 Real-photo check: 1,274 Open Food Facts products read from their label photos; every flag and refusal reviewed against the photos (see above)

## Disclaimer
Gives information to help shoppers read labels. It is not medical or dietary advice, and a flag is not a legal finding.
