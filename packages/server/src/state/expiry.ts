import type { GamePhase, Session } from '@impostor/shared';
import {
  EXPIRY_SWEEP_INTERVAL_MS,
  LOBBY_EMPTY_EXPIRY_MS,
  LOBBY_IDLE_EXPIRY_MS,
  MID_GAME_SILENCE_EXPIRY_MS,
  POST_GAME_RETENTION_MS
} from '@impostor/shared';
import type { ServerMessage } from '@impostor/shared';
import type { ConnectionRegistry } from './connection-registry.js';
import type { SessionStore } from './session-store.js';
import type { Broadcaster } from '../ws/broadcaster.js';
import { applyAction } from './reducer.js';

/**
 * Reasons the sweeper can decide a session has reached the end of its life.
 * Sessions in `terminal` phases are first transitioned to `cancelled` so
 * clients see a final state; only after the retention window has elapsed are
 * they purged from the store.
 */
type SweepOutcome = { kind: 'keep' } | { kind: 'expire' } | { kind: 'purge' };

const IN_GAME_PHASES: readonly GamePhase[] = [
  'answering',
  'showing_answers',
  'voting',
  'revealing'
];

export interface ExpirySweeperOptions {
  store: SessionStore;
  broadcaster: Broadcaster;
  registry: ConnectionRegistry;
  /** Injected clock for deterministic tests; defaults to `Date.now`. */
  now?: () => number;
  /** Override the sweep cadence; defaults to {@link EXPIRY_SWEEP_INTERVAL_MS}. */
  intervalMs?: number;
}

/**
 * Periodic reaper for idle and finished sessions.
 *
 * Runs a single `tick` every {@link ExpirySweeperOptions.intervalMs}. Each tick
 * walks the {@link SessionStore} once, classifies each session against the
 * expiry rules (FR-070 to FR-073) and applies the appropriate side effects:
 *
 * 1. Empty lobbies older than `LOBBY_EMPTY_EXPIRY_MS` expire.
 * 2. Populated lobbies idle for `LOBBY_IDLE_EXPIRY_MS` expire.
 * 3. In-game sessions silent for `MID_GAME_SILENCE_EXPIRY_MS` expire.
 * 4. Finished or cancelled sessions are kept readable until
 *    `POST_GAME_RETENTION_MS` has elapsed since their last activity, then
 *    purged from the store entirely.
 *
 * On expiry (1-3) the session is transitioned to `cancelled` via the reducer,
 * a final `state` snapshot is broadcast, every bound socket is sent a typed
 * `session_ended` message with reason `expired` and then closed. The cancelled
 * session itself stays in the store so the retention rule above can purge it
 * on a later sweep.
 */
export class ExpirySweeper {
  private readonly store: SessionStore;
  private readonly broadcaster: Broadcaster;
  private readonly registry: ConnectionRegistry;
  private readonly now: () => number;
  private readonly intervalMs: number;
  private handle: ReturnType<typeof setInterval> | undefined;

  constructor(options: ExpirySweeperOptions) {
    this.store = options.store;
    this.broadcaster = options.broadcaster;
    this.registry = options.registry;
    this.now = options.now ?? Date.now;
    this.intervalMs = options.intervalMs ?? EXPIRY_SWEEP_INTERVAL_MS;
  }

  start(): void {
    if (this.handle !== undefined) return;
    this.handle = setInterval(() => {
      this.tick();
    }, this.intervalMs);
    if (typeof this.handle === 'object' && this.handle !== null && 'unref' in this.handle) {
      this.handle.unref();
    }
  }

  stop(): void {
    if (this.handle === undefined) return;
    clearInterval(this.handle);
    this.handle = undefined;
  }

  /** Single-shot sweep over the store. Public so tests can drive deterministically. */
  tick(): void {
    const now = this.now();
    const codes: string[] = [];
    this.store.forEach((session) => {
      codes.push(session.code);
    });

    for (const code of codes) {
      const session = this.store.get(code);
      if (!session) continue;
      const outcome = classify(session, now);
      if (outcome.kind === 'keep') continue;
      if (outcome.kind === 'expire') {
        this.expire(session);
      } else {
        this.purge(session);
      }
    }
  }

  private expire(session: Session): void {
    const cancelled = applyAction(session, { type: 'CANCEL' }, this.now());
    this.store.set(session.code, cancelled);
    this.broadcaster.broadcast(cancelled);
    this.notifyAndCloseConnections(session.code);
  }

  private purge(session: Session): void {
    this.notifyAndCloseConnections(session.code);
    this.store.delete(session.code);
  }

  private notifyAndCloseConnections(code: string): void {
    const connections = this.registry.forSession(code);
    if (connections.length === 0) return;

    const message: ServerMessage = {
      type: 'session_ended',
      payload: { reason: 'expired' }
    };
    const frame = JSON.stringify(message);

    for (const conn of connections) {
      try {
        conn.ws.send(frame);
      } catch {
        // Socket already gone; the close below will be a no-op too.
      }
      try {
        conn.ws.close();
      } catch {
        // Closing a socket already closed by the peer can throw; ignore.
      }
      this.registry.unregister(code, conn.playerId);
    }
  }
}

function classify(session: Session, now: number): SweepOutcome {
  if (session.phase === 'finished' || session.phase === 'cancelled') {
    if (now - session.lastActivityAt > POST_GAME_RETENTION_MS) {
      return { kind: 'purge' };
    }
    return { kind: 'keep' };
  }

  if (session.phase === 'lobby') {
    if (session.players.length === 0) {
      if (now - session.createdAt > LOBBY_EMPTY_EXPIRY_MS) {
        return { kind: 'expire' };
      }
      return { kind: 'keep' };
    }
    if (now - session.lastActivityAt > LOBBY_IDLE_EXPIRY_MS) {
      return { kind: 'expire' };
    }
    return { kind: 'keep' };
  }

  if (IN_GAME_PHASES.includes(session.phase)) {
    if (now - session.lastActivityAt > MID_GAME_SILENCE_EXPIRY_MS) {
      return { kind: 'expire' };
    }
    return { kind: 'keep' };
  }

  return { kind: 'keep' };
}
