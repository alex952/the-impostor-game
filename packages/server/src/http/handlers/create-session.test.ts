import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  CreateSessionResponseSchema,
  DEFAULT_ENABLED_CATEGORIES,
  DEFAULT_LOCALE,
  ErrorEnvelopeSchema
} from '@impostor/shared';
import { SessionStore } from '../../state/session-store.js';
import { registerCreateSessionRoute } from './create-session.js';

interface Harness {
  app: FastifyInstance;
  store: SessionStore;
  advance(ms: number): void;
  setTime(ms: number): void;
}

async function buildHarness(initialMs = 1_700_000_000_000): Promise<Harness> {
  const app = Fastify({ logger: false });
  const store = new SessionStore();
  let clock = initialMs;
  registerCreateSessionRoute(app, { store, now: () => clock });
  await app.ready();
  return {
    app,
    store,
    advance(ms) {
      clock += ms;
    },
    setTime(ms) {
      clock = ms;
    }
  };
}

let harness: Harness | undefined;

beforeEach(async () => {
  harness = await buildHarness();
});

afterEach(async () => {
  if (harness) {
    await harness.app.close();
    harness = undefined;
  }
});

function ensureHarness(): Harness {
  if (!harness) {
    throw new Error('Harness not initialised');
  }
  return harness;
}

