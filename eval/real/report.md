# Real packs from Open Food Facts

Indian biscuits, milk drinks and juices from [Open Food Facts](https://world.openfoodfacts.org), fetched 2026-12-06.
Data © Open Food Facts contributors, under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/).

**What this is and isn't.** Claims come from the label tags volunteers added, mapped to our wording (`LABEL_CLAIMS` in `audit-off.ts`);
ingredients and the nutrition table are as typed in. Volunteers make typing mistakes, so a flag below is a lead for a person
to check against the pack photo on Open Food Facts, not a finding. Regenerate with `npx tsx eval/real/fetch-off.ts` then `npx tsx eval/real/audit-off.ts`.

## Summary

| | |
|---|---|
| Products scanned (India, these categories) | 1360 |
| Products with a claim tag we check | 56 |
| Claims | 69 |
| Flagged | 5 |
| Can't be settled from the data | 21 |
| Checked, holds up | 42 |
| No rule for it | 3 |

| Rule | Flagged | Not settled | Holds up |
|---|---|---|---|
| R-NO-ADDED-ADDITIVES | 2 | 4 | 29 |
| R-NO-ADDED-SUGAR | 2 | 14 | 2 |
| R-NUTRIENT-CLAIM-THRESHOLDS | 0 | 3 | 11 |
| R-RESTRICTED-DESCRIPTORS | 1 | 0 | 0 |

Most common label tags not mapped to a claim: en:vegetarian (28), en:green-dot-india (25), en:no-gluten (5), en:no-artificial-preservatives (2), en:no-artificial-colours-and-preservatives (2), en:halal (2), en:vegan (2), en:iso-22000 (2), en:haccp (2), en:no-lactose (2), en:low-or-no-fat (2), en:no-gmos (1), en:no-palm-oil (1), en:without-allergens (1), en:no-dyes-or-preservatives (1), fr:tidy-man (1), en:no-flavors (1), en:fssc-iso-22000 (1), en:no-cholesterol (1), en:organic (1), en:eu-organic (1), fr:ab-agriculture-biologique (1), en:no-fat (1), es:hecho-en-india (1), en:no-artificial-colours-or-flavours (1).

## Flags to review (5)

### [Open Food Facts 8939111450584](https://world.openfoodfacts.org/product/8939111450584) · biscuits

- **Claim:** "No added sugar" (R-NO-ADDED-SUGAR)
- **Evidence:** Claim "No added sugar" but the ingredient list includes Natural Jaggery Powder. Regulation 6(1) allows this claim only when no sugars, no ingredients containing sugars, and nothing used in place of sugar have been added.

### [Open Food Facts 8901123005403](https://world.openfoodfacts.org/product/8901123005403) · biscuits

- **Claim:** "No preservatives" (R-NO-ADDED-ADDITIVES)
- **Evidence:** Claim "No preservatives" but the ingredient list includes PRESERVATIVES. Regulation 6(3) allows a claim that preservatives have not been added only when none has been added.

### [Open Food Facts 8908023413178](https://world.openfoodfacts.org/product/8908023413178) · biscuits

- **Claim:** "No added sugar" (R-NO-ADDED-SUGAR)
- **Evidence:** Claim "No added sugar" but the ingredient list includes Jaggery, and the nutrition table declares 5.46 g of added sugars per 100 g. Regulation 6(1) allows this claim only when no sugars, no ingredients containing sugars, and nothing used in place of sugar have been added.

### [Open Food Facts 8901233030272](https://world.openfoodfacts.org/product/8901233030272) · biscuits

- **Claim:** "100% Natural" (R-RESTRICTED-DESCRIPTORS)
- **Evidence:** Claim "100% Natural" but the ingredient list has 14 ingredients (COATED WAFER LAYERS Ingredients (Sugar), Hydrogenated vegetable fat, Refined wheat flour and Milk solids, ...). Schedule V, item 1(c) says a food made of more than one ingredient shall not be described as "natural"; it may say "made from natural ingredients" if every ingredient qualifies.

### [Open Food Facts 8901063146938](https://world.openfoodfacts.org/product/8901063146938) · dairy_drinks

- **Claim:** "No preservatives" (R-NO-ADDED-ADDITIVES)
- **Evidence:** Claim "No preservatives" but the ingredient list includes NATURE IDENTICAL and ARTIFICIAL VANILLA CHOCOLATE MILK&MILKY COCOA) FLAVOURING SUBSTANCES and EMULSIFIERS 1471 $220. Regulation 6(3) allows a claim that preservatives have not been added only when none has been added.

