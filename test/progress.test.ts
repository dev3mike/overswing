import { describe, expect, it } from 'vitest';
import { CITIES } from '../src/cities';
import { clearsNeeded, nextCity } from '../src/progress';

const done = { stars: 1, time: 50 };
const open = (best: Record<string, typeof done>) => CITIES.filter((_, i) => clearsNeeded(best, i) === 0).map((c) => c.id);

describe('progress', () => {
  it('starts with New York, Stockholm and Gothenburg open', () => {
    expect(open({})).toEqual(['new-york', 'stockholm', 'gothenburg']);
    expect(nextCity({})).toBe(0);
  });

  it('opens one more for each city cleared, up to all of them, in any order', () => {
    const best: Record<string, typeof done> = {};
    for (let i = 0; i < CITIES.length; i++) {
      const choices = open(best).filter((id) => !best[id]);
      expect(choices.length).toBeGreaterThan(0);
      best[choices.at(-1)!] = done;
      expect(open(best).length).toBe(Math.min(CITIES.length, 4 + i));
    }
    expect(nextCity(best)).toBe(0);
  });

  it('keeps a cleared city open in saves from before there were more cities', () => {
    expect(open({ dubai: done })).toContain('dubai');
  });

  it('gives every city its own id, and timing no easier than the one before', () => {
    expect(new Set(CITIES.map((c) => c.id)).size).toBe(CITIES.length);
    CITIES.slice(1).forEach((c, i) => expect(c.difficulty.perfect).toBeLessThanOrEqual(CITIES[i]!.difficulty.perfect));
  });
});
