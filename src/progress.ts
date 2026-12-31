import { CITIES } from './cities';
import type { Save } from './save';

/** Cities open from the start. Each city cleared opens one more. */
export const OPEN_AT_START = 3;

/** How many more cities must be cleared before this one opens. 0 means open. */
export function clearsNeeded(best: Save['best'], index: number): number {
  const city = CITIES[index];
  if (!city) return Infinity;
  if (best[city.id]) return 0;
  const cleared = CITIES.filter((c) => best[c.id]).length;
  return Math.max(0, index - OPEN_AT_START + 1 - cleared);
}

/** The first open city still to be cleared, or the first city once all are. */
export function nextCity(best: Save['best']): number {
  return Math.max(0, CITIES.findIndex((c, i) => !best[c.id] && clearsNeeded(best, i) === 0));
}
