import { describe, expect, it, vi } from 'vitest';
import type { WebSocket } from 'ws';
import { ConnectionRegistry } from './connection-registry.js';

function fakeSocket() {
  const close = vi.fn();
  return { ws: { close } as unknown as WebSocket, close };
}

describe('ConnectionRegistry', () => {
  it('register and get round-trip', () => {
    const reg = new ConnectionRegistry();
    const sock = fakeSocket();
    reg.register('ABC123', 'p1', sock.ws);
    expect(reg.get('ABC123', 'p1')).toBe(sock.ws);
    expect(reg.get('ABC123', 'p2')).toBeUndefined();
    expect(reg.get('XYZ', 'p1')).toBeUndefined();
  });

  it('duplicate connect replaces and closes the prior socket', () => {
    const reg = new ConnectionRegistry();
    const first = fakeSocket();
    const second = fakeSocket();
    reg.register('ABC123', 'p1', first.ws);
    reg.register('ABC123', 'p1', second.ws);
    expect(reg.get('ABC123', 'p1')).toBe(second.ws);
    expect(first.close).toHaveBeenCalledTimes(1);
    expect(second.close).not.toHaveBeenCalled();
  });

  it('re-registering the same socket reference is idempotent', () => {
    const reg = new ConnectionRegistry();
    const sock = fakeSocket();
    reg.register('ABC123', 'p1', sock.ws);
    reg.register('ABC123', 'p1', sock.ws);
    expect(sock.close).not.toHaveBeenCalled();
  });

  it('tolerates close() throwing on the prior socket', () => {
    const reg = new ConnectionRegistry();
    const throwingClose = vi.fn(() => {
      throw new Error('already closed');
    });
    const first = { close: throwingClose } as unknown as WebSocket;
    const second = fakeSocket();
    reg.register('ABC', 'p1', first);
    expect(() => reg.register('ABC', 'p1', second.ws)).not.toThrow();
    expect(reg.get('ABC', 'p1')).toBe(second.ws);
  });

  it('unregister removes the entry', () => {
    const reg = new ConnectionRegistry();
    const sock = fakeSocket();
    reg.register('ABC', 'p1', sock.ws);
    reg.unregister('ABC', 'p1');
    expect(reg.get('ABC', 'p1')).toBeUndefined();
  });

  it('unregister is a no-op for unknown keys', () => {
    const reg = new ConnectionRegistry();
    expect(() => reg.unregister('NONE', 'p1')).not.toThrow();
  });

  it('forSession returns every entry for the session', () => {
    const reg = new ConnectionRegistry();
    const a = fakeSocket();
    const b = fakeSocket();
    const c = fakeSocket();
    reg.register('ABC', 'p1', a.ws);
    reg.register('ABC', 'p2', b.ws);
    reg.register('XYZ', 'p1', c.ws);

    const abc = reg.forSession('ABC');
    expect(abc).toHaveLength(2);
    const playerIds = abc.map((e) => e.playerId).sort();
    expect(playerIds).toEqual(['p1', 'p2']);

    const xyz = reg.forSession('XYZ');
    expect(xyz).toHaveLength(1);
    expect(xyz[0]?.ws).toBe(c.ws);

    expect(reg.forSession('NONE')).toEqual([]);
  });

  it('totalConnections counts every socket', () => {
    const reg = new ConnectionRegistry();
    expect(reg.totalConnections()).toBe(0);
    reg.register('A', 'p1', fakeSocket().ws);
    reg.register('A', 'p2', fakeSocket().ws);
    reg.register('B', 'p1', fakeSocket().ws);
    expect(reg.totalConnections()).toBe(3);
    reg.unregister('A', 'p1');
    expect(reg.totalConnections()).toBe(2);
  });
});
