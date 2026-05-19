import type { GamePhase } from '@impostor/shared';
import { RECONNECT_GRACE_GAME_MS, RECONNECT_GRACE_LOBBY_MS } from '@impostor/shared';
import type { Broadcaster } from '../ws/broadcaster.js';
import { applyAction } from './reducer.js';
import type { SessionStore } from './session-store.js';

export interface ReconnectTrackerOptions {
  store: SessionStore;
  broadcaster: Broadcaster;
  /** Injected clock for deterministic tests; defaults to `Date.now`. */
  now?: () => number;
  /** Override the lobby grace window; defaults to {@link RECONNECT_GRACE_LOBBY_MS}. */
  lobbyGraceMs?: number;
  /** Override the in-game grace window; defaults to {@link RECONNECT_GRACE_GAME_MS}. */
  gameGraceMs?: number;
}

const TERMINAL_PHASES: ReadonlySet<GamePhase> = new Set(['finished', 'cancelled']);

/**
 * Owns per-player eviction timers triggered by WebSocket disconnects.
 *
 * On disconnect a {@link setTimeout} is scheduled. The duration is the lobby
 * grace window for sessions still in `lobby`, the in-game grace window for any
 * active phase, and nothing at all for terminal phases (the session is over,
 * eviction would be meaningless). Reconnects cancel the pending timer; if the
 * timer fires and the player is still present and still `connected: false`,
 * `PLAYER_LEAVE` is dispatched, the session is written back to the store and
 * the new snapshot is broadcast.
 *
 * Timer state is keyed by `(code, playerId)`. Repeated disconnects for the
 * same player are idempotent: any prior pending timer is cleared before a new
 * one is scheduled.
 */
export class ReconnectTracker {
  private readonly store: SessionStore;
  private readonly broadcaster: Broadcaster;
  private readonly now: () => number;
  private readonly lobbyGraceMs: number;
  private readonly gameGraceMs: number;
  private readonly timers = new Map<string, Map<string, ReturnType<typeof setTimeout>>>();

  constructor(options: ReconnectTrackerOptions) {
    this.store = options.store;
    this.broadcaster = options.broadcaster;
    this.now = options.now ?? Date.now;
    this.lobbyGraceMs = options.lobbyGraceMs ?? RECONNECT_GRACE_LOBBY_MS;
    this.gameGraceMs = options.gameGraceMs ?? RECONNECT_GRACE_GAME_MS;
  }

  /**
   * Schedule eviction for a player that has just disconnected. No-op if the
   * session is gone, the player has been removed, or the session is in a
   * terminal phase. Cancels any prior timer for the same player so consecutive
   * disconnects do not stack.
   */
  onPlayerDisconnected(code: string, playerId: string): void {
    const session = this.store.get(code);
    if (!session) return;
    if (TERMINAL_PHASES.has(session.phase)) return;
    if (!session.players.some((p) => p.id === playerId)) return;

    this.clearTimer(code, playerId);

    const delay = session.phase === 'lobby' ? this.lobbyGraceMs : this.gameGraceMs;
    const handle = setTimeout(() => this.evict(code, playerId), delay);
    if (typeof handle === 'object' && handle !== null && 'unref' in handle) {
      handle.unref();
    }

    let perSession = this.timers.get(code);
    if (!perSession) {
      perSession = new Map();
      this.timers.set(code, perSession);
    }
    perSession.set(playerId, handle);
  }

  /** Cancel any pending eviction for the player. Safe to call when no timer is scheduled. */
  onPlayerConnected(code: string, playerId: string): void {
    this.clearTimer(code, playerId);
  }

  /**
   * Clear timers for teardown. With no `playerId`, every pending timer for the
   * session is dropped (used by session-end paths); with a `playerId`, only
   * that player's timer is cleared.
   */
  cancel(code: string, playerId?: string): void {
    if (playerId !== undefined) {
      this.clearTimer(code, playerId);
      return;
    }
    const perSession = this.timers.get(code);
    if (!perSession) return;
    for (const handle of perSession.values()) {
      clearTimeout(handle);
    }
    this.timers.delete(code);
  }

  private evict(code: string, playerId: string): void {
    this.removeTimerEntry(code, playerId);

    const session = this.store.get(code);
    if (!session) return;
    const player = session.players.find((p) => p.id === playerId);
    if (!player) return;
    if (player.connected) return;

    const next = applyAction(session, { type: 'PLAYER_LEAVE', playerId }, this.now());
    if (next === session) return;
    this.store.set(code, next);
    this.broadcaster.broadcast(next);
  }

  private clearTimer(code: string, playerId: string): void {
    const perSession = this.timers.get(code);
    if (!perSession) return;
    const handle = perSession.get(playerId);
    if (handle === undefined) return;
    clearTimeout(handle);
    perSession.delete(playerId);
    if (perSession.size === 0) {
      this.timers.delete(code);
    }
  }

  private removeTimerEntry(code: string, playerId: string): void {
    const perSession = this.timers.get(code);
    if (!perSession) return;
    perSession.delete(playerId);
    if (perSession.size === 0) {
      this.timers.delete(code);
    }
  }
}
