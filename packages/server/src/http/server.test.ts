import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { HealthResponse } from '@impostor/shared';
import { buildServer, type BuiltServer } from './server.js';

let current: BuiltServer | undefined;

afterEach(async () => {
  if (current) {
    await current.app.close();
    current = undefined;
  }
});

describe('buildServer', () => {
  it('responds to GET /health with the expected shape', async () => {
    current = await buildServer({ staticRoot: '/does/not/exist' });
    const res = await current.app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    const body: HealthResponse = res.json();
    expect(body.status).toBe('ok');
    expect(body.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(body.activeSessions).toBe(0);
    expect(body.connectedClients).toBe(0);
  });

  it('boots without crashing when dist is missing', async () => {
    current = await buildServer({ staticRoot: '/definitely/missing/dist' });
    await current.app.ready();
    const res = await current.app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
  });

  it('serves static assets when the dist directory exists', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'impostor-dist-'));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), '<!doctype html><title>impostor</title>');
    current = await buildServer({ staticRoot: dir });
    const res = await current.app.inject({ method: 'GET', url: '/index.html' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('impostor');
  });

  it('reflects session and connection counts in /health', async () => {
    current = await buildServer({ staticRoot: '/does/not/exist' });
    current.store.create('Host', Date.now());
    const res = await current.app.inject({ method: 'GET', url: '/health' });
    const body: HealthResponse = res.json();
    expect(body.activeSessions).toBe(1);
  });
});
