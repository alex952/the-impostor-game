import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ENABLED_CATEGORIES,
  DEFAULT_LOCALE,
  SHORT_CODE_CHARSET,
  SHORT_CODE_LENGTH
} from '@impostor/shared';
import { ShortCodeCollisionError, SessionStore } from './session-store.js';

const NOW = 1_700_000_000_000;

describe('SessionStore', () => {
  it('creates a session in lobby phase with the host as the sole player', () => {
    const store = new SessionStore();
    const { session, hostToken } = store.create('Alex', NOW);

    expect(session.phase).toBe('lobby');
    expect(session.players).toHaveLength(1);
    expect(session.players[0]?.name).toBe('Alex');
    expect(session.hostPlayerId).toBe(session.players[0]?.id);
    expect(session.scores[session.hostPlayerId]).toBe(0);
    expect(session.code).toHaveLength(SHORT_CODE_LENGTH);
    expect([...session.code].every((c) => SHORT_CODE_CHARSET.includes(c))).toBe(true);
    expect(hostToken).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(hostToken.length).toBeGreaterThanOrEqual(32);
  });

  it('defaults language to DEFAULT_LOCALE when not specified', () => {
    const store = new SessionStore();
    const { session } = store.create('Alex', NOW);
    expect(session.language).toBe(DEFAULT_LOCALE);
  });

  it('stores the language provided at creation time', () => {
    const store = new SessionStore();
    const { session } = store.create('Alex', NOW, 'es-ES');
    expect(session.language).toBe('es-ES');
  });

  it('defaults enabledCategories to DEFAULT_ENABLED_CATEGORIES when not specified', () => {
    const store = new SessionStore();
    const { session } = store.create('Alex', NOW);
    expect(session.enabledCategories).toEqual([...DEFAULT_ENABLED_CATEGORIES]);
  });

  it('stores the enabledCategories provided at creation time', () => {
    const store = new SessionStore();
    const { session } = store.create('Alex', NOW, DEFAULT_LOCALE, ['food', 'adult']);
    expect(session.enabledCategories).toEqual(['food', 'adult']);
  });

  it('clones enabledCategories so caller mutations do not leak into the session', () => {
    const store = new SessionStore();
    const input: ('food' | 'travel')[] = ['food'];
    const { session } = store.create('Alex', NOW, DEFAULT_LOCALE, input);
    input.push('travel');
    expect(session.enabledCategories).toEqual(['food']);
  });

  it('rejects an empty enabledCategories array', () => {
    const store = new SessionStore();
    expect(() => store.create('Alex', NOW, DEFAULT_LOCALE, [])).toThrow(
      /enabledCategories must contain at least one category/
    );
  });

  it('produces unique codes across many sessions', () => {
    const store = new SessionStore();
    const codes = new Set<string>();
    for (let i = 0; i < 50; i += 1) {
      const { session } = store.create(`Player ${i}`, NOW + i);
      codes.add(session.code);
    }
    expect(codes.size).toBe(50);
    expect(store.count()).toBe(50);
  });

  it('retries when the first generated codes collide', () => {
    const sequence = ['AAAAAA', 'AAAAAA', 'AAAAAA', 'BBBBBB'];
    let i = 0;
    const store = new SessionStore({
      generateCode: () => {
        const next = sequence[i] ?? 'CCCCCC';
        i += 1;
        return next;
      }
    });
    const first = store.create('A', NOW);
    expect(first.session.code).toBe('AAAAAA');
    const second = store.create('B', NOW);
    expect(second.session.code).toBe('BBBBBB');
    expect(i).toBe(4);
  });

  it('throws when collisions exceed the retry budget', () => {
    const store = new SessionStore({ generateCode: () => 'ZZZZZZ' });
    store.create('A', NOW);
    expect(() => store.create('B', NOW)).toThrow(ShortCodeCollisionError);
  });

  it('get returns the stored session and undefined for unknown codes', () => {
    const store = new SessionStore();
    const { session } = store.create('Alex', NOW);
    expect(store.get(session.code)).toBe(session);
    expect(store.get('ZZZZZZ')).toBeUndefined();
  });

  it('delete removes the session and reports whether it was present', () => {
    const store = new SessionStore();
    const { session } = store.create('Alex', NOW);
    expect(store.delete(session.code)).toBe(true);
    expect(store.delete(session.code)).toBe(false);
    expect(store.get(session.code)).toBeUndefined();
    expect(store.count()).toBe(0);
  });

  it('forEach iterates every stored session', () => {
    const store = new SessionStore();
    const a = store.create('A', NOW).session;
    const b = store.create('B', NOW).session;
    const c = store.create('C', NOW).session;

    const seen: string[] = [];
    store.forEach((s) => seen.push(s.code));
    expect(seen).toHaveLength(3);
    expect(seen).toContain(a.code);
    expect(seen).toContain(b.code);
    expect(seen).toContain(c.code);
  });

  it('count reflects creates and deletes', () => {
    const store = new SessionStore();
    expect(store.count()).toBe(0);
    const a = store.create('A', NOW).session;
    store.create('B', NOW);
    expect(store.count()).toBe(2);
    store.delete(a.code);
    expect(store.count()).toBe(1);
  });

  it('exposes the host token via getPlayerToken', () => {
    const store = new SessionStore();
    const { session, hostToken } = store.create('Alex', NOW);
    expect(store.getPlayerToken(session.code, session.hostPlayerId)).toBe(hostToken);
    expect(store.getPlayerToken(session.code, 'unknown')).toBeUndefined();
  });

  it('set replaces the stored session for a code', () => {
    const store = new SessionStore();
    const { session } = store.create('Alex', NOW);
    const next: typeof session = { ...session, phase: 'answering' };
    store.set(session.code, next);
    expect(store.get(session.code)).toBe(next);
  });
});
