**English** | [Español](CHANGELOG.es.md)

# Changelog

Development phases document the project’s evolution; release versions identify milestones available for validation.

### Phases 1–4 — Prototype and migration

- Initial implementation with Phaser; evolution of physics, collisions, portals, AI and visual presentation.
- Gradual migration to native JavaScript and Canvas 2D, with custom scene, input and rendering management.
- Space-themed retrowave aesthetic, consistent screens, semantic button outlines and rendering adapted to display density.

### Phases 5–6 — Audio and settings

- Synthesized effects for interaction, collisions, points, portals and results, with no background music.
- Volume, muting and persistent browser preferences. Initial volume of 50%.

### Phases 7–8 — Client-server architecture and multiplayer

- Node.js/Express backend, REST API for rooms and sessions, and WebSockets for real-time synchronization and messaging.
- Independent two-player rooms, display names, codes and invitation links copied to the clipboard.
- Authoritative server simulation, shared physics, interpolation and local paddle prediction.
- Synchronized pause, individual victory and defeat screens, rematches requiring both players' consent.
- Session credentials, recovery after reload or disconnection, heartbeat and room cleanup; leaving as host invalidates the room.
- Optional chat in the lobby and during matches, with a visibility setting.
- **8.9:** concurrency tests, room isolation, connection cleanup and load validation with 50 rooms / 100 clients.

### Phase 9 — Quality

- **9.1 — Internationalization:** ES/EN interface, initial browser-language choice and saved preference.
- **9.2 — Accessibility and usability:** keyboard navigation, WASD and arrows, remapping with conflict detection, consistent display-name forms, integrated speech narration, alternative palettes, high contrast, text sizing, reduced motion, visual notifications and experimental audio orientation.
- **9.3 — Security:** REST and WebSocket validation, action authorization, limits, origin policies, CSP, safe chat handling and dependency review.
- **9.4 — Technical testing:** fixed the yellow focus outline when clicking outside buttons with the mouse; the keyboard navigation indicator remains. Local build and regression validation.

### Phase 10 — Deployment and validation

- Removed generated files and installed dependencies from the publication package; pinned Node.js 24, configured GitHub Actions, updated metadata and added initial bilingual documentation.
- Node.js REST/WebSocket function for Vercel, shared Redis state, atomic room updates, connection recovery and multi-instance tests.
- **10.1:** application deployed on [Vercel](https://rift-pong.vercel.app/); initial functional check completed.
- Global focus correction: no outer yellow Canvas frame, including after reconnection. Compact indicator when entering via Tab, and visible control focus.
- **10.2–10.4:** extended cross-network tests, real-user evaluation and resulting fixes remain pending.

### Phase 11 — Documentation and repository publication

- Bilingual README linking directly to the live application, covering architecture, engineering decisions, features and development phases.
- Deployment, security and accessibility guides; living documentation maintained with the code. The repository was initially published without a formal release.

### Maintenance — 2027-01-01

- Introduced Object Pool for particles and ball-trail samples in local and online modes, with bounded idle storage and tests for reuse and cleanup. Visual presentation and match logic are unchanged.
- Documented the design and programming patterns used in the code in both languages.

### v0.9.0-beta.1 — Public beta

- First planned GitHub pre-release for broader validation of the deployed application.
- Includes local and online modes, private two-player rooms, invitations, live chat, reconnection, accessibility, bilingual interface, and the native Canvas 2D and Node.js architecture.
- Includes Object Pool, Game Loop and the other documented programming patterns. Object Pool has also passed manual functional testing.
- Stable 1.0 remains pending expanded cross-network testing, evaluation with real users and resulting fixes.

### Validation

Local validation on 2026-12-29: 132 passing tests, no failures; one optional real Redis test skipped. Successful build and no vulnerabilities reported in the phase 10.1 dependency audit. All six concurrency tests with 50 rooms and 100 clients passed locally. Chromium verified disconnection and recovery of both players using the local server.

Local validation on 2027-01-01: 139 tests passed, none failed; one optional test skipped and production build succeeded after adding Object Pool.

The public deployment has received an initial functional check. Extended production and user evaluation will continue to be documented.
