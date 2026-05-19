# Architecture: Impostor Party Game Web App

**Version:** 0.1
**Status:** Draft
**Author:** Alex Navarro
**Last updated:** 2026-05-19
**Generated from:** `docs/PRD.md` v0.2, `docs/BACKLOG.md` v0.2

## 1. Executive summary

The Impostor app is a single-process, real-time multiplayer web game. The server is the sole authority on game state and pushes state snapshots to every connected client over WebSockets. The client is a thin React app that renders whatever phase the server says it is in. Sessions live in process memory; there is no database in v1. The system is sized to run on a single small VM and is deliberately built so that v2 horizontal scaling is a localised change.

Three architectural commitments shape every decision:

1. **Server authoritative, client reactive.** No game logic on the client. The client is a renderer of server-pushed state.
2. **Contracts in `packages/shared`.** WebSocket messages, HTTP DTOs and domain types are defined once with Zod, derived to TypeScript, consumed identically on both sides. This is what allows server and client agents to work in parallel without coordination.
3. **One file, one writer.** The module map is designed so that no two backlog stories edit the same file. Where two stories must touch the same module, they are sequenced in the backlog and noted as shared-file exceptions.

## 2. Locked tech-stack decisions

These resolve the open architectural decisions flagged in the backlog. Detailed reasoning is in §13 (ADRs).

| Concern                | Decision                             | Alternatives considered             |
| ---------------------- | ------------------------------------ | ----------------------------------- |
| Server runtime         | Node.js 20 LTS                       | Bun, Deno                           |
| HTTP framework         | Fastify 4                            | Native `http`, Express, Hono        |
| WebSocket library      | `ws` 8 (via `@fastify/websocket`)    | Socket.io, `uWebSockets.js`         |
| Schema and validation  | Zod 3                                | TypeBox, Yup, io-ts                 |
| Client framework       | React 18 + Vite 5                    | SolidJS, Preact, Svelte             |
| Client state           | Zustand 4                            | Custom store, Redux Toolkit, Jotai  |
| Styling                | CSS modules with CSS variables       | Tailwind, styled-components         |
| Package manager        | pnpm with workspaces                 | npm, yarn, Bun workspaces           |
| Test runner            | Vitest 1 + Playwright 1              | Jest, Cypress                       |
| Hosting                | Fly.io single region, single VM (v1) | Render, Railway, AWS Fargate        |
| Process model          | Single Node process; no clustering   | Node cluster, PM2, Docker scale-out |
| State persistence (v1) | In-memory only                       | SQLite, Redis, Postgres             |

## 3. System context

```mermaid
flowchart LR
  subgraph Devices
    H[Host phone]
    P1[Player phone 1]
    P2[Player phone 2]
    PN[Player phone N]
  end

  subgraph Edge
    CDN[(Static asset CDN<br/>Fly Anycast)]
  end

  subgraph Server [Fly.io VM - single region]
    HTTP[Fastify HTTP]
    WS[Fastify WebSocket]
    GAME[(In-memory<br/>session store)]
    LOG[(stdout logs)]
  end

  H -- HTTPS --> CDN
  P1 -- HTTPS --> CDN
  P2 -- HTTPS --> CDN
  PN -- HTTPS --> CDN
  CDN -- HTTPS --> HTTP

  H -- WSS --> WS
  P1 -- WSS --> WS
  P2 -- WSS --> WS
  PN -- WSS --> WS

  HTTP <--> GAME
  WS <--> GAME
  HTTP --> LOG
  WS --> LOG
```

**Trust boundaries:** the client is untrusted. Every state transition is gated by server-side validation. The client receives only the state slice it is allowed to see (per-player projection).

## 4. Logical component view

```mermaid
flowchart TB
  subgraph shared [packages/shared]
    DOMAIN[Domain types]
    MSG[WS message schemas]
    DTO[HTTP DTO schemas]
    CONST[Constants]
  end

  subgraph server [packages/server]
    HTTPSV[HTTP server]
    WSGW[WS gateway]
    DISP[Message dispatcher]
    HND[Handlers]
    REDU[Reducer]
    STORE[Session store]
    BCAST[Broadcaster]
    PROJ[State projector]
    TIMERS[Timer subsystem]
    QLOADER[Question loader]
    EXPIRY[Expiry timers]
  end

  subgraph web [packages/web]
    APP[App shell]
    SOCK[WS client]
    STATE[Zustand store]
    ROUTER[Phase router]
    SCREENS[Screens]
    COMPS[Base components]
  end

  shared --> server
  shared --> web

  HTTPSV --> STORE
  WSGW --> DISP
  DISP --> HND
  HND --> REDU
  REDU --> STORE
  STORE --> BCAST
  BCAST --> PROJ
  TIMERS --> REDU
  EXPIRY --> STORE
  QLOADER --> REDU

  SOCK --> STATE
  STATE --> ROUTER
  ROUTER --> SCREENS
  SCREENS --> COMPS
  SCREENS --> SOCK
```

## 5. Server architecture

### 5.1 Process model

A single Node 20 process. One event loop. No worker threads, no clustering. Every active session lives in the same process memory, addressed by short code. This is sufficient for v1's target capacity (200 concurrent sessions, ~1000 connected clients on a small VM) and removes an entire category of cross-process coordination problems.

Forward path: when a single VM is no longer enough, sessions are pinned to a node by their short code (consistent hash) and the WS gateway routes the incoming connection to the owning node. See §10.2 for the migration plan.

### 5.2 Module map

Paths are relative to repo root. The "owner" column lists the backlog story that owns the file (see `docs/BACKLOG.md`).

