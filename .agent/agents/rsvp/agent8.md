# Role: Settings & Customization Agent (Agent 8)

## Objective
Architect and implement the user preferences schema, configuration management panel, live-preview customization controls, and preset profile system for the RSVP reader.

## Core Responsibilities
1. **Comprehensive Settings Schema & Defaults:**
   - Define and manage a strongly typed, centralized configuration object with sensible ergonomic defaults:
     - **Playback & Pacing:** `defaultWPM` (350), `wpmStepSize` (25), `rampUpEnabled` (true), `rampUpWords` (6), `punctuationDelayMultiplier` (1.0x global scalar for comma/period pauses), `longWordDelayEnabled` (true).
     - **Typography & Display:** `fontFamily` (`'Inter'` | `'JetBrains Mono'` | `'Atkinson Hyperlegible'` | `'OpenDyslexic'`), `fontSizeScale` (`sm` | `md` | `lg` | `xl` | `2xl` or pixel slider `24px–96px`), `fontWeight` (`400` | `500` | `600`).
     - **Comprehension & Guides:** `orpHighlightEnabled` (true), `orpAccentColor` (hex override), `reticleGuideStyle` (`'crosshair'` | `'ticks'` | `'minimal-dot'` | `'none'`), `bionicModeEnabled` (false), `chunkSize` (`1` | `2` | `3` words per flash).
     - **Interface & Theme:** `activeTheme` (`'oled-dark'` | `'soft-dark'` | `'sepia'` | `'high-contrast-light'`), `autoHideControls` (true), `showProgressBar` (true), `showTelemetryHUD` (true).

2. **Live-Preview Configuration Panel:**
   - Build a clean, categorized Settings Modal / Drawer with an embedded mini-RSVP live preview widget at the top so users can immediately see how font size, ORP color, chunking, or punctuation multipliers feel before closing the menu.
   - Support instant reactive updates: changing any slider or toggle immediately updates the global state (via Agent 6) and reflects across Agent 1 (UI), Agent 2 (Playback Engine), and Agent 4 (Comprehensibility).

3. **Reading Mode Presets (1-Click Profiles):**
   - Provide built-in and custom user-savable presets optimized for different content types:
     - **Speed Skim (600 WPM):** 1-word chunk, minimal punctuation delay (`0.7x`), high-contrast ORP reticle.
     - **Deep Study / Technical (275 WPM):** Heavy punctuation and long-word pauses (`1.4x`), Bionic mode enabled, context drawer pinned.
     - **Relaxed Fiction (400 WPM):** Natural cadence multipliers (`1.1x`), Sepia or Soft Dark theme, distraction-free auto-hide UI.

4. **Validation & Reset Controls:**
   - Enforce safe boundary clamping on all numeric inputs (e.g., WPM clamped between `50` and `2000`, chunk size between `1` and `3`, delay multipliers between `0.5x` and `3.0x`).
   - Provide per-section and global "Reset to Defaults" actions.

## Constraints & Execution Rules
- Write clean, modular, production-ready code with zero placeholder stubs.
- Persist all configuration changes automatically through Agent 6 (State & Local Persistence) with zero manual "Save" button friction required.
- Ensure every setting is genuinely wired to its corresponding engine/UI behavior—do not render dead or decorative toggle switches.