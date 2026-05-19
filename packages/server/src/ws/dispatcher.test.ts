import { describe, expect, it, vi } from 'vitest';
import type { WebSocket } from 'ws';
import type { ClientMessage, ServerMessage } from '@impostor/shared';
import { SessionStore } from '../state/session-store.js';
import { ConnectionRegistry } from '../state/connection-registry.js';
import { Dispatcher, type Handler, type HandlerContext } from './dispatcher.js';
import type { Broadcaster } from './server.js';
import type { HandlerRegistry } from './handlers/index.js';

const NOW = 1_700_000_000_000;

type SendSpy = ReturnType<typeof makeSendSpy>;
type BroadcastSpy = ReturnType<typeof makeBroadcastSpy>;

function makeSendSpy() {
  return vi.fn<[string], void>();
}

function makeBroadcastSpy() {
  return vi.fn<[Parameters<Broadcaster['broadcast']>[0]], void>();
}

interface TestSetup {
  dispatcher: Dispatcher;
  store: SessionStore;
  registry: ConnectionRegistry;
  broadcaster: Broadcaster;
  broadcastSpy: BroadcastSpy;
  send: SendSpy;
  ws: WebSocket;
  sessionCode: string;
  hostId: string;
}

function setup(handlers: HandlerRegistry = {}): TestSetup {
  const store = new SessionStore();
  const registry = new ConnectionRegistry();
  const broadcastSpy = makeBroadcastSpy();
  const broadcaster: Broadcaster = { broadcast: broadcastSpy };
  const send = makeSendSpy();
  const ws = { send } as unknown as WebSocket;
  const { session } = store.create('Host', NOW);
  const dispatcher = new Dispatcher({
    store,
    registry,
    broadcaster,
    handlers,
    now: () => NOW
  });
  return {
    dispatcher,
    store,
    registry,
    broadcaster,
    broadcastSpy,
    send,
    ws,
    sessionCode: session.code,
    hostId: session.hostPlayerId
  };
}

function lastErrorReply(send: SendSpy): ServerMessage {
  const lastCall = send.mock.calls[send.mock.calls.length - 1];
  const frame = lastCall?.[0];
  if (typeof frame !== 'string') {
    throw new Error('expected a string frame');
  }
  return JSON.parse(frame) as ServerMessage;
}

describe('Dispatcher', () => {
  it('routes a valid message to the matching handler', async () => {
    const handlerSpy = vi.fn<
      Parameters<Handler<Extract<ClientMessage, { type: 'leave' }>>>,
      void
    >();
    const { dispatcher, ws, sessionCode, hostId, broadcastSpy } = setup({
      leave: handlerSpy
    });
    await dispatcher.handleFrame(
      { code: sessionCode, playerId: hostId, ws },
      JSON.stringify({ type: 'leave', payload: {} })
    );
    expect(handlerSpy).toHaveBeenCalledTimes(1);
    const firstCall = handlerSpy.mock.calls[0];
    if (!firstCall) throw new Error('handler should have been invoked');
    const ctx: HandlerContext = firstCall[0];
    const msg: ClientMessage = firstCall[1];
    expect(ctx.session.code).toBe(sessionCode);
    expect(ctx.player.id).toBe(hostId);
    expect(ctx.now()).toBe(NOW);
    expect(msg.type).toBe('leave');
    expect(broadcastSpy).not.toHaveBeenCalled();
  });

  it('replies with an error on invalid JSON', async () => {
    const { dispatcher, ws, sessionCode, hostId, send } = setup();
    await dispatcher.handleFrame({ code: sessionCode, playerId: hostId, ws }, 'not json');
    const reply = lastErrorReply(send);
    expect(reply.type).toBe('error');
    if (reply.type === 'error') {
      expect(reply.payload.code).toBe('invalid_json');
    }
  });

  it('replies with an error when the schema rejects the message', async () => {
    const { dispatcher, ws, sessionCode, hostId, send } = setup();
    await dispatcher.handleFrame(
      { code: sessionCode, playerId: hostId, ws },
      JSON.stringify({ type: 'join', payload: { name: 42 } })
    );
    const reply = lastErrorReply(send);
    expect(reply.type).toBe('error');
    if (reply.type === 'error') {
      expect(reply.payload.code).toBe('invalid_message');
    }
  });

  it('replies with an error for unknown message types', async () => {
    const { dispatcher, ws, sessionCode, hostId, send } = setup();
    await dispatcher.handleFrame(
      { code: sessionCode, playerId: hostId, ws },
      JSON.stringify({ type: 'totally_made_up', payload: {} })
    );
    const reply = lastErrorReply(send);
    expect(reply.type).toBe('error');
    if (reply.type === 'error') {
      expect(reply.payload.code).toBe('invalid_message');
    }
  });

  it('replies with an error when no handler is registered for a valid type', async () => {
    const { dispatcher, ws, sessionCode, hostId, send } = setup({});
    await dispatcher.handleFrame(
      { code: sessionCode, playerId: hostId, ws },
      JSON.stringify({ type: 'start_game', payload: {} })
    );
    const reply = lastErrorReply(send);
    expect(reply.type).toBe('error');
    if (reply.type === 'error') {
      expect(reply.payload.code).toBe('unknown_message_type');
    }
  });

  it('replies with an error when the session is gone', async () => {
    const { dispatcher, ws, send } = setup();
    await dispatcher.handleFrame(
      { code: 'GHOST1', playerId: 'irrelevant', ws },
      JSON.stringify({ type: 'leave', payload: {} })
    );
    const reply = lastErrorReply(send);
    expect(reply.type).toBe('error');
    if (reply.type === 'error') {
      expect(reply.payload.code).toBe('session_not_found');
    }
  });

  it('replies with an error when the player is not a member', async () => {
    const { dispatcher, ws, sessionCode, send } = setup();
    await dispatcher.handleFrame(
      { code: sessionCode, playerId: 'stranger', ws },
      JSON.stringify({ type: 'leave', payload: {} })
    );
    const reply = lastErrorReply(send);
    expect(reply.type).toBe('error');
    if (reply.type === 'error') {
      expect(reply.payload.code).toBe('player_not_in_session');
    }
  });

  it('catches handler exceptions and replies with an error', async () => {
    const handler: Handler<Extract<ClientMessage, { type: 'leave' }>> = () => {
      throw new Error('boom');
    };
    const { dispatcher, ws, sessionCode, hostId, send } = setup({ leave: handler });
    await dispatcher.handleFrame(
      { code: sessionCode, playerId: hostId, ws },
      JSON.stringify({ type: 'leave', payload: {} })
    );
    const reply = lastErrorReply(send);
    expect(reply.type).toBe('error');
    if (reply.type === 'error') {
      expect(reply.payload.code).toBe('handler_error');
      expect(reply.payload.message).toBe('boom');
    }
  });
});
