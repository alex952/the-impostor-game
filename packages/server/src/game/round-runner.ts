import type { Session } from '@impostor/shared';
import { applyAction } from '../state/reducer.js';
import type { SessionStore } from '../state/session-store.js';
import type { QuestionLoader } from '../content/question-loader.js';
import { pickRandom } from './random.js';
import type { Rng } from './random.js';

/**
 * Structural broadcaster contract. We accept either the full {@link
 * import('../ws/broadcaster.js').Broadcaster} or any object with a matching
 * `broadcast` method, which lets the WS handler hand us its bound
 * `broadcast(session)` closure without dragging in the full registry.
 */
export interface RoundBroadcaster {
  broadcast(session: Session): void;
}

/** Pluggable dependencies; `rng` and `now` are injectable for deterministic tests. */
export interface BeginRoundDeps {
  store: SessionStore;
  broadcaster: RoundBroadcaster;
  questionLoader: QuestionLoader;
  rng?: Rng;
  now?: () => number;
}

/**
 * Begins the next round of `session`.
 *
 * Picks an impostor uniformly across `session.players`, avoiding the most
 * recent impostor where possible (i.e. when there are at least two players
 * and a prior round exists). Picks a question pair from the loader that has
 * not already been used in this session. Applies `BEGIN_ROUND` via the
 * reducer, writes the resulting session back to the store, broadcasts and
 * returns the new session.
 *
 * Per ARCHITECTURE.md §5.9 the reducer never touches the RNG or the question
 * pool; those decisions are made here and passed in as the action payload.
 */
export function beginRound(session: Session, deps: BeginRoundDeps): Session {
  const rng = deps.rng ?? Math.random;
  const now = (deps.now ?? Date.now)();

  const impostorPlayerId = pickImpostor(session, rng);
  const excludeIds = collectUsedQuestionIds(session);
  const pair = deps.questionLoader.pickPair(session.enabledCategories, excludeIds, rng);

  const next = applyAction(
    session,
    {
      type: 'BEGIN_ROUND',
      index: session.rounds.length,
      category: pair.category,
      groupQuestionId: pair.groupQuestionId,
      impostorQuestionId: pair.impostorQuestionId,
      impostorPlayerId
    },
    now
  );

  if (next === session) {
    throw new Error('Round runner BEGIN_ROUND was rejected by the reducer');
  }

  deps.store.set(session.code, next);
  deps.broadcaster.broadcast(next);
  return next;
}

/**
 * Uniformly picks an impostor from `session.players`, excluding the most
 * recent impostor when doing so still leaves a non-empty candidate set.
 */
function pickImpostor(session: Session, rng: Rng): string {
  if (session.players.length === 0) {
    throw new Error('Cannot pick an impostor from an empty player roster');
  }

  const lastRound = session.rounds[session.rounds.length - 1];
  const lastImpostorId = lastRound?.impostorPlayerId;
  const candidates =
    lastImpostorId !== undefined && session.players.length > 1
      ? session.players.filter((p) => p.id !== lastImpostorId)
      : session.players;

  return pickRandom(candidates, rng).id;
}

function collectUsedQuestionIds(session: Session): Set<string> {
  const used = new Set<string>();
  for (const round of session.rounds) {
    used.add(round.groupQuestionId);
    used.add(round.impostorQuestionId);
  }
  return used;
}
