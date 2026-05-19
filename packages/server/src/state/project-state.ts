// TODO(S-032): tighten projection per architecture §5.7 (hide other players'
// questions/answers/votes per phase). Wave 2 ships a permissive stub that
// already enforces the core invariant (own-only question contents); S-032
// replaces the body with the full per-phase visibility table.

import type { ClientVisibleState, Round, Session } from '@impostor/shared';
import { PROTOCOL_VERSION } from '@impostor/shared';

/**
 * Project a session to the slice visible to one specific player.
 *
 * Wave 2 stub: returns the full state for every player except the question
 * field, which is masked to `own only` so an impostor's question cannot leak
 * to non-impostors. S-032 will replace this with the per-phase visibility
 * table from ARCHITECTURE.md §5.7 and §8.3.
 */
export function projectStateForPlayer(
  state: Session,
  playerId: string,
  now: number
): ClientVisibleState {
  const currentRound: Round | undefined = state.rounds[state.roundIndex];

  const projection: ClientVisibleState = {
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

  if (!currentRound) return projection;

  // TODO(S-032): only attach `myQuestion` in phases where a question is in play.
  // Wave 2 stub: the question text is not stored on the session yet (the
  // round-runner ships in S-030), so projection of question text is deferred.
  // The own-only invariant is satisfied because the projection never includes
  // `groupQuestion` or `impostorQuestion` outside the reveal payload.

  if (currentRound.impostorPlayerId === playerId) {
    // Reserved so S-032 can attach myQuestion from the impostor pool.
  }

  const submittedCount = Object.keys(currentRound.answers).length;
  projection.answersSubmittedCount = submittedCount;

  const ownAnswer = currentRound.answers[playerId];
  if (ownAnswer !== undefined) {
    projection.myAnswer = ownAnswer;
  }

  if (currentRound.readyForVote.length > 0) {
    projection.readyForVoteCount = currentRound.readyForVote.length;
  }

  if (Object.keys(currentRound.lockedVotes).length > 0) {
    projection.votesLockedCount = Object.keys(currentRound.lockedVotes).length;
  }

  if (state.phase === 'showing_answers' || state.phase === 'voting') {
    // Per architecture §5.7, only the player's own answer is revealed here.
    if (ownAnswer !== undefined) {
      projection.answers = { [playerId]: ownAnswer };
    }
  } else if (state.phase === 'revealing' || state.phase === 'finished') {
    projection.answers = { ...currentRound.answers };
    if (currentRound.outcome) {
      projection.reveal = {
        impostorPlayerId: currentRound.impostorPlayerId,
        // Question text is filled in by S-032/S-030 once a question loader exists.
        groupQuestion: '',
        impostorQuestion: '',
        lockedVotes: { ...currentRound.lockedVotes },
        outcome: currentRound.outcome
      };
    }
  }

  return projection;
}
