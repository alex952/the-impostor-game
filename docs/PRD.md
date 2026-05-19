# Product Requirements Document: Impostor Party Game Web App

**Version:** 0.2
**Status:** Draft
**Author:** Alex Navarro
**Last updated:** 2026-05-19

## 1. Overview

### 1.1 Purpose

Deliver a zero-install, phone-first web application that lets a co-located group play the Impostor party game in seconds. The host opens a URL, generates a QR code and the rest of the group scans to join. The app handles session state, question distribution, voting and scoring so the group can focus on conversation, deception and detection.

### 1.2 Background

Social party games like Werewolf, Codenames and "Spyfall" remain popular for small in-person gatherings, but most either require physical components, manual moderation or a downloaded app per player. The Impostor mechanic (everyone answers the same question except one player who answers a slightly different one, then the group debates and votes) is a known and well-loved pattern.

Currently, groups playing this informally rely on slips of paper, group messaging hacks or a single phone passed around. A lightweight web app removes that friction, keeps everyone's question private and runs the round/scoring loop reliably. The goal is to make hosting a 10-round game as easy as showing a QR code.

### 1.3 Scope

**In scope:**

- Single-host session creation with auto-generated short code and QR code
- Players joining via QR or short code, with a chosen display name (no accounts)
- Category vote per round (or per game, see Open Questions)
- Server-side random selection of a question pair (group question plus impostor question)
- Private delivery of each player's question to their own device
- Each player types and submits a short answer to their question
- Once all answers are in, each phone displays its player's answer for the group to read in person
- Lock-in voting flow where each player picks a suspect
- Reveal animation and impostor announcement
- Per-round scoring and running tally
- Best-of-10 win condition and end-of-game summary
- Session expiry rules for idle lobbies and unstarted games
- Real-time synchronisation across all connected clients via WebSockets
- Landscape-only, mobile-first UI

**Out of scope (for v1):**

- User accounts, persistent identity or social login
- Native mobile apps (iOS or Android)
- In-app chat, voice or video; all discussion happens in person
- User-submitted or custom question packs
- Cross-session statistics or player history
- Spectator mode
- Localisation beyond English (UK)
- Tournament/bracket modes beyond a single best-of-10

## 2. User Personas

### 2.1 The Host (Holly)

- **Role:** Person organising the get-together; first to open the app on their phone
- **Goals:** Get the group laughing and engaged in under 60 seconds; avoid faffing with rules or setup
- **Pain points:** Other party-game apps require everyone to install something; physical games need pieces that get lost; explaining rules eats into the night
- **Context:** Hosting 4 to 8 friends in a living room, around a dinner table, or at a pub table. Holly has the only "official" device for setup but doesn't want to be a permanent moderator

### 2.2 The Joining Player (Pat)

- **Role:** Guest who is invited to join the game
- **Goals:** Get into the game with one scan, see the question clearly, vote without confusion
- **Pain points:** Doesn't want to download an app, sign up or hand over their phone; gets frustrated by laggy or out-of-sync screens
- **Context:** Has a smartphone with a working camera and mobile data or shared Wi-Fi; is sitting near the rest of the group

### 2.3 The Reluctant Player (Riley)

- **Role:** Someone in the group with an older phone or a flaky connection
- **Goals:** Not be the reason the game stalls
- **Pain points:** Slow page loads; modal-heavy UIs; tiny tap targets
- **Context:** May have a small screen, limited bandwidth or an outdated browser. Needs the experience to degrade gracefully

## 3. User Journey Maps

### 3.1 Host journey (Holly)

