/**
 * Domain types for the Impostor game.
 *
 * Pure data, no behaviour. Both server and client reference these types.
 * The server reducer is the only thing that mutates a `Session`; the client
 * mirrors server-pushed `ClientVisibleState` snapshots.
 *
 * This file is the foundation for `../messages` (wire messages) and `../http`
 * (REST DTOs). Treat as frozen once merged unless explicitly versioned.
 */

/** Every legal game phase. */
export type GamePhase =
  | 'lobby'
  | 'answering'
  | 'showing_answers'
  | 'voting'
  | 'revealing'
  | 'finished'
  | 'cancelled';

/**
 * Locale of a session. Drives both the language of the question pool the
 * server selects from and the language the client renders its UI in once a
 * session is joined. The pre-session UI uses the user's stored locale
 * (falling back to the browser locale).
 */
export type Locale = 'en-GB' | 'es-ES';

/**
 * Question category. The host picks one or more enabled categories at session
 * creation; the round-runner picks pairs from the union of enabled categories.
 *
 * - `random` is the legacy general-purpose pool (carries 205 pairs from v1).
 * - `food`, `travel`, `entertainment`, `would_you_rather` are family-friendly.
 * - `adult` and `dark` are 18+ and require explicit host opt-in.
 */
export type QuestionCategory =
  | 'random'
  | 'food'
  | 'travel'
  | 'entertainment'
  | 'would_you_rather'
  | 'adult'
  | 'dark';

/** A player in a session. */
export interface Player {
  /** Server-generated UUID v4. Stable across reconnects. */
  id: string;
  /** Display name, 1-16 chars, unique within the session. */
  name: string;
  /** Whether a WebSocket is currently bound to this player. */
  connected: boolean;
  /** Epoch ms at which the player joined the session. */
  joinedAt: number;
}

/** Outcome of a completed round. */
export interface RoundOutcome {
  /** Which side won the round. */
  winner: 'group' | 'impostor';
  /** Score delta applied at reveal, keyed by player id. */
  scoreDelta: Record<string, number>;
}

/** A single round of the game. */
export interface Round {
  /** Zero-based round index, 0..TOTAL_ROUNDS-1. */
  index: number;
  /** Category drawn for the round. Always 'random' in v1. */
  category: string;
  /** Question id served to non-impostors. */
  groupQuestionId: string;
  /** Question id served to the impostor. */
  impostorQuestionId: string;
  /** Player id of the impostor for this round. */
  impostorPlayerId: string;
  /** Submitted answers keyed by player id, populated during `answering`. */
  answers: Record<string, string>;
  /** Player ids who have signalled ready-to-vote during `showing_answers`. */
  readyForVote: string[];
  /** Tentative votes, voter id -> suspect id (or null for abstain). */
  votes: Record<string, string | null>;
  /** Locked votes, voter id -> suspect id (or null for abstain). */
  lockedVotes: Record<string, string | null>;
  /** Outcome, set after `revealing`. */
  outcome?: RoundOutcome;
  /** Epoch ms at which this round began. */
  startedAt: number;
}

/** Authoritative session state. Lives in server memory only. */
export interface Session {
  /** Six-character alphanumeric uppercase short code. */
  code: string;
  /** Epoch ms at which the session was created. */
  createdAt: number;
  /** Current phase. */
  phase: GamePhase;
  /** Player id of the host. */
  hostPlayerId: string;
  /** Players in join order. */
  players: Player[];
  /** Index of the current round, 0..TOTAL_ROUNDS-1. */
  roundIndex: number;
  /** Completed and in-progress rounds. */
  rounds: Round[];
  /** Running scores, keyed by player id. */
  scores: Record<string, number>;
  /** Epoch ms of the most recent activity; drives expiry. */
  lastActivityAt: number;
  /** Locale chosen by the host at session creation. */
  language: Locale;
  /** Categories the host enabled at session creation. Always non-empty. */
  enabledCategories: QuestionCategory[];
}

/** Final standings entry, used at game over. */
export interface FinalStanding {
  playerId: string;
  score: number;
}

/** Reveal payload, only present during `revealing` and `finished`. */
export interface RoundReveal {
  impostorPlayerId: string;
  groupQuestion: string;
  impostorQuestion: string;
  lockedVotes: Record<string, string | null>;
  outcome: RoundOutcome;
}

/**
 * Client-visible projection of a session for a specific player.
 *
 * Produced by the server-side projector before broadcast. Per-player so that
 * each client sees only what it is allowed to see (own question, own answer,
 * counts but not contents of others' submissions, etc).
 */
export interface ClientVisibleState {
  /** Wire-protocol version. v1 = 1. */
  protocol: number;
  /** Short code of the session. */
  code: string;
  /** Current phase. */
  phase: GamePhase;
  /** Player id of the host. */
  hostPlayerId: string;
  /** Roster. */
  players: Player[];
  /** Player id of the recipient of this projection. */
  selfId: string;
  /** Index of the current round, 0..TOTAL_ROUNDS-1. */
  roundIndex: number;
  /** Locale the session is running in; clients render UI in this locale. */
  language: Locale;
  /** Categories the host enabled. Exposed so the client can show them in the lobby. */
  enabledCategories: QuestionCategory[];
  /** The recipient's own question for the current round, if applicable. */
  myQuestion?: string;
  /** The recipient's own submitted answer (mirrored back once submitted). */
  myAnswer?: string;
  /** Number of players who have submitted an answer this round. */
  answersSubmittedCount?: number;
  /** Number of players who have signalled ready-to-vote. */
  readyForVoteCount?: number;
  /** Number of players who have locked a vote. */
  votesLockedCount?: number;
  /**
   * Answers keyed by player id. During `showing_answers` and beyond, the
   * projector includes every player's answer; during earlier phases this is
   * either undefined or contains only the recipient's own entry.
   */
  answers?: Record<string, string>;
  /** Reveal payload, only present during `revealing` and `finished`. */
  reveal?: RoundReveal;
  /** Running scores keyed by player id. */
  scores: Record<string, number>;
  /** Final standings, only present in `finished`. */
  finalStandings?: FinalStanding[];
  /** Server timestamp at the time of this snapshot (epoch ms). */
  serverTime: number;
  /** Epoch ms at which an active countdown ends; absent if none. */
  countdownEndsAt?: number;
}
