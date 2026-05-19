# Backlog: Impostor Party Game Web App

**Generated from:** `docs/PRD.md` v0.2
**Date:** 2026-05-19
**Total stories:** 61
**Total estimated points:** 199
**Optimised for:** parallel execution by AI agents

## How to read this backlog

This backlog is structured for **agent-parallel execution**. The unit of parallelism is the **file (or small file cluster)**, not the feature. Every story declares the files it owns. Two stories with disjoint file ownership can be executed by two agents simultaneously without coordination.

- **Waves** group stories that can run in parallel. A wave only begins when the previous wave is complete.
- **Owns** lists the files (paths relative to repo root) the agent for that story is allowed to create or modify. Anything outside that list is read-only for the agent.
- **Depends on** lists hard prerequisite stories. Soft prerequisites are noted in `Notes`.
- **Contract** lists the symbol(s) from `packages/shared` that the story implements against. This is how the front and back ends agree without talking to each other.

If a story needs to touch a file owned by another story, it is the wrong shape and must be split or merged. The Foundation wave exists specifically to avoid this.

## Assumed tech stack

The backlog assumes the following defaults. If you change these, several stories will need to be re-scoped.

- Monorepo with `pnpm` workspaces, three packages: `shared`, `server`, `web`
- TypeScript everywhere, strict mode
- Server: Node 20+ (or Bun) + `ws` for WebSockets + native HTTP for REST (or Fastify if preferred); single-process in-memory state for v1
- Client: Vite + React 18 + Zustand (or a tiny custom store) for client state; `qrcode` for QR generation
- Schema: Zod for runtime validation of WebSocket and HTTP payloads, types derived from schemas
- Tests: Vitest for unit, Playwright for end-to-end
- CI: GitHub Actions

These choices are listed once here so that downstream stories don't repeat them.

## Epics Overview

| Epic                                     | Stories | Points | Priority | Wave                       |
| ---------------------------------------- | ------- | ------ | -------- | -------------------------- |
| E-001: Foundation and contracts          | 8       | 26     | P1       | 1                          |
| E-002: Server core (session and state)   | 7       | 24     | P1       | 2                          |
| E-003: Web client shell                  | 6       | 20     | P1       | 2 (parallel with E-002)    |
| E-004: Onboarding and lobby              | 7       | 22     | P1       | 3                          |
| E-005: Game loop                         | 13      | 50     | P1       | 4                          |
| E-006: Win condition, expiry and rematch | 6       | 19     | P1       | 5                          |
| E-007: Client screens and polish         | 8       | 24     | P1       | 3-5 (parallel with server) |
| E-008: Hardening and quality             | 6       | 14     | P2       | 6                          |

## Parallel Execution Plan

The backlog is partitioned into six waves. A wave is a set of stories that can run concurrently across agents. The waves are designed so that no two concurrent stories edit the same file.

### Wave 1 - Foundation (sequential, then parallel inside the wave)

| Order        | Story                                           | Why                                                                                                                  |
| ------------ | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| 1 (alone)    | S-001                                           | Monorepo scaffold must come first; it creates the directories every other story writes into                          |
| 2 (parallel) | S-002, S-003, S-004, S-005, S-006, S-007, S-008 | All seven add files inside their own subtree under `packages/shared`, `packages/server`, `packages/web` or `.github` |

### Wave 2 - Backbones (two parallel tracks)

Run these as two agent tracks. Within a track, stories are sequential (they share files). Between tracks, stories are independent.

- **Server backbone track:** S-010 → S-011 → S-012 → S-013 → S-014 → S-015 → S-016
- **Web shell track:** S-050 → S-051 → S-052 → S-053 → S-054 → S-055

### Wave 3 - Onboarding feature and first screens (parallel)

- Server stories (parallel, each owns its own handler file): S-020, S-021, S-022, S-023
- Web stories (parallel, each owns its own screen file): S-060, S-061, S-062, S-063

S-023 (lobby broadcast) is a soft prerequisite for S-063 (lobby screen) - run S-023 first if possible, otherwise S-063 stubs against the contract.

### Wave 4 - Game loop server, voting and reveal screens

- Server stories (sequential within their handler chains, parallel across chains):
  - Round chain: S-030 → S-031 → S-032
  - Answer chain: S-090 → S-091
  - Voting chain: S-033 → S-034 → S-035
  - Reveal/scoring chain: S-036
- Web stories (parallel): S-064 (answer entry), S-092 (show answers), S-065 (vote), S-066 (reveal), S-067 (scoreboard)

### Wave 5 - Endgame and rematch

- Server stories (parallel): S-040, S-041, S-042, S-043
- Web stories (parallel): S-068, S-069

### Wave 6 - Hardening

All E-008 stories can run in parallel because each touches an isolated concern.

---

## Epic: E-001 - Foundation and contracts

**Objective:** Stand up the repo, declare every cross-package contract and seed the question pool, so that every later story can be implemented against a stable spec.

**Acceptance criteria:**

- A fresh clone can run `pnpm install && pnpm typecheck && pnpm test` cleanly
- `packages/shared` exports message schemas, state types and HTTP DTOs
- A question pool of at least 200 pairs is present in `packages/server/data/questions.json`
- CI runs lint, typecheck and test on push

### Stories

#### S-001: Monorepo scaffold

**As a** repo maintainer, **I want** a pnpm monorepo with three packages, **so that** server, client and shared code each have a clear home.

**Acceptance criteria:**

- [ ] Root `package.json` declares pnpm workspaces for `packages/*`
- [ ] `packages/shared`, `packages/server`, `packages/web` created with minimal `package.json` and `tsconfig.json`
- [ ] Root `tsconfig.base.json` with strict TS settings
- [ ] `.gitignore`, `.editorconfig`, `.nvmrc` in place
- [ ] `pnpm install` succeeds

**Estimate:** 3 points
**Priority:** Must
**Owns:** `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.gitignore`, `.editorconfig`, `.nvmrc`, `packages/shared/package.json`, `packages/shared/tsconfig.json`, `packages/shared/src/index.ts`, `packages/server/package.json`, `packages/server/tsconfig.json`, `packages/server/src/index.ts`, `packages/web/package.json`, `packages/web/tsconfig.json`, `packages/web/index.html`, `packages/web/src/main.tsx`, `packages/web/vite.config.ts`, `README.md`
**Depends on:** none
**Contract:** none
**Notes:** Must complete before any other story starts. Bootstraps the directories every other agent needs.

