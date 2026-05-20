import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { WebSocket } from 'ws';
import type { GamePhase, Player, ServerMessage, Session } from '@impostor/shared';
import {
  EXPIRY_SWEEP_INTERVAL_MS,
  LOBBY_EMPTY_EXPIRY_MS,
  LOBBY_IDLE_EXPIRY_MS,
  MID_GAME_SILENCE_EXPIRY_MS,
  POST_GAME_RETENTION_MS
} from '@impostor/shared';
import { ConnectionRegistry } from './connection-registry.js';
import { SessionStore } from './session-store.js';
import { Broadcaster } from '../ws/broadcaster.js';
import { ExpirySweeper } from './expiry.js';

const NOW = 1_700_000_000_000;

interface FakeSocket {
  ws: WebSocket;
  send: Mock;
  close: Mock;
}

function fakeSocket(): FakeSocket {
  const send: Mock = vi.fn();
  const close: Mock = vi.fn();
  return { ws: { send, close } as unknown as WebSocket, send, close };
}

function makePlayer(id: string, name: string, joinedAt: number = NOW): Player {
  return { id, name, connected: true, joinedAt };
}

interface SeedOptions {
  code?: string;
  phase?: GamePhase;
  players?: Player[];
  createdAt?: number;
  lastActivityAt?: number;
}

function seedSession(store: SessionStore, options: SeedOptions = {}): Session {
  const code = options.code ?? 'AAAAAA';
  const players = options.players ?? [];
  const phase: GamePhase = options.phase ?? 'lobby';
  const createdAt = options.createdAt ?? NOW;
  const lastActivityAt = options.lastActivityAt ?? createdAt;
  const hostPlayerId = players[0]?.id ?? 'host';
  const session: Session = {
    code,
    createdAt,
    phase,
    hostPlayerId,
    players,
    roundIndex: 0,
    rounds: [],
    scores: Object.fromEntries(players.map((p) => [p.id, 0])),
    lastActivityAt,
    language: 'en-GB',
    enabledCategories: ['random']
  };
  // Bypass SessionStore.create so we can seed arbitrary phases and timestamps.
  const internal = store as unknown as {
    records: Map<string, { session: Session; playerTokens: Map<string, string> }>;
  };
  internal.records.set(code, { session, playerTokens: new Map() });
  return session;
}

interface Deps {
  store: SessionStore;
  registry: ConnectionRegistry;
  broadcaster: Broadcaster;
  broadcastSpy: Mock;
}

function makeDeps(now: () => number): Deps {
  const store = new SessionStore();
  const registry = new ConnectionRegistry();
  const broadcaster = new Broadcaster({ registry, now });
  const broadcastSpy: Mock = vi.fn();
  broadcaster.broadcast = broadcastSpy as Broadcaster['broadcast'];
  return { store, registry, broadcaster, broadcastSpy };
}

function readMessage(send: Mock, callIndex: number): ServerMessage {
  const call: unknown = send.mock.calls[callIndex];
  const frame = Array.isArray(call) ? (call[0] as unknown) : undefined;
  if (typeof frame !== 'string') throw new Error('expected a string frame');
  return JSON.parse(frame) as ServerMessage;
}

