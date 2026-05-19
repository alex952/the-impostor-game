import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { getOrientation, requestWakeLock, useOrientation } from './orientation';

type MediaQueryListener = (e: MediaQueryListEvent) => void;

interface FakeMediaQueryList {
  matches: boolean;
  media: string;
  addEventListener: (type: string, listener: MediaQueryListener) => void;
  removeEventListener: (type: string, listener: MediaQueryListener) => void;
  dispatchChange: (matches: boolean) => void;
}

function fakeMatchMedia(initial: boolean): {
  mq: FakeMediaQueryList;
  factory: (query: string) => FakeMediaQueryList;
} {
  const listeners: MediaQueryListener[] = [];
  const mq: FakeMediaQueryList = {
    matches: initial,
    media: '(orientation: portrait)',
    addEventListener: (_type, listener) => {
      listeners.push(listener);
    },
    removeEventListener: (_type, listener) => {
      const idx = listeners.indexOf(listener);
      if (idx >= 0) listeners.splice(idx, 1);
    },
    dispatchChange: (matches) => {
      mq.matches = matches;
      for (const l of [...listeners]) l({ matches } as MediaQueryListEvent);
    }
  };
  return { mq, factory: () => mq };
}

function setWidth(px: number): void {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: px });
}

function installMatchMedia(factory: (q: string) => FakeMediaQueryList): void {
  vi.stubGlobal('matchMedia', factory);
  window.matchMedia = factory as unknown as typeof window.matchMedia;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('orientation', () => {
  it('reports landscape on a wide viewport regardless of media query', () => {
    setWidth(1280);
    const { factory } = fakeMatchMedia(true);
    installMatchMedia(factory);

    expect(getOrientation()).toBe('landscape');
  });

  it('reports portrait when media query matches and viewport is narrow', () => {
    setWidth(360);
    const { factory } = fakeMatchMedia(true);
    installMatchMedia(factory);

    expect(getOrientation()).toBe('portrait');
  });

  it('reports landscape when media query does not match', () => {
    setWidth(360);
    const { factory } = fakeMatchMedia(false);
    installMatchMedia(factory);

    expect(getOrientation()).toBe('landscape');
  });

  it('useOrientation reacts to media query changes', () => {
    setWidth(360);
    const { mq, factory } = fakeMatchMedia(true);
    installMatchMedia(factory);

    const { result } = renderHook(() => useOrientation());
    expect(result.current).toBe('portrait');

    act(() => {
      mq.dispatchChange(false);
    });

    expect(result.current).toBe('landscape');
  });

  it('requestWakeLock resolves null when unsupported', async () => {
    const sentinel = await requestWakeLock();
    expect(sentinel).toBeNull();
  });

  it('requestWakeLock calls navigator.wakeLock.request when present', async () => {
    const release = vi.fn().mockResolvedValue(undefined);
    const request = vi.fn().mockResolvedValue({ release });
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<unknown> };
    };
    nav.wakeLock = { request };

    const sentinel = await requestWakeLock();
    expect(request).toHaveBeenCalledWith('screen');
    expect(sentinel).not.toBeNull();

    delete (nav as { wakeLock?: unknown }).wakeLock;
  });
});
