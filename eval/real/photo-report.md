# Real label photos through the photo check

Label photos of Indian biscuits, milk drinks and juices from [Open Food Facts](https://world.openfoodfacts.org)
(photos CC BY-SA, data ODbL, © Open Food Facts contributors), run through the same pipeline the website uses
(`runPipeline`: Gemini reads the photos, then the rules run). Photos and raw results stay local and are not committed.
Regenerate with `npx tsx eval/real/photo-test.ts` then `npx tsx eval/real/photo-report.ts`.

## Summary

| | |
|---|---|
| read and audited | 1110 |
| read, but category "other" not enabled | 25 |
| refused: invalid | 28 |
| refused: retake | 46 |
| skipped: no labelled photos | 65 |
| Category read as expected | 1098 of 1135 |
| Claims read from the photos | 3697 |
| Volunteers' claim tags also read from the photos | 48 of 62 |
| Flags | 27 (27 reviewed) |
| Flags reviewed: Correct per the photos | 2 |
| Flags reviewed: Correct | 21 |
| Flags reviewed: Not a real case | 1 |
| Flags reviewed: Unconfirmed | 3 |
| Flags in the typed data that the photo read did not raise | 2 |

## Nutrition read from the photo vs typed by volunteers

Per 100 g/ml. "Differ" means more than 15% apart (or more than 0.5 g / 5 kcal / 5 mg): either the photo read or the typed data is wrong.

| Figure | Agree | Differ |
|---|---|---|
| energyKcal | 667 | 27 |
| proteinG | 633 | 21 |
| carbsG | 630 | 29 |
| sugarsG | 608 | 34 |
| fatG | 631 | 22 |
| satFatG | 534 | 33 |
| sodiumMg | 487 | 90 |

<details><summary>Every difference (256)</summary>

| Product | Figure | Photo read | Typed |
|---|---|---|---|
| 8906084560022 | proteinG | 4.53 | 6.13 |
| 8908024977020 | energyKcal | 475 | 190 |
| 8908024977020 | proteinG | 25 | 10 |
| 8908024977020 | carbsG | 50 | 20 |
| 8908024977020 | sugarsG | 8.85 | 3.54 |
| 8908024977020 | fatG | 25.9 | 10.36 |
| 8908024977020 | satFatG | 17.5 | 7 |
| 8908024977020 | sodiumMg | 442.5 | 177 |
| 3948548311370 | sodiumMg | 209 | 0 |
| 8906033740758 | fatG | 21.2 | 17.3 |
| 8906033740758 | satFatG | 10.7 | 8.3 |
| 8904011302967 | energyKcal | 84 | 42 |
| 8904011302967 | carbsG | 14.3 | 7.15 |
| 8904011302967 | sugarsG | 10 | 5 |
| 8904011302967 | fatG | 1.5 | 0.75 |
| 8904057397705 | fatG | 1.1 | 0.5 |
| 8906019270019 | energyKcal | 76.92 | 50 |
| 8906019270019 | carbsG | 17.69 | 11.5 |
| 8906019270019 | sugarsG | 16.15 | 10.5 |
| 8906019270019 | sodiumMg | 16.15 | 0 |
| 8908007946029 | carbsG | 9.6 | 96 |
| 3948719127465 | sodiumMg | 142 | 0 |
| 7622201756697 | sodiumMg | 420 | 168 |
| 7622202230257 | carbsG | 68.3 | 0.07 |
| 7622202230257 | satFatG | 19.2 | 35 |
| 8901058020021 | sugarsG | 29.5 | 36.1 |
| 8901058020021 | sodiumMg | 176.4 | 189100 |
| 8901063012608 | carbsG | 75 | 45 |
| 8901063012608 | sodiumMg | 302 | 2.4 |
| 8901063016880 | sodiumMg | 486 | 320 |
| 8901063028227 | sodiumMg | 274 | 109600 |
| 8901063029286 | sodiumMg | 214 | 0 |
| 8901063029422 | sodiumMg | 214 | 214000 |
| 8901063093089 | sodiumMg | 220 | 0 |
| 8901063139206 | proteinG | 5 | 2.7 |
| 8901063142015 | sodiumMg | 368 | 0 |
| 8901719129230 | satFatG | 16.7 | 25.8 |
| 8901719135743 | sodiumMg | 281 | 281000 |
| 8901719135828 | satFatG | 12.1 | 6.1 |
| 8901928043006 | sodiumMg | 153.29 | 0 |
| 8904022919567 | sugarsG | 25.45 | 35.45 |
| 8906010503574 | sodiumMg | 88 | 0 |
| 8906166360328 | energyKcal | 490 | 73.5 |
| 8906166360328 | proteinG | 9.33 | 1.4 |
| 8906166360328 | carbsG | 63.33 | 9.5 |
| 8906166360328 | sugarsG | 25.33 | 3.8 |
| 8906166360328 | fatG | 22 | 3.3 |
| 8906166360328 | satFatG | 20 | 3 |
| 8906166360328 | sodiumMg | 360 | 54 |
| 8909081000249 | sugarsG | 38.4 | 192 |
| 8909081000249 | satFatG | 9.3 | 46.5 |
| 8909081000249 | sodiumMg | 353 | 1765 |
| 8909081001123 | sodiumMg | 277.4 | 70 |
| 3948063142855 | sodiumMg | 396 | 396000 |
| 8000500394847 | sodiumMg | 125 | 393 |
| 8901063029262 | sodiumMg | 214 | 0 |
| 8901063035249 | satFatG | 12.9 | 1.8 |
| 8901063035249 | sodiumMg | 204 | 100 |
| 8901063142114 | sodiumMg | 385 | 154 |
| 8901063162532 | sodiumMg | 316 | 0 |
| 8901063367319 | sugarsG | 9.8 | 7.5 |
| 8901652140897 | proteinG | 7.41 | 2 |
| 8901652140897 | carbsG | 74.07 | 20 |
| 8901652140897 | sugarsG | 22.22 | 6 |
| 8901652140897 | fatG | 11.11 | 5 |
| 8901652140897 | sodiumMg | 448.15 | 121 |
| 8901719116520 | sodiumMg | 142 | 0 |
| 8901719126468 | sodiumMg | 240 | 0 |
| 8901719140426 | proteinG | 6.8 | 0 |
| 8901719140426 | sodiumMg | 371 | 371000 |
| 8901725010812 | sodiumMg | 390.4 | 0 |
| 8901725119423 | satFatG | 10.1 | 0.06 |
| 8901725132804 | sodiumMg | 501.7 | 0 |
| 8906009077543 | sodiumMg | 250 | 0.25 |
| 8906009079844 | sodiumMg | 195 | 195000 |
| 8906009533148 | satFatG | 14.73 | 0.18 |
| 8906159751195 | sugarsG | 34 | 62 |
| 8908006217038 | carbsG | 48.13 | 58.7 |
| 8909081003844 | sodiumMg | 265 | 343 |
| 0941458000702 | sodiumMg | 89.3 | 35.72 |
| 4901219117120 | sodiumMg | 142 | 56.8 |
| 8901058005905 | sodiumMg | 24.3 | 9.72 |
| 8901063026162 | sodiumMg | 605 | 242 |
| 8901063138162 | sodiumMg | 246 | 98.4 |
| 8901063370050 | satFatG | 10.8 | 20.4 |
| 8901719127106 | sodiumMg | 251 | 251000 |
| 8901725113544 | satFatG | 5.2 | 0.01 |
| 8902041020417 | sodiumMg | 174.47 | 0 |
| 8904344620462 | energyKcal | 476.19 | 100 |
| 8904344620462 | sugarsG | 14.29 | 3 |
| 8904344620462 | satFatG | 9.52 | 2 |
| 8904422705272 | proteinG | 8.81 | 3.31 |
| 8906074827012 | sodiumMg | 130 | 0 |
| 8906076132381 | proteinG | 4 | 7 |
| 8906161390658 | sodiumMg | 84.65 | 84650 |
| 8906188960629 | satFatG | 6.63 | 4.07 |
| 8906188960629 | sodiumMg | 93.05 | 93050 |
| 8908003115818 | sugarsG | 9.38 | 5.4 |
| 8908003115818 | fatG | 21.88 | 32 |
| 8908003115818 | satFatG | 11 | 20.5 |
| 8908003115818 | sodiumMg | 406.25 | 500 |
| 8908022408588 | sodiumMg | 594 | 594000 |
| 7622202836619 | satFatG | 10 | 18 |
| 8901063012554 | energyKcal | 478.57 | 67 |
| 8901063026209 | sodiumMg | 662 | 264.8 |
| 8901063139329 | satFatG | 9.8 | 7.7 |
| 8901063139329 | sodiumMg | 118 | 118000 |
| 8901063139336 | sodiumMg | 119 | 47.6 |
| 8901063142336 | sugarsG | 14.5 | 68 |
| 8901063163287 | sodiumMg | 317 | 126.8 |
| 8901652140583 | energyKcal | 533.33 | 1775 |
| 8901652140583 | proteinG | 6.67 | 26.64 |
| 8901652140583 | carbsG | 63.33 | 229.82 |
| 8901652140583 | sugarsG | 30 | 103.57 |
| 8901652140583 | fatG | 23.33 | 94 |
| 8901652140583 | satFatG | 10 | 40.11 |
| 8901652140583 | sodiumMg | 53.33 | 571.43 |
| 8901719100369 | energyKcal | 480 | 161.3 |
| 8901719100369 | proteinG | 5.8 | 3 |
| 8901719100369 | carbsG | 73.1 | 29.7 |
| 8901719100369 | fatG | 18.8 | 3.3 |
| 8901719100369 | satFatG | 11.4 | 2.5 |
| 8901719100369 | sodiumMg | 114 | 182 |
| 8901719117251 | carbsG | 80.4 | 55.3 |
| 8901719128004 | sodiumMg | 303 | 0.3 |
| 8901719134852 | energyKcal | 448 | 3.4 |
| 8901719134852 | sodiumMg | 300 | 0 |
| 8901972058612 | proteinG | 4.5 | 3.33 |
| 8901972058612 | sugarsG | 36.3 | 46.67 |
| 8904281908456 | fatG | 21.31 | 6.1 |
| 8904281908456 | sodiumMg | 152.99 | 152990 |
| 8904296905396 | sodiumMg | 20 | 20000 |
| 8906009076843 | sugarsG | 25 | 35 |
| 8906009076843 | satFatG | 9 | 10.6 |
| 8906009076843 | sodiumMg | 209 | 285 |
| 8906009809663 | sodiumMg | 73.6 | 29.44 |
| 8906033744732 | fatG | 13.9 | 6.7 |
| 8906033744732 | satFatG | 6.7 | 5.6 |
| 8908022676260 | satFatG | 4 | 5 |
| 8908022676260 | sodiumMg | 459 | 460000 |
| 8909081008269 | energyKcal | 481 | 96 |
| 8909081008269 | proteinG | 6.8 | 1.4 |
| 8909081008269 | carbsG | 69 | 13.8 |
| 8909081008269 | sugarsG | 25.5 | 5.1 |
| 8909081008269 | fatG | 20.1 | 4 |
| 8909081008269 | satFatG | 10.1 | 2 |
| 8909081008269 | sodiumMg | 270.1 | 54000 |
| 8909081011979 | sodiumMg | 308.8 | 308800 |
| 8996001307380 | energyKcal | 489 | 73 |
| 8996001307380 | proteinG | 8.1 | 1.2 |
| 8996001307380 | carbsG | 68.5 | 10.3 |
| 8996001307380 | sugarsG | 21.9 | 3.3 |
| 8996001307380 | fatG | 20.3 | 3 |
| 8996001307380 | satFatG | 13.3 | 2 |
| 8996001307380 | sodiumMg | 497 | 75 |
| 8901030975530 | fatG | 1.7 | 107 |
| 8901030975530 | sodiumMg | 70 | 70000 |
| 8904057396739 | energyKcal | 90 | 180 |
| 8904057396739 | proteinG | 3.5 | 7 |
| 8904057396739 | carbsG | 16 | 32 |
| 8904057396739 | sugarsG | 16 | 32 |
| 8904057396739 | fatG | 1.5 | 3 |
| 8904057396739 | satFatG | 1 | 2 |
| 8904089974844 | sodiumMg | 88 | 0 |
| 8906059637285 | sodiumMg | 84 | 71.2 |
| 8908013172269 | carbsG | 3.5 | 4.5 |
| 8908013172269 | satFatG | 1.5 | 0.35 |
| 8902579002329 | sodiumMg | 60 | 80 |
| 8902979010559 | energyKcal | 102 | 172.6 |
| 8902979010559 | proteinG | 3.2 | 5.8 |
| 8902979010559 | carbsG | 16 | 27 |
| 8902979010559 | sugarsG | 14.8 | 25.1 |
| 8902979010559 | fatG | 2.8 | 4.6 |
| 8902979010559 | satFatG | 1.9 | 2.9 |
| 8902979010559 | sodiumMg | 95 | 161 |
| 8906059636615 | sodiumMg | 82.4 | 115 |
| 8901262202046 | energyKcal | 94.67 | 142 |
| 8901262202046 | proteinG | 2.6 | 3.9 |
| 8901262202046 | sugarsG | 15 | 22.5 |
| 8901262202046 | fatG | 2.67 | 4 |
| 8901262202046 | satFatG | 1.6 | 2.4 |
| 8901262202046 | sodiumMg | 34.67 | 52 |
| 8904057396883 | energyKcal | 106.29 | 186 |
| 8904057396883 | proteinG | 3.03 | 5.3 |
| 8904057396883 | carbsG | 19.03 | 33.3 |
| 8904057396883 | sugarsG | 19.03 | 33.3 |
| 8904057396883 | fatG | 2 | 3.5 |
| 8904057396883 | satFatG | 1.49 | 2.6 |
| 8904057396883 | sodiumMg | 40 | 70 |
| 8901262151931 | energyKcal | 88 | 176 |
| 8901262151931 | proteinG | 3.35 | 6.7 |
| 8901262151931 | carbsG | 10 | 20 |
| 8901262151931 | sugarsG | 10 | 20 |
| 8901262151931 | fatG | 4.35 | 8.7 |
| 8901262151931 | satFatG | 2.6 | 5.2 |
| 8901262151931 | sodiumMg | 50 | 100 |
| 8902979005623 | energyKcal | 134.17 | 241.5 |
| 8908001631020 | sugarsG | 4.8 | 0.5 |
| 8908001631020 | sodiumMg | 40 | 0 |
| 0035988971028 | energyKcal | 90.5 | 181 |
| 0035988971028 | proteinG | 3 | 6 |
| 0035988971028 | carbsG | 13 | 26 |
| 0035988971028 | sugarsG | 12.6 | 25.2 |
| 0035988971028 | fatG | 2.95 | 5.9 |
| 0035988971028 | satFatG | 1.95 | 3.9 |
| 0035988971028 | sodiumMg | 36 | 72 |
| 8901262152952 | sodiumMg | 50 | 0.05 |
| 8902133057628 | energyKcal | 81.8 | 40.9 |
| 8902133057628 | proteinG | 1.61 | 0.81 |
| 8902133057628 | carbsG | 14.25 | 7.13 |
| 8902133057628 | sugarsG | 14.25 | 7.13 |
| 8902133057628 | fatG | 2 | 1 |
| 8902133057628 | satFatG | 1.31 | 0.66 |
| 8902133057628 | sodiumMg | 18.5 | 9.25 |
| 8904011302837 | sodiumMg | 40 | 0 |
| 0943029944019 | energyKcal | 76.92 | 50 |
| 0943029944019 | carbsG | 17.69 | 11.5 |
| 0943029944019 | sugarsG | 16.15 | 10.5 |
| 0943029944019 | sodiumMg | 16.15 | 4.2 |
| 8901262152211 | energyKcal | 77.22 | 139 |
| 8901262152211 | proteinG | 3.17 | 5.7 |
| 8901262152211 | carbsG | 12.78 | 23 |
| 8901262152211 | sugarsG | 12.78 | 23 |
| 8901262152211 | fatG | 1.5 | 2.7 |
| 8901262152211 | satFatG | 0.89 | 1.6 |
| 8901262152211 | sodiumMg | 41.67 | 75 |
| 8901262261234 | sodiumMg | 40 | 0 |
| 8902579003647 | sodiumMg | 78.2 | 31.28 |
| 8901207038648 | energyKcal | 43.33 | 65 |
| 8901207038648 | carbsG | 10.87 | 16.3 |
| 8901207038648 | sugarsG | 10.87 | 16.3 |
| 8901207038648 | sodiumMg | 20 | 30 |
| 8901207039973 | sodiumMg | 5.2 | 0 |
| 8902080334179 | sodiumMg | 65 | 0 |
| 8904258700540 | sugarsG | 8.69 | 3.41 |
| 8906080600647 | sodiumMg | 15 | 0 |
| 8850389100684 | sodiumMg | 28.13 | 20 |
| 8902979005319 | energyKcal | 51.11 | 71.55 |
| 8902979005319 | carbsG | 12.62 | 17.67 |
| 8902979005319 | sugarsG | 12.45 | 17.43 |
| 8902979005319 | sodiumMg | 25.95 | 36.33 |
| 8906097549571 | energyKcal | 46.67 | 7 |
| 8906097549571 | carbsG | 11.67 | 35 |
| 8906097549571 | sugarsG | 11.67 | 29.4 |
| 8906097549571 | sodiumMg | 31.67 | 0 |
| 8901764175015 | energyKcal | 60 | 48 |
| 8901764175015 | carbsG | 15 | 12 |
| 8901764175015 | sugarsG | 14.8 | 11.84 |
| 8901888040350 | sodiumMg | 20 | 0 |
| 8901888006370 | carbsG | 12.3 | 8.2 |
| 8901725100117 | sodiumMg | 5 | 2000 |
| 8901764092800 | energyKcal | 63 | 32 |
| 8901888030351 | energyKcal | 51 | 34 |
| 8901888030351 | carbsG | 12.8 | 8.53 |
| 8901888030351 | sugarsG | 12.5 | 8.33 |
| 8902080011513 | sodiumMg | 28 | 0 |

</details>

## Refused (74)

| Product | Status | Reason | Review |
|---|---|---|---|
| 4008400351926 | invalid | More than one photo lists different ingredients. Send one photo of the ingredient list. | Correct refusal. The nutrition photo (2021) shows a German list with wheat flour 13.5%, the ingredient photo (2025) an English list with wheat flour 12%: two editions. |
| 8000500347508 | invalid | More than one photo has a different nutrition table. Send one photo of the nutrition panel. | Correct refusal. The two photos show different printed tables (510 and 516 kcal per 100 g), from two editions of the pack. |
| 8906059635090 | invalid | More than one photo lists different ingredients. Send one photo of the ingredient list. | Correct refusal. The ingredient photo (2023) and nutrition photo (2025) show different recipes (colour INS 163(ii) against grape skin extract). |
| 8901262153331 | invalid | More than one photo lists different ingredients. Send one photo of the ingredient list. | Correct refusal. Same bottle, but each read made a different mistake (stabiliser 412 against 418; nature-identical against artificial flavouring); merging would have kept one misread. |
| 4901265162532 | retake | The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | Correct retake. The only photo shows the barcode, not a nutrition table or claims. |
| 7622202203381 | retake | Photo 1: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | Correct retake. The photo filed as the front is a cut-off back panel. |
| 7622202225512 | retake | Photo 1: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | Correct retake. The front photo is small and soft; little of its text can be read. |
| 8000500418512 | invalid | More than one photo lists different ingredients. Send one photo of the ingredient list. | Correct refusal. Two editions: the 2024 nutrition photo lists milk chocolate 18% and a different recipe from the 2026 ingredient photo (18.5%). |
| 8901063017399 | invalid | More than one photo has a different nutrition table. Send one photo of the nutrition panel. | Correct refusal. The 2023 front prints 60 kcal per 12 g (500 kcal per 100 g, checked on the photo); the 2024 table gives 525 kcal per 100 g (63 kcal per 12 g). The photos disagree, likely two editions. |
| 8901063035102 | retake | Photo 3: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | Correct retake. The nutrition photo is a small, cut-off corner of the table. |
| 8901063142022 | invalid | More than one photo lists different ingredients. Send one photo of the ingredient list. | Correct refusal. Two editions: the 2018 nutrition photo lists refined and whole wheat flour (20%), the 2024 ingredient photo wheat flour (atta) 63%. |
| 8901063162143 | retake | The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | Correct retake. The only photo is a blurred front. |
| 8901063164321 | retake | The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | Correct retake. The only photo is a motion-blurred front. |
| 8901401000458 | invalid | The photos disagree on the category: biscuits, protein_powders. | Correct refusal, weak read. Both photos show the same ingredient strip of a casein-based drink powder; one read guessed biscuits, the other protein powder. The two reads disagree, so the merge refuses rather than pick. |
| 8901719135118 | retake | Photo 3: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | Correct retake. The nutrition photo shows the barcode; the table is an unreadable sliver at the edge. |
| 8901719135248 | invalid | More than one photo lists different ingredients. Send one photo of the ingredient list. | Correct refusal (now refused again). The 2025 front and 2026 back photos list different additives (341(i) added, acidity regulator 330 dropped): two editions. A name whose numbers differ between reads is now refused. |
| 8901972062930 | invalid | More than one photo lists different ingredients. Send one photo of the ingredient list. | Correct refusal. The two lists declare cocoa solids 2.58% and 2.1% and different colours (INS 122 against 150a): two versions of the pack. |
| 8904287005401 | retake | Photo 2: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | Correct retake: the ingredients photo is blurred and unreadable. |
| 8908013328192 | retake | Photo 3: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | Correct retake: the nutrition photo cuts off the row labels, on a three-flavour table. |
| 8992760221028 | invalid | More than one photo lists different ingredients. Send one photo of the ingredient list. | Correct: photos uploaded years apart show different editions of the ingredient list. |
| 9556439887138 | retake | Photo 2: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | Correct retake: the nutrition photo is blurred. |
| 0001241000224 | invalid | The photos disagree on the category: biscuits, protein_powders. | Correct: a casein-based powder, not a biscuit; the photos are read as two categories. |
| 4901464033817 | retake | Photo 1: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | Correct retake: the table is tiny and at an angle. |
| 7622202236938 | retake | The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | Correct retake: the front is photographed sideways and small. |
| 8901063017481 | invalid | More than one photo has a different nutrition table. Send one photo of the nutrition panel. | Correct (safe): read right, but the pack disagrees with itself: front icon 63 kcal per 12 g, table 502 kcal per 100 g (60 kcal per 12 g). |
| 8901063021037 | invalid | More than one photo lists different ingredients. Send one photo of the ingredient list. | Correct: the nutrition photo, uploaded a year later, shows a different edition of the ingredient list. |
| 8901063035263 | retake | Photo 1: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | Correct retake: the pack is crumpled and the bottom text is cut off. |
| 8901063093621 | invalid | More than one photo lists different ingredients. Send one photo of the ingredient list. | Correct: two photos show different ingredient lists (cashew 1.4% vs 4.5%), so two variants or editions. |
| 8901063162518 | retake | Photo 1: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | Debatable retake: the front is soft but readable; only the small print at the bottom is cut off. |
| 8901719112393 | retake | Photo 2: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | Correct retake: the nutrition photo is a blurred screen photo. |
| 8902041020431 | retake | The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | Correct retake: the pack is sideways with a sticker over the text. |
| 8906043348586 | retake | Photo 2: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | Correct retake: the ingredient photo is blurred and cut off on the right. |
| 8901063017627 | invalid | More than one photo has a different nutrition table. Send one photo of the nutrition panel. | Correct: the front energy icon (2023) and the table (2024) are different editions (60 kcal per 12 g against 525 kcal per 100 g). |
| 8901063029217 | retake | Photo 1: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | Correct retake: the front is soft, and the small print down the side is unreadable. |
| 8901063093355 | invalid | More than one photo has a different nutrition table. Send one photo of the nutrition panel. | Correct: the two tables were photographed six years apart and differ (carbohydrate 67.7 g against 65 g). |
| 8901719116063 | retake | The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | Correct retake: the whole pack is photographed from far away; the small print cannot be read. |
| 8901719124365 | retake | Photo 2: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | Correct retake: the ingredient photo is unreadable. |
| 8901719124419 | retake | Photo 2: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | Correct retake: the left edge of the list is cut off and there is glare across it. |
| 8901725017552 | retake | The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | Correct retake: the front is small and glossy; the small print cannot be read. |
| 8901928350456 | invalid | More than one photo has a different nutrition table. Send one photo of the nutrition panel. | Correct (safe): the ingredients photo has a tiny, angled copy of the table and misread trans fat (0.02 for 0.22 g) and cholesterol (0 for 42 mg); the close-up read is right. Refusing beats merging a misread. |
| 8902351998390 | retake | Photo 2: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | Correct retake: only the end of the ingredient list is in frame. |
| 8906033745050 | invalid | More than one photo lists different ingredients. Send one photo of the ingredient list. | Correct refusal. Photos from 2018, 2020 and 2025 show different editions of the pack. |
| 8909106038714 | retake | The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | NOT YET REVIEWED |
| 4906409077291 | retake | The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | NOT YET REVIEWED |
| 5604260227174 | retake | Photo 1: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | NOT YET REVIEWED |
| 8000500126936 | invalid | More than one photo has a different nutrition table. Send one photo of the nutrition panel. | Correct refusal. The two table photos are two different packs (packed 2 Sep 2023 and 2 Sep 2024, MRP 159 and 169, checked on the photos); the older one is too blurry to settle the added sugars figure (32.2 against 33.3 g). |
| 8901719702051 | retake | Photo 1: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | NOT YET REVIEWED |
| 8901725015435 | retake | Photo 1: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | NOT YET REVIEWED |
| 8901725116828 | invalid | More than one photo lists different ingredients. Send one photo of the ingredient list. | Correct, safe refusal. The two reads of the same-day photos disagree on the choco creme percentage (28.5% against 38.5%); a number the reads do not agree on is never used. |
| 8902335011190 | retake | The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | NOT YET REVIEWED |
| 8906151232715 | invalid | More than one photo has a different nutrition table. Send one photo of the nutrition panel. | Correct refusal. The two tables differ (30 g serving against 15 g, different energy and fat), so the photos are not of one table. |
| 8906158360107 | retake | Photo 1: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | NOT YET REVIEWED |
| 8901725001124 | retake | Photo 1: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | NOT YET REVIEWED |
| 8902579004262 | retake | Photo 1: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | NOT YET REVIEWED |
| 8906190870091 | invalid | More than one photo has a different nutrition table. Send one photo of the nutrition panel. | Correct, safe refusal. One read of the ingredient photo caught only part of the table, and the two reads disagree on trans fat (0.17 against 0.1 g). |
| 8902133055297 | retake | Photo 2: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | NOT YET REVIEWED |
| 8904025407504 | retake | Photo 1: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | NOT YET REVIEWED |
| 8904057397651 | invalid | More than one photo has a different nutrition table. Send one photo of the nutrition panel. | Correct, safe refusal. The two reads of the table disagree on energy (99 against 90 kcal per serving); protein, carbohydrate and fat add up to 98.7 kcal, so 90 is the misread, but a figure the reads disagree on is never used. |
| 8901207004421 | retake | Photo 2: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | NOT YET REVIEWED |
| 8902153000031 | retake | The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | NOT YET REVIEWED |
| 8904132973084 | retake | Photo 1: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | NOT YET REVIEWED |
| 4796008920049 | invalid | More than one photo has a different nutrition table. Send one photo of the nutrition panel. | Correct refusal. The ingredient photo (2018) and the nutrition photo (2023) are two editions with different tables. |
| 8901725006341 | retake | The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | NOT YET REVIEWED |
| 8902579002442 | retake | Photo 1: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | NOT YET REVIEWED |
| 8906080604539 | invalid | More than one photo lists different ingredients. Send one photo of the ingredient list. | Correct refusal. The ingredient photo (June 2025) and nutrition photo (December 2025) list different recipes (apple against pineapple juice concentrate at 6.5%, lychee 0.1% against 0.7%). |
| 8908020496440 | retake | Photo 1: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | NOT YET REVIEWED |
| 8901044473572 | retake | Photo 1: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | NOT YET REVIEWED |
| 8901764122613 | retake | The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | NOT YET REVIEWED |
| 8901764362750 | retake | The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | NOT YET REVIEWED |
| 8902080404025 | retake | Photo 3: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | NOT YET REVIEWED |
| 8904132900820 | retake | The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | NOT YET REVIEWED |
| 8902579001605 | invalid | More than one photo lists different ingredients. Send one photo of the ingredient list. | Correct refusal. The 2023 and 2024 photos list different recipes (stabiliser INS 440 against 466, a different order): two editions. |
| 8901764972065 | invalid | More than one photo lists different ingredients. Send one photo of the ingredient list. | Correct refusal. The photos are two different drinks: one lists sugar, the other sweeteners (955, 950) with 0 kcal, the regular and the zero-sugar version under one barcode. |
| 8902579103170 | retake | Photo 1: The text is too blurry, small or cut off to read reliably. Retake it closer, in good light, with the whole panel in the frame. | NOT YET REVIEWED |

## Flags (27)

### [8939111450584](https://world.openfoodfacts.org/product/8939111450584) · biscuits

- **Claim read from the photo:** "NO ADDED SUGAR" (R-NO-ADDED-SUGAR)
- **Evidence:** Claim "NO ADDED SUGAR" but the pack says it is made with Natural Jaggery. Regulation 6(1) allows this claim only when no sugars, no ingredients containing sugars, and nothing used in place of sugar have been added.
- **Review:** Correct. The pack lists jaggery powder among its ingredients (checked on the photo); jaggery is a sugar, so a no-added-sugar claim does not meet regulation 6(1).

### [8939111642958](https://world.openfoodfacts.org/product/8939111642958) · biscuits

- **Claim read from the photo:** "100% Natural" (R-RESTRICTED-DESCRIPTORS)
- **Evidence:** Claim "100% Natural" but the ingredient list has more than one ingredient (Finger Millet (Ragi) Flour, Whole Wheat Flour, Cane Jaggery and 100% Natural Cocoa Powder (Unsweetened, Non-Alkalized), ...). Schedule V, item 1(c) says a food made of more than one ingredient shall not be described as "natural"; it may say "made from natural ingredients" if every ingredient qualifies.
- **Review:** Correct. The printed ingredient list has seven ingredients, including refined sesame oil (checked on the photo); Schedule V item 1(c) bars calling a multi-ingredient food natural.

### [8901123005403](https://world.openfoodfacts.org/product/8901123005403) · biscuits

- **Claim read from the photo:** "No Preservatives" (R-NO-ADDED-ADDITIVES)
- **Evidence:** Claim "No Preservatives" but the ingredient list includes PRESERVATIVES (202, 281). Regulation 6(3) allows a claim that preservatives have not been added only when none has been added.
- **Photos uploaded on different days** (front 2023-04-02, ingredients 2024-10-05, nutrition 2026-12-01): they may show different editions of the pack.
- **Review:** Unconfirmed. The front photo says No Preservatives and the ingredient photo lists preservatives 202 and 281 (both checked), but the two photos were uploaded 18 months apart and may show different editions of the pack.

### [8908023413178](https://world.openfoodfacts.org/product/8908023413178) · biscuits

- **Claim read from the photo:** "No Added Sugar" (R-NO-ADDED-SUGAR)
- **Evidence:** Claim "No Added Sugar" but the ingredient list includes Raw Jaggery. Regulation 6(1) allows this claim only when no sugars, no ingredients containing sugars, and nothing used in place of sugar have been added.
- **Review:** Correct. Raw jaggery is in the printed ingredient list (checked on the photo); jaggery is a sugar.

### [8906009078670](https://world.openfoodfacts.org/product/8906009078670) · biscuits

- **Claim read from the photo:** "0% CHOLESTEROL" (R-NUTRIENT-CLAIM-THRESHOLDS)
- **Evidence:** Claim "0% CHOLESTEROL" but the pack's own figures give 9 g of saturated fat per 100 g and saturated fat gives about 18% of the energy. Schedule I (as substituted w.e.f. 26.10.2021) allows "cholesterol free" only with up to 1.5 g of saturated fat per 100 g and no more than 10% of the energy from saturated fat.
- **Review:** Correct. The table prints saturated fat 9 g per 100 g (checked on the photo), above the 1.5 g limit for a cholesterol-free claim; all three photos were uploaded the same day.

### [8906032018810](https://world.openfoodfacts.org/product/8906032018810) · biscuits

- **Claim read from the photo:** "100% ATTA" (R-PCT-CLAIM-CONTRADICTION)
- **Evidence:** Front claim "100% ATTA" but the ingredient list declares "Wheat Flour (Atta)" at 58.6%.
- **Photos uploaded on different days** (front 2024-03-23, ingredients 2025-03-22, nutrition 2025-03-22): they may show different editions of the pack.
- **Review:** Correct per the photos. The back declares Wheat Flour (Atta-58.6%) and shows no flour-basis note (checked); the front with 100% ATTA was uploaded a year earlier, so an edition change cannot be ruled out.

### [8906032018810](https://world.openfoodfacts.org/product/8906032018810) · biscuits

- **Claim read from the photo:** "100% आटा" (R-PCT-CLAIM-CONTRADICTION)
- **Evidence:** Front claim "100% आटा" (read as "100% atta") but the ingredient list declares "Wheat Flour (Atta)" at 58.6%.
- **Photos uploaded on different days** (front 2024-03-23, ingredients 2025-03-22, nutrition 2025-03-22): they may show different editions of the pack.
- **Review:** Correct per the photos. The same 100% atta claim printed in Hindi beside the English one; same finding as the English flag, with the same caveat about the photo dates.

### [8901063142534](https://world.openfoodfacts.org/product/8901063142534) · biscuits

- **Claim read from the photo:** "100% ATTA" (R-PCT-CLAIM-CONTRADICTION)
- **Evidence:** Front claim "100% ATTA" but the ingredient list declares "WHEAT FLOUR (ATTA)" at 65.5%.
- **Photos uploaded on different days** (front 2025-10-06, ingredients 2025-08-08, nutrition 2025-07-04): they may show different editions of the pack.
- **Review:** Unconfirmed: the photo shows the claim as "100% ATTA#" and the list does declare wheat flour (atta) at 65.5%, but the # footnote is not in any photo and may say "on flour basis" (seen on a sister pack). The reader dropped the #.

### [8904422705319](https://world.openfoodfacts.org/product/8904422705319) · biscuits

- **Claim read from the photo:** "100% ATTA" (R-PCT-CLAIM-CONTRADICTION)
- **Evidence:** Front claim "100% ATTA" but the ingredient list declares "Wheat flour (Atta)" at 64.8%.
- **Review:** Correct. The front prints 100% ATTA with no footnote mark; the list declares wheat flour (atta) at 64.8% (checked on the photo).

### [8906032018513](https://world.openfoodfacts.org/product/8906032018513) · biscuits

- **Claim read from the photo:** "100% ATTA" (R-PCT-CLAIM-CONTRADICTION)
- **Evidence:** Front claim "100% ATTA" but the ingredient list declares "Wheat Flour (Atta)" at 58.6%.
- **Review:** Correct. The front prints 100% ATTA with no footnote mark; the list declares wheat flour (atta) at 58.6% (checked on the photo).

### [8906171950019](https://world.openfoodfacts.org/product/8906171950019) · chips

- **Claim read from the photo:** "Low Calorie High Protein" (R-NUTRIENT-CLAIM-THRESHOLDS)
- **Evidence:** Claim "Low Calorie High Protein" but the pack's own figures give 500 kcal of energy per 100 g. Schedule I (as substituted w.e.f. 26.10.2021) allows "low energy" only with up to 40 kcal of energy per 100 g.
- **Review:** Correct. The front prints Low Calorie High Protein (checked on the photo) and the table, per 100 g serving, gives 500 kcal, far above the low-energy condition; all three photos are from the same day. The table prints sodium as 510 g, read as 510 mg.

### [8904422705272](https://world.openfoodfacts.org/product/8904422705272) · biscuits

- **Claim read from the photo:** "100% ATTA" (R-PCT-CLAIM-CONTRADICTION)
- **Evidence:** Front claim "100% ATTA" but the ingredient list declares "Wheat flour (Atta)" at 55.5%.
- **Photos uploaded on different days** (front 2024-08-21, ingredients 2025-02-25, nutrition 2025-02-25): they may show different editions of the pack.
- **Review:** Correct. The front prints 100% ATTA with no footnote mark (only "Made from Whole Wheat Atta"); the list declares wheat flour (atta) at 55.5%.

### [8906009075068](https://world.openfoodfacts.org/product/8906009075068) · biscuits

- **Claim read from the photo:** "LOW CAL" (R-NUTRIENT-CLAIM-THRESHOLDS)
- **Evidence:** Claim "LOW CAL" but the pack's own figures give 444 kcal of energy per 100 g. Schedule I (as substituted w.e.f. 26.10.2021) allows "low energy" only with up to 40 kcal of energy per 100 g.
- **Review:** Correct. LOW CAL is printed as a badge on this pack's own benefit strip, above "40% less calories per biscuit" (checked on the photo), and the table gives 444 kcal per 100 g, far above the low-energy condition. A person may still judge whether an icon label is a claim on its own.

### [8906074826640](https://world.openfoodfacts.org/product/8906074826640) · biscuits

- **Claim read from the photo:** "TIME TO GET HEALTHY" (R-HEALTHY-DESCRIPTOR)
- **Evidence:** Claim "TIME TO GET HEALTHY" describes the food as healthy. Regulation 8(3) says foods shall not be described as "healthy" or presented as if the food by itself will impart health.
- **Photos uploaded on different days** (front 2022-08-25, ingredients 2022-07-31, nutrition 2022-08-25): they may show different editions of the pack.
- **Review:** Correct. Printed on the front (checked on the photo); regulation 8(3) bars describing a food as healthy.

### [8906074826640](https://world.openfoodfacts.org/product/8906074826640) · biscuits

- **Claim read from the photo:** "Healthy Food" (R-HEALTHY-DESCRIPTOR)
- **Evidence:** Claim "Healthy Food" describes the food as healthy. Regulation 8(3) says foods shall not be described as "healthy" or presented as if the food by itself will impart health.
- **Photos uploaded on different days** (front 2022-08-25, ingredients 2022-07-31, nutrition 2022-08-25): they may show different editions of the pack.
- **Review:** Correct. Printed in the front tick list (checked on the photo); regulation 8(3) bars describing a food as healthy.

### [8906161390658](https://world.openfoodfacts.org/product/8906161390658) · biscuits

- **Claim read from the photo:** "HIGH FIBER" (R-NUTRIENT-CLAIM-THRESHOLDS)
- **Evidence:** Claim "HIGH FIBER" but the pack's own figures give 5.11 g of fibre per 100 g. Schedule I (as substituted w.e.f. 26.10.2021) allows "high in fibre" only with at least 6 g of fibre per 100 g, or 3 g per 100 kcal.
- **Review:** Correct. The table prints dietary fibre 5.11 g per 100 g (checked on the photo) and 467.2 kcal, so about 1.1 g per 100 kcal: below both the 6 g per 100 g and the 3 g per 100 kcal conditions.

### [7435870713447](https://world.openfoodfacts.org/product/7435870713447) · biscuits

- **Claim read from the photo:** "Tastes like a dessert... but a healthy one!" (R-HEALTHY-DESCRIPTOR)
- **Evidence:** Claim "Tastes like a dessert... but a healthy one!" describes the food as healthy. Regulation 8(3) says foods shall not be described as "healthy" or presented as if the food by itself will impart health.
- **Review:** Correct. Printed on the front (checked in the read); it presents the food as healthy, which regulation 8(3) bars.

### [8906009077314](https://world.openfoodfacts.org/product/8906009077314) · biscuits

- **Claim read from the photo:** "0% CHOLESTEROL" (R-NUTRIENT-CLAIM-THRESHOLDS)
- **Evidence:** Claim "0% CHOLESTEROL" but the pack's own figures give 11.2 g of saturated fat per 100 g and saturated fat gives about 21% of the energy. Schedule I (as substituted w.e.f. 26.10.2021) allows "cholesterol free" only with up to 1.5 g of saturated fat per 100 g and no more than 10% of the energy from saturated fat.
- **Photos uploaded on different days** (front 2018-06-12, nutrition 2018-05-21): they may show different editions of the pack.
- **Review:** Correct. The table prints saturated fat 11.2 g per 100 g and 485 kcal (checked on the photo); a cholesterol-free claim needs at most 1.5 g per 100 g and 10% of energy. Front and table photos are three weeks apart (2018).

### [8906188960131](https://world.openfoodfacts.org/product/8906188960131) · biscuits

- **Claim read from the photo:** "Sugar free" (R-NUTRIENT-CLAIM-THRESHOLDS)
- **Evidence:** Claim "Sugar free" but the pack's own figures give 15.8 g of sugars per 100 g. Schedule I (as substituted w.e.f. 26.10.2021) allows "sugar free" only with up to 0.5 g of sugars per 100 g.
- **Photos uploaded on different days** (front 2025-08-17, ingredients 2025-07-01, nutrition 2025-07-01): they may show different editions of the pack.
- **Review:** Not a real case: the photos are of two different products (see the refused entry).

### [8906153561707](https://world.openfoodfacts.org/product/8906153561707) · dairy_drinks

- **Claim read from the photo:** "HEALTHY" (R-HEALTHY-DESCRIPTOR)
- **Evidence:** Claim "HEALTHY" describes the food as healthy. Regulation 8(3) says foods shall not be described as "healthy" or presented as if the food by itself will impart health.
- **Review:** Correct. STERILISED / NUTRITIOUS / HEALTHY is printed on the front beside the product name (checked on the zoomed photo); regulation 8(3) bars describing a food as healthy.

### [8906084522075](https://world.openfoodfacts.org/product/8906084522075) · dairy_drinks

- **Claim read from the photo:** "LOW CALORIES" (R-NUTRIENT-CLAIM-THRESHOLDS)
- **Evidence:** Claim "LOW CALORIES" but the pack's own figures give 54 kcal of energy per 100 ml. Schedule I (as substituted w.e.f. 26.10.2021) allows "low energy" only with up to 20 kcal of energy per 100 ml.
- **Review:** Correct. Printed on the front; the table prints 54 kcal per 100 ml (checked on the photo, and protein, carbohydrate and fat add up to it), above the 20 kcal per 100 ml low-energy condition for liquids.

### [8906084522075](https://world.openfoodfacts.org/product/8906084522075) · dairy_drinks

- **Claim read from the photo:** "LOW SUGAR" (R-NUTRIENT-CLAIM-THRESHOLDS)
- **Evidence:** Claim "LOW SUGAR" but the pack's own figures give 6.4 g of sugars per 100 ml. Schedule I (as substituted w.e.f. 26.10.2021) allows "low sugars" only with up to 2.5 g of sugars per 100 ml.
- **Review:** Correct. Printed on the front; the table prints total sugar 6.4 g per 100 ml (checked on the photo), above the 2.5 g per 100 ml low-sugars condition for liquids.

### [8901262151931](https://world.openfoodfacts.org/product/8901262151931) · dairy_drinks

- **Claim read from the photo:** "ALL NATURAL" (R-RESTRICTED-DESCRIPTORS)
- **Evidence:** Claim "ALL NATURAL" but the ingredient list has more than one ingredient (Standardized milk and Sugar). Schedule V, item 1(c) says a food made of more than one ingredient shall not be described as "natural"; it may say "made from natural ingredients" if every ingredient qualifies.
- **Review:** Correct. ALL NATURAL is printed under the product name (checked on the photo) and the ingredient list is milk and sugar; Schedule V item 1(c) bars calling a food of more than one ingredient natural.

### [8906059638732](https://world.openfoodfacts.org/product/8906059638732) · dairy_drinks

- **Claim read from the photo:** "source of calcium" (R-NUTRIENT-CLAIM-THRESHOLDS)
- **Evidence:** Claim "source of calcium" but the pack's own figures give 6.67% of the RDA of calcium per 100 ml, from the pack's printed %RDA. Schedule I (as substituted w.e.f. 26.10.2021) allows "source of calcium" only with at least 7.5% of the RDA of calcium per 100 ml.
- **Review:** Correct. The table prints calcium 10% of RDA per 150 ml serving (read twice, same figure), 6.67% per 100 ml; even with rounding (10.5%) it is 7.0%, below the 7.5% per 100 ml source condition for liquids.

### [8904258700465](https://world.openfoodfacts.org/product/8904258700465) · juices

- **Claim read from the photo:** "100% NATURAL" (R-RESTRICTED-DESCRIPTORS)
- **Evidence:** Claim "100% NATURAL" but the ingredient list has more than one ingredient (VALENCIA ORANGE JUICE, CITRUS FIBER and ANTIOXIDANTS [(INS 224), VITAMIN C- INS 300]). Schedule V, item 1(c) says a food made of more than one ingredient shall not be described as "natural"; it may say "made from natural ingredients" if every ingredient qualifies.
- **Photos uploaded on different days** (front 2020-10-26, ingredients 2024-07-31, nutrition 2024-07-31): they may show different editions of the pack.
- **Review:** Unconfirmed. The 2024 ingredient photo lists orange juice 99.8%, citrus fibre and INS 224 (a preservative), which a 100% natural claim cannot meet (Schedule V 1(c)); but the front photo is from 2020, four years older, so it may be another edition. Correct if both are on one pack.

### [8908001658591](https://world.openfoodfacts.org/product/8908001658591) · juices

- **Claim read from the photo:** "HIGH IN VITAMIN C" (R-NUTRIENT-CLAIM-THRESHOLDS)
- **Evidence:** Claim "HIGH IN VITAMIN C" but the pack's own figures give 11% of the RDA of vitamin C per 100 ml, from the pack's printed %RDA. Schedule I (as substituted w.e.f. 26.10.2021) allows "high in vitamin C" only with at least 15% of the RDA of vitamin C per 100 ml.
- **Review:** Correct. The table prints vitamin C 11 mg per 100 ml and 27.5% of RDA per 250 ml serving (checked on the photo; the % column is printed half a row off, but each figure matches its row when worked out), so 11% per 100 ml, below the 15% per 100 ml high-in condition for liquids.

### [8901207004391](https://world.openfoodfacts.org/product/8901207004391) · juices

- **Claim read from the photo:** "RICH IN VITAMIN C" (R-NUTRIENT-CLAIM-THRESHOLDS)
- **Evidence:** Claim "RICH IN VITAMIN C" but the pack's own figures give 13.73% of the RDA of vitamin C per 100 ml, from the pack's printed %RDA. Schedule I (as substituted w.e.f. 26.10.2021) allows "high in vitamin C" only with at least 15% of the RDA of vitamin C per 100 ml.
- **Review:** Correct. The table prints vitamin C 11 mg per 100 ml and 20.6% of RDA per 150 ml serving; the pack states its RDA basis (ICMR 2020, 80 mg), and the two figures agree: 13.7% per 100 ml, below the 15% per 100 ml high-in condition for liquids.

