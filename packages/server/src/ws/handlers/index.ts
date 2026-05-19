/**
 * Registry of WS message handlers, keyed by `type` discriminator.
 *
 * Filled in by later waves: each handler story (S-021 join, S-022 leave,
 * S-023 start-game, S-090 submit-answer, S-033 ready-for-vote, S-034
 * cast-vote/lock-vote, S-043 request-rematch) registers itself into the map
 * below. Wave 2 ships the empty registry only; the dispatcher (S-014)
 * consumes it via `handlerRegistry`.
 */

import type { ClientMessage } from '@impostor/shared';
import type { Handler } from '../dispatcher.js';
import { castVoteHandler } from './cast-vote.js';
import { leaveHandler } from './leave.js';
import { lockVoteHandler } from './lock-vote.js';
import { readyForVoteHandler } from './ready-for-vote.js';
import { requestRematchHandler } from './request-rematch.js';
import { startGameHandler } from './start-game.js';
import { submitAnswerHandler } from './submit-answer.js';

type MessageType = ClientMessage['type'];

export type HandlerRegistry = Partial<{
  [K in MessageType]: Handler<Extract<ClientMessage, { type: K }>>;
}>;

export const handlerRegistry: HandlerRegistry = {
  cast_vote: castVoteHandler,
  leave: leaveHandler,
  lock_vote: lockVoteHandler,
  ready_for_vote: readyForVoteHandler,
  request_rematch: requestRematchHandler,
  start_game: startGameHandler,
  submit_answer: submitAnswerHandler
};
