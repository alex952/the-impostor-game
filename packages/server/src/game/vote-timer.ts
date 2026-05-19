import type { Player, Round, RoundOutcome, Session } from '@impostor/shared';
import { REVEAL_COUNTDOWN_MS, VOTE_TIMEOUT_MS } from '@impostor/shared';
import { applyAction } from '../state/reducer.js';
import type { SessionStore } from '../state/session-store.js';

/**
 * Structural broadcaster contract. We accept either the full {@link
 * import('../ws/broadcaster.js').Broadcaster} or any object exposing the same
 * `broadcast(session)` method. Keeps the timer decoupled from the registry.
 */
export interface VoteBroadcaster {
  broadcast(session: Session): void;
}

/**
 * Scoring function injected at construction time. Matches the signature of
 * `computeRoundOutcome` in `./scoring.ts` (S-036). Passed in by dependency
 * injection so the timer stays a pure orchestrator and tests can supply a
 * stub to assert the round/players arguments.
 */
export type ScoringFn = (round: Round, players: readonly Player[]) => RoundOutcome;

export interface VoteTimerOptions {
  store: SessionStore;
  broadcaster: VoteBroadcaster;
  scoring: ScoringFn;
  /**
   * Optional callback invoked after `REVEAL_ROUND` has been dispatched and the
   * resulting session is broadcast. Wired by `buildServer` to the
   * `EndGameOrchestrator` (S-040) which decides whether to advance to the next
   * round or end the game once the inter-round pause elapses.
   */
  onRoundRevealed?: (session: Session) => void;
  /** Injectable wall clock; defaults to `Date.now`. Used as the reducer's `now`. */
  now?: () => number;
}

/**
 * Watches lock-vote actions during the `voting` phase and drives the
 * transition into `revealing`. Two branches advance the session:
 *
 * - Every connected player has a locked entry on the current round (including
 *   null abstain entries): schedule a `REVEAL_COUNTDOWN_MS` countdown, then
 *   compute and apply the outcome.
 * - `VOTE_TIMEOUT_MS` elapses with un-locked players still outstanding: fill
 *   missing entries as null abstains via `VOTE_LOCKED` actions, then run the
 *   same 3-second countdown into the reveal.
 *
 * See ARCHITECTURE.md §5.8 "Timer subsystem" and §8.2 "Trigger sources" for
 * the matching row in the phase graph. PRD FR-044 / FR-045 set the contract.
 */
export class VoteTimer {
  private readonly store: SessionStore;
  private readonly broadcaster: VoteBroadcaster;
  private readonly scoring: ScoringFn;
  private readonly now: () => number;
  private readonly onRoundRevealed: ((session: Session) => void) | undefined;
  private readonly timeoutHandles = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly countdownHandles = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(options: VoteTimerOptions) {
    this.store = options.store;
    this.broadcaster = options.broadcaster;
    this.scoring = options.scoring;
    this.now = options.now ?? Date.now;
    this.onRoundRevealed = options.onRoundRevealed;
  }

  /**
   * Invoked by `lock-vote.ts` after each successful lock is persisted and
   * broadcast. If every connected player has now locked the collector
   * schedules the reveal countdown immediately; otherwise it ensures a
   * single voting-timeout is armed (idempotent across repeated calls).
   */
  onVoteLocked(session: Session): void {
    if (session.phase !== 'voting') return;

    if (allConnectedLocked(session)) {
      this.clearTimeoutHandle(session.code);
      this.scheduleCountdown(session.code);
      return;
    }

    if (this.timeoutHandles.has(session.code)) return;

    const handle = setTimeout(() => {
      this.timeoutHandles.delete(session.code);
      this.handleTimeout(session.code);
    }, VOTE_TIMEOUT_MS);
    this.timeoutHandles.set(session.code, handle);
  }

  /** Cancels any pending vote-window or countdown timer for `code`. Safe to call repeatedly. */
  cancel(code: string): void {
    this.clearTimeoutHandle(code);
    this.clearCountdownHandle(code);
  }

  private clearTimeoutHandle(code: string): void {
    const handle = this.timeoutHandles.get(code);
    if (handle === undefined) return;
    clearTimeout(handle);
    this.timeoutHandles.delete(code);
  }

  private clearCountdownHandle(code: string): void {
    const handle = this.countdownHandles.get(code);
    if (handle === undefined) return;
    clearTimeout(handle);
    this.countdownHandles.delete(code);
  }

  private handleTimeout(code: string): void {
    const current = this.store.get(code);
    if (!current) return;
    if (current.phase !== 'voting') return;

    const filled = fillMissingLocks(current, this.now);
    if (filled.phase !== 'voting') return;

    if (filled !== current) {
      this.store.set(code, filled);
      this.broadcaster.broadcast(filled);
    }

    this.scheduleCountdown(code);
  }

  private scheduleCountdown(code: string): void {
    if (this.countdownHandles.has(code)) return;
    const handle = setTimeout(() => {
      this.countdownHandles.delete(code);
      this.reveal(code);
    }, REVEAL_COUNTDOWN_MS);
    this.countdownHandles.set(code, handle);
  }

  private reveal(code: string): void {
    const current = this.store.get(code);
    if (!current) return;
    if (current.phase !== 'voting') return;
    const round = current.rounds[current.roundIndex];
    if (!round) return;

    const outcome = this.scoring(round, current.players);
    const next = applyAction(current, { type: 'REVEAL_ROUND', outcome }, this.now());
    if (next === current) return;
    this.store.set(code, next);
    this.broadcaster.broadcast(next);
    this.onRoundRevealed?.(next);
  }
}

/**
 * Drives `VOTE_LOCKED` with a null abstain for every connected player who has
 * not yet recorded a locked vote, returning the resulting session. The reducer
 * rejects `VOTE_LOCKED` outside `voting`, so this must run before the phase
 * flips to `revealing`.
 */
function fillMissingLocks(session: Session, now: () => number): Session {
  let working = session;
  for (const player of working.players) {
    if (!player.connected) continue;
    const r = currentRound(working);
    if (!r) break;
    if (Object.prototype.hasOwnProperty.call(r.lockedVotes, player.id)) continue;
    const next = applyAction(
      working,
      { type: 'VOTE_LOCKED', playerId: player.id, suspectId: null },
      now()
    );
    if (next === working) continue;
    working = next;
  }
  return working;
}

function currentRound(session: Session): Round | undefined {
  return session.rounds[session.roundIndex];
}

function allConnectedLocked(session: Session): boolean {
  const round = currentRound(session);
  if (!round) return false;
  const connected = session.players.filter((p) => p.connected);
  if (connected.length === 0) return false;
  return connected.every((p) => Object.prototype.hasOwnProperty.call(round.lockedVotes, p.id));
}