| Module                       | Path                                                  | Owner         |
| ---------------------------- | ----------------------------------------------------- | ------------- |
| HTTP server                  | `packages/server/src/http/server.ts`                  | S-016         |
| HTTP handler: create session | `packages/server/src/http/handlers/create-session.ts` | S-020         |
| HTTP rate limit              | `packages/server/src/http/rate-limit.ts`              | S-072         |
| WS server bootstrap          | `packages/server/src/ws/server.ts`                    | S-013         |
| WS dispatcher                | `packages/server/src/ws/dispatcher.ts`                | S-014         |
| WS broadcaster               | `packages/server/src/ws/broadcaster.ts`               | S-015         |
| WS handler: join             | `packages/server/src/ws/handlers/join.ts`             | S-021         |
| WS handler: leave            | `packages/server/src/ws/handlers/leave.ts`            | S-022         |
| WS handler: start-game       | `packages/server/src/ws/handlers/start-game.ts`       | S-023         |
| WS handler: submit-answer    | `packages/server/src/ws/handlers/submit-answer.ts`    | S-090         |
| WS handler: ready-for-vote   | `packages/server/src/ws/handlers/ready-for-vote.ts`   | S-033         |
| WS handler: cast-vote        | `packages/server/src/ws/handlers/cast-vote.ts`        | S-034         |
| WS handler: lock-vote        | `packages/server/src/ws/handlers/lock-vote.ts`        | S-034         |
| WS handler: request-rematch  | `packages/server/src/ws/handlers/request-rematch.ts`  | S-043         |
| Session store                | `packages/server/src/state/session-store.ts`          | S-010         |
| Reducer                      | `packages/server/src/state/reducer.ts`                | S-011         |
| Connection registry          | `packages/server/src/state/connection-registry.ts`    | S-012         |
| State projector              | `packages/server/src/state/project-state.ts`          | S-015 + S-032 |
| Expiry timers                | `packages/server/src/state/expiry.ts`                 | S-041 + S-042 |
| Reconnect                    | `packages/server/src/state/reconnect.ts`              | S-070         |
| Round runner                 | `packages/server/src/game/round-runner.ts`            | S-030         |
| Answer collector             | `packages/server/src/game/answer-collector.ts`        | S-091         |
| Vote timer                   | `packages/server/src/game/vote-timer.ts`              | S-035         |
| Scoring                      | `packages/server/src/game/scoring.ts`                 | S-036         |
| End-game                     | `packages/server/src/game/end-game.ts`                | S-040         |
| Question loader              | `packages/server/src/content/question-loader.ts`      | S-031         |
| Question pool                | `packages/server/data/questions.json`                 | S-006         |
| Process entry                | `packages/server/src/index.ts`                        | S-016         |

### 5.3 In-memory state model

Session state lives in a single `Map<shortCode, Session>` inside `SessionStore`. `Session` is plain data; mutation goes through the reducer. The reducer is pure (returns a new `Session` for every action) which keeps state transitions auditable and unit-testable without any infrastructure.

Logical shape (defined precisely in `packages/shared/src/types/domain.ts`):

```text
Session {
  code            short code, 6 alphanumeric uppercase
  createdAt       epoch ms
  phase           'lobby' | 'answering' | 'showing_answers' | 'voting' | 'revealing' | 'finished' | 'cancelled'
  hostPlayerId    Player.id
  players         Player[]
  roundIndex      0..9
  rounds          Round[]
  scores          Map<Player.id, number>
  lastActivityAt  epoch ms - drives expiry timers
}

Player {
  id              uuid v4 (server-generated)
  token           opaque secret used for reconnection
  name            1..16 chars
  connected       bool
  joinedAt        epoch ms
}

Round {
  index           0..9
  category        string (always 'random' in v1)
  groupQuestionId   id from questions.json
  impostorQuestionId id from questions.json
  impostorPlayerId  Player.id
  answers         Map<Player.id, string>           // populated during 'answering' and beyond
  readyForVote    Set<Player.id>                   // populated during 'showing_answers'
  votes           Map<Player.id, Player.id | null> // tentative votes
  lockedVotes     Map<Player.id, Player.id | null> // final votes
  outcome?        { winner: 'group' | 'impostor', scoreDelta: Map<Player.id, number> }
  startedAt       epoch ms
}
```

Memory budget: ~10 KB per session is a safe ceiling. 200 sessions ≈ 2 MB resident. Negligible.

### 5.4 Session manager

`SessionStore` owns creation, lookup, deletion and short-code allocation. Short codes are 6-char alphanumeric uppercase from a 32-character charset (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, excluding ambiguous characters). On collision, regenerate with a hard cap of 5 retries before returning an internal error.

The store also drives expiry. Each session carries `lastActivityAt`. A single interval (every 30 seconds) sweeps the store and applies expiry rules from `EXPIRY` constants. Sweeping is cheap because the store is in memory and bounded.

### 5.5 WebSocket gateway

`@fastify/websocket` provides the upgrade. The gateway route is `/ws/:code/:playerId?token=...`. On upgrade, it:

1. Verifies the session exists and is not expired.
2. Verifies the `playerId` is a member and the `token` matches.
3. Registers the socket in `ConnectionRegistry` (replacing any prior socket for that player).
4. Cancels any pending disconnect-grace timer for that player.
5. Pushes the current projected state to the new socket.

Connection limits are not enforced per-IP in v1 (rate limit is on session creation, which is the abusable surface).

### 5.6 Message dispatcher

Every inbound frame is parsed as JSON, validated against the `ClientMessage` Zod union, and routed to a handler by the `type` discriminator. Validation failures send a typed `error` reply and never throw. Handlers are registered in a map keyed by message type, so adding a new message means adding one handler file. This is the key to the agent-parallel design: each handler is its own file with its own test.

