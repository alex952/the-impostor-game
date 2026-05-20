import { describe, expect, it, vi } from 'vitest';
import type { WebSocket } from 'ws';
import type { Player, Round, ServerMessage, Session, SubmitAnswerMessage } from '@impostor/shared';
import { ANSWER_MAX_CHARS } from '@impostor/shared';
import { SessionStore } from '../../state/session-store.js';
import { ConnectionRegistry } from '../../state/connection-registry.js';
import type { HandlerContext } from '../dispatcher.js';
import { submitAnswerHandler } from './submit-answer.js';

const NOW = 1_700_000_000_000;
const LATER = NOW + 1_000;

function makePlayer(id: string, name: string, joinedAt: number): Player {
  return { id, name, connected: true, joinedAt };
}

function makeRound(overrides: Partial<Round> = {}): Round {
  return {
    index: 0,
    category: 'food',
    groupQuestionId: 'g1',
    impostorQuestionId: 'i1',
    impostorPlayerId: 'h',
    answers: {},
    readyForVote: [],
    votes: {},
    lockedVotes: {},
    startedAt: NOW,
    ...overrides
  };
}

function makeSession(
  players: Player[],
  hostId: string,
  phase: Session['phase'] = 'answering',
  rounds: Round[] = [makeRound({ impostorPlayerId: hostId })]
): Session {
  return {
    code: 'ABCDEF',
    createdAt: NOW,
    phase,
    hostPlayerId: hostId,
    players,
    roundIndex: rounds.length > 0 ? rounds.length - 1 : 0,
    rounds,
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

function makeMessage(answer: string): SubmitAnswerMessage {
  return { type: 'submit_answer', payload: { answer } };
}

describe('submitAnswerHandler', () => {
  it('rejects with not_in_answering when phase is not answering', () => {
    const host = makePlayer('h', 'Host', NOW);
    const guest = makePlayer('g', 'Guest', NOW + 10);
    const session = makeSession([host, guest], host.id, 'lobby', []);
    const h = harness(session);

    void submitAnswerHandler(h.contextFor(guest), makeMessage('chips'));

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
    const reply = lastErrorReply(h.send);
    expect(reply.type).toBe('error');
    if (reply.type === 'error') {
      expect(reply.payload.code).toBe('not_in_answering');
    }
  });

  it('rejects with answer_too_long when over the character cap', () => {
    const host = makePlayer('h', 'Host', NOW);
    const guest = makePlayer('g', 'Guest', NOW + 10);
    const session = makeSession([host, guest], host.id);
    const h = harness(session);
    const tooLong = 'x'.repeat(ANSWER_MAX_CHARS + 1);

    void submitAnswerHandler(h.contextFor(guest), makeMessage(tooLong));

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
    const reply = lastErrorReply(h.send);
    expect(reply.type).toBe('error');
    if (reply.type === 'error') {
      expect(reply.payload.code).toBe('answer_too_long');
    }
  });

  it('accepts an empty answer and records it in the current round', () => {
    const host = makePlayer('h', 'Host', NOW);
    const guest = makePlayer('g', 'Guest', NOW + 10);
    const session = makeSession([host, guest], host.id);
    const h = harness(session);

    void submitAnswerHandler(h.contextFor(guest), makeMessage(''));

    expect(h.send).not.toHaveBeenCalled();
    expect(h.setSpy).toHaveBeenCalledTimes(1);
    const next = h.setSpy.mock.calls[0]?.[1] as Session;
    const round = next.rounds[next.roundIndex];
    expect(round?.answers[guest.id]).toBe('');
  });

  it('records a successful submission in round.answers, writes state and broadcasts', () => {
    const host = makePlayer('h', 'Host', NOW);
    const guest = makePlayer('g', 'Guest', NOW + 10);
    const session = makeSession([host, guest], host.id);
    const h = harness(session);

    void submitAnswerHandler(h.contextFor(guest), makeMessage('chips'));

    expect(h.send).not.toHaveBeenCalled();
    expect(h.setSpy).toHaveBeenCalledTimes(1);
    const [code, next] = h.setSpy.mock.calls[0] as [string, Session];
    expect(code).toBe(session.code);
    expect(next).not.toBe(session);
    expect(next.lastActivityAt).toBe(LATER);
    const round = next.rounds[next.roundIndex];
    expect(round?.answers).toEqual({ [guest.id]: 'chips' });

    expect(h.broadcast).toHaveBeenCalledTimes(1);
    expect(h.broadcast).toHaveBeenCalledWith(next);
  });

  it('rejects a second submission from the same player with answer_already_submitted', () => {
    const host = makePlayer('h', 'Host', NOW);
    const guest = makePlayer('g', 'Guest', NOW + 10);
    const session = makeSession([host, guest], host.id, 'answering', [
      makeRound({ impostorPlayerId: host.id, answers: { [guest.id]: 'chips' } })
    ]);
    const h = harness(session);

    void submitAnswerHandler(h.contextFor(guest), makeMessage('pizza'));

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
    const reply = lastErrorReply(h.send);
    expect(reply.type).toBe('error');
    if (reply.type === 'error') {
      expect(reply.payload.code).toBe('answer_already_submitted');
    }
  });
});
