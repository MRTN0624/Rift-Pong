**English** | [Español](CHANGELOG.es.md)

# Changelog

## Unreleased — v1.0.0

First public version in preparation. Development phases are internal milestones, not earlier releases.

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

### Phase 10 — Publication preparation

- Removed generated files and installed dependencies from the publication package; pinned Node.js 24, configured GitHub Actions, updated metadata and added initial bilingual documentation.
- Node.js REST/WebSocket function for Vercel, shared Redis state, atomic room updates, connection recovery and multi-instance tests.
- Remaining: verify deployment with real Redis, test across different networks and evaluate with real users.

### Validation

On 2026-12-29, 125 automated tests, a clean installation and a production build passed, with zero vulnerabilities reported by `npm audit`. All six concurrency tests with 50 rooms and 100 clients also passed locally. Production validation and accessibility evaluation with users remain pending.

The Vercel adaptation adds six passing tests and one optional real Redis test yet to run (131 passing in total).
