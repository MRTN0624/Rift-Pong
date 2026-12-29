**English** | [Español](ACCESIBILIDAD.md)

# Rift Pong · Phase 9.2 — Accessibility and usability

The desktop web interface, local and single-player modes, two-player online rooms, shared physics and button color convention are retained. Accessibility introduces no accounts, rankings, background music or additional runtime dependencies.

## Features and default controls

| Context | Up | Down | Pause |
|---|---|---|---|
| Local single-player | W or ↑ | S or ↓ | Esc or Enter |
| Local, player 1 | W | S | Esc |
| Local, player 2 | ↑ | ↓ | Enter |
| Online (each player) | W or ↑ | S or ↓ | Esc or Enter |

- Menus: Tab / Shift+Tab, ↑/↓ and W/S; ←/→ and A/D adjust sliders and navigate horizontally between buttons on the same row. A/D also adjust Accessibility selectors. WASD navigation can be disabled without disabling the arrows. Enter or Space activates the focused button. Esc goes back or closes where appropriate. Yellow outlines indicate keyboard focus on controls. The canvas never displays an outer focus frame, including during pause and reconnection. Explicit Tab navigation into the arena shows a compact keyboard-active indicator.
- In the pause menu, Enter activates the focused button; Continue is initially selected. Chat and display-name/code fields preserve native typing and HTML activation. Letters, arrows and Space edit text rather than move focus. Tab / Shift+Tab moves between controls. Enter confirms the main action or advances to the next empty field when present; Esc returns to the preceding screen where applicable.
- Settings → Accessibility → Controls → Customize controls supports up to two keys per action and mode. Each action needs at least one key; no duplicate keys are allowed within a profile or across the two simultaneous local-player profiles. Save controls commits changes; Reset restores defaults. Four profiles can be edited independently, with unsaved edits retained while switching profiles. Conflicts show the key, profile and action and prevent saving until resolved. Separate play modes can reuse keys.
- Optional mouse input moves the player's paddle in single-player and online modes when the arena has focus. Speed remains limited to the mode's rules. It does not apply to local two-player mode.
- Local and online use consistent backgrounds, titles, typography, outlines, display-name inputs, validation and keyboard controls. Local display names are optional, up to 16 characters, and follow the same naming rules as online. Names persist when restarting or playing again and appear on the score and results screens. There is no account login.

## Accessibility panel

The panel uses the same visual design as Settings and has four sections: speech narration, vision and motion, controls and audio orientation. Checkboxes activate with Enter or Space. Vertical arrows and W/S move through controls; horizontal arrows and A/D adjust values. Tab and Shift+Tab preserve standard navigation. Esc or Back returns to the previous section or Settings. The panel retains semantic HTML controls and internal scrolling where text enlargement requires it.

## Integrated narration

- F2 or the Voice · F2 button toggles narration without requiring a separately installed screen reader. It is off by default. The first interaction offers an F2 hint; automatic playback before interaction is not guaranteed.
- Uses the Web Speech API and voices available to the browser (es-ES/en-US). Speech can depend on operating-system or browser-provider voices and may be unavailable. No independent TTS engine is bundled; the backend does not send narration audio.
- Reads screen context, focused controls, selected values, match state, score, results, connection status and notices. New messages are read only if chat narration is enabled and chat is visible; the entire history is not read at once.
- Independent voice volume and speed. Priority handling avoids overlapping narration and retains a pending announcement when a more important one is playing.
- Semantic buttons, forms, accessible labels, status regions and native navigation remain available to external assistive technologies. Integrated narration complements rather than replaces them.

## Vision, audio and motion

- Original cyan/reddish-pink palette and protanopia, deuteranopia and tritanopia alternatives. Alternative palettes change player identity colors, not the semantic colors of buttons.
- Paddles retain one mark (player 1) or two (player 2), in addition to their positions and names. Alternative palettes and high-contrast mode also mark portals.
- High contrast darkens backgrounds and reinforces text. The 100/110/120% text-size options enlarge Canvas text and parts of the HTML UI; this alone does not meet the WCAG 200% enlargement criterion.
- Reduced motion can follow system preferences or be set on/off. It limits particles, trails, pulses and decorative fades without stopping the ball or changing the rules.
- Optional visual notices for hits, rebounds, points, portals, pause and match end.
- Experimental audio orientation uses the Web Audio API: stereo panning for horizontal position, pitch for ball height, pulse frequency based on distance to the paddle, and reference tones for paddle and portals. Volume is independent; local two-player mode permits selecting a reference paddle. Headphones are recommended for testing. Equal non-visual playability is not claimed.

## Phase validation

Technical references: [WCAG 2.2](https://www.w3.org/TR/WCAG22/) and Nielsen's usability heuristics. They are evaluation references, not certifications. Spanish is selected for Spanish-language browsers, English otherwise, unless a saved preference exists.

From the repository root:

```bash
npm ci
npm test
npm run build
npm run server
# In another terminal:
npm run dev
```

Manual checks for user evaluation (phase 10.3):

- Visual: original and alternative palettes, text and status contrast, paddle and portal identity, long strings in both languages, desktop window sizes, browser zoom, measured contrast, text enlargement and reflow.
- Motor: navigate without a mouse from a newly opened tab, Tab in both directions, enable and disable WASD navigation, adjust volumes, speech speed and selectors with A/D, check text fields and chat, remap/save/reload/reset keys and test conflicts, optional mouse input and brief key presses.
- Auditory: mute effects, check points, rebounds, portals, pause and victory with visual notices, and verify that critical states do not depend solely on sound.
- Cognitive: clarity of control and naming instructions, semantic button consistency, understandable errors, pause and recovery, reduced motion and text enlargement.
- Voice: activate F2 from the start screen, navigate menus, settings, local and online modes; check ES/EN voices, independent volume and speed, interruption behavior, numbers and names, optional chat and behavior without compatible voices.
- Orientation: stereo headphones, different volumes, orientation without relying on color; evaluate with blind and low-vision users. Do not treat non-visual playability as validated before this evaluation.
- Online: two browsers, display names, lobby, chat, shared pause, reconnection, victory/defeat and rematch. Check remote resume while Accessibility is open and verify that local preferences do not change server rules.
- User evaluation: concrete tasks, time, errors, perceived control, fatigue, satisfaction and suggestions across different accessibility needs; address observed problems.

Automated tests do not replace evaluation of actual voices, color perception, audio-cue usefulness, assistive technologies or real users.