---

#### S-002: Shared domain types

**As a** developer on either end, **I want** a single source of truth for game domain types, **so that** server and client agree without duplication.

**Acceptance criteria:**

- [ ] `Player`, `Session`, `Round`, `Score`, `GamePhase` types exported
- [ ] `GamePhase` is a discriminated union: `'lobby' | 'answering' | 'showing_answers' | 'voting' | 'revealing' | 'finished' | 'cancelled'`
- [ ] All types are pure data (no behaviour)
- [ ] Documented with TSDoc

**Estimate:** 3 points
**Priority:** Must
**Owns:** `packages/shared/src/types/domain.ts`, `packages/shared/src/types/index.ts`
**Depends on:** S-001
**Contract:** N/A (this story defines the contract)
**Notes:** Will be imported by every story below. Treat as frozen once merged unless explicitly versioned.

---

#### S-003: WebSocket message schemas

**As a** server or client developer, **I want** Zod schemas for every WebSocket message, **so that** runtime validation and TypeScript types are guaranteed to match.

**Acceptance criteria:**

- [ ] Schemas for every client→server message: `join`, `leave`, `start_game`, `category_vote` (stub for R2), `submit_answer`, `ready_for_vote`, `cast_vote`, `lock_vote`, `request_rematch`
- [ ] Schemas for every server→client message: `state`, `error`, `kicked`, `session_ended`
- [ ] Server→client `state` carries the full client-visible session snapshot
- [ ] Inferred TS types exported as `ClientMessage` and `ServerMessage` unions
- [ ] Discriminator field is `type`

**Estimate:** 5 points
**Priority:** Must
**Owns:** `packages/shared/src/messages/client.ts`, `packages/shared/src/messages/server.ts`, `packages/shared/src/messages/index.ts`
**Depends on:** S-002
**Contract:** N/A (this story defines the contract)
**Notes:** This is the most-read file in the backlog. Get the discriminator right and never break it without versioning.

---

#### S-004: HTTP DTO schemas

**As a** server or client developer, **I want** Zod schemas for HTTP endpoints (create session, fetch session info, health), **so that** REST boundaries are validated and typed.

**Acceptance criteria:**

- [ ] `CreateSessionRequest`, `CreateSessionResponse`, `SessionInfoResponse`, `HealthResponse` schemas
- [ ] Inferred types exported
- [ ] HTTP error envelope schema with `code` and `message`

**Estimate:** 2 points
**Priority:** Must
**Owns:** `packages/shared/src/http/dto.ts`, `packages/shared/src/http/index.ts`
**Depends on:** S-002
**Contract:** N/A (this story defines the contract)

---

#### S-005: Shared constants

**As a** developer, **I want** game-wide constants (min/max players, timer durations, expiry windows, round count) in one place, **so that** tweaks don't ripple.

**Acceptance criteria:**

- [ ] Exports: `MIN_PLAYERS=3`, `MAX_PLAYERS=10`, `TOTAL_ROUNDS=10`, `ANSWER_MAX_CHARS=50`, `ANSWER_TIMEOUT_MS=90_000`, `DISCUSSION_READY_TIMEOUT_MS=120_000`, `VOTE_TIMEOUT_MS=90_000`, `REVEAL_COUNTDOWN_MS=3_000`, `LOBBY_EMPTY_EXPIRY_MS=5*60_000`, `LOBBY_IDLE_EXPIRY_MS=10*60_000`, `MID_GAME_SILENCE_EXPIRY_MS=5*60_000`, `POST_GAME_RETENTION_MS=5*60_000`, `RECONNECT_GRACE_LOBBY_MS=30_000`, `RECONNECT_GRACE_GAME_MS=60_000`
- [ ] Short code charset and length declared here

**Estimate:** 1 point
**Priority:** Must
**Owns:** `packages/shared/src/constants.ts`
**Depends on:** S-001

---

#### S-006: Question pool seed data

**As a** game designer, **I want** at least 200 question pairs in a structured JSON file, **so that** the server has variety from day one.

**Acceptance criteria:**

- [ ] JSON file with array of `{ id, category, group_question, impostor_question }`
- [ ] Single category `random` for v1
- [ ] All questions are short (under 100 chars), English UK, age-15+ safe
- [ ] Schema-validated on load
- [ ] Companion `questions.schema.ts` in shared

**Estimate:** 5 points
**Priority:** Must
**Owns:** `packages/server/data/questions.json`, `packages/shared/src/content/questions.schema.ts`
**Depends on:** S-002
**Notes:** Bulk content task. Can be done by a content-focused agent in parallel with everything else after S-002. Use a templated approach (e.g. "what is your favourite X" / "what is your favourite Y") to hit volume.

---

#### S-007: CI workflow

**As a** maintainer, **I want** GitHub Actions running lint, typecheck and tests on push and PR, **so that** regressions are caught early.

**Acceptance criteria:**

- [ ] `.github/workflows/ci.yml` runs `pnpm install`, `pnpm lint`, `pnpm typecheck`, `pnpm test`
- [ ] Runs on push to `main` and on PRs
- [ ] Uses pnpm cache
- [ ] Node 20 LTS

**Estimate:** 3 points
**Priority:** Must
**Owns:** `.github/workflows/ci.yml`
**Depends on:** S-001

---

#### S-008: Linter and formatter config

**As a** team, **I want** ESLint and Prettier configured at the root, **so that** style is consistent and lint runs in CI.

**Acceptance criteria:**

- [ ] ESLint flat config with TypeScript plugin
- [ ] Prettier config with 2-space indent, single quotes, no trailing commas
- [ ] `pnpm lint` and `pnpm format` scripts at root
- [ ] Workspace packages inherit config

**Estimate:** 2 points
**Priority:** Must
**Owns:** `eslint.config.js`, `.prettierrc`, `.prettierignore`
**Depends on:** S-001

---

## Epic: E-002 - Server core (session and state)

**Objective:** A server that can hold N sessions in memory, run a WebSocket per client, push state on transitions and survive lifecycle events. Game-loop logic is added in E-004 and E-005.

**Acceptance criteria:**

- A WebSocket client can connect, send a message and receive a state push
- Session state transitions go through a single reducer
- Disconnects are tracked with a grace window
- Tests cover the session manager in isolation

### Stories

#### S-010: Session store

**As the** server, **I want** an in-memory session store keyed by short code, **so that** sessions can be created, looked up and removed atomically.

