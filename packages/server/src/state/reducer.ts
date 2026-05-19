import type { Round, Session } from '@impostor/shared';
import { MAX_PLAYERS, MIN_PLAYERS, TOTAL_ROUNDS } from '@impostor/shared';
import type { Action } from './actions.js';

/**
 * Pure state transition. Returns the same `state` reference unchanged when the
 * action is illegal for the current phase or violates an invariant; handlers
 * use referential equality to detect rejection without thrown exceptions.
 *
 * Never mutates `state`. The reducer does not pick impostors, question pairs
 * or outcomes; the round-runner and scoring modules feed those in via action
 * payloads (see ARCHITECTURE.md §5.9).
 */
export function applyAction(state: Session, action: Action, now: number): Session {
  switch (action.type) {
    case 'PLAYER_JOIN':
      return reducePlayerJoin(state, action.player, now);
    case 'PLAYER_LEAVE':
      return reducePlayerLeave(state, action.playerId, now);
    case 'PLAYER_CONNECT':
      return reducePlayerConnection(state, action.playerId, true, now);
    case 'PLAYER_DISCONNECT':
      return reducePlayerConnection(state, action.playerId, false, now);
    case 'START_GAME':
      return reduceStartGame(state, now);
    case 'BEGIN_ROUND':
      return reduceBeginRound(state, action, now);
    case 'SUBMIT_ANSWER':
      return reduceSubmitAnswer(state, action.playerId, action.answer, now);
    case 'BEGIN_SHOWING_ANSWERS':
      return reduceBeginShowingAnswers(state, now);
    case 'PLAYER_READY':
      return reducePlayerReady(state, action.playerId, now);
    case 'BEGIN_VOTING':
      return reduceBeginVoting(state, now);
    case 'VOTE_TENTATIVE':
      return reduceVoteTentative(state, action.playerId, action.suspectId, now);
    case 'VOTE_LOCKED':
      return reduceVoteLocked(state, action.playerId, action.suspectId, now);
    case 'REVEAL_ROUND':
      return reduceRevealRound(state, action, now);
    case 'NEXT_ROUND':
      return reduceNextRound(state, now);
    case 'END_GAME':
      return reduceEndGame(state, now);
    case 'CANCEL':
      return reduceCancel(state, now);
  }
}

function reducePlayerJoin(
  state: Session,
  player: Session['players'][number],
  now: number
): Session {
  if (state.phase !== 'lobby') return state;
  if (state.players.length >= MAX_PLAYERS) return state;
  if (state.players.some((p) => p.id === player.id)) return state;
  if (state.players.some((p) => p.name === player.name)) return state;
  return {
    ...state,
    players: [...state.players, player],
    scores: { ...state.scores, [player.id]: state.scores[player.id] ?? 0 },
    lastActivityAt: now
  };
}

function reducePlayerLeave(state: Session, playerId: string, now: number): Session {
  const idx = state.players.findIndex((p) => p.id === playerId);
  if (idx === -1) return state;
  if (state.phase === 'cancelled' || state.phase === 'finished') return state;

  const players = state.players.filter((p) => p.id !== playerId);

  let hostPlayerId = state.hostPlayerId;
  if (playerId === state.hostPlayerId) {
    if (players.length === 0) {
      return { ...state, players, phase: 'cancelled', lastActivityAt: now };
    }
    const next = players[0];
    if (!next) return state;
    hostPlayerId = next.id;
  }

  return {
    ...state,
    players,
    hostPlayerId,
    lastActivityAt: now
  };
}

function reducePlayerConnection(
  state: Session,
  playerId: string,
  connected: boolean,
  now: number
): Session {
  const idx = state.players.findIndex((p) => p.id === playerId);
  if (idx === -1) return state;
  const player = state.players[idx];
  if (!player || player.connected === connected) return state;
  const nextPlayers = state.players.slice();
  nextPlayers[idx] = { ...player, connected };
  return { ...state, players: nextPlayers, lastActivityAt: now };
}

function reduceStartGame(state: Session, now: number): Session {
  if (state.phase !== 'lobby') return state;
  if (state.players.length < MIN_PLAYERS) return state;
  return { ...state, lastActivityAt: now };
}

function reduceBeginRound(
  state: Session,
  action: Extract<Action, { type: 'BEGIN_ROUND' }>,
  now: number
): Session {
  const validPhase = state.phase === 'lobby' || state.phase === 'revealing';
  if (!validPhase) return state;
  if (action.index < 0 || action.index >= TOTAL_ROUNDS) return state;
  if (action.index !== state.rounds.length) return state;
  if (!state.players.some((p) => p.id === action.impostorPlayerId)) return state;

  const usedGroup = new Set(state.rounds.map((r) => r.groupQuestionId));
  const usedImpostor = new Set(state.rounds.map((r) => r.impostorQuestionId));
  if (usedGroup.has(action.groupQuestionId)) return state;
  if (usedImpostor.has(action.impostorQuestionId)) return state;

  const round: Round = {
    index: action.index,
    category: action.category,
    groupQuestionId: action.groupQuestionId,
    impostorQuestionId: action.impostorQuestionId,
    impostorPlayerId: action.impostorPlayerId,
    answers: {},
    readyForVote: [],
    votes: {},
    lockedVotes: {},
    startedAt: now
  };

  return {
    ...state,
    phase: 'answering',
    roundIndex: action.index,
    rounds: [...state.rounds, round],
    lastActivityAt: now
  };
}

