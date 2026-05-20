import type {
  ClientVisibleState,
  FinalStanding,
  Locale,
  QuestionTranslation,
  Round,
  RoundReveal,
  Session
} from '@impostor/shared';
import { PROTOCOL_VERSION } from '@impostor/shared';

/**
 * Resolves localised question text by id. Supplied at projection time so the
 * pure projector can attach the player's own question text and the reveal
 * payload's full question text without reaching for module state. The
 * projector hands the session's `language` to the resolver so each player
 * sees text in the language the host chose at session creation.
 *
 * Question text is intentionally optional. When absent, `myQuestion` is omitted
 * and the reveal payload uses empty strings for the question text. This keeps
 * the projector usable from call sites that don't yet have a loader wired in.
 */
export interface QuestionResolver {
  getTexts(id: string, locale: Locale): QuestionTranslation | undefined;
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
    language: state.language,
    enabledCategories: state.enabledCategories,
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
  const myQuestion = resolveMyQuestion(round, isImpostor, state.language, questions);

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
      reveal: buildReveal(round, state.language, questions)
    };
  }

  if (state.phase === 'finished') {
    const ownAnswer = round.answers[playerId];
    return {
      ...base,
      ...(ownAnswer !== undefined ? { myAnswer: ownAnswer } : {}),
      answers: { ...round.answers },
      reveal: buildReveal(round, state.language, questions),
      finalStandings: buildFinalStandings(state)
    };
  }

  return base;
}

function resolveMyQuestion(
  round: Round,
  isImpostor: boolean,
  locale: Locale,
  questions?: QuestionResolver
): string | undefined {
  if (!questions) return undefined;
  const id = isImpostor ? round.impostorQuestionId : round.groupQuestionId;
  const texts = questions.getTexts(id, locale);
  if (!texts) return undefined;
  return isImpostor ? texts.impostor_question : texts.group_question;
}

function buildReveal(
  round: Round,
  locale: Locale,
  questions?: QuestionResolver
): RoundReveal | undefined {
  if (!round.outcome) return undefined;
  const groupTexts = questions?.getTexts(round.groupQuestionId, locale);
  const impostorTexts = questions?.getTexts(round.impostorQuestionId, locale);
  return {
    impostorPlayerId: round.impostorPlayerId,
    groupQuestion: groupTexts?.group_question ?? '',
    impostorQuestion: impostorTexts?.impostor_question ?? '',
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
