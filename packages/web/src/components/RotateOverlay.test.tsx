import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RotateOverlay } from './RotateOverlay';

type Listener = (e: MediaQueryListEvent) => void;

interface FakeMQL {
  matches: boolean;
  media: string;
  addEventListener: (t: string, l: Listener) => void;
  removeEventListener: (t: string, l: Listener) => void;
}

function stubMatchMedia(portrait: boolean, coarse = true): void {
  const factory = (query: string): FakeMQL => ({
    matches: query.includes('orientation: portrait') ? portrait : coarse,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined
  });
  vi.stubGlobal('matchMedia', factory);
  window.matchMedia = factory as unknown as typeof window.matchMedia;
}

function stubTouch(points: number): void {
  Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: points });
}

function setWidth(px: number): void {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: px });
}

afterEach(() => {
  vi.unstubAllGlobals();
  Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 0 });
});

describe('RotateOverlay', () => {
  it('renders the overlay in portrait on a touch device', () => {
    setWidth(360);
    stubMatchMedia(true);
    stubTouch(5);

    render(<RotateOverlay />);
    expect(screen.getByTestId('rotate-overlay')).toBeInTheDocument();
  });

  it('hides the overlay in landscape', () => {
    setWidth(720);
    stubMatchMedia(false);
    stubTouch(5);

    render(<RotateOverlay />);
    expect(screen.queryByTestId('rotate-overlay')).toBeNull();
  });

  it('hides the overlay on non-touch devices even in portrait', () => {
    setWidth(360);
    stubMatchMedia(true);
    stubTouch(0);

    render(<RotateOverlay />);
    expect(screen.queryByTestId('rotate-overlay')).toBeNull();
  });

  it('requests a wake lock when supported', async () => {
    setWidth(360);
    stubMatchMedia(true);
    stubTouch(5);

    const request = vi.fn().mockResolvedValue({ release: vi.fn().mockResolvedValue(undefined) });
    const nav = navigator as Navigator & {
      wakeLock?: { request: (t: 'screen') => Promise<unknown> };
    };
    nav.wakeLock = { request };

    render(<RotateOverlay />);

    await Promise.resolve();
    await Promise.resolve();

    expect(request).toHaveBeenCalledWith('screen');
    delete (nav as { wakeLock?: unknown }).wakeLock;
  });
});
