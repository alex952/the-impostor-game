import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PlayerChip } from './PlayerChip';

describe('PlayerChip', () => {
  it('shows the player name', () => {
    render(<PlayerChip name="Mia" />);
    expect(screen.getByText('Mia')).toBeInTheDocument();
  });

  it('renders the host indicator', () => {
    render(<PlayerChip name="Host" isHost />);
    const chip = screen.getByTestId('player-chip');
    expect(chip.querySelector('span[aria-hidden="true"]')).not.toBeNull();
  });

  it('dims when disconnected', () => {
    render(<PlayerChip name="Gone" connected={false} />);
    const chip = screen.getByTestId('player-chip');
    expect(chip).toHaveStyle({ opacity: '0.5' });
  });
});
