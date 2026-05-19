import type { ServerMessage, StartGameMessage } from '@impostor/shared';
import { MIN_PLAYERS } from '@impostor/shared';
import type { WebSocket } from 'ws';
import type { Handler, HandlerContext } from '../dispatcher.js';
import { applyAction } from '../../state/reducer.js';

/**
 * `start_game` handler. Host-only entry point that leaves the lobby. Per
 * ARCHITECTURE.md §8.2 the host's request is gated on `MIN_PLAYERS` and the
 * current phase being `lobby`; any rejection produces a typed `error` reply
 * and leaves session state untouched.
 *
 * The reducer's `START_GAME` only validates and stamps `lastActivityAt`; the
 * phase flips to `answering` once the round-runner (S-030) feeds in the
 * impostor and question pair via `BEGIN_ROUND`. Until then state remains in
 * `lobby` after a successful `start_game`.
 */
export const startGameHandler: Handler<StartGameMessage> = (context) => {
  const { session, player, store, broadcast, now } = context;

  if (player.id !== session.hostPlayerId) {
    replyError(context, 'not_host', 'Only the host can start the game');
    return;
  }
  if (session.phase !== 'lobby') {
    replyError(context, 'not_in_lobby', 'Game has already started');
    return;
  }
  if (session.players.length < MIN_PLAYERS) {
    replyError(context, 'too_few_players', `Need at least ${MIN_PLAYERS} players to start`);
    return;
  }

  const next = applyAction(session, { type: 'START_GAME' }, now());
  if (next === session) {
    replyError(context, 'start_rejected', 'Reducer rejected START_GAME');
    return;
  }

  store.set(session.code, next);

  // TODO(S-030): wire round-runner BEGIN_ROUND here so the session transitions
  // out of lobby into answering with an impostor and question pair selected.

  broadcast(next);
};

function replyError(context: HandlerContext, code: string, message: string): void {
  const ws = context.registry.get(context.session.code, context.player.id);
  if (!ws) return;
  const reply: ServerMessage = { type: 'error', payload: { code, message } };
  sendSafely(ws, JSON.stringify(reply));
}

function sendSafely(ws: WebSocket, frame: string): void {
  try {
    ws.send(frame);
  } catch {
    // Socket already torn down; the registry will reap on close.
  }
}