describe('ExpirySweeper', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('expires an empty lobby once LOBBY_EMPTY_EXPIRY_MS has elapsed since creation', () => {
    let clock = NOW;
    const { store, registry, broadcaster, broadcastSpy } = makeDeps(() => clock);
    const session = seedSession(store, {
      code: 'EMPTY1',
      phase: 'lobby',
      players: [],
      createdAt: NOW,
      lastActivityAt: NOW
    });
    const sweeper = new ExpirySweeper({ store, registry, broadcaster, now: () => clock });

    clock = NOW + LOBBY_EMPTY_EXPIRY_MS + 1;
    sweeper.tick();

    const after = store.get(session.code);
    expect(after?.phase).toBe('cancelled');
    expect(broadcastSpy).toHaveBeenCalledTimes(1);
  });

  it('does not expire an empty lobby while it is still within the empty-expiry window', () => {
    let clock = NOW;
    const { store, registry, broadcaster, broadcastSpy } = makeDeps(() => clock);
    seedSession(store, {
      code: 'EMPTY2',
      phase: 'lobby',
      players: [],
      createdAt: NOW,
      lastActivityAt: NOW
    });
    const sweeper = new ExpirySweeper({ store, registry, broadcaster, now: () => clock });

    clock = NOW + LOBBY_EMPTY_EXPIRY_MS - 1;
    sweeper.tick();

    expect(store.get('EMPTY2')?.phase).toBe('lobby');
    expect(broadcastSpy).not.toHaveBeenCalled();
  });

  it('expires an idle but populated lobby after LOBBY_IDLE_EXPIRY_MS of silence', () => {
    let clock = NOW;
    const { store, registry, broadcaster, broadcastSpy } = makeDeps(() => clock);
    const host = makePlayer('p1', 'Alex');
    const session = seedSession(store, {
      code: 'IDLE01',
      phase: 'lobby',
      players: [host, makePlayer('p2', 'Bea')],
      createdAt: NOW,
      lastActivityAt: NOW
    });
    const sock = fakeSocket();
    registry.register(session.code, host.id, sock.ws);
    const sweeper = new ExpirySweeper({ store, registry, broadcaster, now: () => clock });

    clock = NOW + LOBBY_IDLE_EXPIRY_MS + 1;
    sweeper.tick();

    expect(store.get(session.code)?.phase).toBe('cancelled');
    expect(broadcastSpy).toHaveBeenCalledTimes(1);

    // The last frame on the socket should be the typed session_ended notification.
    const last = readMessage(sock.send, sock.send.mock.calls.length - 1);
    expect(last.type).toBe('session_ended');
    if (last.type === 'session_ended') {
      expect(last.payload.reason).toBe('expired');
    }
    expect(sock.close).toHaveBeenCalledTimes(1);
    expect(registry.forSession(session.code)).toHaveLength(0);
  });

  it('expires a mid-game session after MID_GAME_SILENCE_EXPIRY_MS of silence', () => {
    let clock = NOW;
    const { store, registry, broadcaster, broadcastSpy } = makeDeps(() => clock);
    const players = [makePlayer('p1', 'Alex'), makePlayer('p2', 'Bea'), makePlayer('p3', 'Cam')];
    seedSession(store, {
      code: 'MIDGAM',
      phase: 'voting',
      players,
      createdAt: NOW,
      lastActivityAt: NOW
    });
    const sweeper = new ExpirySweeper({ store, registry, broadcaster, now: () => clock });

    clock = NOW + MID_GAME_SILENCE_EXPIRY_MS + 1;
    sweeper.tick();

    expect(store.get('MIDGAM')?.phase).toBe('cancelled');
    expect(broadcastSpy).toHaveBeenCalledTimes(1);
  });

  it('keeps finished sessions readable for the full retention window', () => {
    let clock = NOW;
    const { store, registry, broadcaster, broadcastSpy } = makeDeps(() => clock);
    const players = [makePlayer('p1', 'Alex'), makePlayer('p2', 'Bea')];
    seedSession(store, {
      code: 'FINISH',
      phase: 'finished',
      players,
      createdAt: NOW,
      lastActivityAt: NOW
    });
    const sweeper = new ExpirySweeper({ store, registry, broadcaster, now: () => clock });

    clock = NOW + POST_GAME_RETENTION_MS - 1;
    sweeper.tick();

    expect(store.get('FINISH')?.phase).toBe('finished');
    expect(broadcastSpy).not.toHaveBeenCalled();
  });

  it('purges finished sessions once POST_GAME_RETENTION_MS has elapsed', () => {
    let clock = NOW;
    const { store, registry, broadcaster } = makeDeps(() => clock);
    const players = [makePlayer('p1', 'Alex'), makePlayer('p2', 'Bea')];
    seedSession(store, {
      code: 'PURGE1',
      phase: 'finished',
      players,
      createdAt: NOW,
      lastActivityAt: NOW
    });
    const sweeper = new ExpirySweeper({ store, registry, broadcaster, now: () => clock });

    clock = NOW + POST_GAME_RETENTION_MS + 1;
    sweeper.tick();

    expect(store.get('PURGE1')).toBeUndefined();
  });

  it('purges cancelled sessions on a subsequent sweep so expiry is followed by reaping', () => {
    let clock = NOW;
    const { store, registry, broadcaster } = makeDeps(() => clock);
    const host = makePlayer('p1', 'Alex');
    seedSession(store, {
      code: 'TWOSTP',
      phase: 'lobby',
      players: [host, makePlayer('p2', 'Bea')],
      createdAt: NOW,
      lastActivityAt: NOW
    });
    const sock = fakeSocket();
    registry.register('TWOSTP', host.id, sock.ws);
    const sweeper = new ExpirySweeper({ store, registry, broadcaster, now: () => clock });

    clock = NOW + LOBBY_IDLE_EXPIRY_MS + 1;
    sweeper.tick();
    expect(store.get('TWOSTP')?.phase).toBe('cancelled');

    clock = clock + POST_GAME_RETENTION_MS + 1;
    sweeper.tick();
    expect(store.get('TWOSTP')).toBeUndefined();
  });

  it('leaves active sessions alone', () => {
    let clock = NOW;
    const { store, registry, broadcaster, broadcastSpy } = makeDeps(() => clock);
    seedSession(store, {
      code: 'ACTIVE',
      phase: 'answering',
      players: [makePlayer('p1', 'Alex'), makePlayer('p2', 'Bea'), makePlayer('p3', 'Cam')],
      createdAt: NOW,
      lastActivityAt: NOW
    });
    const sweeper = new ExpirySweeper({ store, registry, broadcaster, now: () => clock });

    clock = NOW + MID_GAME_SILENCE_EXPIRY_MS - 1;
    sweeper.tick();

    expect(store.get('ACTIVE')?.phase).toBe('answering');
    expect(broadcastSpy).not.toHaveBeenCalled();
  });

  it('start schedules sweeps on the configured interval and stop cancels them', () => {
    const clock = NOW;
    const { store, registry, broadcaster } = makeDeps(() => clock);
    seedSession(store, {
      code: 'TIMER1',
      phase: 'lobby',
      players: [],
      createdAt: NOW - LOBBY_EMPTY_EXPIRY_MS - 1,
      lastActivityAt: NOW - LOBBY_EMPTY_EXPIRY_MS - 1
    });
    const interval = 1_000;
    const sweeper = new ExpirySweeper({
      store,
      registry,
      broadcaster,
      now: () => clock,
      intervalMs: interval
    });

    sweeper.start();
    vi.advanceTimersByTime(interval);
    expect(store.get('TIMER1')?.phase).toBe('cancelled');

    // After stop, further ticks must not fire.
    sweeper.stop();
    seedSession(store, {
      code: 'TIMER2',
      phase: 'lobby',
      players: [],
      createdAt: clock - LOBBY_EMPTY_EXPIRY_MS - 1,
      lastActivityAt: clock - LOBBY_EMPTY_EXPIRY_MS - 1
    });
    vi.advanceTimersByTime(interval * 5);
    expect(store.get('TIMER2')?.phase).toBe('lobby');
  });

  it('start is idempotent and does not stack intervals', () => {
    const { store, registry, broadcaster } = makeDeps(() => NOW);
    const sweeper = new ExpirySweeper({
      store,
      registry,
      broadcaster,
      now: () => NOW,
      intervalMs: 1_000
    });
    const tickSpy = vi.spyOn(sweeper, 'tick');

    sweeper.start();
    sweeper.start();
    vi.advanceTimersByTime(1_000);

    expect(tickSpy).toHaveBeenCalledTimes(1);
    sweeper.stop();
  });

  it('defaults the sweep interval to EXPIRY_SWEEP_INTERVAL_MS', () => {
    let clock = NOW;
    const { store, registry, broadcaster } = makeDeps(() => clock);
    seedSession(store, {
      code: 'DFLT01',
      phase: 'lobby',
      players: [],
      createdAt: NOW - LOBBY_EMPTY_EXPIRY_MS - 1,
      lastActivityAt: NOW - LOBBY_EMPTY_EXPIRY_MS - 1
    });
    const sweeper = new ExpirySweeper({ store, registry, broadcaster, now: () => clock });

    sweeper.start();
    clock = NOW + EXPIRY_SWEEP_INTERVAL_MS;
    vi.advanceTimersByTime(EXPIRY_SWEEP_INTERVAL_MS);

    expect(store.get('DFLT01')?.phase).toBe('cancelled');
    sweeper.stop();
  });

  it('closes and unregisters every bound socket on expiry', () => {
    let clock = NOW;
    const { store, registry, broadcaster } = makeDeps(() => clock);
    const a = makePlayer('p1', 'Alex');
    const b = makePlayer('p2', 'Bea');
    seedSession(store, {
      code: 'MULTI1',
      phase: 'showing_answers',
      players: [a, b, makePlayer('p3', 'Cam')],
      createdAt: NOW,
      lastActivityAt: NOW
    });
    const sa = fakeSocket();
    const sb = fakeSocket();
    registry.register('MULTI1', a.id, sa.ws);
    registry.register('MULTI1', b.id, sb.ws);
    const sweeper = new ExpirySweeper({ store, registry, broadcaster, now: () => clock });

    clock = NOW + MID_GAME_SILENCE_EXPIRY_MS + 1;
    sweeper.tick();

    expect(sa.close).toHaveBeenCalledTimes(1);
    expect(sb.close).toHaveBeenCalledTimes(1);
    expect(registry.forSession('MULTI1')).toHaveLength(0);

    const aMsg = readMessage(sa.send, sa.send.mock.calls.length - 1);
    const bMsg = readMessage(sb.send, sb.send.mock.calls.length - 1);
    expect(aMsg.type).toBe('session_ended');
    expect(bMsg.type).toBe('session_ended');
  });

  it('survives a socket that throws on send while still closing it', () => {
    let clock = NOW;
    const { store, registry, broadcaster } = makeDeps(() => clock);
    const host = makePlayer('p1', 'Alex');
    seedSession(store, {
      code: 'THROW1',
      phase: 'lobby',
      players: [host, makePlayer('p2', 'Bea')],
      createdAt: NOW,
      lastActivityAt: NOW
    });
    const send = vi.fn(() => {
      throw new Error('socket gone');
    });
    const close = vi.fn();
    registry.register('THROW1', host.id, { send, close } as unknown as WebSocket);
    const sweeper = new ExpirySweeper({ store, registry, broadcaster, now: () => clock });

    clock = NOW + LOBBY_IDLE_EXPIRY_MS + 1;
    expect(() => sweeper.tick()).not.toThrow();
    expect(close).toHaveBeenCalledTimes(1);
  });
});
