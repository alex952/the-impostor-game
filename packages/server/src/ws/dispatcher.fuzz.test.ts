import { describe, expect, it, vi } from 'vitest';
import type { WebSocket } from 'ws';
import type { ServerMessage } from '@impostor/shared';
import { WS_FRAME_MAX_BYTES } from '@impostor/shared';
import { SessionStore } from '../state/session-store.js';
import { ConnectionRegistry } from '../state/connection-registry.js';
import { Dispatcher } from './dispatcher.js';
import type { Broadcaster } from './server.js';

/**
 * Fuzz tests for S-071. The dispatcher must never throw on malformed input
 * and every rejection must produce a structured `error` reply on the socket.
 * The PRNG is a seeded LCG so failures are reproducible without depending on
 * `Math.random()`.
 */

const NOW = 1_700_000_000_000;

interface FuzzHarness {
  dispatcher: Dispatcher;
  ws: WebSocket;
  send: ReturnType<typeof vi.fn<[string], void>>;
  sessionCode: string;
  hostId: string;
}

function makeHarness(): FuzzHarness {
  const store = new SessionStore();
  const registry = new ConnectionRegistry();
  const broadcaster: Broadcaster = { broadcast: vi.fn() };
  const send = vi.fn<[string], void>();
  const ws = { send } as unknown as WebSocket;
  const { session } = store.create('Host', NOW);
  const dispatcher = new Dispatcher({
    store,
    registry,
    broadcaster,
    handlers: {},
    now: () => NOW
  });
  return {
    dispatcher,
    ws,
    send,
    sessionCode: session.code,
    hostId: session.hostPlayerId
  };
}

/**
 * Seeded linear-congruential generator. Numerical Recipes constants.
 * Returns floats in [0, 1) and integers in a given range.
 */
function makePrng(seed: number): {
  next: () => number;
  int: (max: number) => number;
  bytes: (length: number) => string;
} {
  let state = seed >>> 0;
  const next = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  const int = (max: number): number => Math.floor(next() * max);
  const bytes = (length: number): string => {
    let out = '';
    for (let i = 0; i < length; i += 1) {
      out += String.fromCharCode(int(256));
    }
    return out;
  };
  return { next, int, bytes };
}

/**
 * Assert the invariants for any frame we send to the dispatcher: no exception
 * bubbles out, and the socket either received nothing or one or more
 * `error`-typed JSON frames.
 */
async function fuzzOne(h: FuzzHarness, frame: string): Promise<void> {
  h.send.mockClear();
  let threw: unknown;
  try {
    await h.dispatcher.handleFrame({ code: h.sessionCode, playerId: h.hostId, ws: h.ws }, frame);
  } catch (err) {
    threw = err;
  }
  expect(threw, 'dispatcher must not throw').toBeUndefined();
  for (const call of h.send.mock.calls) {
    const replyFrame = call[0];
    expect(typeof replyFrame).toBe('string');
    const parsed = JSON.parse(replyFrame) as ServerMessage;
    expect(parsed.type).toBe('error');
    if (parsed.type === 'error') {
      expect(typeof parsed.payload.code).toBe('string');
      expect(typeof parsed.payload.message).toBe('string');
    }
  }
}

describe('Dispatcher fuzz: random binary garbage', () => {
  it('survives short random byte strings', async () => {
    const h = makeHarness();
    const prng = makePrng(0xdeadbeef);
    for (let i = 0; i < 50; i += 1) {
      await fuzzOne(h, prng.bytes(1 + prng.int(8)));
    }
  });

  it('survives 64-byte random sequences', async () => {
    const h = makeHarness();
    const prng = makePrng(0x12345678);
    for (let i = 0; i < 50; i += 1) {
      await fuzzOne(h, prng.bytes(64));
    }
  });

  it('survives 1 KiB random sequences', async () => {
    const h = makeHarness();
    const prng = makePrng(0xcafebabe);
    for (let i = 0; i < 30; i += 1) {
      await fuzzOne(h, prng.bytes(1024));
    }
  });

  it('survives empty and whitespace-only frames', async () => {
    const h = makeHarness();
    for (const frame of ['', ' ', '\n', '\t\t\t', '   \n\r\t  ']) {
      await fuzzOne(h, frame);
    }
  });
});