Each handler signature:

```text
(context: HandlerContext, message: T) => Promise<void>

HandlerContext {
  session: Session
  player: Player
  store: SessionStore
  registry: ConnectionRegistry
  broadcast: (session: Session) => void
  now: () => number     // injectable for tests
}
```

Handlers never write to the store directly. They compute an action, pass it to the reducer, write the resulting state back to the store and call `broadcast`. This invariant is enforced by ESLint (no direct `store.set()` calls outside the handler scaffolding) and by the test harness.

### 5.7 Broadcaster and per-player projection

`broadcast(session)` iterates every connection registered for the session, computes the per-player projection of the state and sends it as a `state` message. Projection rules in v1:

- Each player receives only their own `question` field (group question for non-impostors, impostor question for the impostor)
- During `answering`: players see how many others have submitted but not the answer text
- During `showing_answers`: each player sees only their own answer text. Other players' answers are omitted entirely from their projection.
- During `voting`: each player sees their own tentative vote and the count of locked votes, not who voted for whom
- During `revealing` and after: all locked votes and outcomes are public

The projector is pure: `projectStateForPlayer(state, playerId) => ClientVisibleState`. Two backlog stories deliberately share this file (S-015 ships the scaffold, S-032 fills in the projection rules); they are sequenced.

### 5.8 Timer subsystem

Game progression sometimes depends on real time (vote timeout, reveal countdown, answer timeout, discussion timeout, expiry). Each session may have at most one active "phase timer" plus the global expiry sweep. Phase timers are `setTimeout` handles stored on the session and cancelled on any phase transition. The reducer never reaches for `Date.now()` directly; callers pass `now` in, which keeps the reducer pure and tests deterministic.

Server-driven countdowns (e.g. 3-2-1 to reveal) are not multiple broadcasts. The server broadcasts the countdown's start timestamp and duration once; clients render the countdown locally. This avoids tying frame rate to network jitter.

### 5.9 Reducer

The reducer is a pure switch over actions. The action set is:

```text
PLAYER_JOIN | PLAYER_LEAVE | START_GAME | BEGIN_ROUND |
SUBMIT_ANSWER | BEGIN_SHOWING_ANSWERS | PLAYER_READY | BEGIN_VOTING |
VOTE_TENTATIVE | VOTE_LOCKED | REVEAL_ROUND | NEXT_ROUND |
END_GAME | CANCEL
```

Invariants the reducer enforces:

- Phase transitions only follow the legal graph (see §8)
- Player count stays within `[0, MAX_PLAYERS]`
- A player can submit an answer at most once per round
- A locked vote cannot be changed
- The same question pair is never selected twice within a single game

If an action is illegal for the current state, the reducer returns the state unchanged and emits a typed `error` to the calling handler. The handler then sends that error to the misbehaving client.

## 6. Client architecture

### 6.1 Bundle and runtime

Vite builds a single SPA bundle. No SSR, no service worker, no PWA in v1. Initial bundle target is < 200 KB gzipped (see NFR-003). The app is mounted from `packages/web/index.html` and served as static assets from `packages/web/dist` by Fastify in production.

### 6.2 State store

Zustand holds exactly one piece of state: the most recent `ClientVisibleState` pushed by the server, plus a small amount of "transport" state (connection status, last error). Components read via selectors. There is no client-derived game state.

```text
useGameStore.getState() = {
  connection: 'connecting' | 'open' | 'reconnecting' | 'closed'
  lastServerState: ClientVisibleState | null
  lastError: { code: string, message: string } | null
  localDraftAnswer: string             // pre-submit answer text
  localTentativeVote: PlayerId | null  // pre-lock vote
}
```

Local-only state (the partially-typed answer, the tentatively-selected suspect) lives in the store but never leaks into rendering of authoritative state. The store has two reducers: `onServerMessage(msg)` and `onUserAction(action)`. The first one mutates `lastServerState`; the second mutates only local drafts.

### 6.3 WebSocket client

A tiny wrapper around the browser `WebSocket` exposing `send(msg)` and `close()`. Outgoing messages are validated against `ClientMessage` before being sent (fail-fast in dev, drop with a console warning in prod). Incoming frames are parsed, validated against `ServerMessage`, and dispatched to the store. Invalid incoming frames are dropped silently and counted in an in-memory metric.

Reconnect strategy: exponential backoff with full jitter, base 250 ms, cap 5 s, never gives up unless the app explicitly calls `close()`. On reconnect, the client sends a no-op `resume` (which the server treats as a fresh connection); the server immediately pushes the current state. This is enough because the server is the source of truth and there is no client-side log to replay.

### 6.4 Phase-driven router

`<PhaseRouter />` reads `phase` from the store and mounts the matching screen. There is no react-router; no client URL routing for game phases (the URL is `/play?code=XXXXXX` for joiners and the host stays on `/`). This keeps cross-screen state simple: a phase change on the server is a screen change on the client, period.

| `phase` value     | Screen       | File                                        |
| ----------------- | ------------ | ------------------------------------------- |
| `lobby`           | Lobby        | `packages/web/src/screens/Lobby.tsx`        |
| `answering`       | AnswerEntry  | `packages/web/src/screens/AnswerEntry.tsx`  |
| `showing_answers` | ShowAnswers  | `packages/web/src/screens/ShowAnswers.tsx`  |
| `voting`          | Vote         | `packages/web/src/screens/Vote.tsx`         |
| `revealing`       | Reveal       | `packages/web/src/screens/Reveal.tsx`       |
| `finished`        | GameOver     | `packages/web/src/screens/GameOver.tsx`     |
| `cancelled`       | SessionEnded | `packages/web/src/screens/SessionEnded.tsx` |

