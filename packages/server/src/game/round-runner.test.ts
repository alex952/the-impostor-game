import { describe, expect, it, vi } from 'vitest';
import type { Player, QuestionCategory, Session } from '@impostor/shared';
import { SessionStore } from '../state/session-store.js';
import { beginRound } from './round-runner.js';
import type { RoundBroadcaster } from './round-runner.js';
import type { QuestionLoader } from '../content/question-loader.js';

const NOW = 1_700_000_000_000;
const LATER = NOW + 1_000;

function makePlayer(id: string, name: string): Player {
  return { id, name, connected: true, joinedAt: NOW };
}

function makeLobby(playerCount = 4, enabledCategories: QuestionCategory[] = ['random']): Session {
  const players = Array.from({ length: playerCount }, (_, i) =>
    makePlayer(`p${i + 1}`, `Player ${i + 1}`)
  );
  const host = players[0];
  if (!host) throw new Error('test setup needs at least one player');
  return {
    code: 'ABCDEF',
    createdAt: NOW,
    phase: 'lobby',
    hostPlayerId: host.id,
    players,
    roundIndex: 0,
    rounds: [],
    scores: Object.fromEntries(players.map((p) => [p.id, 0])),
    lastActivityAt: NOW,
    language: 'en-GB',
    enabledCategories
  };
}

interface StubPair {
  id: string;
  category: QuestionCategory;
}

/**
 * Build a stub loader that hands out pre-seeded pairs in order, skipping any
 * id present in `excludeIds` or whose category is not in the requested set.
 * Each id is shared between group and impostor, mirroring the real loader's
 * behaviour where a pair has a single id.
 */
function stubLoader(pairs: ReadonlyArray<StubPair | string>): QuestionLoader {
  const normalised: StubPair[] = pairs.map((p) =>
    typeof p === 'string' ? { id: p, category: 'random' } : p
  );
  const pickPair = vi.fn(
    (categories: readonly QuestionCategory[], excludeIds?: ReadonlySet<string>) => {
      const allowed = new Set<QuestionCategory>(categories);
      const next = normalised.find(
        (p) => allowed.has(p.category) && !(excludeIds?.has(p.id) ?? false)
      );
      if (!next) throw new Error('stub loader exhausted');
      return { groupQuestionId: next.id, impostorQuestionId: next.id, category: next.category };
    }
  );
  return { pickPair } as unknown as QuestionLoader;
}

function harness() {
  const store = new SessionStore();
  const setSpy = vi.spyOn(store, 'set').mockImplementation(() => {});
  const broadcast = vi.fn();
  const broadcaster: RoundBroadcaster = { broadcast };
  return { store, setSpy, broadcaster, broadcast };
}

