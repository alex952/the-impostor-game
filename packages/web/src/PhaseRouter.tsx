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

function renderForPhase(phase: GamePhase): JSX.Element {
  switch (phase) {
    case 'lobby':
      return <LobbyScreen />;
    case 'answering':
      return <AnswerEntryScreen />;
    case 'showing_answers':
      return <ShowAnswersScreen />;
    case 'voting':
      return <VoteScreen />;
    case 'revealing':
      return <RevealScreen />;
    case 'finished':
      return <GameOverScreen />;
    case 'cancelled':
      return <SessionEndedScreen />;
  }
}

export function PhaseRouter(): JSX.Element {
  const phase = useGameStore(selectPhase);
  if (phase === null) {
    return <div data-testid="screen-fallback">Waiting for the server...</div>;
  }
  return renderForPhase(phase);
}
