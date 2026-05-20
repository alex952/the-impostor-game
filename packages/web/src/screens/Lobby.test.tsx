import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ClientVisibleState, Player } from '@impostor/shared';
import { MIN_PLAYERS } from '@impostor/shared';
import { LobbyScreen } from './Lobby';
import { resetGameStore, useGameStore } from '../state/store';

vi.mock('../lib/qrcode', () => ({
  generateQrSvg: vi.fn((url: string) => Promise.resolve(`<svg data-mock-url="${url}"></svg>`))
}));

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
    phase: 'lobby',
    hostPlayerId: 'host',
    players: [],
    selfId: 'host',
    roundIndex: 0,
    scores: {},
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
  vi.useRealTimers();
});

describe('LobbyScreen - host view', () => {
  it('renders the code, roster and Start button', () => {
    pushState({
      hostPlayerId: 'host',
      selfId: 'host',
      players: [makePlayer('host', 'Alice'), makePlayer('p2', 'Bob')]
    });
    render(<LobbyScreen joinUrl="https://example.com/play?code=ABC123" />);
    expect(screen.getByTestId('screen-lobby')).toBeInTheDocument();
    expect(screen.getByTestId('lobby-code')).toHaveTextContent('ABC123');
    const chips = screen.getAllByTestId('player-chip');
    expect(chips).toHaveLength(2);
    expect(screen.getByTestId('lobby-start-button')).toBeInTheDocument();
  });

  it('renders the QR code when a joinUrl is provided', async () => {
    pushState({
      hostPlayerId: 'host',
      selfId: 'host',
      players: [makePlayer('host', 'Alice')]
    });
    render(<LobbyScreen joinUrl="https://example.com/play?code=ABC123" />);
    await waitFor(() => {
      expect(screen.getByTestId('qr-svg')).toBeInTheDocument();
    });
    expect(screen.getByTestId('qr-svg').innerHTML).toContain(
      'data-mock-url="https://example.com/play?code=ABC123"'
    );
  });

  it('falls back to a window-derived join URL when none is passed', async () => {
    pushState({ hostPlayerId: 'host', selfId: 'host', players: [makePlayer('host', 'Alice')] });
    render(<LobbyScreen />);
    await waitFor(() => {
      expect(screen.getByTestId('qr-svg')).toBeInTheDocument();
    });
    expect(screen.getByTestId('qr-svg').innerHTML).toContain(
      `data-mock-url="${window.location.origin}/?code=ABC123"`
    );
  });

  it('disables Start when fewer than MIN_PLAYERS are in the lobby', () => {
    const players = Array.from({ length: MIN_PLAYERS - 1 }, (_, i) =>
      makePlayer(`p${String(i)}`, `Player ${String(i)}`)
    );
    pushState({ hostPlayerId: 'p0', selfId: 'p0', players });
    render(<LobbyScreen joinUrl="https://example.com/play?code=ABC123" />);
    expect(screen.getByTestId('lobby-start-button')).toBeDisabled();
  });

  it('enables Start once there are at least MIN_PLAYERS', () => {
    const players = Array.from({ length: MIN_PLAYERS }, (_, i) =>
      makePlayer(`p${String(i)}`, `Player ${String(i)}`)
    );
    pushState({ hostPlayerId: 'p0', selfId: 'p0', players });
    render(<LobbyScreen joinUrl="https://example.com/play?code=ABC123" />);
    expect(screen.getByTestId('lobby-start-button')).not.toBeDisabled();
  });

  it('invokes onStartGame when the Start button is clicked', async () => {
    const players = Array.from({ length: MIN_PLAYERS }, (_, i) =>
      makePlayer(`p${String(i)}`, `Player ${String(i)}`)
    );
    pushState({ hostPlayerId: 'p0', selfId: 'p0', players });
    const onStartGame = vi.fn();
    render(
      <LobbyScreen joinUrl="https://example.com/play?code=ABC123" onStartGame={onStartGame} />
    );
    await userEvent.click(screen.getByTestId('lobby-start-button'));
    expect(onStartGame).toHaveBeenCalledTimes(1);
  });

  it('opens an enlarged QR overlay when the QR is tapped', async () => {
    pushState({
      hostPlayerId: 'host',
      selfId: 'host',
      players: [makePlayer('host', 'Alice')]
    });
    render(<LobbyScreen joinUrl="https://example.com/play?code=ABC123" />);
    await waitFor(() => {
      expect(screen.getByTestId('lobby-qr-button')).toBeInTheDocument();
    });
    await userEvent.click(screen.getByTestId('lobby-qr-button'));
    expect(screen.getByTestId('lobby-qr-overlay')).toBeInTheDocument();
    expect(screen.getByTestId('lobby-code-large')).toHaveTextContent('ABC123');
  });
});

describe('LobbyScreen - player view', () => {
  it('shows the code and roster without a Start button', () => {
    pushState({
      hostPlayerId: 'host',
      selfId: 'p2',
      players: [makePlayer('host', 'Alice'), makePlayer('p2', 'Bob')]
    });
    render(<LobbyScreen />);
    expect(screen.getByTestId('lobby-code')).toHaveTextContent('ABC123');
    expect(screen.getAllByTestId('player-chip')).toHaveLength(2);
    expect(screen.queryByTestId('lobby-start-button')).not.toBeInTheDocument();
  });

  it('renders a QR for non-host players derived from window.location', async () => {
    pushState({
      hostPlayerId: 'host',
      selfId: 'p2',
      players: [makePlayer('host', 'Alice'), makePlayer('p2', 'Bob')]
    });
    render(<LobbyScreen />);
    await waitFor(() => {
      expect(screen.getByTestId('qr-svg')).toBeInTheDocument();
    });
    expect(screen.getByTestId('qr-svg').innerHTML).toContain(
      `data-mock-url="${window.location.origin}/?code=ABC123"`
    );
  });

  it('shows the "Waiting for host" hint after 30 seconds', () => {
    vi.useFakeTimers();
    pushState({
      hostPlayerId: 'host',
      selfId: 'p2',
      players: [makePlayer('host', 'Alice'), makePlayer('p2', 'Bob')]
    });
    render(<LobbyScreen />);
    expect(screen.queryByTestId('lobby-waiting-hint')).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(screen.getByTestId('lobby-waiting-hint')).toBeInTheDocument();
  });
});
