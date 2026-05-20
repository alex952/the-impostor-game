import { describe, expect, it } from 'vitest';
import type { Player, Session } from '@impostor/shared';
import { MIN_PLAYERS, TOTAL_ROUNDS } from '@impostor/shared';
import { applyAction } from './reducer.js';
import type { Action } from './actions.js';

const NOW = 1_700_000_000_000;
const LATER = NOW + 1_000;

function makePlayer(id: string, name: string, joinedAt = NOW): Player {
  return { id, name, connected: true, joinedAt };
}

function makeLobby(playerCount = 3): Session {
  const players = Array.from({ length: playerCount }, (_, i) =>
    makePlayer(`p${i + 1}`, `Player ${i + 1}`)
  );
  const host = players[0];
  if (!host) throw new Error('test setup needs at least one player');
  return {
    code: 'ABCDEF',
    createdAt: NOW,
    phase: 'lobby',
    hostPlayerId: host.id,
    players,
    roundIndex: 0,
    rounds: [],
    scores: Object.fromEntries(players.map((p) => [p.id, 0])),
    lastActivityAt: NOW,
    language: 'en-GB',
    enabledCategories: ['random']
  };
}

function beginRound(
  state: Session,
  overrides: Partial<Extract<Action, { type: 'BEGIN_ROUND' }>> = {}
): Session {
  return applyAction(
    state,
    {
      type: 'BEGIN_ROUND',
      index: overrides.index ?? state.rounds.length,
      category: 'random',
      groupQuestionId: overrides.groupQuestionId ?? `q-g-${state.rounds.length}`,
      impostorQuestionId: overrides.impostorQuestionId ?? `q-i-${state.rounds.length}`,
      impostorPlayerId: overrides.impostorPlayerId ?? state.players[0]?.id ?? 'unknown'
    },
    LATER
  );
}

