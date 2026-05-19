import { buildServer } from './http/server.js';

const DEFAULT_PORT = 3000;

async function main(): Promise<void> {
  const port = parsePort(process.env['PORT']) ?? DEFAULT_PORT;
  const server = await buildServer({ logger: true });
  await server.app.listen({ port, host: '0.0.0.0' });
  console.warn(
    JSON.stringify({
      level: 'info',
      ts: new Date().toISOString(),
      event: 'server_started',
      port,
      pid: process.pid
    })
  );
}

function parsePort(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0 || n > 65_535) return undefined;
  return n;
}

main().catch((err: unknown) => {
  console.error(
    JSON.stringify({
      level: 'error',
      ts: new Date().toISOString(),
      event: 'server_start_failed',
      error: err instanceof Error ? err.message : String(err)
    })
  );
  process.exit(1);
});