| Stage    | Action                                                                     | Touchpoint                     | Pain point                               | Opportunity                                             |
| -------- | -------------------------------------------------------------------------- | ------------------------------ | ---------------------------------------- | ------------------------------------------------------- |
| Discover | Hears about the app from a friend or sees a link                           | Browser bookmark or shared URL | Forgetting the URL                       | Short, memorable domain                                 |
| Open     | Visits app URL on phone in landscape                                       | Landing page                   | Portrait mode confusion                  | Force landscape with on-screen rotate hint              |
| Create   | Taps "Start a game" and enters a display name                              | Create session screen          | Friction from forms                      | Single field plus button; remember name in localStorage |
| Share    | Sees QR code and short code                                                | Lobby (host view)              | Players can't scan from across the table | Tap to enlarge QR; show short code clearly              |
| Wait     | Watches players appear in the lobby                                        | Lobby roster                   | Anxiety that someone hasn't joined       | Live count and animation as players appear              |
| Start    | Taps "Start game" when ready                                               | Lobby controls                 | Starting too early                       | Disable until minimum 3 players are present             |
| Play     | Sees the group's question privately on their device, plus the round number | Answer entry screen            | Showing screen to someone accidentally   | Discreet design; large "Hide" toggle                    |
| Answer   | Types a short answer and submits                                           | Answer entry screen            | Slow typing under pressure               | 50-char cap; soft timer; big input                      |
| Show     | Holds up own phone so the group can read their answer                      | Show answers screen            | Glare; small fonts                       | Large landscape type; minimal chrome                    |
| Discuss  | Defends their answer to the group in person                                | Off-app                        | App takes the spotlight                  | Minimal "discussion" view                               |
| Vote     | Locks in a vote for the suspected impostor                                 | Vote screen                    | Misclick                                 | Confirm step before locking                             |
| Reveal   | Watches reveal animation; sees scores update                               | Reveal screen                  | Anti-climactic reveal                    | Short countdown, dramatic reveal                        |
| Repeat   | Continues to next round automatically or with a tap                        | Inter-round screen             | Lost momentum                            | Auto-advance with skippable countdown                   |
| End      | Sees winners screen at end of 10 rounds                                    | Game over screen               | No way to rematch                        | Offer "Rematch with same players"                       |

### 3.2 Joining player journey (Pat)

| Stage         | Action                                                              | Touchpoint            | Pain point                          | Opportunity                                                   |
| ------------- | ------------------------------------------------------------------- | --------------------- | ----------------------------------- | ------------------------------------------------------------- |
| Invite        | Scans QR or types short code                                        | Camera or join screen | Bad camera angle; typo in code      | Large code; QR optimised for low light                        |
| Land          | Auto-redirected to join page                                        | Join screen           | Slow load                           | Lightweight bundle; minimal client work                       |
| Identify      | Enters display name; sees self in lobby                             | Lobby (player view)   | Duplicate names confusion           | Reject duplicates with inline message                         |
| Wait          | Sees roster fill up; waits for host to start                        | Lobby                 | Boredom; no feedback if host is afk | Show "Host has not started yet" hint after 30s                |
| Vote category | Taps a category preference                                          | Category vote         | Indecision; pressure                | Show timer; default to random on timeout                      |
| Read question | Sees private question on own screen in landscape                    | Answer entry screen   | Glare; small text                   | Large type; high-contrast theme                               |
| Type answer   | Types a short answer and submits                                    | Answer entry screen   | Slow typing under pressure          | 50-char cap; live counter; big input                          |
| Show answer   | Sees own answer in big landscape type, holds phone up for the group | Show answers screen   | Can't read across the table         | Big body type; minimal chrome; bright background              |
| Discuss       | Talks to the group in person                                        | Off-app               | App takes the spotlight             | App fades to minimal "discussion" view                        |
| Vote suspect  | Taps a player and confirms                                          | Vote screen           | Tap wrong person                    | Two-step confirm; show selected vote prominently              |
| Reveal        | Sees impostor and round result                                      | Reveal screen         | Synchronisation lag                 | Server-authoritative reveal moment                            |
| Continue      | Carries on to next round                                            | Inter-round           | Phone screen sleeps                 | Keep-awake hint or wake lock where supported                  |
| Game end      | Sees final standings                                                | Game over             | Disconnection at the wrong moment   | Persist standings server-side for 5 minutes for late re-fetch |

