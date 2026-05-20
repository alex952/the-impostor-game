import { useState, type ChangeEvent, type FormEvent } from 'react';
import { ANSWER_MAX_CHARS, TOTAL_ROUNDS } from '@impostor/shared';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Heading } from '../components/Heading';
import { TextInput } from '../components/TextInput';
import { useT } from '../i18n';
import { useGameStore } from '../state/store';
import {
  selectMyAnswer,
  selectMyQuestion,
  selectPlayers,
  selectServerState
} from '../state/selectors';

interface AnswerEntryProps {
  onSubmit?: (answer: string) => void;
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
  maxWidth: '900px',
  gap: 'var(--space-4)',
  padding: 'var(--space-4)'
};

const headerRowStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 'var(--space-3)',
  flexWrap: 'wrap'
};

const questionWrapperStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-2)'
};

const questionTextStyle: React.CSSProperties = {
  fontSize: '28px',
  lineHeight: 1.2,
  fontWeight: 600,
  margin: 0
};

const hiddenQuestionStyle: React.CSSProperties = {
  ...questionTextStyle,
  filter: 'blur(12px)',
  userSelect: 'none'
};

const counterRowStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'row',
  justifyContent: 'space-between',
  alignItems: 'center',
  fontSize: 'var(--font-size-xs)',
  color: 'var(--colour-text-muted)'
};

const inputStyle: React.CSSProperties = {
  fontSize: '24px',
  minHeight: '56px'
};

const formStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-2)'
};

const actionsRowStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'row',
  alignItems: 'center',
  gap: 'var(--space-3)',
  flexWrap: 'wrap'
};

const badgeStyle: React.CSSProperties = {
  background: 'var(--colour-accent)',
  color: 'var(--colour-background)',
  padding: '0 var(--space-2)',
  borderRadius: 'var(--radius-md)',
  fontSize: 'var(--font-size-xs)',
  fontWeight: 700,
  lineHeight: '32px'
};

const submittedLineStyle: React.CSSProperties = {
  color: 'var(--colour-text-muted)',
  margin: 0
};

export function AnswerEntryScreen({ onSubmit }: AnswerEntryProps = {}): JSX.Element {
  const t = useT();
  const question = useGameStore(selectMyQuestion);
  const submittedAnswer = useGameStore(selectMyAnswer);
  const state = useGameStore(selectServerState);
  const players = useGameStore(selectPlayers);

  const [draft, setDraft] = useState('');
  const [hidden, setHidden] = useState(false);

  const isSubmitted = typeof submittedAnswer === 'string' && submittedAnswer.length > 0;
  const totalPlayers = players.length;
  const submittedCount = state?.answersSubmittedCount ?? 0;
  const roundNumber = (state?.roundIndex ?? 0) + 1;

  const value = isSubmitted ? submittedAnswer : draft;
  const trimmed = value.trim();
  const canSubmit = !isSubmitted && trimmed.length > 0 && value.length <= ANSWER_MAX_CHARS;

  const handleChange = (event: ChangeEvent<HTMLInputElement>): void => {
    if (isSubmitted) return;
    const next = event.target.value.slice(0, ANSWER_MAX_CHARS);
    setDraft(next);
  };

  const handleSubmit = (event?: FormEvent<HTMLFormElement>): void => {
    event?.preventDefault();
    if (!canSubmit) return;
    onSubmit?.(trimmed);
  };

  return (
    <div data-testid="screen-answer-entry" style={rootStyle}>
      <Card style={cardStyle}>
        <div style={headerRowStyle}>
          <Heading level={1}>
            {t('answer.round', { round: roundNumber, total: TOTAL_ROUNDS })}
          </Heading>
          <Button
            variant="secondary"
            onClick={() => setHidden((prev) => !prev)}
            aria-pressed={hidden}
            data-testid="answer-entry-hide-toggle"
          >
            {hidden ? t('answer.show_question') : t('answer.hide_question')}
          </Button>
        </div>

        <div style={questionWrapperStyle}>
          <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--colour-text-muted)' }}>
            {t('answer.your_question')}
          </span>
          <p
            data-testid="answer-entry-question"
            data-hidden={hidden ? 'true' : 'false'}
            aria-hidden={hidden}
            style={hidden ? hiddenQuestionStyle : questionTextStyle}
          >
            {question ?? ''}
          </p>
        </div>

        <form style={formStyle} onSubmit={handleSubmit}>
          <TextInput
            label={t('answer.your_answer')}
            value={value}
            onChange={handleChange}
            maxLength={ANSWER_MAX_CHARS}
            readOnly={isSubmitted}
            autoFocus
            data-testid="answer-entry-input"
            style={inputStyle}
          />
          <div style={counterRowStyle}>
            <span data-testid="answer-entry-counter">
              {value.length} / {ANSWER_MAX_CHARS}
            </span>
            <span data-testid="answer-entry-submitted-count">
              {t('answer.submitted_count', { submitted: submittedCount, total: totalPlayers })}
            </span>
          </div>

          <div style={actionsRowStyle}>
            {isSubmitted ? (
              <span data-testid="answer-entry-submitted-badge" style={badgeStyle}>
                {t('answer.submitted')}
              </span>
            ) : (
              <Button type="submit" disabled={!canSubmit} data-testid="answer-entry-submit-button">
                {t('answer.submit')}
              </Button>
            )}
            {isSubmitted ? <p style={submittedLineStyle}>{t('answer.waiting_others')}</p> : null}
          </div>
        </form>
      </Card>
    </div>
  );
}
