import type { WebSocket } from 'ws';
import type { ClientMessage, Player, ServerMessage, Session } from '@impostor/shared';
import { clientMessageSchema } from '@impostor/shared';
import type { SessionStore } from '../state/session-store.js';
import type { ConnectionRegistry } from '../state/connection-registry.js';
import type { Broadcaster } from './server.js';
import type { HandlerRegistry } from './handlers/index.js';
import { handlerRegistry as defaultHandlers } from './handlers/index.js';

/**
 * Per-message handler context. Handlers compute an action, pass it to the
 * reducer, write the result back to the store and call `broadcast`. They
 * never write to the store directly through any other path; that invariant
 * is enforced by ARCHITECTURE.md §5.6.
 */
export interface HandlerContext {
  session: Session;
  player: Player;
  store: SessionStore;
  registry: ConnectionRegistry;
  broadcast: (session: Session) => void;
  now: () => number;
}

export type Handler<T extends ClientMessage> = (
  context: HandlerContext,
  message: T
) => void | Promise<void>;

export interface DispatcherOptions {
  store: SessionStore;
  registry: ConnectionRegistry;
  broadcaster: Broadcaster;
  handlers?: HandlerRegistry;
  now?: () => number;
}

export interface DispatchContext {
  code: string;
  playerId: string;
  ws: WebSocket;
}

/**
 * Routes inbound WebSocket frames to handlers. Validation failures, unknown
 * message types and handler errors all produce a structured `error` reply
 * rather than throwing. The dispatcher is the only place the server catches
 * exceptions from handler code; everything below it is expected to be
 * exception-free in the happy path.
 */
export class Dispatcher {
  private readonly store: SessionStore;
  private readonly registry: ConnectionRegistry;
  private readonly broadcaster: Broadcaster;
  private readonly handlers: HandlerRegistry;
  private readonly now: () => number;

  constructor(options: DispatcherOptions) {
    this.store = options.store;
    this.registry = options.registry;
    this.broadcaster = options.broadcaster;
    this.handlers = options.handlers ?? defaultHandlers;
    this.now = options.now ?? Date.now;
  }

  async handleFrame(ctx: DispatchContext, frame: string): Promise<void> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(frame);
    } catch {
      sendError(ctx.ws, 'invalid_json', 'Message is not valid JSON');
      return;
    }

    const validated = clientMessageSchema.safeParse(parsed);
    if (!validated.success) {
      sendError(ctx.ws, 'invalid_message', summariseZodError(validated.error.issues));
      return;
    }
    const message = validated.data;

    const session = this.store.get(ctx.code);
    if (!session) {
      sendError(ctx.ws, 'session_not_found', `Session ${ctx.code} does not exist`);
      return;
    }
    const player = session.players.find((p) => p.id === ctx.playerId);
    if (!player) {
      sendError(ctx.ws, 'player_not_in_session', 'Player is not a member of this session');
      return;
    }

    const handler = this.handlers[message.type] as Handler<typeof message> | undefined;
    if (!handler) {
      sendError(ctx.ws, 'unknown_message_type', `No handler registered for ${message.type}`);
      return;
    }

    const handlerContext: HandlerContext = {
      session,
      player,
      store: this.store,
      registry: this.registry,
      broadcast: (next) => this.broadcaster.broadcast(next),
      now: this.now
    };

    try {
      await handler(handlerContext, message);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Handler threw a non-Error value';
      sendError(ctx.ws, 'handler_error', message);
    }
  }
}

function sendError(ws: WebSocket, code: string, message: string): void {
  const reply: ServerMessage = {
    type: 'error',
    payload: { code, message }
  };
  try {
    ws.send(JSON.stringify(reply));
  } catch {
    // Socket already closed; nothing we can do.
  }
}

interface ZodIssueLike {
  path: PropertyKey[];
  message: string;
}

function summariseZodError(issues: ZodIssueLike[]): string {
  const first = issues[0];
  if (!first) return 'Message failed schema validation';
  const path = first.path.length > 0 ? first.path.join('.') : '<root>';
  return `${path}: ${first.message}`;
}
