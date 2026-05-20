import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  connect,
  getInvalidFrameCount,
  resetInvalidFrameCount,
  type ConnectionStatus
} from './socket';
import type { ClientMessage, ServerMessage } from '@impostor/shared';

type Listener = (event: unknown) => void;

class MockWebSocket {
  static instances: MockWebSocket[] = [];
  static OPEN = 1;
  static CLOSED = 3;

  static CONNECTING = 0;
  static CLOSING = 2;
  static readonly OPEN_STATIC = 1;

  readonly url: string;
  readyState: number = MockWebSocket.CONNECTING;
  sent: string[] = [];
  private listeners: Record<string, Listener[]> = {};

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  addEventListener(type: string, fn: Listener): void {
    (this.listeners[type] ??= []).push(fn);
  }

  removeEventListener(type: string, fn: Listener): void {
    const arr = this.listeners[type];
    if (!arr) return;
    this.listeners[type] = arr.filter((f) => f !== fn);
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    if (this.readyState === MockWebSocket.CLOSED) return;
    this.readyState = MockWebSocket.CLOSED;
    this.dispatch('close', { code: 1000, reason: '', wasClean: true });
  }

  emitOpen(): void {
    this.readyState = MockWebSocket.OPEN;
    this.dispatch('open', {});
  }

  emitMessage(data: string): void {
    this.dispatch('message', { data });
  }

  emitClose(): void {
    this.readyState = MockWebSocket.CLOSED;
    this.dispatch('close', { code: 1006, reason: '', wasClean: false });
  }

  private dispatch(type: string, event: unknown): void {
    const arr = this.listeners[type];
    if (!arr) return;
    for (const fn of [...arr]) fn(event);
  }
}

const originalWS = globalThis.WebSocket;

beforeEach(() => {
  MockWebSocket.instances = [];
  resetInvalidFrameCount();
  vi.stubGlobal('WebSocket', MockWebSocket);
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  globalThis.WebSocket = originalWS;
});

function lastInstance(): MockWebSocket {
  const inst = MockWebSocket.instances.at(-1);
  if (!inst) throw new Error('no mock WebSocket instance');
  return inst;
}

function makeStateMessage(): ServerMessage {
  return {
    type: 'state',
    payload: {
      protocol: 1,
      code: 'ABC123',
      phase: 'lobby',
      hostPlayerId: 'p1',
      players: [],
      selfId: 'p1',
      roundIndex: 0,
      scores: {},
      serverTime: 1,
      language: 'en-GB',
      enabledCategories: ['random']
    }
  };
}

describe('socket', () => {
  it('validates outgoing messages and sends them when open', () => {
    const messages: ServerMessage[] = [];
    const statuses: ConnectionStatus[] = [];
    const handle = connect('ws://test', {
      onMessage: (m) => messages.push(m),
      onStatusChange: (s) => statuses.push(s)
    });

    lastInstance().emitOpen();

    const msg: ClientMessage = { type: 'join', payload: { name: 'Alice' } };
    handle.send(msg);

    expect(lastInstance().sent).toHaveLength(1);
    expect(JSON.parse(lastInstance().sent[0] ?? '')).toEqual(msg);
    expect(statuses).toContain('open');

    handle.close();
  });

  it('throws on invalid outgoing message in dev', () => {
    const handle = connect('ws://test', {
      onMessage: () => undefined,
      onStatusChange: () => undefined
    });
    lastInstance().emitOpen();

    expect(() => handle.send({ type: 'bogus' } as unknown as ClientMessage)).toThrow();

    handle.close();
  });

  it('parses and validates incoming messages, dispatching valid ones', () => {
    const received: ServerMessage[] = [];
    const handle = connect('ws://test', {
      onMessage: (m) => received.push(m),
      onStatusChange: () => undefined
    });
    lastInstance().emitOpen();

    const msg = makeStateMessage();
    lastInstance().emitMessage(JSON.stringify(msg));

    expect(received).toHaveLength(1);
    expect(received[0]).toEqual(msg);

    handle.close();
  });

  it('drops invalid incoming frames and counts them', () => {
    const received: ServerMessage[] = [];
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const handle = connect('ws://test', {
      onMessage: (m) => received.push(m),
      onStatusChange: () => undefined
    });
    lastInstance().emitOpen();

    lastInstance().emitMessage('not-json');
    lastInstance().emitMessage(JSON.stringify({ type: 'unknown', payload: {} }));

    expect(received).toHaveLength(0);
    expect(getInvalidFrameCount()).toBe(2);

    warn.mockRestore();
    handle.close();
  });

  it('reconnects after an unexpected close', () => {
    const statuses: ConnectionStatus[] = [];
    const handle = connect('ws://test', {
      onMessage: () => undefined,
      onStatusChange: (s) => statuses.push(s)
    });
    lastInstance().emitOpen();
    expect(MockWebSocket.instances).toHaveLength(1);

    lastInstance().emitClose();

    expect(statuses).toContain('reconnecting');

    vi.advanceTimersByTime(MAX_BACKOFF_DELAY_MS);
    expect(MockWebSocket.instances.length).toBeGreaterThanOrEqual(2);

    handle.close();
  });

  it('does not reconnect after manual close', () => {
    const statuses: ConnectionStatus[] = [];
    const handle = connect('ws://test', {
      onMessage: () => undefined,
      onStatusChange: (s) => statuses.push(s)
    });
    lastInstance().emitOpen();
    handle.close();

    vi.advanceTimersByTime(MAX_BACKOFF_DELAY_MS);

    expect(MockWebSocket.instances).toHaveLength(1);
    expect(statuses.at(-1)).toBe('closed');
  });
});

const MAX_BACKOFF_DELAY_MS = 6_000;
