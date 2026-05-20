import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { GamePhase, Player, Session } from '@impostor/shared';
import { RECONNECT_GRACE_GAME_MS, RECONNECT_GRACE_LOBBY_MS } from '@impostor/shared';
import { ConnectionRegistry } from './connection-registry.js';
import { SessionStore } from './session-store.js';
import { Broadcaster } from '../ws/broadcaster.js';
import { ReconnectTracker } from './reconnect.js';

const NOW = 1_700_000_000_000;

function makePlayer(id: string, name: string, connected: boolean): Player {
  return { id, name, connected, joinedAt: NOW };
}

interface SeedOptions {
  code?: string;
  phase?: GamePhase;
  players?: Player[];
}

function seedSession(store: SessionStore, options: SeedOptions = {}): Session {
  const code = options.code ?? 'AAAAAA';
  const players = options.players ?? [];
  const phase: GamePhase = options.phase ?? 'lobby';
  const hostPlayerId = players[0]?.id ?? 'host';
  const session: Session = {
    code,
    createdAt: NOW,
    phase,
    hostPlayerId,
    players,
    roundIndex: 0,
    rounds: [],
    scores: Object.fromEntries(players.map((p) => [p.id, 0])),
    lastActivityAt: NOW,
    language: 'en-GB',
    enabledCategories: ['random']
  };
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

function makeDeps(): Deps {
  const store = new SessionStore();
  const registry = new ConnectionRegistry();
  const broadcaster = new Broadcaster({ registry, now: () => NOW });
  const broadcastSpy: Mock = vi.fn();
  broadcaster.broadcast = broadcastSpy as Broadcaster['broadcast'];
  return { store, registry, broadcaster, broadcastSpy };
}

describe('ReconnectTracker', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('evicts a lobby player after the lobby grace window with no reconnect', () => {
    const { store, broadcaster, broadcastSpy } = makeDeps();
    const host = makePlayer('p1', 'Alex', true);
    const guest = makePlayer('p2', 'Bea', false);
    seedSession(store, { code: 'LOBBY1', phase: 'lobby', players: [host, guest] });
    const tracker = new ReconnectTracker({ store, broadcaster, now: () => NOW });

    tracker.onPlayerDisconnected('LOBBY1', guest.id);
    vi.advanceTimersByTime(RECONNECT_GRACE_LOBBY_MS - 1);
    expect(store.get('LOBBY1')?.players.map((p) => p.id)).toEqual([host.id, guest.id]);
    expect(broadcastSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(store.get('LOBBY1')?.players.map((p) => p.id)).toEqual([host.id]);
    expect(broadcastSpy).toHaveBeenCalledTimes(1);
  });

  it('cancels eviction when the lobby player reconnects within the grace window', () => {
    const { store, broadcaster, broadcastSpy } = makeDeps();
    const host = makePlayer('p1', 'Alex', true);
    const guest = makePlayer('p2', 'Bea', false);
    seedSession(store, { code: 'LOBBY2', phase: 'lobby', players: [host, guest] });
    const tracker = new ReconnectTracker({ store, broadcaster, now: () => NOW });

    tracker.onPlayerDisconnected('LOBBY2', guest.id);
    vi.advanceTimersByTime(RECONNECT_GRACE_LOBBY_MS - 1);
    tracker.onPlayerConnected('LOBBY2', guest.id);
    vi.advanceTimersByTime(RECONNECT_GRACE_LOBBY_MS * 10);

    expect(store.get('LOBBY2')?.players.map((p) => p.id)).toEqual([host.id, guest.id]);
    expect(broadcastSpy).not.toHaveBeenCalled();
  });

  it('evicts a mid-game player after the in-game grace window', () => {
    const { store, broadcaster, broadcastSpy } = makeDeps();
    const a = makePlayer('p1', 'Alex', true);
    const b = makePlayer('p2', 'Bea', false);
    const c = makePlayer('p3', 'Cam', true);
    seedSession(store, { code: 'GAME01', phase: 'answering', players: [a, b, c] });
    const tracker = new ReconnectTracker({ store, broadcaster, now: () => NOW });

    tracker.onPlayerDisconnected('GAME01', b.id);
    vi.advanceTimersByTime(RECONNECT_GRACE_LOBBY_MS);
    expect(store.get('GAME01')?.players.map((p) => p.id)).toEqual([a.id, b.id, c.id]);

    vi.advanceTimersByTime(RECONNECT_GRACE_GAME_MS - RECONNECT_GRACE_LOBBY_MS - 1);
    expect(store.get('GAME01')?.players.map((p) => p.id)).toEqual([a.id, b.id, c.id]);

    vi.advanceTimersByTime(1);
    expect(store.get('GAME01')?.players.map((p) => p.id)).toEqual([a.id, c.id]);
    expect(broadcastSpy).toHaveBeenCalledTimes(1);
  });

  it('cancels eviction when the mid-game player reconnects within the grace window', () => {
    const { store, broadcaster, broadcastSpy } = makeDeps();
    const a = makePlayer('p1', 'Alex', true);
    const b = makePlayer('p2', 'Bea', false);
    const c = makePlayer('p3', 'Cam', true);
    seedSession(store, { code: 'GAME02', phase: 'voting', players: [a, b, c] });
    const tracker = new ReconnectTracker({ store, broadcaster, now: () => NOW });

    tracker.onPlayerDisconnected('GAME02', b.id);
    vi.advanceTimersByTime(RECONNECT_GRACE_GAME_MS - 1);
    tracker.onPlayerConnected('GAME02', b.id);
    vi.advanceTimersByTime(RECONNECT_GRACE_GAME_MS * 10);

    expect(store.get('GAME02')?.players.map((p) => p.id)).toEqual([a.id, b.id, c.id]);
    expect(broadcastSpy).not.toHaveBeenCalled();
  });

  it('schedules no timer when the session is finished', () => {
    const { store, broadcaster, broadcastSpy } = makeDeps();
    const a = makePlayer('p1', 'Alex', true);
    const b = makePlayer('p2', 'Bea', false);
    seedSession(store, { code: 'FIN001', phase: 'finished', players: [a, b] });
    const tracker = new ReconnectTracker({ store, broadcaster, now: () => NOW });

    tracker.onPlayerDisconnected('FIN001', b.id);
    vi.advanceTimersByTime(RECONNECT_GRACE_GAME_MS * 10);

    expect(store.get('FIN001')?.players.map((p) => p.id)).toEqual([a.id, b.id]);
    expect(broadcastSpy).not.toHaveBeenCalled();
  });

  it('schedules no timer when the session is cancelled', () => {
    const { store, broadcaster, broadcastSpy } = makeDeps();
    const a = makePlayer('p1', 'Alex', true);
    const b = makePlayer('p2', 'Bea', false);
    seedSession(store, { code: 'CAN001', phase: 'cancelled', players: [a, b] });
    const tracker = new ReconnectTracker({ store, broadcaster, now: () => NOW });

    tracker.onPlayerDisconnected('CAN001', b.id);
    vi.advanceTimersByTime(RECONNECT_GRACE_GAME_MS * 10);

    expect(store.get('CAN001')?.players.map((p) => p.id)).toEqual([a.id, b.id]);
    expect(broadcastSpy).not.toHaveBeenCalled();
  });

  it('cancel(code) clears every pending timer for a session', () => {
    const { store, broadcaster, broadcastSpy } = makeDeps();
    const a = makePlayer('p1', 'Alex', false);
    const b = makePlayer('p2', 'Bea', false);
    const c = makePlayer('p3', 'Cam', false);
    seedSession(store, { code: 'CLEAR1', phase: 'showing_answers', players: [a, b, c] });
    const tracker = new ReconnectTracker({ store, broadcaster, now: () => NOW });

    tracker.onPlayerDisconnected('CLEAR1', a.id);
    tracker.onPlayerDisconnected('CLEAR1', b.id);
    tracker.onPlayerDisconnected('CLEAR1', c.id);

    tracker.cancel('CLEAR1');
    vi.advanceTimersByTime(RECONNECT_GRACE_GAME_MS * 10);

    expect(store.get('CLEAR1')?.players.map((p) => p.id)).toEqual([a.id, b.id, c.id]);
    expect(broadcastSpy).not.toHaveBeenCalled();
  });

  it('cancel(code, playerId) clears only that one player timer', () => {
    const { store, broadcaster } = makeDeps();
    const a = makePlayer('p1', 'Alex', true);
    const b = makePlayer('p2', 'Bea', false);
    const c = makePlayer('p3', 'Cam', false);
    seedSession(store, { code: 'CLEAR2', phase: 'answering', players: [a, b, c] });
    const tracker = new ReconnectTracker({ store, broadcaster, now: () => NOW });

    tracker.onPlayerDisconnected('CLEAR2', b.id);
    tracker.onPlayerDisconnected('CLEAR2', c.id);
    tracker.cancel('CLEAR2', b.id);

    vi.advanceTimersByTime(RECONNECT_GRACE_GAME_MS + 1);

    const after = store.get('CLEAR2')?.players.map((p) => p.id);
    expect(after).toEqual([a.id, b.id]);
  });

  it('is idempotent: calling onPlayerDisconnected twice does not stack timers', () => {
    const { store, broadcaster, broadcastSpy } = makeDeps();
    const a = makePlayer('p1', 'Alex', true);
    const b = makePlayer('p2', 'Bea', false);
    seedSession(store, { code: 'IDEM01', phase: 'lobby', players: [a, b] });
    const tracker = new ReconnectTracker({ store, broadcaster, now: () => NOW });

    tracker.onPlayerDisconnected('IDEM01', b.id);
    vi.advanceTimersByTime(RECONNECT_GRACE_LOBBY_MS - 10);
    tracker.onPlayerDisconnected('IDEM01', b.id);

    vi.advanceTimersByTime(RECONNECT_GRACE_LOBBY_MS);
    expect(store.get('IDEM01')?.players.map((p) => p.id)).toEqual([a.id]);
    expect(broadcastSpy).toHaveBeenCalledTimes(1);
  });

  it('eviction is a no-op when the player has already left', () => {
    const { store, broadcaster, broadcastSpy } = makeDeps();
    const a = makePlayer('p1', 'Alex', true);
    const b = makePlayer('p2', 'Bea', false);
    seedSession(store, { code: 'GONE01', phase: 'lobby', players: [a, b] });
    const tracker = new ReconnectTracker({ store, broadcaster, now: () => NOW });

    tracker.onPlayerDisconnected('GONE01', b.id);

    const current = store.get('GONE01');
    if (!current) throw new Error('expected session');
    store.set('GONE01', { ...current, players: current.players.filter((p) => p.id !== b.id) });

    vi.advanceTimersByTime(RECONNECT_GRACE_LOBBY_MS + 1);
    expect(store.get('GONE01')?.players.map((p) => p.id)).toEqual([a.id]);
    expect(broadcastSpy).not.toHaveBeenCalled();
  });

  it('eviction is a no-op when the session has been deleted', () => {
    const { store, broadcaster, broadcastSpy } = makeDeps();
    const a = makePlayer('p1', 'Alex', true);
    const b = makePlayer('p2', 'Bea', false);
    seedSession(store, { code: 'DEAD01', phase: 'lobby', players: [a, b] });
    const tracker = new ReconnectTracker({ store, broadcaster, now: () => NOW });

    tracker.onPlayerDisconnected('DEAD01', b.id);
    store.delete('DEAD01');

    vi.advanceTimersByTime(RECONNECT_GRACE_LOBBY_MS + 1);
    expect(broadcastSpy).not.toHaveBeenCalled();
  });

  it('eviction is a no-op when the player has already reconnected (connected: true)', () => {
    const { store, broadcaster, broadcastSpy } = makeDeps();
    const a = makePlayer('p1', 'Alex', true);
    const b = makePlayer('p2', 'Bea', false);
    seedSession(store, { code: 'RECON1', phase: 'lobby', players: [a, b] });
    const tracker = new ReconnectTracker({ store, broadcaster, now: () => NOW });

    tracker.onPlayerDisconnected('RECON1', b.id);
    const current = store.get('RECON1');
    if (!current) throw new Error('expected session');
    store.set('RECON1', {
      ...current,
      players: current.players.map((p) => (p.id === b.id ? { ...p, connected: true } : p))
    });

    vi.advanceTimersByTime(RECONNECT_GRACE_LOBBY_MS + 1);
    expect(store.get('RECON1')?.players.map((p) => p.id)).toEqual([a.id, b.id]);
    expect(broadcastSpy).not.toHaveBeenCalled();
  });

  it('does nothing when the disconnect is reported for an unknown player', () => {
    const { store, broadcaster, broadcastSpy } = makeDeps();
    seedSession(store, {
      code: 'NOPLR1',
      phase: 'lobby',
      players: [makePlayer('p1', 'Alex', true)]
    });
    const tracker = new ReconnectTracker({ store, broadcaster, now: () => NOW });

    tracker.onPlayerDisconnected('NOPLR1', 'ghost');
    vi.advanceTimersByTime(RECONNECT_GRACE_GAME_MS * 10);
    expect(broadcastSpy).not.toHaveBeenCalled();
  });

  it('honours custom grace windows passed in the constructor', () => {
    const { store, broadcaster, broadcastSpy } = makeDeps();
    const a = makePlayer('p1', 'Alex', true);
    const b = makePlayer('p2', 'Bea', false);
    seedSession(store, { code: 'CUSTOM', phase: 'voting', players: [a, b] });
    const tracker = new ReconnectTracker({
      store,
      broadcaster,
      now: () => NOW,
      lobbyGraceMs: 5_000,
      gameGraceMs: 10_000
    });

    tracker.onPlayerDisconnected('CUSTOM', b.id);
    vi.advanceTimersByTime(9_999);
    expect(store.get('CUSTOM')?.players.map((p) => p.id)).toEqual([a.id, b.id]);
    vi.advanceTimersByTime(1);
    expect(store.get('CUSTOM')?.players.map((p) => p.id)).toEqual([a.id]);
    expect(broadcastSpy).toHaveBeenCalledTimes(1);
  });
});
