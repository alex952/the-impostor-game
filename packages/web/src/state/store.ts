import { create } from 'zustand';
import type { ClientVisibleState, ServerMessage } from '@impostor/shared';
import type { ConnectionStatus } from '../lib/socket';

export interface SessionError {
  code: string;
  message: string;
}

export interface SessionCredentials {
  code: string;
  playerId: string;
  token: string;
  /** Absolute join URL the host can share or render as a QR code. */
  joinUrl?: string;
}

export interface GameState {
  connection: ConnectionStatus;
  lastServerState: ClientVisibleState | null;
  lastError: SessionError | null;
  sessionEnded: { reason: string } | null;
  kicked: { reason: string } | null;
  localDraftAnswer: string;
  localTentativeVote: string | null;
  session: SessionCredentials | null;
  onServerMessage: (msg: ServerMessage) => void;
  onConnectionStatus: (status: ConnectionStatus) => void;
  setDraftAnswer: (value: string) => void;
  setTentativeVote: (suspectId: string | null) => void;
  clearLocalDrafts: () => void;
  setSession: (credentials: SessionCredentials) => void;
  clearSession: () => void;
}

export const useGameStore = create<GameState>((set) => ({
  connection: 'closed',
  lastServerState: null,
  lastError: null,
  sessionEnded: null,
  kicked: null,
  localDraftAnswer: '',
  localTentativeVote: null,
  session: null,

  onServerMessage: (msg) => {
    switch (msg.type) {
      case 'state':
        set({ lastServerState: msg.payload, lastError: null });
        return;
      case 'error':
        set({ lastError: { ...msg.payload } });
        return;
      case 'kicked':
        set({ kicked: { ...msg.payload } });
        return;
      case 'session_ended':
        set({ sessionEnded: { ...msg.payload } });
        return;
    }
  },

  onConnectionStatus: (status) => set({ connection: status }),

  setDraftAnswer: (value) => set({ localDraftAnswer: value }),

  setTentativeVote: (suspectId) => set({ localTentativeVote: suspectId }),

  clearLocalDrafts: () => set({ localDraftAnswer: '', localTentativeVote: null }),

  setSession: (credentials) =>
    set({
      session: credentials,
      lastServerState: null,
      lastError: null,
      sessionEnded: null,
      kicked: null,
      localDraftAnswer: '',
      localTentativeVote: null
    }),

  clearSession: () =>
    set({
      session: null,
      lastServerState: null,
      lastError: null,
      sessionEnded: null,
      kicked: null,
      localDraftAnswer: '',
      localTentativeVote: null,
      connection: 'closed'
    })
}));

export function resetGameStore(): void {
  useGameStore.setState({
    connection: 'closed',
    lastServerState: null,
    lastError: null,
    sessionEnded: null,
    kicked: null,
    localDraftAnswer: '',
    localTentativeVote: null,
    session: null
  });
}
