import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  CreateSessionRequestSchema,
  DEFAULT_ENABLED_CATEGORIES,
  DEFAULT_LOCALE,
  type CreateSessionResponse,
  type ErrorEnvelope
} from '@impostor/shared';
import type { SessionStore } from '../../state/session-store.js';
import { createDefaultSessionBucket, type TokenBucket } from '../rate-limit.js';

export interface CreateSessionDeps {
  store: SessionStore;
  /** Injectable clock for deterministic tests. */
  now?: () => number;
  /**
   * Pre-built rate-limit bucket. When omitted, a fresh bucket sized for the
   * default per-IP `POST /sessions` policy is constructed using {@link now}.
   */
  rateLimit?: TokenBucket;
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
  const bucket = deps.rateLimit ?? createDefaultSessionBucket(now);

  app.post('/sessions', (req, reply) => {
    const ip = clientIp(req);
    if (!bucket.tryTake(ip)) {
      const retryAfter = bucket.retryAfterSeconds(ip);
      const headerValue = Number.isFinite(retryAfter) ? String(retryAfter) : '60';
      void reply.header('Retry-After', headerValue);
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

    const language = parsed.data.language ?? DEFAULT_LOCALE;
    const enabledCategories = parsed.data.categories ?? [...DEFAULT_ENABLED_CATEGORIES];
    const { session, hostToken } = store.create(
      parsed.data.hostName,
      now(),
      language,
      enabledCategories
    );
    req.log.info(
      {
        code: session.code,
        language: session.language,
        enabledCategories: session.enabledCategories
      },
      'session created'
    );
    const body: CreateSessionResponse = {
      code: session.code,
      joinUrl: resolveJoinUrl(req, session.code),
      hostPlayerId: session.hostPlayerId,
      hostToken
    };
    return reply.code(201).send(body);
  });
}
