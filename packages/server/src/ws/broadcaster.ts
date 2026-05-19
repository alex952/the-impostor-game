import type { WebSocket } from 'ws';
import type { ServerMessage, Session } from '@impostor/shared';
import type { ConnectionRegistry } from '../state/connection-registry.js';
import { projectStateForPlayer, type QuestionResolver } from '../state/project-state.js';

export interface BroadcasterOptions {
  registry: ConnectionRegistry;
  questions?: QuestionResolver;
  now?: () => number;
}

/**
 * Sends per-player projected `state` snapshots to every connected client of a
 * session. The projection is recomputed per recipient so that secrets (e.g.
 * the impostor's question) never leave the server in a form another player
 * could read.
 */
export class Broadcaster {
  private readonly registry: ConnectionRegistry;
  private readonly questions: QuestionResolver | undefined;
  private readonly now: () => number;

  constructor(options: BroadcasterOptions) {
    this.registry = options.registry;
    this.questions = options.questions;
    this.now = options.now ?? Date.now;
  }

  broadcast(session: Session): void {
    const connections = this.registry.forSession(session.code);
    if (connections.length === 0) return;

    const timestamp = this.now();
    for (const conn of connections) {
      const projection = projectStateForPlayer(session, conn.playerId, timestamp, this.questions);
      const message: ServerMessage = { type: 'state', payload: projection };
      sendSafely(conn.ws, JSON.stringify(message));
    }
  }
}

function sendSafely(ws: WebSocket, frame: string): void {
  try {
    ws.send(frame);
  } catch {
    // Socket already torn down on the other side. Nothing the broadcaster
    // can recover; the registry will clean up on the 'close' handler.
  }
}
