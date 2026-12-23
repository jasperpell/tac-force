export function newRunSeed(): number {
  return Math.floor(Math.random() * 0x100000000);
}

export function formatRunCode(seed: number): string {
  const hex = (seed >>> 0).toString(16).padStart(8, '0').toUpperCase();
  return hex.slice(0, 4) + '-' + hex.slice(4);
}

export function parseRunCode(input: string | null): number | null {
  const code = input?.trim();
  if (!code || !/^[0-9a-f]{4}-?[0-9a-f]{4}$/i.test(code)) return null;
  return Number.parseInt(code.replace('-', ''), 16);
}

export function runLink(location: string, seed: number): string {
  const url = new URL(location);
  url.search = '';
  url.hash = '';
  url.searchParams.set('run', formatRunCode(seed));
  return url.toString();
}

// Independent Mulberry32 streams keep map generation, loot and guard patrols
// reproducible regardless of frame rate or randomness used for cosmetic effects.
export function floorRandom(seed: number, floor: number, stream = 0): () => number {
  let state = seed ^ Math.imul(floor, 0x9e3779b1) ^ Math.imul(stream, 0x85ebca6b);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let x = Math.imul(state ^ (state >>> 15), 1 | state);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 0x100000000;
  };
}
