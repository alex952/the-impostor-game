import { describe, expect, it } from 'vitest';
import type { Player, Round, Session } from '@impostor/shared';
import { applyOutcomeToSession, computeRoundOutcome } from './scoring.js';

const NOW = 1_700_000_000_000;

function makePlayer(id: string, name: string): Player {
  return { id, name, connected: true, joinedAt: NOW };
}

function makeRound(overrides: Partial<Round> = {}): Round {
  return {
    index: 0,
    category: 'random',
    groupQuestionId: 'q-g-0',
    impostorQuestionId: 'q-i-0',
    impostorPlayerId: 'p1',
    answers: {},
    readyForVote: [],
    votes: {},
    lockedVotes: {},
    startedAt: NOW,
    ...overrides
  };
}

const PLAYERS: readonly Player[] = [
  makePlayer('p1', 'Alice'),
  makePlayer('p2', 'Bob'),
  makePlayer('p3', 'Chris'),
  makePlayer('p4', 'Dani')
];

describe('computeRoundOutcome', () => {
  it('group wins when the impostor has a strict plurality', () => {
    const round = makeRound({
      impostorPlayerId: 'p1',
      lockedVotes: {
        p2: 'p1',
        p3: 'p1',
        p4: 'p2'
      }
    });

    const outcome = computeRoundOutcome(round, PLAYERS);

    expect(outcome.winner).toBe('group');
    expect(outcome.scoreDelta).toEqual({ p1: 0, p2: 1, p3: 1, p4: 1 });
  });

  it('impostor wins when nobody votes for the impostor', () => {
    const round = makeRound({
      impostorPlayerId: 'p1',
      lockedVotes: {
        p2: 'p3',
        p3: 'p4',
        p4: 'p2'
      }
    });

    const outcome = computeRoundOutcome(round, PLAYERS);

    expect(outcome.winner).toBe('impostor');
    expect(outcome.scoreDelta).toEqual({ p1: 1, p2: 0, p3: 0, p4: 0 });
  });

  it('treats a tie at the top as an impostor win (FR-055)', () => {
    const round = makeRound({
      impostorPlayerId: 'p1',
      lockedVotes: {
        p2: 'p1',
        p3: 'p4',
        p4: 'p1',
        p1: 'p4'
      }
    });

    const outcome = computeRoundOutcome(round, PLAYERS);

    expect(outcome.winner).toBe('impostor');
    expect(outcome.scoreDelta).toEqual({ p1: 1, p2: 0, p3: 0, p4: 0 });
  });

  it('treats all-abstain as an impostor win with only the impostor scoring', () => {
    const round = makeRound({
      impostorPlayerId: 'p2',
      lockedVotes: {
        p1: null,
        p2: null,
        p3: null,
        p4: null
      }
    });

    const outcome = computeRoundOutcome(round, PLAYERS);

    expect(outcome.winner).toBe('impostor');
    expect(outcome.scoreDelta).toEqual({ p1: 0, p2: 1, p3: 0, p4: 0 });
  });

  it('awards 0 to abstainers on a group win', () => {
    const round = makeRound({
      impostorPlayerId: 'p1',
      lockedVotes: {
        p2: 'p1',
        p3: 'p1',
        p4: null
      }
    });

    const outcome = computeRoundOutcome(round, PLAYERS);

    expect(outcome.winner).toBe('group');
    expect(outcome.scoreDelta).toEqual({ p1: 0, p2: 1, p3: 1, p4: 0 });
  });

  it('awards 0 to players who never locked a vote on a group win', () => {
    const round = makeRound({
      impostorPlayerId: 'p1',
      lockedVotes: {
        p2: 'p1',
        p3: 'p1'
      }
    });

    const outcome = computeRoundOutcome(round, PLAYERS);

    expect(outcome.winner).toBe('group');
    expect(outcome.scoreDelta).toEqual({ p1: 0, p2: 1, p3: 1, p4: 0 });
  });

  it('does not award the impostor on a group win even if they voted for themselves', () => {
    const round = makeRound({
      impostorPlayerId: 'p1',
      lockedVotes: {
        p1: 'p1',
        p2: 'p1',
        p3: 'p1',
        p4: 'p2'
      }
    });

    const outcome = computeRoundOutcome(round, PLAYERS);

    expect(outcome.winner).toBe('group');
    expect(outcome.scoreDelta['p1']).toBe(0);
    expect(outcome.scoreDelta['p2']).toBe(1);
    expect(outcome.scoreDelta['p3']).toBe(1);
    expect(outcome.scoreDelta['p4']).toBe(1);
  });

  it('treats zero-vote impostor as an impostor win even when other suspects have votes', () => {
    const round = makeRound({
      impostorPlayerId: 'p4',
      lockedVotes: {
        p1: 'p2',
        p2: 'p3',
        p3: 'p2'
      }
    });

    const outcome = computeRoundOutcome(round, PLAYERS);

    expect(outcome.winner).toBe('impostor');
    expect(outcome.scoreDelta).toEqual({ p1: 0, p2: 0, p3: 0, p4: 1 });
  });

  it('returns score delta keyed exactly by current player ids', () => {
    const round = makeRound({
      impostorPlayerId: 'p2',
      lockedVotes: { p1: 'p2', p3: 'p2', p4: 'p2' }
    });

    const outcome = computeRoundOutcome(round, PLAYERS);

    expect(Object.keys(outcome.scoreDelta).sort()).toEqual(['p1', 'p2', 'p3', 'p4']);
  });

  it('is pure: identical inputs return equal outputs without mutating arguments', () => {
    const lockedVotes: Record<string, string | null> = {
      p2: 'p1',
      p3: 'p1',
      p4: 'p2'
    };
    const round = makeRound({ impostorPlayerId: 'p1', lockedVotes });
    const snapshot = JSON.parse(JSON.stringify(round)) as Round;
    const players = [...PLAYERS];
    const playersSnapshot = JSON.parse(JSON.stringify(players)) as Player[];

    const first = computeRoundOutcome(round, players);
    const second = computeRoundOutcome(round, players);

    expect(first).toEqual(second);
    expect(round).toEqual(snapshot);
    expect(players).toEqual(playersSnapshot);
  });
});