## 4. Functional Requirements

### 4.1 Session lifecycle

| ID     | Requirement                                                                         | Priority | Acceptance criteria                                                                                 |
| ------ | ----------------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------- |
| FR-001 | Host can create a new game session from the landing page                            | Must     | A "Start a game" action creates a session with a unique short code and QR code within 1s of tap     |
| FR-002 | Each session has a 6-character alphanumeric short code unique among active sessions | Must     | Code is generated server-side; collision check before assignment; case-insensitive on join          |
| FR-003 | QR code encodes the join URL including the short code                               | Must     | Scanning with any standards-compliant camera deep-links to the join screen with the code pre-filled |
| FR-004 | Host can be assigned automatically as the first player in the roster                | Must     | After name entry, host appears in the lobby and is marked with a host badge                         |
| FR-005 | A session is identified by its server-side ID, not by the host's connection         | Must     | If the host disconnects and rejoins via short code within the grace window, host role is restored   |
| FR-006 | Host can cancel a session before the game starts                                    | Should   | Cancel action confirms then notifies all players and ends the session                               |

### 4.2 Joining and lobby

| ID     | Requirement                                                                        | Priority | Acceptance criteria                                                            |
| ------ | ---------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------ |
| FR-010 | Players join via QR scan or by entering the short code on the landing page         | Must     | Both paths reach the join screen with code validated server-side               |
| FR-011 | Each player chooses a display name between 1 and 16 characters                     | Must     | Names are trimmed; emoji allowed; profanity filter optional in v1              |
| FR-012 | Duplicate names within a session are rejected with an inline error                 | Must     | Server is the source of truth; client shows the error within 500ms             |
| FR-013 | The lobby roster updates in real time as players join or leave                     | Must     | All connected clients see roster changes within 500ms over a stable connection |
| FR-014 | The lobby supports a minimum of 3 and a maximum of 10 players                      | Must     | "Start game" is disabled below 3; further joins are blocked above 10           |
| FR-015 | Players can leave the lobby explicitly                                             | Should   | A leave action removes them from the roster and frees the slot                 |
| FR-016 | Disconnected players are shown as "reconnecting" for a grace window before removal | Should   | Default grace window is 30s in lobby and 60s mid-game                          |

### 4.3 Category voting

| ID     | Requirement                                                                              | Priority | Acceptance criteria                                                 |
| ------ | ---------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------- |
| FR-020 | The app offers a fixed set of categories (e.g. Food, Travel, Sport, Pop Culture, Random) | Must     | At least 5 categories available at launch                           |
| FR-021 | Each player votes for one category per round                                             | Must     | One vote per player; vote can be changed until the timer ends       |
| FR-022 | Category vote has a configurable timer, default 20s                                      | Must     | When timer ends, votes are tallied; ties broken by random selection |
| FR-023 | Winning category drives question selection for that round                                | Must     | Server logs the selected category and question pair for audit       |
| FR-024 | Players who don't vote in time are excluded from the tally but stay in the round         | Should   | UI clearly indicates "no vote recorded"                             |

### 4.4 Question distribution

| ID     | Requirement                                                                                          | Priority | Acceptance criteria                                                                                                    |
| ------ | ---------------------------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------- |
| FR-030 | Server picks a random question pair (group question plus impostor question) from the chosen category | Must     | Selection is uniform random; no repeats within the same game where possible                                            |
| FR-031 | Server selects one player at random to be the impostor for the round                                 | Must     | Each player has equal probability; selection is logged server-side                                                     |
| FR-032 | Each player receives only their own question on their device                                         | Must     | Group players see the group question; the impostor sees the impostor question; no client can request the other variant |
| FR-033 | Question screen displays in landscape with large, legible text                                       | Must     | Minimum body type size of 24px on a 5" screen                                                                          |
| FR-034 | A "Ready to vote" action is available per player                                                     | Should   | Once all players tap ready, the vote screen advances automatically                                                     |

