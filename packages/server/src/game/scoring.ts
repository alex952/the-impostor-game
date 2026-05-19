/**
 * Round scoring. Pure functions only.
 *
 * `computeRoundOutcome` reads a `Round` and the session player list and decides
 * the winner and per-player score delta. `applyOutcomeToSession` is a thin
 * wrapper that funnels the outcome through the reducer's `REVEAL_ROUND` action.
 *
 * Rules (PRD §4.7, FR-051 to FR-055):
 *   - The group wins when the impostor receives a strict plurality of locked
 *     votes (more locked votes than any other single suspect). Ties at the top
 *     are an impostor win, even when the impostor is one of the tied players.
 *   - Group win awards 1 point to every non-impostor who locked a non-abstain
 *     vote. Abstainers and players who did not lock score 0. The impostor
 *     scores 0.
 *   - Impostor win awards 1 point to the impostor and 0 to everyone else.
 */

import type { Player, Round, RoundOutcome, Session } from '@impostor/shared';
import { applyAction } from '../state/reducer.js';

export function computeRoundOutcome(round: Round, players: readonly Player[]): RoundOutcome {
  const impostorId = round.impostorPlayerId;

  const counts = new Map<string, number>();
  for (const suspectId of Object.values(round.lockedVotes)) {
    if (suspectId === null) continue;
    counts.set(suspectId, (counts.get(suspectId) ?? 0) + 1);
  }

  const impostorVotes = counts.get(impostorId) ?? 0;
  let strictPlurality = impostorVotes > 0;
  for (const [suspectId, votes] of counts) {
    if (suspectId === impostorId) continue;
    if (votes >= impostorVotes) {
      strictPlurality = false;
      break;
    }
  }

  const winner: RoundOutcome['winner'] = strictPlurality ? 'group' : 'impostor';

  const scoreDelta: Record<string, number> = {};
  for (const player of players) {
    scoreDelta[player.id] = 0;
  }

  if (winner === 'impostor') {
    scoreDelta[impostorId] = 1;
  } else {
    for (const [voterId, suspectId] of Object.entries(round.lockedVotes)) {
      if (suspectId === null) continue;
      if (voterId === impostorId) continue;
      if (!(voterId in scoreDelta)) continue;
      scoreDelta[voterId] = 1;
    }
  }

  return { winner, scoreDelta };
}

export function applyOutcomeToSession(session: Session, outcome: RoundOutcome): Session {
  return applyAction(session, { type: 'REVEAL_ROUND', outcome }, session.lastActivityAt);
}
