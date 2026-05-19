# Impostor

A real-time party game web app. One player gets a different question than the rest. Discuss, vote, expose the impostor.

## Documents

- [`docs/PRD.md`](./docs/PRD.md) - product requirements
- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) - technical design
- [`docs/BACKLOG.md`](./docs/BACKLOG.md) - work plan (waves, stories, file ownership)
- [`CLAUDE.md`](./CLAUDE.md) - working agreement for contributors and AI agents

## Workspace

| Package                                | Purpose                                       |
| -------------------------------------- | --------------------------------------------- |
| [`packages/shared`](./packages/shared) | Zod-validated wire contracts and domain types |
| [`packages/server`](./packages/server) | Fastify + `ws` backend, in-memory state       |
| [`packages/web`](./packages/web)       | React + Vite frontend, landscape-only         |

## Requirements

- Node 20 LTS
- pnpm 9

## Quick start

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm dev:server   # in one terminal
pnpm dev:web      # in another
```

## Status

Wave 1 (foundation and contracts) in progress. See `docs/BACKLOG.md` for the current state of each story.
