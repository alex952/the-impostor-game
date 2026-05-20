import { describe, expect, it } from 'vitest';
import type { Locale, Player, QuestionPair, Round, Session } from '@impostor/shared';
import { PROTOCOL_VERSION } from '@impostor/shared';
import { projectStateForPlayer, type QuestionResolver } from './project-state.js';

const NOW = 1_700_000_000_000;

function makePlayer(id: string, name: string): Player {
  return { id, name, connected: true, joinedAt: NOW };
}

function lobby(language: Locale = 'en-GB'): Session {
  const players = [makePlayer('p1', 'A'), makePlayer('p2', 'B'), makePlayer('p3', 'C')];
  const host = players[0];
  if (!host) throw new Error('test setup needs a host');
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
    language,
    enabledCategories: ['random']
  };
}

function baseRound(overrides: Partial<Round> = {}): Round {
  return {
    index: 0,
    category: 'random',
    groupQuestionId: 'q-001',
    impostorQuestionId: 'q-001',
    impostorPlayerId: 'p1',
    answers: { p1: 'apple', p2: 'banana', p3: 'cherry' },
    readyForVote: ['p2'],
    votes: { p2: 'p1' },
    lockedVotes: { p2: 'p1' },
    startedAt: NOW,
    ...overrides
  };
}

function sessionInPhase(
  phase: Session['phase'],
  round: Round = baseRound(),
  language: Locale = 'en-GB'
): Session {
  return {
    ...lobby(language),
    phase,
    roundIndex: 0,
    rounds: [round],
    scores: { p1: 2, p2: 1, p3: 0 }
  };
}

const PAIR: QuestionPair = {
  id: 'q-001',
  category: 'random',
  translations: {
    'en-GB': {
      group_question: 'What is your favourite holiday?',
      impostor_question: 'What is your favourite weekend?'
    },
    'es-ES': {
      group_question: '¿Cuál es tu día festivo favorito?',
      impostor_question: '¿Cuál es tu fin de semana favorito?'
    }
  }
};

const resolver: QuestionResolver = {
  getTexts: (id, locale) => (id === PAIR.id ? PAIR.translations[locale] : undefined)
};

