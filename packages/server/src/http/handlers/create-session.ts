import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  CreateSessionRequestSchema,
  RATE_LIMIT_DEFAULT_RPM,
  type CreateSessionResponse,
  type ErrorEnvelope
} from '@impostor/shared';
import type { SessionStore } from '../../state/session-store.js';

export interface CreateSessionDeps {
  store: SessionStore;
  /** Injectable clock for deterministic tests. */
  now?: () => number;
}

const RATE_LIMIT_WINDOW_MS = 60_000;

/**
 * Minimal per-IP token bucket used until S-072 lands a dedicated rate-limit
 * module. Inlined here on purpose: the helper is small, the route is the only
 * caller, and isolating it makes the eventual swap a one-file change.
 *
 * TODO(S-072): replace with the shared rate-limit module.
 */
interface BucketState {
  tokens: number;
  /** Wall-clock ms when this bucket last refilled to capacity. */
  windowStart: number;
}

interface TokenBucket {
  /**
   * Returns the number of seconds the caller must wait before retrying, or
   * `null` if a token was successfully consumed.
   */
  take(key: string, nowMs: number): number | null;
}

function createTokenBucket(capacity: number, windowMs: number): TokenBucket {
  const buckets = new Map<string, BucketState>();
  return {
    take(key, nowMs) {
      const existing = buckets.get(key);
      if (!existing || nowMs - existing.windowStart >= windowMs) {
        buckets.set(key, { tokens: capacity - 1, windowStart: nowMs });
        return null;
      }
      if (existing.tokens > 0) {
        existing.tokens -= 1;
        return null;
      }
      const elapsed = nowMs - existing.windowStart;
      const retryMs = Math.max(0, windowMs - elapsed);
      return Math.max(1, Math.ceil(retryMs / 1000));
    }
  };
}

function clientIp(req: FastifyRequest): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) {
      return first;
    }
  }
  return req.ip;
}

function resolveJoinUrl(req: FastifyRequest, code: string): string {
  const hostHeader = req.headers.host ?? 'localhost';
  const protoHeader = req.headers['x-forwarded-proto'];
  let proto: 'http' | 'https';
  if (typeof protoHeader === 'string') {
    proto = protoHeader.toLowerCase() === 'http' ? 'http' : 'https';
  } else {
    const hostname = hostHeader.split(':')[0] ?? '';
    const isLocal =
      hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.local');
    proto = isLocal ? 'http' : 'https';
  }
  return `${proto}://${hostHeader}/?code=${code}`;
}

function sendError(reply: FastifyReply, status: number, envelope: ErrorEnvelope): FastifyReply {
  return reply.code(status).send(envelope);
}

/**
 * Register `POST /sessions`. Validates the body via Zod, applies a per-IP
 * token-bucket rate limit and delegates session allocation to `SessionStore`.
 */
export function registerCreateSessionRoute(app: FastifyInstance, deps: CreateSessionDeps): void {
  const { store } = deps;
  const now = deps.now ?? Date.now;
  const bucket = createTokenBucket(RATE_LIMIT_DEFAULT_RPM, RATE_LIMIT_WINDOW_MS);

  app.post('/sessions', (req, reply) => {
    const retryAfter = bucket.take(clientIp(req), now());
    if (retryAfter !== null) {
      void reply.header('Retry-After', String(retryAfter));
      return sendError(reply, 429, {
        code: 'rate_limited',
        message: 'Too many session creations from this client, slow down and retry.'
      });
    }

    const parsed = CreateSessionRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? 'Invalid request body';
      return sendError(reply, 400, { code: 'invalid_request', message });
    }

    const { session, hostToken } = store.create(parsed.data.hostName, now());
    const body: CreateSessionResponse = {
      code: session.code,
      joinUrl: resolveJoinUrl(req, session.code),
      hostPlayerId: session.hostPlayerId,
      hostToken
    };
    return reply.code(201).send(body);
  });
}
