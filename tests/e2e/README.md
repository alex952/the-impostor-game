# End-to-end tests

Playwright happy-path tests for the Impostor party game. These tests boot the
real server and Vite dev server, then drive three browser contexts through a
full round.

## Run locally

Install dependencies and the chromium browser binary once:

```bash
pnpm install
pnpm test:e2e:install
```

Then run the suite:

```bash
pnpm test:e2e
```

The Playwright config will start `pnpm dev:server` (Fastify on port 3000) and
`pnpm dev:web` (Vite on port 5173) automatically and wait for both to become
reachable before the spec runs. If you already have either running locally it
will reuse them outside CI.

A single run takes 15-30 seconds because the test drives the real WebSocket
flow end to end. Do not try to speed it up by mocking. The point of the test
is the real path.

## Reports

The HTML report is written to `tests/e2e/playwright-report/`. Open
`tests/e2e/playwright-report/index.html` after a run to inspect failures with
traces and screenshots.

## When a test fails

1. Re-run with the inspector to step through:
   ```bash
   pnpm test:e2e --debug
   ```
2. Check the HTML report for the trace (`Show trace` button on a failed step).
3. If the server logs are needed, run `pnpm dev:server` in one terminal and
   `pnpm dev:web` in another, then `pnpm test:e2e` against the running pair.
4. Common causes: a screen's `data-testid` was renamed (owner of that screen
   should bump it back, or this spec needs updating in a follow-up story),
   port 3000 or 5173 is occupied by something else, or `pnpm test:e2e:install`
   has not been run on this machine.
