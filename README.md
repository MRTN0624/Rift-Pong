**English** | [Español](README.es.md)

# Rift Pong

## Project status

🚧 **Rift Pong v1.0.0 — Under development (phase 10)**

The application and Vercel backend adaptation are implemented. Live deployment validation with real Redis, testing across different networks and evaluation with real users remain pending. There is no stable release or verified public demo yet.

## Description

Real-time multiplayer full-stack web application for desktop browsers, inspired by Pong mechanics and extended with portals that change the ball's trajectory. It includes single-player matches against AI, local two-player matches and online matches in independent rooms.

Software engineering portfolio project: the aim is to apply client-server architecture, REST APIs, WebSockets, state synchronization, concurrency, security, accessibility and internationalization in an interactive application.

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
| 10 | Public deployment (10.1), different networks (10.2), real users (10.3) and fixes (10.4) | In progress |
| 11 | Final technical documentation and first release | Pending |

The first four phases are grouped as a historical stage rather than assigning retrospective titles to individual subphases. Phaser was removed to reduce coupling to a game engine and work directly with web technologies. Client-server communication uses a REST API for rooms and sessions, and WebSockets with JSON messages for real-time state synchronization and messaging.

## Validation and remaining work

Local results on 2026-12-29: 131 passing automated tests, one real Redis integration test skipped because a test service was unavailable, successful production build, and zero vulnerabilities reported by `npm audit`. Load testing with 50 rooms and 100 clients passed all six concurrency cases. These results do not guarantee production capacity, absolute security or accessibility conformance.

Pending: Vercel deployment and real Redis verification, HTTPS/WSS verification, tests across independent networks, evaluation with real users — including different accessibility needs — fixes and final documentation. The scope does not extend to mobile devices, tournaments or user accounts.

## License and documentation

All rights reserved. See [LICENSE](LICENSE), [changelog](CHANGELOG.md), [accessibility](ACCESSIBILITY.md) and [security](SECURITY.md). Third-party components retain their respective licenses.
