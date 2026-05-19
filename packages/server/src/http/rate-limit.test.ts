import { describe, expect, it } from 'vitest';
import { RATE_LIMIT_DEFAULT_RPM } from '@impostor/shared';
import { DEFAULT_REFILL_PER_MS, TokenBucket, createDefaultSessionBucket } from './rate-limit.js';

interface FakeClock {
  now: () => number;
  advance: (ms: number) => void;
  set: (ms: number) => void;
}

function fakeClock(initialMs = 1_700_000_000_000): FakeClock {
  let t = initialMs;
  return {
    now: () => t,
    advance: (ms) => {
      t += ms;
    },
    set: (ms) => {
      t = ms;
    }
  };
}

describe('TokenBucket', () => {
  it('allows the first `capacity` calls then refuses the next', () => {
    const clock = fakeClock();
    const bucket = new TokenBucket({ capacity: 10, refillPerMs: 0, now: clock.now });

    for (let i = 0; i < 10; i += 1) {
      expect(bucket.tryTake('ip-a')).toBe(true);
    }
    expect(bucket.tryTake('ip-a')).toBe(false);
  });

  it('refills proportionally to elapsed time', () => {
    const clock = fakeClock();
    const bucket = new TokenBucket({
      capacity: 10,
      refillPerMs: 10 / 60_000,
      now: clock.now
    });

    for (let i = 0; i < 10; i += 1) {
      expect(bucket.tryTake('k')).toBe(true);
    }
    expect(bucket.tryTake('k')).toBe(false);

    clock.advance(30_000);
    let consumed = 0;
    while (bucket.tryTake('k')) {
      consumed += 1;
    }
    expect(consumed).toBe(5);
  });

  it('refills to full when more than a full window has elapsed', () => {
    const clock = fakeClock();
    const bucket = new TokenBucket({
      capacity: 10,
      refillPerMs: 10 / 60_000,
      now: clock.now
    });

    for (let i = 0; i < 10; i += 1) {
      expect(bucket.tryTake('k')).toBe(true);
    }
    expect(bucket.tryTake('k')).toBe(false);

    clock.advance(60_000);
    let consumed = 0;
    while (bucket.tryTake('k')) {
      consumed += 1;
    }
    expect(consumed).toBe(10);
  });

  it('clamps refill at capacity for very large elapsed times', () => {
    const clock = fakeClock();
    const bucket = new TokenBucket({
      capacity: 10,
      refillPerMs: 10 / 60_000,
      now: clock.now
    });

    bucket.tryTake('k');
    clock.advance(60 * 60 * 1000);

    let consumed = 0;
    while (bucket.tryTake('k')) {
      consumed += 1;
    }
    expect(consumed).toBe(10);
  });

  it('tracks buckets independently per key', () => {
    const clock = fakeClock();
    const bucket = new TokenBucket({ capacity: 3, refillPerMs: 0, now: clock.now });

    for (let i = 0; i < 3; i += 1) {
      expect(bucket.tryTake('a')).toBe(true);
    }
    expect(bucket.tryTake('a')).toBe(false);

    for (let i = 0; i < 3; i += 1) {
      expect(bucket.tryTake('b')).toBe(true);
    }
    expect(bucket.tryTake('b')).toBe(false);
  });

  it('reports retryAfterSeconds as 0 when tokens are available', () => {
    const clock = fakeClock();
    const bucket = new TokenBucket({
      capacity: 10,
      refillPerMs: 10 / 60_000,
      now: clock.now
    });

    expect(bucket.retryAfterSeconds('fresh')).toBe(0);

    bucket.tryTake('used');
    expect(bucket.retryAfterSeconds('used')).toBe(0);
  });

  it('reports a positive integer retryAfterSeconds when the bucket is empty', () => {
    const clock = fakeClock();
    const bucket = new TokenBucket({
      capacity: 10,
      refillPerMs: 10 / 60_000,
      now: clock.now
    });

    for (let i = 0; i < 10; i += 1) {
      bucket.tryTake('k');
    }
    const retry = bucket.retryAfterSeconds('k');
    expect(Number.isInteger(retry)).toBe(true);
    expect(retry).toBeGreaterThan(0);
    expect(retry).toBeLessThanOrEqual(6);
  });

  it('reports +Infinity retryAfterSeconds when the bucket is empty and refill is 0', () => {
    const clock = fakeClock();
    const bucket = new TokenBucket({ capacity: 2, refillPerMs: 0, now: clock.now });

    bucket.tryTake('k');
    bucket.tryTake('k');
    expect(bucket.retryAfterSeconds('k')).toBe(Number.POSITIVE_INFINITY);
  });

  it('handles capacity 1', () => {
    const clock = fakeClock();
    const bucket = new TokenBucket({
      capacity: 1,
      refillPerMs: 1 / 1_000,
      now: clock.now
    });

    expect(bucket.tryTake('k')).toBe(true);
    expect(bucket.tryTake('k')).toBe(false);
    expect(bucket.retryAfterSeconds('k')).toBeGreaterThan(0);

    clock.advance(1_000);
    expect(bucket.tryTake('k')).toBe(true);
    expect(bucket.tryTake('k')).toBe(false);
  });

  it('never refills when refillPerMs is 0', () => {
    const clock = fakeClock();
    const bucket = new TokenBucket({ capacity: 2, refillPerMs: 0, now: clock.now });

    expect(bucket.tryTake('k')).toBe(true);
    expect(bucket.tryTake('k')).toBe(true);
    expect(bucket.tryTake('k')).toBe(false);

    clock.advance(60 * 60 * 1000);
    expect(bucket.tryTake('k')).toBe(false);
  });

  it('rejects non-positive capacity', () => {
    expect(() => new TokenBucket({ capacity: 0, refillPerMs: 1 })).toThrow();
    expect(() => new TokenBucket({ capacity: -1, refillPerMs: 1 })).toThrow();
  });

  it('rejects negative refillPerMs', () => {
    expect(() => new TokenBucket({ capacity: 1, refillPerMs: -1 })).toThrow();
  });
});

describe('createDefaultSessionBucket', () => {
  it('uses capacity equal to RATE_LIMIT_DEFAULT_RPM', () => {
    const clock = fakeClock();
    const bucket = createDefaultSessionBucket(clock.now);

    for (let i = 0; i < RATE_LIMIT_DEFAULT_RPM; i += 1) {
      expect(bucket.tryTake('ip')).toBe(true);
    }
    expect(bucket.tryTake('ip')).toBe(false);
  });

  it('refills fully after one minute', () => {
    const clock = fakeClock();
    const bucket = createDefaultSessionBucket(clock.now);

    for (let i = 0; i < RATE_LIMIT_DEFAULT_RPM; i += 1) {
      bucket.tryTake('ip');
    }
    expect(bucket.tryTake('ip')).toBe(false);

    clock.advance(60_000);

    for (let i = 0; i < RATE_LIMIT_DEFAULT_RPM; i += 1) {
      expect(bucket.tryTake('ip')).toBe(true);
    }
    expect(bucket.tryTake('ip')).toBe(false);
  });

  it('exposes the documented refill rate constant', () => {
    expect(DEFAULT_REFILL_PER_MS).toBeCloseTo(RATE_LIMIT_DEFAULT_RPM / 60_000);
  });
});
