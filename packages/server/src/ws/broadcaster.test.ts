import { describe, expect, it, vi } from 'vitest';
import type { WebSocket } from 'ws';
import type { Player, ServerMessage, Session } from '@impostor/shared';
import { ConnectionRegistry } from '../state/connection-registry.js';
import { Broadcaster } from './broadcaster.js';

const NOW = 1_700_000_000_000;

function makePlayer(id: string, name: string): Player {
  return { id, name, connected: true, joinedAt: NOW };
}

function makeSession(): Session {
  const players = [makePlayer('p1', 'A'), makePlayer('p2', 'B')];
  const host = players[0];
  if (!host) throw new Error('test setup needs a host');
  return {
    code: 'ABCDEF',
    createdAt: NOW,
    phase: 'lobby',
    hostPlayerId: host.id,
    players,
    roundIndex: 0,
    rounds: [],
    scores: Object.fromEntries(players.map((p) => [p.id, 0])),
    lastActivityAt: NOW,
    language: 'en-GB',
    enabledCategories: ['random']
  };
}

type SendSpy = ReturnType<typeof makeSendSpy>;

function makeSendSpy() {
  return vi.fn<[string], void>();
}

function fakeSocket() {
  const send = makeSendSpy();
  return { ws: { send } as unknown as WebSocket, send };
}

function readState(send: SendSpy, callIndex: number): ServerMessage {
  const call = send.mock.calls[callIndex];
  const frame = call?.[0];
  if (typeof frame !== 'string') {
    throw new Error('expected a string frame');
  }
  return JSON.parse(frame) as ServerMessage;
}

describe('Broadcaster', () => {
  it('sends a state message to every connected player', () => {
    const registry = new ConnectionRegistry();
    const a = fakeSocket();
    const b = fakeSocket();
    const session = makeSession();
    registry.register(session.code, 'p1', a.ws);
    registry.register(session.code, 'p2', b.ws);
    const broadcaster = new Broadcaster({ registry, now: () => NOW });

    broadcaster.broadcast(session);

    expect(a.send).toHaveBeenCalledTimes(1);
    expect(b.send).toHaveBeenCalledTimes(1);

    const aMsg = readState(a.send, 0);
    const bMsg = readState(b.send, 0);
    expect(aMsg.type).toBe('state');
    if (aMsg.type === 'state') expect(aMsg.payload.selfId).toBe('p1');
    if (bMsg.type === 'state') expect(bMsg.payload.selfId).toBe('p2');
  });

  it('does nothing if no connections are registered', () => {
    const registry = new ConnectionRegistry();
    const broadcaster = new Broadcaster({ registry, now: () => NOW });
    expect(() => broadcaster.broadcast(makeSession())).not.toThrow();
  });

  it('does not throw when send fails on a closed socket', () => {
    const registry = new ConnectionRegistry();
    const failing = {
      send: vi.fn(() => {
        throw new Error('socket closed');
      })
    } as unknown as WebSocket;
    const good = fakeSocket();
    const session = makeSession();
    registry.register(session.code, 'p1', failing);
    registry.register(session.code, 'p2', good.ws);
    const broadcaster = new Broadcaster({ registry, now: () => NOW });

    expect(() => broadcaster.broadcast(session)).not.toThrow();
    expect(good.send).toHaveBeenCalledTimes(1);
  });

  it('projects each player individually', () => {
    const registry = new ConnectionRegistry();
    const a = fakeSocket();
    const b = fakeSocket();
    const session = makeSession();
    registry.register(session.code, 'p1', a.ws);
    registry.register(session.code, 'p2', b.ws);
    const broadcaster = new Broadcaster({ registry, now: () => NOW });

    broadcaster.broadcast(session);

    const aMsg = readState(a.send, 0);
    const bMsg = readState(b.send, 0);
    if (aMsg.type === 'state' && bMsg.type === 'state') {
      expect(aMsg.payload.selfId).not.toBe(bMsg.payload.selfId);
      expect(aMsg.payload.serverTime).toBe(NOW);
    }
  });
});
