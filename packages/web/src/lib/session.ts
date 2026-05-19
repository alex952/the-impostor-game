import type { ClientMessage } from '@impostor/shared';
import { connect, type SocketHandle } from './socket';
import { useGameStore, type SessionCredentials } from '../state/store';

let activeSocket: SocketHandle | null = null;

function buildWsUrl(credentials: SessionCredentials): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = window.location.host;
  const code = encodeURIComponent(credentials.code);
  const playerId = encodeURIComponent(credentials.playerId);
  const token = encodeURIComponent(credentials.token);
  return `${proto}//${host}/ws/${code}/${playerId}?token=${token}`;
}

/**
 * Open a WebSocket bound to a session. Replaces any prior connection. The
 * store is wired to the socket's message and status callbacks so screens
 * read live state through the existing selectors.
 */
export function openSession(credentials: SessionCredentials): void {
  closeSession();
  const store = useGameStore.getState();
  store.setSession(credentials);

  activeSocket = connect(buildWsUrl(credentials), {
    onMessage: (msg) => useGameStore.getState().onServerMessage(msg),
    onStatusChange: (status) => useGameStore.getState().onConnectionStatus(status)
  });
}

/** Close the active socket and clear session credentials from the store. */
export function closeSession(): void {
  if (activeSocket) {
    activeSocket.close();
    activeSocket = null;
  }
  useGameStore.getState().clearSession();
}

/** Send a typed client message through the active socket. */
export function send(message: ClientMessage): void {
  if (!activeSocket) {
    throw new Error('Cannot send: no active session');
  }
  activeSocket.send(message);
}

/** Whether a socket is currently bound. Mainly useful for tests. */
export function hasActiveSession(): boolean {
  return activeSocket !== null;
}
