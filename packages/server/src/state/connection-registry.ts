import type { WebSocket } from 'ws';

/** One bound WebSocket for a player in a session. */
export interface RegisteredConnection {
  playerId: string;
  ws: WebSocket;
}

/**
 * In-process map of `(sessionCode, playerId) -> WebSocket`. A second
 * registration for the same key closes the prior socket; this is what makes
 * a refresh-and-reconnect on the same player cleanly replace the old socket
 * instead of leaving it hanging.
 */
export class ConnectionRegistry {
  private readonly sessions = new Map<string, Map<string, WebSocket>>();

  register(code: string, playerId: string, ws: WebSocket): void {
    let perSession = this.sessions.get(code);
    if (!perSession) {
      perSession = new Map();
      this.sessions.set(code, perSession);
    }
    const prior = perSession.get(playerId);
    if (prior && prior !== ws) {
      try {
        prior.close();
      } catch {
        // Closing a socket already closed by the peer can throw; ignore.
      }
    }
    perSession.set(playerId, ws);
  }

  unregister(code: string, playerId: string): void {
    const perSession = this.sessions.get(code);
    if (!perSession) return;
    perSession.delete(playerId);
    if (perSession.size === 0) {
      this.sessions.delete(code);
    }
  }

  get(code: string, playerId: string): WebSocket | undefined {
    return this.sessions.get(code)?.get(playerId);
  }

  forSession(code: string): RegisteredConnection[] {
    const perSession = this.sessions.get(code);
    if (!perSession) return [];
    return [...perSession.entries()].map(([playerId, ws]) => ({ playerId, ws }));
  }

  /** Total number of currently bound sockets across all sessions. */
  totalConnections(): number {
    let count = 0;
    for (const perSession of this.sessions.values()) {
      count += perSession.size;
    }
    return count;
  }
}