describe('projectStateForPlayer', () => {
  it('projects lobby state with zeroed scores and no round fields', () => {
    const state = { ...lobby(), scores: { p1: 5, p2: 3, p3: 1 } };
    const view = projectStateForPlayer(state, 'p1', NOW);

    expect(view.protocol).toBe(PROTOCOL_VERSION);
    expect(view.selfId).toBe('p1');
    expect(view.phase).toBe('lobby');
    expect(view.code).toBe('ABCDEF');
    expect(view.hostPlayerId).toBe('p1');
    expect(view.players).toHaveLength(3);
    expect(view.roundIndex).toBe(0);
    expect(view.language).toBe('en-GB');
    expect(view.scores).toEqual({ p1: 0, p2: 0, p3: 0 });
    expect(view.serverTime).toBe(NOW);
    expect(view.myQuestion).toBeUndefined();
    expect(view.myAnswer).toBeUndefined();
    expect(view.answers).toBeUndefined();
    expect(view.reveal).toBeUndefined();
    expect(view.finalStandings).toBeUndefined();
    expect(view.countdownEndsAt).toBeUndefined();
  });

  it('answering: own question and own submitted answer; submitted count; no shared answers map', () => {
    const round = baseRound({
      groupQuestionId: 'q-001',
      impostorQuestionId: 'q-001',
      answers: { p1: 'apple', p2: 'banana' }
    });
    const state = sessionInPhase('answering', round);

    const impostorView = projectStateForPlayer(state, 'p1', NOW, resolver);
    expect(impostorView.myQuestion).toBe(PAIR.translations['en-GB'].impostor_question);
    expect(impostorView.myAnswer).toBe('apple');
    expect(impostorView.answersSubmittedCount).toBe(2);
    expect(impostorView.answers).toBeUndefined();
    expect(impostorView.reveal).toBeUndefined();

    const groupView = projectStateForPlayer(state, 'p2', NOW, resolver);
    expect(groupView.myQuestion).toBe(PAIR.translations['en-GB'].group_question);
    expect(groupView.myAnswer).toBe('banana');
    expect(groupView.answersSubmittedCount).toBe(2);
    expect(groupView.answers).toBeUndefined();
  });

  it('answering: omits myAnswer when the player has not submitted yet', () => {
    const round = baseRound({
      groupQuestionId: 'q-001',
      impostorQuestionId: 'q-001',
      answers: { p2: 'banana' }
    });
    const state = sessionInPhase('answering', round);

    const view = projectStateForPlayer(state, 'p1', NOW, resolver);
    expect(view.myAnswer).toBeUndefined();
    expect(view.answersSubmittedCount).toBe(1);
  });

  it('answering: omits myQuestion when no resolver is supplied', () => {
    const state = sessionInPhase('answering');
    const view = projectStateForPlayer(state, 'p1', NOW);
    expect(view.myQuestion).toBeUndefined();
    expect(view.answersSubmittedCount).toBe(3);
  });

  it('showing_answers: all answers visible, own answer echoed, ready count exposed, no vote counts', () => {
    const state = sessionInPhase('showing_answers');
    const view = projectStateForPlayer(state, 'p2', NOW, resolver);

    expect(view.answers).toEqual({ p1: 'apple', p2: 'banana', p3: 'cherry' });
    expect(view.myAnswer).toBe('banana');
    expect(view.readyForVoteCount).toBe(1);
    expect(view.votesLockedCount).toBeUndefined();
    expect(view.reveal).toBeUndefined();
    expect(view.myQuestion).toBe(PAIR.translations['en-GB'].group_question);
  });

  it("showing_answers: impostor's projection is structurally identical to a non-impostor's", () => {
    const state = sessionInPhase('showing_answers');
    const impostorView = projectStateForPlayer(state, 'p1', NOW, resolver);
    const groupView = projectStateForPlayer(state, 'p2', NOW, resolver);

    expect(Object.keys(impostorView).sort()).toEqual(Object.keys(groupView).sort());

    const fingerprintFields = (
      v: ReturnType<typeof projectStateForPlayer>
    ): Record<string, unknown> => {
      const { selfId: _selfId, myQuestion: _myQuestion, myAnswer: _myAnswer, ...rest } = v;
      return rest;
    };
    expect(fingerprintFields(impostorView)).toEqual(fingerprintFields(groupView));
  });

  it('voting: roster, own question, own answer and full answers map; locked count exposed; individual votes hidden', () => {
    const state = sessionInPhase('voting');
    const view = projectStateForPlayer(state, 'p2', NOW, resolver);

    expect(view.myQuestion).toBe(PAIR.translations['en-GB'].group_question);
    expect(view.myAnswer).toBe('banana');
    expect(view.answers).toEqual({ p1: 'apple', p2: 'banana', p3: 'cherry' });
    expect(view.votesLockedCount).toBe(1);
    expect(view.reveal).toBeUndefined();
    expect(view.readyForVoteCount).toBeUndefined();
  });

  it('voting: omits myAnswer for a player who has not answered', () => {
    const round = baseRound({ answers: { p1: 'apple', p2: 'banana' } });
    const state = sessionInPhase('voting', round);
    const view = projectStateForPlayer(state, 'p3', NOW, resolver);
    expect(view.myAnswer).toBeUndefined();
    expect(view.answers).toEqual({ p1: 'apple', p2: 'banana' });
  });

  it('revealing: reveal payload populated with impostor identity, both questions, locked votes and outcome', () => {
    const round = baseRound({
      outcome: { winner: 'group', scoreDelta: { p2: 1, p3: 1 } }
    });
    const state = sessionInPhase('revealing', round);

    const view = projectStateForPlayer(state, 'p3', NOW, resolver);
    expect(view.reveal).toBeDefined();
    expect(view.reveal?.impostorPlayerId).toBe('p1');
    expect(view.reveal?.groupQuestion).toBe(PAIR.translations['en-GB'].group_question);
    expect(view.reveal?.impostorQuestion).toBe(PAIR.translations['en-GB'].impostor_question);
    expect(view.reveal?.lockedVotes).toEqual({ p2: 'p1' });
    expect(view.reveal?.outcome.winner).toBe('group');
    expect(view.answers).toEqual({ p1: 'apple', p2: 'banana', p3: 'cherry' });
  });

  it('revealing: reveal payload absent when the round has no outcome yet', () => {
    const round = baseRound({ outcome: undefined });
    const state = sessionInPhase('revealing', round);
    const view = projectStateForPlayer(state, 'p1', NOW, resolver);
    expect(view.reveal).toBeUndefined();
  });

  it('revealing: reveal payload uses empty strings for question text without a resolver', () => {
    const round = baseRound({
      outcome: { winner: 'impostor', scoreDelta: { p1: 2 } }
    });
    const state = sessionInPhase('revealing', round);
    const view = projectStateForPlayer(state, 'p2', NOW);
    expect(view.reveal?.groupQuestion).toBe('');
    expect(view.reveal?.impostorQuestion).toBe('');
    expect(view.reveal?.impostorPlayerId).toBe('p1');
  });

  it('finished: finalStandings sorted by descending score; reveal of the final round still visible', () => {
    const round = baseRound({
      outcome: { winner: 'impostor', scoreDelta: { p1: 2 } }
    });
    const state: Session = {
      ...sessionInPhase('finished', round),
      scores: { p1: 4, p2: 1, p3: 3 }
    };
    const view = projectStateForPlayer(state, 'p1', NOW, resolver);

    expect(view.finalStandings).toEqual([
      { playerId: 'p1', score: 4 },
      { playerId: 'p3', score: 3 },
      { playerId: 'p2', score: 1 }
    ]);
    expect(view.reveal?.impostorPlayerId).toBe('p1');
    expect(view.answers).toEqual({ p1: 'apple', p2: 'banana', p3: 'cherry' });
  });

  it('cancelled: returns the minimal base snapshot with no round-specific fields', () => {
    const state = sessionInPhase('cancelled');
    const view = projectStateForPlayer(state, 'p2', NOW, resolver);
    expect(view.phase).toBe('cancelled');
    expect(view.myQuestion).toBeUndefined();
    expect(view.myAnswer).toBeUndefined();
    expect(view.answers).toBeUndefined();
    expect(view.answersSubmittedCount).toBeUndefined();
    expect(view.readyForVoteCount).toBeUndefined();
    expect(view.votesLockedCount).toBeUndefined();
    expect(view.reveal).toBeUndefined();
    expect(view.finalStandings).toBeUndefined();
    expect(view.players).toHaveLength(3);
  });

  it("does not leak other players' question text in any non-reveal phase", () => {
    const phases: Session['phase'][] = ['answering', 'showing_answers', 'voting'];
    for (const phase of phases) {
      const state = sessionInPhase(phase);
      const impostorView = projectStateForPlayer(state, 'p1', NOW, resolver);
      const groupView = projectStateForPlayer(state, 'p2', NOW, resolver);

      expect(impostorView).not.toHaveProperty('groupQuestion');
      expect(impostorView).not.toHaveProperty('impostorQuestion');
      expect(groupView).not.toHaveProperty('groupQuestion');
      expect(groupView).not.toHaveProperty('impostorQuestion');
      expect(impostorView.reveal).toBeUndefined();
      expect(groupView.reveal).toBeUndefined();
    }
  });

  it('answering: hides other players answer contents even when some have submitted', () => {
    const round = baseRound({ answers: { p1: 'apple', p3: 'cherry' } });
    const state = sessionInPhase('answering', round);
    const view = projectStateForPlayer(state, 'p2', NOW, resolver);
    expect(view.answers).toBeUndefined();
    expect(view.answersSubmittedCount).toBe(2);
  });

  it('voting: hides individual vote contents (no votes field on projection)', () => {
    const round = baseRound({
      votes: { p2: 'p1', p3: 'p1' },
      lockedVotes: { p2: 'p1' }
    });
    const state = sessionInPhase('voting', round);
    const view = projectStateForPlayer(state, 'p2', NOW, resolver);
    expect(view).not.toHaveProperty('votes');
    expect(view).not.toHaveProperty('lockedVotes');
    expect(view.votesLockedCount).toBe(1);
  });

  it('is pure: repeated calls with the same inputs return equal snapshots without mutating state', () => {
    const state = sessionInPhase('showing_answers');
    const before = JSON.stringify(state);
    const a = projectStateForPlayer(state, 'p1', NOW, resolver);
    const b = projectStateForPlayer(state, 'p1', NOW, resolver);
    expect(a).toEqual(b);
    expect(JSON.stringify(state)).toBe(before);
  });

  it('always populates the required ClientVisibleState fields regardless of phase', () => {
    const phases: Session['phase'][] = [
      'lobby',
      'answering',
      'showing_answers',
      'voting',
      'revealing',
      'finished',
      'cancelled'
    ];
    for (const phase of phases) {
      const round = baseRound({
        outcome: { winner: 'group', scoreDelta: {} }
      });
      const state = sessionInPhase(phase, round);
      const view = projectStateForPlayer(state, 'p2', NOW, resolver);
      expect(view.protocol).toBe(PROTOCOL_VERSION);
      expect(view.code).toBe('ABCDEF');
      expect(view.phase).toBe(phase);
      expect(view.hostPlayerId).toBe('p1');
      expect(view.players).toBeDefined();
      expect(view.selfId).toBe('p2');
      expect(view.roundIndex).toBe(0);
      expect(view.language).toBe('en-GB');
      expect(view.enabledCategories).toEqual(['random']);
      expect(view.scores).toBeDefined();
      expect(view.serverTime).toBe(NOW);
    }
  });

  it('mirrors the session enabledCategories onto the projection across every phase', () => {
    const phases: Session['phase'][] = [
      'lobby',
      'answering',
      'showing_answers',
      'voting',
      'revealing',
      'finished',
      'cancelled'
    ];
    for (const phase of phases) {
      const round = baseRound({
        outcome: { winner: 'group', scoreDelta: {} }
      });
      const base = sessionInPhase(phase, round);
      const state: Session = { ...base, enabledCategories: ['food', 'travel'] };
      const view = projectStateForPlayer(state, 'p2', NOW, resolver);
      expect(view.enabledCategories).toEqual(['food', 'travel']);
    }
  });

  it('resolves question text in the session language (es-ES)', () => {
    const state = sessionInPhase('answering', baseRound(), 'es-ES');
    const impostorView = projectStateForPlayer(state, 'p1', NOW, resolver);
    const groupView = projectStateForPlayer(state, 'p2', NOW, resolver);

    expect(impostorView.language).toBe('es-ES');
    expect(impostorView.myQuestion).toBe(PAIR.translations['es-ES'].impostor_question);
    expect(groupView.myQuestion).toBe(PAIR.translations['es-ES'].group_question);
  });

  it('reveals localised question text in the session language (es-ES)', () => {
    const round = baseRound({ outcome: { winner: 'group', scoreDelta: {} } });
    const state = sessionInPhase('revealing', round, 'es-ES');
    const view = projectStateForPlayer(state, 'p3', NOW, resolver);

    expect(view.language).toBe('es-ES');
    expect(view.reveal?.groupQuestion).toBe(PAIR.translations['es-ES'].group_question);
    expect(view.reveal?.impostorQuestion).toBe(PAIR.translations['es-ES'].impostor_question);
  });
});
