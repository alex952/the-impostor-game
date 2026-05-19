import type { Round, Session } from '@impostor/shared';
import { ANSWER_TIMEOUT_MS } from '@impostor/shared';
import { applyAction } from '../state/reducer.js';
import type { SessionStore } from '../state/session-store.js';

/**
 * Structural broadcaster contract. We accept the full
 * {@link import('../ws/broadcaster.js').Broadcaster} or any object exposing
 * the same `broadcast(session)` method so the WS handler wiring can hand us
 * its bound closure without coupling to the registry.
 */
export interface AnswerBroadcaster {
  broadcast(session: Session): void;
}

export interface AnswerCollectorOptions {
  store: SessionStore;
  broadcaster: AnswerBroadcaster;
  /** Injectable wall clock; defaults to `Date.now`. Used as the reducer's `now`. */
  now?: () => number;
}

/**
 * Placeholder written for any connected player who has not submitted by the
 * time the answer timer fires. Per PRD FR-038 the placeholder is a single
 * character so the impostor is not outed by an empty answer.
 */
const PLACEHOLDER_ANSWER = '?';

/**
 * Watches submissions during the `answering` phase and drives the transition
 * to `showing_answers`. Either branch advances the session:
 *
 * - Every connected player has submitted: transition immediately and cancel
 *   any pending timer for the session.
 * - `ANSWER_TIMEOUT_MS` elapses with submissions outstanding: fill missing
 *   players' answers with {@link PLACEHOLDER_ANSWER} (via individual
 *   `SUBMIT_ANSWER` actions before the phase flip, since the reducer rejects
 *   `SUBMIT_ANSWER` outside `answering`), then transition.
 *
 * Mirrors the structure of the vote timer (S-035); see ARCHITECTURE.md §8.2
 * "Trigger sources" for the matching row in the phase graph.
 */
export class AnswerCollector {
  private readonly store: SessionStore;
  private readonly broadcaster: AnswerBroadcaster;
  private readonly now: () => number;
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(options: AnswerCollectorOptions) {
    this.store = options.store;
    this.broadcaster = options.broadcaster;
    this.now = options.now ?? Date.now;
  }

  /**
   * Invoked by `submit-answer.ts` after each successful submission is
   * persisted and broadcast. If every connected player has now answered the
   * collector advances the phase synchronously; otherwise it ensures a
   * timeout is armed (idempotent across repeated calls).
   */
  onAnswerSubmitted(session: Session): void {
    if (session.phase !== 'answering') return;

    if (allConnectedSubmitted(session)) {
      this.clearTimer(session.code);
      this.transition(session);
      return;
    }

    if (this.timers.has(session.code)) return;

    const handle = setTimeout(() => {
      this.timers.delete(session.code);
      this.handleTimeout(session.code);
    }, ANSWER_TIMEOUT_MS);
    this.timers.set(session.code, handle);
  }

  /** Cancels any pending answer timer for `code`. Safe to call repeatedly. */
  cancel(code: string): void {
    this.clearTimer(code);
  }

  private clearTimer(code: string): void {
    const handle = this.timers.get(code);
    if (handle === undefined) return;
    clearTimeout(handle);
    this.timers.delete(code);
  }

  private handleTimeout(code: string): void {
    const current = this.store.get(code);
    if (!current) return;
    if (current.phase !== 'answering') return;

    const filled = fillMissingAnswers(current, this.now);
    if (filled.phase !== 'answering') return;

    this.transition(filled);
  }

  private transition(session: Session): void {
    const next = applyAction(session, { type: 'BEGIN_SHOWING_ANSWERS' }, this.now());
    if (next === session) return;
    this.store.set(session.code, next);
    this.broadcaster.broadcast(next);
  }
}

/**
 * Drives `SUBMIT_ANSWER` for every connected player who has not yet recorded
 * an answer, returning the resulting session. The reducer rejects
 * `SUBMIT_ANSWER` outside `answering`, so this must run before
 * `BEGIN_SHOWING_ANSWERS` does the phase flip.
 */
function fillMissingAnswers(session: Session, now: () => number): Session {
  let working = session;
  for (const player of working.players) {
    if (!player.connected) continue;
    const r = currentRound(working);
    if (!r) break;
    if (Object.prototype.hasOwnProperty.call(r.answers, player.id)) continue;
    const next = applyAction(
      working,
      { type: 'SUBMIT_ANSWER', playerId: player.id, answer: PLACEHOLDER_ANSWER },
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

function allConnectedSubmitted(session: Session): boolean {
  const round = currentRound(session);
  if (!round) return false;
  const connected = session.players.filter((p) => p.connected);
  if (connected.length === 0) return false;
  return connected.every((p) => Object.prototype.hasOwnProperty.call(round.answers, p.id));
}
