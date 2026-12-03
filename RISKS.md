# RISKS

Things that are uncertain, unverified or assumed. Update this file whenever something is added.

## Not yet verified live
- **Photo reading (M1)** has not been run against the real vision model. This machine had no `ANTHROPIC_API_KEY`. The request shape and reply checks are unit-tested with a fake sender only. The first live run must be checked by hand against real packs, and the confidence gate may need tuning.
- **Vitest** cannot start on this machine: Windows Application Control blocks the native `rollup` binary. Unit tests were run through a scratch stand-in for the Vitest API, covering all 51 test cases (including the 12 in the original engine suite). Run `npm test` on a machine that allows the binary before relying on the results.
- **Web page** was checked in a local browser with pasted pack JSON. The photo upload path was checked only for its error responses.

## Unverified regulatory content
- `rules/claims.yaml`: every rule except `R-PCT-CLAIM-CONTRADICTION` is disabled (`NEEDS_HUMAN_VERIFICATION`).
- `R-PCT-CLAIM-CONTRADICTION` is active but its clause is `null` and `clauseVerified: false`. Fill in the exact clause from the FSSAI Advertising and Claims Regulations, 2018 before showing it to users as a legal citation. Until then the page says "clause pending verification".
- `R-RESTRICTED-DESCRIPTORS` and `R-UNQUALIFIED-100` have detector code (`src/rules/descriptors.ts`) that runs only when the rule is set to `active`. The word list in the rule is taken from the rule's own description, not from the regulation text. Their wording ("uses the word ... which the labelling rules restrict") is not the required conflict wording because they are not ingredient conflicts. Review that wording before enabling them.
- `R-NUTRIENT-CLAIM-THRESHOLDS` has no code. It needs the numeric thresholds from the regulation first.
- **Clause text checked against the official compendium** (FSSAI, Advertising and Claims Regulations, version II, 16.11.2021, 23 pages, readable as text). Clause 4(1) is now written into `R-PCT-CLAIM-CONTRADICTION` in `rules/claims.yaml`, with `clauseVerified: false`, so flags still say "pending verification" and complaint drafts are marked DRAFT until a person confirms it. The other points below are not yet written in:
  - Clause 4(1), page 3: "Claims must be truthful, unambiguous, meaningful, not misleading and help consumers to comprehend the information provided." This is the closest verified text for the percentage-contradiction rule. The compendium has no rule on "N% ingredient" claims, so the rule's flag wording should cite 4(1) as a general principle, not a specific percentage clause.
  - Clause 9(2), page 7: claims with "natural", "fresh", "pure", "original", "traditional", "authentic", "genuine", "real" are allowed only under the conditions in Schedule V. The Schedule V conditions were not found in the extracted text, so `R-RESTRICTED-DESCRIPTORS` stays disabled.
  - "100%" has no clause in the compendium. Its basis is the FSSAI press release and advisory, which were not read in full. `R-UNQUALIFIED-100` stays disabled.
  - The nutrient-claim table on pages 9 and 10 of the compendium has numeric thresholds (for example fat, saturated fat, cholesterol and sodium "low" and "free"). They could fill in `R-NUTRIENT-CLAIM-THRESHOLDS`, after a person checks them. The table's schedule number was not checked.
- Source links point to FSSAI documents and one law-firm article found through web search. None has been read in full here.