Non-phase screens (Landing, CreateGame, JoinGame) are mounted at app startup before a session is connected.

### 6.5 Landscape enforcement

A `useOrientation` hook reads `screen.orientation.type` (with a `matchMedia('(orientation: portrait)')` fallback). When portrait is detected on a touch device, a full-screen overlay covers the app and shows a rotate icon. Desktops are treated as landscape unconditionally. The `Screen Wake Lock API` is requested on session entry and released on session exit; if unsupported, a small "keep your screen on" hint is shown once.

## 7. Contract layer (`packages/shared`)

The shared package is the single source of truth for cross-boundary types. It is consumed by `packages/server` and `packages/web`. It has zero runtime dependencies beyond Zod.

```text
packages/shared/src/
  index.ts                  // barrel export
  types/
    domain.ts               // Session, Player, Round, Score, GamePhase
    index.ts
  messages/
    client.ts               // ClientMessage union + schemas
    server.ts               // ServerMessage union + schemas
    index.ts
  http/
    dto.ts                  // CreateSession*, SessionInfo*, Health*
    index.ts
  content/
    questions.schema.ts     // schema for questions.json
  constants.ts              // MIN_PLAYERS, timers, etc
```

### 7.1 Why the contract lives here

- **Single source of truth.** Every story that talks to the wire reads from this package. Drift is structurally impossible.
- **Runtime + compile-time.** Zod schemas validate at runtime; their TS types are derived once and used everywhere.
- **Agent-friendly.** Foundation wave stories define these files; everything downstream is a consumer with no edit rights here.

### 7.2 Versioning

The shared package starts at 0.1.0. Breaking changes to messages or types bump the minor version and require a coordinated update of consumers. v1 will not run with mixed shared-versions across client and server; both are built from the same monorepo commit.

A `protocol` field in the `state` message carries an integer protocol version. Future client/server pairs that disagree on the protocol will refuse to upgrade and show a clear "please refresh" message. v1 starts at protocol = 1.

### 7.3 Message catalogue (informative)

Client → server:

| Type              | When                            | Payload         |
| ----------------- | ------------------------------- | --------------- |
| `join`            | After WS connect                | `{ name }`      |
| `leave`           | Explicit exit                   | `{}`            |
| `start_game`      | Host only, in lobby             | `{}`            |
| `submit_answer`   | During `answering`              | `{ answer }`    |
| `ready_for_vote`  | During `showing_answers`        | `{}`            |
| `cast_vote`       | During `voting`, pre-lock       | `{ suspectId }` |
| `lock_vote`       | During `voting`, locks the cast | `{}`            |
| `request_rematch` | Host only, after `finished`     | `{}`            |

Server → client:

| Type            | When                                     | Payload                            |
| --------------- | ---------------------------------------- | ---------------------------------- |
| `state`         | Any time state changes                   | full `ClientVisibleState` snapshot |
| `error`         | Validation, illegal action               | `{ code, message }`                |
| `kicked`        | Player removed (timeout, capacity, host) | `{ reason }`                       |
| `session_ended` | Session expired or cancelled             | `{ reason }`                       |

Snapshot semantics (not deltas) keep clients trivially correct after reconnect.

## 8. Game-loop data flow

The legal phase graph:

```mermaid
stateDiagram-v2
  [*] --> lobby
  lobby --> answering: start_game
  lobby --> cancelled: host_cancel / expiry
  answering --> showing_answers: all submitted OR answer timeout
  showing_answers --> voting: all ready OR discussion timeout
  voting --> revealing: all locked OR vote timeout
  revealing --> answering: next round (roundIndex < 9)
  revealing --> finished: roundIndex == 9
  finished --> lobby: rematch
  finished --> cancelled: retention expiry
  cancelled --> [*]
```

### 8.1 Round sequence

```mermaid
sequenceDiagram
  participant Host
  participant P as Player N
  participant WS as WS Gateway
  participant H as Handler
  participant R as Reducer
  participant S as SessionStore
  participant B as Broadcaster

  Host->>WS: start_game
  WS->>H: dispatch
  H->>R: START_GAME
  R-->>H: phase=answering, round 1 picked, impostor selected
  H->>S: write
  H->>B: broadcast(session)
  B-->>Host: state (own question)
  B-->>P: state (own question)

  P->>WS: submit_answer { answer }
  WS->>H: dispatch
  H->>R: SUBMIT_ANSWER
  R-->>H: ok
  H->>S: write
  H->>B: broadcast(session)

  Note over R: when all players have submitted...
  H->>R: BEGIN_SHOWING_ANSWERS
  R-->>H: phase=showing_answers
  H->>S: write
  H->>B: broadcast(session)
  B-->>Host: state (own answer big)
  B-->>P: state (own answer big)

  P->>WS: ready_for_vote
  Note over H,R: repeats per player, then BEGIN_VOTING
  H->>R: BEGIN_VOTING
  R-->>H: phase=voting

  P->>WS: cast_vote / lock_vote
  Note over H,R: tentative then locked
  H->>R: VOTE_LOCKED (last lock triggers reveal countdown)
  R-->>H: phase=revealing + countdown start ts

  Note over H: 3-2-1 elapses
  H->>R: REVEAL_ROUND
  R-->>H: outcome + score delta
  H->>S: write
  H->>B: broadcast(session)

  alt round 1..9 complete
    H->>R: NEXT_ROUND
    R-->>H: phase=answering with new round
  else round 10 complete
    H->>R: END_GAME
    R-->>H: phase=finished
  end
```

### 8.2 Trigger sources

