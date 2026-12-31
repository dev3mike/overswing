export interface Save {
  best: Record<string, { stars: number; time: number }>;
  muted: boolean;
  metric: boolean;
  comfort: boolean;
}

const KEY = 'overswing';

export function load(): Save {
  const fresh: Save = {
    best: {},
    muted: false,
    metric: navigator.language !== 'en-US',
    comfort: matchMedia('(prefers-reduced-motion: reduce)').matches,
  };
  try {
    return { ...fresh, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    // Storage can be blocked, for example in private windows. The game works without it.
    return fresh;
  }
}

export function store(save: Save): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // See load().
  }
}
