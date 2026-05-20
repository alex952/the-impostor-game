import { useEffect, useMemo, useState } from 'react';
import { INTER_ROUND_PAUSE_MS, REVEAL_COUNTDOWN_MS } from '@impostor/shared';
import type { Player, RoundReveal } from '@impostor/shared';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Countdown } from '../components/Countdown';
import { Heading } from '../components/Heading';
import { Scoreboard } from '../components/Scoreboard';
import { useT, type Translate } from '../i18n';
import { useGameStore } from '../state/store';
import {
  selectCountdownEndsAt,
  selectPlayers,
  selectReveal,
  selectScores,
  selectServerState
} from '../state/selectors';

interface RevealProps {
  onSkip?: () => void;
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
  maxWidth: '960px',
  gap: 'var(--space-4)',
  padding: 'var(--space-4)'
};

const countdownStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 'var(--space-3)',
  padding: 'var(--space-4)'
};

const countdownNumberStyle: React.CSSProperties = {
  fontSize: 'calc(var(--font-size-xl) * 2)',
  fontWeight: 800,
  lineHeight: 1,
  fontVariantNumeric: 'tabular-nums'
};

const headerRowStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 'var(--space-3)',
  flexWrap: 'wrap'
};

const bodyRowStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'row',
  gap: 'var(--space-4)',
  flexWrap: 'wrap',
  alignItems: 'stretch'
};

const questionsColumnStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'row',
  gap: 'var(--space-3)',
  flex: '1 1 320px',
  minWidth: '280px'
};

const questionBlockStyle: React.CSSProperties = {
  flex: '1 1 0',
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-2)',
  padding: 'var(--space-3)',
  background: 'var(--colour-background)',
  borderRadius: 'var(--radius-md)'
};

const questionLabelStyle: React.CSSProperties = {
  fontSize: 'var(--font-size-xs)',
  color: 'var(--colour-text-muted)',
  textTransform: 'uppercase',
  letterSpacing: '0.05em'
};

const questionTextStyle: React.CSSProperties = {
  fontSize: 'var(--font-size-md)',
  fontWeight: 600,
  margin: 0
};

const scoreboardColumnStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-2)',
  flex: '1 1 240px',
  minWidth: '220px'
};

const impostorNameStyle: React.CSSProperties = {
  fontSize: 'var(--font-size-xl)',
  fontWeight: 800,
  margin: 0,
  textAlign: 'center'
};

const outcomeStyle: React.CSSProperties = {
  fontSize: 'var(--font-size-lg)',
  fontWeight: 700,
  margin: 0,
  textAlign: 'center',
  color: 'var(--colour-accent)'
};

const footerRowStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 'var(--space-3)',
  flexWrap: 'wrap'
};

const hintStyle: React.CSSProperties = {
  color: 'var(--colour-text-muted)',
  fontStyle: 'italic',
  margin: 0
};

function useLocalCountdown(durationMs: number): number {
  const [remaining, setRemaining] = useState<number>(() => Math.ceil(durationMs / 1000));
  useEffect(() => {
    setRemaining(Math.ceil(durationMs / 1000));
    const deadline = Date.now() + durationMs;
    const tick = (): void => {
      const diff = deadline - Date.now();
      setRemaining(diff <= 0 ? 0 : Math.ceil(diff / 1000));
    };
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [durationMs]);
  return remaining;
}

function getImpostorName(players: Player[], impostorPlayerId: string, t: Translate): string {
  return players.find((p) => p.id === impostorPlayerId)?.name ?? t('reveal.unknown_player');
}

function outcomeMessage(reveal: RoundReveal, impostorName: string, t: Translate): string {
  if (reveal.outcome.winner === 'group') return t('reveal.group_wins');
  return t('reveal.impostor_wins', { name: impostorName });
}

export function RevealScreen({ onSkip }: RevealProps = {}): JSX.Element {
  const t = useT();
  const state = useGameStore(selectServerState);
  const reveal = useGameStore(selectReveal);
  const players = useGameStore(selectPlayers);
  const scores = useGameStore(selectScores);
  const countdownEndsAt = useGameStore(selectCountdownEndsAt);

  const localCountdownSeconds = useLocalCountdown(REVEAL_COUNTDOWN_MS);
  const serverCountdownActive =
    countdownEndsAt !== null && countdownEndsAt !== undefined && countdownEndsAt > Date.now();
  const showCountdown = serverCountdownActive || localCountdownSeconds > 0;

  const selfId = state?.selfId ?? '';
  const hostPlayerId = state?.hostPlayerId ?? '';
  const isHost = selfId !== '' && selfId === hostPlayerId;

  const impostorName = useMemo(
    () => (reveal ? getImpostorName(players, reveal.impostorPlayerId, t) : ''),
    [players, reveal, t]
  );

  if (reveal === null) {
    return (
      <div data-testid="screen-reveal" style={rootStyle}>
        <Card style={cardStyle}>
          <Heading level={2}>{t('reveal.working')}</Heading>
        </Card>
      </div>
    );
  }

  if (showCountdown) {
    return (
      <div data-testid="screen-reveal" style={rootStyle}>
        <Card style={cardStyle}>
          <div data-testid="reveal-countdown" style={countdownStyle}>
            <Heading level={2}>{t('reveal.countdown_title')}</Heading>
            {serverCountdownActive ? (
              <Countdown endsAt={countdownEndsAt} />
            ) : (
              <span data-testid="reveal-countdown-local" style={countdownNumberStyle}>
                {localCountdownSeconds}
              </span>
            )}
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div data-testid="screen-reveal" style={rootStyle}>
      <Card style={cardStyle}>
        <div style={headerRowStyle}>
          <Heading level={1}>{t('reveal.title')}</Heading>
          <p data-testid="reveal-outcome" style={outcomeStyle}>
            {outcomeMessage(reveal, impostorName, t)}
          </p>
        </div>

        <p data-testid="reveal-impostor-name" style={impostorNameStyle}>
          {t('reveal.was_impostor', { name: impostorName })}
        </p>

        <div style={bodyRowStyle}>
          <div style={questionsColumnStyle}>
            <div data-testid="reveal-group-question" style={questionBlockStyle}>
              <span style={questionLabelStyle}>{t('reveal.group_question_label')}</span>
              <p style={questionTextStyle}>{reveal.groupQuestion}</p>
            </div>
            <div data-testid="reveal-impostor-question" style={questionBlockStyle}>
              <span style={questionLabelStyle}>{t('reveal.impostor_question_label')}</span>
              <p style={questionTextStyle}>{reveal.impostorQuestion}</p>
            </div>
          </div>

          <div style={scoreboardColumnStyle}>
            <Heading level={3}>{t('reveal.scores')}</Heading>
            <Scoreboard players={players} scores={scores} selfId={selfId} highlightLeader />
          </div>
        </div>

        <div style={footerRowStyle}>
          <p data-testid="reveal-next-round-hint" style={hintStyle}>
            {t('reveal.next_round_in', { seconds: Math.round(INTER_ROUND_PAUSE_MS / 1000) })}
          </p>
          {isHost && onSkip !== undefined ? (
            <Button variant="secondary" onClick={onSkip} data-testid="reveal-skip-button">
              {t('reveal.skip')}
            </Button>
          ) : null}
        </div>
      </Card>
    </div>
  );
}

export type { RevealProps };