describe('beginRound', () => {
  it('writes a round with an impostor and question pair onto the session', () => {
    const session = makeLobby(3);
    const { store, setSpy, broadcaster } = harness();
    const loader = stubLoader(['pair-1']);
    const rng = () => 0;

    const next = beginRound(session, {
      store,
      broadcaster,
      questionLoader: loader,
      rng,
      now: () => LATER
    });

    expect(next).not.toBe(session);
    expect(next.phase).toBe('answering');
    expect(next.rounds).toHaveLength(1);
    const round = next.rounds[0];
    if (!round) throw new Error('expected a round to be created');
    expect(round.index).toBe(0);
    expect(round.category).toBe('random');
    expect(round.groupQuestionId).toBe('pair-1');
    expect(round.impostorQuestionId).toBe('pair-1');
    expect(session.players.some((p) => p.id === round.impostorPlayerId)).toBe(true);

    expect(setSpy).toHaveBeenCalledTimes(1);
    expect(setSpy).toHaveBeenCalledWith(session.code, next);
  });

  it('passes the session enabledCategories through to the loader', () => {
    const session = makeLobby(3, ['food', 'travel']);
    const { store, broadcaster } = harness();
    const pickSpy = vi.fn(
      (
        categories: readonly QuestionCategory[],
        _excludeIds?: ReadonlySet<string>
      ): { groupQuestionId: string; impostorQuestionId: string; category: QuestionCategory } => {
        const first = categories[0] ?? 'random';
        return { groupQuestionId: 'pair-1', impostorQuestionId: 'pair-1', category: first };
      }
    );
    const loader = { pickPair: pickSpy } as unknown as QuestionLoader;

    beginRound(session, {
      store,
      broadcaster,
      questionLoader: loader,
      rng: () => 0,
      now: () => LATER
    });

    expect(pickSpy).toHaveBeenCalledTimes(1);
    expect(pickSpy.mock.calls[0]?.[0]).toEqual(['food', 'travel']);
  });

  it('records the picked pair category on the round, not a hardcoded value', () => {
    const session = makeLobby(3, ['food', 'travel']);
    const { store, broadcaster } = harness();
    const loader = stubLoader([{ id: 'pair-travel-1', category: 'travel' }]);

    const next = beginRound(session, {
      store,
      broadcaster,
      questionLoader: loader,
      rng: () => 0,
      now: () => LATER
    });

    expect(next.rounds[0]?.category).toBe('travel');
  });

  it('broadcasts the new session exactly once', () => {
    const session = makeLobby(3);
    const { store, broadcaster, broadcast } = harness();
    const loader = stubLoader(['pair-1']);

    const next = beginRound(session, {
      store,
      broadcaster,
      questionLoader: loader,
      rng: () => 0,
      now: () => LATER
    });

    expect(broadcast).toHaveBeenCalledTimes(1);
    expect(broadcast).toHaveBeenCalledWith(next);
  });

  it('does not repeat the same question pair across consecutive rounds', () => {
    const session = makeLobby(3);
    const { store, broadcaster } = harness();
    const loader = stubLoader(['pair-1', 'pair-2', 'pair-3']);
    const rng = () => 0;

    const afterFirst = beginRound(session, {
      store,
      broadcaster,
      questionLoader: loader,
      rng,
      now: () => LATER
    });

    // Force the second round's phase prerequisite: BEGIN_ROUND legal in
    // `revealing` (or `lobby`). Drive the session into `revealing` with the
    // minimum mutation needed; we are testing the runner, not the reducer.
    const seededForSecond: Session = {
      ...afterFirst,
      phase: 'revealing'
    };

    const afterSecond = beginRound(seededForSecond, {
      store,
      broadcaster,
      questionLoader: loader,
      rng,
      now: () => LATER + 1
    });

    expect(afterSecond.rounds).toHaveLength(2);
    const first = afterSecond.rounds[0];
    const second = afterSecond.rounds[1];
    if (!first || !second) throw new Error('expected two rounds');
    expect(second.groupQuestionId).not.toBe(first.groupQuestionId);
    expect(second.impostorQuestionId).not.toBe(first.impostorQuestionId);
  });

  it('avoids picking the most recent impostor when another candidate exists', () => {
    const session = makeLobby(3);
    const { store, broadcaster } = harness();
    const loader = stubLoader(['pair-1', 'pair-2']);

    // First round: rng=0 selects players[0] as impostor.
    const afterFirst = beginRound(session, {
      store,
      broadcaster,
      questionLoader: loader,
      rng: () => 0,
      now: () => LATER
    });
    const firstImpostor = afterFirst.rounds[0]?.impostorPlayerId;
    if (!firstImpostor) throw new Error('expected first impostor to be picked');

    const seededForSecond: Session = { ...afterFirst, phase: 'revealing' };

    // Second round: rng=0 against the filtered candidate list (excluding the
    // previous impostor) must pick a different player.
    const afterSecond = beginRound(seededForSecond, {
      store,
      broadcaster,
      questionLoader: loader,
      rng: () => 0,
      now: () => LATER + 1
    });
    const secondImpostor = afterSecond.rounds[1]?.impostorPlayerId;
    if (!secondImpostor) throw new Error('expected second impostor to be picked');

    expect(secondImpostor).not.toBe(firstImpostor);
  });

  it('allows the same impostor again when only one player exists (degenerate)', () => {
    const solo = makeLobby(1);
    const { store, broadcaster } = harness();
    const loader = stubLoader(['pair-1', 'pair-2']);
    const onlyPlayer = solo.players[0];
    if (!onlyPlayer) throw new Error('test setup needs one player');

    // Single-player sessions are below MIN_PLAYERS in production, but the
    // runner itself must remain total: it should not crash searching for a
    // non-previous impostor when none exists.
    const afterFirst = beginRound(solo, {
      store,
      broadcaster,
      questionLoader: loader,
      rng: () => 0,
      now: () => LATER
    });
    expect(afterFirst.rounds[0]?.impostorPlayerId).toBe(onlyPlayer.id);

    const seededForSecond: Session = { ...afterFirst, phase: 'revealing' };
    const afterSecond = beginRound(seededForSecond, {
      store,
      broadcaster,
      questionLoader: loader,
      rng: () => 0,
      now: () => LATER + 1
    });
    expect(afterSecond.rounds[1]?.impostorPlayerId).toBe(onlyPlayer.id);
  });
});
