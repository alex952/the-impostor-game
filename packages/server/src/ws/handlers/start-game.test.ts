import { describe, expect, it, vi } from 'vitest';
import type { WebSocket } from 'ws';
import type { Player, ServerMessage, Session, StartGameMessage } from '@impostor/shared';
import { MIN_PLAYERS } from '@impostor/shared';
import { SessionStore } from '../../state/session-store.js';
import { ConnectionRegistry } from '../../state/connection-registry.js';
import type { HandlerContext } from '../dispatcher.js';
import { startGameHandler } from './start-game.js';

const NOW = 1_700_000_000_000;
const LATER = NOW + 1_000;
const START_MESSAGE: StartGameMessage = { type: 'start_game', payload: {} };

function makePlayer(id: string, name: string, joinedAt: number): Player {
  return { id, name, connected: true, joinedAt };
}

function makeLobby(players: Player[], hostId: string, phase: Session['phase'] = 'lobby'): Session {
  return {
    code: 'ABCDEF',
    createdAt: NOW,
    phase,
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
  const send: SendSpy = makeSendSpy();
  const ws = { send } as unknown as WebSocket;

  const broadcast = vi.fn<[Session], void>();

  const contextFor = (player: Player): HandlerContext => {
    registry.register(session.code, player.id, ws);
    return {
      session,
      player,
      store,
      registry,
      broadcast,
      now: () => LATER
    };
  };

  return { store, registry, broadcast, setSpy, send, ws, session, contextFor };
}

type SendSpy = ReturnType<typeof makeSendSpy>;

function makeSendSpy() {
  return vi.fn<[string], void>();
}

function lastErrorReply(send: SendSpy): ServerMessage {
  const calls = send.mock.calls;
  const lastCall = calls[calls.length - 1];
  if (!lastCall) throw new Error('expected at least one send');
  return JSON.parse(lastCall[0]) as ServerMessage;
}

function makeMinLobby(): { session: Session; host: Player; guests: Player[] } {
  const host = makePlayer('h', 'Host', NOW);
  const guests = Array.from({ length: MIN_PLAYERS - 1 }, (_, i) =>
    makePlayer(`g${i}`, `Guest ${i}`, NOW + (i + 1) * 10)
  );
  const session = makeLobby([host, ...guests], host.id);
  return { session, host, guests };
}

describe('startGameHandler', () => {
  it('rejects a non-host with a not_host error and does not mutate state', () => {
    const { session, host, guests } = makeMinLobby();
    const nonHost = guests[0];
    if (!nonHost) throw new Error('test setup needs at least one guest');
    const h = harness(session);

    void startGameHandler(h.contextFor(nonHost), START_MESSAGE);

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
    const reply = lastErrorReply(h.send);
    expect(reply.type).toBe('error');
    if (reply.type === 'error') {
      expect(reply.payload.code).toBe('not_host');
    }
    expect(host.id).toBe(session.hostPlayerId);
  });

  it('rejects with too_few_players when below MIN_PLAYERS and does not mutate state', () => {
    const host = makePlayer('h', 'Host', NOW);
    const guest = makePlayer('g', 'Guest', NOW + 10);
    const session = makeLobby([host, guest], host.id);
    const h = harness(session);
    expect(session.players.length).toBeLessThan(MIN_PLAYERS);

    void startGameHandler(h.contextFor(host), START_MESSAGE);

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
    const reply = lastErrorReply(h.send);
    expect(reply.type).toBe('error');
    if (reply.type === 'error') {
      expect(reply.payload.code).toBe('too_few_players');
    }
  });

  it('rejects with not_in_lobby when phase is not lobby and does not mutate state', () => {
    const { session: base, host } = makeMinLobby();
    const session: Session = { ...base, phase: 'answering' };
    const h = harness(session);

    void startGameHandler(h.contextFor(host), START_MESSAGE);

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
    const reply = lastErrorReply(h.send);
    expect(reply.type).toBe('error');
    if (reply.type === 'error') {
      expect(reply.payload.code).toBe('not_in_lobby');
    }
  });

  it('on the happy path advances state via the reducer, writes it and broadcasts', () => {
    const { session, host } = makeMinLobby();
    const h = harness(session);

    void startGameHandler(h.contextFor(host), START_MESSAGE);

    expect(h.send).not.toHaveBeenCalled();
    expect(h.setSpy).toHaveBeenCalledTimes(1);
    const [code, next] = h.setSpy.mock.calls[0] as [string, Session];
    expect(code).toBe(session.code);
    expect(next).not.toBe(session);
    expect(next.lastActivityAt).toBe(LATER);
    expect(next.players).toEqual(session.players);
    expect(next.hostPlayerId).toBe(session.hostPlayerId);

    expect(h.broadcast).toHaveBeenCalledTimes(1);
    expect(h.broadcast).toHaveBeenCalledWith(next);
  });
});