### 4.5 Answer submission and display

| ID      | Requirement                                                                                                                                                                | Priority | Acceptance criteria                                                                                                                                                                        |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| FR-035  | After receiving their question, each player is prompted to type an answer to it                                                                                            | Must     | Answer input is shown on the same screen as the question; minimum 24px input text                                                                                                          |
| FR-036  | Answer length is capped at 50 characters                                                                                                                                   | Must     | Client shows a live counter; server hard-rejects payloads above the cap                                                                                                                    |
| FR-037  | A player submits their answer with an explicit "Submit" action; submissions are not editable once sent                                                                     | Must     | Submission produces a visible "locked" state; further answer messages from the same player for the round are rejected                                                                      |
| FR-038  | When all connected players have submitted (or the answer timer elapses), the session transitions to the show-answers phase                                                 | Must     | Transition is server-driven; default answer timer is 90s; late or missing answers are recorded as a single placeholder character so the impostor cannot be identified by abstention        |
| FR-039  | On the show-answers screen, each phone displays only that player's own answer in large landscape type                                                                      | Must     | Own answer rendered at minimum 36px; no other player's answer is shown on the device; visual styling is identical for every role (the impostor's screen looks the same as everyone else's) |
| FR-039a | From the show-answers screen, each player taps "Ready to vote" to advance; voting begins when all connected players are ready or after a discussion timeout (default 120s) | Must     | Per-player ready signal; server-driven transition; timeout advances the phase even if some players never tap                                                                               |

### 4.6 Voting and locking

| ID     | Requirement                                                                                                                          | Priority | Acceptance criteria                                                                              |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------ | -------- | ------------------------------------------------------------------------------------------------ |
| FR-040 | Each player sees a list of all other players (and themselves, depending on rule choice - see Open Questions) and selects one suspect | Must     | Tap target is at least 44x44px                                                                   |
| FR-041 | Selecting a suspect shows a "Lock in" confirmation                                                                                   | Must     | Vote is not transmitted until the player confirms                                                |
| FR-042 | Once locked, a vote cannot be changed                                                                                                | Must     | UI shows "Locked" state; server rejects subsequent vote messages from that player for that round |
| FR-043 | Status indicator shows how many players have locked in                                                                               | Must     | Updates in real time across all clients                                                          |
| FR-044 | When all players have locked, a 3-2-1 countdown begins to the reveal                                                                 | Must     | Countdown is server-driven so all clients land on the reveal simultaneously                      |
| FR-045 | A maximum voting window of 90s applies; unvoted players are recorded as "abstained"                                                  | Should   | Abstentions do not count toward identifying the impostor                                         |

### 4.7 Reveal and scoring

| ID     | Requirement                                                                         | Priority | Acceptance criteria                                                                                         |
| ------ | ----------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------- |
| FR-050 | After countdown, the reveal screen shows the impostor's identity and both questions | Must     | All clients display the same reveal within 500ms of each other                                              |
| FR-051 | Round outcome is computed server-side using majority rule on locked votes           | Must     | If the impostor receives a strict plurality of votes, the group wins the round; otherwise the impostor wins |
| FR-052 | If the group wins, every non-impostor who voted (locked) gets 1 point               | Must     | Abstainers get 0 points; impostor gets 0                                                                    |
| FR-053 | If the impostor wins, the impostor gets 1 point and everyone else gets 0            | Must     | Scores are persisted in session state                                                                       |
| FR-054 | Running scoreboard is shown on the reveal screen and between rounds                 | Must     | Scoreboard is sorted by points descending then by player join order                                         |
| FR-055 | A tie in suspect votes counts as an impostor win                                    | Should   | Documented in the in-app rules                                                                              |

### 4.8 Win condition

