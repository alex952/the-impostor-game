import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ClientVisibleState } from '@impostor/shared';
import { SessionEndedScreen } from './SessionEnded';
import { resetGameStore, useGameStore } from '../state/store';

function pushCancelledState(): void {
  const base: ClientVisibleState = {
    protocol: 1,
    code: 'ABC123',
    phase: 'cancelled',
    hostPlayerId: 'p1',
    players: [],
    selfId: 'p1',
    roundIndex: 0,
    scores: {},
    serverTime: 0,
    language: 'en-GB',
    enabledCategories: ['random']
  };
  useGameStore.getState().onServerMessage({ type: 'state', payload: base });
}

function pushSessionEnded(reason: 'expired' | 'host_cancelled' | 'error'): void {
  useGameStore.getState().onServerMessage({ type: 'session_ended', payload: { reason } });
}

beforeEach(() => {
  resetGameStore();
});

afterEach(() => {
  resetGameStore();
});

describe('SessionEndedScreen', () => {
  it('renders the heading and back button', () => {
    render(<SessionEndedScreen />);
    expect(screen.getByRole('heading', { level: 1, name: 'Session ended' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back to landing' })).toBeInTheDocument();
  });

  it('shows the generic message when there is no reason and no cancelled phase', () => {
    render(<SessionEndedScreen />);
    expect(screen.getByTestId('session-ended-message')).toHaveTextContent(
      'This session has ended.'
    );
  });

  it('shows the generic message when the phase is cancelled and no reason is set', () => {
    pushCancelledState();
    render(<SessionEndedScreen />);
    expect(screen.getByTestId('session-ended-message')).toHaveTextContent(
      'This session has ended.'
    );
  });

  it('shows the expired message when the reason is "expired"', () => {
    pushSessionEnded('expired');
    render(<SessionEndedScreen />);
    expect(screen.getByTestId('session-ended-message')).toHaveTextContent(
      'This session timed out due to inactivity.'
    );
  });

  it('shows the host cancelled message when the reason is "host_cancelled"', () => {
    pushSessionEnded('host_cancelled');
    render(<SessionEndedScreen />);
    expect(screen.getByTestId('session-ended-message')).toHaveTextContent(
      'The host ended this session.'
    );
  });

  it('shows the error message when the reason is "error"', () => {
    pushSessionEnded('error');
    render(<SessionEndedScreen />);
    expect(screen.getByTestId('session-ended-message')).toHaveTextContent(
      'Something went wrong. Please try again.'
    );
  });

  it('falls back to the generic message for an unknown reason', () => {
    useGameStore.setState({ sessionEnded: { reason: 'something-weird' } });
    render(<SessionEndedScreen />);
    expect(screen.getByTestId('session-ended-message')).toHaveTextContent(
      'This session has ended.'
    );
  });

  it('invokes onLeave when the back button is clicked', () => {
    const onLeave = vi.fn();
    render(<SessionEndedScreen onLeave={onLeave} />);
    fireEvent.click(screen.getByTestId('session-ended-leave-button'));
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('does not throw when onLeave is not provided and the button is clicked', () => {
    render(<SessionEndedScreen />);
    expect(() => {
      fireEvent.click(screen.getByTestId('session-ended-leave-button'));
    }).not.toThrow();
  });
});
