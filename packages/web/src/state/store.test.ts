import { beforeEach, describe, expect, it } from 'vitest';
import type { ClientVisibleState, ServerMessage } from '@impostor/shared';
import { resetGameStore, useGameStore } from './store';
import { selectMyPlayer, selectPhase } from './selectors';

function makeState(over: Partial<ClientVisibleState> = {}): ClientVisibleState {
  return {
    protocol: 1,
    code: 'ABC123',
    phase: 'lobby',
    hostPlayerId: 'p1',
    players: [
      { id: 'p1', name: 'Host', connected: true, joinedAt: 0 },
      { id: 'p2', name: 'Mia', connected: true, joinedAt: 1 }
    ],
    selfId: 'p2',
    roundIndex: 0,
    scores: { p1: 0, p2: 0 },
    serverTime: 100,
    language: 'en-GB',
    enabledCategories: ['random'],
    ...over
  };
}

beforeEach(() => {
  resetGameStore();
});

describe('useGameStore', () => {
  it('records latest server state from a state message', () => {
    const msg: ServerMessage = { type: 'state', payload: makeState({ phase: 'answering' }) };
    useGameStore.getState().onServerMessage(msg);
    const s = useGameStore.getState();
    expect(s.lastServerState?.phase).toBe('answering');
    expect(s.lastError).toBeNull();
  });

  it('captures error messages without clobbering state', () => {
    useGameStore
      .getState()
      .onServerMessage({ type: 'state', payload: makeState({ phase: 'voting' }) });
    useGameStore
      .getState()
      .onServerMessage({ type: 'error', payload: { code: 'BAD', message: 'no' } });

    const s = useGameStore.getState();
    expect(s.lastServerState?.phase).toBe('voting');
    expect(s.lastError).toEqual({ code: 'BAD', message: 'no' });
  });

  it('records kicked and session_ended messages', () => {
    useGameStore.getState().onServerMessage({ type: 'kicked', payload: { reason: 'capacity' } });
    useGameStore
      .getState()
      .onServerMessage({ type: 'session_ended', payload: { reason: 'expired' } });

    const s = useGameStore.getState();
    expect(s.kicked).toEqual({ reason: 'capacity' });
    expect(s.sessionEnded).toEqual({ reason: 'expired' });
  });

  it('tracks connection status', () => {
    useGameStore.getState().onConnectionStatus('open');
    expect(useGameStore.getState().connection).toBe('open');
    useGameStore.getState().onConnectionStatus('reconnecting');
    expect(useGameStore.getState().connection).toBe('reconnecting');
  });

  it('manages local drafts', () => {
    const api = useGameStore.getState();
    api.setDraftAnswer('hello');
    api.setTentativeVote('p1');
    let s = useGameStore.getState();
    expect(s.localDraftAnswer).toBe('hello');
    expect(s.localTentativeVote).toBe('p1');

    api.clearLocalDrafts();
    s = useGameStore.getState();
    expect(s.localDraftAnswer).toBe('');
    expect(s.localTentativeVote).toBeNull();
  });

  it('selectors derive values from state', () => {
    useGameStore
      .getState()
      .onServerMessage({ type: 'state', payload: makeState({ phase: 'voting' }) });

    const s = useGameStore.getState();
    expect(selectPhase(s)).toBe('voting');
    expect(selectMyPlayer(s)?.id).toBe('p2');
  });
});
