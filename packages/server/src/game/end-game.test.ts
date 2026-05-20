import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Player, Round, RoundOutcome, Session } from '@impostor/shared';
import { INTER_ROUND_PAUSE_MS, TOTAL_ROUNDS } from '@impostor/shared';
import { SessionStore } from '../state/session-store.js';
import { EndGameOrchestrator, type EndGameBroadcaster } from './end-game.js';

const NOW = 1_700_000_000_000;
const CODE = 'ABCDEF';

function makePlayer(id: string, name: string, joinedAt = NOW, connected = true): Player {
  return { id, name, connected, joinedAt };
}

function makeRound(index: number, overrides: Partial<Round> = {}): Round {
  const outcome: RoundOutcome = {
    winner: 'group',
    scoreDelta: { p1: 0, p2: 1, p3: 1 }
  };
  return {
    index,
    category: 'random',
    groupQuestionId: `g${index}`,
    impostorQuestionId: `i${index}`,
    impostorPlayerId: 'p1',
    answers: { p1: 'a', p2: 'b', p3: 'c' },
    readyForVote: ['p1', 'p2', 'p3'],
    votes: { p1: 'p2', p2: 'p1', p3: 'p1' },
    lockedVotes: { p1: 'p2', p2: 'p1', p3: 'p1' },
    outcome,
    startedAt: NOW,
    ...overrides
  };
}

function makeSession(
  players: Player[],
  rounds: Round[],
  scores: Record<string, number>,
  phase: Session['phase'] = 'revealing'
): Session {
  return {
    code: CODE,
    createdAt: NOW,
    phase,
    hostPlayerId: players[0]?.id ?? 'p1',
    players,
    roundIndex: rounds.length > 0 ? rounds.length - 1 : 0,
    rounds,
    scores,
    lastActivityAt: NOW,
    language: 'en-GB',
    enabledCategories: ['random']
  };
}

function harness(initial: Session, beginRoundResult?: Session) {
  const store = new SessionStore();
  let current: Session | undefined = initial;
  vi.spyOn(store, 'get').mockImplementation(() => current);
  const setSpy = vi.spyOn(store, 'set').mockImplementation((_code, next) => {
    current = next;
  });

  const broadcast = vi.fn<[Session], void>();
  const broadcaster: EndGameBroadcaster = { broadcast };

  // The default beginRound stub simulates the real round-runner's contract:
  // it writes the post-`BEGIN_ROUND` session to the store and broadcasts.
  const beginRound = vi.fn<[Session], Session>((session) => {
    const next: Session =
      beginRoundResult ??
      ({
        ...session,
        phase: 'answering',
        roundIndex: session.roundIndex + 1,
        lastActivityAt: NOW
      } satisfies Session);
    store.set(next.code, next);
    broadcast(next);
    return next;
  });

  const orchestrator = new EndGameOrchestrator({
    store,
    broadcaster,
    beginRound,
    now: () => NOW
  });

  return {
    store,
    setSpy,
    broadcast,
    beginRound,
    orchestrator,
    setCurrent: (s: Session | undefined): void => {
      current = s;
    }
  };
}

