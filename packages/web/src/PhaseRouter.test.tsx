import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ClientVisibleState, GamePhase } from '@impostor/shared';
import { PhaseRouter } from './PhaseRouter';
import { resetGameStore, useGameStore } from './state/store';

function pushPhase(phase: GamePhase): void {
  const payload: ClientVisibleState = {
    protocol: 1,
    code: 'ABC123',
    phase,
    hostPlayerId: 'p1',
    players: [],
    selfId: 'p1',
    roundIndex: 0,
    scores: {},
    serverTime: 1,
    language: 'en-GB',
    enabledCategories: ['random']
  };
  useGameStore.getState().onServerMessage({ type: 'state', payload });
}

beforeEach(() => {
  resetGameStore();
});

afterEach(() => {
  resetGameStore();
});

describe('PhaseRouter', () => {
  it('renders the fallback when there is no server state', () => {
    render(<PhaseRouter />);
    expect(screen.getByTestId('screen-fallback')).toBeInTheDocument();
  });

  const cases: Array<{ phase: GamePhase; testId: string }> = [
    { phase: 'lobby', testId: 'screen-lobby' },
    { phase: 'answering', testId: 'screen-answer-entry' },
    { phase: 'showing_answers', testId: 'screen-show-answers' },
    { phase: 'voting', testId: 'screen-vote' },
    { phase: 'revealing', testId: 'screen-reveal' },
    { phase: 'finished', testId: 'screen-game-over' },
    { phase: 'cancelled', testId: 'screen-session-ended' }
  ];

  for (const { phase, testId } of cases) {
    it(`renders the right stub for ${phase}`, () => {
      pushPhase(phase);
      render(<PhaseRouter />);
      expect(screen.getByTestId(testId)).toBeInTheDocument();
    });
  }
});
