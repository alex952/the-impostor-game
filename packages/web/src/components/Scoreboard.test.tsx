import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import type { Player } from '@impostor/shared';
import { Scoreboard } from './Scoreboard';

function makePlayer(id: string, name: string, joinedAt: number): Player {
  return { id, name, connected: true, joinedAt };
}

const mia = makePlayer('p1', 'Mia', 1000);
const ben = makePlayer('p2', 'Ben', 2000);
const cal = makePlayer('p3', 'Cal', 3000);
const dot = makePlayer('p4', 'Dot', 4000);

describe('Scoreboard', () => {
  it('sorts players by points desc, then join order ascending', () => {
    const players = [dot, cal, ben, mia];
    const scores = { p1: 3, p2: 5, p3: 5, p4: 1 };
    render(<Scoreboard players={players} scores={scores} />);

    const rows = screen.getAllByTestId('scoreboard-row');
    const orderedIds = rows.map((row) => row.getAttribute('data-player-id'));
    expect(orderedIds).toEqual(['p2', 'p3', 'p1', 'p4']);
  });

  it('treats a missing score entry as zero', () => {
    const players = [mia, ben];
    const scores: Record<string, number> = { p2: 4 };
    render(<Scoreboard players={players} scores={scores} />);

    const rows = screen.getAllByTestId('scoreboard-row');
    expect(rows[0]?.getAttribute('data-player-id')).toBe('p2');
    expect(rows[1]?.getAttribute('data-player-id')).toBe('p1');
    expect(within(rows[1] as HTMLElement).getByText('0')).toBeInTheDocument();
  });

  it('highlights the leader when highlightLeader is true', () => {
    const players = [mia, ben];
    const scores = { p1: 1, p2: 4 };
    render(<Scoreboard players={players} scores={scores} highlightLeader />);

    const rows = screen.getAllByTestId('scoreboard-row');
    expect(rows[0]?.getAttribute('data-leader')).toBe('true');
    expect(rows[1]?.getAttribute('data-leader')).toBe('false');
  });

  it('does not highlight the leader when highlightLeader is false', () => {
    const players = [mia, ben];
    const scores = { p1: 1, p2: 4 };
    render(<Scoreboard players={players} scores={scores} />);

    const rows = screen.getAllByTestId('scoreboard-row');
    for (const row of rows) {
      expect(row.getAttribute('data-leader')).toBe('false');
    }
  });

  it('highlights every row tied for first when highlightLeader is true', () => {
    const players = [mia, ben, cal];
    const scores = { p1: 5, p2: 5, p3: 2 };
    render(<Scoreboard players={players} scores={scores} highlightLeader />);

    const rows = screen.getAllByTestId('scoreboard-row');
    expect(rows[0]?.getAttribute('data-leader')).toBe('true');
    expect(rows[1]?.getAttribute('data-leader')).toBe('true');
    expect(rows[2]?.getAttribute('data-leader')).toBe('false');
  });

  it('shows a self indicator on the matching row only', () => {
    const players = [mia, ben];
    const scores = { p1: 1, p2: 2 };
    render(<Scoreboard players={players} scores={scores} selfId="p1" />);

    const indicators = screen.getAllByTestId('scoreboard-self-indicator');
    expect(indicators).toHaveLength(1);

    const rows = screen.getAllByTestId('scoreboard-row');
    const selfRow = rows.find((row) => row.getAttribute('data-player-id') === 'p1');
    expect(selfRow?.getAttribute('data-self')).toBe('true');
    const otherRow = rows.find((row) => row.getAttribute('data-player-id') === 'p2');
    expect(otherRow?.getAttribute('data-self')).toBe('false');
  });

  it('omits the self indicator when selfId is not provided', () => {
    const players = [mia, ben];
    const scores = { p1: 1, p2: 2 };
    render(<Scoreboard players={players} scores={scores} />);
    expect(screen.queryByTestId('scoreboard-self-indicator')).toBeNull();
  });

  it('renders a zero-state where every score is 0', () => {
    const players = [mia, ben, cal];
    const scores = { p1: 0, p2: 0, p3: 0 };
    render(<Scoreboard players={players} scores={scores} highlightLeader />);

    const rows = screen.getAllByTestId('scoreboard-row');
    expect(rows).toHaveLength(3);
    const orderedIds = rows.map((row) => row.getAttribute('data-player-id'));
    expect(orderedIds).toEqual(['p1', 'p2', 'p3']);
    for (const row of rows) {
      expect(within(row).getByText('0')).toBeInTheDocument();
      expect(row.getAttribute('data-leader')).toBe('true');
    }
  });

  it('renders nothing in the list when there are no players', () => {
    render(<Scoreboard players={[]} scores={{}} highlightLeader />);
    const board = screen.getByTestId('scoreboard');
    expect(board.children).toHaveLength(0);
  });

  it('assigns ranks with shared rank for ties', () => {
    const players = [mia, ben, cal, dot];
    const scores = { p1: 5, p2: 5, p3: 3, p4: 1 };
    render(<Scoreboard players={players} scores={scores} />);

    const rows = screen.getAllByTestId('scoreboard-row');
    expect(within(rows[0] as HTMLElement).getByLabelText('Rank 1')).toBeInTheDocument();
    expect(within(rows[1] as HTMLElement).getByLabelText('Rank 1')).toBeInTheDocument();
    expect(within(rows[2] as HTMLElement).getByLabelText('Rank 3')).toBeInTheDocument();
    expect(within(rows[3] as HTMLElement).getByLabelText('Rank 4')).toBeInTheDocument();
  });
});
