import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Heading } from '../components/Heading';
import { useT, type Translate } from '../i18n';
import { useGameStore } from '../state/store';
import { selectPhase } from '../state/selectors';

interface SessionEndedProps {
  onLeave?: () => void;
}

const rootStyle: React.CSSProperties = {
  minHeight: '100vh',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 'var(--space-4)',
  background: 'var(--colour-background)',
  color: 'var(--colour-text)'
};

const cardStyle: React.CSSProperties = {
  width: '100%',
  maxWidth: '720px',
  gap: 'var(--space-4)',
  padding: 'var(--space-4)',
  alignItems: 'center',
  textAlign: 'center'
};

const bodyStyle: React.CSSProperties = {
  fontSize: 'var(--font-size-md)',
  color: 'var(--colour-text-muted)',
  margin: 0
};

const buttonStyle: React.CSSProperties = {
  minWidth: '260px',
  minHeight: '72px',
  fontSize: 'var(--font-size-md)',
  padding: 'var(--space-3) var(--space-4)'
};

function messageFor(reason: string | null, t: Translate): string {
  switch (reason) {
    case 'expired':
      return t('sessionended.expired');
    case 'host_cancelled':
      return t('sessionended.host_cancelled');
    case 'error':
      return t('sessionended.error');
    default:
      return t('sessionended.generic');
  }
}

export function SessionEndedScreen({ onLeave }: SessionEndedProps = {}): JSX.Element {
  const t = useT();
  const sessionEnded = useGameStore((s) => s.sessionEnded);
  const phase = useGameStore(selectPhase);

  const reason = sessionEnded?.reason ?? null;
  const message =
    reason !== null || phase === 'cancelled' ? messageFor(reason, t) : t('sessionended.generic');

  const handleLeave = (): void => {
    onLeave?.();
  };

  return (
    <div data-testid="screen-session-ended" style={rootStyle}>
      <Card style={cardStyle}>
        <Heading level={1}>{t('sessionended.title')}</Heading>
        <p data-testid="session-ended-message" style={bodyStyle}>
          {message}
        </p>
        <Button
          variant="primary"
          onClick={handleLeave}
          style={buttonStyle}
          data-testid="session-ended-leave-button"
        >
          {t('sessionended.back')}
        </Button>
      </Card>
    </div>
  );
}

export type { SessionEndedProps };