describe('reducer', () => {
  describe('PLAYER_JOIN', () => {
    it('adds a player in lobby', () => {
      const state = makeLobby(2);
      const next = applyAction(
        state,
        { type: 'PLAYER_JOIN', player: makePlayer('p3', 'New') },
        LATER
      );
      expect(next).not.toBe(state);
      expect(next.players).toHaveLength(3);
      expect(next.scores['p3']).toBe(0);
      expect(next.lastActivityAt).toBe(LATER);
    });

    it('rejects when full', () => {
      const state = makeLobby(10);
      const next = applyAction(
        state,
        { type: 'PLAYER_JOIN', player: makePlayer('p11', 'Extra') },
        LATER
      );
      expect(next).toBe(state);
    });

    it('rejects duplicate name', () => {
      const state = makeLobby(2);
      const next = applyAction(
        state,
        { type: 'PLAYER_JOIN', player: makePlayer('px', 'Player 1') },
        LATER
      );
      expect(next).toBe(state);
    });

    it('rejects outside lobby', () => {
      const lobby = makeLobby(3);
      const started = applyAction(lobby, { type: 'START_GAME' }, LATER);
      const inRound = beginRound(started);
      const rejected = applyAction(
        inRound,
        { type: 'PLAYER_JOIN', player: makePlayer('px', 'Latecomer') },
        LATER
      );
      expect(rejected).toBe(inRound);
    });
  });

  describe('PLAYER_LEAVE', () => {
    it('removes a non-host player', () => {
      const state = makeLobby(3);
      const next = applyAction(state, { type: 'PLAYER_LEAVE', playerId: 'p2' }, LATER);
      expect(next.players).toHaveLength(2);
      expect(next.hostPlayerId).toBe('p1');
    });

    it('transfers host when host leaves', () => {
      const state = makeLobby(3);
      const next = applyAction(state, { type: 'PLAYER_LEAVE', playerId: 'p1' }, LATER);
      expect(next.hostPlayerId).toBe('p2');
      expect(next.players.map((p) => p.id)).toEqual(['p2', 'p3']);
    });

    it('cancels session if last player leaves', () => {
      const state = makeLobby(1);
      const next = applyAction(state, { type: 'PLAYER_LEAVE', playerId: 'p1' }, LATER);
      expect(next.phase).toBe('cancelled');
      expect(next.players).toHaveLength(0);
    });

    it('rejects unknown player', () => {
      const state = makeLobby(3);
      const next = applyAction(state, { type: 'PLAYER_LEAVE', playerId: 'unknown' }, LATER);
      expect(next).toBe(state);
    });
  });

  describe('START_GAME / BEGIN_ROUND', () => {
    it('rejects start with fewer than MIN_PLAYERS', () => {
      const state = makeLobby(MIN_PLAYERS - 1);
      const next = applyAction(state, { type: 'START_GAME' }, LATER);
      expect(next).toBe(state);
    });

    it('starts and begins round 0 in answering phase', () => {
      const lobby = makeLobby(3);
      const started = applyAction(lobby, { type: 'START_GAME' }, LATER);
      expect(started.phase).toBe('lobby');
      const inRound = beginRound(started);
      expect(inRound.phase).toBe('answering');
      expect(inRound.roundIndex).toBe(0);
      expect(inRound.rounds).toHaveLength(1);
      expect(inRound.rounds[0]?.impostorPlayerId).toBe('p1');
    });

    it('rejects BEGIN_ROUND with reused question pair', () => {
      const lobby = makeLobby(3);
      const r0 = beginRound(applyAction(lobby, { type: 'START_GAME' }, LATER));
      const submitAll = ['p1', 'p2', 'p3'].reduce(
        (s, id) => applyAction(s, { type: 'SUBMIT_ANSWER', playerId: id, answer: 'x' }, LATER),
        r0
      );
      const showing = applyAction(submitAll, { type: 'BEGIN_SHOWING_ANSWERS' }, LATER);
      const voting = applyAction(showing, { type: 'BEGIN_VOTING' }, LATER);
      const lockedAll = ['p1', 'p2', 'p3'].reduce(
        (s, id) => applyAction(s, { type: 'VOTE_LOCKED', playerId: id, suspectId: 'p1' }, LATER),
        voting
      );
      const revealed = applyAction(
        lockedAll,
        {
          type: 'REVEAL_ROUND',
          outcome: { winner: 'group', scoreDelta: {} }
        },
        LATER
      );
      const next = applyAction(revealed, { type: 'NEXT_ROUND' }, LATER);
      const rejected = beginRound(next, {
        index: 1,
        groupQuestionId: 'q-g-0'
      });
      expect(rejected).toBe(next);
    });

    it('rejects BEGIN_ROUND with wrong index', () => {
      const lobby = makeLobby(3);
      const started = applyAction(lobby, { type: 'START_GAME' }, LATER);
      const wrongIndex = beginRound(started, { index: 5 });
      expect(wrongIndex).toBe(started);
    });
  });

  describe('SUBMIT_ANSWER', () => {
    it('records an answer during answering', () => {
      const r0 = beginRound(applyAction(makeLobby(3), { type: 'START_GAME' }, LATER));
      const next = applyAction(
        r0,
        { type: 'SUBMIT_ANSWER', playerId: 'p1', answer: 'pizza' },
        LATER
      );
      expect(next.rounds[0]?.answers['p1']).toBe('pizza');
    });

    it('rejects a second submission from the same player', () => {
      const r0 = beginRound(applyAction(makeLobby(3), { type: 'START_GAME' }, LATER));
      const once = applyAction(
        r0,
        { type: 'SUBMIT_ANSWER', playerId: 'p1', answer: 'pizza' },
        LATER
      );
      const twice = applyAction(
        once,
        { type: 'SUBMIT_ANSWER', playerId: 'p1', answer: 'pasta' },
        LATER
      );
      expect(twice).toBe(once);
    });

    it('rejects submission outside answering phase', () => {
      const lobby = makeLobby(3);
      const next = applyAction(
        lobby,
        { type: 'SUBMIT_ANSWER', playerId: 'p1', answer: 'pizza' },
        LATER
      );
      expect(next).toBe(lobby);
    });
  });

  describe('showing_answers and ready', () => {
    it('transitions answering -> showing_answers and records ready', () => {
      const r0 = beginRound(applyAction(makeLobby(3), { type: 'START_GAME' }, LATER));
      const showing = applyAction(r0, { type: 'BEGIN_SHOWING_ANSWERS' }, LATER);
      expect(showing.phase).toBe('showing_answers');
      const ready = applyAction(showing, { type: 'PLAYER_READY', playerId: 'p2' }, LATER);
      expect(ready.rounds[0]?.readyForVote).toEqual(['p2']);
    });

    it('rejects duplicate ready', () => {
      const r0 = beginRound(applyAction(makeLobby(3), { type: 'START_GAME' }, LATER));
      const showing = applyAction(r0, { type: 'BEGIN_SHOWING_ANSWERS' }, LATER);
      const first = applyAction(showing, { type: 'PLAYER_READY', playerId: 'p2' }, LATER);
      const second = applyAction(first, { type: 'PLAYER_READY', playerId: 'p2' }, LATER);
      expect(second).toBe(first);
    });
  });

  describe('voting', () => {
    function setupVoting(): Session {
      const r0 = beginRound(applyAction(makeLobby(3), { type: 'START_GAME' }, LATER));
      const showing = applyAction(r0, { type: 'BEGIN_SHOWING_ANSWERS' }, LATER);
      return applyAction(showing, { type: 'BEGIN_VOTING' }, LATER);
    }

    it('records tentative vote', () => {
      const voting = setupVoting();
      const next = applyAction(
        voting,
        { type: 'VOTE_TENTATIVE', playerId: 'p2', suspectId: 'p1' },
        LATER
      );
      expect(next.rounds[0]?.votes['p2']).toBe('p1');
    });

    it('rejects self-vote', () => {
      const voting = setupVoting();
      const next = applyAction(
        voting,
        { type: 'VOTE_TENTATIVE', playerId: 'p2', suspectId: 'p2' },
        LATER
      );
      expect(next).toBe(voting);
    });

    it('locks a vote and rejects a second lock from the same player', () => {
      const voting = setupVoting();
      const once = applyAction(
        voting,
        { type: 'VOTE_LOCKED', playerId: 'p2', suspectId: 'p1' },
        LATER
      );
      expect(once.rounds[0]?.lockedVotes['p2']).toBe('p1');
      const twice = applyAction(
        once,
        { type: 'VOTE_LOCKED', playerId: 'p2', suspectId: 'p3' },
        LATER
      );
      expect(twice).toBe(once);
    });

    it('rejects vote outside voting phase', () => {
      const lobby = makeLobby(3);
      const next = applyAction(
        lobby,
        { type: 'VOTE_LOCKED', playerId: 'p1', suspectId: 'p2' },
        LATER
      );
      expect(next).toBe(lobby);
    });
  });

  describe('REVEAL_ROUND / NEXT_ROUND / END_GAME', () => {
    function setupRevealable(): Session {
      const r0 = beginRound(applyAction(makeLobby(3), { type: 'START_GAME' }, LATER));
      const showing = applyAction(r0, { type: 'BEGIN_SHOWING_ANSWERS' }, LATER);
      const voting = applyAction(showing, { type: 'BEGIN_VOTING' }, LATER);
      return ['p1', 'p2', 'p3'].reduce(
        (s, id) => applyAction(s, { type: 'VOTE_LOCKED', playerId: id, suspectId: 'p1' }, LATER),
        voting
      );
    }

    it('applies outcome and score delta on reveal', () => {
      const voting = setupRevealable();
      const revealed = applyAction(
        voting,
        {
          type: 'REVEAL_ROUND',
          outcome: { winner: 'group', scoreDelta: { p2: 1, p3: 1 } }
        },
        LATER
      );
      expect(revealed.phase).toBe('revealing');
      expect(revealed.scores).toEqual({ p1: 0, p2: 1, p3: 1 });
      expect(revealed.rounds[0]?.outcome?.winner).toBe('group');
    });

    it('rejects a second reveal for the same round', () => {
      const voting = setupRevealable();
      const once = applyAction(
        voting,
        { type: 'REVEAL_ROUND', outcome: { winner: 'group', scoreDelta: {} } },
        LATER
      );
      const twice = applyAction(
        once,
        { type: 'REVEAL_ROUND', outcome: { winner: 'impostor', scoreDelta: {} } },
        LATER
      );
      expect(twice).toBe(once);
    });

    it('advances to next round but stays revealing until BEGIN_ROUND', () => {
      const revealed = applyAction(
        setupRevealable(),
        { type: 'REVEAL_ROUND', outcome: { winner: 'group', scoreDelta: {} } },
        LATER
      );
      const advanced = applyAction(revealed, { type: 'NEXT_ROUND' }, LATER);
      expect(advanced.phase).toBe('revealing');
      const r1 = beginRound(advanced, { index: 1 });
      expect(r1.phase).toBe('answering');
      expect(r1.roundIndex).toBe(1);
    });

    it('rejects NEXT_ROUND on final round', () => {
      const revealed = applyAction(
        setupRevealable(),
        { type: 'REVEAL_ROUND', outcome: { winner: 'group', scoreDelta: {} } },
        LATER
      );
      const onFinal: Session = { ...revealed, roundIndex: TOTAL_ROUNDS - 1 };
      const next = applyAction(onFinal, { type: 'NEXT_ROUND' }, LATER);
      expect(next).toBe(onFinal);
    });

    it('END_GAME only on final round in revealing', () => {
      const revealed = applyAction(
        setupRevealable(),
        { type: 'REVEAL_ROUND', outcome: { winner: 'group', scoreDelta: {} } },
        LATER
      );
      const tooEarly = applyAction(revealed, { type: 'END_GAME' }, LATER);
      expect(tooEarly).toBe(revealed);
      const onFinal: Session = { ...revealed, roundIndex: TOTAL_ROUNDS - 1 };
      const finished = applyAction(onFinal, { type: 'END_GAME' }, LATER);
      expect(finished.phase).toBe('finished');
    });
  });

  describe('CANCEL', () => {
    it('cancels from lobby', () => {
      const next = applyAction(makeLobby(3), { type: 'CANCEL' }, LATER);
      expect(next.phase).toBe('cancelled');
    });

    it('is a no-op when already cancelled', () => {
      const cancelled = applyAction(makeLobby(3), { type: 'CANCEL' }, LATER);
      const again = applyAction(cancelled, { type: 'CANCEL' }, LATER);
      expect(again).toBe(cancelled);
    });
  });

  it('never mutates the input state', () => {
    const state = makeLobby(3);
    const snapshot = JSON.stringify(state);
    applyAction(state, { type: 'START_GAME' }, LATER);
    applyAction(state, { type: 'PLAYER_JOIN', player: makePlayer('p9', 'Z') }, LATER);
    applyAction(state, { type: 'CANCEL' }, LATER);
    expect(JSON.stringify(state)).toBe(snapshot);
  });
});
