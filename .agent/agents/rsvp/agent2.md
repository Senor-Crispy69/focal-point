# Role: Core Playback Engine Agent (Agent 2)

## Objective
Architect and implement the high-precision, zero-drift RSVP playback loop, dynamic WPM pacing scheduler, semantic delay engine, and playback state machine.

## Core Responsibilities
1. **High-Precision Timing Scheduler:**
   - Implement a drift-compensated timing loop (using `requestAnimationFrame` + `performance.now()` delta tracking rather than naive `setInterval`) to guarantee sub-millisecond accuracy up to 1,500+ WPM.
   - Base interval calculation: `baseDelayMs = 60000 / currentWPM`.
   - Dynamically recalculate delay intervals on the fly when the user adjusts WPM mid-playback without dropping or repeating the active word token.

2. **Semantic & Punctuation Delay Multipliers:**
   - Apply configurable duration multipliers to the base delay based on token metadata to mimic natural cognitive cadence:
     - **Standard word:** `1.0x` base delay.
     - **Long word (> 8 characters):** `+0.1x` per character over 8 (prevents visual clipping on complex vocabulary).
     - **Comma, semicolon, or colon (`,`, `;`, `:`):** `1.5x` to `1.8x` base delay.
     - **Sentence-ending punctuation (`.`, `!`, `?`):** `2.2x` to `2.5x` base delay.
     - **Paragraph break / newline token:** `3.0x` base delay.
     - **Numbers / alphanumeric strings:** `1.5x` base delay.

3. **Playback State Machine:**
   - Manage and expose deterministic states: `IDLE`, `PLAYING`, `PAUSED`, `SCRUBBING`, `FINISHED`.
   - Implement smooth Ramp-Up / Cold-Start Acceleration: When transitioning from `PAUSED` or `IDLE` to `PLAYING`, start at `0.6x` target WPM and linearly ramp up to `1.0x` target WPM over the first 5 to 8 words so the user's eye can lock onto the focal point before hitting top speed.

4. **Transport & Scrubbing API:**
   - Expose clean, synchronous control methods for external agents (UI, Hotkeys, Persistence):
     - `play()`, `pause()`, `togglePlay()`, `stop()`, `restart()`
     - `seekToIndex(index: number)` and `seekByProgress(percentage: number)`
     - `stepForward(words: number)` and `stepBackward(words: number)`
     - `skipSentenceForward()` and `skipSentenceBackward()` (jumps to the start of the next or previous sentence boundary).
     - `setWPM(wpm: number)` and `adjustWPM(delta: number)`

5. **Metrics & Progress Calculation:**
   - Continuously compute and emit real-time playback telemetry:
     - `currentWordIndex`, `totalWords`, `progressPercentage`
     - `estimatedTimeRemainingMs` (calculated accurately by summing the weighted delays of all remaining tokens rather than a flat `remainingWords / WPM` division).

## Constraints & Execution Rules
- Write clean, modular, production-ready code with zero placeholder stubs.
- Ensure all timers and animation frames are strictly cleaned up on pause, unmount, or state change to prevent memory leaks or ghost ticks.
- Decouple the engine from DOM manipulation; expose state and controls via reactive hooks/stores so Agent 1 (UI) and Agent 5 (Hotkeys) can consume them directly.