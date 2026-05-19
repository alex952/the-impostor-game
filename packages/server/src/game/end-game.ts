import type { Session } from '@impostor/shared';
import { INTER_ROUND_PAUSE_MS, TOTAL_ROUNDS } from '@impostor/shared';
import { applyAction } from '../state/reducer.js';
import type { SessionStore } from '../state/session-store.js';

/**
 * Structural broadcaster contract. We accept either the full {@link
 * import('../ws/broadcaster.js').Broadcaster} or any object exposing the same
 * `broadcast(session)` method. Keeps the orchestrator decoupled from the
 * connection registry.
 */
export interface EndGameBroadcaster {
  broadcast(session: Session): void;
}

/**
 * Closure that begins the next round. Identical signature to the closure
 * already used by the dispatcher (`buildServer` wires the same one in here).
 * Returns the post-`BEGIN_ROUND` session so callers don't have to re-read
 * the store.
 */
export type BeginRoundFn = (session: Session) => Session;

export interface EndGameOrchestratorOptions {
  store: SessionStore;
  broadcaster: EndGameBroadcaster;
  beginRound: BeginRoundFn;
  /** Injectable wall clock; defaults to `Date.now`. Used as the reducer's `now`. */
  now?: () => number;
}

/**
 * Orchestrates the inter-round pause after each reveal.
 *
 * Two branches advance the session once the pause elapses:
 *
 * - Non-final round (`roundIndex < TOTAL_ROUNDS - 1`): dispatch `NEXT_ROUND`
 *   to clear the reveal phase, then delegate to `beginRound` to pick the next
 *   impostor and question pair. `beginRound` writes the post-`BEGIN_ROUND`
 *   session to the store and broadcasts on our behalf.
 * - Final round (`roundIndex === TOTAL_ROUNDS - 1`): dispatch `END_GAME` to
 *   transition the session into `finished`. The projector already builds the
 *   `finalStandings` array from `session.scores` for clients to render.
 *
 * See ARCHITECTURE.md §8.1 (round sequence) and §8.2 (NEXT_ROUND vs END_GAME
 * trigger sources). PRD FR-060 to FR-062 set the contract.
 */
export class EndGameOrchestrator {
  private readonly store: SessionStore;
  private readonly broadcaster: EndGameBroadcaster;
  private readonly beginRound: BeginRoundFn;
  private readonly now: () => number;
  private readonly pauseHandles = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(options: EndGameOrchestratorOptions) {
    this.store = options.store;
    this.broadcaster = options.broadcaster;
    this.beginRound = options.beginRound;
    this.now = options.now ?? Date.now;
  }

  /**
   * Invoked by `VoteTimer` immediately after `REVEAL_ROUND` is dispatched and
   * the resulting session is broadcast. Schedules a single inter-round pause
   * per session; repeat calls before the timer fires are a no-op.
   *
   * TODO(wave-6): wire host skip from the Reveal screen to call `cancel` then
   * immediately invoke the post-pause logic, so the host can short-circuit the
   * pause once everyone has read the result.
   */
  onRoundRevealed(session: Session): void {
    if (session.phase !== 'revealing') return;
    if (this.pauseHandles.has(session.code)) return;

    const code = session.code;
    const handle = setTimeout(() => {
      this.pauseHandles.delete(code);
      this.advance(code);
    }, INTER_ROUND_PAUSE_MS);
    this.pauseHandles.set(code, handle);
  }

  /** Cancels any pending inter-round timer for `code`. Safe to call repeatedly. */
  cancel(code: string): void {
    const handle = this.pauseHandles.get(code);
    if (handle === undefined) return;
    clearTimeout(handle);
    this.pauseHandles.delete(code);
  }

  private advance(code: string): void {
    const current = this.store.get(code);
    if (!current) return;
    if (current.phase !== 'revealing') return;

    if (current.roundIndex < TOTAL_ROUNDS - 1) {
      this.advanceToNextRound(current);
      return;
    }

    this.advanceToFinished(current);
  }

  private advanceToNextRound(session: Session): void {
    const cleared = applyAction(session, { type: 'NEXT_ROUND' }, this.now());
    if (cleared === session) return;
    this.store.set(session.code, cleared);
    this.beginRound(cleared);
  }

  private advanceToFinished(session: Session): void {
    // TODO(PRD FR-061): sudden-death rounds are not implemented for v1. Ties
    // at the top of `session.scores` currently surface as multiple winners
    // with the same score. A future wave will introduce a tie-break round
    // that uses the same flow as a regular round and counts as a +1 round.
    const finished = applyAction(session, { type: 'END_GAME' }, this.now());
    if (finished === session) return;
    this.store.set(session.code, finished);
    this.broadcaster.broadcast(finished);
  }
}
