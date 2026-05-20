import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Player, Round, Session } from '@impostor/shared';
import { ANSWER_TIMEOUT_MS } from '@impostor/shared';
import { SessionStore } from '../state/session-store.js';
import { AnswerCollector, type AnswerBroadcaster } from './answer-collector.js';

const NOW = 1_700_000_000_000;
const CODE = 'ABCDEF';

function makePlayer(id: string, name: string, connected = true): Player {
  return { id, name, connected, joinedAt: NOW };
}

function makeRound(overrides: Partial<Round> = {}): Round {
  return {
    index: 0,
    category: 'random',
    groupQuestionId: 'g1',
    impostorQuestionId: 'i1',
    impostorPlayerId: 'p1',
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
  rounds: Round[] = [makeRound({ impostorPlayerId: hostId })],
  phase: Session['phase'] = 'answering'
): Session {
  return {
    code: CODE,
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

function harness(initial: Session) {
  const store = new SessionStore();
  // The store doesn't have a session record for CODE; install our own backing
  // so set/get round-trip the session under test.
  let current: Session | undefined = initial;
  vi.spyOn(store, 'get').mockImplementation(() => current);
  const setSpy = vi.spyOn(store, 'set').mockImplementation((_code, next) => {
    current = next;
  });
  const broadcast = vi.fn<[Session], void>();
  const broadcaster: AnswerBroadcaster = { broadcast };
  const collector = new AnswerCollector({ store, broadcaster, now: () => NOW });
  return { store, broadcaster, broadcast, setSpy, collector };
}

describe('AnswerCollector', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('transitions immediately to showing_answers when all connected players have submitted', () => {
    const host = makePlayer('p1', 'Host');
    const guest = makePlayer('p2', 'Guest');
    const round = makeRound({ impostorPlayerId: host.id, answers: { p1: 'chips', p2: 'pizza' } });
    const session = makeSession([host, guest], host.id, [round]);
    const h = harness(session);

    h.collector.onAnswerSubmitted(session);

    expect(h.setSpy).toHaveBeenCalledTimes(1);
    const [code, next] = h.setSpy.mock.calls[0] as [string, Session];
    expect(code).toBe(CODE);
    expect(next.phase).toBe('showing_answers');
    expect(h.broadcast).toHaveBeenCalledTimes(1);
    expect(h.broadcast).toHaveBeenCalledWith(next);

    vi.advanceTimersByTime(ANSWER_TIMEOUT_MS + 1_000);
    // No further activity from a timer that should never have armed.
    expect(h.setSpy).toHaveBeenCalledTimes(1);
    expect(h.broadcast).toHaveBeenCalledTimes(1);
  });

  it('fills missing answers with the placeholder and transitions on timeout', () => {
    const host = makePlayer('p1', 'Host');
    const guest = makePlayer('p2', 'Guest');
    const round = makeRound({ impostorPlayerId: host.id, answers: { p1: 'chips' } });
    const session = makeSession([host, guest], host.id, [round]);
    const h = harness(session);

    h.collector.onAnswerSubmitted(session);
    // Timer scheduled but not fired yet; no writes.
    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();

    vi.advanceTimersByTime(ANSWER_TIMEOUT_MS);

    // Last call is the BEGIN_SHOWING_ANSWERS write; the fill writes precede it.
    expect(h.broadcast).toHaveBeenCalledTimes(1);
    const finalCall = h.broadcast.mock.calls[h.broadcast.mock.calls.length - 1];
    if (!finalCall) throw new Error('expected a broadcast');
    const finalSession = finalCall[0];
    expect(finalSession.phase).toBe('showing_answers');
    const finalRound = finalSession.rounds[finalSession.roundIndex];
    expect(finalRound?.answers).toEqual({ p1: 'chips', p2: '?' });
  });

  it('does nothing after cancel even if the timer would otherwise have fired', () => {
    const host = makePlayer('p1', 'Host');
    const guest = makePlayer('p2', 'Guest');
    const round = makeRound({ impostorPlayerId: host.id, answers: { p1: 'chips' } });
    const session = makeSession([host, guest], host.id, [round]);
    const h = harness(session);

    h.collector.onAnswerSubmitted(session);
    h.collector.cancel(CODE);

    vi.advanceTimersByTime(ANSWER_TIMEOUT_MS + 1_000);

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
  });

  it('does not wait on disconnected players', () => {
    const host = makePlayer('p1', 'Host', true);
    const dropped = makePlayer('p2', 'Dropped', false);
    const round = makeRound({ impostorPlayerId: host.id, answers: { p1: 'chips' } });
    const session = makeSession([host, dropped], host.id, [round]);
    const h = harness(session);

    h.collector.onAnswerSubmitted(session);

    expect(h.setSpy).toHaveBeenCalledTimes(1);
    const next = h.setSpy.mock.calls[0]?.[1] as Session;
    expect(next.phase).toBe('showing_answers');
  });

  it('schedules at most one timer for a session across repeated calls', () => {
    const host = makePlayer('p1', 'Host');
    const guest = makePlayer('p2', 'Guest');
    const third = makePlayer('p3', 'Third');
    const round = makeRound({ impostorPlayerId: host.id, answers: { p1: 'chips' } });
    const session = makeSession([host, guest, third], host.id, [round]);
    const h = harness(session);
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');

    h.collector.onAnswerSubmitted(session);
    h.collector.onAnswerSubmitted(session);
    h.collector.onAnswerSubmitted(session);

    expect(setTimeoutSpy).toHaveBeenCalledTimes(1);
    expect(setTimeoutSpy.mock.calls[0]?.[1]).toBe(ANSWER_TIMEOUT_MS);
  });

  it('ignores calls when the session is no longer in answering', () => {
    const host = makePlayer('p1', 'Host');
    const guest = makePlayer('p2', 'Guest');
    const round = makeRound({ impostorPlayerId: host.id, answers: { p1: 'chips', p2: 'pizza' } });
    const session = makeSession([host, guest], host.id, [round], 'showing_answers');
    const h = harness(session);

    h.collector.onAnswerSubmitted(session);

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();

    vi.advanceTimersByTime(ANSWER_TIMEOUT_MS + 1_000);
    expect(h.setSpy).not.toHaveBeenCalled();
  });

  it('handles the timer firing after the phase has already advanced', () => {
    const host = makePlayer('p1', 'Host');
    const guest = makePlayer('p2', 'Guest');
    const round = makeRound({ impostorPlayerId: host.id, answers: { p1: 'chips' } });
    const session = makeSession([host, guest], host.id, [round]);
    const h = harness(session);

    h.collector.onAnswerSubmitted(session);
    // Race condition: the session has progressed before the timer fires.
    h.setSpy.mockClear();
    h.broadcast.mockClear();
    const advanced: Session = { ...session, phase: 'voting' };
    vi.spyOn(h.store, 'get').mockReturnValue(advanced);

    vi.advanceTimersByTime(ANSWER_TIMEOUT_MS);

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
  });
});
