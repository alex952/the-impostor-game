import type { FastifyInstance } from 'fastify';
import fastifyWebsocket from '@fastify/websocket';
import type { WebSocket } from 'ws';
import type { Session } from '@impostor/shared';
import type { SessionStore } from '../state/session-store.js';
import type { ConnectionRegistry } from '../state/connection-registry.js';
import { applyAction } from '../state/reducer.js';

/**
 * Minimal broadcaster contract consumed at WS-upgrade time. The full
 * implementation lands in S-015; we depend on the shape only so the bootstrap
 * can be exercised in isolation.
 */
export interface Broadcaster {
  broadcast(session: Session): void;
}

export interface WsRouteParams {
  code: string;
  playerId: string;
}

export interface WsRouteQuery {
  token?: string;
}

export interface RegisterWsServerOptions {
  store: SessionStore;
  registry: ConnectionRegistry;
  broadcaster: Broadcaster;
  /**
   * Optional hook fired after a socket successfully registers. Used by the
   * dispatcher (S-014) to attach a message handler. Wired through dependency
   * injection so this file doesn't need to know about the dispatcher.
   */
  onConnect?: (ctx: ConnectContext) => void;
  /**
   * Optional hook fired after `PLAYER_CONNECT` has been dispatched on a
   * successful upgrade. The reconnect tracker (S-070) uses this to cancel any
   * pending eviction timer for the player.
   */
  onPlayerConnected?: (code: string, playerId: string) => void;
  /**
   * Optional hook fired after `PLAYER_DISCONNECT` has been dispatched and the
   * resulting snapshot broadcast on socket close. The reconnect tracker
   * (S-070) uses this to schedule the player's grace-window eviction.
   */
  onPlayerDisconnected?: (code: string, playerId: string) => void;
}

export interface ConnectContext {
  code: string;
  playerId: string;
  ws: WebSocket;
  session: Session;
}

/**
 * Wire `@fastify/websocket` onto the supplied Fastify instance and register
 * the gameplay WebSocket route. The route validates session/player/token
 * before binding the socket to the connection registry and pushes the latest
 * state to the new socket immediately on connect.
 */
export async function registerWsServer(
  app: FastifyInstance,
  options: RegisterWsServerOptions
): Promise<void> {
  if (!app.hasPlugin('@fastify/websocket')) {
    await app.register(fastifyWebsocket);
  }

  app.get<{
    Params: WsRouteParams;
    Querystring: WsRouteQuery;
  }>('/ws/:code/:playerId', { websocket: true }, (socket, request) => {
    const { code, playerId } = request.params;
    const token = request.query?.token;

    const session = options.store.get(code);
    if (!session) {
      closeWith(socket, 4404, 'session_not_found');
      return;
    }
    if (!session.players.some((p) => p.id === playerId)) {
      closeWith(socket, 4403, 'player_not_in_session');
      return;
    }
    const expected = options.store.getPlayerToken(code, playerId);
    if (!expected || expected !== token) {
      closeWith(socket, 4401, 'invalid_token');
      return;
    }

    options.registry.register(code, playerId, socket);

    const afterConnect = applyAction(session, { type: 'PLAYER_CONNECT', playerId }, Date.now());
    const live = afterConnect === session ? session : afterConnect;
    if (afterConnect !== session) {
      options.store.set(code, afterConnect);
    }

    options.onConnect?.({ code, playerId, ws: socket, session: live });
    options.onPlayerConnected?.(code, playerId);

    socket.on('close', () => {
      if (options.registry.get(code, playerId) === socket) {
        options.registry.unregister(code, playerId);
      }
      const current = options.store.get(code);
      if (!current) return;
      const afterDisconnect = applyAction(
        current,
        { type: 'PLAYER_DISCONNECT', playerId },
        Date.now()
      );
      if (afterDisconnect !== current) {
        options.store.set(code, afterDisconnect);
        options.broadcaster.broadcast(afterDisconnect);
      }
      options.onPlayerDisconnected?.(code, playerId);
    });

    options.broadcaster.broadcast(live);
  });
}

function closeWith(ws: WebSocket, code: number, reason: string): void {
  try {
    ws.close(code, reason);
  } catch {
    // ignore: peer may already have torn the socket down
  }
}
