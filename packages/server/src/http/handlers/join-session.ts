import { randomBytes, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { JoinSessionResponse, Player } from '@impostor/shared';
import { JoinSessionRequestSchema, MAX_PLAYERS } from '@impostor/shared';
import type { SessionStore } from '../../state/session-store.js';
import type { Broadcaster } from '../../ws/broadcaster.js';
import { applyAction } from '../../state/reducer.js';

const JOIN_TOKEN_BYTES = 32;

/**
 * Dependencies for {@link registerJoinSessionRoute}. `now` is injectable so
 * tests can pin the join timestamp; production wiring uses {@link Date.now}.
 */
export interface JoinSessionDeps {
  store: SessionStore;
  broadcaster: Pick<Broadcaster, 'broadcast'>;
  now?: () => number;
}

/**
 * Register `POST /sessions/:code/join` on `app`.
 *
 * Mirrors the create-session HTTP flow: the joiner posts a display name and
 * receives `{ playerId, token }` which it replays on the subsequent WebSocket
 * upgrade. The WS gateway (S-013) only admits already-registered players, so
 * this HTTP step is the single entry point for non-host joiners.
 */
export function registerJoinSessionRoute(app: FastifyInstance, deps: JoinSessionDeps): void {
  const now = deps.now ?? Date.now;

  app.post('/sessions/:code/join', (request, reply) => {
    const { code } = request.params as { code: string };

    const parsed = JoinSessionRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      reply.code(400).send({ code: 'invalid_request', message: 'Invalid join request body' });
      return;
    }
    const { name } = parsed.data;

    const session = deps.store.get(code);
    if (!session) {
      reply.code(404).send({ code: 'session_not_found', message: 'Session not found' });
      return;
    }

    if (session.phase !== 'lobby') {
      reply
        .code(409)
        .send({ code: 'session_not_joinable', message: 'Session is no longer accepting joins' });
      return;
    }

    const lowered = name.toLowerCase();
    if (session.players.some((p) => p.name.toLowerCase() === lowered)) {
      reply.code(409).send({ code: 'name_taken', message: 'That name is already taken' });
      return;
    }

    if (session.players.length >= MAX_PLAYERS) {
      reply.code(409).send({ code: 'session_full', message: 'Session is full' });
      return;
    }

    const joinedAt = now();
    const playerId = randomUUID();
    const token = randomBytes(JOIN_TOKEN_BYTES).toString('base64url');

    const player: Player = {
      id: playerId,
      name,
      connected: false,
      joinedAt
    };

    const next = applyAction(session, { type: 'PLAYER_JOIN', player }, joinedAt);
    if (next === session) {
      // Defensive: the pre-checks above should make a reducer rejection
      // impossible. Treat as a race (e.g. capacity filled between checks).
      reply.code(409).send({ code: 'session_not_joinable', message: 'Unable to join session' });
      return;
    }

    deps.store.set(code, next);
    deps.store.setPlayerToken(code, playerId, token);
    deps.broadcaster.broadcast(next);

    const body: JoinSessionResponse = { playerId, token };
    reply.code(200).send(body);
  });
}
