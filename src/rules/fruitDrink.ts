// A pack that calls itself a fruit drink must contain the fruit juice the standard requires (FSSAI 2.3.10 / 2.3.30).
import type { ExtractedPack } from '../schema.js';
import { CONCENTRATE, percentVerdict, type Rule } from './engine.js';
import type { Results } from './nutrientClaims.js';

// The pack's own name for itself: "fruit drink", "ready to serve", or a fruit then "drink" ("Mango Drink").
// Not "carbonated beverage with fruit juice" (another product name, 2.3.30 3A), nectars (2.3.9, other minimums),
// or "mango flavoured drink" (a flavoured drink, which needs no juice).
const FRUITS = String.raw`fruits?|mango|apple|orange|guava|litchi|lychee|pineapple|grapes?|pomegranate|anar|cranberry|peach|pear|strawberry|banana|jamun|kokum|aam\s+panna|lime|lemon|nimbu|mosambi|watermelon|kiwi|berry|plum|apricot`;
const FRUIT_DRINK_NAME = new RegExp(String.raw`\b(?:${FRUITS})(?:\s+juice)?\s+(?:drinks?|beverages?)\b|\bready[\s-]to[\s-]serve\b|\bRTS\b`, 'i');
const FLAVOURED = /flavou?r(?:ed)?\b/i;
/** Ingredients that count as fruit content: juice, pulp or puree. */
const FRUIT_PART = /\bjuices?\b|\bpulps?\b|\bpur[eé]es?\b/i;
// "Apple juice (15.3%) (reconstituted from apple juice concentrate)": the figure is the juice once water is added back.
const RECONSTITUTED = /reconstitut|\bfrom\s+(?:[\w-]+\s+){0,4}concentrat/i;
// Juices that are not fruit, so they do not count towards fruit content (a real pack listed "Aloe vera Pulp & Juice").
const NOT_FRUIT = /aloe|sugar\s*cane|ginger|carrot|beet|cucumber|spinach|wheat\s*grass|karela|bitter\s+gourd|lauki|bottle\s+gourd|tomato|vegetable/i;
const LIME_LEMON = /\b(?:lime|lemon|nimbu)\b/i;
const CARBONATED = /carbonat|\bsoda\b|sparkling/i;

export function fruitDrinkResults(pack: ExtractedPack, rule: Rule): Results {
  const out: Results = { flags: [], notSettled: [], passed: [] };
  // Printed claim text only, not the product name: a typed Open Food Facts record has only a name, and a real one
  // ("Paper Boat Apple Drink", "Apple puree 4.7%") dropped the word "concentrate" the photo shows.
  const named = pack.claims.map((c) => c.text).find((t) => FRUIT_DRINK_NAME.test(t) && !FLAVOURED.test(t));
  if (!named) return out;
  const fruit = pack.ingredients.filter((i) => FRUIT_PART.test(i.name) && !NOT_FRUIT.test(i.name));
  const unsettled = (why: string) => out.notSettled.push({ ruleId: rule.id, claimText: named, evidence: why });
  if (!fruit.length) {
    unsettled(`The pack calls itself "${named}", but no fruit juice or pulp was read in its ingredient list, so its fruit content cannot be checked.`);
    return out;
  }
  const undeclared = fruit.find((i) => i.declaredPercent === null);
  if (undeclared) {
    unsettled(`The pack calls itself "${named}", but "${undeclared.name}" has no percentage printed, so its fruit content cannot be added up.`);
    return out;
  }
  const concentrate = fruit.find((i) => CONCENTRATE.test(i.name) && !RECONSTITUTED.test(i.name));
  if (concentrate) {
    unsettled(`"${concentrate.name}" is declared at ${concentrate.declaredPercent}%, but that is the concentrate before water is added back, so the drink's juice content cannot be worked out from the label.`);
    return out;
  }
  const total = Math.round(fruit.reduce((s, i) => s + i.declaredPercent!, 0) * 1000) / 1000;
  const lime = fruit.some((i) => LIME_LEMON.test(i.name));
  // 2.3.10(2)(ii) and 2.3.30(2)(ii): not less than 5% for lime or lemon, 10% for other fruit.
  const minimum = lime ? 5 : 10;
  const listed = fruit.map((i) => `"${i.name}" ${i.declaredPercent}%`).join(', ');
  const verdict = percentVerdict(total, minimum);
  if (verdict === 'supported') {
    out.passed.push({ ruleId: rule.id, claimText: named, evidence: `Fruit content ${total}% (${listed}), at least the ${minimum}% a ${lime ? 'lime or lemon ' : ''}fruit drink needs.` });
  } else if (verdict === 'within_rounding') {
    unsettled(`Fruit content ${total}% (${listed}) is within rounding of the ${minimum}% minimum, so the label neither meets nor misses it.`);
  } else if (CARBONATED.test([named, ...pack.ingredients.map((i) => i.name)].join(' ')) && total >= minimum / 2) {
    // 2.3.30 3A: a fizzy drink with 5-10% juice (2.5-5% lime or lemon) is allowed under another name. Which name the pack really uses needs a person.
    unsettled(`Fruit content ${total}% (${listed}) is below ${minimum}%. A carbonated drink with that much juice is allowed if it is called "carbonated beverage with fruit juice"; check what name the pack uses.`);
  } else {
    out.flags.push({
      ruleId: rule.id,
      claimText: named,
      evidence: `The pack calls itself "${named}", but its ingredient list declares ${total}% fruit content (${listed}). A ${lime ? 'lime or lemon ' : ''}fruit drink must contain at least ${minimum}%.`,
      clause: rule.clause,
      clauseVerified: rule.clauseVerified,
      sourceUrl: rule.sourceUrl,
      against: 'ingredients',
    });
  }
  return out;
}
