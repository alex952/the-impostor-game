import { RATE_LIMIT_DEFAULT_RPM } from '@impostor/shared';

export interface TokenBucketOptions {
  /** Maximum tokens the bucket can hold. Also the burst size. */
  capacity: number;
  /** Tokens added per millisecond. A full minute window equals capacity / 60_000. */
  refillPerMs: number;
  /** Injectable clock for deterministic tests. Defaults to {@link Date.now}. */
  now?: () => number;
}

interface BucketState {
  tokens: number;
  /** Wall-clock ms when {@link tokens} was last reconciled. */
  lastRefill: number;
}

/** Refill rate (tokens per ms) for the default 10-per-minute create-session bucket. */
export const DEFAULT_REFILL_PER_MS = RATE_LIMIT_DEFAULT_RPM / 60_000;

/**
 * In-memory per-key token bucket. Each `tryTake(key)` first reconciles the
 * bucket by adding `elapsed * refillPerMs` tokens (capped at `capacity`) and
 * then consumes one if any remain. State is held per-instance, so a single
 * bucket can serve many keys (typically one IP each).
 *
 * The clock is injectable so tests can step time without `setTimeout`.
 */
export class TokenBucket {
  private readonly capacity: number;
  private readonly refillPerMs: number;
  private readonly now: () => number;
  private readonly buckets = new Map<string, BucketState>();

  constructor(options: TokenBucketOptions) {
    if (options.capacity <= 0) {
      throw new Error('TokenBucket capacity must be > 0');
    }
    if (options.refillPerMs < 0) {
      throw new Error('TokenBucket refillPerMs must be >= 0');
    }
    this.capacity = options.capacity;
    this.refillPerMs = options.refillPerMs;
    this.now = options.now ?? Date.now;
  }

  /** Attempt to consume one token for `key`. Returns true on success. */
  tryTake(key: string): boolean {
    const state = this.reconcile(key);
    if (state.tokens >= 1) {
      state.tokens -= 1;
      return true;
    }
    return false;
  }

  /**
   * Seconds the caller should wait before the bucket has at least one token
   * for `key`. Returns 0 when a token is already available. When the bucket
   * is empty and refill is zero, returns {@link Number.POSITIVE_INFINITY}.
   */
  retryAfterSeconds(key: string): number {
    const state = this.reconcile(key);
    if (state.tokens >= 1) {
      return 0;
    }
    if (this.refillPerMs === 0) {
      return Number.POSITIVE_INFINITY;
    }
    const needed = 1 - state.tokens;
    const ms = needed / this.refillPerMs;
    return Math.max(1, Math.ceil(ms / 1000));
  }

  private reconcile(key: string): BucketState {
    const nowMs = this.now();
    const existing = this.buckets.get(key);
    if (!existing) {
      const fresh: BucketState = { tokens: this.capacity, lastRefill: nowMs };
      this.buckets.set(key, fresh);
      return fresh;
    }
    const elapsed = Math.max(0, nowMs - existing.lastRefill);
    if (elapsed > 0 && this.refillPerMs > 0) {
      const added = elapsed * this.refillPerMs;
      existing.tokens = Math.min(this.capacity, existing.tokens + added);
    }
    existing.lastRefill = nowMs;
    return existing;
  }
}

/**
 * Construct the default per-IP bucket used by `POST /sessions`: capacity equal
 * to {@link RATE_LIMIT_DEFAULT_RPM} with a refill rate that returns the bucket
 * to full once per minute.
 */
export function createDefaultSessionBucket(now?: () => number): TokenBucket {
  return new TokenBucket({
    capacity: RATE_LIMIT_DEFAULT_RPM,
    refillPerMs: DEFAULT_REFILL_PER_MS,
    now
  });
}
