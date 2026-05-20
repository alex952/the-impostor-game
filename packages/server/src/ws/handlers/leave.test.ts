import { describe, expect, it, vi } from 'vitest';
import type { WebSocket } from 'ws';
import type { LeaveMessage, Player, Session } from '@impostor/shared';
import { SessionStore } from '../../state/session-store.js';
import { ConnectionRegistry } from '../../state/connection-registry.js';
import type { HandlerContext } from '../dispatcher.js';
import { leaveHandler } from './leave.js';

const NOW = 1_700_000_000_000;
const LATER = NOW + 1_000;
const LEAVE_MESSAGE: LeaveMessage = { type: 'leave', payload: {} };

function makePlayer(id: string, name: string, joinedAt: number): Player {
  return { id, name, connected: true, joinedAt };
}

function makeLobby(players: Player[], hostId: string): Session {
  return {
    code: 'ABCDEF',
    createdAt: NOW,
    phase: 'lobby',
    hostPlayerId: hostId,
    players,
    roundIndex: 0,
    rounds: [],
    scores: Object.fromEntries(players.map((p) => [p.id, 0])),
    lastActivityAt: NOW,
    language: 'en-GB',
    enabledCategories: ['random']
  };
}

function harness(session: Session) {
  const store = new SessionStore();
  store.create('seed-host', NOW);
  const setSpy = vi.spyOn(store, 'set').mockImplementation(() => {});
  vi.spyOn(store, 'get').mockReturnValue(session);

  const registry = new ConnectionRegistry();
  const unregisterSpy = vi.spyOn(registry, 'unregister');

  const broadcast = vi.fn<[Session], void>();

  const contextFor = (player: Player): HandlerContext => ({
    session,
    player,
    store,
    registry,
    broadcast,
    now: () => LATER
  });

  return { store, registry, broadcast, setSpy, unregisterSpy, session, contextFor };
}

describe('leaveHandler', () => {
  it('removes a non-host player, persists the new state and broadcasts it', () => {
    const host = makePlayer('h', 'Host', NOW);
    const guest = makePlayer('g', 'Guest', NOW + 10);
    const session = makeLobby([host, guest], host.id);
    const h = harness(session);

    void leaveHandler(h.contextFor(guest), LEAVE_MESSAGE);

    expect(h.setSpy).toHaveBeenCalledTimes(1);
    const [code, next] = h.setSpy.mock.calls[0] as [string, Session];
    expect(code).toBe(session.code);
    expect(next).not.toBe(session);
    expect(next.players.map((p) => p.id)).toEqual([host.id]);
    expect(next.hostPlayerId).toBe(host.id);
    expect(next.phase).toBe('lobby');
    expect(next.lastActivityAt).toBe(LATER);

    expect(h.unregisterSpy).toHaveBeenCalledWith(session.code, guest.id);
    expect(h.broadcast).toHaveBeenCalledTimes(1);
    expect(h.broadcast).toHaveBeenCalledWith(next);
  });

  it('transfers host to the next-joined player when the host leaves in lobby', () => {
    const host = makePlayer('h', 'Host', NOW);
    const second = makePlayer('a', 'Second', NOW + 10);
    const third = makePlayer('b', 'Third', NOW + 20);
    const session = makeLobby([host, second, third], host.id);
    const h = harness(session);

    void leaveHandler(h.contextFor(host), LEAVE_MESSAGE);

    expect(h.setSpy).toHaveBeenCalledTimes(1);
    const next = h.setSpy.mock.calls[0]?.[1] as Session;
    expect(next.players.map((p) => p.id)).toEqual([second.id, third.id]);
    expect(next.hostPlayerId).toBe(second.id);
    expect(next.phase).toBe('lobby');

    expect(h.unregisterSpy).toHaveBeenCalledWith(session.code, host.id);
    expect(h.broadcast).toHaveBeenCalledWith(next);
  });

  it('transitions the session to cancelled when the last player leaves', () => {
    const host = makePlayer('h', 'Host', NOW);
    const session = makeLobby([host], host.id);
    const h = harness(session);

    void leaveHandler(h.contextFor(host), LEAVE_MESSAGE);

    expect(h.setSpy).toHaveBeenCalledTimes(1);
    const next = h.setSpy.mock.calls[0]?.[1] as Session;
    expect(next.players).toEqual([]);
    expect(next.phase).toBe('cancelled');

    expect(h.unregisterSpy).toHaveBeenCalledWith(session.code, host.id);
    expect(h.broadcast).toHaveBeenCalledWith(next);
  });

  it('unregisters the connection even when only one player remains after leaving', () => {
    const host = makePlayer('h', 'Host', NOW);
    const guest = makePlayer('g', 'Guest', NOW + 10);
    const session = makeLobby([host, guest], host.id);
    const h = harness(session);
    const ws = { send: vi.fn() } as unknown as WebSocket;
    h.registry.register(session.code, guest.id, ws);

    void leaveHandler(h.contextFor(guest), LEAVE_MESSAGE);

    expect(h.unregisterSpy).toHaveBeenCalledWith(session.code, guest.id);
    expect(h.registry.get(session.code, guest.id)).toBeUndefined();
  });

  it('is a no-op when the reducer rejects the leave (already cancelled)', () => {
    const host = makePlayer('h', 'Host', NOW);
    const session: Session = { ...makeLobby([host], host.id), phase: 'cancelled' };
    const h = harness(session);

    void leaveHandler(h.contextFor(host), LEAVE_MESSAGE);

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.unregisterSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
  });
});
