import type { Player, RoundOutcome } from '@impostor/shared';

/**
 * Discriminated union of every action the reducer accepts.
 *
 * The reducer is pure: it does not choose impostors, pick question pairs or
 * compute outcomes. Those decisions are made elsewhere (round-runner, scoring)
 * and passed in as action payloads. Keeping the reducer dependency-free is
 * what makes the state machine cheap to test in isolation.
 */
export type Action =
  | PlayerJoinAction
  | PlayerLeaveAction
  | PlayerConnectAction
  | PlayerDisconnectAction
  | StartGameAction
  | BeginRoundAction
  | SubmitAnswerAction
  | BeginShowingAnswersAction
  | PlayerReadyAction
  | BeginVotingAction
  | VoteTentativeAction
  | VoteLockedAction
  | RevealRoundAction
  | NextRoundAction
  | EndGameAction
  | CancelAction;

/** A new player joins the session. Legal only in the `lobby` phase. */
export interface PlayerJoinAction {
  type: 'PLAYER_JOIN';
  player: Player;
}

/** A player leaves or is removed. Legal in every phase. */
export interface PlayerLeaveAction {
  type: 'PLAYER_LEAVE';
  playerId: string;
}

/**
 * A player's WebSocket has connected. Flips `connected: true` on the player
 * record so downstream presence checks (answer-collector, vote-timer) treat
 * them as present. Idempotent.
 */
export interface PlayerConnectAction {
  type: 'PLAYER_CONNECT';
  playerId: string;
}

/**
 * A player's WebSocket has disconnected. Flips `connected: false`. Does not
 * remove the player; the reconnect grace window (S-070, future) decides
 * whether to evict them. Idempotent.
 */
export interface PlayerDisconnectAction {
  type: 'PLAYER_DISCONNECT';
  playerId: string;
}

/** Host signals "start". Transitions lobby -> answering once round payload arrives. */
export interface StartGameAction {
  type: 'START_GAME';
}

/**
 * Initialise round `index` with the impostor and question pair selected by the
 * round-runner. Transitions the session into the `answering` phase.
 */
export interface BeginRoundAction {
  type: 'BEGIN_ROUND';
  index: number;
  category: string;
  groupQuestionId: string;
  impostorQuestionId: string;
  impostorPlayerId: string;
}

/** Record a player's answer. Legal only in `answering`. */
export interface SubmitAnswerAction {
  type: 'SUBMIT_ANSWER';
  playerId: string;
  answer: string;
}

/** Transition `answering` -> `showing_answers`. */
export interface BeginShowingAnswersAction {
  type: 'BEGIN_SHOWING_ANSWERS';
}

/** Record a player's "ready to vote" flag during `showing_answers`. */
export interface PlayerReadyAction {
  type: 'PLAYER_READY';
  playerId: string;
}

/** Transition `showing_answers` -> `voting`. */
export interface BeginVotingAction {
  type: 'BEGIN_VOTING';
}

/** Record a tentative vote during `voting`. `suspectId` is null for abstain. */
export interface VoteTentativeAction {
  type: 'VOTE_TENTATIVE';
  playerId: string;
  suspectId: string | null;
}

/** Lock a vote during `voting`. Locked votes cannot be changed. */
export interface VoteLockedAction {
  type: 'VOTE_LOCKED';
  playerId: string;
  suspectId: string | null;
}

/**
 * Apply the round outcome computed by the scoring module and transition to
 * `revealing`. Carries the score delta to apply to running totals.
 */
export interface RevealRoundAction {
  type: 'REVEAL_ROUND';
  outcome: RoundOutcome;
}

/** Advance to the next round. Transitions `revealing` -> `answering`-ready (still `revealing` until `BEGIN_ROUND`). */
export interface NextRoundAction {
  type: 'NEXT_ROUND';
}

/** Transition `revealing` -> `finished` after the last round. */
export interface EndGameAction {
  type: 'END_GAME';
}

/** Host or expiry cancellation. Legal in any phase except `cancelled`. */
export interface CancelAction {
  type: 'CANCEL';
}
