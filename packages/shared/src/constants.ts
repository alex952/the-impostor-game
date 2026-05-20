/** Minimum number of players required to start a game. */
export const MIN_PLAYERS = 3 as const;

/** Maximum number of players allowed in a single session. */
export const MAX_PLAYERS = 10 as const;

/** Total number of rounds played in a full game. */
export const TOTAL_ROUNDS = 10 as const;

/** Maximum length in characters of a player's answer text. */
export const ANSWER_MAX_CHARS = 50 as const;

/** Time a player has to submit their answer before the server auto-advances. */
export const ANSWER_TIMEOUT_MS = 90_000 as const;

/** Time the discussion phase waits for all players to mark themselves ready. */
export const DISCUSSION_READY_TIMEOUT_MS = 120_000 as const;

/** Time the voting phase waits for all votes before auto-closing. */
export const VOTE_TIMEOUT_MS = 90_000 as const;

/** Countdown shown before the reveal screen displays the result. */
export const REVEAL_COUNTDOWN_MS = 3_000 as const;

/** Pause between rounds so players can read the previous reveal. */
export const INTER_ROUND_PAUSE_MS = 8_000 as const;

/** How long an empty lobby is kept alive before the session is reaped. */
export const LOBBY_EMPTY_EXPIRY_MS = 5 * 60_000;

/** How long an idle but populated lobby is kept alive before reaping. */
export const LOBBY_IDLE_EXPIRY_MS = 10 * 60_000;

/** How long a mid-game session with no activity is kept before reaping. */
export const MID_GAME_SILENCE_EXPIRY_MS = 5 * 60_000;

/** How long a finished game's state is retained before the session is dropped. */
export const POST_GAME_RETENTION_MS = 5 * 60_000;

/** Grace window for a disconnected player to rejoin while in the lobby. */
export const RECONNECT_GRACE_LOBBY_MS = 30_000 as const;

/** Grace window for a disconnected player to rejoin during a live game. */
export const RECONNECT_GRACE_GAME_MS = 60_000 as const;

/** Interval at which the server sweeps sessions for expiry. */
export const EXPIRY_SWEEP_INTERVAL_MS = 30_000 as const;

/** Wire protocol version negotiated on connect. */
export const PROTOCOL_VERSION = 1 as const;

/** Minimum length of a player display name. */
export const DISPLAY_NAME_MIN_LENGTH = 1 as const;

/** Maximum length of a player display name. */
export const DISPLAY_NAME_MAX_LENGTH = 16 as const;

/** Number of characters in a session short code. */
export const SHORT_CODE_LENGTH = 6 as const;

/** Alphabet used to generate session short codes, excluding visually ambiguous glyphs. */
export const SHORT_CODE_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' as const;

/** Hard ceiling on a single inbound WebSocket frame, in bytes. */
export const WS_FRAME_MAX_BYTES = 8 * 1024;

/** Default per-player message rate limit, in requests per minute. */
export const RATE_LIMIT_DEFAULT_RPM = 10 as const;

/** Supported locales. The order is the order shown in the language picker. */
export const SUPPORTED_LOCALES = ['en-GB', 'es-ES'] as const;

/** Fallback locale when none is provided or the requested locale is unsupported. */
export const DEFAULT_LOCALE = 'en-GB' as const;

/** Categories safe to enable by default. No age gate. */
export const FAMILY_FRIENDLY_CATEGORIES = [
  'random',
  'food',
  'travel',
  'entertainment',
  'would_you_rather'
] as const;

/** Categories that require explicit host opt-in (18+ content). */
export const ADULT_CATEGORIES = ['adult', 'dark'] as const;

/** Every category understood by the schema. */
export const ALL_CATEGORIES = [...FAMILY_FRIENDLY_CATEGORIES, ...ADULT_CATEGORIES] as const;

/** Default category set when the host does not specify one at create time. */
export const DEFAULT_ENABLED_CATEGORIES = [...FAMILY_FRIENDLY_CATEGORIES] as const;
