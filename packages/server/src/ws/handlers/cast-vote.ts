import type { CastVoteMessage, ServerMessage } from '@impostor/shared';
import type { WebSocket } from 'ws';
import type { Handler, HandlerContext } from '../dispatcher.js';
import { applyAction } from '../../state/reducer.js';

/**
 * `cast_vote` handler. Records a tentative vote during the `voting` phase
 * without locking it; the player may re-cast freely until `lock_vote` arrives.
 * Per ARCHITECTURE.md §8.3 the suspect choice is private to the voter, so the
 * broadcast that follows only exposes the locked-vote count to others.
 *
 * Rejections produce a typed `error` reply and leave session state untouched.
 * The reveal-countdown trigger lives in the vote-timer (S-035), not here.
 */
export const castVoteHandler: Handler<CastVoteMessage> = (context, message) => {
  const { session, player, store, broadcast, now } = context;
  const { suspectId } = message.payload;

  if (session.phase !== 'voting') {
    replyError(context, 'not_in_voting', 'Votes can only be cast during the voting phase');
    return;
  }
  if (suspectId === player.id) {
    replyError(context, 'cannot_vote_for_self', 'You cannot vote for yourself');
    return;
  }
  if (suspectId !== null && !session.players.some((p) => p.id === suspectId)) {
    replyError(context, 'invalid_suspect', 'Suspect is not a member of this session');
    return;
  }

  const round = session.rounds[session.roundIndex];
  if (round && Object.prototype.hasOwnProperty.call(round.lockedVotes, player.id)) {
    replyError(context, 'vote_already_locked', 'Your vote has already been locked');
    return;
  }

  const next = applyAction(
    session,
    { type: 'VOTE_TENTATIVE', playerId: player.id, suspectId },
    now()
  );
  if (next === session) {
    replyError(context, 'cast_rejected', 'Reducer rejected VOTE_TENTATIVE');
    return;
  }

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
