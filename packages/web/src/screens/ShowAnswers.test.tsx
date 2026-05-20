import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ClientVisibleState, Player } from '@impostor/shared';
import { ShowAnswersScreen } from './ShowAnswers';
import { resetGameStore, useGameStore } from '../state/store';

function makePlayer(id: string, name: string, options: Partial<Player> = {}): Player {
  return {
    id,
    name,
    connected: true,
    joinedAt: 0,
    ...options
  };
}

function pushState(overrides: Partial<ClientVisibleState>): void {
  const base: ClientVisibleState = {
    protocol: 1,
    code: 'ABC123',
    phase: 'showing_answers',
    hostPlayerId: 'p1',
    players: [makePlayer('p1', 'Alice'), makePlayer('p2', 'Bob'), makePlayer('p3', 'Carol')],
    selfId: 'p1',
    roundIndex: 0,
    scores: { p1: 0, p2: 0, p3: 0 },
    serverTime: 1,
    language: 'en-GB',
    enabledCategories: ['random'],
    ...overrides
  };
  useGameStore.getState().onServerMessage({ type: 'state', payload: base });
}

beforeEach(() => {
  resetGameStore();
});

afterEach(() => {
  resetGameStore();
});

describe('ShowAnswersScreen', () => {
  it('renders the player own answer from state', () => {
    pushState({
      myQuestion: 'What is your favourite fruit?',
      myAnswer: 'Mango',
      readyForVoteCount: 0
    });
    render(<ShowAnswersScreen onReady={() => undefined} />);
    expect(screen.getByTestId('show-answers-answer')).toHaveTextContent('Mango');
  });

  it('renders the player own question as a caption', () => {
    pushState({
      myQuestion: 'What is your favourite fruit?',
      myAnswer: 'Mango',
      readyForVoteCount: 0
    });
    render(<ShowAnswersScreen onReady={() => undefined} />);
    expect(screen.getByTestId('show-answers-question')).toHaveTextContent(
      'What is your favourite fruit?'
    );
  });

  it('calls onReady when the Ready to vote button is clicked', async () => {
    pushState({
      myQuestion: 'What is your favourite fruit?',
      myAnswer: 'Mango',
      readyForVoteCount: 0
    });
    const onReady = vi.fn();
    render(<ShowAnswersScreen onReady={onReady} />);
    await userEvent.click(screen.getByTestId('show-answers-ready-button'));
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('shows the ready indicator reflecting readyForVoteCount and player total', () => {
    pushState({
      myQuestion: 'What is your favourite fruit?',
      myAnswer: 'Mango',
      readyForVoteCount: 2
    });
    render(<ShowAnswersScreen onReady={() => undefined} />);
    expect(screen.getByTestId('show-answers-ready-indicator')).toHaveTextContent(
      '2 of 3 players ready'
    );
  });

  it('disables the button after the player has signalled ready', async () => {
    pushState({
      myQuestion: 'What is your favourite fruit?',
      myAnswer: 'Mango',
      readyForVoteCount: 0
    });
    const onReady = vi.fn();
    render(<ShowAnswersScreen onReady={onReady} />);
    const button = screen.getByTestId('show-answers-ready-button');
    expect(button).not.toBeDisabled();
    await userEvent.click(button);
    expect(button).toBeDisabled();
    await userEvent.click(button);
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('renders identical DOM structure for the impostor and a non-impostor projection', () => {
    pushState({
      myQuestion: 'What is your favourite fruit?',
      myAnswer: 'Mango',
      readyForVoteCount: 1
    });
    const { container: groupContainer, unmount: unmountGroup } = render(
      <ShowAnswersScreen onReady={() => undefined} />
    );
    const groupHtml = groupContainer.innerHTML;
    unmountGroup();

    resetGameStore();
    pushState({
      myQuestion: 'What is your most disliked fruit?',
      myAnswer: 'Mango',
      readyForVoteCount: 1
    });
    const { container: impostorContainer } = render(
      <ShowAnswersScreen onReady={() => undefined} />
    );

    const stripText = (html: string): string =>
      html
        .replace(/What is your favourite fruit\?/g, '__QUESTION__')
        .replace(/What is your most disliked fruit\?/g, '__QUESTION__');

    expect(stripText(impostorContainer.innerHTML)).toBe(stripText(groupHtml));
  });
});
