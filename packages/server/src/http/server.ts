import { existsSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import type { HealthResponse, Session } from '@impostor/shared';
import { SessionStore } from '../state/session-store.js';
import { ConnectionRegistry } from '../state/connection-registry.js';
import { ExpirySweeper } from '../state/expiry.js';
import { ReconnectTracker } from '../state/reconnect.js';
import { Broadcaster } from '../ws/broadcaster.js';
import { registerWsServer } from '../ws/server.js';
import { Dispatcher } from '../ws/dispatcher.js';
import { QuestionLoader } from '../content/question-loader.js';
import { AnswerCollector } from '../game/answer-collector.js';
import { EndGameOrchestrator } from '../game/end-game.js';
import { beginRound } from '../game/round-runner.js';
import { computeRoundOutcome } from '../game/scoring.js';
import { VoteTimer } from '../game/vote-timer.js';
import { registerCreateSessionRoute } from './handlers/create-session.js';
import { registerJoinSessionRoute } from './handlers/join-session.js';

export interface BuildServerOptions {
  /** Override the default static-asset directory; primarily for tests. */
  staticRoot?: string;
  /** Override the Fastify logger config; defaults to off so tests stay quiet. */
  logger?: boolean;
}

export interface BuiltServer {
  app: FastifyInstance;
  store: SessionStore;
  registry: ConnectionRegistry;
  broadcaster: Broadcaster;
  sweeper: ExpirySweeper;
  reconnectTracker: ReconnectTracker;
  bootEpochMs: number;
}

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_STATIC_ROOT = resolve(HERE, '../../../web/dist');

/**
 * Build the HTTP server. Wires JSON parsing, the WS gateway, the health
 * endpoint and (when present) the bundled web client's static assets.
 * Returns the Fastify instance and the in-process singletons used by the
 * gameplay subsystems so the entry point can keep them alive.
 */
export async function buildServer(options: BuildServerOptions = {}): Promise<BuiltServer> {
  const app = Fastify({ logger: options.logger ?? false });
  const bootEpochMs = Date.now();

  const store = new SessionStore();
  const registry = new ConnectionRegistry();
  const questionLoader = new QuestionLoader();
  const broadcaster = new Broadcaster({ registry, questions: questionLoader });
  const sweeper = new ExpirySweeper({ store, broadcaster, registry });
  const reconnectTracker = new ReconnectTracker({ store, broadcaster });

  const beginRoundClosure = (session: Session): Session =>
    beginRound(session, { store, broadcaster, questionLoader });

  const answerCollector = new AnswerCollector({ store, broadcaster });
  const endGame = new EndGameOrchestrator({
    store,
    broadcaster,
    beginRound: beginRoundClosure
  });
  const voteTimer = new VoteTimer({
    store,
    broadcaster,
    scoring: computeRoundOutcome,
    onRoundRevealed: (session) => endGame.onRoundRevealed(session)
  });

  const dispatcher = new Dispatcher({
    store,
    registry,
    broadcaster,
    beginRound: beginRoundClosure,
    onAnswerSubmitted: (session) => answerCollector.onAnswerSubmitted(session),
    onVoteLocked: (session) => voteTimer.onVoteLocked(session)
  });

  await registerWsServer(app, {
    store,
    registry,
    broadcaster,
    onConnect: (ctx) => {
      ctx.ws.on('message', (data: Buffer) => {
        void dispatcher.handleFrame(
          { code: ctx.code, playerId: ctx.playerId, ws: ctx.ws },
          data.toString('utf8')
        );
      });
    },
    onPlayerConnected: (code, playerId) => reconnectTracker.onPlayerConnected(code, playerId),
    onPlayerDisconnected: (code, playerId) => reconnectTracker.onPlayerDisconnected(code, playerId)
  });
  registerCreateSessionRoute(app, { store });
  registerJoinSessionRoute(app, { store, broadcaster });

  app.get('/health', (): HealthResponse => {
    return {
      status: 'ok',
      uptimeSeconds: Math.max(0, Math.floor((Date.now() - bootEpochMs) / 1000)),
      activeSessions: store.count(),
      connectedClients: registry.totalConnections()
    };
  });

  const staticRoot = options.staticRoot ?? DEFAULT_STATIC_ROOT;
  if (existsSync(staticRoot) && statSync(staticRoot).isDirectory()) {
    await app.register(fastifyStatic, {
      root: staticRoot,
      prefix: '/',
      wildcard: false
    });
    app.setNotFoundHandler((req, reply) => {
      if (req.method !== 'GET' || req.url.startsWith('/ws') || req.url.startsWith('/health')) {
        reply.code(404).send({ code: 'not_found', message: 'Route not found' });
        return;
      }
      reply.type('text/html').sendFile('index.html');
    });
  } else {
    app.log.warn(`Static asset directory ${staticRoot} not found; web client will not be served`);
  }

  sweeper.start();
  app.addHook('onClose', (_instance, done) => {
    sweeper.stop();
    done();
  });

  return { app, store, registry, broadcaster, sweeper, reconnectTracker, bootEpochMs };
}

/** Best-effort path to the bundled web client's `dist` directory. */
export function defaultStaticRoot(): string {
  return DEFAULT_STATIC_ROOT;
}

/** Re-export so the entry point can build a static-asset path consistently. */
export { join as joinPath, resolve as resolvePath };