function reduceSubmitAnswer(
  state: Session,
  playerId: string,
  answer: string,
  now: number
): Session {
  if (state.phase !== 'answering') return state;
  if (!state.players.some((p) => p.id === playerId)) return state;
  const round = currentRound(state);
  if (!round) return state;
  if (Object.prototype.hasOwnProperty.call(round.answers, playerId)) return state;

  const updatedRound: Round = {
    ...round,
    answers: { ...round.answers, [playerId]: answer }
  };
  return withCurrentRound(state, updatedRound, now);
}

function reduceBeginShowingAnswers(state: Session, now: number): Session {
  if (state.phase !== 'answering') return state;
  return { ...state, phase: 'showing_answers', lastActivityAt: now };
}

function reducePlayerReady(state: Session, playerId: string, now: number): Session {
  if (state.phase !== 'showing_answers') return state;
  if (!state.players.some((p) => p.id === playerId)) return state;
  const round = currentRound(state);
  if (!round) return state;
  if (round.readyForVote.includes(playerId)) return state;

  const updatedRound: Round = {
    ...round,
    readyForVote: [...round.readyForVote, playerId]
  };
  return withCurrentRound(state, updatedRound, now);
}

function reduceBeginVoting(state: Session, now: number): Session {
  if (state.phase !== 'showing_answers') return state;
  return { ...state, phase: 'voting', lastActivityAt: now };
}

function reduceVoteTentative(
  state: Session,
  playerId: string,
  suspectId: string | null,
  now: number
): Session {
  if (state.phase !== 'voting') return state;
  if (!state.players.some((p) => p.id === playerId)) return state;
  if (suspectId !== null && !state.players.some((p) => p.id === suspectId)) return state;
  if (suspectId === playerId) return state;
  const round = currentRound(state);
  if (!round) return state;
  if (Object.prototype.hasOwnProperty.call(round.lockedVotes, playerId)) return state;

  const updatedRound: Round = {
    ...round,
    votes: { ...round.votes, [playerId]: suspectId }
  };
  return withCurrentRound(state, updatedRound, now);
}

function reduceVoteLocked(
  state: Session,
  playerId: string,
  suspectId: string | null,
  now: number
): Session {
  if (state.phase !== 'voting') return state;
  if (!state.players.some((p) => p.id === playerId)) return state;
  if (suspectId !== null && !state.players.some((p) => p.id === suspectId)) return state;
  if (suspectId === playerId) return state;
  const round = currentRound(state);
  if (!round) return state;
  if (Object.prototype.hasOwnProperty.call(round.lockedVotes, playerId)) return state;

  const updatedRound: Round = {
    ...round,
    votes: { ...round.votes, [playerId]: suspectId },
    lockedVotes: { ...round.lockedVotes, [playerId]: suspectId }
  };
  return withCurrentRound(state, updatedRound, now);
}

function reduceRevealRound(
  state: Session,
  action: Extract<Action, { type: 'REVEAL_ROUND' }>,
  now: number
): Session {
  if (state.phase !== 'voting') return state;
  const round = currentRound(state);
  if (!round) return state;
  if (round.outcome) return state;

  const updatedRound: Round = { ...round, outcome: action.outcome };
  const scores = { ...state.scores };
  for (const [playerId, delta] of Object.entries(action.outcome.scoreDelta)) {
    scores[playerId] = (scores[playerId] ?? 0) + delta;
  }

  return {
    ...state,
    phase: 'revealing',
    rounds: replaceCurrentRound(state.rounds, updatedRound),
    scores,
    lastActivityAt: now
  };
}

function reduceNextRound(state: Session, now: number): Session {
  if (state.phase !== 'revealing') return state;
  if (state.roundIndex >= TOTAL_ROUNDS - 1) return state;
  return { ...state, lastActivityAt: now };
}

function reduceEndGame(state: Session, now: number): Session {
  if (state.phase !== 'revealing') return state;
  if (state.roundIndex !== TOTAL_ROUNDS - 1) return state;
  return { ...state, phase: 'finished', lastActivityAt: now };
}

function reduceCancel(state: Session, now: number): Session {
  if (state.phase === 'cancelled') return state;
  return { ...state, phase: 'cancelled', lastActivityAt: now };
}

function currentRound(state: Session): Round | undefined {
  return state.rounds[state.roundIndex];
}

function withCurrentRound(state: Session, round: Round, now: number): Session {
  return {
    ...state,
    rounds: replaceCurrentRound(state.rounds, round),
    lastActivityAt: now
  };
}

function replaceCurrentRound(rounds: Round[], round: Round): Round[] {
  return rounds.map((r) => (r.index === round.index ? round : r));
}
