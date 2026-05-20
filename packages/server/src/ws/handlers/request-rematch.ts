import type { RequestRematchMessage, ServerMessage, Session } from '@impostor/shared';
import type { WebSocket } from 'ws';
import type { Handler, HandlerContext } from '../dispatcher.js';

/**
 * `request_rematch` handler. Host-only entry point that returns a `finished`
 * session to `lobby` while preserving the player roster, per FR-062.
 *
 * Wave-1 simplification: there is no `REMATCH` reducer action yet, so the
 * handler constructs the reset `Session` directly and writes it through the
 * store. A future story may promote this to a proper reducer transition so
 * the same logic is reachable from anywhere the action stream is replayed.
 */
export const requestRematchHandler: Handler<RequestRematchMessage> = (context) => {
  const { session, player, store, broadcast, now } = context;

  if (player.id !== session.hostPlayerId) {
    replyError(context, 'not_host', 'Only the host can request a rematch');
    return;
  }
  if (session.phase !== 'finished') {
    replyError(
      context,
      'not_in_finished_state',
      'Rematch is only available once the game is finished'
    );
    return;
  }

  const timestamp = now();
  const next: Session = {
    code: session.code,
    createdAt: session.createdAt,
    phase: 'lobby',
    hostPlayerId: session.hostPlayerId,
    players: session.players,
    roundIndex: 0,
    rounds: [],
    scores: Object.fromEntries(session.players.map((p) => [p.id, 0])),
    lastActivityAt: timestamp,
    language: session.language,
    enabledCategories: session.enabledCategories
  };

  store.set(session.code, next);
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
