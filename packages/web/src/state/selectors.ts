import type {
  ClientVisibleState,
  FinalStanding,
  GamePhase,
  Player,
  RoundReveal
} from '@impostor/shared';
import type { GameState } from './store';

export const selectPhase = (s: GameState): GamePhase | null => s.lastServerState?.phase ?? null;

export const selectPlayers = (s: GameState): Player[] => s.lastServerState?.players ?? [];

export const selectMyPlayer = (s: GameState): Player | null => {
  const state = s.lastServerState;
  if (!state) return null;
  return state.players.find((p) => p.id === state.selfId) ?? null;
};

export const selectScores = (s: GameState): Record<string, number> =>
  s.lastServerState?.scores ?? {};

export const selectMyQuestion = (s: GameState): string | null =>
  s.lastServerState?.myQuestion ?? null;

export const selectMyAnswer = (s: GameState): string | null => s.lastServerState?.myAnswer ?? null;

export const selectAllAnswers = (s: GameState): Record<string, string> =>
  s.lastServerState?.answers ?? {};

export const selectReveal = (s: GameState): RoundReveal | null => s.lastServerState?.reveal ?? null;

export const selectFinalStandings = (s: GameState): FinalStanding[] =>
  s.lastServerState?.finalStandings ?? [];

export const selectCountdownEndsAt = (s: GameState): number | null =>
  s.lastServerState?.countdownEndsAt ?? null;

export const selectServerState = (s: GameState): ClientVisibleState | null => s.lastServerState;
