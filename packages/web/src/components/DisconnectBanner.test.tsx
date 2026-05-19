import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ConnectionStatus } from '../lib/socket';
import { resetGameStore, useGameStore, type SessionCredentials } from '../state/store';
import { DisconnectBanner } from './DisconnectBanner';

const credentials: SessionCredentials = {
  code: 'ABC123',
  playerId: 'p1',
  token: 'tok'
};

function setStore(connection: ConnectionStatus, withSession: boolean): void {
  useGameStore.setState({
    connection,
    session: withSession ? credentials : null
  });
}

let originalLocation: Location;
let reloadSpy: ReturnType<typeof vi.fn>;

beforeEach(() => {
  resetGameStore();
  originalLocation = window.location;
  reloadSpy = vi.fn();
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { ...originalLocation, reload: reloadSpy }
  });
});

afterEach(() => {
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: originalLocation
  });
  resetGameStore();
});

describe('DisconnectBanner', () => {
  it('renders nothing when connection is open', () => {
    setStore('open', true);
    const { container } = render(<DisconnectBanner />);
    expect(container.firstChild).toBeNull();
  });

  it('renders nothing when there is no active session and connection is closed', () => {
    setStore('closed', false);
    const { container } = render(<DisconnectBanner />);
    expect(container.firstChild).toBeNull();
  });

  it('renders nothing when connecting without an active session', () => {
    setStore('connecting', false);
    const { container } = render(<DisconnectBanner />);
    expect(container.firstChild).toBeNull();
  });

  it('renders a subtle Connecting message when connecting with a session', () => {
    setStore('connecting', true);
    render(<DisconnectBanner />);
    const banner = screen.getByTestId('disconnect-banner-connecting');
    expect(banner).toHaveTextContent('Connecting...');
    expect(screen.queryByRole('button', { name: 'Reload' })).toBeNull();
  });

  it('renders the reconnecting message when reconnecting', () => {
    setStore('reconnecting', true);
    render(<DisconnectBanner />);
    const banner = screen.getByTestId('disconnect-banner-reconnecting');
    expect(banner).toHaveTextContent('Lost connection. Reconnecting...');
    expect(screen.queryByRole('button', { name: 'Reload' })).toBeNull();
  });

  it('renders the reconnecting message even without an active session', () => {
    setStore('reconnecting', false);
    render(<DisconnectBanner />);
    expect(screen.getByTestId('disconnect-banner-reconnecting')).toBeInTheDocument();
  });

  it('renders the disconnected message with a Reload button when closed with a session', async () => {
    setStore('closed', true);
    render(<DisconnectBanner />);
    const banner = screen.getByTestId('disconnect-banner-closed');
    expect(banner).toHaveTextContent('Disconnected. Tap to reload');
    const button = screen.getByRole('button', { name: 'Reload' });
    await userEvent.click(button);
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });
});
