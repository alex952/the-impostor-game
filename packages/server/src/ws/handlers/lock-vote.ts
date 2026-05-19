import type { LockVoteMessage, ServerMessage } from '@impostor/shared';
import type { WebSocket } from 'ws';
import type { Handler, HandlerContext } from '../dispatcher.js';
import { applyAction } from '../../state/reducer.js';

/**
 * `lock_vote` handler. Promotes the player's existing tentative vote into a
 * locked vote during the `voting` phase. The suspect identity is read from the
 * tentative record on the current round; the wire message itself carries no
 * suspect because the player must `cast_vote` first.
 *
 * Rejections produce a typed `error` reply and leave session state untouched.
 * The reveal-countdown trigger lives in the vote-timer (S-035), not here.
 */
export const lockVoteHandler: Handler<LockVoteMessage> = (context) => {
  const { session, player, store, broadcast, now } = context;

  if (session.phase !== 'voting') {
    replyError(context, 'not_in_voting', 'Votes can only be locked during the voting phase');
    return;
  }

  const round = session.rounds[session.roundIndex];
  if (!round) {
    replyError(context, 'not_in_voting', 'No active round to lock a vote against');
    return;
  }
  if (Object.prototype.hasOwnProperty.call(round.lockedVotes, player.id)) {
    replyError(context, 'vote_already_locked', 'Your vote has already been locked');
    return;
  }
  if (!Object.prototype.hasOwnProperty.call(round.votes, player.id)) {
    replyError(context, 'no_tentative_vote', 'Cast a tentative vote before locking');
    return;
  }

  const suspectId = round.votes[player.id] ?? null;
  const next = applyAction(session, { type: 'VOTE_LOCKED', playerId: player.id, suspectId }, now());
  if (next === session) {
    replyError(context, 'lock_rejected', 'Reducer rejected VOTE_LOCKED');
    return;
  }

  store.set(session.code, next);
  broadcast(next);
  context.onVoteLocked?.(next);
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