| ID     | Requirement                                                                                                                | Priority | Acceptance criteria                                                                                                                    |
| ------ | -------------------------------------------------------------------------------------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| FR-060 | Best-of-10 means the game ends as soon as a player has a mathematically unbeatable lead OR when 10 rounds have been played | Must     | The default rule for v1 is "play all 10 rounds, highest score wins" to keep logic simple; early-stop variant tracked in Open Questions |
| FR-061 | Ties at the end of 10 rounds trigger sudden-death rounds                                                                   | Should   | Tie-break rounds use the same flow but count as +1 round until resolved                                                                |
| FR-062 | A game-over screen shows final standings and offers a "Rematch" action                                                     | Must     | Rematch keeps the same player roster and resets scores                                                                                 |

### 4.9 Session expiry

| ID     | Requirement                                                                                  | Priority | Acceptance criteria                                              |
| ------ | -------------------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------- |
| FR-070 | A session expires if no players join the lobby within 5 minutes of creation                  | Must     | Expired sessions free their short code and notify the host       |
| FR-071 | A lobby with players but no game start expires after 10 minutes of inactivity                | Must     | Inactivity = no host action and no new joins                     |
| FR-072 | A mid-game session expires after 5 minutes of total silence (no votes, no readies, no joins) | Should   | Expired session shows a "Session ended due to inactivity" screen |
| FR-073 | Completed games are kept in server memory for 5 minutes for late re-fetch of final scores    | Should   | After that, the session is purged                                |

### 4.10 Cross-cutting

| ID     | Requirement                                                                              | Priority | Acceptance criteria                                                                         |
| ------ | ---------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------- |
| FR-080 | All real-time updates use a single WebSocket per client                                  | Must     | Clients reconnect automatically with exponential backoff; server resyncs state on reconnect |
| FR-081 | The server is the single source of truth for state transitions                           | Must     | Clients render from server-pushed state; no client-side authoritative logic                 |
| FR-082 | The app forces landscape orientation with a rotate-your-device prompt in portrait        | Must     | Tested on iOS Safari and Chrome Android                                                     |
| FR-083 | Players' display names and the session short code persist in localStorage to ease rejoin | Should   | Cleared when player explicitly leaves                                                       |

## 5. Non-Functional Requirements

| ID      | Requirement                                                                  | Category      | Target                                       |
| ------- | ---------------------------------------------------------------------------- | ------------- | -------------------------------------------- |
| NFR-001 | Time from QR scan to lobby view                                              | Performance   | < 3s on 4G with a cold cache                 |
| NFR-002 | WebSocket round-trip latency for state updates                               | Performance   | p95 < 300ms within the same country          |
| NFR-003 | Initial JS bundle size                                                       | Performance   | < 200KB gzipped                              |
| NFR-004 | App must work on iOS Safari 16+ and Chrome 110+ on Android                   | Compatibility | All FRs pass on both                         |
| NFR-005 | Server can host at least 200 concurrent active sessions on a single small VM | Scalability   | Load-tested before launch                    |
| NFR-006 | No personal data is collected beyond display name and ephemeral session ID   | Privacy       | Confirmed by privacy review                  |
| NFR-007 | All traffic over HTTPS/WSS                                                   | Security      | TLS 1.2+ enforced                            |
| NFR-008 | Server rejects malformed or out-of-state messages without crashing           | Security      | Validated by fuzz testing on the WS API      |
| NFR-009 | UI meets WCAG 2.1 AA for colour contrast and tap target size                 | Accessibility | Audited before launch                        |
| NFR-010 | App is fully usable in landscape on a 4.7" display                           | Usability     | Manual testing matrix                        |
| NFR-011 | Service uptime during a session                                              | Reliability   | 99.5% target outside of declared maintenance |
| NFR-012 | No analytics or third-party scripts in v1                                    | Simplicity    | Confirmed in build pipeline                  |
| NFR-013 | Question content is age-appropriate (15+) and culturally neutral             | Content       | Editorial review before launch               |

## 6. Story Map

**Narrative backbone:**

