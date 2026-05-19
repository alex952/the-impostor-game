import { useEffect, useState } from 'react';

export type Orientation = 'portrait' | 'landscape';

const DESKTOP_WIDTH_THRESHOLD_PX = 768;

interface ScreenOrientationLike {
  type?: string;
  addEventListener?: (type: 'change', listener: () => void) => void;
  removeEventListener?: (type: 'change', listener: () => void) => void;
}

function readScreenOrientation(): Orientation | null {
  if (typeof screen === 'undefined') return null;
  const o = (screen as Screen & { orientation?: ScreenOrientationLike }).orientation;
  if (!o?.type) return null;
  return o.type.startsWith('portrait') ? 'portrait' : 'landscape';
}

function readOrientation(): Orientation {
  if (typeof window === 'undefined') return 'landscape';
  if (window.innerWidth > DESKTOP_WIDTH_THRESHOLD_PX) return 'landscape';

  const mq = window.matchMedia?.('(orientation: portrait)');
  if (mq) return mq.matches ? 'portrait' : 'landscape';

  return readScreenOrientation() ?? 'landscape';
}

export function getOrientation(): Orientation {
  return readOrientation();
}

export function useOrientation(): Orientation {
  const [orientation, setOrientation] = useState<Orientation>(() => readOrientation());

  useEffect(() => {
    const update = (): void => setOrientation(readOrientation());

    const mq = window.matchMedia?.('(orientation: portrait)');
    mq?.addEventListener?.('change', update);

    const o = (screen as Screen & { orientation?: ScreenOrientationLike }).orientation;
    o?.addEventListener?.('change', update);

    window.addEventListener('resize', update);

    return () => {
      mq?.removeEventListener?.('change', update);
      o?.removeEventListener?.('change', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  return orientation;
}

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

interface WakeLockNavigator {
  wakeLock?: {
    request: (type: 'screen') => Promise<WakeLockSentinelLike>;
  };
}

export async function requestWakeLock(): Promise<WakeLockSentinelLike | null> {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & WakeLockNavigator;
  if (!nav.wakeLock) return null;
  try {
    return await nav.wakeLock.request('screen');
  } catch {
    return null;
  }
}