describe('POST /sessions', () => {
  it('returns 201 with the expected response shape on happy path', async () => {
    const { app, store } = ensureHarness();
    const res = await app.inject({
      method: 'POST',
      url: '/sessions',
      payload: { hostName: 'Ada' },
      headers: { host: 'play.impostor.app' }
    });

    expect(res.statusCode).toBe(201);
    const body = CreateSessionResponseSchema.parse(res.json());
    expect(body.code).toMatch(/^[A-Z0-9]{6}$/u);
    expect(body.joinUrl).toBe(`https://play.impostor.app/?code=${body.code}`);
    expect(body.hostPlayerId).toMatch(/^[0-9a-f-]{36}$/u);
    expect(body.hostToken).toEqual(expect.any(String));
    expect(body.hostToken.length).toBeGreaterThan(0);

    const session = store.get(body.code);
    expect(session).toBeDefined();
    expect(session?.phase).toBe('lobby');
    expect(session?.players[0]?.name).toBe('Ada');
    expect(session?.hostPlayerId).toBe(body.hostPlayerId);
  });

  it('uses http scheme when X-Forwarded-Proto is http', async () => {
    const { app } = ensureHarness();
    const res = await app.inject({
      method: 'POST',
      url: '/sessions',
      payload: { hostName: 'Grace' },
      headers: { host: 'lan.local:3000', 'x-forwarded-proto': 'http' }
    });

    expect(res.statusCode).toBe(201);
    const body = CreateSessionResponseSchema.parse(res.json());
    expect(body.joinUrl).toBe(`http://lan.local:3000/?code=${body.code}`);
  });

  it('returns 400 with invalid_request on schema failure', async () => {
    const { app } = ensureHarness();
    const res = await app.inject({
      method: 'POST',
      url: '/sessions',
      payload: { hostName: '' },
      headers: { host: 'play.impostor.app' }
    });

    expect(res.statusCode).toBe(400);
    const body = ErrorEnvelopeSchema.parse(res.json());
    expect(body.code).toBe('invalid_request');
    expect(body.message).toEqual(expect.any(String));
    expect(body.message.length).toBeGreaterThan(0);
  });

  it('rejects unknown fields as invalid_request via strict schema', async () => {
    const { app } = ensureHarness();
    const res = await app.inject({
      method: 'POST',
      url: '/sessions',
      payload: { hostName: 'Linus', sneaky: true },
      headers: { host: 'play.impostor.app' }
    });

    expect(res.statusCode).toBe(400);
    const body = ErrorEnvelopeSchema.parse(res.json());
    expect(body.code).toBe('invalid_request');
  });

  it('returns 429 with rate_limited on the 11th request within a minute from the same IP', async () => {
    const { app } = ensureHarness();
    const ip = '203.0.113.7';

    for (let i = 0; i < 10; i += 1) {
      const ok = await app.inject({
        method: 'POST',
        url: '/sessions',
        payload: { hostName: `Player${i}` },
        headers: { host: 'play.impostor.app', 'x-forwarded-for': ip }
      });
      expect(ok.statusCode).toBe(201);
    }

    const blocked = await app.inject({
      method: 'POST',
      url: '/sessions',
      payload: { hostName: 'Eleventh' },
      headers: { host: 'play.impostor.app', 'x-forwarded-for': ip }
    });

    expect(blocked.statusCode).toBe(429);
    const body = ErrorEnvelopeSchema.parse(blocked.json());
    expect(body.code).toBe('rate_limited');
    const retryAfter = blocked.headers['retry-after'];
    expect(retryAfter).toBeDefined();
    expect(Number.parseInt(String(retryAfter), 10)).toBeGreaterThan(0);
  });

  it('tracks rate-limit buckets per IP', async () => {
    const { app } = ensureHarness();
    for (let i = 0; i < 10; i += 1) {
      const ok = await app.inject({
        method: 'POST',
        url: '/sessions',
        payload: { hostName: `A${i}` },
        headers: { host: 'play.impostor.app', 'x-forwarded-for': '198.51.100.1' }
      });
      expect(ok.statusCode).toBe(201);
    }

    const otherIp = await app.inject({
      method: 'POST',
      url: '/sessions',
      payload: { hostName: 'Other' },
      headers: { host: 'play.impostor.app', 'x-forwarded-for': '198.51.100.2' }
    });

    expect(otherIp.statusCode).toBe(201);
  });

  it('refills the bucket after the window elapses', async () => {
    const h = ensureHarness();
    const ip = '198.51.100.9';

    for (let i = 0; i < 10; i += 1) {
      const ok = await h.app.inject({
        method: 'POST',
        url: '/sessions',
        payload: { hostName: `P${i}` },
        headers: { host: 'play.impostor.app', 'x-forwarded-for': ip }
      });
      expect(ok.statusCode).toBe(201);
    }

    const blocked = await h.app.inject({
      method: 'POST',
      url: '/sessions',
      payload: { hostName: 'Blocked' },
      headers: { host: 'play.impostor.app', 'x-forwarded-for': ip }
    });
    expect(blocked.statusCode).toBe(429);

    h.advance(60_000);

    const refilled = await h.app.inject({
      method: 'POST',
      url: '/sessions',
      payload: { hostName: 'Refilled' },
      headers: { host: 'play.impostor.app', 'x-forwarded-for': ip }
    });
    expect(refilled.statusCode).toBe(201);
  });

  it('reflects the host header in the joinUrl', async () => {
    const { app } = ensureHarness();
    const res = await app.inject({
      method: 'POST',
      url: '/sessions',
      payload: { hostName: 'Margaret' },
      headers: { host: 'custom.example.com:8443' }
    });

    expect(res.statusCode).toBe(201);
    const body = CreateSessionResponseSchema.parse(res.json());
    expect(body.joinUrl).toBe(`https://custom.example.com:8443/?code=${body.code}`);
  });

  it('defaults the session language to DEFAULT_LOCALE when language is omitted', async () => {
    const { app, store } = ensureHarness();
    const res = await app.inject({
      method: 'POST',
      url: '/sessions',
      payload: { hostName: 'Ada' },
      headers: { host: 'play.impostor.app' }
    });

    expect(res.statusCode).toBe(201);
    const body = CreateSessionResponseSchema.parse(res.json());
    const session = store.get(body.code);
    expect(session?.language).toBe(DEFAULT_LOCALE);
  });

  it('uses the host-provided language when specified', async () => {
    const { app, store } = ensureHarness();
    const res = await app.inject({
      method: 'POST',
      url: '/sessions',
      payload: { hostName: 'Ada', language: 'es-ES' },
      headers: { host: 'play.impostor.app' }
    });

    expect(res.statusCode).toBe(201);
    const body = CreateSessionResponseSchema.parse(res.json());
    const session = store.get(body.code);
    expect(session?.language).toBe('es-ES');
  });

  it('rejects unsupported locales with invalid_request', async () => {
    const { app } = ensureHarness();
    const res = await app.inject({
      method: 'POST',
      url: '/sessions',
      payload: { hostName: 'Ada', language: 'fr-FR' },
      headers: { host: 'play.impostor.app' }
    });

    expect(res.statusCode).toBe(400);
    const body = ErrorEnvelopeSchema.parse(res.json());
    expect(body.code).toBe('invalid_request');
  });

  it('defaults enabledCategories to DEFAULT_ENABLED_CATEGORIES when categories is omitted', async () => {
    const { app, store } = ensureHarness();
    const res = await app.inject({
      method: 'POST',
      url: '/sessions',
      payload: { hostName: 'Ada' },
      headers: { host: 'play.impostor.app' }
    });

    expect(res.statusCode).toBe(201);
    const body = CreateSessionResponseSchema.parse(res.json());
    const session = store.get(body.code);
    expect(session?.enabledCategories).toEqual([...DEFAULT_ENABLED_CATEGORIES]);
  });

  it('uses host-provided categories when specified', async () => {
    const { app, store } = ensureHarness();
    const res = await app.inject({
      method: 'POST',
      url: '/sessions',
      payload: { hostName: 'Ada', categories: ['food', 'adult'] },
      headers: { host: 'play.impostor.app' }
    });

    expect(res.statusCode).toBe(201);
    const body = CreateSessionResponseSchema.parse(res.json());
    const session = store.get(body.code);
    expect(session?.enabledCategories).toEqual(['food', 'adult']);
  });

  it('rejects an empty categories array with invalid_request', async () => {
    const { app } = ensureHarness();
    const res = await app.inject({
      method: 'POST',
      url: '/sessions',
      payload: { hostName: 'Ada', categories: [] },
      headers: { host: 'play.impostor.app' }
    });

    expect(res.statusCode).toBe(400);
    const body = ErrorEnvelopeSchema.parse(res.json());
    expect(body.code).toBe('invalid_request');
  });

  it('rejects an unknown category with invalid_request', async () => {
    const { app } = ensureHarness();
    const res = await app.inject({
      method: 'POST',
      url: '/sessions',
      payload: { hostName: 'Ada', categories: ['not-a-real-category'] },
      headers: { host: 'play.impostor.app' }
    });

    expect(res.statusCode).toBe(400);
    const body = ErrorEnvelopeSchema.parse(res.json());
    expect(body.code).toBe('invalid_request');
  });
});
