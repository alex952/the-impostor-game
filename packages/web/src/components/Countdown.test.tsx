import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Countdown } from './Countdown';

describe('Countdown', () => {
  it('shows the remaining whole seconds for the given clock', () => {
    const now = 1_000;
    render(<Countdown endsAt={now + 3_200} now={() => now} />);
    expect(screen.getByTestId('countdown').textContent).toBe('4');
  });

  it('shows 0 once the deadline has passed', () => {
    const now = 1_000;
    render(<Countdown endsAt={now - 500} now={() => now} />);
    expect(screen.getByTestId('countdown').textContent).toBe('0');
  });
});
