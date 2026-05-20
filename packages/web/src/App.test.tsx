import { afterEach, beforeEach, describe, it, expect } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import type { ClientVisibleState } from '@impostor/shared';
import { App } from './App';
import { LOCALE_STORAGE_KEY } from './i18n';
import { resetGameStore, useGameStore } from './state/store';

function snapshotIn(language: 'en-GB' | 'es-ES'): ClientVisibleState {
  return {
    protocol: 1,
    code: 'ABC123',
    phase: 'cancelled',
    hostPlayerId: 'host',
    players: [],
    selfId: 'guest',
    roundIndex: 0,
    scores: {},
    serverTime: 1,
    language,
    enabledCategories: ['random']
  };
}

describe('App', () => {
  beforeEach(() => {
    resetGameStore();
    window.localStorage.clear();
  });

  afterEach(() => {
    resetGameStore();
    window.localStorage.clear();
  });

  it('renders the root element', () => {
    render(<App />);
    expect(screen.getByTestId('app-root')).toBeInTheDocument();
  });

  it("renders the session's language once a snapshot is in, even when the browser pref differs", () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'es-ES');
    render(<App />);

    act(() => {
      useGameStore.getState().setSession({ code: 'ABC123', playerId: 'guest', token: 't' });
      useGameStore.getState().onServerMessage({ type: 'state', payload: snapshotIn('en-GB') });
    });

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Session ended');
  });
});
