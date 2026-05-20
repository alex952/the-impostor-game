import { useEffect, useRef } from 'react';
import { useT } from '../i18n';
import { requestWakeLock, useOrientation } from '../lib/orientation';

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

const overlayStyle: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 9999,
  background: '#0f1115',
  color: '#ffffff',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 16,
  textAlign: 'center',
  padding: 24
};

const isTouchDevice = (): boolean => {
  if (typeof window === 'undefined') return false;
  if (typeof navigator !== 'undefined' && 'maxTouchPoints' in navigator) {
    return navigator.maxTouchPoints > 0;
  }
  return window.matchMedia?.('(pointer: coarse)').matches ?? false;
};

export function RotateOverlay(): JSX.Element | null {
  const t = useT();
  const orientation = useOrientation();
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const sentinel = await requestWakeLock();
      if (cancelled) {
        await sentinel?.release().catch(() => undefined);
        return;
      }
      sentinelRef.current = sentinel;
    })();

    return () => {
      cancelled = true;
      const s = sentinelRef.current;
      sentinelRef.current = null;
      if (s) void s.release().catch(() => undefined);
    };
  }, []);

  if (orientation === 'landscape') return null;
  if (!isTouchDevice()) return null;

  return (
    <div role="alert" data-testid="rotate-overlay" style={overlayStyle}>
      <svg
        aria-hidden="true"
        width="64"
        height="64"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      >
        <rect x="3" y="6" width="18" height="12" rx="2" />
        <path d="M8 3l-3 3 3 3" />
        <path d="M16 21l3-3-3-3" />
      </svg>
      <p>{t('common.rotate_message')}</p>
    </div>
  );
}
