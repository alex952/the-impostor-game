import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ClientVisibleState, Player } from '@impostor/shared';
import { GameOverScreen } from './GameOver';
import { resetGameStore, useGameStore } from '../state/store';

function makePlayer(id: string, name: string, joinedAt = 0): Player {
  return { id, name, connected: true, joinedAt };
}

function pushState(overrides: Partial<ClientVisibleState> = {}): void {
  const base: ClientVisibleState = {
    protocol: 1,
    code: 'ABC123',
    phase: 'finished',
    hostPlayerId: 'p1',
    players: [makePlayer('p1', 'Alice'), makePlayer('p2', 'Bob', 1), makePlayer('p3', 'Cara', 2)],
    selfId: 'p1',
    roundIndex: 9,
    scores: { p1: 5, p2: 3, p3: 1 },
    finalStandings: [
      { playerId: 'p1', score: 5 },
      { playerId: 'p2', score: 3 },
      { playerId: 'p3', score: 1 }
    ],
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
});

describe('GameOverScreen', () => {
  it('renders the scoreboard with the final standings in order', () => {
    pushState();
    render(<GameOverScreen />);
    expect(screen.getByTestId('scoreboard')).toBeInTheDocument();
    const rows = screen.getAllByTestId('scoreboard-row');
    expect(rows).toHaveLength(3);
    const orderedIds = rows.map((row) => row.getAttribute('data-player-id'));
    expect(orderedIds).toEqual(['p1', 'p2', 'p3']);
  });

  it('shows "X wins" when there is a single leader', () => {
    pushState();
    render(<GameOverScreen />);
    expect(screen.getByTestId('game-over-winners')).toHaveTextContent('Alice wins');
  });

  it('shows "X and Y tie" when two players are tied for first', () => {
    pushState({
      scores: { p1: 5, p2: 5, p3: 1 },
      finalStandings: [
        { playerId: 'p1', score: 5 },
        { playerId: 'p2', score: 5 },
        { playerId: 'p3', score: 1 }
      ]
    });
    render(<GameOverScreen />);
    expect(screen.getByTestId('game-over-winners')).toHaveTextContent('Alice and Bob tie');
  });

  it('shows the Rematch button to the host', () => {
    pushState({ hostPlayerId: 'p1', selfId: 'p1' });
    render(<GameOverScreen onRematch={vi.fn()} />);
    expect(screen.getByTestId('game-over-rematch-button')).toBeInTheDocument();
  });

  it('does not show the Rematch button to non-host players', () => {
    pushState({ hostPlayerId: 'p1', selfId: 'p2' });
    render(<GameOverScreen onRematch={vi.fn()} />);
    expect(screen.queryByTestId('game-over-rematch-button')).not.toBeInTheDocument();
  });

  it('invokes onRematch when the Rematch button is clicked', () => {
    pushState({ hostPlayerId: 'p1', selfId: 'p1' });
    const onRematch = vi.fn();
    render(<GameOverScreen onRematch={onRematch} />);
    fireEvent.click(screen.getByTestId('game-over-rematch-button'));
    expect(onRematch).toHaveBeenCalledTimes(1);
  });

  it('invokes onLeave when the Leave button is clicked', () => {
    pushState({ hostPlayerId: 'p1', selfId: 'p2' });
    const onLeave = vi.fn();
    render(<GameOverScreen onLeave={onLeave} />);
    fireEvent.click(screen.getByTestId('game-over-leave-button'));
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('renders a podium of the top three players', () => {
    pushState();
    render(<GameOverScreen />);
    const slots = screen.getAllByTestId('game-over-podium-slot');
    expect(slots).toHaveLength(3);
    const ids = slots.map((slot) => slot.getAttribute('data-player-id'));
    expect(ids).toEqual(expect.arrayContaining(['p1', 'p2', 'p3']));
    const rank1Slot = slots.find((slot) => slot.getAttribute('data-rank') === '1');
    expect(rank1Slot?.getAttribute('data-player-id')).toBe('p1');
  });

  it('renders all players on the podium when fewer than three are present', () => {
    pushState({
      players: [makePlayer('p1', 'Alice'), makePlayer('p2', 'Bob', 1)],
      scores: { p1: 4, p2: 2 },
      finalStandings: [
        { playerId: 'p1', score: 4 },
        { playerId: 'p2', score: 2 }
      ]
    });
    render(<GameOverScreen />);
    const slots = screen.getAllByTestId('game-over-podium-slot');
    expect(slots).toHaveLength(2);
  });

  it('expands the podium to include all players tied for first plus the next two ranks', () => {
    pushState({
      players: [
        makePlayer('p1', 'Alice'),
        makePlayer('p2', 'Bob', 1),
        makePlayer('p3', 'Cara', 2),
        makePlayer('p4', 'Dan', 3),
        makePlayer('p5', 'Eve', 4)
      ],
      scores: { p1: 5, p2: 5, p3: 5, p4: 2, p5: 1 },
      finalStandings: [
        { playerId: 'p1', score: 5 },
        { playerId: 'p2', score: 5 },
        { playerId: 'p3', score: 5 },
        { playerId: 'p4', score: 2 },
        { playerId: 'p5', score: 1 }
      ]
    });
    render(<GameOverScreen />);
    const slots = screen.getAllByTestId('game-over-podium-slot');
    expect(slots).toHaveLength(5);
  });

  it('derives standings from scores when finalStandings is empty', () => {
    pushState({ finalStandings: [], scores: { p1: 2, p2: 7, p3: 4 } });
    render(<GameOverScreen />);
    expect(screen.getByTestId('game-over-winners')).toHaveTextContent('Bob wins');
    const slots = screen.getAllByTestId('game-over-podium-slot');
    const rank1Slot = slots.find((slot) => slot.getAttribute('data-rank') === '1');
    expect(rank1Slot?.getAttribute('data-player-id')).toBe('p2');
  });
});
