import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  ADULT_CATEGORIES,
  DEFAULT_ENABLED_CATEGORIES,
  FAMILY_FRIENDLY_CATEGORIES
} from '@impostor/shared';
import type { CreateSessionResponse } from '@impostor/shared';
import type * as SessionClientModule from '../lib/sessionClient';

vi.mock('../lib/sessionClient', async () => {
  const actual = await vi.importActual<typeof SessionClientModule>('../lib/sessionClient');
  return {
    ...actual,
    createSession: vi.fn()
  };
});

import { CreateGameScreen } from './CreateGame';
import { createSession, SessionClientError } from '../lib/sessionClient';

const mockedCreateSession = vi.mocked(createSession);

const validResponse: CreateSessionResponse = {
  code: 'ABC123',
  joinUrl: 'https://example.com/play?code=ABC123',
  hostPlayerId: '11111111-1111-1111-1111-111111111111',
  hostToken: 'host-token-value'
};

beforeEach(() => {
  mockedCreateSession.mockReset();
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe('CreateGameScreen', () => {
  it('calls onCreated with the response and name on the happy path', async () => {
    mockedCreateSession.mockResolvedValueOnce(validResponse);
    const user = userEvent.setup();
    const onCreated = vi.fn();

    render(<CreateGameScreen onCreated={onCreated} locale="en-GB" />);

    await user.type(screen.getByLabelText('Your name'), 'Alice');
    await user.click(screen.getByRole('button', { name: /create/i }));

    await waitFor(() => {
      expect(onCreated).toHaveBeenCalledWith(validResponse, 'Alice');
    });
    expect(mockedCreateSession).toHaveBeenCalledWith('Alice', 'en-GB', [
      ...DEFAULT_ENABLED_CATEGORIES
    ]);
    expect(localStorage.getItem('impostor.displayName')).toBe('Alice');
  });

  it('defaults the category selection to the family-friendly set', () => {
    render(<CreateGameScreen onCreated={vi.fn()} locale="en-GB" />);
    for (const id of FAMILY_FRIENDLY_CATEGORIES) {
      expect(screen.getByTestId(`category-option-${id}`)).toHaveAttribute('aria-checked', 'true');
    }
    for (const id of ADULT_CATEGORIES) {
      expect(screen.getByTestId(`category-option-${id}`)).toHaveAttribute('aria-checked', 'false');
    }
  });

  it('passes adult categories to createSession when the host toggles them on', async () => {
    mockedCreateSession.mockResolvedValueOnce(validResponse);
    const user = userEvent.setup();

    render(<CreateGameScreen onCreated={vi.fn()} locale="en-GB" />);

    await user.type(screen.getByLabelText('Your name'), 'Alice');
    await user.click(screen.getByTestId('category-option-adult'));
    await user.click(screen.getByRole('button', { name: /create/i }));

    await waitFor(() => {
      expect(mockedCreateSession).toHaveBeenCalledTimes(1);
    });
    expect(mockedCreateSession).toHaveBeenCalledWith('Alice', 'en-GB', [
      ...DEFAULT_ENABLED_CATEGORIES,
      'adult'
    ]);
  });

  it('pre-fills the name from localStorage', () => {
    localStorage.setItem('impostor.displayName', 'Stored');

    render(<CreateGameScreen onCreated={vi.fn()} locale="en-GB" />);

    expect(screen.getByLabelText<HTMLInputElement>('Your name').value).toBe('Stored');
  });

  it('shows an inline rate-limited error when the server responds with 429', async () => {
    mockedCreateSession.mockRejectedValueOnce(
      new SessionClientError('rate_limited', 'Too many sessions', 429)
    );
    const user = userEvent.setup();
    const onCreated = vi.fn();

    render(<CreateGameScreen onCreated={onCreated} locale="en-GB" />);

    await user.type(screen.getByLabelText('Your name'), 'Alice');
    await user.click(screen.getByRole('button', { name: /create/i }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent ?? '').toMatch(/busy/i);
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('rejects an empty name without calling the client', async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();

    render(<CreateGameScreen onCreated={onCreated} locale="en-GB" />);

    await user.click(screen.getByRole('button', { name: /create/i }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent ?? '').toMatch(/enter a name/i);
    expect(mockedCreateSession).not.toHaveBeenCalled();
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('disables the button while the request is in flight', async () => {
    const deferred: {
      resolve: (value: CreateSessionResponse) => void;
      promise: Promise<CreateSessionResponse>;
    } = (() => {
      let resolveFn: (value: CreateSessionResponse) => void = () => undefined;
      const promise = new Promise<CreateSessionResponse>((resolve) => {
        resolveFn = resolve;
      });
      return { resolve: resolveFn, promise };
    })();

    mockedCreateSession.mockImplementationOnce(() => deferred.promise);
    const user = userEvent.setup();

    render(<CreateGameScreen onCreated={vi.fn()} locale="en-GB" />);

    await user.type(screen.getByLabelText('Your name'), 'Alice');
    const button = screen.getByRole('button', { name: /create/i });
    await user.click(button);

    await waitFor(() => {
      expect(screen.getByRole('button')).toBeDisabled();
    });

    deferred.resolve(validResponse);
    await waitFor(() => {
      expect(screen.getByRole('button')).not.toBeDisabled();
    });
  });
});
