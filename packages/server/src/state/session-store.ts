import { randomUUID, randomBytes } from 'node:crypto';
import type { Locale, Player, QuestionCategory, Session } from '@impostor/shared';
import {
  DEFAULT_ENABLED_CATEGORIES,
  DEFAULT_LOCALE,
  SHORT_CODE_CHARSET,
  SHORT_CODE_LENGTH
} from '@impostor/shared';

/**
 * Thrown when short-code generation exhausts its retry budget. Five collisions
 * in a row indicates either an astronomically saturated store or a broken RNG;
 * either way, the caller should surface this as an internal error rather than
 * silently retry forever.
 */
export class ShortCodeCollisionError extends Error {
  constructor(attempts: number) {
    super(`Failed to allocate a unique short code after ${attempts} attempts`);
    this.name = 'ShortCodeCollisionError';
  }
}

const MAX_SHORT_CODE_ATTEMPTS = 5;
const HOST_TOKEN_BYTES = 32;

/** Result of {@link SessionStore.create}. */
export interface CreatedSession {
  session: Session;
  hostToken: string;
}

/** Pluggable dependencies, injectable for deterministic tests. */
export interface SessionStoreOptions {
  generateCode?: () => string;
  generatePlayerId?: () => string;
  generateToken?: () => string;
}

/**
 * Server-internal record bound to a session. Holds secrets (per-player tokens)
 * that must never appear on the wire. Kept alongside the session map so the
 * authoritative {@link Session} stays a pure-data projection of game state.
 */
interface SessionRecord {
  session: Session;
  playerTokens: Map<string, string>;
}

/**
 * In-process store of every live session, keyed by short code. Mutation goes
 * through the reducer; this class owns only allocation, lookup and deletion.
 */
export class SessionStore {
  private readonly records = new Map<string, SessionRecord>();
  private readonly generateCode: () => string;
  private readonly generatePlayerId: () => string;
  private readonly generateToken: () => string;

  constructor(options: SessionStoreOptions = {}) {
    this.generateCode = options.generateCode ?? defaultGenerateShortCode;
    this.generatePlayerId = options.generatePlayerId ?? randomUUID;
    this.generateToken = options.generateToken ?? defaultGenerateToken;
  }

  /**
   * Create a session with a freshly allocated short code and host player.
   * Returns the host's opaque token so the caller can issue it to the client.
   * `language` defaults to {@link DEFAULT_LOCALE} when the caller omits it.
   * `enabledCategories` defaults to {@link DEFAULT_ENABLED_CATEGORIES} when
   * omitted and must contain at least one category.
   */
  create(
    hostName: string,
    now: number,
    language: Locale = DEFAULT_LOCALE,
    enabledCategories: readonly QuestionCategory[] = DEFAULT_ENABLED_CATEGORIES
  ): CreatedSession {
    if (enabledCategories.length === 0) {
      throw new Error('enabledCategories must contain at least one category');
    }

    const code = this.allocateCode();
    const hostId = this.generatePlayerId();
    const hostToken = this.generateToken();

    const host: Player = {
      id: hostId,
      name: hostName,
      connected: false,
      joinedAt: now
    };

    const session: Session = {
      code,
      createdAt: now,
      phase: 'lobby',
      hostPlayerId: hostId,
      players: [host],
      roundIndex: 0,
      rounds: [],
      scores: { [hostId]: 0 },
      lastActivityAt: now,
      language,
      enabledCategories: [...enabledCategories]
    };

    const record: SessionRecord = {
      session,
      playerTokens: new Map([[hostId, hostToken]])
    };
    this.records.set(code, record);

    return { session, hostToken };
  }

  get(code: string): Session | undefined {
    return this.records.get(code)?.session;
  }

  /**
   * Replace the stored session for `code`. The reducer returns fresh objects
   * every transition, so handlers write the result back here.
   */
  set(code: string, session: Session): void {
    const record = this.records.get(code);
    if (!record) {
      return;
    }
    record.session = session;
  }

  /** Look up the secret token issued to a given player. */
  getPlayerToken(code: string, playerId: string): string | undefined {
    return this.records.get(code)?.playerTokens.get(playerId);
  }

  /** Record a new token for a player (used as players join later in the lifecycle). */
  setPlayerToken(code: string, playerId: string, token: string): void {
    this.records.get(code)?.playerTokens.set(playerId, token);
  }

  delete(code: string): boolean {
    return this.records.delete(code);
  }

  forEach(fn: (session: Session) => void): void {
    for (const record of this.records.values()) {
      fn(record.session);
    }
  }

  count(): number {
    return this.records.size;
  }

  private allocateCode(): string {
    for (let attempt = 0; attempt < MAX_SHORT_CODE_ATTEMPTS; attempt += 1) {
      const code = this.generateCode();
      if (!this.records.has(code)) {
        return code;
      }
    }
    throw new ShortCodeCollisionError(MAX_SHORT_CODE_ATTEMPTS);
  }
}

function defaultGenerateShortCode(): string {
  const bytes = randomBytes(SHORT_CODE_LENGTH);
  const charset = SHORT_CODE_CHARSET;
  let out = '';
  for (let i = 0; i < SHORT_CODE_LENGTH; i += 1) {
    const byte = bytes[i] ?? 0;
    out += charset[byte % charset.length];
  }
  return out;
}

function defaultGenerateToken(): string {
  return randomBytes(HOST_TOKEN_BYTES).toString('base64url');
}
