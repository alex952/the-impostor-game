import { buildServer, type BuiltServer } from './http/server.js';

const DEFAULT_PORT = 3000;

async function main(): Promise<void> {
  const port = parsePort(process.env['PORT']) ?? DEFAULT_PORT;
  const built = await buildServer({ logger: true });
  await built.app.listen({ port, host: '0.0.0.0' });
  console.warn(
    JSON.stringify({
      level: 'info',
      ts: new Date().toISOString(),
      event: 'server_started',
      port,
      pid: process.pid
    })
  );

  registerShutdownHandlers(built);
}

function parsePort(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0 || n > 65_535) return undefined;
  return n;
}

const SHUTDOWN_HARD_TIMEOUT_MS = 1_500;

function registerShutdownHandlers(built: BuiltServer): void {
  let shuttingDown = false;
  const shutdown = (signal: NodeJS.Signals): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.warn(
      JSON.stringify({
        level: 'info',
        ts: new Date().toISOString(),
        event: 'server_shutdown',
        signal
      })
    );
    built.sweeper.stop();

    // Close every open WS connection explicitly. Fastify's close() waits
    // for outstanding sockets, so leaving these open would hang shutdown
    // (visible during dev: port stays bound after Ctrl+C until the kernel
    // reaps the process).
    built.store.forEach((session) => {
      for (const conn of built.registry.forSession(session.code)) {
        try {
          conn.ws.close(1001, 'server_shutdown');
        } catch {
          // Socket already torn down; ignore.
        }
      }
    });

    const forceExit = setTimeout(() => {
      console.warn(
        JSON.stringify({
          level: 'warn',
          ts: new Date().toISOString(),
          event: 'server_shutdown_forced',
          afterMs: SHUTDOWN_HARD_TIMEOUT_MS
        })
      );
      process.exit(0);
    }, SHUTDOWN_HARD_TIMEOUT_MS);
    forceExit.unref();

    built.app
      .close()
      .then(() => {
        clearTimeout(forceExit);
        process.exit(0);
      })
      .catch((err: unknown) => {
        clearTimeout(forceExit);
        console.error(
          JSON.stringify({
            level: 'error',
            ts: new Date().toISOString(),
            event: 'server_shutdown_failed',
            error: err instanceof Error ? err.message : String(err)
          })
        );
        process.exit(1);
      });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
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
