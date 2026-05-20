/**
 * HTTP request and response DTOs for the Impostor game.
 *
 * These schemas describe the REST surface that sits alongside the WebSocket
 * gateway: session creation, public session info for the join screen, the
 * `/health` probe and the standard error envelope. Wire validation goes
 * through Zod; static types are derived via `z.infer` so the schema is always
 * the single source of truth.
 *
 * WebSocket message shapes live in `../messages`. Anything sent over HTTP
 * lives here.
 */

import { z } from 'zod';
import { ALL_CATEGORIES, SUPPORTED_LOCALES } from '../constants';
import type { GamePhase, Locale, QuestionCategory } from '../types';

/** All legal `GamePhase` values, kept in sync with the domain type. */
const gamePhaseValues = [
  'lobby',
  'answering',
  'showing_answers',
  'voting',
  'revealing',
  'finished',
  'cancelled'
] as const satisfies readonly GamePhase[];

const GamePhaseSchema = z.enum(gamePhaseValues);

/** Schema for the `Locale` type, kept in lockstep via a satisfies assertion. */
const localeValues = [...SUPPORTED_LOCALES] as const satisfies readonly Locale[];
export const LocaleSchema = z.enum(localeValues);

/** Schema for `QuestionCategory`, kept in lockstep via a satisfies assertion. */
const categoryValues = [...ALL_CATEGORIES] as const satisfies readonly QuestionCategory[];
export const QuestionCategorySchema = z.enum(categoryValues);

/**
 * Body of `POST /sessions`. Sent by a host who is creating a new game from
 * the landing screen. The display name is the same one that will be attached
 * to the host's `Player` record on the subsequent `join` WebSocket message.
 */
export const CreateSessionRequestSchema = z
  .object({
    hostName: z
      .string()
      .min(1, 'hostName must be at least 1 character')
      .max(16, 'hostName must be at most 16 characters'),
    /**
     * Locale the session is played in. Drives both the question pool the
     * server picks from and the language the client renders its UI in once
     * connected. Defaults to `'en-GB'` when omitted.
     */
    language: LocaleSchema.optional(),
    /**
     * Question categories the host wants enabled for this session. The
     * round-runner picks pairs from the union of these categories. Defaults
     * to all family-friendly categories when omitted. At least one category
     * must be present.
     */
    categories: z.array(QuestionCategorySchema).min(1).optional()
  })
  .strict();

/** Inferred type for {@link CreateSessionRequestSchema}. */
export type CreateSessionRequest = z.infer<typeof CreateSessionRequestSchema>;

/**
 * Response from `POST /sessions`. Returned to the host immediately after the
 * session is allocated. The `hostToken` is opaque and is replayed on the WS
 * upgrade to bind that connection to the host's player identity.
 */
export const CreateSessionResponseSchema = z
  .object({
    /** Six-character alphanumeric uppercase short code. */
    code: z
      .string()
      .length(6)
      .regex(/^[A-Z0-9]{6}$/u, 'code must be 6 uppercase alphanumeric chars'),
    /** Absolute URL the host can share or encode into a QR code. */
    joinUrl: z.string().url(),
    /** Server-generated player id for the host. */
    hostPlayerId: z.string().uuid(),
    /** Opaque token used to bind the host's WebSocket on connect. */
    hostToken: z.string().min(1)
  })
  .strict();

/** Inferred type for {@link CreateSessionResponseSchema}. */
export type CreateSessionResponse = z.infer<typeof CreateSessionResponseSchema>;

/**
 * Body of `POST /sessions/:code/join`. Sent by a player who is joining an
 * existing session via QR or short code. Mirrors the create-session flow:
 * server allocates a `Player` record and returns the credentials the joiner
 * needs in order to open a WebSocket. The display name is the one that will
 * appear in the lobby roster.
 */
export const JoinSessionRequestSchema = z
  .object({
    name: z
      .string()
      .min(1, 'name must be at least 1 character')
      .max(16, 'name must be at most 16 characters')
  })
  .strict();

/** Inferred type for {@link JoinSessionRequestSchema}. */
export type JoinSessionRequest = z.infer<typeof JoinSessionRequestSchema>;

/**
 * Response from `POST /sessions/:code/join`. Returned to the joiner once the
 * server has validated the session, name uniqueness and capacity. The `token`
 * is opaque and is replayed on the WS upgrade to bind that connection to the
 * joiner's player identity.
 */
export const JoinSessionResponseSchema = z
  .object({
    /** Server-generated player id for the joiner. */
    playerId: z.string().uuid(),
    /** Opaque token used to bind the joiner's WebSocket on connect. */
    token: z.string().min(1)
  })
  .strict();

/** Inferred type for {@link JoinSessionResponseSchema}. */
export type JoinSessionResponse = z.infer<typeof JoinSessionResponseSchema>;

/**
 * Response from `GET /sessions/:code`. Public read used by the join screen
 * to confirm a session exists before opening a WebSocket. Carries only the
 * fields that are safe to expose to anyone holding the short code.
 */
export const SessionInfoResponseSchema = z
  .object({
    /** Six-character alphanumeric uppercase short code. */
    code: z
      .string()
      .length(6)
      .regex(/^[A-Z0-9]{6}$/u, 'code must be 6 uppercase alphanumeric chars'),
    /** Current phase, useful for showing whether a game is in progress. */
    phase: GamePhaseSchema,
    /** Number of players currently in the session. */
    playerCount: z.number().int().nonnegative(),
    /** Capacity cap, sourced from the shared `MAX_PLAYERS` constant. */
    maxPlayers: z.number().int().positive(),
    /**
     * `true` if the session is known to the store, `false` if the code does
     * not resolve. Allows the join screen to render a friendly not-found
     * state without relying on the HTTP status code alone.
     */
    exists: z.boolean()
  })
  .strict();

/** Inferred type for {@link SessionInfoResponseSchema}. */
export type SessionInfoResponse = z.infer<typeof SessionInfoResponseSchema>;

/**
 * Response from `GET /health`. Consumed by the platform health check and
 * surfaces a handful of in-process counters used for ad-hoc inspection.
 * `status` is `'degraded'` if any subsystem is unhealthy but the server is
 * still able to accept connections.
 */
export const HealthResponseSchema = z
  .object({
    status: z.enum(['ok', 'degraded']),
    /** Seconds since the process started. */
    uptimeSeconds: z.number().nonnegative(),
    /** Count of sessions currently held by the in-memory store. */
    activeSessions: z.number().int().nonnegative(),
    /** Count of currently bound WebSocket connections across all sessions. */
    connectedClients: z.number().int().nonnegative()
  })
  .strict();

/** Inferred type for {@link HealthResponseSchema}. */
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

/**
 * Standard error body for every HTTP failure response. The `code` is a short
 * machine-readable identifier (e.g. `'rate_limited'`, `'not_found'`) and the
 * `message` is a human-readable description suitable for surfacing inline on
 * the client. Validation errors and 4xx/5xx responses share this shape.
 */
export const ErrorEnvelopeSchema = z
  .object({
    code: z.string().min(1),
    message: z.string().min(1)
  })
  .strict();

/** Inferred type for {@link ErrorEnvelopeSchema}. */
export type ErrorEnvelope = z.infer<typeof ErrorEnvelopeSchema>;
