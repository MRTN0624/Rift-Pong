**English** | [Español](README.es.md)

# Rift Pong

**Real-time multiplayer full-stack web application.**

[**Open Rift Pong**](https://rift-pong.vercel.app/) · Desktop browsers only

> v0.9.0-beta.1 · Public beta · Deployed on Vercel · User evaluation planned

## Description

Rift Pong is an interactive web application based on Pong mechanics and extended with portals that change the ball's trajectory. It includes single-player matches against AI, local two-player matches and online matches in independent private rooms.

This project is part of my software development portfolio. Its purpose is to apply client-server architecture, REST APIs, WebSockets, concurrency, state synchronization, security, accessibility and internationalization in a deployed, web-accessible system.

## Features

- Local single-player mode (AI v4.3 based on a decision table) and two-player mode on the same computer, without requiring a backend connection.
- Two-player online rooms with display names, a six-character code and a copyable invitation link; multiple rooms can coexist without competing against one another.
- Host-controlled match start, synchronized paddles, ball, portals and scores, shared pause, personalized results and rematches requiring both players' consent.
- Reconnection with session recovery within a grace period. When the host explicitly leaves, the room closes.
- Optional chat on the right-hand side of the lobby and match; no accounts, rankings, tournaments or permanent chat history.
- Spanish and English interface: Spanish is selected for Spanish-language browsers, English otherwise, unless a saved preference exists.
- Sound effects synthesized with the Web Audio API, no background music, 50% initial volume, muting and saved preferences.
- Keyboard navigation, configurable controls, integrated speech narration and accessibility options.

## Architecture

The frontend uses JavaScript, HTML, CSS, Canvas 2D and Webpack, without relying on a game engine. The backend uses Node.js, Express and the `ws` library. The REST API manages rooms and sessions; WebSocket carries real-time events and state through application-level JSON messages.

### Online architecture

```mermaid
flowchart LR
    A["Browser · Player 1"] <-->|"HTTPS / WSS"| V["Vercel · same origin"]
    B["Browser · Player 2"] <-->|"HTTPS / WSS"| V
    V --> F["Static frontend · Webpack"]
    V <--> I1["Node.js function · instance A"]
    V <--> I2["Node.js function · instance B"]
    I1 <-->|"Atomic state / Pub-Sub"| R[("Upstash Redis")]
    I2 <-->|"Atomic state / Pub-Sub"| R
```

This diagram represents logical separation: Vercel may handle both users on the same instance or different instances. Each socket stays on its own instance, while Redis coordinates shared state. Local modes run in the browser without depending on Redis or the API.

### Repository structure

| Directory | Responsibility |
|---|---|
| `client/public` | HTML, styles and interface containers |
| `client/src` | Scenes, rendering, input, networking, audio, settings, accessibility and languages |
| `server/routes` | REST routes |
| `server/services` | Rooms, connections, matches and chat |
| `server/distributed`, `api` | Shared Redis state and Vercel function |
| `server/security` | Validation, authorization, limits and origin policies |
| `shared` | Ball and portal physics, display name and chat rules |
| `client/tests` and `server/tests` | Automated tests |

Online, the server calculates physics and results using a 60-step-per-second simulation; the client sends movement inputs and does not determine the score. The client interpolates received states and predicts its own paddle movement to reduce stuttering and perceived latency. In development, rooms, sessions and temporary history live in process memory using `Map` structures. On Vercel, Redis (Upstash) shares room state, sessions, match state and temporary history across instances; active sockets stay on the instance that accepted each connection.

The deployment uses a Vercel Node.js function for REST and WebSocket on the same origin, atomic Redis operations and publish/subscribe, and session recovery for time-limited connections. Simulation targets 60 steps/s, batching updates to approximately 30 snapshots/s in production depending on latency and load. The initial limit is ten concurrent online rooms, configurable on the backend; it is not a capacity guarantee. See [deployment](DEPLOYMENT.md).

### Engineering decisions

| Decision | Rationale |
|---|---|
| Native JavaScript and Canvas 2D | Direct control of rendering, input and scenes; reduced engine coupling. |
| REST + WebSocket | Separate room-management operations from continuous bidirectional communication. |
| Authoritative server | Validate inputs and compute shared match state; clients do not determine results. |
| Redis state with atomic operations | Coordinate Vercel instances and prevent two requests from reserving the same slot. |
| Private two-player rooms | Reduce feature complexity while supporting concurrency across independent rooms. |
| Session recovery | Allow reloads or temporary connection loss without creating a new room. |
| No accounts or rankings | Focus on real-time communication and avoid unnecessary data retention. |
| Desktop scope | Prioritize keyboard and mouse interaction and interface consistency. |

### Design and programming patterns

| Pattern | Project implementation |
|---|---|
| Observer | Events from `LobbyClient`, `LanguageManager` and `RoomService` notify subscribed scenes and services of changes. |
| Factory (factory functions) | `SceneManager` registers functions that construct scenes on demand; no Factory Method class hierarchy is required. |
| Composite | `CanvasScene` nodes form a hierarchy: containers draw and manage their children through the same interface. |
| Template Method | `CanvasScene.frame()` defines the update and rendering sequence, with specialized behavior in the scenes. |
| Facade | `LobbyClient` provides a high-level interface for online operations and orchestrates the REST client, WebSocket and session. |
| Object Pool | `ObjectPool` reuses particle records for collisions, points and portals, and ball-trail position samples in local and online modes. |
| **Game Loop** | Continuous update and rendering cycle via `requestAnimationFrame` on the client; an independent fixed-step simulation targets 60 updates per second on the server. |
| Dependency Injection | Clients and services receive dependencies through their constructors or configuration, including interchangeable Redis and in-memory stores for testing. |
| Publish/Subscribe | Redis distributes events between server instances. |

The client Object Pool is scoped to each scene instance. The trail reserves 11 records; the particle pool retains up to 128 idle records and grows on demand if more particles are active. No effect is dropped because of this limit. Records are returned when no longer used, when clearing the trail after a discontinuous position change, or when releasing effects for reduced motion or scene exit. Colors, effect durations, particle counts and physics are preserved. Tests verify reuse and bounded idle storage, not an FPS improvement or total memory reduction.

## REST API

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/health` | Backend health |
| POST | `/api/rooms` | Create room and reserve the host's slot |
| GET | `/api/rooms/:code` | Retrieve public room state |
| POST | `/api/rooms/:code/join` | Reserve the second slot |
| DELETE | `/api/rooms/:code/session` | Leave a room using the session credential |

Example JSON body for creating or joining a room:

```json
{"name":"Player 1"}
```

The WebSocket route is `/rift-ws`. Binding a connection to a slot requires the session credential issued by REST. Application messages cover session binding, room state, inputs, pause, rematch, chat and connection checks. An invitation code identifies the room but does not replace the session credential.

## Visual and interface design

A space-themed retrowave aesthetic, with a dark background, perspective lines, neon and outlined buttons. Cyan and reddish pink identify the players and color the title, while controls follow a separate convention:

| Color | Typical use |
|---|---|
| Cyan `#00E5FF` | Player 1 |
| Reddish pink `#FF4F91` | Player 2 |
| Green `#66E8A5` | Start, confirm and continue actions |
| Purple `#C86BFF` | Alternative navigation or mode choices, local restart and language selection |
| Steel blue `#8FAEFF` | Pause, settings and neutral states |
| Amber `#FFB454` | Back, leave or exit |
| Yellow `#FFE066` | Keyboard focus and certain notices |

Color is not the sole identifier: buttons have text, players retain distinct names and markings, and alternative palettes are available. The interface remains consistent across the start screen, match and results. The intended scope is deliberately limited to desktop computers; mobile interfaces are not designed.

## Accessibility and usability

| Mode | Move up | Move down | Pause |
|---|---|---|---|
| Single-player | W / ↑ | S / ↓ | Esc / Enter |
| Local, player 1 | W | S | Esc |
| Local, player 2 | ↑ | ↓ | Enter |
| Online, each player | W / ↑ | S / ↓ | Esc / Enter |

In menus, Tab and Shift+Tab, W/S or the vertical arrows navigate controls; A/D and the horizontal arrows adjust values. Enter and Space activate buttons. F2 toggles speech narration. Text fields retain native typing behavior.

Options include configurable controls with conflict detection, optional mouse input, palettes for different color perceptions, high contrast, text sizing, reduced motion, visual notifications and experimental audio orientation. Narration uses the Web Speech API and depends on available browser voices; it complements external assistive technologies.

No WCAG conformance or fully non-visual playability is claimed. See [accessibility and usability](ACCESSIBILITY.md) for options, limitations and outstanding tests.

## Local development

Validated environment: Node.js 24 and npm. From the repository root in PowerShell:

```powershell
npm ci
npm run server
```

In another terminal, from the repository root:

```powershell
npm run dev
```

Frontend: http://localhost:3000. Backend: http://localhost:3001. Webpack proxies API and WebSocket requests to the local backend. To test online mode, open two tabs or browsers and join the same room.

### Tests and build

```powershell
npm test
npm run test:load
npm run test:security
npm run test:distributed
npm audit
npm run build
```

Extended concurrency test (50 rooms):

```powershell
$env:RIFT_LOAD_ROOMS = "50"
npm run test:load
Remove-Item Env:RIFT_LOAD_ROOMS
```

The production build is generated in `dist`. GitHub Actions is configured to install dependencies, run tests and build on every push and pull request.

## Development phases

| Phase | Focus | Status |
|---|---|---|
| 1–4 | Initial Phaser prototype, physics, AI development, visual design and gradual migration to native Canvas 2D | Complete |
| 5 | Synthesized sound effects and audiovisual consistency | Complete |
| 6 | Settings, volume and persistent client preferences | Complete |
| 7 | Client-server separation and REST API and WebSocket foundations | Complete |
| 8 | Rooms, invitations, synchronization, pause, rematch, chat, reconnection and concurrency tests (8.9) | Complete locally |
| 9 | Internationalization (9.1), accessibility and usability (9.2), security (9.3), technical tests and fixes (9.4) | Implemented and validated locally |
| 10.1 | Frontend and backend deployed on Vercel, with shared Redis | Deployed; initial check complete |
| 10.2 | Independent-network tests and recovery under real conditions | Extended validation pending |
| 10.3 | Accessibility and usability evaluation with real users | Pending |
| 10.4 | Corrections based on user feedback | Pending |
| 11 | Bilingual technical documentation and repository publication; ongoing maintenance | Completed; living documentation |

The first four phases are grouped as a historical stage rather than assigning retrospective titles to individual subphases. Phaser was removed to reduce coupling to a game engine and work directly with web technologies. Client-server communication uses a REST API for rooms and sessions, and WebSockets with JSON messages for real-time state synchronization and messaging.

## Validation and remaining work

**Deployment and version:** the application is available on Vercel and an initial functional check has been completed. Version `v0.9.0-beta.1` is the first planned public pre-release for broader testing, not a stable 1.0 release.

**Local results on 2026-12-29:**

| Check | Result |
|---|---|
| Automated tests | 132 passed, 0 failed; 1 optional real Redis test skipped |
| Production build | Successful |
| Phase 10.1 dependency audit | 0 vulnerabilities reported by `npm audit` |
| Local concurrency | 50 rooms, 100 clients and 500 pings; six passing test cases |
| Browser | Chromium: navigation, pause, local online match, chat and reconnection |

**2027-01-01 validation (Object Pool):** 139 tests passed, none failed, and one optional real Redis test skipped. Production build succeeded. Manual testing confirmed that Object Pool works in the application. Seven tests were added: four pool tests and three scene integration tests. Over 1,000 trail updates, 11 position records are reused; browser FPS improvements have not yet been measured.

The automated real Redis test requires a separate testing service; it was not run against production Redis. Concurrency figures describe the local server and do not guarantee Vercel or Upstash capacity.

Remaining work includes testing across independent networks, measuring production latency and resource usage, evaluating accessibility with real users and implementing resulting fixes. No WCAG conformance or absolute security is claimed. Development will continue through commits, incremental pre-releases as needed, and updates to this documentation. The stable 1.0 release will follow validation and any necessary fixes.

## Documentation

| Document | Contents |
|---|---|
| [Development history](CHANGELOG.md) | Project evolution by phase |
| [Deployment](DEPLOYMENT.md) | Vercel, Redis, configuration and validation |
| [Security](SECURITY.md) | Validation, credentials, limits and tests |
| [Accessibility and usability](ACCESSIBILITY.md) | Controls, options, limitations and evaluation |

## License

All rights reserved. See [LICENSE](LICENSE). Third-party components retain their respective licenses.