describe('Dispatcher fuzz: oversized payloads', () => {
  it('handles payloads near the WS frame cap', async () => {
    const h = makeHarness();
    const filler = 'a'.repeat(WS_FRAME_MAX_BYTES - 100);
    await fuzzOne(h, JSON.stringify({ type: 'join', payload: { name: filler } }));
  });

  it('handles payloads well above the WS frame cap', async () => {
    const h = makeHarness();
    const filler = 'b'.repeat(WS_FRAME_MAX_BYTES * 4);
    await fuzzOne(h, JSON.stringify({ type: 'join', payload: { name: filler } }));
  });

  it('handles very long but valid JSON arrays', async () => {
    const h = makeHarness();
    const arr = JSON.stringify(new Array(5000).fill('x'));
    await fuzzOne(h, arr);
  });
});

describe('Dispatcher fuzz: malformed JSON', () => {
  it('rejects truncated JSON fragments', async () => {
    const h = makeHarness();
    const fragments = [
      '{',
      '}',
      '[',
      ']',
      '{"',
      '{"type"',
      '{"type":',
      '{"type":"join"',
      '{"type":"join",',
      '{"type":"join","payload"',
      '{"type":"join","payload":{',
      '{"type":"join","payload":{"name":"foo'
    ];
    for (const frame of fragments) {
      await fuzzOne(h, frame);
    }
  });

  it('rejects JSON with unclosed strings', async () => {
    const h = makeHarness();
    await fuzzOne(h, '{"type":"join","payload":{"name":"unterminated');
    await fuzzOne(h, '"open-string-only');
  });

  it('rejects JSON with trailing commas', async () => {
    const h = makeHarness();
    await fuzzOne(h, '{"type":"join","payload":{"name":"x"},}');
    await fuzzOne(h, '[1,2,3,]');
  });

  it('rejects JSON with invalid escape sequences', async () => {
    const h = makeHarness();
    await fuzzOne(h, '{"type":"join","payload":{"name":"\\q"}}');
    await fuzzOne(h, '{"type":"join","payload":{"name":"\\u00zz"}}');
  });

  it('handles deeply nested object JSON (N=100)', async () => {
    const h = makeHarness();
    const open = '{"a":'.repeat(100);
    const close = '1' + '}'.repeat(100);
    await fuzzOne(h, open + close);
  });

  it('handles deeply nested object JSON (N=1000)', async () => {
    const h = makeHarness();
    const open = '{"a":'.repeat(1000);
    const close = '1' + '}'.repeat(1000);
    await fuzzOne(h, open + close);
  });

  it('handles deeply nested array JSON', async () => {
    const h = makeHarness();
    await fuzzOne(h, '['.repeat(500) + '1' + ']'.repeat(500));
  });
});

describe('Dispatcher fuzz: valid JSON, wrong shape', () => {
  it('rejects primitives at the root', async () => {
    const h = makeHarness();
    for (const frame of ['null', 'true', 'false', '0', '42', '"hello"', '[]', '{}']) {
      await fuzzOne(h, frame);
    }
  });

  it('rejects missing type field', async () => {
    const h = makeHarness();
    await fuzzOne(h, JSON.stringify({ payload: {} }));
    await fuzzOne(h, JSON.stringify({ kind: 'leave', payload: {} }));
  });

  it('rejects unknown type values', async () => {
    const h = makeHarness();
    for (const t of ['unknown_thing', 'JOIN', '', 'reducer', '__proto__']) {
      await fuzzOne(h, JSON.stringify({ type: t, payload: {} }));
    }
  });

  it('rejects non-string type fields', async () => {
    const h = makeHarness();
    const variants: unknown[] = [
      { type: 1, payload: {} },
      { type: null, payload: {} },
      { type: true, payload: {} },
      { type: {}, payload: {} },
      { type: [], payload: {} }
    ];
    for (const v of variants) {
      await fuzzOne(h, JSON.stringify(v));
    }
  });

  it('rejects missing payload', async () => {
    const h = makeHarness();
    await fuzzOne(h, JSON.stringify({ type: 'submit_answer' }));
  });

  it('rejects payload of wrong shape', async () => {
    const h = makeHarness();
    const variants: unknown[] = [
      { type: 'submit_answer', payload: null },
      { type: 'submit_answer', payload: [] },
      { type: 'submit_answer', payload: 'string' },
      { type: 'submit_answer', payload: 42 },
      { type: 'submit_answer', payload: { answer: 42 } },
      { type: 'submit_answer', payload: { answer: null } },
      { type: 'cast_vote', payload: { suspectId: 5 } },
      { type: 'join', payload: { name: ['array', 'instead'] } }
    ];
    for (const v of variants) {
      await fuzzOne(h, JSON.stringify(v));
    }
  });
});

