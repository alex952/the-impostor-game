import { describe, expect, it, vi } from 'vitest';
import type { WebSocket } from 'ws';
import type { CastVoteMessage, Player, Round, ServerMessage, Session } from '@impostor/shared';
import { SessionStore } from '../../state/session-store.js';
import { ConnectionRegistry } from '../../state/connection-registry.js';
import type { HandlerContext } from '../dispatcher.js';
import { castVoteHandler } from './cast-vote.js';

const NOW = 1_700_000_000_000;
const LATER = NOW + 1_000;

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

function castMessage(suspectId: string | null): CastVoteMessage {
  return { type: 'cast_vote', payload: { suspectId } };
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

function makeVotingSession(): { session: Session; players: Player[] } {
  const p1 = makePlayer('p1', 'Alice', NOW);
  const p2 = makePlayer('p2', 'Bob', NOW + 10);
  const p3 = makePlayer('p3', 'Carol', NOW + 20);
  const players = [p1, p2, p3];
  const session = makeSession(players, p1.id, 'voting', makeRound());
  return { session, players };
}

describe('castVoteHandler', () => {
  it('rejects with not_in_voting when phase is not voting', () => {
    const p1 = makePlayer('p1', 'Alice', NOW);
    const p2 = makePlayer('p2', 'Bob', NOW + 10);
    const session = makeSession([p1, p2], p1.id, 'showing_answers', makeRound());
    const h = harness(session);

    void castVoteHandler(h.contextFor(p2), castMessage('p1'));

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
    const reply = lastReply(h.send);
    expect(reply.type).toBe('error');
    if (reply.type === 'error') {
      expect(reply.payload.code).toBe('not_in_voting');
    }
  });

  it('rejects with cannot_vote_for_self when suspectId is the voter', () => {
    const { session, players } = makeVotingSession();
    const voter = players[1];
    if (!voter) throw new Error('test setup');
    const h = harness(session);

    void castVoteHandler(h.contextFor(voter), castMessage(voter.id));

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
    const reply = lastReply(h.send);
    expect(reply.type).toBe('error');
    if (reply.type === 'error') {
      expect(reply.payload.code).toBe('cannot_vote_for_self');
    }
  });

  it('rejects with invalid_suspect when suspectId is not a session member', () => {
    const { session, players } = makeVotingSession();
    const voter = players[1];
    if (!voter) throw new Error('test setup');
    const h = harness(session);

    void castVoteHandler(h.contextFor(voter), castMessage('ghost'));

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
    const reply = lastReply(h.send);
    expect(reply.type).toBe('error');
    if (reply.type === 'error') {
      expect(reply.payload.code).toBe('invalid_suspect');
    }
  });

  it('rejects with vote_already_locked when the voter has locked', () => {
    const p1 = makePlayer('p1', 'Alice', NOW);
    const p2 = makePlayer('p2', 'Bob', NOW + 10);
    const p3 = makePlayer('p3', 'Carol', NOW + 20);
    const round = makeRound({
      votes: { p2: 'p1' },
      lockedVotes: { p2: 'p1' }
    });
    const session = makeSession([p1, p2, p3], p1.id, 'voting', round);
    const h = harness(session);

    void castVoteHandler(h.contextFor(p2), castMessage('p3'));

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
    const reply = lastReply(h.send);
    expect(reply.type).toBe('error');
    if (reply.type === 'error') {
      expect(reply.payload.code).toBe('vote_already_locked');
    }
  });

  it('records a tentative vote and broadcasts on success', () => {
    const { session, players } = makeVotingSession();
    const voter = players[1];
    if (!voter) throw new Error('test setup');
    const h = harness(session);

    void castVoteHandler(h.contextFor(voter), castMessage('p1'));

    expect(h.send).not.toHaveBeenCalled();
    expect(h.setSpy).toHaveBeenCalledTimes(1);
    const [code, next] = h.setSpy.mock.calls[0] as [string, Session];
    expect(code).toBe(session.code);
    expect(next).not.toBe(session);
    expect(next.rounds[0]?.votes[voter.id]).toBe('p1');
    expect(next.rounds[0]?.lockedVotes[voter.id]).toBeUndefined();
    expect(next.lastActivityAt).toBe(LATER);

    expect(h.broadcast).toHaveBeenCalledTimes(1);
    expect(h.broadcast).toHaveBeenCalledWith(next);
  });

  it('accepts null suspectId as an abstain tentative vote', () => {
    const { session, players } = makeVotingSession();
    const voter = players[1];
    if (!voter) throw new Error('test setup');
    const h = harness(session);

    void castVoteHandler(h.contextFor(voter), castMessage(null));

    expect(h.send).not.toHaveBeenCalled();
    expect(h.setSpy).toHaveBeenCalledTimes(1);
    const next = h.setSpy.mock.calls[0]?.[1] as Session;
    expect(next.rounds[0]?.votes[voter.id]).toBeNull();
    expect(h.broadcast).toHaveBeenCalledWith(next);
  });

  it('allows changing the tentative vote before locking', () => {
    const p1 = makePlayer('p1', 'Alice', NOW);
    const p2 = makePlayer('p2', 'Bob', NOW + 10);
    const p3 = makePlayer('p3', 'Carol', NOW + 20);
    const round = makeRound({ votes: { p2: 'p1' } });
    const session = makeSession([p1, p2, p3], p1.id, 'voting', round);
    const h = harness(session);

    void castVoteHandler(h.contextFor(p2), castMessage('p3'));

    expect(h.setSpy).toHaveBeenCalledTimes(1);
    const next = h.setSpy.mock.calls[0]?.[1] as Session;
    expect(next.rounds[0]?.votes['p2']).toBe('p3');
    expect(h.broadcast).toHaveBeenCalledWith(next);
  });
});
