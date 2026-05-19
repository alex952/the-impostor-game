import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Player, Session } from '@impostor/shared';
import { ErrorEnvelopeSchema, JoinSessionResponseSchema, MAX_PLAYERS } from '@impostor/shared';
import { SessionStore } from '../../state/session-store.js';
import type { Broadcaster } from '../../ws/broadcaster.js';
import { registerJoinSessionRoute } from './join-session.js';

const NOW = 1_700_000_000_000;

type BroadcastSpy = ReturnType<typeof makeBroadcastSpy>;

function makeBroadcastSpy() {
  return vi.fn<[Session], void>();
}

interface Setup {
  app: FastifyInstance;
  store: SessionStore;
  broadcastSpy: BroadcastSpy;
  broadcaster: Pick<Broadcaster, 'broadcast'>;
}

function buildSetup(): Setup {
  const app = Fastify({ logger: false });
  const store = new SessionStore();
  const broadcastSpy = makeBroadcastSpy();
  const broadcaster: Pick<Broadcaster, 'broadcast'> = { broadcast: broadcastSpy };
  registerJoinSessionRoute(app, { store, broadcaster, now: () => NOW });
  return { app, store, broadcastSpy, broadcaster };
}

function addExtraPlayer(store: SessionStore, code: string, name: string, offset: number): void {
  const session = store.get(code);
  if (!session) throw new Error('session missing in test setup');
  const extra: Player = {
    id: `extra-${offset}`,
    name,
    connected: false,
    joinedAt: NOW + offset
  };
  const next: Session = {
    ...session,
    players: [...session.players, extra],
    scores: { ...session.scores, [extra.id]: 0 }
  };
  store.set(code, next);
}

let current: Setup | undefined;

beforeEach(() => {
  current = buildSetup();
});

afterEach(async () => {
  if (current) {
    await current.app.close();
    current = undefined;
  }
});

describe('registerJoinSessionRoute', () => {
  it('returns 200 with playerId and token on a successful join', async () => {
    const setup = current;
    if (!setup) throw new Error('setup missing');
    const { app, store } = setup;
    const { session } = store.create('Host', NOW);

    const res = await app.inject({
      method: 'POST',
      url: `/sessions/${session.code}/join`,
      payload: { name: 'Bea' }
    });

    expect(res.statusCode).toBe(200);
    const body = JoinSessionResponseSchema.parse(res.json());
    expect(body.playerId).toMatch(/^[0-9a-f-]{36}$/u);
    expect(body.token).toMatch(/^[A-Za-z0-9_-]+$/u);
    expect(body.token.length).toBeGreaterThanOrEqual(32);

    const after = store.get(session.code);
    expect(after?.players.map((p) => p.name)).toEqual(['Host', 'Bea']);
    expect(store.getPlayerToken(session.code, body.playerId)).toBe(body.token);
  });

  it('triggers a broadcast on successful join', async () => {
    const setup = current;
    if (!setup) throw new Error('setup missing');
    const { app, store, broadcastSpy } = setup;
    const { session } = store.create('Host', NOW);

    const res = await app.inject({
      method: 'POST',
      url: `/sessions/${session.code}/join`,
      payload: { name: 'Cleo' }
    });

    expect(res.statusCode).toBe(200);
    expect(broadcastSpy).toHaveBeenCalledTimes(1);
    const broadcastArg = broadcastSpy.mock.calls[0]?.[0];
    expect(broadcastArg?.players.map((p) => p.name)).toEqual(['Host', 'Cleo']);
  });

  it('rejects an invalid body with 400 invalid_request', async () => {
    const setup = current;
    if (!setup) throw new Error('setup missing');
    const { app, store } = setup;
    const { session } = store.create('Host', NOW);

    const res = await app.inject({
      method: 'POST',
      url: `/sessions/${session.code}/join`,
      payload: { wrongField: 'oops' }
    });

    expect(res.statusCode).toBe(400);
    const body = ErrorEnvelopeSchema.parse(res.json());
    expect(body.code).toBe('invalid_request');
    expect(body.message).toEqual(expect.any(String));
  });

  it('returns 404 session_not_found for an unknown code', async () => {
    const setup = current;
    if (!setup) throw new Error('setup missing');
    const { app, broadcastSpy } = setup;

    const res = await app.inject({
      method: 'POST',
      url: '/sessions/ZZZZZZ/join',
      payload: { name: 'Bea' }
    });

    expect(res.statusCode).toBe(404);
    const body = ErrorEnvelopeSchema.parse(res.json());
    expect(body.code).toBe('session_not_found');
    expect(body.message).toEqual(expect.any(String));
    expect(broadcastSpy).not.toHaveBeenCalled();
  });

  it('returns 409 session_not_joinable when the session is mid-game', async () => {
    const setup = current;
    if (!setup) throw new Error('setup missing');
    const { app, store, broadcastSpy } = setup;
    const created = store.create('Host', NOW);
    store.set(created.session.code, { ...created.session, phase: 'answering' });

    const res = await app.inject({
      method: 'POST',
      url: `/sessions/${created.session.code}/join`,
      payload: { name: 'Bea' }
    });

    expect(res.statusCode).toBe(409);
    const body = ErrorEnvelopeSchema.parse(res.json());
    expect(body.code).toBe('session_not_joinable');
    expect(body.message).toEqual(expect.any(String));
    expect(broadcastSpy).not.toHaveBeenCalled();
  });

  it('returns 409 name_taken when the display name collides case-insensitively', async () => {
    const setup = current;
    if (!setup) throw new Error('setup missing');
    const { app, store, broadcastSpy } = setup;
    const { session } = store.create('Host', NOW);

    const res = await app.inject({
      method: 'POST',
      url: `/sessions/${session.code}/join`,
      payload: { name: 'host' }
    });

    expect(res.statusCode).toBe(409);
    const body = ErrorEnvelopeSchema.parse(res.json());
    expect(body.code).toBe('name_taken');
    expect(body.message).toEqual(expect.any(String));
    expect(broadcastSpy).not.toHaveBeenCalled();
  });

  it('returns 409 session_full when MAX_PLAYERS is reached', async () => {
    const setup = current;
    if (!setup) throw new Error('setup missing');
    const { app, store, broadcastSpy } = setup;
    const { session } = store.create('Host', NOW);
    for (let i = 1; i < MAX_PLAYERS; i += 1) {
      addExtraPlayer(store, session.code, `P${i}`, i);
    }

    const res = await app.inject({
      method: 'POST',
      url: `/sessions/${session.code}/join`,
      payload: { name: 'Latecomer' }
    });

    expect(res.statusCode).toBe(409);
    const body = ErrorEnvelopeSchema.parse(res.json());
    expect(body.code).toBe('session_full');
    expect(body.message).toEqual(expect.any(String));
    expect(broadcastSpy).not.toHaveBeenCalled();
  });
});
