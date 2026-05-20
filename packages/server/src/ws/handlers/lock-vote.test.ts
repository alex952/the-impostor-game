import { describe, expect, it, vi } from 'vitest';
import type { WebSocket } from 'ws';
import type { LockVoteMessage, Player, Round, ServerMessage, Session } from '@impostor/shared';
import { SessionStore } from '../../state/session-store.js';
import { ConnectionRegistry } from '../../state/connection-registry.js';
import type { HandlerContext } from '../dispatcher.js';
import { lockVoteHandler } from './lock-vote.js';

const NOW = 1_700_000_000_000;
const LATER = NOW + 1_000;
const LOCK_MESSAGE: LockVoteMessage = { type: 'lock_vote', payload: {} };

function makePlayer(id: string, name: string, joinedAt: number): Player {
  return { id, name, connected: true, joinedAt };
}

function makeRound(overrides: Partial<Round> = {}): Round {
  return {
    index: 0,
    category: 'general',
    groupQuestionId: 'q-g-0',
    impostorQuestionId: 'q-i-0',
    impostorPlayerId: 'p1',
    answers: { p1: 'a', p2: 'b', p3: 'c' },
    readyForVote: ['p1', 'p2', 'p3'],
    votes: {},
    lockedVotes: {},
    startedAt: NOW,
    ...overrides
  };
}

function makeSession(
  players: Player[],
  hostId: string,
  phase: Session['phase'],
  round?: Round
): Session {
  return {
    code: 'ABCDEF',
    createdAt: NOW,
    phase,
    hostPlayerId: hostId,
    players,
    roundIndex: 0,
    rounds: round ? [round] : [],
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
  const send = vi.fn<[string], void>();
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

function lastReply(send: ReturnType<typeof vi.fn<[string], void>>): ServerMessage {
  const lastCall = send.mock.calls[send.mock.calls.length - 1];
  if (!lastCall) throw new Error('expected at least one send');
  return JSON.parse(lastCall[0]) as ServerMessage;
}

describe('lockVoteHandler', () => {
  it('rejects with not_in_voting when phase is not voting', () => {
    const p1 = makePlayer('p1', 'Alice', NOW);
    const p2 = makePlayer('p2', 'Bob', NOW + 10);
    const session = makeSession([p1, p2], p1.id, 'showing_answers', makeRound());
    const h = harness(session);

    void lockVoteHandler(h.contextFor(p2), LOCK_MESSAGE);

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
    const reply = lastReply(h.send);
    expect(reply.type).toBe('error');
    if (reply.type === 'error') {
      expect(reply.payload.code).toBe('not_in_voting');
    }
  });

  it('rejects with no_tentative_vote when the player has not cast yet', () => {
    const p1 = makePlayer('p1', 'Alice', NOW);
    const p2 = makePlayer('p2', 'Bob', NOW + 10);
    const p3 = makePlayer('p3', 'Carol', NOW + 20);
    const session = makeSession([p1, p2, p3], p1.id, 'voting', makeRound());
    const h = harness(session);

    void lockVoteHandler(h.contextFor(p2), LOCK_MESSAGE);

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
    const reply = lastReply(h.send);
    expect(reply.type).toBe('error');
    if (reply.type === 'error') {
      expect(reply.payload.code).toBe('no_tentative_vote');
    }
  });

  it('rejects with vote_already_locked when the player has already locked', () => {
    const p1 = makePlayer('p1', 'Alice', NOW);
    const p2 = makePlayer('p2', 'Bob', NOW + 10);
    const p3 = makePlayer('p3', 'Carol', NOW + 20);
    const round = makeRound({
      votes: { p2: 'p1' },
      lockedVotes: { p2: 'p1' }
    });
    const session = makeSession([p1, p2, p3], p1.id, 'voting', round);
    const h = harness(session);

    void lockVoteHandler(h.contextFor(p2), LOCK_MESSAGE);

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
    const reply = lastReply(h.send);
    expect(reply.type).toBe('error');
    if (reply.type === 'error') {
      expect(reply.payload.code).toBe('vote_already_locked');
    }
  });

  it('promotes the tentative vote to locked and broadcasts on success', () => {
    const p1 = makePlayer('p1', 'Alice', NOW);
    const p2 = makePlayer('p2', 'Bob', NOW + 10);
    const p3 = makePlayer('p3', 'Carol', NOW + 20);
    const round = makeRound({ votes: { p2: 'p1' } });
    const session = makeSession([p1, p2, p3], p1.id, 'voting', round);
    const h = harness(session);

    void lockVoteHandler(h.contextFor(p2), LOCK_MESSAGE);

    expect(h.send).not.toHaveBeenCalled();
    expect(h.setSpy).toHaveBeenCalledTimes(1);
    const [code, next] = h.setSpy.mock.calls[0] as [string, Session];
    expect(code).toBe(session.code);
    expect(next).not.toBe(session);
    expect(next.rounds[0]?.lockedVotes['p2']).toBe('p1');
    expect(next.rounds[0]?.votes['p2']).toBe('p1');
    expect(next.lastActivityAt).toBe(LATER);

    expect(h.broadcast).toHaveBeenCalledTimes(1);
    expect(h.broadcast).toHaveBeenCalledWith(next);
  });

  it('locks a null tentative vote as a recorded abstention', () => {
    const p1 = makePlayer('p1', 'Alice', NOW);
    const p2 = makePlayer('p2', 'Bob', NOW + 10);
    const p3 = makePlayer('p3', 'Carol', NOW + 20);
    const round = makeRound({ votes: { p2: null } });
    const session = makeSession([p1, p2, p3], p1.id, 'voting', round);
    const h = harness(session);

    void lockVoteHandler(h.contextFor(p2), LOCK_MESSAGE);

    expect(h.send).not.toHaveBeenCalled();
    expect(h.setSpy).toHaveBeenCalledTimes(1);
    const next = h.setSpy.mock.calls[0]?.[1] as Session;
    expect(next.rounds[0]?.lockedVotes['p2']).toBeNull();
    expect(h.broadcast).toHaveBeenCalledWith(next);
  });
});