## Assumptions
- `config/reference_values.yaml`: daily limits are the adult defaults from the project brief (50 g added sugar, 22 g saturated fat, 2,000 mg sodium, WHO-style), marked `BRIEF_DEFAULT_NOT_DIETITIAN_REVIEWED`. The 0.25 allowance is an ASSUMPTION. Portfolio build only: a dietitian must sign off both, and review 15 to 20 products, before real use.
- Eat-it-Smart refuses for: no age, under 18, pregnancy or breastfeeding, any listed condition, an allergen found in the ingredients, numbers that don't reconcile, no serving size, or missing sugar, saturated fat or sodium. Allergen matching is a plain English word list (`src/screening/portion.ts`); it misses regional names and "may contain" notes. The page says to check the pack.
- The page stores the shopper's answers in the browser's localStorage only. They are sent to the local server with each check and not stored there.
- `extraction.minOcrConfidence: 0.7` is a software choice, not a regulatory value, marked ASSUMPTION. Tune it on real photos.
- **Rounding margin for ingredient percentages** is half a unit of the last printed decimal (`roundingMargin` in `src/rules/engine.ts`). No rule we have checked sets this. A claim is flagged only when the whole range is below the claim. Otherwise it is listed as "not settled by rounding" and not flagged. Trailing zeros cannot be seen in a number, so the margin is only ever too wide, which errs towards not flagging. Whole-number percentages rarely change the result, because a declared 99 or lower is already flagged. The margin matters for decimal figures.
- Energy check uses 4/4/9 kcal per gram for protein, total carbohydrate and fat. Fibre is treated as not contributing energy, and alcohol and polyols are ignored. Labels that use other factors will show a false "does not match". A labeller or dietitian should confirm the approach.
- Per-serving labels are converted to per 100 g using the printed serving size. A missing serving size refuses the conversion.
- Portion guidance is refused when the age is not given. This is a safe default, not a rule from a source.
- `config/aliases.yaml` is a starter list marked `NEEDS_REVIEW`.
- **Dairy drinks** (`dairy_drinks`) is enabled with golden cases for milk-percentage claims only. There are no dairy-specific rules. Labels printed per 100 ml are read as per 100 g, so the portion maths treats ml as g. That is approximately right for milk drinks, but a person should confirm it.
- The reader sometimes returns `per_serving` with no serving size for a table printed per 100 ml. The prompt now says to use `per_100g` for per-100 ml tables. Check this on more packs.
- Up to four photos of one pack are merged (`src/extract/merge.ts`). Claims are pooled. Ingredients and nutrition come from the photo that has them. Two photos that disagree on ingredients, on a full nutrition table, or on category are refused rather than merged. Partial headline figures such as a front "Energy 108 kcal" are ignored in the comparison, so a headline that disagrees with the full table is not reported. The printed serving size is read with its unit. A serving printed in ml (for example 180 ml) is treated as grams, which assumes a density of 1 g/ml. That is close for milk-based drinks but not for every product, and the audit says so. Portion guidance stays refused until the daily limits are verified.

- **Juices** (`juices`) are enabled. A percentage declared for a concentrate ("Concentrated Coconut Water (9%)") is never compared with a juice claim, because it measures the concentrate, not the drink once water is added back. Without this, a real Real Activ coconut water pack would be flagged for "99.99% coconut water" against 9%, which is a false flag. The ingredient name must contain "concentrate", "concentrated" or "conc"; a concentrate named some other way would still be compared. Three golden cases cover this.
- Juice nutrient claims such as "Low calorie" and "No added sugars" are read and listed but not checked. That needs `R-NUTRIENT-CLAIM-THRESHOLDS`.
- A table that prints total fat as 0 g with no saturated-fat row is treated as 0 g saturated fat for the portion maths.

## Behaviour choices to confirm
- A claim such as "100% Atta" with no declared percentage raises no flag, because it cannot be verified. Decide whether to show a softer "could not verify" note instead.
- The rule engine matches the claimed subject to ingredient names by substring. This can miss unusual wording and, rarely, match the wrong ingredient. The eval set must grow to cover this.
- Only categories with status `demo` are audited. Other categories return "not enabled" even when the photo reads correctly.
- The complaint helper produces a text draft only. It never sends anything. Drafts are marked DRAFT while their clause is unverified.

## Food Facts
- The table shows each printed figure per 100 g or ml, per serving, the pack's printed % RI, and for sugar, saturated fat and sodium one serving as a share of the daily limit. Definitions in `config/nutrient_glossary.yaml` describe the measure only.
- Benefits and cons come from a lookup table, `config/nutrient_facts.yaml`, never from free text. Cons use the UK FSA front-of-pack "high" thresholds (food and drink). Benefits use the EU "source of" thresholds and EU authorised health-claim wording. These are foreign references used as a stand-in, written from general knowledge and not re-checked against the source documents here. They are marked not dietitian-reviewed. India has no settled equivalent that was checked.
- On the live Choco Mocha pack, the computed daily shares (25% added sugar, 9% saturated fat, 6% sodium per serving) matched the shares printed on the pack.
- Salt is worked out from sodium × 2.5. Per-serving figures use the printed serving size, with ml treated as grams.
- Vitamins and minerals are shown as printed, on the table's own basis (per 100 or per serving), and are not converted.

## Complaint helper
- The page offers copy-ready complaint text for each flag. Nothing is sent. The text no longer carries a "DRAFT" header; instead the page says the citation is awaiting legal review while `clauseVerified` is false. The FSSAI app is named, but whether it accepts this text has not been tried.

## Product risks
- A false flag against a brand is the most costly error. Keep the brand view internal-only until the false-flag rate is near zero and a person reviews every public flag.
- The internal flag log (`internal/flag-log.jsonl`) records flags with brand-level claim text. It is git-ignored; do not share it.
- Portion guidance is general, not medical advice, and must be hidden for under-18s, pregnancy and listed conditions. Those refusals are coded, but the condition list is free text typed by the user and is not checked.
- Photos are sent to the Gemini API (or the Anthropic API if only that key is set) for reading. The page shrinks them to at most 2,000 px first. Do not use the photo path for a pack you are not allowed to send to a third party.
- The example pack on the page ("Sunny Farm") is made up. It is sent as already-read JSON, so it uses no photo reading and is not written to the flag log.
