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
import { leaveHandler } from './leave.js';
import { startGameHandler } from './start-game.js';

type MessageType = ClientMessage['type'];

export type HandlerRegistry = Partial<{
  [K in MessageType]: Handler<Extract<ClientMessage, { type: K }>>;
}>;

export const handlerRegistry: HandlerRegistry = {
  leave: leaveHandler,
  start_game: startGameHandler
};
