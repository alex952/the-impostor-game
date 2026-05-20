import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Player, Round, RoundOutcome, Session } from '@impostor/shared';
import { REVEAL_COUNTDOWN_MS, VOTE_TIMEOUT_MS } from '@impostor/shared';
import { SessionStore } from '../state/session-store.js';
import { VoteTimer, type ScoringFn, type VoteBroadcaster } from './vote-timer.js';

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
  rounds: Round[] = [makeRound({ impostorPlayerId: hostId })],
  phase: Session['phase'] = 'voting'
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

function harness(initial: Session, outcome?: RoundOutcome) {
  const store = new SessionStore();
  let current: Session | undefined = initial;
  const getSpy = vi.spyOn(store, 'get').mockImplementation(() => current);
  const setSpy = vi.spyOn(store, 'set').mockImplementation((_code, next) => {
    current = next;
  });
  const broadcast = vi.fn<[Session], void>();
  const broadcaster: VoteBroadcaster = { broadcast };

  const defaultOutcome: RoundOutcome = outcome ?? {
    winner: 'group',
    scoreDelta: Object.fromEntries(initial.players.map((p) => [p.id, 0]))
  };
  const scoringSpy = vi.fn<Parameters<ScoringFn>, RoundOutcome>(() => defaultOutcome);
  const scoring: ScoringFn = scoringSpy;

  const timer = new VoteTimer({ store, broadcaster, scoring, now: () => NOW });
  void getSpy;
  return {
    store,
    broadcaster,
    broadcast,
    setSpy,
    scoring,
    scoringSpy,
    timer,
    setCurrent: (s: Session): void => {
      current = s;
    }
  };
}

