# CLAUDE.md - working agreement for AI agents

This project is built mostly by AI agents working in parallel. Read this file before doing anything.

## What this is

A real-time multiplayer party game over WebSockets. Server-authoritative; client renders server-pushed snapshots. No accounts, no database, landscape-only mobile UI.

Full context:

- Product: `docs/PRD.md`
- Architecture: `docs/ARCHITECTURE.md`
- Backlog (file ownership per story): `docs/BACKLOG.md`

## Five rules

1. **Single writer per file.** The story you are assigned lists the files you own. Do not touch anything outside that list, not even to fix lint. If you discover an issue elsewhere, raise it; do not edit.
2. **Contract-first.** All wire shapes (WebSocket messages, HTTP DTOs) live in `packages/shared`. Never invent a new message or DTO outside that package. If you need one, that is a backlog story of its own.
3. **Server-authoritative.** All game rules live in the server reducer. Client code is a mirror of server state. If a client story tempts you to compute game logic, push the field to server projection instead.
4. **Tests ship with the story.** Every story's owned files include its tests. Story is not done until tests pass.
5. **Strict TypeScript.** No `any`, no `@ts-ignore`, no implicit `any` from untyped imports. Prefer derived types from Zod schemas in `packages/shared`.

## Code style

- UK spelling: organise, colour, behaviour, optimise
- No Oxford commas: "apples, oranges and pears"
- No em dashes: use hyphens or en dashes
- Default to no comments. Only add when the WHY is non-obvious. Never describe WHAT.
- ESM modules everywhere (`"type": "module"` in every package)
- Two-space indent; LF line endings; trailing newline; no trailing whitespace

## Definition of done

Once a feature, story or change is functionally complete, run the following checks **in this order** before marking the work done. Do not skip steps. If any step surfaces an issue, fix it and re-run from the top.

1. **`/simplify`** - review the changed code for reuse, quality and efficiency, and fix anything it surfaces. Run this **first**, while the working set is fresh, so later steps verify the simplified version.
2. **`pnpm format`** - auto-fix style.
3. **`pnpm lint`** - resolve every error; warnings should be addressed unless they're explicitly accepted in CLAUDE.md or the story.
4. **`pnpm typecheck`** - must be green across all packages.
5. **`pnpm test`** - must be green. New behaviour requires new tests; existing tests must not regress.

Only then is the work ready to commit, hand off, or merge. CI runs the same chain (`lint`, `typecheck`, `test`, `format:check`); if it goes red, fix locally rather than disabling the check.

## Commands

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm lint
pnpm format
```

## File layout

```
packages/
  shared/          Zod schemas, domain types, constants
  server/          Fastify HTTP + WS, reducer, session store, handlers
  web/             React app, Zustand store, phase router, screens
docs/              PRD, BACKLOG, ARCHITECTURE
```

When in doubt, the backlog story's `Owns` field is the source of truth for what you can write.
