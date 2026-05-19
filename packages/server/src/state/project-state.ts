import type {
  ClientVisibleState,
  FinalStanding,
  QuestionPair,
  Round,
  RoundReveal,
  Session
} from '@impostor/shared';
import { PROTOCOL_VERSION } from '@impostor/shared';

/**
 * Resolves a question pair by its id. Supplied at projection time so the pure
 * projector can attach the player's own question text and the reveal payload's
 * full question text without reaching for module state. A plain object or a
 * `Map` both satisfy the shape; the broadcaster (or tests) decide which to use.
 *
 * Question text is intentionally optional. When absent, `myQuestion` is omitted
 * and the reveal payload uses empty strings for the question text. This keeps
 * the projector usable from call sites that don't yet have a loader wired in.
 */
export interface QuestionResolver {
  getPair(id: string): QuestionPair | undefined;
}

/**
 * Project a session to the slice visible to one specific player.
 *
 * Pure: no side effects, no clock reads, no global state. Implements the
 * per-phase visibility table in ARCHITECTURE.md §8.3 with one deliberate
 * deviation: during `showing_answers` every player's answer is exposed
 * (the "hold up your phone" reveal pattern carries the answers into voting
 * so they remain visible there too). The impostor's projection in
 * `showing_answers` is structurally identical to a non-impostor's so nothing
 * in the snapshot can fingerprint the impostor before the reveal phase.
 */
export function projectStateForPlayer(
  state: Session,
  playerId: string,
  now: number,
  questions?: QuestionResolver
): ClientVisibleState {
  const base: ClientVisibleState = {
    protocol: PROTOCOL_VERSION,
    code: state.code,
    phase: state.phase,
    hostPlayerId: state.hostPlayerId,
    players: state.players,
    selfId: playerId,
    roundIndex: state.roundIndex,
    scores: state.scores,
    serverTime: now
  };

  if (state.phase === 'lobby') {
    return { ...base, scores: zeroScores(state.scores) };
  }

  if (state.phase === 'cancelled') {
    return base;
  }

  const round: Round | undefined = state.rounds[state.roundIndex];
  if (!round) return base;

  const isImpostor = round.impostorPlayerId === playerId;
  const myQuestion = resolveMyQuestion(round, isImpostor, questions);

  if (state.phase === 'answering') {
    const ownAnswer = round.answers[playerId];
    return {
      ...base,
      ...(myQuestion !== undefined ? { myQuestion } : {}),
      ...(ownAnswer !== undefined ? { myAnswer: ownAnswer } : {}),
      answersSubmittedCount: Object.keys(round.answers).length
    };
  }

  if (state.phase === 'showing_answers') {
    const ownAnswer = round.answers[playerId];
    return {
      ...base,
      ...(myQuestion !== undefined ? { myQuestion } : {}),
      ...(ownAnswer !== undefined ? { myAnswer: ownAnswer } : {}),
      answers: { ...round.answers },
      readyForVoteCount: round.readyForVote.length
    };
  }

  if (state.phase === 'voting') {
    const ownAnswer = round.answers[playerId];
    return {
      ...base,
      ...(myQuestion !== undefined ? { myQuestion } : {}),
      ...(ownAnswer !== undefined ? { myAnswer: ownAnswer } : {}),
      answers: { ...round.answers },
      votesLockedCount: Object.keys(round.lockedVotes).length
    };
  }

  if (state.phase === 'revealing') {
    const ownAnswer = round.answers[playerId];
    return {
      ...base,
      ...(ownAnswer !== undefined ? { myAnswer: ownAnswer } : {}),
      answers: { ...round.answers },
      reveal: buildReveal(round, questions)
    };
  }

  if (state.phase === 'finished') {
    const ownAnswer = round.answers[playerId];
    return {
      ...base,
      ...(ownAnswer !== undefined ? { myAnswer: ownAnswer } : {}),
      answers: { ...round.answers },
      reveal: buildReveal(round, questions),
      finalStandings: buildFinalStandings(state)
    };
  }

  return base;
}

function resolveMyQuestion(
  round: Round,
  isImpostor: boolean,
  questions?: QuestionResolver
): string | undefined {
  if (!questions) return undefined;
  const id = isImpostor ? round.impostorQuestionId : round.groupQuestionId;
  const pair = questions.getPair(id);
  if (!pair) return undefined;
  return isImpostor ? pair.impostor_question : pair.group_question;
}

function buildReveal(round: Round, questions?: QuestionResolver): RoundReveal | undefined {
  if (!round.outcome) return undefined;
  const groupPair = questions?.getPair(round.groupQuestionId);
  const impostorPair = questions?.getPair(round.impostorQuestionId);
  return {
    impostorPlayerId: round.impostorPlayerId,
    groupQuestion: groupPair?.group_question ?? '',
    impostorQuestion: impostorPair?.impostor_question ?? '',
    lockedVotes: { ...round.lockedVotes },
    outcome: round.outcome
  };
}

function buildFinalStandings(state: Session): FinalStanding[] {
  return state.players
    .map((p) => ({ playerId: p.id, score: state.scores[p.id] ?? 0 }))
    .sort((a, b) => b.score - a.score);
}

function zeroScores(scores: Record<string, number>): Record<string, number> {
  const zeroed: Record<string, number> = {};
  for (const id of Object.keys(scores)) zeroed[id] = 0;
  return zeroed;
}