describe('Dispatcher fuzz: type-confusion attempts', () => {
  it('handles __proto__ keys without polluting Object.prototype', async () => {
    const h = makeHarness();
    await fuzzOne(
      h,
      JSON.stringify({ type: 'join', payload: { name: 'x', __proto__: { polluted: true } } })
    );
    await fuzzOne(h, '{"type":"join","payload":{"name":"x"},"__proto__":{"polluted":true}}');
    const probe = {} as Record<string, unknown>;
    expect(probe.polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(Object.prototype, 'polluted')).toBe(false);
  });

  it('handles constructor and prototype keys', async () => {
    const h = makeHarness();
    await fuzzOne(
      h,
      JSON.stringify({ type: 'join', payload: { name: 'x', constructor: { prototype: {} } } })
    );
    await fuzzOne(
      h,
      JSON.stringify({ type: 'join', payload: { prototype: { polluted: true }, name: 'y' } })
    );
  });

  it('handles very long strings inside valid messages', async () => {
    const h = makeHarness();
    await fuzzOne(h, JSON.stringify({ type: 'join', payload: { name: 'z'.repeat(100_000) } }));
    await fuzzOne(
      h,
      JSON.stringify({ type: 'submit_answer', payload: { answer: 'z'.repeat(100_000) } })
    );
  });

  it('handles deeply nested arrays inside payload', async () => {
    const h = makeHarness();
    let nested: unknown = 'leaf';
    for (let i = 0; i < 200; i += 1) nested = [nested];
    await fuzzOne(h, JSON.stringify({ type: 'join', payload: { name: nested } }));
  });
});

describe('Dispatcher fuzz: unicode edge cases', () => {
  it('handles lone surrogates encoded as escapes', async () => {
    const h = makeHarness();
    await fuzzOne(h, '{"type":"join","payload":{"name":"\\uD83D"}}');
    await fuzzOne(h, '{"type":"join","payload":{"name":"\\uDE00"}}');
    await fuzzOne(h, '{"type":"join","payload":{"name":"\\uD83D\\uD83D"}}');
  });

  it('handles BOM and zero-width characters', async () => {
    const h = makeHarness();
    await fuzzOne(h, '﻿{"type":"leave","payload":{}}');
    await fuzzOne(h, JSON.stringify({ type: 'join', payload: { name: '﻿​‌‍' } }));
  });

  it('handles NULL bytes inside strings', async () => {
    const h = makeHarness();
    await fuzzOne(h, '{"type":"join","payload":{"name":"a\\u0000b"}}');
    await fuzzOne(h, '{"type":"join","payload":{"name":"\\u0000"}}');
  });

  it('handles long UTF-8 multibyte sequences', async () => {
    const h = makeHarness();
    const wide = '\u{1F600}'.repeat(5000);
    await fuzzOne(h, JSON.stringify({ type: 'join', payload: { name: wide } }));
  });

  it('handles random unicode codepoints', async () => {
    const h = makeHarness();
    const prng = makePrng(0xfeedface);
    for (let i = 0; i < 20; i += 1) {
      let s = '';
      const len = 1 + prng.int(32);
      for (let j = 0; j < len; j += 1) {
        s += String.fromCodePoint(prng.int(0x10000));
      }
      await fuzzOne(h, JSON.stringify({ type: 'join', payload: { name: s } }));
    }
  });
});
