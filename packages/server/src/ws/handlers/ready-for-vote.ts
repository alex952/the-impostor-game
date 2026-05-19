import type { ReadyForVoteMessage, ServerMessage, Session } from '@impostor/shared';
import type { WebSocket } from 'ws';
import { applyAction } from '../../state/reducer.js';
import type { Handler, HandlerContext } from '../dispatcher.js';

/**
 * `ready_for_vote` handler. Legal only during `showing_answers`; records the
 * sender's ready flag via `PLAYER_READY` and, when every connected player has
 * signalled ready, immediately advances the session to `voting` via
 * `BEGIN_VOTING` (per ARCHITECTURE.md §8.2: "Last `ready_for_vote` OR
 * discussion timer (`DISCUSSION_READY_TIMEOUT_MS`)" - this handler covers the
 * first branch only; the timer lives elsewhere).
 *
 * Each successful state write is broadcast independently so clients see the
 * ready count rise before the phase flip lands.
 */
export const readyForVoteHandler: Handler<ReadyForVoteMessage> = (context) => {
  const { session, player, store, broadcast, now } = context;

  if (session.phase !== 'showing_answers') {
    replyError(context, 'not_in_showing_answers', 'Not in showing_answers phase');
    return;
  }

  const afterReady = applyAction(session, { type: 'PLAYER_READY', playerId: player.id }, now());
  if (afterReady === session) return;

  store.set(session.code, afterReady);
  broadcast(afterReady);

  if (!allConnectedReady(afterReady)) return;

  const afterVoting = applyAction(afterReady, { type: 'BEGIN_VOTING' }, now());
  if (afterVoting === afterReady) return;

  store.set(session.code, afterVoting);
  broadcast(afterVoting);
};

function allConnectedReady(session: Session): boolean {
  const round = session.rounds[session.roundIndex];
  if (!round) return false;
  const connected = session.players.filter((p) => p.connected);
  if (connected.length === 0) return false;
  const ready = new Set(round.readyForVote);
  return connected.every((p) => ready.has(p.id));
}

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
