import { describe, expect, it } from 'vitest';
import { evaluateAll } from '../src/rules/engine';
import type { ExtractedPack } from '../src/schema';

const drink = (name: string, ingredients: [string, number | null][]): ExtractedPack => ({
  productName: 'Acme Apple', category: 'juices', claims: [{ text: name, location: 'front' }],
  ingredients: ingredients.map(([n, p], order) => ({ name: n, declaredPercent: p, order })),
  nutrition: null, ocrConfidence: 1,
} as unknown as ExtractedPack);

const run = (p: ExtractedPack) => {
  const r = evaluateAll(p);
  const pick = <T extends { ruleId: string }>(list: T[]) => list.filter((x) => x.ruleId === 'R-FRUIT-DRINK-CONTENT');
  return { flags: pick(r.flags), notSettled: pick(r.notSettled), passed: pick(r.passed) };
};

describe('fruit drink fruit content (FSSAI 2.3.10 / 2.3.30)', () => {
  it('passes a drink with enough reconstituted juice (a real pack: 15.3%)', () => {
    const r = run(drink('Apple Fruit Drink', [['Water', null], ['Sugar', null], ['Apple juice (reconstituted from apple juice concentrate)', 15.3]]));
    expect(r.passed.length).toBe(1);
    expect(r.flags).toEqual([]);
  });

  it('flags a fruit drink declaring less than 10% fruit', () => {
    const r = run(drink('Mango Fruit Drink', [['Water', null], ['Sugar', null], ['Mango pulp', 6]]));
    expect(r.flags.length).toBe(1);
    expect(r.flags[0]!.evidence).toContain('6%');
  });

  it('flags 9.6%: below 10% even after rounding', () => {
    expect(run(drink('Fruit drink', [['Water', null], ['Orange juice', 9.6]])).flags.length).toBe(1);
  });

  it('counts juice "from concentrate" as juice, and leaves out aloe vera', () => {
    expect(run(drink('Fruit drink', [['Water', null], ['Orange Juice from Orange Juice Concentrate', 25]])).passed.length).toBe(1);
    expect(run(drink('Ready to serve drink', [['Water', null], ['Aloe vera pulp & juice', 12], ['Guava pulp', 6]])).flags.length).toBe(1);
  });

  it('adds up several fruits', () => {
    expect(run(drink('Mixed fruit beverage', [['Water', null], ['Apple juice', 6], ['Grape juice', 5]])).passed.length).toBe(1);
  });

  it('uses the 5% minimum for lime or lemon', () => {
    expect(run(drink('Ready to serve lemon beverage', [['Water', null], ['Lemon juice', 5.5]])).passed.length).toBe(1);
    expect(run(drink('Ready to serve lemon beverage', [['Water', null], ['Lemon juice', 3]])).flags.length).toBe(1);
  });

  it('never flags a concentrate figure, or a missing figure', () => {
    expect(run(drink('Fruit drink', [['Water', null], ['Orange juice concentrate', 3]])).notSettled.length).toBe(1);
    expect(run(drink('Fruit drink', [['Water', null], ['Orange juice', null]])).notSettled.length).toBe(1);
    expect(run(drink('Fruit drink', [['Water', null], ['Sugar', null]])).notSettled.length).toBe(1);
  });

  it('reports, not flags, a fizzy drink with 5-10% juice (it may use the allowed name)', () => {
    const r = run(drink('Fruit drink', [['Carbonated water', null], ['Apple juice', 7]]));
    expect(r.flags).toEqual([]);
    expect(r.notSettled.length).toBe(1);
  });

  it('reads "Mango Drink" and "ready to serve mango drink" as fruit drinks, but not flavoured or milk drinks', () => {
    expect(run(drink('Mango Drink', [['Water', null], ['Mango pulp', 6]])).flags.length).toBe(1);
    expect(run(drink('Ready to serve mango drink', [['Water', null], ['Mango pulp', 19.6]])).passed.length).toBe(1);
    expect(run(drink('Mango flavoured drink', [['Water', null], ['Mango pulp', 6]])).flags).toEqual([]);
    expect(run(drink('Mango milk drink', [['Milk', null], ['Mango pulp', 6]])).flags).toEqual([]);
  });

  it('does not count a sugarcane juice drink\'s own juice as added sugar (a real record: 99%)', () => {
    const p = drink('No added sugar', [['Sugarcane Juice', 99], ['Lemon juice', 1], ['Salt', null]]);
    const r = evaluateAll(p);
    expect(r.flags.filter((f) => f.ruleId === 'R-NO-ADDED-SUGAR')).toEqual([]);
    expect(r.notSettled.some((n) => n.ruleId === 'R-NO-ADDED-SUGAR' && n.evidence.includes('the food itself'))).toBe(true);
    // Added at a small share, it is still added sugar.
    expect(evaluateAll(drink('No added sugar', [['Water', null], ['Sugarcane juice', 8]])).flags.some((f) => f.ruleId === 'R-NO-ADDED-SUGAR')).toBe(true);
  });

  it('ignores packs that do not call themselves a fruit drink', () => {
    const r = run(drink('Refreshing', [['Water', null], ['Mango pulp', 6]]));
    expect([...r.flags, ...r.notSettled, ...r.passed]).toEqual([]);
    // A product name alone (all a typed record has) is not enough.
    const named = { ...drink('Refreshing', [['Water', null], ['Apple puree', 4.7]]), productName: 'Acme Apple Drink' } as ExtractedPack;
    expect(run(named).flags).toEqual([]);
  });
});
