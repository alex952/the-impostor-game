import type { ServerMessage, SubmitAnswerMessage } from '@impostor/shared';
import { ANSWER_MAX_CHARS } from '@impostor/shared';
import type { WebSocket } from 'ws';
import type { Handler, HandlerContext } from '../dispatcher.js';
import { applyAction } from '../../state/reducer.js';

/**
 * `submit_answer` handler. Records a player's answer for the current round
 * during the `answering` phase. The reducer enforces the same invariants
 * (correct phase, no duplicate submission); the explicit pre-checks here turn
 * those rejections into typed error replies for the client.
 *
 * The answering-phase to `showing_answers` transition (last submission or
 * `ANSWER_TIMEOUT_MS` expiry, see ARCHITECTURE.md §8.2) is owned by the
 * round-runner, not this handler.
 */
export const submitAnswerHandler: Handler<SubmitAnswerMessage> = (context, message) => {
  const { session, player, store, broadcast, now } = context;
  const answer = message.payload.answer;

  if (session.phase !== 'answering') {
    replyError(
      context,
      'not_in_answering',
      'Answers can only be submitted during the answering phase'
    );
    return;
  }
  if (answer.length > ANSWER_MAX_CHARS) {
    replyError(
      context,
      'answer_too_long',
      `Answers must be at most ${ANSWER_MAX_CHARS} characters`
    );
    return;
  }

  const round = session.rounds[session.roundIndex];
  if (round && Object.prototype.hasOwnProperty.call(round.answers, player.id)) {
    replyError(context, 'answer_already_submitted', 'Answer already submitted for this round');
    return;
  }

  const stamp = now();
  const next = applyAction(session, { type: 'SUBMIT_ANSWER', playerId: player.id, answer }, stamp);
  if (next === session) {
    replyError(context, 'submit_rejected', 'Reducer rejected SUBMIT_ANSWER');
    return;
  }

  store.set(session.code, next);
  broadcast(next);
  context.onAnswerSubmitted?.(next);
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
