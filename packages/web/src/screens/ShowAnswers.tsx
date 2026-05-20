import { useState } from 'react';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Heading } from '../components/Heading';
import { useT } from '../i18n';
import { useGameStore } from '../state/store';
import {
  selectMyAnswer,
  selectMyQuestion,
  selectPlayers,
  selectServerState
} from '../state/selectors';

export interface ShowAnswersProps {
  onReady?: () => void;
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
  maxWidth: '1000px',
  gap: 'var(--space-4)',
  padding: 'var(--space-4)'
};

const answerRegionStyle: React.CSSProperties = {
  flex: '2 1 auto',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  textAlign: 'center',
  padding: 'var(--space-3)',
  minHeight: '40vh'
};

const answerTextStyle: React.CSSProperties = {
  fontSize: 'var(--font-size-lg)',
  fontWeight: 700,
  lineHeight: 1.15,
  margin: 0,
  wordBreak: 'break-word'
};

const questionCaptionStyle: React.CSSProperties = {
  fontSize: 'var(--font-size-sm)',
  color: 'var(--colour-text-muted)',
  margin: 0
};

const footerStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 'var(--space-3)',
  flexWrap: 'wrap'
};

const readyIndicatorStyle: React.CSSProperties = {
  fontSize: 'var(--font-size-sm)',
  color: 'var(--colour-text-muted)',
  margin: 0
};

export function ShowAnswersScreen({ onReady }: ShowAnswersProps = {}): JSX.Element {
  const t = useT();
  const state = useGameStore(selectServerState);
  const myQuestion = useGameStore(selectMyQuestion);
  const myAnswer = useGameStore(selectMyAnswer);
  const players = useGameStore(selectPlayers);

  const [hasSignalled, setHasSignalled] = useState(false);

  const readyCount = state?.readyForVoteCount ?? 0;
  const totalPlayers = players.length;

  const handleReady = (): void => {
    if (hasSignalled) return;
    setHasSignalled(true);
    onReady?.();
  };

  return (
    <div data-testid="screen-show-answers" style={rootStyle}>
      <Card style={cardStyle}>
        <Heading level={2}>{t('show.title')}</Heading>
        <p data-testid="show-answers-question" style={questionCaptionStyle}>
          {myQuestion ?? ''}
        </p>
        <div style={answerRegionStyle}>
          <p data-testid="show-answers-answer" style={answerTextStyle}>
            {myAnswer ?? ''}
          </p>
        </div>
        <div style={footerStyle}>
          <p data-testid="show-answers-ready-indicator" style={readyIndicatorStyle}>
            {t('show.ready_count', { ready: readyCount, total: totalPlayers })}
          </p>
          <Button
            onClick={handleReady}
            disabled={hasSignalled}
            data-testid="show-answers-ready-button"
          >
            {hasSignalled ? t('show.waiting_others') : t('show.ready')}
          </Button>
        </div>
      </Card>
    </div>
  );
}