**Acceptance criteria:**

- [ ] `SessionStore` class with `create()`, `get(code)`, `delete(code)`, `forEach()` methods
- [ ] Short code generated as 6 uppercase alphanumeric, collision-checked
- [ ] Vitest unit tests cover collision behaviour and basic CRUD

**Estimate:** 3 points
**Priority:** Must
**Owns:** `packages/server/src/state/session-store.ts`, `packages/server/src/state/session-store.test.ts`
**Depends on:** S-002, S-005
**Contract:** consumes `Session` from shared

---

#### S-011: Game state reducer

**As the** server, **I want** a pure reducer that applies actions to a session, **so that** state transitions are testable and deterministic.

**Acceptance criteria:**

- [ ] `applyAction(state, action) => newState` pure function
- [ ] Action types: `PLAYER_JOIN`, `PLAYER_LEAVE`, `START_GAME`, `BEGIN_ROUND`, `SUBMIT_ANSWER`, `BEGIN_SHOWING_ANSWERS`, `PLAYER_READY`, `BEGIN_VOTING`, `VOTE_LOCKED`, `REVEAL_ROUND`, `NEXT_ROUND`, `END_GAME`, `CANCEL`
- [ ] Reducer never mutates input
- [ ] Vitest tests cover each transition and rejected transitions (e.g. start with <3 players)

**Estimate:** 8 points
**Priority:** Must
**Owns:** `packages/server/src/state/reducer.ts`, `packages/server/src/state/reducer.test.ts`, `packages/server/src/state/actions.ts`
**Depends on:** S-010
**Notes:** The brain of the server. Heavy test coverage required. If this exceeds 8 points, split by phase: lobby actions vs round actions.

---

#### S-012: Connection registry

**As the** server, **I want** to track which WebSocket belongs to which player in which session, **so that** broadcasts and disconnects can be routed correctly.

**Acceptance criteria:**

- [ ] `ConnectionRegistry` maps `playerId → ws` per session
- [ ] Handles duplicate connects (latest wins)
- [ ] Disconnect callback removes the entry after a grace window

**Estimate:** 3 points
**Priority:** Must
**Owns:** `packages/server/src/state/connection-registry.ts`, `packages/server/src/state/connection-registry.test.ts`
**Depends on:** S-010

---

#### S-013: WebSocket server bootstrap

**As the** server, **I want** a WebSocket endpoint at `/ws/:code/:playerId`, **so that** clients can connect to a specific session as a specific player.

**Acceptance criteria:**

- [ ] `ws` server attached to HTTP server
- [ ] Path params validated against session and player existence
- [ ] On connect, the latest state is pushed to the new socket immediately
- [ ] On disconnect, the connection registry is notified

**Estimate:** 5 points
**Priority:** Must
**Owns:** `packages/server/src/ws/server.ts`, `packages/server/src/ws/server.test.ts`
**Depends on:** S-011, S-012

---

#### S-014: Message dispatcher

**As the** server, **I want** incoming messages routed to handlers by `type`, **so that** handlers are decoupled and individually testable.

**Acceptance criteria:**

- [ ] `dispatch(session, player, message) => Promise<void>` selects the handler
- [ ] Unknown or malformed messages produce a typed error reply
- [ ] All messages validated with Zod before reaching a handler
- [ ] Handlers register themselves into a map

**Estimate:** 3 points
**Priority:** Must
**Owns:** `packages/server/src/ws/dispatcher.ts`, `packages/server/src/ws/dispatcher.test.ts`, `packages/server/src/ws/handlers/index.ts`
**Depends on:** S-003, S-013
**Notes:** Individual handlers in `packages/server/src/ws/handlers/*.ts` are owned by later stories. This story creates the directory and the empty index.

---

#### S-015: Broadcaster

**As the** server, **I want** a `broadcast(sessionCode, state)` utility, **so that** every connected client gets the new state on every transition.

**Acceptance criteria:**