describe('EndGameOrchestrator', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('schedules an inter-round pause and advances to the next round via beginRound', () => {
    const players = [makePlayer('p1', 'Alice'), makePlayer('p2', 'Bob'), makePlayer('p3', 'Carol')];
    const rounds = [makeRound(0)];
    const session = makeSession(players, rounds, { p1: 0, p2: 1, p3: 1 });
    const h = harness(session);

    h.orchestrator.onRoundRevealed(session);

    // Nothing happens until the pause elapses.
    expect(h.beginRound).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();

    vi.advanceTimersByTime(INTER_ROUND_PAUSE_MS - 1);
    expect(h.beginRound).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);

    // NEXT_ROUND was dispatched (writes the cleared session), then beginRound
    // ran with the post-`NEXT_ROUND` snapshot.
    expect(h.setSpy).toHaveBeenCalled();
    expect(h.beginRound).toHaveBeenCalledTimes(1);
    const passedSession = h.beginRound.mock.calls[0]?.[0];
    expect(passedSession?.phase).toBe('revealing');
    expect(passedSession?.roundIndex).toBe(0);
  });

  it('advances to finished after the final reveal', () => {
    const players = [makePlayer('p1', 'Alice'), makePlayer('p2', 'Bob'), makePlayer('p3', 'Carol')];
    const rounds = Array.from({ length: TOTAL_ROUNDS }, (_, i) => makeRound(i));
    const scores = { p1: 4, p2: 3, p3: 3 };
    const session = makeSession(players, rounds, scores);
    expect(session.roundIndex).toBe(TOTAL_ROUNDS - 1);
    const h = harness(session);

    h.orchestrator.onRoundRevealed(session);

    vi.advanceTimersByTime(INTER_ROUND_PAUSE_MS);

    // END_GAME flipped the phase to `finished` and a broadcast went out with
    // the finished session. `beginRound` is not invoked.
    expect(h.beginRound).not.toHaveBeenCalled();
    expect(h.setSpy).toHaveBeenCalledTimes(1);
    const written = h.setSpy.mock.calls[0]?.[1] as Session;
    expect(written.phase).toBe('finished');
    expect(written.scores).toEqual(scores);
    expect(h.broadcast).toHaveBeenCalledTimes(1);
    expect(h.broadcast.mock.calls[0]?.[0].phase).toBe('finished');
  });

  it('preserves tied top scores into the finished session', () => {
    // PRD FR-061 sudden-death is intentionally not implemented in v1; tied
    // top scores should surface as-is in `session.scores` for the projector
    // to render as multiple co-winners.
    const players = [
      makePlayer('p1', 'Alice', NOW + 1),
      makePlayer('p2', 'Bob', NOW + 2),
      makePlayer('p3', 'Carol', NOW + 3)
    ];
    const rounds = Array.from({ length: TOTAL_ROUNDS }, (_, i) => makeRound(i));
    const scores = { p1: 5, p2: 5, p3: 2 };
    const session = makeSession(players, rounds, scores);
    const h = harness(session);

    h.orchestrator.onRoundRevealed(session);
    vi.advanceTimersByTime(INTER_ROUND_PAUSE_MS);

    const written = h.setSpy.mock.calls[0]?.[1] as Session;
    expect(written.phase).toBe('finished');
    expect(written.scores.p1).toBe(5);
    expect(written.scores.p2).toBe(5);
    expect(written.scores.p3).toBe(2);
  });

  it('is idempotent: repeated reveal callbacks schedule a single timer', () => {
    const players = [makePlayer('p1', 'Alice'), makePlayer('p2', 'Bob'), makePlayer('p3', 'Carol')];
    const session = makeSession(players, [makeRound(0)], { p1: 0, p2: 1, p3: 1 });
    const h = harness(session);
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');

    h.orchestrator.onRoundRevealed(session);
    h.orchestrator.onRoundRevealed(session);
    h.orchestrator.onRoundRevealed(session);

    expect(setTimeoutSpy).toHaveBeenCalledTimes(1);
    expect(setTimeoutSpy.mock.calls[0]?.[1]).toBe(INTER_ROUND_PAUSE_MS);

    vi.advanceTimersByTime(INTER_ROUND_PAUSE_MS);
    expect(h.beginRound).toHaveBeenCalledTimes(1);
  });

  it('cancel clears a pending inter-round timer', () => {
    const players = [makePlayer('p1', 'Alice'), makePlayer('p2', 'Bob'), makePlayer('p3', 'Carol')];
    const session = makeSession(players, [makeRound(0)], { p1: 0, p2: 1, p3: 1 });
    const h = harness(session);

    h.orchestrator.onRoundRevealed(session);
    h.orchestrator.cancel(CODE);

    vi.advanceTimersByTime(INTER_ROUND_PAUSE_MS + 1_000);

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
    expect(h.beginRound).not.toHaveBeenCalled();
  });

  it('cancel is safe to call when no timer is scheduled', () => {
    const players = [makePlayer('p1', 'Alice')];
    const session = makeSession(players, [], {}, 'lobby');
    const h = harness(session);

    expect(() => h.orchestrator.cancel(CODE)).not.toThrow();
  });

  it('invokes beginRound with the session resulting from NEXT_ROUND', () => {
    const players = [makePlayer('p1', 'Alice'), makePlayer('p2', 'Bob'), makePlayer('p3', 'Carol')];
    const rounds = [makeRound(0), makeRound(1)];
    const session = makeSession(players, rounds, { p1: 1, p2: 1, p3: 1 });
    expect(session.roundIndex).toBe(1);
    const h = harness(session);

    h.orchestrator.onRoundRevealed(session);
    vi.advanceTimersByTime(INTER_ROUND_PAUSE_MS);

    expect(h.beginRound).toHaveBeenCalledTimes(1);
    const passed = h.beginRound.mock.calls[0]?.[0];
    // NEXT_ROUND keeps phase as `revealing` (BEGIN_ROUND is the phase flip);
    // the meaningful change is `lastActivityAt`.
    expect(passed?.phase).toBe('revealing');
    expect(passed?.roundIndex).toBe(1);
    expect(passed?.rounds).toHaveLength(2);
  });

  it('ignores callbacks for sessions not in revealing', () => {
    const players = [makePlayer('p1', 'Alice'), makePlayer('p2', 'Bob'), makePlayer('p3', 'Carol')];
    const session = makeSession(players, [makeRound(0)], { p1: 0, p2: 1, p3: 1 }, 'voting');
    const h = harness(session);

    h.orchestrator.onRoundRevealed(session);

    vi.advanceTimersByTime(INTER_ROUND_PAUSE_MS + 1_000);

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
    expect(h.beginRound).not.toHaveBeenCalled();
  });

  it('does nothing if the session is gone when the timer fires', () => {
    const players = [makePlayer('p1', 'Alice'), makePlayer('p2', 'Bob'), makePlayer('p3', 'Carol')];
    const session = makeSession(players, [makeRound(0)], { p1: 0, p2: 1, p3: 1 });
    const h = harness(session);

    h.orchestrator.onRoundRevealed(session);
    h.setCurrent(undefined);

    vi.advanceTimersByTime(INTER_ROUND_PAUSE_MS);

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
    expect(h.beginRound).not.toHaveBeenCalled();
  });

  it('does nothing if the session has already left revealing when the timer fires', () => {
    const players = [makePlayer('p1', 'Alice'), makePlayer('p2', 'Bob'), makePlayer('p3', 'Carol')];
    const session = makeSession(players, [makeRound(0)], { p1: 0, p2: 1, p3: 1 });
    const h = harness(session);

    h.orchestrator.onRoundRevealed(session);
    h.setCurrent({ ...session, phase: 'cancelled' });

    vi.advanceTimersByTime(INTER_ROUND_PAUSE_MS);

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
    expect(h.beginRound).not.toHaveBeenCalled();
  });

  it('lets a new pause be scheduled for the next round after the previous one fired', () => {
    const players = [makePlayer('p1', 'Alice'), makePlayer('p2', 'Bob'), makePlayer('p3', 'Carol')];
    const session = makeSession(players, [makeRound(0)], { p1: 0, p2: 1, p3: 1 });
    const h = harness(session);

    h.orchestrator.onRoundRevealed(session);
    vi.advanceTimersByTime(INTER_ROUND_PAUSE_MS);
    expect(h.beginRound).toHaveBeenCalledTimes(1);

    // Now imagine the next reveal happens: a fresh session in `revealing`.
    const nextRevealed: Session = {
      ...session,
      roundIndex: 1,
      rounds: [...session.rounds, makeRound(1)]
    };
    h.setCurrent(nextRevealed);
    h.orchestrator.onRoundRevealed(nextRevealed);
    vi.advanceTimersByTime(INTER_ROUND_PAUSE_MS);

    expect(h.beginRound).toHaveBeenCalledTimes(2);
  });
});
