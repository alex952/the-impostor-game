/**
 * Server to client WebSocket messages.
 *
 * Every message is a JSON object discriminated by a `type` string literal.
 * The runtime guarantee is provided by `serverMessageSchema`; the compile-time
 * type is `ServerMessage`, inferred from the schema.
 *
 * The `state` message carries a per-player projection of the session
 * (`ClientVisibleState` from `../types`). It is rebroadcast whenever state
 * changes; clients render whatever the latest snapshot says (see
 * ARCHITECTURE.md §5.7 and ADR-006).
 */

import { z } from 'zod';
import type {
  ClientVisibleState,
  FinalStanding,
  GamePhase,
  Locale,
  Player,
  QuestionCategory,
  RoundOutcome,
  RoundReveal
} from '../types';
import { ALL_CATEGORIES } from '../constants';

/** Mirror of `GamePhase` from `../types/domain`. */
const gamePhaseSchema: z.ZodType<GamePhase> = z.union([
  z.literal('lobby'),
  z.literal('answering'),
  z.literal('showing_answers'),
  z.literal('voting'),
  z.literal('revealing'),
  z.literal('finished'),
  z.literal('cancelled')
]);

/** Mirror of `Locale` from `../types/domain`. */
const localeSchema: z.ZodType<Locale> = z.union([z.literal('en-GB'), z.literal('es-ES')]);

/** Mirror of `QuestionCategory` from `../types/domain`. */
const categoryValuesForMessages = [
  ...ALL_CATEGORIES
] as const satisfies readonly QuestionCategory[];
const categorySchema: z.ZodType<QuestionCategory> = z.enum(categoryValuesForMessages);

/** Mirror of `Player` from `../types/domain`. */
const playerSchema: z.ZodType<Player> = z.object({
  id: z.string(),
  name: z.string(),
  connected: z.boolean(),
  joinedAt: z.number()
});

/** Mirror of `RoundOutcome` from `../types/domain`. */
const roundOutcomeSchema: z.ZodType<RoundOutcome> = z.object({
  winner: z.union([z.literal('group'), z.literal('impostor')]),
  scoreDelta: z.record(z.string(), z.number())
});

/** Mirror of `RoundReveal` from `../types/domain`. */
const roundRevealSchema: z.ZodType<RoundReveal> = z.object({
  impostorPlayerId: z.string(),
  groupQuestion: z.string(),
  impostorQuestion: z.string(),
  lockedVotes: z.record(z.string(), z.string().nullable()),
  outcome: roundOutcomeSchema
});

/** Mirror of `FinalStanding` from `../types/domain`. */
const finalStandingSchema: z.ZodType<FinalStanding> = z.object({
  playerId: z.string(),
  score: z.number()
});

/**
 * Mirror of `ClientVisibleState` from `../types/domain`. Kept structurally in
 * sync with the TS interface so that consumers can rely on `z.infer` matching
 * the hand-written type.
 */
const clientVisibleStateSchema: z.ZodType<ClientVisibleState> = z.object({
  protocol: z.number(),
  code: z.string(),
  phase: gamePhaseSchema,
  hostPlayerId: z.string(),
  players: z.array(playerSchema),
  selfId: z.string(),
  roundIndex: z.number(),
  language: localeSchema,
  enabledCategories: z.array(categorySchema),
  myQuestion: z.string().optional(),
  myAnswer: z.string().optional(),
  answersSubmittedCount: z.number().optional(),
  readyForVoteCount: z.number().optional(),
  votesLockedCount: z.number().optional(),
  answers: z.record(z.string(), z.string()).optional(),
  reveal: roundRevealSchema.optional(),
  scores: z.record(z.string(), z.number()),
  finalStandings: z.array(finalStandingSchema).optional(),
  serverTime: z.number(),
  countdownEndsAt: z.number().optional()
});

/** Sent whenever session state changes. Carries the full per-player projected snapshot. */
export const stateMessageSchema = z.object({
  type: z.literal('state'),
  payload: clientVisibleStateSchema
});

/** Sent when a client message is invalid or rejected as an illegal action. */
export const errorMessageSchema = z.object({
  type: z.literal('error'),
  payload: z.object({
    code: z.string(),
    message: z.string()
  })
});

/** Sent when a player is removed from the session by capacity, timeout or host action. */
export const kickedMessageSchema = z.object({
  type: z.literal('kicked'),
  payload: z.object({
    reason: z.string()
  })
});

/** Sent to every client when the session is torn down. The reason indicates which expiry or cancellation path fired. */
export const sessionEndedMessageSchema = z.object({
  type: z.literal('session_ended'),
  payload: z.object({
    reason: z.union([z.literal('expired'), z.literal('host_cancelled'), z.literal('error')])
  })
});

/** Discriminated union of every legal server to client message. Discriminator is `type`. */
export const serverMessageSchema = z.discriminatedUnion('type', [
  stateMessageSchema,
  errorMessageSchema,
  kickedMessageSchema,
  sessionEndedMessageSchema
]);

/** Inferred TypeScript type for the server to client message union. */
export type ServerMessage = z.infer<typeof serverMessageSchema>;

export type StateMessage = z.infer<typeof stateMessageSchema>;
export type ErrorMessage = z.infer<typeof errorMessageSchema>;
export type KickedMessage = z.infer<typeof kickedMessageSchema>;
export type SessionEndedMessage = z.infer<typeof sessionEndedMessageSchema>;