- [ ] Looks up all connections for a session and sends the state message
- [ ] Per-player state projection (mask other players' questions)
- [ ] Handles closed sockets gracefully

**Estimate:** 5 points
**Priority:** Must
**Owns:** `packages/server/src/ws/broadcaster.ts`, `packages/server/src/ws/broadcaster.test.ts`, `packages/server/src/state/project-state.ts`, `packages/server/src/state/project-state.test.ts`
**Depends on:** S-012, S-011

---

#### S-016: HTTP bootstrap

**As the** server, **I want** an HTTP server with `GET /health` and the static-asset and WS upgrade plumbing, **so that** the client can be served and probed.

**Acceptance criteria:**

- [ ] `/health` returns `{ status: 'ok' }`
- [ ] WS upgrade routed to `S-013`'s server
- [ ] Serves the built web bundle from `packages/web/dist`
- [ ] Configurable port via `PORT` env

**Estimate:** 3 points
**Priority:** Must
**Owns:** `packages/server/src/http/server.ts`, `packages/server/src/http/server.test.ts`, `packages/server/src/index.ts` (replaces stub from S-001)
**Depends on:** S-013

---

## Epic: E-003 - Web client shell

**Objective:** A Vite + React app that can connect to the server, hold client state and route between screens. No game-feature screens yet.

**Acceptance criteria:**

- App boots, locks landscape, connects to WS, renders a screen based on server-pushed state
- A single store holds the latest server state
- Reconnect logic with backoff
- Theming and base components ready

### Stories

#### S-050: Vite + React app boot

**As a** player, **I want** the web app to load fast on my phone, **so that** I can play without waiting.

**Acceptance criteria:**

- [ ] Vite config with React plugin
- [ ] `App.tsx` root component
- [ ] Service-worker-free, no PWA in v1
- [ ] LCP < 2.5s on a 4G simulation

**Estimate:** 2 points
**Priority:** Must
**Owns:** `packages/web/src/App.tsx`, `packages/web/src/styles/reset.css`, `packages/web/src/styles/global.css`, `packages/web/src/main.tsx` (replaces stub from S-001)
**Depends on:** S-001

---

#### S-051: WebSocket client

**As the** client, **I want** a typed WebSocket wrapper with reconnect and exponential backoff, **so that** dropped connections recover quickly.

**Acceptance criteria:**

- [ ] `connect(url, handlers)` returns an object with `send(msg)` and `close()`
- [ ] Reconnect with exponential backoff (250ms, 500ms, 1s, 2s, max 5s) until manually closed
- [ ] Outgoing messages validated against the shared `ClientMessage` schema before send
- [ ] Incoming messages validated against `ServerMessage` schema; invalid messages dropped with a console warning

**Estimate:** 5 points
**Priority:** Must
**Owns:** `packages/web/src/lib/socket.ts`, `packages/web/src/lib/socket.test.ts`
**Depends on:** S-003

---

#### S-052: Client state store

**As the** client, **I want** a store that holds the latest server state and exposes selectors, **so that** screens render reactively.

**Acceptance criteria:**

- [ ] Zustand store with `setServerState`, `getServerState`
- [ ] Selectors for `phase`, `players`, `myPlayer`, `currentRound`, `scores`
- [ ] No client-side authoritative logic - the store is a mirror

**Estimate:** 3 points
**Priority:** Must
**Owns:** `packages/web/src/state/store.ts`, `packages/web/src/state/selectors.ts`, `packages/web/src/state/store.test.ts`
**Depends on:** S-002

---

#### S-053: Landscape enforcement

**As a** player, **I want** the app to insist on landscape on my phone, **so that** the UI is laid out correctly.

**Acceptance criteria:**

- [ ] If portrait detected, full-screen overlay with rotate-your-device icon
- [ ] On orientation change, overlay disappears within 500ms
- [ ] Honours desktop browsers (treat as always-landscape)
- [ ] Wake-lock requested where supported, silent fallback otherwise

**Estimate:** 3 points
**Priority:** Must
**Owns:** `packages/web/src/lib/orientation.ts`, `packages/web/src/lib/orientation.test.ts`, `packages/web/src/components/RotateOverlay.tsx`, `packages/web/src/components/RotateOverlay.test.tsx`
**Depends on:** S-050

---

#### S-054: Phase-driven router

**As the** client, **I want** the current screen chosen by the server-pushed `phase`, **so that** all clients stay in lockstep without client routing logic.

**Acceptance criteria:**

- [ ] A `<PhaseRouter />` component reads `phase` from the store and renders the right screen stub
- [ ] Unknown phases render a friendly fallback
- [ ] Screen stubs are placeholders in this story; real screens come in E-007

**Estimate:** 3 points
**Priority:** Must
**Owns:** `packages/web/src/PhaseRouter.tsx`, `packages/web/src/screens/index.ts`, `packages/web/src/screens/_stubs/*` (one stub file per phase)
**Depends on:** S-052
**Notes:** Each E-007 story replaces one stub file. Stub files in `_stubs/` keep this story's ownership clean.

---

#### S-055: Design tokens and base components

**As a** UI developer, **I want** typography, colour and spacing tokens plus a small base-component set, **so that** screens look consistent without each defining its own styles.

**Acceptance criteria:**

- [ ] Tokens exported as CSS variables
- [ ] Components: `Button`, `TextInput`, `PlayerChip`, `Countdown`, `Card`, `Heading`
- [ ] All components tested for landscape layout at 360x720 phone size
- [ ] Storybook out of scope; visual smoke tests via Playwright are sufficient

**Estimate:** 5 points
**Priority:** Must
**Owns:** `packages/web/src/styles/tokens.css`, `packages/web/src/components/Button.tsx`, `packages/web/src/components/TextInput.tsx`, `packages/web/src/components/PlayerChip.tsx`, `packages/web/src/components/Countdown.tsx`, `packages/web/src/components/Card.tsx`, `packages/web/src/components/Heading.tsx`, plus matching `.test.tsx` files for each
**Depends on:** S-050

---

## Epic: E-004 - Onboarding and lobby

**Objective:** Players can create or join a session, see each other in a lobby and start the game.

### Stories

#### S-020: Create-session handler

**As the** server, **I want** to accept a `POST /sessions` and a follow-up `join` WS message from the host, **so that** the host is registered as the first player.

**Acceptance criteria:**

- [ ] `POST /sessions` returns `{ code, joinUrl, hostPlayerId, hostToken }`
- [ ] Session is created in `lobby` phase
- [ ] Per-IP rate limit (configurable; default 10/min) returns 429
- [ ] Zod-validates input

**Estimate:** 3 points
**Priority:** Must
**Owns:** `packages/server/src/http/handlers/create-session.ts`, `packages/server/src/http/handlers/create-session.test.ts`
**Depends on:** S-010, S-016, S-004

---

#### S-021: Join-session handler

**As the** server, **I want** to handle a `join` WS message, **so that** players are added to the lobby.

**Acceptance criteria:**

- [ ] Validates name length (1-16) and uniqueness within the session
- [ ] Enforces `MAX_PLAYERS` cap with a typed error reply
- [ ] Adds the player via `PLAYER_JOIN` action
- [ ] Triggers a broadcast

**Estimate:** 3 points
**Priority:** Must
**Owns:** `packages/server/src/ws/handlers/join.ts`, `packages/server/src/ws/handlers/join.test.ts`
**Depends on:** S-014, S-015, S-011

---

#### S-022: Leave-session handler

**As the** server, **I want** to handle a `leave` WS message and clean disconnect, **so that** the lobby shrinks correctly.

**Acceptance criteria:**

- [ ] Explicit leave removes the player immediately
- [ ] Disconnect without leave starts the grace window (see S-070)
- [ ] If the host leaves during lobby, role transfers to next-joined player (or session cancels if none)

**Estimate:** 3 points
**Priority:** Must
**Owns:** `packages/server/src/ws/handlers/leave.ts`, `packages/server/src/ws/handlers/leave.test.ts`
**Depends on:** S-014, S-015, S-011

---

#### S-023: Start-game handler

**As the** server, **I want** a `start_game` WS message accepted only from the host and only with >=3 players, **so that** games begin under valid conditions.

**Acceptance criteria:**

- [ ] Rejects non-host with a typed error
- [ ] Rejects below `MIN_PLAYERS`
- [ ] Calls `START_GAME` action, then immediately begins round 1 via the round runner (S-030)
- [ ] Broadcasts the new phase

**Estimate:** 3 points
**Priority:** Must
**Owns:** `packages/server/src/ws/handlers/start-game.ts`, `packages/server/src/ws/handlers/start-game.test.ts`
**Depends on:** S-014, S-015, S-011, S-030 (soft - can be stubbed and wired by S-030)

---

#### S-060: Landing screen

**As a** player, **I want** a landing screen with "Start a game" and "Join a game", **so that** I can pick my flow.

**Acceptance criteria:**

- [ ] Two large buttons, landscape layout
- [ ] Remembers display name from localStorage and pre-fills downstream forms
- [ ] No network calls on this screen

**Estimate:** 2 points
**Priority:** Must
**Owns:** `packages/web/src/screens/Landing.tsx`, `packages/web/src/screens/Landing.test.tsx`
**Depends on:** S-054, S-055

---

#### S-061: Create-game flow

**As a** host, **I want** to enter my name and create a session, **so that** I land in the lobby with a QR code.

**Acceptance criteria:**

- [ ] POSTs to `/sessions`, stores `hostToken` and `playerId`
- [ ] Opens the WebSocket and sends `join`
- [ ] On success, `PhaseRouter` switches to the lobby screen automatically (no manual navigation)
- [ ] Error states surfaced inline (rate limited, server down)

**Estimate:** 3 points
**Priority:** Must
**Owns:** `packages/web/src/screens/CreateGame.tsx`, `packages/web/src/screens/CreateGame.test.tsx`, `packages/web/src/lib/sessionClient.ts`, `packages/web/src/lib/sessionClient.test.ts`
**Depends on:** S-051, S-060, S-020

---

#### S-062: Join-game flow

**As a** player, **I want** to enter a code (or be deep-linked via QR) and a name, **so that** I land in the lobby.

**Acceptance criteria:**

- [ ] Reads code from URL query (`?code=ABC123`) if present, otherwise prompts
- [ ] Validates code length and charset client-side
- [ ] Sends `join` over WS once connected
- [ ] Surfaces server-side errors: not-found, full, name-taken, expired

**Estimate:** 3 points
**Priority:** Must
**Owns:** `packages/web/src/screens/JoinGame.tsx`, `packages/web/src/screens/JoinGame.test.tsx`
**Depends on:** S-051, S-060, S-021

---

## Epic: E-005 - Game loop

**Objective:** The full round cycle works end to end: question distribution, in-person discussion, voting, lock-in, reveal, scoring, next round.

### Stories

#### S-030: Round runner (server)

**As the** server, **I want** a round-runner module that picks impostor and question pair, schedules timers and emits state, **so that** game logic is centralised.

**Acceptance criteria:**

- [ ] `beginRound(session)` mutates state via reducer
- [ ] Picks impostor with uniform random, avoiding immediate repeats where possible
- [ ] Picks question pair without repeats inside a single game
- [ ] Transitions the phase to `answering` once distribution is complete
- [ ] Emits a state broadcast

**Estimate:** 5 points
**Priority:** Must
**Owns:** `packages/server/src/game/round-runner.ts`, `packages/server/src/game/round-runner.test.ts`, `packages/server/src/game/random.ts`
**Depends on:** S-011, S-015, S-006

---

#### S-031: Question loader

**As the** server, **I want** to load the question pool on startup and serve random pairs from it, **so that** the round runner has data.

**Acceptance criteria:**

- [ ] Loads `questions.json` once at boot and validates against the schema
- [ ] Exposes `pickPair(category, excludeIds)` API
- [ ] Throws on malformed JSON with a clear error

**Estimate:** 2 points
**Priority:** Must
**Owns:** `packages/server/src/content/question-loader.ts`, `packages/server/src/content/question-loader.test.ts`
**Depends on:** S-006

---

#### S-032: Per-player state projection

**As the** server, **I want** the broadcaster to send each player only their own question during a round, **so that** the impostor question stays private.

**Acceptance criteria:**

- [ ] `projectStateForPlayer(state, playerId)` returns a state where the question field is the player's own
- [ ] Other players' question contents are omitted
- [ ] Tested with the impostor and a regular player

**Estimate:** 3 points
**Priority:** Must
**Owns:** extends `packages/server/src/state/project-state.ts` from S-015. **This story must be sequenced after S-015 and cannot run in parallel with it.**
**Depends on:** S-015, S-030
**Notes:** This is the one place where two stories deliberately share a file. To respect ownership rules, S-015 ships the projection function as a stub (returns full state) and S-032 replaces the body.

---

#### S-033: Ready-for-vote handler

**As the** server, **I want** a `ready_for_vote` WS message accepted only during the `showing_answers` phase, **so that** the vote phase begins when everyone has finished discussing.

**Acceptance criteria:**

- [ ] Records ready flag per player
- [ ] Rejects messages outside the `showing_answers` phase
- [ ] When all connected players are ready, transitions to `voting` via `PLAYER_READY` + `BEGIN_VOTING` actions
- [ ] A `DISCUSSION_READY_TIMEOUT_MS` timer also advances to voting if not all players are ready
- [ ] Broadcasts after each ready

**Estimate:** 3 points
**Priority:** Must
**Owns:** `packages/server/src/ws/handlers/ready-for-vote.ts`, `packages/server/src/ws/handlers/ready-for-vote.test.ts`
**Depends on:** S-014, S-015, S-011, S-091

---

#### S-034: Cast-vote handler

**As the** server, **I want** a `cast_vote` and `lock_vote` WS message pair, **so that** players can preview and confirm their suspect choice.

**Acceptance criteria:**

- [ ] `cast_vote` records a tentative vote (not locked); does not advance phase
- [ ] `lock_vote` locks the vote; subsequent vote messages from that player are rejected
- [ ] Self-votes rejected unless v2 rules allow them (currently rejected per PRD)
- [ ] Lock count broadcast on each lock

**Estimate:** 5 points
**Priority:** Must
**Owns:** `packages/server/src/ws/handlers/cast-vote.ts`, `packages/server/src/ws/handlers/cast-vote.test.ts`, `packages/server/src/ws/handlers/lock-vote.ts`, `packages/server/src/ws/handlers/lock-vote.test.ts`
**Depends on:** S-014, S-015, S-011, S-033

---

#### S-035: Vote countdown and timeout

**As the** server, **I want** a 90-second voting window with a server-driven 3-2-1 countdown, **so that** all clients land on reveal simultaneously.

**Acceptance criteria:**

- [ ] When all players have locked, schedule reveal after `REVEAL_COUNTDOWN_MS`
- [ ] If timeout elapses with un-locked players, mark them as abstained and proceed
- [ ] Countdown ticks broadcast to clients as part of state

**Estimate:** 5 points
**Priority:** Must
**Owns:** `packages/server/src/game/vote-timer.ts`, `packages/server/src/game/vote-timer.test.ts`
**Depends on:** S-034

---

#### S-036: Reveal and scoring

**As the** server, **I want** to compute the round result and update scores, **so that** the reveal screen has accurate data.

**Acceptance criteria:**

- [ ] Determines impostor identification by strict plurality on locked votes
- [ ] Ties count as impostor win (per PRD)
- [ ] Awards points: 1 to each non-impostor locked-voter on group win, 1 to impostor on impostor win
- [ ] Updates scores via `REVEAL_ROUND` action and broadcasts

**Estimate:** 5 points
**Priority:** Must
**Owns:** `packages/server/src/game/scoring.ts`, `packages/server/src/game/scoring.test.ts`
**Depends on:** S-011, S-035

---

#### S-064: Answer entry screen (client)

**As a** player, **I want** to see my question privately and type a short answer in landscape, **so that** I can submit it for the group to see.

**Acceptance criteria:**

- [ ] Reads `myQuestion` from projected state and renders it at minimum 24px
- [ ] Single-line answer input with live character counter; soft cap at `ANSWER_MAX_CHARS`
- [ ] Hide-toggle to obscure the question text from people glancing over
- [ ] "Submit" action sends `submit_answer`; input becomes read-only and shows a "Submitted" state
- [ ] Indicator showing how many other players have submitted
- [ ] Soft countdown reflecting `ANSWER_TIMEOUT_MS` from server-pushed state

**Estimate:** 5 points
**Priority:** Must
**Owns:** `packages/web/src/screens/AnswerEntry.tsx`, `packages/web/src/screens/AnswerEntry.test.tsx`
**Depends on:** S-054, S-055, S-090

---

#### S-065: Vote screen (client)

**As a** player, **I want** to tap a suspect and then confirm, **so that** I don't lock the wrong vote by accident.

**Acceptance criteria:**

- [ ] Renders other players as tappable chips
- [ ] First tap previews (sends `cast_vote`)
- [ ] "Lock in" button sends `lock_vote`
- [ ] Locked state is visually unmistakable
- [ ] Live counter of how many players have locked

**Estimate:** 5 points
**Priority:** Must
**Owns:** `packages/web/src/screens/Vote.tsx`, `packages/web/src/screens/Vote.test.tsx`
**Depends on:** S-054, S-055, S-034

---

#### S-066: Reveal screen (client)

**As a** player, **I want** a dramatic reveal of the impostor and a quick score update, **so that** the round feels satisfying.

**Acceptance criteria:**

- [ ] 3-2-1 countdown synced to server-pushed countdown ticks
- [ ] Reveal animation showing impostor name and both questions
- [ ] Scoreboard delta visible
- [ ] Auto-advance to next round after 8s; skippable by the host

**Estimate:** 5 points
**Priority:** Must
**Owns:** `packages/web/src/screens/Reveal.tsx`, `packages/web/src/screens/Reveal.test.tsx`
**Depends on:** S-054, S-055, S-036

---

#### S-067: Scoreboard component

**As a** player, **I want** a compact running scoreboard, **so that** I can track the game.

**Acceptance criteria:**

- [ ] Sorted by points desc, then join order
- [ ] Highlights current leader
- [ ] Used by Reveal and Game Over screens

**Estimate:** 3 points
**Priority:** Must
**Owns:** `packages/web/src/components/Scoreboard.tsx`, `packages/web/src/components/Scoreboard.test.tsx`
**Depends on:** S-055

---

#### S-090: Submit-answer handler (server)

**As the** server, **I want** a `submit_answer` WS message handler that records each player's answer for the current round, **so that** the show-answers phase has the data it needs.

**Acceptance criteria:**

- [ ] Accepts `submit_answer` only during the `answering` phase
- [ ] Validates answer string length against `ANSWER_MAX_CHARS`; hard-rejects oversized payloads
- [ ] Records the answer via `SUBMIT_ANSWER` action; further submissions from the same player for the round are rejected
- [ ] Triggers a broadcast on each submit (lock count, not the answer contents until reveal)
- [ ] Does not transmit any player's answer to other players until the show-answers transition fires

**Estimate:** 3 points
**Priority:** Must
**Owns:** `packages/server/src/ws/handlers/submit-answer.ts`, `packages/server/src/ws/handlers/submit-answer.test.ts`
**Depends on:** S-014, S-015, S-011, S-030

---

#### S-091: Answering phase transition

**As the** server, **I want** to advance from `answering` to `showing_answers` when all connected players have submitted or the answer timer elapses, **so that** the round progresses reliably.

**Acceptance criteria:**

- [ ] Watches submissions per round
- [ ] When every connected player has submitted, immediately transitions via `BEGIN_SHOWING_ANSWERS`
- [ ] When `ANSWER_TIMEOUT_MS` elapses, late or missing answers are stored as a single placeholder character (e.g. "?") and the phase advances anyway
- [ ] Broadcasts the new phase; per-player projection now reveals own answer (consumed by S-092)
- [ ] Timer is cancellable on round reset or session expiry

**Estimate:** 5 points
**Priority:** Must
**Owns:** `packages/server/src/game/answer-collector.ts`, `packages/server/src/game/answer-collector.test.ts`
**Depends on:** S-011, S-015, S-030, S-090
**Notes:** Mirrors the structure of S-035 (vote-timer). The placeholder-character rule is deliberate so the impostor cannot be identified by an empty answer.

---

#### S-092: Show-answers screen (client)

**As a** player, **I want** my own answer displayed in big landscape type once everyone has submitted, **so that** I can hold up my phone for the group to read.

**Acceptance criteria:**

- [ ] Renders when `phase === 'showing_answers'`
- [ ] Shows the player's question in smaller type at the top (memory aid)
- [ ] Shows the player's own answer in body type of at least 36px
- [ ] Does not show any other player's answer on this device
- [ ] "Ready to vote" button sends `ready_for_vote`
- [ ] Live indicator of how many other players have signalled ready
- [ ] Identical visual styling for the impostor and for non-impostor players (verified by a snapshot test that diffs both projections)

**Estimate:** 3 points
**Priority:** Must
**Owns:** `packages/web/src/screens/ShowAnswers.tsx`, `packages/web/src/screens/ShowAnswers.test.tsx`
**Depends on:** S-054, S-055, S-091

---

## Epic: E-006 - Win condition, expiry and rematch

**Objective:** Games end correctly, idle sessions clean themselves up and players can rematch.

### Stories

#### S-040: End-game evaluation

**As the** server, **I want** to detect end-of-game and broadcast a `finished` phase, **so that** clients can render the game-over screen.

**Acceptance criteria:**

- [ ] After round 10 is revealed, transition to `finished`
- [ ] Compute final standings with tie detection
- [ ] If tie, immediately schedule a sudden-death round (R2 - flag for v1 as TODO)
- [ ] Persist final standings for the retention window

**Estimate:** 3 points
**Priority:** Must
**Owns:** `packages/server/src/game/end-game.ts`, `packages/server/src/game/end-game.test.ts`
**Depends on:** S-036

---

#### S-041: Session expiry timers

**As the** server, **I want** background timers to expire idle sessions, **so that** they don't leak.

**Acceptance criteria:**

- [ ] Empty lobby expires after `LOBBY_EMPTY_EXPIRY_MS`
- [ ] Populated lobby with no start expires after `LOBBY_IDLE_EXPIRY_MS`
- [ ] Mid-game with no activity expires after `MID_GAME_SILENCE_EXPIRY_MS`
- [ ] On expiry, broadcasts `session_ended` and removes from the store

**Estimate:** 5 points
**Priority:** Must
**Owns:** `packages/server/src/state/expiry.ts`, `packages/server/src/state/expiry.test.ts`
**Depends on:** S-010, S-015

---

#### S-042: Post-game retention

**As the** server, **I want** finished sessions to stick around briefly, **so that** late re-fetches of final scores succeed.

**Acceptance criteria:**

- [ ] Finished sessions remain readable for `POST_GAME_RETENTION_MS`
- [ ] Reconnects to finished sessions get the final standings
- [ ] After retention, the session is purged

**Estimate:** 2 points
**Priority:** Should
**Owns:** extends `packages/server/src/state/expiry.ts` - **must follow S-041 sequentially.**
**Depends on:** S-041
**Notes:** Same shared-file caveat as S-032: S-041 ships a stub for retention, S-042 fills it in.

---

#### S-043: Rematch handler

**As the** server, **I want** a `request_rematch` WS message that resets scores and round count while keeping the player roster, **so that** the group can replay without rejoining.

**Acceptance criteria:**

- [ ] Only host can request rematch
- [ ] Resets scores, round number, question-exclusion list
- [ ] Transitions phase back to `lobby` with the same roster
- [ ] Broadcasts new state

**Estimate:** 3 points
**Priority:** Should
**Owns:** `packages/server/src/ws/handlers/request-rematch.ts`, `packages/server/src/ws/handlers/request-rematch.test.ts`
**Depends on:** S-014, S-040

---

#### S-068: Game-over screen

**As a** player, **I want** a final standings screen with a rematch button, **so that** I can see who won and play again.

**Acceptance criteria:**

- [ ] Scoreboard with podium for top 3
- [ ] "Rematch" button visible only to host, sends `request_rematch`
- [ ] "Leave" button returns the player to landing

**Estimate:** 3 points
**Priority:** Must
**Owns:** `packages/web/src/screens/GameOver.tsx`, `packages/web/src/screens/GameOver.test.tsx`
**Depends on:** S-054, S-055, S-067, S-040

---

#### S-069: Session-ended screen

**As a** player, **I want** a clear message when the session ends unexpectedly, **so that** I'm not stuck on a blank screen.

**Acceptance criteria:**

- [ ] Renders when `phase === 'cancelled'` or session_ended message arrives
- [ ] Explains the reason: expired, host cancelled, error
- [ ] "Back to landing" button clears local session state

**Estimate:** 2 points
**Priority:** Must
**Owns:** `packages/web/src/screens/SessionEnded.tsx`, `packages/web/src/screens/SessionEnded.test.tsx`
**Depends on:** S-054, S-055

---

## Epic: E-007 - Client screens and polish

**Note:** Stories S-060 to S-069 already live under the epics that introduce their server counterparts (E-004, E-005, E-006). This epic is reserved in the overview for accounting and contains the polish-only stories below.

#### S-063: Lobby screen

**As the** host or a player, **I want** the lobby to show the live roster, QR code (host only) and short code, **so that** the group can gather.

**Acceptance criteria:**

- [ ] Host view: large QR code + short code + roster + "Start game" (disabled until 3+ players)
- [ ] Player view: roster + "Waiting for host" hint after 30s
- [ ] QR encodes the join URL with the code as a query param
- [ ] Tapping the QR enlarges it for cross-table scanning

**Estimate:** 5 points
**Priority:** Must
**Owns:** `packages/web/src/screens/Lobby.tsx`, `packages/web/src/screens/Lobby.test.tsx`, `packages/web/src/lib/qrcode.ts`, `packages/web/src/lib/qrcode.test.ts`
**Depends on:** S-054, S-055, S-021

---

## Epic: E-008 - Hardening and quality

**Objective:** Reconnect, rate limiting, validation, error recovery, load test. All P2 - the MVP works without these but they protect launch quality.

### Stories

#### S-070: Reconnect grace window

**As the** server, **I want** disconnected players to be retained for a grace window, **so that** brief network blips don't end their game.

**Acceptance criteria:**

- [ ] 30s grace in lobby, 60s grace mid-game
- [ ] Player shown as "reconnecting" to others during grace
- [ ] On reconnect with same `playerId` + `playerToken`, state is restored
- [ ] On grace expiry, player is removed and broadcast updated

**Estimate:** 5 points
**Priority:** Should
**Owns:** `packages/server/src/state/reconnect.ts`, `packages/server/src/state/reconnect.test.ts`
**Depends on:** S-012, S-022

---

#### S-071: Message validation hardening

**As a** maintainer, **I want** fuzz tests on the WS message parser, **so that** the server doesn't crash on garbage input.

**Acceptance criteria:**

- [ ] Fuzz test that sends random binary, oversized and malformed JSON to the dispatcher
- [ ] Server never throws unhandled errors
- [ ] All rejections produce a structured error message back

**Estimate:** 3 points
**Priority:** Should
**Owns:** `packages/server/src/ws/dispatcher.fuzz.test.ts`
**Depends on:** S-014

---

#### S-072: Rate limit on session creation

**As a** maintainer, **I want** per-IP rate limiting on `POST /sessions`, **so that** abuse is contained.

**Acceptance criteria:**

- [ ] In-memory token bucket per IP
- [ ] Configurable rate via env (default 10/min)
- [ ] 429 response with `Retry-After`

**Estimate:** 2 points
**Priority:** Should
**Owns:** `packages/server/src/http/rate-limit.ts`, `packages/server/src/http/rate-limit.test.ts`
**Depends on:** S-020

---

#### S-073: Client error boundary and reconnect UX

**As a** player, **I want** the app to recover gracefully from disconnects and unexpected errors, **so that** I don't have to refresh.

**Acceptance criteria:**

- [ ] React error boundary at the App root
- [ ] Disconnect banner shown during reconnect attempts
- [ ] On unrecoverable error, a "Reload" prompt is shown rather than a blank screen

**Estimate:** 2 points
**Priority:** Should
**Owns:** `packages/web/src/components/ErrorBoundary.tsx`, `packages/web/src/components/DisconnectBanner.tsx`, plus their `.test.tsx`
**Depends on:** S-051

---

#### S-074: End-to-end test for happy path

**As a** maintainer, **I want** a Playwright test that runs a 3-player game to completion, **so that** regressions are caught.

**Acceptance criteria:**

- [ ] Three browser contexts simulate three players
- [ ] Test covers create, join, start, one round through reveal, scoring update
- [ ] Runs in CI

**Estimate:** 5 points
**Priority:** Should
**Owns:** `tests/e2e/happy-path.spec.ts`, `tests/e2e/fixtures.ts`, `playwright.config.ts`
**Depends on:** S-066, S-067, S-074 has soft dependency on most server and client stories being complete

---

#### S-075: Load test harness

**As a** maintainer, **I want** an Artillery (or k6) script that simulates 200 concurrent sessions, **so that** capacity is verified before launch.

**Acceptance criteria:**

- [ ] Script spins up 200 simulated sessions of 5 players each
- [ ] Measures WS latency p50/p95/p99
- [ ] Runs against a deployed staging instance

**Estimate:** 3 points
**Priority:** Could
**Owns:** `tests/load/scenario.yml`, `tests/load/README.md`
**Depends on:** none (server only)

---

## Estimation Summary

| Confidence | Story count | Points |
| ---------- | ----------- | ------ |
| High       | 43          | 123    |
| Medium     | 15          | 61     |
| Low        | 3           | 15     |

### Low-confidence estimates (need team review)

| Story | Estimate | Reason for low confidence                                                                |
| ----- | -------- | ---------------------------------------------------------------------------------------- |
| S-011 | 8 pts    | The reducer's surface area is large; concrete shape will emerge during implementation    |
| S-035 | 5 pts    | Timer synchronisation across clients can hide subtle bugs; may need an extra polish pass |
| S-070 | 5 pts    | Reconnect semantics interact with several handlers and could grow during implementation  |

## Dependency Map

### Critical path

S-001 → S-002 → S-003 → S-010 → S-011 → S-013 → S-014 → S-015 → S-030 → S-090 → S-091 → S-033 → S-034 → S-035 → S-036 → S-040 → S-066 (visible reveal) → S-068 (game over)

This is the slowest serial chain. Most other work can fan out around it.

### Hot dependencies (block the most downstream stories)

| Story        | Blocks                                        |
| ------------ | --------------------------------------------- |
| S-001        | every other story                             |
| S-002        | S-003, S-004, S-006, S-010-S-016, S-050-S-055 |
| S-003        | S-014, S-051, every WS handler                |
| S-011        | every server handler                          |
| S-014, S-015 | every WS handler                              |
| S-054        | every client screen                           |
| S-055        | every client screen                           |

### Shared-file exceptions (deliberately sequenced)

| Story pair    | Shared file                                  | Resolution                                                                           |
| ------------- | -------------------------------------------- | ------------------------------------------------------------------------------------ |
| S-015 ↔ S-032 | `packages/server/src/state/project-state.ts` | S-015 ships a stub returning the full state. S-032 replaces the body. Sequential.    |
| S-041 ↔ S-042 | `packages/server/src/state/expiry.ts`        | S-041 ships an expiry skeleton with a retention TODO. S-042 fills it in. Sequential. |

All other stories own disjoint files and can run concurrently with anything else in their wave.

### External dependencies

| Dependency                                                        | Owner | Status         | Blocks               |
| ----------------------------------------------------------------- | ----- | -------------- | -------------------- |
| Hosting provider for staging (Fly.io, Railway, Render or similar) | TBD   | Not yet chosen | S-075                |
| Domain name                                                       | TBD   | Not yet chosen | Launch               |
| Editorial review of question pool                                 | TBD   | Not started    | S-006 final sign-off |

### Architectural decisions needed before implementation

| Decision                                                      | Affects             | Suggested deadline |
| ------------------------------------------------------------- | ------------------- | ------------------ |
| Node vs Bun runtime                                           | S-001, S-013, S-016 | Before Wave 1      |
| Vanilla `ws` vs Fastify-WebSocket vs Socket.io                | S-013, S-014, S-015 | Before Wave 2      |
| Zustand vs minimal custom store on client                     | S-052               | Before Wave 2      |
| Whether the question pool is editorial or generated           | S-006               | Before Wave 1      |
| Hosting target (affects ENV plumbing and reconnect behaviour) | S-016, S-075        | Before launch      |

## Build-phase handoff notes

For the Build phase agents:

1. **Read order:** read `docs/PRD.md`, then this backlog, then `packages/shared/src` before writing any code.
2. **Single-writer rule:** an agent assigned a story is the only writer to that story's `Owns` list. Any change outside that list is a backlog bug; flag it instead of editing.
3. **Contract-first:** never invent a message or HTTP shape on the fly. If you need one, propose an extension to `packages/shared` as a separate story.
4. **State direction:** the server is authoritative. Client stories must not implement game logic. If a story tempts you to, push the logic to the server and consume a state field instead.
5. **Tests are part of the story:** every story's `Owns` list includes its own tests. Story is not done until tests pass and CI is green.

## Revision History

| Version | Date       | Changes                                                                                                                                                                                  | Author       |
| ------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| 0.1     | 2026-05-19 | Initial backlog generated from PRD v0.1                                                                                                                                                  | Alex Navarro |
| 0.2     | 2026-05-19 | Added answer submission and show-answers mechanic (S-090, S-091, S-092); reworked S-064; updated schemas, constants, reducer, round-runner and ready-for-vote stories; bumped phase enum | Alex Navarro |
