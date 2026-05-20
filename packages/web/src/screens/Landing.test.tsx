import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Landing } from './Landing';

const DISPLAY_NAME_KEY = 'impostor.displayName';

describe('Landing', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it('renders the heading, tagline and both action buttons', () => {
    render(
      <Landing
        onStart={() => undefined}
        onJoin={() => undefined}
        locale="en-GB"
        onLocaleChange={() => undefined}
      />
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Impostor' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start a game' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Join a game' })).toBeInTheDocument();
  });

  it('invokes onStart when the start button is clicked', async () => {
    const onStart = vi.fn();
    const onJoin = vi.fn();
    render(
      <Landing onStart={onStart} onJoin={onJoin} locale="en-GB" onLocaleChange={() => undefined} />
    );
    await userEvent.click(screen.getByRole('button', { name: 'Start a game' }));
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onJoin).not.toHaveBeenCalled();
  });

  it('invokes onJoin when the join button is clicked', async () => {
    const onStart = vi.fn();
    const onJoin = vi.fn();
    render(
      <Landing onStart={onStart} onJoin={onJoin} locale="en-GB" onLocaleChange={() => undefined} />
    );
    await userEvent.click(screen.getByRole('button', { name: 'Join a game' }));
    expect(onJoin).toHaveBeenCalledTimes(1);
    expect(onStart).not.toHaveBeenCalled();
  });

  it('reads a stored display name from localStorage when present', () => {
    window.localStorage.setItem(DISPLAY_NAME_KEY, 'Holly');
    render(
      <Landing
        onStart={() => undefined}
        onJoin={() => undefined}
        locale="en-GB"
        onLocaleChange={() => undefined}
      />
    );
    const root = screen.getByTestId('card');
    expect(root.getAttribute('data-stored-display-name')).toBe('Holly');
  });

  it('handles a missing display name in localStorage gracefully', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem');
    render(
      <Landing
        onStart={() => undefined}
        onJoin={() => undefined}
        locale="en-GB"
        onLocaleChange={() => undefined}
      />
    );
    expect(getItem).toHaveBeenCalledWith(DISPLAY_NAME_KEY);
    const root = screen.getByTestId('card');
    expect(root.getAttribute('data-stored-display-name')).toBe('');
    expect(screen.getByRole('button', { name: 'Start a game' })).toBeInTheDocument();
    getItem.mockRestore();
  });
});
