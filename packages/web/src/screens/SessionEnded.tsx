import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Heading } from '../components/Heading';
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

const GENERIC_MESSAGE = 'This session has ended.';

function messageFor(reason: string | null): string {
  switch (reason) {
    case 'expired':
      return 'This session timed out due to inactivity.';
    case 'host_cancelled':
      return 'The host ended this session.';
    case 'error':
      return 'Something went wrong. Please try again.';
    default:
      return GENERIC_MESSAGE;
  }
}

export function SessionEndedScreen({ onLeave }: SessionEndedProps = {}): JSX.Element {
  const sessionEnded = useGameStore((s) => s.sessionEnded);
  const phase = useGameStore(selectPhase);

  const reason = sessionEnded?.reason ?? null;
  const message = reason !== null || phase === 'cancelled' ? messageFor(reason) : GENERIC_MESSAGE;

  const handleLeave = (): void => {
    onLeave?.();
  };

  return (
    <div data-testid="screen-session-ended" style={rootStyle}>
      <Card style={cardStyle}>
        <Heading level={1}>Session ended</Heading>
        <p data-testid="session-ended-message" style={bodyStyle}>
          {message}
        </p>
        <Button
          variant="primary"
          onClick={handleLeave}
          style={buttonStyle}
          data-testid="session-ended-leave-button"
        >
          Back to landing
        </Button>
      </Card>
    </div>
  );
}

export type { SessionEndedProps };