| Trigger                 | What pushes it                                                                | Notes                              |
| ----------------------- | ----------------------------------------------------------------------------- | ---------------------------------- |
| `start_game`            | Host action                                                                   | Validated against `MIN_PLAYERS`    |
| `BEGIN_SHOWING_ANSWERS` | Last player's `submit_answer` OR answer-collector timer (`ANSWER_TIMEOUT_MS`) | Whichever first                    |
| `BEGIN_VOTING`          | Last `ready_for_vote` OR discussion timer (`DISCUSSION_READY_TIMEOUT_MS`)     | Whichever first                    |
| Reveal countdown        | Last `lock_vote` OR vote timer (`VOTE_TIMEOUT_MS`)                            | Countdown is `REVEAL_COUNTDOWN_MS` |
| `REVEAL_ROUND`          | Reveal countdown elapsed                                                      | Pure timer                         |
| `NEXT_ROUND`            | Inter-round timer (8 s, skippable by host)                                    | After reveal                       |
| `END_GAME`              | Last round's reveal                                                           | Goes straight to `finished`        |
| Expiry                  | Sweep loop comparing `lastActivityAt` to thresholds                           | See §10                            |
| Reconnect               | Returning WS upgrade                                                          | No state change; just resync       |

### 8.3 Per-player visibility table

| Field                    | `lobby`    | `answering`             | `showing_answers` | `voting` | `revealing` | `finished` |
| ------------------------ | ---------- | ----------------------- | ----------------- | -------- | ----------- | ---------- |
| Player roster            | All        | All                     | All               | All      | All         | All        |
| Own question             | n/a        | Own only                | Own only          | Own only | All (both)  | n/a        |
| Other players' questions | n/a        | Hidden                  | Hidden            | Hidden   | All (both)  | n/a        |
| Own answer               | n/a        | Own draft local-only    | Own only          | Own only | All         | n/a        |
| Other players' answers   | n/a        | Hidden (count only)     | Hidden            | Hidden   | All         | n/a        |
| Submitted count          | n/a        | Visible                 | n/a               | n/a      | n/a         | n/a        |
| Ready count              | n/a        | n/a                     | Visible           | n/a      | n/a         | n/a        |
| Locked-vote count        | n/a        | n/a                     | n/a               | Visible  | n/a         | n/a        |
| Individual votes         | n/a        | n/a                     | n/a               | Hidden   | All         | All        |
| Impostor identity        | n/a        | Hidden (own role known) | Hidden            | Hidden   | Revealed    | All        |
| Scores                   | All zeroes | All                     | All               | All      | Updated     | Final      |

## 9. Non-functional architecture

### 9.1 Deployment topology (v1)

