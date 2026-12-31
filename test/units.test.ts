import { describe, expect, it } from 'vitest';
import { formatHeight, formatSpeed, heightParts } from '../src/units';

describe('units', () => {
  it('shows heights in metres or feet', () => {
    expect(formatHeight(443.2, true)).toBe('443 m');
    expect(formatHeight(443.2, false)).toBe('1,454 ft');
    expect(heightParts(1656, true)).toEqual(['1,656', 'm']);
  });

  it('shows speeds in kilometres or miles an hour', () => {
    expect(formatSpeed(100, true)).toBe('360 km/h');
    expect(formatSpeed(100, false)).toBe('224 mph');
  });
});
