import { describe, expect, it } from 'vitest';
import type { Player, Session } from '@impostor/shared';
import { PROTOCOL_VERSION } from '@impostor/shared';
import { projectStateForPlayer } from './project-state.js';

const NOW = 1_700_000_000_000;

function makePlayer(id: string, name: string): Player {
  return { id, name, connected: true, joinedAt: NOW };
}

function lobby(): Session {
  const players = [makePlayer('p1', 'A'), makePlayer('p2', 'B'), makePlayer('p3', 'C')];
  const host = players[0];
  if (!host) throw new Error('test setup needs a host');
  return {
    code: 'ABCDEF',
    createdAt: NOW,
    phase: 'lobby',
    hostPlayerId: host.id,
    players,
    roundIndex: 0,
    rounds: [],
    scores: Object.fromEntries(players.map((p) => [p.id, 0])),
    lastActivityAt: NOW
  };
}

function sessionInPhase(phase: Session['phase']): Session {
  return {
    ...lobby(),
    phase,
    roundIndex: 0,
    rounds: [
      {
        index: 0,
        category: 'random',
        groupQuestionId: 'q-g-0',
        impostorQuestionId: 'q-i-0',
        impostorPlayerId: 'p1',
        answers: { p1: 'apple', p2: 'banana' },
        readyForVote: ['p2'],
        votes: { p2: 'p1' },
        lockedVotes: { p2: 'p1' },
        startedAt: NOW
      }
    ]
  };
}

describe('projectStateForPlayer (stub for S-032)', () => {
  it('projects lobby state with no round-specific fields', () => {
    const state = lobby();
    const view = projectStateForPlayer(state, 'p1', NOW);
    expect(view.protocol).toBe(PROTOCOL_VERSION);
    expect(view.selfId).toBe('p1');
    expect(view.phase).toBe('lobby');
    expect(view.myQuestion).toBeUndefined();
    expect(view.myAnswer).toBeUndefined();
    expect(view.serverTime).toBe(NOW);
  });

  it('exposes own answer during answering but not others', () => {
    const state = sessionInPhase('answering');
    const view = projectStateForPlayer(state, 'p1', NOW);
    expect(view.myAnswer).toBe('apple');
    expect(view.answersSubmittedCount).toBe(2);
    // Wave 2 stub: only own answer included; others' answers omitted in this phase.
    expect(view.answers).toBeUndefined();
  });

  it('reveals only own answer during showing_answers and voting', () => {
    for (const phase of ['showing_answers', 'voting'] as const) {
      const state = sessionInPhase(phase);
      const view = projectStateForPlayer(state, 'p2', NOW);
      expect(view.answers).toEqual({ p2: 'banana' });
      expect(view.myAnswer).toBe('banana');
    }
  });

  it('exposes every answer plus reveal payload in revealing/finished', () => {
    const state = {
      ...sessionInPhase('revealing'),
      rounds: [
        {
          ...sessionInPhase('revealing').rounds[0]!,
          outcome: { winner: 'group' as const, scoreDelta: { p2: 1, p3: 1 } }
        }
      ]
    };
    const view = projectStateForPlayer(state, 'p3', NOW);
    expect(view.answers).toEqual({ p1: 'apple', p2: 'banana' });
    expect(view.reveal?.impostorPlayerId).toBe('p1');
    expect(view.reveal?.outcome.winner).toBe('group');
  });

  it('does not include other players` question text in any phase', () => {
    const state = sessionInPhase('answering');
    const viewNonImpostor = projectStateForPlayer(state, 'p2', NOW);
    // Wave 2 stub does not yet attach myQuestion at all; the invariant we
    // assert is that no other player's question contents leak through.
    expect(viewNonImpostor).not.toHaveProperty('groupQuestion');
    expect(viewNonImpostor).not.toHaveProperty('impostorQuestion');
  });
});
