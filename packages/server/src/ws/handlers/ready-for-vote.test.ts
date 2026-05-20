import { describe, expect, it, vi } from 'vitest';
import type { WebSocket } from 'ws';
import type { Player, ReadyForVoteMessage, Round, ServerMessage, Session } from '@impostor/shared';
import { SessionStore } from '../../state/session-store.js';
import { ConnectionRegistry } from '../../state/connection-registry.js';
import type { HandlerContext } from '../dispatcher.js';
import { readyForVoteHandler } from './ready-for-vote.js';

const NOW = 1_700_000_000_000;
const LATER = NOW + 1_000;
const READY_MESSAGE: ReadyForVoteMessage = { type: 'ready_for_vote', payload: {} };

function makePlayer(id: string, name: string, joinedAt: number, connected = true): Player {
  return { id, name, connected, joinedAt };
}

function makeRound(players: Player[], readyForVote: string[] = []): Round {
  const impostor = players[0];
  if (!impostor) throw new Error('round needs at least one player');
  return {
    index: 0,
    category: 'random',
    groupQuestionId: 'gq-1',
    impostorQuestionId: 'iq-1',
    impostorPlayerId: impostor.id,
    answers: Object.fromEntries(players.map((p) => [p.id, `answer-${p.id}`])),
    readyForVote,
    votes: {},
    lockedVotes: {},
    startedAt: NOW
  };
}

function makeSession(
  players: Player[],
  phase: Session['phase'],
  readyForVote: string[] = []
): Session {
  const host = players[0];
  if (!host) throw new Error('session needs at least one player');
  return {
    code: 'ABCDEF',
    createdAt: NOW,
    phase,
    hostPlayerId: host.id,
    players,
    roundIndex: 0,
    rounds: [makeRound(players, readyForVote)],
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

function lastErrorReply(send: SendSpy): ServerMessage {
  const calls = send.mock.calls;
  const lastCall = calls[calls.length - 1];
  if (!lastCall) throw new Error('expected at least one send');
  return JSON.parse(lastCall[0]) as ServerMessage;
}

describe('readyForVoteHandler', () => {
  it('rejects with not_in_showing_answers when phase is wrong and does not mutate state', () => {
    const host = makePlayer('h', 'Host', NOW);
    const guest = makePlayer('g', 'Guest', NOW + 10);
    const guest2 = makePlayer('g2', 'Guest 2', NOW + 20);
    const session = makeSession([host, guest, guest2], 'answering');
    const h = harness(session);

    void readyForVoteHandler(h.contextFor(host), READY_MESSAGE);

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
    const reply = lastErrorReply(h.send);
    expect(reply.type).toBe('error');
    if (reply.type === 'error') {
      expect(reply.payload.code).toBe('not_in_showing_answers');
    }
  });

  it('records a single ready signal, broadcasts once and does not advance to voting', () => {
    const host = makePlayer('h', 'Host', NOW);
    const guest = makePlayer('g', 'Guest', NOW + 10);
    const guest2 = makePlayer('g2', 'Guest 2', NOW + 20);
    const session = makeSession([host, guest, guest2], 'showing_answers');
    const h = harness(session);

    void readyForVoteHandler(h.contextFor(host), READY_MESSAGE);

    expect(h.send).not.toHaveBeenCalled();
    expect(h.setSpy).toHaveBeenCalledTimes(1);
    const [code, next] = h.setSpy.mock.calls[0] as [string, Session];
    expect(code).toBe(session.code);
    expect(next).not.toBe(session);
    expect(next.phase).toBe('showing_answers');
    expect(next.rounds[0]?.readyForVote).toEqual([host.id]);

    expect(h.broadcast).toHaveBeenCalledTimes(1);
    expect(h.broadcast).toHaveBeenCalledWith(next);
  });

  it('advances to voting when the final connected player signals ready', () => {
    const host = makePlayer('h', 'Host', NOW);
    const guest = makePlayer('g', 'Guest', NOW + 10);
    const guest2 = makePlayer('g2', 'Guest 2', NOW + 20);
    const session = makeSession([host, guest, guest2], 'showing_answers', [host.id, guest.id]);
    const h = harness(session);

    void readyForVoteHandler(h.contextFor(guest2), READY_MESSAGE);

    expect(h.send).not.toHaveBeenCalled();
    expect(h.setSpy).toHaveBeenCalledTimes(2);
    const [, afterReady] = h.setSpy.mock.calls[0] as [string, Session];
    const [, afterVoting] = h.setSpy.mock.calls[1] as [string, Session];

    expect(afterReady.phase).toBe('showing_answers');
    expect(afterReady.rounds[0]?.readyForVote).toEqual([host.id, guest.id, guest2.id]);

    expect(afterVoting.phase).toBe('voting');
    expect(afterVoting.lastActivityAt).toBe(LATER);

    expect(h.broadcast).toHaveBeenCalledTimes(2);
    expect(h.broadcast).toHaveBeenNthCalledWith(1, afterReady);
    expect(h.broadcast).toHaveBeenNthCalledWith(2, afterVoting);
  });

  it('ignores disconnected players when counting all-ready and advances to voting', () => {
    const host = makePlayer('h', 'Host', NOW);
    const guest = makePlayer('g', 'Guest', NOW + 10);
    const ghost = makePlayer('x', 'Ghost', NOW + 20, false);
    const session = makeSession([host, guest, ghost], 'showing_answers', [host.id]);
    const h = harness(session);

    void readyForVoteHandler(h.contextFor(guest), READY_MESSAGE);

    expect(h.setSpy).toHaveBeenCalledTimes(2);
    const [, afterVoting] = h.setSpy.mock.calls[1] as [string, Session];
    expect(afterVoting.phase).toBe('voting');
    expect(h.broadcast).toHaveBeenCalledTimes(2);
  });

  it('is a no-op when the same player signals ready twice', () => {
    const host = makePlayer('h', 'Host', NOW);
    const guest = makePlayer('g', 'Guest', NOW + 10);
    const guest2 = makePlayer('g2', 'Guest 2', NOW + 20);
    const session = makeSession([host, guest, guest2], 'showing_answers', [host.id]);
    const h = harness(session);

    void readyForVoteHandler(h.contextFor(host), READY_MESSAGE);

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
    expect(h.send).not.toHaveBeenCalled();
  });
});
