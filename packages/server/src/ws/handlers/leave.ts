import type { LeaveMessage } from '@impostor/shared';
import { applyAction } from '../../state/reducer.js';
import type { Handler } from '../dispatcher.js';

/**
 * Handles the `leave` client message: removes the player via `PLAYER_LEAVE`,
 * persists the new state and broadcasts it to the remaining members. The
 * reducer is the source of truth for host transfer (next-joined player wins)
 * and for the empty-session transition to `cancelled`; this handler does not
 * reimplement that logic.
 *
 * The leaver's socket is unregistered before the broadcast so the broadcaster
 * skips them. The socket itself is closed by the gateway's `close` handler in
 * response to the dispatcher returning; we do not close it here.
 */
export const leaveHandler: Handler<LeaveMessage> = (context) => {
  const { session, player, store, registry, broadcast, now } = context;
  const next = applyAction(session, { type: 'PLAYER_LEAVE', playerId: player.id }, now());
  if (next === session) return;

  store.set(session.code, next);
  registry.unregister(session.code, player.id);
  broadcast(next);
};
