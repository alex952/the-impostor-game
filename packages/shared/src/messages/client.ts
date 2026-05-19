/**
 * Client to server WebSocket messages.
 *
 * Every message is a JSON object discriminated by a `type` string literal.
 * The runtime guarantee is provided by `clientMessageSchema`; the compile-time
 * type is `ClientMessage`, inferred from the schema.
 *
 * Handlers on the server validate inbound frames against this schema before
 * dispatch (see ARCHITECTURE.md §5.6). The web client validates outbound
 * frames against the same schema before send (see ARCHITECTURE.md §6.3).
 *
 * TODO: replace 50 with ANSWER_MAX_CHARS once S-005 lands.
 */

import { z } from 'zod';

/** Sent immediately after the WebSocket upgrade to register the player's display name. */
export const joinMessageSchema = z.object({
  type: z.literal('join'),
  payload: z.object({
    name: z.string()
  })
});

/** Sent when a player explicitly exits a session. A disconnect without this triggers the grace window instead. */
export const leaveMessageSchema = z.object({
  type: z.literal('leave'),
  payload: z.object({})
});

/** Host-only. Asks the server to leave the lobby and begin round 1. */
export const startGameMessageSchema = z.object({
  type: z.literal('start_game'),
  payload: z.object({})
});

/**
 * Schema stub for Release 2 category voting. Accepted on the wire so older
 * clients do not break against newer servers, but not wired up in v1.
 */
export const categoryVoteMessageSchema = z.object({
  type: z.literal('category_vote'),
  payload: z.object({
    categoryId: z.string()
  })
});

/** Sent during `answering` to record the player's short answer to their own question. */
export const submitAnswerMessageSchema = z.object({
  type: z.literal('submit_answer'),
  payload: z.object({
    // TODO: replace 50 with ANSWER_MAX_CHARS once S-005 lands.
    answer: z.string().max(50)
  })
});

/** Sent during `showing_answers` once the player has finished reading and discussing. */
export const readyForVoteMessageSchema = z.object({
  type: z.literal('ready_for_vote'),
  payload: z.object({})
});

/** Sent during `voting` to preview a suspect choice. `null` means abstain. Does not lock the vote. */
export const castVoteMessageSchema = z.object({
  type: z.literal('cast_vote'),
  payload: z.object({
    suspectId: z.string().nullable()
  })
});

/** Sent during `voting` to lock in the most recently cast vote. Subsequent votes from the same player are rejected. */
export const lockVoteMessageSchema = z.object({
  type: z.literal('lock_vote'),
  payload: z.object({})
});

/** Host-only. Resets scores and rounds while keeping the player roster, returning the session to `lobby`. */
export const requestRematchMessageSchema = z.object({
  type: z.literal('request_rematch'),
  payload: z.object({})
});

/** Discriminated union of every legal client to server message. Discriminator is `type`. */
export const clientMessageSchema = z.discriminatedUnion('type', [
  joinMessageSchema,
  leaveMessageSchema,
  startGameMessageSchema,
  categoryVoteMessageSchema,
  submitAnswerMessageSchema,
  readyForVoteMessageSchema,
  castVoteMessageSchema,
  lockVoteMessageSchema,
  requestRematchMessageSchema
]);

/** Inferred TypeScript type for the client to server message union. */
export type ClientMessage = z.infer<typeof clientMessageSchema>;

export type JoinMessage = z.infer<typeof joinMessageSchema>;
export type LeaveMessage = z.infer<typeof leaveMessageSchema>;
export type StartGameMessage = z.infer<typeof startGameMessageSchema>;
export type CategoryVoteMessage = z.infer<typeof categoryVoteMessageSchema>;
export type SubmitAnswerMessage = z.infer<typeof submitAnswerMessageSchema>;
export type ReadyForVoteMessage = z.infer<typeof readyForVoteMessageSchema>;
export type CastVoteMessage = z.infer<typeof castVoteMessageSchema>;
export type LockVoteMessage = z.infer<typeof lockVoteMessageSchema>;
export type RequestRematchMessage = z.infer<typeof requestRematchMessageSchema>;
