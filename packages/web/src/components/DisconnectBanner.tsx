import { useT, type Translate } from '../i18n';
import { useGameStore } from '../state/store';
import { Button } from './Button';

type BannerTone = 'info' | 'warning' | 'danger';

interface BannerView {
  tone: BannerTone;
  message: string;
  showReload: boolean;
  testId: string;
}

const wrapperStyle: React.CSSProperties = {
  position: 'fixed',
  top: 0,
  left: 0,
  right: 0,
  minHeight: '36px',
  padding: '0 var(--space-3)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 'var(--space-2)',
  fontFamily: 'var(--font-sans)',
  fontSize: 'var(--font-size-xs)',
  color: 'var(--colour-text)',
  zIndex: 100
};

const toneBackground: Record<BannerTone, string> = {
  info: 'var(--colour-surface)',
  warning: 'var(--colour-surface)',
  danger: 'var(--colour-danger)'
};

const reloadButtonStyle: React.CSSProperties = {
  minHeight: '28px',
  padding: '0 var(--space-2)',
  fontSize: 'var(--font-size-xs)'
};

function selectView(
  connection: 'connecting' | 'open' | 'reconnecting' | 'closed',
  hasSession: boolean,
  t: Translate
): BannerView | null {
  if (connection === 'reconnecting') {
    return {
      tone: 'warning',
      message: t('common.disconnect.reconnecting'),
      showReload: false,
      testId: 'disconnect-banner-reconnecting'
    };
  }
  if (!hasSession) return null;
  if (connection === 'connecting') {
    return {
      tone: 'info',
      message: t('common.disconnect.connecting'),
      showReload: false,
      testId: 'disconnect-banner-connecting'
    };
  }
  if (connection === 'closed') {
    return {
      tone: 'danger',
      message: t('common.disconnect.closed'),
      showReload: true,
      testId: 'disconnect-banner-closed'
    };
  }
  return null;
}

function handleReload(): void {
  if (typeof window !== 'undefined') {
    window.location.reload();
  }
}

export function DisconnectBanner(): JSX.Element | null {
  const t = useT();
  const connection = useGameStore((s) => s.connection);
  const session = useGameStore((s) => s.session);
  const view = selectView(connection, session !== null, t);

  if (!view) return null;

  return (
    <div
      data-testid={view.testId}
      role="status"
      aria-live="polite"
      style={{ ...wrapperStyle, background: toneBackground[view.tone] }}
    >
      <span>{view.message}</span>
      {view.showReload && (
        <Button onClick={handleReload} style={reloadButtonStyle}>
          {t('common.reload')}
        </Button>
      )}
    </div>
  );
}
