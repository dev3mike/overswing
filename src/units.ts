const FEET = 3.28084;
const KMH = 3.6;
const MPH = 2.23694;

const whole = (n: number) => Math.round(n).toLocaleString('en-US');

/** A height in metres as the player reads it, split so the unit can be set smaller. */
export function heightParts(metres: number, metric: boolean): [value: string, unit: string] {
  return metric ? [whole(metres), 'm'] : [whole(metres * FEET), 'ft'];
}

export function formatHeight(metres: number, metric: boolean): string {
  return heightParts(metres, metric).join(' ');
}

/** From metres per second. */
export function formatSpeed(speed: number, metric: boolean): string {
  return metric ? `${whole(speed * KMH)} km/h` : `${whole(speed * MPH)} mph`;
}
