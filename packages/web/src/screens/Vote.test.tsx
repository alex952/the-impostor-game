import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ClientVisibleState, Player } from '@impostor/shared';
import { VoteScreen } from './Vote';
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
    phase: 'voting',
    hostPlayerId: 'p1',
    players: [
      makePlayer('p1', 'Alice'),
      makePlayer('p2', 'Bob'),
      makePlayer('p3', 'Carol'),
      makePlayer('p4', 'Dan')
    ],
    selfId: 'p1',
    roundIndex: 0,
    scores: { p1: 0, p2: 0, p3: 0, p4: 0 },
    serverTime: 1,
    language: 'en-GB',
    enabledCategories: ['random'],
    votesLockedCount: 0,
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

describe('VoteScreen', () => {
  it('renders chips for every player except self', () => {
    pushState({ selfId: 'p1' });
    render(<VoteScreen onCastVote={() => undefined} onLockVote={() => undefined} />);
    expect(screen.getByTestId('vote-chip-p2')).toBeInTheDocument();
    expect(screen.getByTestId('vote-chip-p3')).toBeInTheDocument();
    expect(screen.getByTestId('vote-chip-p4')).toBeInTheDocument();
    expect(screen.queryByTestId('vote-chip-p1')).not.toBeInTheDocument();
  });

  it('disables the lock button until a suspect is selected', async () => {
    pushState({ selfId: 'p1' });
    render(<VoteScreen onCastVote={() => undefined} onLockVote={() => undefined} />);
    const lockButton = screen.getByTestId('vote-lock-button');
    expect(lockButton).toBeDisabled();
    await userEvent.click(screen.getByTestId('vote-chip-p2'));
    expect(lockButton).not.toBeDisabled();
  });

  it('calls onCastVote with the suspect id and visually marks the selection', async () => {
    pushState({ selfId: 'p1' });
    const onCastVote = vi.fn();
    render(<VoteScreen onCastVote={onCastVote} onLockVote={() => undefined} />);
    await userEvent.click(screen.getByTestId('vote-chip-p3'));
    expect(onCastVote).toHaveBeenCalledTimes(1);
    expect(onCastVote).toHaveBeenCalledWith('p3');
    expect(screen.getByTestId('vote-chip-p3')).toHaveAttribute('data-selected', 'true');
    expect(screen.getByTestId('vote-chip-p2')).toHaveAttribute('data-selected', 'false');
  });

  it('updates the selection when a different chip is tapped before locking', async () => {
    pushState({ selfId: 'p1' });
    const onCastVote = vi.fn();
    render(<VoteScreen onCastVote={onCastVote} onLockVote={() => undefined} />);
    await userEvent.click(screen.getByTestId('vote-chip-p2'));
    await userEvent.click(screen.getByTestId('vote-chip-p4'));
    expect(onCastVote).toHaveBeenNthCalledWith(1, 'p2');
    expect(onCastVote).toHaveBeenNthCalledWith(2, 'p4');
    expect(screen.getByTestId('vote-chip-p4')).toHaveAttribute('data-selected', 'true');
    expect(screen.getByTestId('vote-chip-p2')).toHaveAttribute('data-selected', 'false');
  });

  it('locks the UI and calls onLockVote when Lock in is clicked', async () => {
    pushState({ selfId: 'p1' });
    const onLockVote = vi.fn();
    render(<VoteScreen onCastVote={() => undefined} onLockVote={onLockVote} />);
    await userEvent.click(screen.getByTestId('vote-chip-p2'));
    const lockButton = screen.getByTestId('vote-lock-button');
    await userEvent.click(lockButton);
    expect(onLockVote).toHaveBeenCalledTimes(1);
    expect(lockButton).toBeDisabled();
    expect(lockButton).toHaveTextContent('Locked');
    expect(screen.getByTestId('vote-chip-p3')).toBeDisabled();
  });

  it('does not change the selection after locking', async () => {
    pushState({ selfId: 'p1' });
    const onCastVote = vi.fn();
    const onLockVote = vi.fn();
    render(<VoteScreen onCastVote={onCastVote} onLockVote={onLockVote} />);
    await userEvent.click(screen.getByTestId('vote-chip-p2'));
    await userEvent.click(screen.getByTestId('vote-lock-button'));
    expect(onCastVote).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByTestId('vote-chip-p3'));
    expect(onCastVote).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('vote-chip-p2')).toHaveAttribute('data-selected', 'true');
  });

  it('reflects votesLockedCount and total players in the status line', () => {
    pushState({ selfId: 'p1', votesLockedCount: 2 });
    render(<VoteScreen onCastVote={() => undefined} onLockVote={() => undefined} />);
    expect(screen.getByTestId('vote-status')).toHaveTextContent('2 of 4 players locked');
  });

  it('renders 0 of N locked when votesLockedCount is missing from state', () => {
    pushState({ selfId: 'p1', votesLockedCount: undefined });
    render(<VoteScreen onCastVote={() => undefined} onLockVote={() => undefined} />);
    expect(screen.getByTestId('vote-status')).toHaveTextContent('0 of 4 players locked');
  });
});