Open the app → Create or join a session → Gather in the lobby → Vote on a category → Receive a question privately → Defend in person → Vote for the impostor → See the reveal → Score the round → Repeat → Win or lose at round 10.

**Release slicing:**

**MVP (Release 1) - "Playable end to end":**

- Host can create a session and see a QR code
- Players can join via QR or short code with a name
- Lobby with 3 to 10 players, real-time roster
- One default question category (Random) with a baked-in pool of question pairs
- One question pair per round, one impostor selected at random
- Each player types and submits a short answer; answers are revealed once all are in (each phone shows its own answer for the group to read)
- Lock-in voting with countdown
- Reveal screen with scoring
- Fixed 10 rounds, no early-stop, no tie-break
- Forced landscape; basic styling
- Session expiry rules in place

**Release 2 - "Choice and polish":**

- Multiple categories with category voting
- Better visual reveal animation
- Rematch flow
- Reconnect grace window with mid-game tolerance
- Improved error and edge-case UX (duplicate names, late joiners, disconnects)
- Sudden-death tie-break

**Release 3 - "Comfort and reach":**

- Sound effects toggle
- Light/dark theme
- Bigger curated question library and an editorial review process
- Telemetry for funnel and drop-off (opt-in)
- Accessibility audit pass

**Minimum viable path:** A host opens the app, gets a QR code, three friends scan in, the group plays one round, sees the reveal and a score. Everything beyond this is a wedge for retention and polish.

## 7. Assumptions and Dependencies

| #   | Assumption/Dependency                                                                 | Type       | Risk if wrong                                                                          |
| --- | ------------------------------------------------------------------------------------- | ---------- | -------------------------------------------------------------------------------------- |
| 1   | Players are co-located so verbal discussion replaces in-app chat                      | Assumption | If played remotely, the game loses its core mechanic; would need to add voice/chat     |
| 2   | All players have a smartphone with a camera and a modern browser                      | Assumption | Falls back to short-code entry, but excludes players without devices                   |
| 3   | Mobile data or shared Wi-Fi is available with reasonable latency                      | Dependency | High latency degrades the real-time feel; mitigations include server-driven countdowns |
| 4   | A simple WebSocket server (e.g. Node + ws, or Bun, or Phoenix Channels) is sufficient | Assumption | If concurrency grows, may need to move to a managed real-time service                  |
| 5   | A baked-in pool of ~200 question pairs is enough for v1                               | Assumption | Repetition fatigue; mitigated by content expansion in Release 3                        |
| 6   | No legal need for age gating or content moderation in v1                              | Assumption | If wrong, blocks public launch; mitigated by curated question pool                     |
| 7   | Hosting on a single small VM is enough for early traffic                              | Dependency | Scale events would degrade UX; load testing covers this                                |
| 8   | Phone wake-lock is achievable on iOS and Android in-browser                           | Assumption | If not, app provides a "tap to stay awake" affordance                                  |

## 8. Success Criteria

| Metric                                                | Target                   | Measurement method                          |
| ----------------------------------------------------- | ------------------------ | ------------------------------------------- |
| Time from host landing to first player joined         | < 90s median             | Server-side timestamps per session          |
| Completion rate of started games                      | > 70% reach round 10     | Server-side state transitions               |
| Median session size                                   | 4 to 6 players           | Server-side player count                    |
| Rounds played per session                             | 8+ median                | Server-side round counter                   |
| Crash or stuck-state rate                             | < 1% of sessions         | Error reporting plus manual support reports |
| Rematch rate                                          | > 40% of completed games | Rematch action triggers                     |
| Time to playable (host landing → first round started) | < 3 minutes p75          | Server-side timestamps                      |
| First-render performance (LCP) on 4G                  | < 2.5s                   | Lighthouse CI in build pipeline             |

## 9. Open Questions

