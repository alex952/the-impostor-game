/**
 * Tiny RNG helpers used by the round-runner. The `rng` parameter is injectable
 * so tests can drive deterministic outcomes; production callers omit it and
 * fall back to `Math.random`.
 */

export type Rng = () => number;

const defaultRng: Rng = Math.random;

/** Returns a uniformly random index in `[0, length)`. Throws when `length <= 0`. */
export function pickRandomIndex(length: number, rng: Rng = defaultRng): number {
  if (!Number.isFinite(length) || length <= 0) {
    throw new RangeError(`pickRandomIndex requires a positive length, got ${length}`);
  }
  return Math.floor(rng() * length);
}

/** Returns a uniformly random element from `items`. Throws when `items` is empty. */
export function pickRandom<T>(items: readonly T[], rng: Rng = defaultRng): T {
  if (items.length === 0) {
    throw new RangeError('pickRandom requires a non-empty array');
  }
  const index = pickRandomIndex(items.length, rng);
  const value = items[index];
  if (value === undefined) {
    throw new Error('pickRandom produced an out-of-range index');
  }
  return value;
}
