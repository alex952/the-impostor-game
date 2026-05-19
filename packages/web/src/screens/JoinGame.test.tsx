import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { JoinSessionResponse } from '@impostor/shared';
import { JoinGameScreen } from './JoinGame';
import { joinSession, SessionClientError } from '../lib/sessionClient';
import type * as SessionClientModule from '../lib/sessionClient';

vi.mock('../lib/sessionClient', async () => {
  const actual = await vi.importActual<typeof SessionClientModule>('../lib/sessionClient');
  return {
    ...actual,
    joinSession: vi.fn()
  };
});

const joinSessionMock = vi.mocked(joinSession);

const sampleResponse: JoinSessionResponse = {
  playerId: '11111111-1111-4111-8111-111111111111',
  token: 'token-abc'
};

function setSearch(query: string): void {
  window.history.replaceState({}, '', query.length > 0 ? `/?${query}` : '/');
}

beforeEach(() => {
  joinSessionMock.mockReset();
  window.localStorage.clear();
  setSearch('');
});

afterEach(() => {
  setSearch('');
});

describe('JoinGameScreen', () => {
  it('pre-fills and locks the code from the URL query', async () => {
    setSearch('code=ABC234');
    joinSessionMock.mockResolvedValueOnce(sampleResponse);
    const onJoined = vi.fn();

    render(<JoinGameScreen onJoined={onJoined} />);

    const codeInput = screen.getByLabelText<HTMLInputElement>('Game code');
    expect(codeInput.value).toBe('ABC234');
    expect(codeInput).toBeDisabled();

    await userEvent.type(screen.getByLabelText('Your name'), 'Pat');
    await userEvent.click(screen.getByRole('button', { name: 'Join' }));

    await waitFor(() => {
      expect(joinSessionMock).toHaveBeenCalledWith('ABC234', 'Pat');
    });
  });

  it('accepts an initialCode prop in preference to the URL', () => {
    setSearch('code=XXXXXX');
    joinSessionMock.mockResolvedValueOnce(sampleResponse);

    render(<JoinGameScreen onJoined={vi.fn()} initialCode="BCDF24" />);

    const codeInput = screen.getByLabelText<HTMLInputElement>('Game code');
    expect(codeInput.value).toBe('BCDF24');
    expect(codeInput).toBeDisabled();
  });

  it('normalises manual code entry to upper-case', async () => {
    joinSessionMock.mockResolvedValueOnce(sampleResponse);
    const onJoined = vi.fn();

    render(<JoinGameScreen onJoined={onJoined} />);

    const codeInput = screen.getByLabelText<HTMLInputElement>('Game code');
    expect(codeInput).not.toBeDisabled();

    await userEvent.type(codeInput, 'abc234');
    expect(codeInput.value).toBe('ABC234');

    await userEvent.type(screen.getByLabelText('Your name'), 'Pat');
    await userEvent.click(screen.getByRole('button', { name: 'Join' }));

    await waitFor(() => {
      expect(joinSessionMock).toHaveBeenCalledWith('ABC234', 'Pat');
    });
  });

  it('calls onJoined and persists the name on success', async () => {
    joinSessionMock.mockResolvedValueOnce(sampleResponse);
    const onJoined = vi.fn();

    render(<JoinGameScreen onJoined={onJoined} initialCode="ABC234" />);

    await userEvent.type(screen.getByLabelText('Your name'), '  Pat  ');
    await userEvent.click(screen.getByRole('button', { name: 'Join' }));

    await waitFor(() => {
      expect(onJoined).toHaveBeenCalledWith(sampleResponse, 'ABC234', 'Pat');
    });
    expect(window.localStorage.getItem('impostor.displayName')).toBe('Pat');
  });

  it('reads the stored display name from localStorage', () => {
    window.localStorage.setItem('impostor.displayName', 'Alex');

    render(<JoinGameScreen onJoined={vi.fn()} initialCode="ABC234" />);

    const nameInput = screen.getByLabelText<HTMLInputElement>('Your name');
    expect(nameInput.value).toBe('Alex');
  });

  it('rejects an empty code client-side without a network call', async () => {
    const onJoined = vi.fn();
    render(<JoinGameScreen onJoined={onJoined} />);

    await userEvent.type(screen.getByLabelText('Your name'), 'Pat');
    const submit = screen.getByRole('button', { name: 'Join' });
    expect(submit).toBeDisabled();

    await userEvent.click(submit);

    expect(joinSessionMock).not.toHaveBeenCalled();
    expect(onJoined).not.toHaveBeenCalled();
  });

  it('rejects a code with the wrong length client-side', async () => {
    const onJoined = vi.fn();
    render(<JoinGameScreen onJoined={onJoined} />);

    await userEvent.type(screen.getByLabelText('Game code'), 'ABC23');
    await userEvent.type(screen.getByLabelText('Your name'), 'Pat');

    const submit = screen.getByRole('button', { name: 'Join' });
    expect(submit).toBeDisabled();
    await userEvent.click(submit);

    expect(joinSessionMock).not.toHaveBeenCalled();
    expect(onJoined).not.toHaveBeenCalled();
  });

  it('disables the join button while the request is in flight', async () => {
    let resolveJoin: ((value: JoinSessionResponse) => void) | undefined;
    joinSessionMock.mockImplementationOnce(
      () =>
        new Promise<JoinSessionResponse>((resolve) => {
          resolveJoin = resolve;
        })
    );

    render(<JoinGameScreen onJoined={vi.fn()} initialCode="ABC234" />);

    await userEvent.type(screen.getByLabelText('Your name'), 'Pat');
    const button = screen.getByRole('button', { name: 'Join' });
    await userEvent.click(button);

    const inFlightButton = screen.getByRole('button', { name: 'Joining...' });
    expect(inFlightButton).toBeDisabled();

    resolveJoin?.(sampleResponse);
    await waitFor(() => {
      expect(joinSessionMock).toHaveBeenCalledTimes(1);
    });
  });

  const errorCases: ReadonlyArray<{ code: string; message: string }> = [
    { code: 'session_not_found', message: 'We could not find that game' },
    { code: 'session_not_joinable', message: 'That game has already started' },
    { code: 'name_taken', message: 'Someone in this game is already called that' },
    { code: 'session_full', message: 'That game is full' },
    { code: 'rate_limited', message: 'Please wait a moment and try again' }
  ];

  for (const errorCase of errorCases) {
    it(`surfaces the inline message for ${errorCase.code}`, async () => {
      joinSessionMock.mockRejectedValueOnce(
        new SessionClientError(errorCase.code, 'server message', 400)
      );

      render(<JoinGameScreen onJoined={vi.fn()} initialCode="ABC234" />);

      await userEvent.type(screen.getByLabelText('Your name'), 'Pat');
      await userEvent.click(screen.getByRole('button', { name: 'Join' }));

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(errorCase.message);

      expect(screen.getByRole('button', { name: 'Join' })).not.toBeDisabled();
    });
  }

  it('falls back to a generic message for an unknown error code', async () => {
    joinSessionMock.mockRejectedValueOnce(new SessionClientError('mystery_failure', 'boom', 500));

    render(<JoinGameScreen onJoined={vi.fn()} initialCode="ABC234" />);

    await userEvent.type(screen.getByLabelText('Your name'), 'Pat');
    await userEvent.click(screen.getByRole('button', { name: 'Join' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong, please try again');
  });
});
