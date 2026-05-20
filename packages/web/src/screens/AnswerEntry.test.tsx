import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ClientVisibleState, Player } from '@impostor/shared';
import { ANSWER_MAX_CHARS } from '@impostor/shared';
import { AnswerEntryScreen } from './AnswerEntry';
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
    phase: 'answering',
    hostPlayerId: 'host',
    players: [makePlayer('host', 'Alice'), makePlayer('p2', 'Bob'), makePlayer('p3', 'Cara')],
    selfId: 'host',
    roundIndex: 0,
    scores: {},
    serverTime: 1,
    language: 'en-GB',
    enabledCategories: ['random'],
    myQuestion: 'What is your favourite biscuit?',
    answersSubmittedCount: 0,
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

describe('AnswerEntryScreen', () => {
  it('renders the round number and the player question from state', () => {
    pushState({ roundIndex: 0, myQuestion: 'What is your favourite biscuit?' });
    render(<AnswerEntryScreen onSubmit={vi.fn()} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Round 1 of 10');
    expect(screen.getByTestId('answer-entry-question')).toHaveTextContent(
      'What is your favourite biscuit?'
    );
  });

  it('shows the correct round number for later rounds', () => {
    pushState({ roundIndex: 4 });
    render(<AnswerEntryScreen onSubmit={vi.fn()} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Round 5 of 10');
  });

  it('updates the character counter as the user types', async () => {
    pushState({});
    render(<AnswerEntryScreen onSubmit={vi.fn()} />);
    const input = screen.getByTestId('answer-entry-input');
    expect(screen.getByTestId('answer-entry-counter')).toHaveTextContent(
      `0 / ${String(ANSWER_MAX_CHARS)}`
    );
    await userEvent.type(input, 'hello');
    expect(screen.getByTestId('answer-entry-counter')).toHaveTextContent(
      `5 / ${String(ANSWER_MAX_CHARS)}`
    );
  });

  it('disables Submit when the input is empty or only whitespace', async () => {
    pushState({});
    render(<AnswerEntryScreen onSubmit={vi.fn()} />);
    const button = screen.getByTestId('answer-entry-submit-button');
    expect(button).toBeDisabled();
    await userEvent.type(screen.getByTestId('answer-entry-input'), '   ');
    expect(button).toBeDisabled();
  });

  it('enables Submit once the user types non-whitespace', async () => {
    pushState({});
    render(<AnswerEntryScreen onSubmit={vi.fn()} />);
    await userEvent.type(screen.getByTestId('answer-entry-input'), 'fig roll');
    expect(screen.getByTestId('answer-entry-submit-button')).not.toBeDisabled();
  });

  it('invokes onSubmit with the trimmed typed answer when Submit is clicked', async () => {
    pushState({});
    const onSubmit = vi.fn();
    render(<AnswerEntryScreen onSubmit={onSubmit} />);
    await userEvent.type(screen.getByTestId('answer-entry-input'), '  fig roll  ');
    await userEvent.click(screen.getByTestId('answer-entry-submit-button'));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith('fig roll');
  });

  it('caps input at ANSWER_MAX_CHARS characters', async () => {
    pushState({});
    render(<AnswerEntryScreen onSubmit={vi.fn()} />);
    const long = 'x'.repeat(ANSWER_MAX_CHARS + 10);
    const input = screen.getByTestId<HTMLInputElement>('answer-entry-input');
    await userEvent.type(input, long);
    expect(input.value).toHaveLength(ANSWER_MAX_CHARS);
    expect(screen.getByTestId('answer-entry-counter')).toHaveTextContent(
      `${String(ANSWER_MAX_CHARS)} / ${String(ANSWER_MAX_CHARS)}`
    );
  });

  it('renders read-only input and a Submitted badge once myAnswer is present', () => {
    pushState({ myAnswer: 'fig roll', answersSubmittedCount: 1 });
    render(<AnswerEntryScreen onSubmit={vi.fn()} />);
    const input = screen.getByTestId<HTMLInputElement>('answer-entry-input');
    expect(input).toHaveAttribute('readOnly');
    expect(input.value).toBe('fig roll');
    expect(screen.getByTestId('answer-entry-submitted-badge')).toBeInTheDocument();
    expect(screen.queryByTestId('answer-entry-submit-button')).not.toBeInTheDocument();
  });

  it('does not call onSubmit again once the answer is already submitted', async () => {
    pushState({ myAnswer: 'fig roll', answersSubmittedCount: 1 });
    const onSubmit = vi.fn();
    render(<AnswerEntryScreen onSubmit={onSubmit} />);
    const input = screen.getByTestId('answer-entry-input');
    await userEvent.type(input, 'more text');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('obscures the question when the hide toggle is activated', async () => {
    pushState({ myQuestion: 'What is your favourite biscuit?' });
    render(<AnswerEntryScreen onSubmit={vi.fn()} />);
    const question = screen.getByTestId('answer-entry-question');
    expect(question).toHaveAttribute('data-hidden', 'false');
    await userEvent.click(screen.getByTestId('answer-entry-hide-toggle'));
    expect(question).toHaveAttribute('data-hidden', 'true');
    expect(screen.getByTestId('answer-entry-hide-toggle')).toHaveTextContent('Show question');
    await userEvent.click(screen.getByTestId('answer-entry-hide-toggle'));
    expect(question).toHaveAttribute('data-hidden', 'false');
  });

  it('reflects the submitted indicator from state', () => {
    pushState({
      answersSubmittedCount: 2,
      players: [
        makePlayer('host', 'Alice'),
        makePlayer('p2', 'Bob'),
        makePlayer('p3', 'Cara'),
        makePlayer('p4', 'Dan')
      ]
    });
    render(<AnswerEntryScreen onSubmit={vi.fn()} />);
    expect(screen.getByTestId('answer-entry-submitted-count')).toHaveTextContent(
      '2 of 4 players submitted'
    );
  });
});