| #   | Question                                                                                 | Owner               | Notes                                                                                                                                |
| --- | ---------------------------------------------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | "Best of 10" - first to 6 (early-stop) or fixed 10 rounds with highest score wins?       | Product             | Defaulting to fixed 10 in v1 for simplicity; revisit after playtesting                                                               |
| 2   | Can the impostor vote, and can players vote for themselves?                              | Product             | Default: impostor votes (otherwise identifiable by abstention); players cannot vote for themselves                                   |
| 3   | Category vote per round or once for the whole game?                                      | Product             | Default: per round, for variety; revisit if it adds friction                                                                         |
| 4   | What happens if the host disconnects mid-game?                                           | Engineering         | Default: host role can transfer to next-joined player if absent beyond grace window                                                  |
| 5   | Should there be a moderator/spectator role?                                              | Product             | Out of scope for v1                                                                                                                  |
| 6   | Should questions be pre-translated for international audiences?                          | Product             | English UK only for v1                                                                                                               |
| 7   | Should the app force fullscreen via the Fullscreen API?                                  | Engineering         | Investigate browser support; not a blocker                                                                                           |
| 8   | Do we need a kick/ban control for the host (e.g. troll player)?                          | Product             | Likely yes for v2; not blocker for MVP                                                                                               |
| 9   | How do we prevent the impostor from screenshotting and sharing their question?           | Product/Engineering | Probably accept as a social risk; in-app warning instead                                                                             |
| 10  | Anti-abuse: rate limit on session creation per IP?                                       | Engineering         | Yes - simple per-IP throttle in MVP                                                                                                  |
| 11  | Should we log question-pair selections to detect bad pairs over time?                    | Product             | Yes, lightweight server log of category + pair ID per round                                                                          |
| 12  | Domain and brand name                                                                    | Product             | TBD                                                                                                                                  |
| 13  | Answer display: own-answer-only on each phone, or also show a small list of all answers? | Product             | Default: own answer only, matches the "hold up your phone" mechanic. Revisit if play-testing shows people can't see across the table |
| 14  | Should there be a fixed answer timer or untimed submission?                              | Product             | Default: 90s timer to prevent stalls; late or missing answers stored as a placeholder character to avoid outing the impostor         |
| 15  | Can a player edit their answer before everyone has submitted?                            | Product             | Default: no; first submit locks. Revisit if play-testing shows frequent typos                                                        |
| 16  | Should the show-answers screen show the question alongside the answer?                   | UX                  | Default: yes, in smaller type, as a memory aid for the holder                                                                        |

## 10. Risks

| #   | Risk                                                                        | Likelihood | Impact | Mitigation                                                                     |
| --- | --------------------------------------------------------------------------- | ---------- | ------ | ------------------------------------------------------------------------------ |
| R1  | Real-time sync feels laggy on poor networks                                 | Med        | High   | Server-driven countdowns; clients render from server state; reconnection logic |
| R2  | Impostor question is too obviously the odd one out, making the game trivial | Med        | High   | Curated question pairs reviewed editorially; playtesting before launch         |
| R3  | Players forget the rules between rounds                                     | Low        | Med    | Persistent rules card accessible from every screen                             |
| R4  | Browser does not allow landscape lock                                       | Med        | Low    | Rotate-your-device prompt; UI still works in portrait if forced                |
| R5  | Trolls share their question with the table                                  | Med        | Low    | Social problem more than technical; in-app warning at round start              |
| R6  | Single VM cannot handle a viral spike                                       | Low        | High   | Pre-launch load test; horizontal-scale design from day one                     |
| R7  | Content offends a player group                                              | Med        | Med    | Editorial review; "skip this question" host control as fast-follow             |

## 11. Revision History

| Version | Date       | Changes                                                                                                             | Author       |
| ------- | ---------- | ------------------------------------------------------------------------------------------------------------------- | ------------ |
| 0.1     | 2026-05-19 | Initial draft from discovery brief                                                                                  | Alex Navarro |
| 0.2     | 2026-05-19 | Added answer submission and show-answers phase; renumbered subsequent §4 sections; new constants and open questions | Alex Navarro |
