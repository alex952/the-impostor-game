import { describe, expect, it, vi } from 'vitest';
import type { WebSocket } from 'ws';
import type {
  Player,
  RequestRematchMessage,
  Round,
  ServerMessage,
  Session
} from '@impostor/shared';
import { SessionStore } from '../../state/session-store.js';
import { ConnectionRegistry } from '../../state/connection-registry.js';
import type { HandlerContext } from '../dispatcher.js';
import { requestRematchHandler } from './request-rematch.js';

const NOW = 1_700_000_000_000;
const LATER = NOW + 1_000;
const REMATCH_MESSAGE: RequestRematchMessage = { type: 'request_rematch', payload: {} };

function makePlayer(id: string, name: string, joinedAt: number): Player {
  return { id, name, connected: true, joinedAt };
}

function makeRound(index: number, impostorPlayerId: string): Round {
  return {
    index,
    category: 'random',
    groupQuestionId: `g-${index}`,
    impostorQuestionId: `i-${index}`,
    impostorPlayerId,
    answers: {},
    readyForVote: [],
    votes: {},
    lockedVotes: {},
    startedAt: NOW
  };
}

function makeFinishedSession(players: Player[], hostId: string): Session {
  const rounds = [makeRound(0, hostId), makeRound(1, hostId)];
  return {
    code: 'ABCDEF',
    createdAt: NOW,
    phase: 'finished',
    hostPlayerId: hostId,
    players,
    roundIndex: rounds.length - 1,
    rounds,
    scores: Object.fromEntries(players.map((p, i) => [p.id, (i + 1) * 3])),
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

describe('requestRematchHandler', () => {
  it('rejects a non-host with not_host and does not mutate state', () => {
    const host = makePlayer('h', 'Host', NOW);
    const guest = makePlayer('g', 'Guest', NOW + 10);
    const session = makeFinishedSession([host, guest], host.id);
    const h = harness(session);

    void requestRematchHandler(h.contextFor(guest), REMATCH_MESSAGE);

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
    const reply = lastErrorReply(h.send);
    expect(reply.type).toBe('error');
    if (reply.type === 'error') {
      expect(reply.payload.code).toBe('not_host');
    }
  });

  it('rejects with not_in_finished_state when phase is not finished and does not mutate state', () => {
    const host = makePlayer('h', 'Host', NOW);
    const guest = makePlayer('g', 'Guest', NOW + 10);
    const base = makeFinishedSession([host, guest], host.id);
    const session: Session = { ...base, phase: 'lobby' };
    const h = harness(session);

    void requestRematchHandler(h.contextFor(host), REMATCH_MESSAGE);

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
    const reply = lastErrorReply(h.send);
    expect(reply.type).toBe('error');
    if (reply.type === 'error') {
      expect(reply.payload.code).toBe('not_in_finished_state');
    }
  });

  it('on the happy path resets scores and rounds, preserves the roster and broadcasts', () => {
    const host = makePlayer('h', 'Host', NOW);
    const guest1 = makePlayer('g1', 'Guest 1', NOW + 10);
    const guest2 = makePlayer('g2', 'Guest 2', NOW + 20);
    const session = makeFinishedSession([host, guest1, guest2], host.id);
    const h = harness(session);

    void requestRematchHandler(h.contextFor(host), REMATCH_MESSAGE);

    expect(h.send).not.toHaveBeenCalled();
    expect(h.setSpy).toHaveBeenCalledTimes(1);
    const [code, next] = h.setSpy.mock.calls[0] as [string, Session];
    expect(code).toBe(session.code);
    expect(next).not.toBe(session);
    expect(next.phase).toBe('lobby');
    expect(next.roundIndex).toBe(0);
    expect(next.rounds).toEqual([]);
    expect(next.scores).toEqual({ [host.id]: 0, [guest1.id]: 0, [guest2.id]: 0 });
    expect(next.players).toEqual(session.players);
    expect(next.hostPlayerId).toBe(session.hostPlayerId);
    expect(next.code).toBe(session.code);
    expect(next.createdAt).toBe(session.createdAt);
    expect(next.lastActivityAt).toBe(LATER);

    expect(h.broadcast).toHaveBeenCalledTimes(1);
    expect(h.broadcast).toHaveBeenCalledWith(next);
  });
});
