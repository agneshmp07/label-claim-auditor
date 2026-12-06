import { describe, expect, it } from 'vitest';
import { hourlyLimiter } from '../src/http';

describe('hourlyLimiter', () => {
  it('allows up to the limit per visitor in an hour, then refuses until an hour has passed', () => {
    let t = 0;
    const allow = hourlyLimiter(2, () => t);
    expect([allow('a'), allow('a'), allow('a')]).toEqual([true, true, false]);
    expect(allow('b')).toBe(true); // other visitors are counted apart
    t = 3_600_001;
    expect(allow('a')).toBe(true);
  });
});
