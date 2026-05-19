import type { GamePhase } from '@impostor/shared';
import { useGameStore } from './state/store';
import { selectPhase } from './state/selectors';
import {
  AnswerEntryScreen,
  GameOverScreen,
  LobbyScreen,
  RevealScreen,
  SessionEndedScreen,
  ShowAnswersScreen,
  VoteScreen
} from './screens';

export interface PhaseCallbacks {
  joinUrl?: string;
  onStartGame?: () => void;
  onSubmitAnswer?: (answer: string) => void;
  onReadyForVote?: () => void;
  onCastVote?: (suspectId: string | null) => void;
  onLockVote?: () => void;
  onSkipReveal?: () => void;
  onRematch?: () => void;
  onLeave?: () => void;
}

function renderForPhase(phase: GamePhase, c: PhaseCallbacks): JSX.Element {
  switch (phase) {
    case 'lobby':
      return <LobbyScreen joinUrl={c.joinUrl} onStartGame={c.onStartGame} />;
    case 'answering':
      return <AnswerEntryScreen onSubmit={c.onSubmitAnswer} />;
    case 'showing_answers':
      return <ShowAnswersScreen onReady={c.onReadyForVote} />;
    case 'voting':
      return <VoteScreen onCastVote={c.onCastVote} onLockVote={c.onLockVote} />;
    case 'revealing':
      return <RevealScreen onSkip={c.onSkipReveal} />;
    case 'finished':
      return <GameOverScreen onRematch={c.onRematch} onLeave={c.onLeave} />;
    case 'cancelled':
      return <SessionEndedScreen onLeave={c.onLeave} />;
  }
}

export function PhaseRouter(props: PhaseCallbacks = {}): JSX.Element {
  const phase = useGameStore(selectPhase);
  if (phase === null) {
    return <div data-testid="screen-fallback">Waiting for the server...</div>;
  }
  return renderForPhase(phase, props);
}