describe('applyOutcomeToSession', () => {
  function makeVotingSession(round: Round): Session {
    return {
      code: 'ABCDEF',
      createdAt: NOW,
      phase: 'voting',
      hostPlayerId: 'p1',
      players: [...PLAYERS],
      roundIndex: round.index,
      rounds: [round],
      scores: { p1: 0, p2: 0, p3: 0, p4: 0 },
      lastActivityAt: NOW,
      language: 'en-GB',
      enabledCategories: ['random']
    };
  }

  it('transitions the session to revealing and applies the score delta', () => {
    const round = makeRound({
      impostorPlayerId: 'p1',
      lockedVotes: { p2: 'p1', p3: 'p1', p4: null }
    });
    const session = makeVotingSession(round);
    const outcome = computeRoundOutcome(round, session.players);

    const next = applyOutcomeToSession(session, outcome);

    expect(next).not.toBe(session);
    expect(next.phase).toBe('revealing');
    expect(next.scores).toEqual({ p1: 0, p2: 1, p3: 1, p4: 0 });
    expect(next.rounds[0]?.outcome).toEqual(outcome);
  });

  it('does not mutate the input session', () => {
    const round = makeRound({
      impostorPlayerId: 'p1',
      lockedVotes: { p2: 'p1', p3: 'p1', p4: null }
    });
    const session = makeVotingSession(round);
    const snapshot = JSON.parse(JSON.stringify(session)) as Session;
    const outcome = computeRoundOutcome(round, session.players);

    applyOutcomeToSession(session, outcome);

    expect(session).toEqual(snapshot);
  });
});