describe('VoteTimer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('schedules the 3s reveal countdown when all connected players have locked', () => {
    const p1 = makePlayer('p1', 'Alice');
    const p2 = makePlayer('p2', 'Bob');
    const p3 = makePlayer('p3', 'Carol');
    const round = makeRound({
      impostorPlayerId: p1.id,
      votes: { p1: 'p2', p2: 'p1', p3: 'p1' },
      lockedVotes: { p1: 'p2', p2: 'p1', p3: 'p1' }
    });
    const session = makeSession([p1, p2, p3], p1.id, [round]);
    const outcome: RoundOutcome = { winner: 'group', scoreDelta: { p1: 0, p2: 1, p3: 1 } };
    const h = harness(session, outcome);

    h.timer.onVoteLocked(session);

    // Countdown is scheduled; nothing fires until time advances.
    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
    expect(h.scoringSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(REVEAL_COUNTDOWN_MS - 1);
    expect(h.scoringSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);

    expect(h.scoringSpy).toHaveBeenCalledTimes(1);
    expect(h.scoringSpy).toHaveBeenCalledWith(round, session.players);
    expect(h.setSpy).toHaveBeenCalledTimes(1);
    const [code, next] = h.setSpy.mock.calls[0] as [string, Session];
    expect(code).toBe(CODE);
    expect(next.phase).toBe('revealing');
    expect(next.rounds[0]?.outcome).toEqual(outcome);
    expect(h.broadcast).toHaveBeenCalledTimes(1);
    expect(h.broadcast).toHaveBeenCalledWith(next);
  });

  it('arms a 90s vote-window timer when locks are outstanding and auto-abstains the rest', () => {
    const p1 = makePlayer('p1', 'Alice');
    const p2 = makePlayer('p2', 'Bob');
    const p3 = makePlayer('p3', 'Carol');
    const round = makeRound({
      impostorPlayerId: p1.id,
      votes: { p2: 'p1' },
      lockedVotes: { p2: 'p1' }
    });
    const session = makeSession([p1, p2, p3], p1.id, [round]);
    const h = harness(session);

    h.timer.onVoteLocked(session);
    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();

    vi.advanceTimersByTime(VOTE_TIMEOUT_MS);

    // After the vote window: the un-locked players are recorded as null
    // abstains and broadcast, then the 3s countdown is scheduled.
    expect(h.broadcast).toHaveBeenCalledTimes(1);
    const filledCall = h.broadcast.mock.calls[0] as [Session];
    const filled = filledCall[0];
    expect(filled.phase).toBe('voting');
    const filledRound = filled.rounds[filled.roundIndex];
    expect(filledRound?.lockedVotes).toEqual({ p1: null, p2: 'p1', p3: null });
    expect(h.scoringSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(REVEAL_COUNTDOWN_MS);

    expect(h.scoringSpy).toHaveBeenCalledTimes(1);
    const [scoringRound, scoringPlayers] = h.scoringSpy.mock.calls[0] as [Round, readonly Player[]];
    expect(scoringRound.lockedVotes).toEqual({ p1: null, p2: 'p1', p3: null });
    expect(scoringPlayers).toEqual(session.players);
    expect(h.broadcast).toHaveBeenCalledTimes(2);
    const finalCall = h.broadcast.mock.calls[1] as [Session];
    expect(finalCall[0].phase).toBe('revealing');
  });

  it('cancel clears any pending vote-window timer', () => {
    const p1 = makePlayer('p1', 'Alice');
    const p2 = makePlayer('p2', 'Bob');
    const p3 = makePlayer('p3', 'Carol');
    const round = makeRound({
      impostorPlayerId: p1.id,
      votes: { p2: 'p1' },
      lockedVotes: { p2: 'p1' }
    });
    const session = makeSession([p1, p2, p3], p1.id, [round]);
    const h = harness(session);

    h.timer.onVoteLocked(session);
    h.timer.cancel(CODE);

    vi.advanceTimersByTime(VOTE_TIMEOUT_MS + REVEAL_COUNTDOWN_MS + 1_000);

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
    expect(h.scoringSpy).not.toHaveBeenCalled();
  });

  it('cancel clears a pending reveal countdown', () => {
    const p1 = makePlayer('p1', 'Alice');
    const p2 = makePlayer('p2', 'Bob');
    const round = makeRound({
      impostorPlayerId: p1.id,
      votes: { p1: 'p2', p2: 'p1' },
      lockedVotes: { p1: 'p2', p2: 'p1' }
    });
    const session = makeSession([p1, p2], p1.id, [round]);
    const h = harness(session);

    h.timer.onVoteLocked(session);
    h.timer.cancel(CODE);

    vi.advanceTimersByTime(REVEAL_COUNTDOWN_MS + 1_000);

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
    expect(h.scoringSpy).not.toHaveBeenCalled();
  });

  it('does not wait on disconnected players when checking all-locked', () => {
    const p1 = makePlayer('p1', 'Alice', true);
    const p2 = makePlayer('p2', 'Bob', true);
    const dropped = makePlayer('p3', 'Carol', false);
    const round = makeRound({
      impostorPlayerId: p1.id,
      votes: { p1: 'p2', p2: 'p1' },
      lockedVotes: { p1: 'p2', p2: 'p1' }
    });
    const session = makeSession([p1, p2, dropped], p1.id, [round]);
    const h = harness(session);

    h.timer.onVoteLocked(session);

    // All connected players are locked -> countdown scheduled directly.
    vi.advanceTimersByTime(REVEAL_COUNTDOWN_MS);
    expect(h.scoringSpy).toHaveBeenCalledTimes(1);
    expect(h.broadcast).toHaveBeenCalledTimes(1);
    const next = (h.broadcast.mock.calls[0] as [Session])[0];
    expect(next.phase).toBe('revealing');
  });

  it('does not fill abstains for disconnected players when the timeout fires', () => {
    const p1 = makePlayer('p1', 'Alice', true);
    const p2 = makePlayer('p2', 'Bob', true);
    const dropped = makePlayer('p3', 'Carol', false);
    const round = makeRound({
      impostorPlayerId: p1.id,
      votes: { p2: 'p1' },
      lockedVotes: { p2: 'p1' }
    });
    const session = makeSession([p1, p2, dropped], p1.id, [round]);
    const h = harness(session);

    h.timer.onVoteLocked(session);
    vi.advanceTimersByTime(VOTE_TIMEOUT_MS);

    const filled = (h.broadcast.mock.calls[0] as [Session])[0];
    const filledRound = filled.rounds[filled.roundIndex];
    expect(filledRound?.lockedVotes).toEqual({ p1: null, p2: 'p1' });
  });

  it('schedules at most one vote-window timer across repeated calls', () => {
    const p1 = makePlayer('p1', 'Alice');
    const p2 = makePlayer('p2', 'Bob');
    const p3 = makePlayer('p3', 'Carol');
    const round = makeRound({
      impostorPlayerId: p1.id,
      votes: { p2: 'p1' },
      lockedVotes: { p2: 'p1' }
    });
    const session = makeSession([p1, p2, p3], p1.id, [round]);
    const h = harness(session);
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');

    h.timer.onVoteLocked(session);
    h.timer.onVoteLocked(session);
    h.timer.onVoteLocked(session);

    expect(setTimeoutSpy).toHaveBeenCalledTimes(1);
    expect(setTimeoutSpy.mock.calls[0]?.[1]).toBe(VOTE_TIMEOUT_MS);
  });

  it('schedules at most one reveal countdown when all-locked is reported repeatedly', () => {
    const p1 = makePlayer('p1', 'Alice');
    const p2 = makePlayer('p2', 'Bob');
    const round = makeRound({
      impostorPlayerId: p1.id,
      votes: { p1: 'p2', p2: 'p1' },
      lockedVotes: { p1: 'p2', p2: 'p1' }
    });
    const session = makeSession([p1, p2], p1.id, [round]);
    const h = harness(session);
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');

    h.timer.onVoteLocked(session);
    h.timer.onVoteLocked(session);

    expect(setTimeoutSpy).toHaveBeenCalledTimes(1);
    expect(setTimeoutSpy.mock.calls[0]?.[1]).toBe(REVEAL_COUNTDOWN_MS);
  });

  it('ignores calls when the session is no longer in voting', () => {
    const p1 = makePlayer('p1', 'Alice');
    const p2 = makePlayer('p2', 'Bob');
    const round = makeRound({
      impostorPlayerId: p1.id,
      votes: { p1: 'p2', p2: 'p1' },
      lockedVotes: { p1: 'p2', p2: 'p1' }
    });
    const session = makeSession([p1, p2], p1.id, [round], 'revealing');
    const h = harness(session);

    h.timer.onVoteLocked(session);

    vi.advanceTimersByTime(VOTE_TIMEOUT_MS + REVEAL_COUNTDOWN_MS + 1_000);

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
    expect(h.scoringSpy).not.toHaveBeenCalled();
  });

  it('handles the timeout firing after the phase has already advanced', () => {
    const p1 = makePlayer('p1', 'Alice');
    const p2 = makePlayer('p2', 'Bob');
    const p3 = makePlayer('p3', 'Carol');
    const round = makeRound({
      impostorPlayerId: p1.id,
      votes: { p2: 'p1' },
      lockedVotes: { p2: 'p1' }
    });
    const session = makeSession([p1, p2, p3], p1.id, [round]);
    const h = harness(session);

    h.timer.onVoteLocked(session);

    h.setCurrent({ ...session, phase: 'revealing' });
    vi.advanceTimersByTime(VOTE_TIMEOUT_MS + REVEAL_COUNTDOWN_MS + 1_000);

    expect(h.setSpy).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
    expect(h.scoringSpy).not.toHaveBeenCalled();
  });

  it('invokes scoring with the post-fill round and current players', () => {
    const p1 = makePlayer('p1', 'Alice');
    const p2 = makePlayer('p2', 'Bob');
    const p3 = makePlayer('p3', 'Carol');
    const round = makeRound({
      impostorPlayerId: p1.id,
      votes: { p2: 'p1', p3: 'p1' },
      lockedVotes: { p2: 'p1', p3: 'p1' }
    });
    const session = makeSession([p1, p2, p3], p1.id, [round]);
    const outcome: RoundOutcome = { winner: 'group', scoreDelta: { p1: 0, p2: 1, p3: 1 } };
    const h = harness(session, outcome);

    h.timer.onVoteLocked(session);
    vi.advanceTimersByTime(VOTE_TIMEOUT_MS + REVEAL_COUNTDOWN_MS);

    expect(h.scoringSpy).toHaveBeenCalledTimes(1);
    const [scoringRound, scoringPlayers] = h.scoringSpy.mock.calls[0] as [Round, readonly Player[]];
    expect(scoringRound.lockedVotes).toEqual({ p1: null, p2: 'p1', p3: 'p1' });
    expect(scoringPlayers).toEqual(session.players);
  });
});
