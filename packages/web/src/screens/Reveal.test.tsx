import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ClientVisibleState, Player, RoundReveal } from '@impostor/shared';
import { REVEAL_COUNTDOWN_MS } from '@impostor/shared';
import { RevealScreen } from './Reveal';
import { resetGameStore, useGameStore } from '../state/store';

function makePlayer(id: string, name: string, joinedAt = 0): Player {
  return { id, name, connected: true, joinedAt };
}

function makeReveal(overrides: Partial<RoundReveal> = {}): RoundReveal {
  return {
    impostorPlayerId: 'p2',
    groupQuestion: 'What is your favourite fruit?',
    impostorQuestion: 'What is your favourite vegetable?',
    lockedVotes: { p1: 'p2', p3: 'p2' },
    outcome: { winner: 'group', scoreDelta: { p1: 1, p3: 1 } },
    ...overrides
  };
}

function pushState(overrides: Partial<ClientVisibleState> = {}): void {
  const base: ClientVisibleState = {
    protocol: 1,
    code: 'ABC123',
    phase: 'revealing',
    hostPlayerId: 'p1',
    players: [makePlayer('p1', 'Alice'), makePlayer('p2', 'Bob', 1), makePlayer('p3', 'Cara', 2)],
    selfId: 'p1',
    roundIndex: 0,
    scores: { p1: 1, p2: 0, p3: 1 },
    reveal: makeReveal(),
    serverTime: 0,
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
  vi.useRealTimers();
});

describe('RevealScreen', () => {
  it('renders the local countdown on entry', () => {
    vi.useFakeTimers();
    pushState();
    render(<RevealScreen />);
    expect(screen.getByTestId('reveal-countdown')).toBeInTheDocument();
    expect(screen.getByTestId('reveal-countdown-local')).toBeInTheDocument();
    expect(screen.queryByTestId('reveal-impostor-name')).not.toBeInTheDocument();
  });

  it('shows the impostor name after the countdown completes', () => {
    vi.useFakeTimers();
    pushState();
    render(<RevealScreen />);
    act(() => {
      vi.advanceTimersByTime(REVEAL_COUNTDOWN_MS + 500);
    });
    expect(screen.queryByTestId('reveal-countdown')).not.toBeInTheDocument();
    expect(screen.getByTestId('reveal-impostor-name')).toHaveTextContent('Bob was the impostor');
  });

  it('renders both questions side by side after the countdown', () => {
    vi.useFakeTimers();
    pushState();
    render(<RevealScreen />);
    act(() => {
      vi.advanceTimersByTime(REVEAL_COUNTDOWN_MS + 500);
    });
    expect(screen.getByTestId('reveal-group-question')).toHaveTextContent(
      'What is your favourite fruit?'
    );
    expect(screen.getByTestId('reveal-impostor-question')).toHaveTextContent(
      'What is your favourite vegetable?'
    );
  });

  it('renders the scoreboard with the supplied scores after the countdown', () => {
    vi.useFakeTimers();
    pushState();
    render(<RevealScreen />);
    act(() => {
      vi.advanceTimersByTime(REVEAL_COUNTDOWN_MS + 500);
    });
    expect(screen.getByTestId('scoreboard')).toBeInTheDocument();
    const rows = screen.getAllByTestId('scoreboard-row');
    expect(rows).toHaveLength(3);
    const orderedIds = rows.map((row) => row.getAttribute('data-player-id'));
    expect(orderedIds).toEqual(['p1', 'p3', 'p2']);
  });

  it('shows "Group wins" when the group is the winner', () => {
    vi.useFakeTimers();
    pushState({ reveal: makeReveal({ outcome: { winner: 'group', scoreDelta: {} } }) });
    render(<RevealScreen />);
    act(() => {
      vi.advanceTimersByTime(REVEAL_COUNTDOWN_MS + 500);
    });
    expect(screen.getByTestId('reveal-outcome')).toHaveTextContent('Group wins the round');
  });

  it('shows the impostor name as winner when the impostor wins', () => {
    vi.useFakeTimers();
    pushState({ reveal: makeReveal({ outcome: { winner: 'impostor', scoreDelta: { p2: 1 } } }) });
    render(<RevealScreen />);
    act(() => {
      vi.advanceTimersByTime(REVEAL_COUNTDOWN_MS + 500);
    });
    expect(screen.getByTestId('reveal-outcome')).toHaveTextContent('Bob wins the round');
  });

  it('shows the Skip button to the host and invokes onSkip when clicked', () => {
    vi.useFakeTimers();
    pushState({ hostPlayerId: 'p1', selfId: 'p1' });
    const onSkip = vi.fn();
    render(<RevealScreen onSkip={onSkip} />);
    act(() => {
      vi.advanceTimersByTime(REVEAL_COUNTDOWN_MS + 500);
    });
    fireEvent.click(screen.getByTestId('reveal-skip-button'));
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it('does not show the Skip button to non-host players', () => {
    vi.useFakeTimers();
    pushState({ hostPlayerId: 'p1', selfId: 'p2' });
    render(<RevealScreen onSkip={vi.fn()} />);
    act(() => {
      vi.advanceTimersByTime(REVEAL_COUNTDOWN_MS + 500);
    });
    expect(screen.queryByTestId('reveal-skip-button')).not.toBeInTheDocument();
  });

  it('does not show the Skip button when onSkip is not provided', () => {
    vi.useFakeTimers();
    pushState({ hostPlayerId: 'p1', selfId: 'p1' });
    render(<RevealScreen />);
    act(() => {
      vi.advanceTimersByTime(REVEAL_COUNTDOWN_MS + 500);
    });
    expect(screen.queryByTestId('reveal-skip-button')).not.toBeInTheDocument();
  });

  it('uses the server countdown when countdownEndsAt is present', () => {
    vi.useFakeTimers();
    const now = Date.now();
    pushState({ countdownEndsAt: now + 2_500 });
    render(<RevealScreen />);
    expect(screen.getByTestId('countdown')).toBeInTheDocument();
    expect(screen.queryByTestId('reveal-countdown-local')).not.toBeInTheDocument();
  });
});