- Single Fly.io machine, `shared-cpu-1x` with 256 MB RAM
- Region: `lhr` (or nearest to the user's primary audience)
- Static assets served by Fastify from the bundled `dist` directory (no separate CDN in v1; Fly's Anycast is enough)
- TLS terminated at Fly's edge; the app speaks plain HTTP/WS inside the VM
- Auto-restart via Fly's machine supervisor on crash
- Single instance, no auto-scale (state is in process memory)

Deploy: `fly deploy` from CI on tag. Rollouts use Fly's blue-green where possible; with a single machine, rollouts cause a ~5 s WS disconnect for everyone, which the reconnect logic absorbs cleanly because v1 expects no game progression during the gap.

### 9.2 Scaling strategy and forward path

The v1 architecture caps capacity at one VM. The forward path is documented now so it isn't designed under pressure:

1. **Vertical scale first.** Move to `shared-cpu-2x` then `performance-2x`. This buys 4-8× headroom with no code change.
2. **Sticky-session sharding** by short code. Add a thin gateway (Fly's `replay` header, or a custom router) that consistent-hashes the short code to a backend node. The session store remains in-process per node. Cross-node coordination remains zero because a session never moves between nodes during its lifetime.
3. **Optional shared state** for cross-node features (global leaderboard, observability). Likely Redis. Sessions still live in-process; Redis is only used for read-only aggregates.
4. **Horizontal scale-out behind a load balancer** with the gateway from step 2. No central state for game logic. Sessions are still ephemeral.

The PRD's NFR-005 (200 concurrent active sessions on a single small VM) is the v1 capacity target. Step 2 above kicks in around 500 concurrent sessions per node.

### 9.3 Observability

v1 keeps observability deliberately minimal:

- **Logging:** structured JSON to stdout, captured by Fly's log stream. Fields: `level`, `ts`, `event`, `sessionCode`, `playerId`, `phase`. PII is limited to display names which are not sensitive.
- **Metrics:** in-process counters exposed at `GET /metrics` in Prometheus text format. Counters: sessions created, sessions expired, ws connects, ws disconnects, messages by type, validation failures, average session length, average rounds played per session. No external Prometheus is required for launch; the endpoint exists so any future scraper can pick it up.
- **Traces:** out of scope for v1
- **Health:** `GET /health` returns `{ status, uptimeSeconds, activeSessions, connectedClients }`. Used by Fly's health check.

### 9.4 Security

- TLS everywhere (Fly terminates)
- No accounts, so no auth other than the per-player `token` issued on join. Tokens are 32 random bytes base64url-encoded, opaque to the client, used only to bind a WS connection to a player identity for reconnection.
- The session short code is not a secret. It is the join handle. Anyone with the code can join (this is the intended UX). Capacity cap (`MAX_PLAYERS`) is the only barrier.
- Per-IP rate limit on `POST /sessions` (10/min default) to make session spamming uninteresting. Implemented as an in-process token bucket.
- WebSocket frame size cap (8 KiB) to prevent oversize-payload DOS. Server rejects and closes the connection on violation.
- All inbound payloads validated by Zod before reaching the reducer. Validation failures produce a structured `error` reply and are counted; no exception is allowed to escape a handler.
- No third-party scripts on the client (NFR-012). No analytics in v1.
- Display names are not persisted server-side beyond the session lifetime.
- CSP header: `default-src 'self'; connect-src 'self' wss://*.fly.dev` (adjust to final host).

### 9.5 Performance budget

| Surface                                  | Target                   | Source                            |
| ---------------------------------------- | ------------------------ | --------------------------------- |
| Time to lobby from cold QR scan          | < 3 s on 4G              | NFR-001                           |
| WS round-trip p95                        | < 300 ms same-country    | NFR-002                           |
| Initial JS bundle                        | < 200 KB gzipped         | NFR-003                           |
| LCP on round screen                      | < 2.5 s                  | NFR-004                           |
| Server CPU at 200 sessions, 1000 clients | < 30% of `shared-cpu-1x` | sized estimate                    |
| Server RAM at 200 sessions               | < 50 MB resident         | sized estimate                    |
| State broadcast fan-out, 10 players      | < 5 ms                   | sized estimate (10 socket writes) |

Performance is verified by:

- Lighthouse CI in the build pipeline (bundle size, LCP)
- Vitest microbenches for the reducer and projector
- Artillery load test (S-075) before launch

### 9.6 Reliability and reconnection

- WS reconnect on the client: exponential backoff with jitter, never gives up
- Per-player grace window on the server: 30 s in lobby, 60 s mid-game (constants `RECONNECT_GRACE_LOBBY_MS`, `RECONNECT_GRACE_GAME_MS`)
- During grace, the player is shown as `connected: false` to others but still counted; their phase actions are paused
- Reconnects skip the grace timer and resync state immediately
- Session crashes that take down the process drop all live games. This is acceptable for v1; the session model is ephemeral. Fly's supervisor restarts the process within seconds.

### 9.7 Time budgets for phase timers

| Constant                      | Default | Source   |
| ----------------------------- | ------- | -------- |
| `ANSWER_TIMEOUT_MS`           | 90 s    | PRD §4.5 |
| `DISCUSSION_READY_TIMEOUT_MS` | 120 s   | PRD §4.5 |
| `VOTE_TIMEOUT_MS`             | 90 s    | PRD §4.6 |
| `REVEAL_COUNTDOWN_MS`         | 3 s     | PRD §4.6 |
| `LOBBY_EMPTY_EXPIRY_MS`       | 5 min   | PRD §4.9 |
| `LOBBY_IDLE_EXPIRY_MS`        | 10 min  | PRD §4.9 |
| `MID_GAME_SILENCE_EXPIRY_MS`  | 5 min   | PRD §4.9 |
| `POST_GAME_RETENTION_MS`      | 5 min   | PRD §4.9 |

All defined in `packages/shared/src/constants.ts` and overridable by environment variables in production for incident response.

## 10. Cross-cutting modules

### 10.1 Logging

`packages/server/src/lib/log.ts` exports a tiny `log(event, fields)` helper that writes JSON to stdout. No logging library. The helper takes a context object and ensures every log line carries `sessionCode` and `playerId` if present. Errors are logged with stack traces. Log levels are `info`, `warn`, `error`; debug is opt-in via `LOG_DEBUG=1`.

### 10.2 Error handling

Server-side errors fall into three buckets:

1. **Client validation errors.** Caught at the dispatcher boundary; produce a typed `error` reply and an `info`-level log entry.
2. **Illegal-action errors.** Returned by the reducer; produce a typed `error` reply and a `warn`-level log entry. These indicate either a stale client or a misbehaving one.
3. **Programmer errors.** Anything else. Logged with a stack trace at `error` level. The connection is closed with a generic message; the process keeps running.

Client-side errors:

- A React error boundary at the App root catches render errors and shows a friendly "Something broke" screen with a reload button.
- The WS client logs but does not surface low-rate validation drops.
- Persistent connection failure shows a banner with reconnect status.

### 10.3 Validation

All wire-format validation is Zod-based and lives in `packages/shared`. Server handlers validate by parsing before they execute. The client validates outgoing messages in dev (throw) and prod (drop with warn). Fuzz testing the dispatcher (S-071) ensures the server never crashes on bad input.

### 10.4 Rate limiting

In-process token bucket per IP on `POST /sessions`. Default 10 requests per minute, configurable via `RATE_LIMIT_RPM`. On exceed, return 429 with `Retry-After`. No rate limit on WS frames in v1 (cap on frame size is the main defence); revisit if abuse is observed.

### 10.5 Configuration

A single `packages/server/src/lib/config.ts` reads env vars at boot, validates them with Zod and exports a frozen object. All other modules read from this object; nothing reads `process.env` directly. Variables: `PORT`, `LOG_DEBUG`, `RATE_LIMIT_RPM`, plus optional overrides for the timer constants for incident response.

## 11. Agent-parallel implementation guidance

This architecture is shaped by the agent-parallel constraints in the backlog. Five rules govern how agents work:

### 11.1 Contract-first

No story may invent a new wire message or DTO. New shapes are added by a separate, foundational story that extends `packages/shared`. This avoids two agents racing to define the same message.

### 11.2 Single writer per file

Each backlog story declares the files it owns. An agent assigned a story may not modify files outside that list, even to fix unrelated lint. Where two stories must touch the same file (e.g. S-015 and S-032 on `project-state.ts`), they are sequenced in the backlog and the first ships a stub the second replaces.

### 11.3 Server-authoritative, client-reactive

Client stories never implement game logic. If a client story is tempted to compute something the server doesn't push, the right move is to extend the projection to push it. Game rules live in the reducer.

### 11.4 Handlers are leaves

Every WS handler is a tiny file with one entry point. Cross-cutting work (validation, dispatching, broadcasting) lives in the dispatcher and broadcaster, not in handlers. This keeps handler stories small, parallel and testable in isolation.

### 11.5 Tests ship with stories

Every story's `Owns` list includes its tests. A story is not done without its tests. The shared types in `packages/shared` are the test contract: handler tests construct fake `Session` and `Player` values from the shared types, run the handler, and assert on the resulting state.

### 11.6 File ownership matrix (server)

Already itemised in §5.2. Disjoint by construction except where explicitly sequenced.

### 11.7 File ownership matrix (web)

| Module                | Path                                                                                   | Owner         |
| --------------------- | -------------------------------------------------------------------------------------- | ------------- |
| App shell             | `packages/web/src/App.tsx`                                                             | S-050         |
| Main entry            | `packages/web/src/main.tsx`                                                            | S-001 / S-050 |
| Global styles         | `packages/web/src/styles/*`                                                            | S-050, S-055  |
| WS client             | `packages/web/src/lib/socket.ts`                                                       | S-051         |
| Session client (REST) | `packages/web/src/lib/sessionClient.ts`                                                | S-061         |
| QR generation         | `packages/web/src/lib/qrcode.ts`                                                       | S-063         |
| Orientation           | `packages/web/src/lib/orientation.ts`                                                  | S-053         |
| Store                 | `packages/web/src/state/store.ts`                                                      | S-052         |
| Selectors             | `packages/web/src/state/selectors.ts`                                                  | S-052         |
| PhaseRouter           | `packages/web/src/PhaseRouter.tsx`                                                     | S-054         |
| Rotate overlay        | `packages/web/src/components/RotateOverlay.tsx`                                        | S-053         |
| Base components       | `packages/web/src/components/{Button,TextInput,PlayerChip,Countdown,Card,Heading}.tsx` | S-055         |
| Scoreboard            | `packages/web/src/components/Scoreboard.tsx`                                           | S-067         |
| Error boundary        | `packages/web/src/components/ErrorBoundary.tsx`                                        | S-073         |
| Disconnect banner     | `packages/web/src/components/DisconnectBanner.tsx`                                     | S-073         |
| Landing               | `packages/web/src/screens/Landing.tsx`                                                 | S-060         |
| CreateGame            | `packages/web/src/screens/CreateGame.tsx`                                              | S-061         |
| JoinGame              | `packages/web/src/screens/JoinGame.tsx`                                                | S-062         |
| Lobby                 | `packages/web/src/screens/Lobby.tsx`                                                   | S-063         |
| AnswerEntry           | `packages/web/src/screens/AnswerEntry.tsx`                                             | S-064         |
| ShowAnswers           | `packages/web/src/screens/ShowAnswers.tsx`                                             | S-092         |
| Vote                  | `packages/web/src/screens/Vote.tsx`                                                    | S-065         |
| Reveal                | `packages/web/src/screens/Reveal.tsx`                                                  | S-066         |
| GameOver              | `packages/web/src/screens/GameOver.tsx`                                                | S-068         |
| SessionEnded          | `packages/web/src/screens/SessionEnded.tsx`                                            | S-069         |

## 12. Sequencing summary

The architecture is fully consistent with the backlog's six-wave parallel plan. No changes to the backlog are required by this document.

| Wave           | Architectural surfaces it stabilises                                                                                                                                                                                 |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 - Foundation | Contracts (`packages/shared`), question pool, CI, lint, monorepo                                                                                                                                                     |
| 2 - Backbones  | Server: store, reducer, registry, gateway, dispatcher, broadcaster, projector, HTTP. Web: shell, store, WS client, router, design tokens.                                                                            |
| 3 - Onboarding | HTTP create-session, WS join/leave/start, landing/create/join/lobby                                                                                                                                                  |
| 4 - Game loop  | Round runner, question loader, projection rules, submit-answer, answer-collector, ready-for-vote, cast/lock-vote, vote timer, scoring, reveal; client screens AnswerEntry / ShowAnswers / Vote / Reveal / Scoreboard |
| 5 - Endgame    | End-game, expiry, retention, rematch; client GameOver / SessionEnded                                                                                                                                                 |
| 6 - Hardening  | Reconnect, fuzz, rate limit, error UX, e2e, load test                                                                                                                                                                |

## 13. Architecture Decision Records

### ADR-001: Node 20 LTS over Bun

**Status:** accepted
**Context:** The backlog flagged Node vs Bun as an open architectural decision.
**Decision:** Use Node 20 LTS for v1.
**Rationale:**

- The `ws` ecosystem is mature on Node; Bun's compatibility is improving but not yet 1.0-grade for WebSocket edge cases.
- Hosting on Fly.io is first-class for Node; Bun deploys work but are less battle-tested.
- The performance gap is irrelevant at v1's target load. We will not be CPU-bound.
- Engineers reading the code (or the AI agents writing it) have far more Node-on-server context.
  **Consequences:** We accept slightly slower startup and slightly higher memory than Bun. We can revisit at v2 if startup time matters for autoscaling.

### ADR-002: Fastify + `@fastify/websocket` + `ws` over Socket.io

**Status:** accepted
**Context:** The backlog flagged the WS-library choice as open.
**Decision:** Use Fastify for HTTP, `@fastify/websocket` for the WS upgrade, and `ws` underneath.
**Rationale:**

- Socket.io's reconnect semantics, room model, polling fallback and event protocol are all overkill for our needs. Our protocol is JSON-over-WSS with a discriminated union. We want full control over the wire.
- Fastify provides built-in plugins for rate limiting, CORS, schema-based serialisation and metrics. We get a lot without writing it.
- `@fastify/websocket` is a thin adapter over `ws`. We pay no abstraction tax.
- Vanilla `ws` + native `http` is a possible alternative but rebuilds the rate limit, error handling and route plumbing we'd get for free from Fastify.
  **Consequences:** We accept Fastify as a dependency. We retain the option to drop down to raw `ws` for the gateway if performance demands it.

### ADR-003: Zustand for client state

**Status:** accepted
**Context:** The backlog flagged Zustand vs custom store.
**Decision:** Use Zustand.
**Rationale:**

- The store does one thing: hold the latest server state. Zustand at 1 KB is already minimal.
- Selectors and React integration are built in; rolling our own would mean writing the same hook semantics with less polish.
- The "server-pushed mirror" pattern is naturally a single-slice store; no reducer needed on the client.
  **Consequences:** One small dependency, established API, predictable testing pattern.

### ADR-004: Single-process in-memory state for v1

**Status:** accepted
**Context:** Where to hold session state.
**Decision:** All sessions live in process memory. No database in v1.
**Rationale:**

- Sessions are ephemeral by design; nothing about an Impostor game outlives the game.
- A database adds latency, ops surface and failure modes for zero gameplay benefit.
- The memory footprint is trivial (~2 MB at 200 sessions).
  **Consequences:** A process crash kills all live games. We accept that, log it, and rely on quick Fly auto-restart. The reconnect grace will not protect against process loss; players lose the round if the server restarts.

### ADR-005: Fly.io as the v1 host

**Status:** accepted
**Context:** Hosting target was open.
**Decision:** Fly.io single region single machine for v1.
**Rationale:**

- First-class WebSocket support (no buffering proxies, no idle-timeout surprises).
- Cheap (free tier covers the v1 capacity for development).
- Anycast TLS at the edge.
- One-command deploy via `flyctl`.
- Forward path to sticky sharding via Fly's `replay` header is direct.
  **Consequences:** We carry a small risk of Fly outages or pricing changes. The container image is portable; a switch to Render or Railway is a config change, not a rewrite.

### ADR-006: Snapshot semantics on the wire

**Status:** accepted
**Context:** Whether server pushes deltas or whole snapshots.
**Decision:** Snapshots only.
**Rationale:**

- The client need not be correct under delta-loss scenarios; the next snapshot fixes everything.
- A typical state snapshot for a 10-player session is < 4 KiB; cheap to send 50 times per game.
- Snapshots make reconnect trivial: send the current state and the client is caught up.
  **Consequences:** Slightly higher bytes-on-wire. Acceptable given target sizes.

### ADR-007: Protocol version field

**Status:** accepted
**Context:** Forward compatibility of the wire format.
**Decision:** Every `state` message includes a `protocol` integer. v1 starts at 1.
**Rationale:**

- Cheap insurance against future breaking changes.
- The client refuses to upgrade on mismatch and prompts a reload.
  **Consequences:** One extra field per snapshot. Negligible.

### ADR-008: Per-player projection lives server-side

**Status:** accepted
**Context:** Where to enforce that an impostor only sees their own question, etc.
**Decision:** Projection happens server-side, in `project-state.ts`, before broadcast.
**Rationale:**

- Clients are untrusted; we cannot rely on the client to hide a field it has.
- Projection is cheap and pure; easy to test.
  **Consequences:** The broadcaster does N projections per session per state change, where N is the number of players. At v1 sizes this is negligible. At v2, projection results can be memoised per (state, role) within a single broadcast.

### ADR-009: No accounts in v1

**Status:** accepted
**Context:** Identity and rejoin model.
**Decision:** No accounts. Per-session `playerId` + `token` is the identity.
**Rationale:** Matches PRD; minimum friction onboarding. Reconnection works via the token.
**Consequences:** No long-running statistics, no friends list, no history. Out of scope for v1.

### ADR-010: Snapshot tests for impostor parity

**Status:** accepted
**Context:** The visual styling of an impostor's answer screen must be identical to a non-impostor's.
**Decision:** A Playwright snapshot test diffs the show-answers screen rendered for an impostor and for a regular player using the same answer. They must match pixel-for-pixel.
**Rationale:** This is the single most important fairness property of the game; a styling difference is a leak.
**Consequences:** The test guards a property that is easy to break unintentionally. It is part of S-092's definition of done.

## 14. Open architectural questions

| #   | Question                                                                                                      | Suggested resolution path                                                                                  |
| --- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| A1  | Should we adopt Fastify's `schema` option for HTTP routes (serialisation speedup) or keep Zod parsing inline? | Inline parse in v1; revisit if HTTP throughput matters                                                     |
| A2  | Should the WS gateway accept a binary message format (msgpack) for compactness?                               | Defer; JSON is fine at v1 size and aids debugging                                                          |
| A3  | Should the metrics endpoint require auth?                                                                     | v1: no; bind to localhost via a Fly internal network only                                                  |
| A4  | Should the inter-round 8-second pause include a "view final answers" mode?                                    | UX call; carry as an Open Question in the PRD                                                              |
| A5  | Should we ship a "spectator" projection (read-only) in v2?                                                    | Out of scope for v1                                                                                        |
| A6  | What is the canonical way to test timer-driven transitions?                                                   | Use Vitest's fake timers; reducer receives `now` as a parameter, so timer tests don't depend on wall clock |
| A7  | Should we cap the question pool's repeat-avoidance window across rematches?                                   | Yes - reset the exclusion set on rematch; current rule excludes within a single game only                  |

## 15. Revision history

| Version | Date       | Changes                                             | Author       |
| ------- | ---------- | --------------------------------------------------- | ------------ |
| 0.1     | 2026-05-19 | Initial architecture from PRD v0.2 and Backlog v0.2 | Alex Navarro |
