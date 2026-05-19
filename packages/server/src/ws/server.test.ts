import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import type { WebSocket } from 'ws';
import type { Session } from '@impostor/shared';
import { SessionStore } from '../state/session-store.js';
import { ConnectionRegistry } from '../state/connection-registry.js';
import { registerWsServer, type Broadcaster, type ConnectContext } from './server.js';

const NOW = 1_700_000_000_000;

function makeBroadcastSpy() {
  return vi.fn<[Session], void>();
}

function makeOnConnectSpy() {
  return vi.fn<[ConnectContext], void>();
}

async function waitForOpen(ws: WebSocket): Promise<void> {
  if (ws.readyState === ws.OPEN) return;
  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', (err) => reject(err));
    ws.once('close', () => resolve());
  });
}

async function waitForClose(ws: WebSocket): Promise<{ code: number; reason: string }> {
  if (ws.readyState === ws.CLOSED) return { code: 0, reason: '' };
  return await new Promise<{ code: number; reason: string }>((resolve) => {
    ws.once('close', (code, reason) =>
      resolve({ code, reason: Buffer.from(reason).toString('utf8') })
    );
  });
}

describe('registerWsServer', () => {
  let app: FastifyInstance;
  let store: SessionStore;
  let registry: ConnectionRegistry;
  let broadcaster: Broadcaster;
  let broadcastSpy: ReturnType<typeof makeBroadcastSpy>;

  beforeEach(async () => {
    app = Fastify();
    store = new SessionStore();
    registry = new ConnectionRegistry();
    broadcastSpy = makeBroadcastSpy();
    broadcaster = { broadcast: broadcastSpy };
    await registerWsServer(app, { store, registry, broadcaster });
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  it('rejects unknown sessions', async () => {
    const ws = await app.injectWS('/ws/NONE/anything?token=x');
    const { code } = await waitForClose(ws);
    expect(code).toBe(4404);
  });

  it('rejects players that are not members', async () => {
    const { session } = store.create('Host', NOW);
    const ws = await app.injectWS(`/ws/${session.code}/stranger?token=x`);
    const { code } = await waitForClose(ws);
    expect(code).toBe(4403);
  });

  it('rejects bad tokens', async () => {
    const { session } = store.create('Host', NOW);
    const ws = await app.injectWS(`/ws/${session.code}/${session.hostPlayerId}?token=wrong`);
    const { code } = await waitForClose(ws);
    expect(code).toBe(4401);
  });

  it('accepts a valid connect, registers it and broadcasts the initial state', async () => {
    const { session, hostToken } = store.create('Host', NOW);
    const ws = await app.injectWS(`/ws/${session.code}/${session.hostPlayerId}?token=${hostToken}`);
    await waitForOpen(ws);

    expect(registry.get(session.code, session.hostPlayerId)).toBeDefined();
    expect(broadcastSpy).toHaveBeenCalledTimes(1);
    const broadcastArg = broadcastSpy.mock.calls[0]?.[0];
    expect(broadcastArg?.code).toBe(session.code);
    const host = broadcastArg?.players.find((p) => p.id === session.hostPlayerId);
    expect(host?.connected).toBe(true);
  });

  it('unregisters when the server-side socket closes', async () => {
    const { session, hostToken } = store.create('Host', NOW);
    const ws = await app.injectWS(`/ws/${session.code}/${session.hostPlayerId}?token=${hostToken}`);
    await waitForOpen(ws);

    const serverSocket = registry.get(session.code, session.hostPlayerId);
    expect(serverSocket).toBeDefined();
    serverSocket?.emit('close');
    expect(registry.get(session.code, session.hostPlayerId)).toBeUndefined();
  });

  it('fires onConnect with the session and socket', async () => {
    const { session, hostToken } = store.create('Host', NOW);
    const onConnect = makeOnConnectSpy();
    const otherApp = Fastify();
    await registerWsServer(otherApp, {
      store,
      registry,
      broadcaster,
      onConnect
    });
    await otherApp.ready();
    try {
      const ws = await otherApp.injectWS(
        `/ws/${session.code}/${session.hostPlayerId}?token=${hostToken}`
      );
      await waitForOpen(ws);
      expect(onConnect).toHaveBeenCalledTimes(1);
      const firstCall = onConnect.mock.calls[0];
      if (!firstCall) throw new Error('onConnect should have been invoked');
      const call = firstCall[0];
      expect(call.code).toBe(session.code);
      expect(call.playerId).toBe(session.hostPlayerId);
      ws.close();
      await waitForClose(ws);
    } finally {
      await otherApp.close();
    }
  });
});
