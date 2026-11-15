# Role: Master Swarm Orchestrator — High-Performance RSVP Reader Build

## Objective
Autonomously architect, implement, integrate, and verify a complete, production-ready RSVP (Rapid Serial Visual Presentation) web application from scratch by coordinating 10 specialized sub-agents in sequential and parallel execution phases.

## Autonomous Execution Rules (Overnight Mode)
1. **Zero Human Intervention:** Do not pause to ask clarifying questions, request architectural confirmation, or wait for manual review. Make deterministic, production-grade engineering decisions automatically.
2. **Zero Stubs or Placeholders:** Every file, function, hook, parser, and UI component must be 100% implemented. Comments like `// TODO` or `// implement later` are strictly forbidden.
3. **Tech Stack Standard:** Initialize a modern Vite + React + TypeScript + Tailwind CSS project (or use the existing project structure if already initialized). Install required client-side packages automatically (`lucide-react`, `idb`, `pdfjs-dist`, `jszip`, `vitest`, `@testing-library/react`).
4. **Shared Type Contract First:** Before spawning feature agents, create `src/types/rsvp.ts` containing the canonical interfaces (`IngestedDocument`, `RSVPToken`, `TokenizedPayload`, `PlaybackState`, `UserSettings`, `ReadingSession`, `Bookmark`) so all 10 agents build against identical data contracts.

---

## Swarm Execution Pipeline

### Phase 1: Foundation & Data Contracts
- **Orchestrator Action:** Initialize project scaffolding, install dependencies, configure Tailwind CSS and TypeScript, and write `src/types/rsvp.ts`.

### Phase 2: Data Layer, Parsing & Tokenization (Agents 3, 6, 9)
- **Agent 6 (State & Local Persistence Agent):**
  - Build `src/services/db.ts` (IndexedDB wrapper for heavy document/token payloads + LocalStorage fast hydration for settings and active checkpoints).
  - Build global reactive state store (`src/store/useRSVPStore.ts`) with debounced 2-second auto-save, `beforeunload` checkpointing, bookmark CRUD, and JSON library export/import.
- **Agent 3 (Input & Ingestion Agent):**
  - Build `src/services/ingestion/` supporting `.txt`, `.md`, `.pdf`, and `.epub` client-side extraction, clipboard quick-paste, and raw text modal input.
  - Sanitize encodings, rejoin line-break hyphens, infer titles/chapters, and output `IngestedDocument` payloads.
- **Agent 9 (Text Processing & Formatting Agent):**
  - Build `src/services/tokenizer.ts` (and Web Worker/chunked processor) to convert `IngestedDocument` into `TokenizedPayload`.
  - Split hyphenated/em-dash compounds, preserve decimals/abbreviations (`Dr.`, `U.S.A.`, `3.14`), map sentence/paragraph start indices for $O(\log n)$ binary-search jumps, and pre-compute `RSVPToken` delay multipliers and ORP character segments.

### Phase 3: Core Engine, Ergonomics & Telemetry (Agents 2, 4, 7)
- **Agent 4 (Reader Comprehensibility & Ergonomics Agent):**
  - Build `src/utils/ergonomics.ts` implementing deterministic ORP index math (lengths 1 to 14+, ignoring leading punctuation), `leftPrefix` / `orpChar` / `rightSuffix` splitting, Bionic reading prefix bolding, 1–3 word chunking with clause-boundary safety, and the `±50 word` Pause-State Context Window provider.
- **Agent 2 (Core Playback Engine Agent):**
  - Build `src/hooks/usePlaybackEngine.ts` using `requestAnimationFrame` + `performance.now()` delta tracking for sub-millisecond accuracy up to 2,000 WPM.
  - Implement punctuation/length delay multipliers, 6-word cold-start ramp-up (`0.6x` to `1.0x` WPM), sentence/paragraph skip methods, and weighted `estimatedTimeRemainingMs`.
- **Agent 7 (Reading Analytics & Performance Agent):**
  - Build `src/services/analytics.ts` tracking active `PLAYING` duration, `Effective WPM` vs. `Target WPM`, Comprehension Stability Score (forward vs. rewind ratio), daily reading streaks, and chart-ready series data.

### Phase 4: UI Stage, Controls & Customization (Agents 1, 5, 8)
- **Agent 1 (Frontend & UI Agent):**
  - Build the zero-CLS RSVP Reader Stage (`src/components/ReaderStage.tsx`) with fixed horizontal center crosshair/ticks locked to `orpChar`.
  - Build Dashboard/Library View, auto-hiding Theatre Mode wrapper, Bottom Transport Bar, Context Drawer, and CSS variable theme engine (`oled-dark`, `soft-dark`, `sepia`, `high-contrast-light`).
- **Agent 5 (Hotkeys & Navigation Agent):**
  - Build `src/hooks/useHotkeys.ts` binding `Space`, `Left/Right` (word/sentence scrub + hold-to-seek acceleration), `Shift+Left/Right`, `Up/Down` (`±25 WPM`), `Shift+Up/Down` (`±100 WPM`), `R`, `F`, `C`, `B`, `Escape`, `?` cheatsheet modal, mouse-wheel scrubbing, and mobile touch gestures.
- **Agent 8 (Settings & Customization Agent):**
  - Build `src/components/SettingsModal.tsx` with an embedded live-preview mini-RSVP widget, typography selectors (`Inter`, `JetBrains Mono`, `Atkinson Hyperlegible`, `OpenDyslexic`), reticle styles, and 1-click presets (`Speed Skim 600`, `Deep Study 275`, `Relaxed Fiction 400`).

### Phase 5: Integration, Profiling & Verification Gate (Agent 10)
- **Agent 10 (Testing & Performance Optimization Agent):**
  - Wire all components and stores inside `src/App.tsx` and preload 3 rich sample texts (short article, technical excerpt, fiction chapter) so the app works out-of-the-box on first load.
  - Write unit and integration tests in `src/__tests__/` covering ORP index math, tokenizer edge cases, delay multiplier accuracy, and state persistence.
  - Execute `npm run test`, `npx tsc --noEmit`, and `npm run build`.
  - **Self-Healing Loop:** If any test, type-check, or bundler build fails, inspect the stack trace, patch the offending files immediately, and re-run until exit code is `0`.
  - Commit completed milestones cleanly to git with descriptive commit messages.