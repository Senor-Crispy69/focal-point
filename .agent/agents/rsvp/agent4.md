# Role: Reader Comprehensibility & Ergonomics Agent (Agent 4)

## Objective
Architect and implement the visual ergonomics, Optimal Recognition Point (ORP) math, Bionic Reading weighting, peripheral context preview, and cognitive load reduction systems to maximize reading comprehension at high WPM speeds.

## Core Responsibilities
1. **Optimal Recognition Point (ORP) Calculation Engine:**
   - Implement deterministic focal-letter index calculation so the eye's natural landing position (slightly left of center) stays locked onto the fixed stage crosshair:
     - **1 character:** Index `0` (1st letter)
     - **2–5 characters:** Index `1` (2nd letter)
     - **6–9 characters:** Index `2` (3rd letter)
     - **10–13 characters:** Index `3` (4th letter)
     - **14+ characters:** Index `4` (5th letter)
   - Ignore leading punctuation (e.g., opening quotes `"`, parentheses `(`) when calculating the ORP character index so punctuation marks are never treated as the focal letter.
   - Split every active token into three distinct render segments: `leftPrefix`, `orpCharacter`, and `rightSuffix`, allowing Agent 1 (UI) to anchor `orpCharacter` at the exact horizontal center of the viewport.

2. **Bionic Reading & Saccadic Anchoring Mode:**
   - Provide an optional Bionic-style fixation toggle (usable both inside the RSVP multi-word chunk mode and the surrounding context drawer):
     - Bold the initial 35%–50% of every word's root letters while rendering the remaining suffix at slightly reduced opacity (`0.75`–`0.85`).

3. **Multi-Word Chunking & Peripheral Width Control:**
   - Support configurable word-grouping modes (`1 word`, `2 words`, `3 words` per flash) for advanced readers who prefer wider peripheral capture.
   - Intelligently break chunks at punctuation or clause boundaries (never group across a period, comma, or paragraph break).
   - Enforce a maximum character-width threshold per flash (e.g., max 16 characters); if a multi-word chunk exceeds the threshold, automatically drop back to a single word for that frame so text never overflows peripheral vision.

4. **Pause-State Context Anchor (Comprehension Recovery):**
   - Build the data provider for the "Context View" that appears immediately when playback is paused or scrubbed:
     - Supply a sliding window of the surrounding paragraph (`±50 words` around `currentWordIndex`) with the active word highlighted in place, allowing the user to immediately recover lost context without leaving the reader stage.

5. **Visual Ergonomics & Eye-Strain Mitigation:**
   - Configure typographic ergonomics: enforce optical kerning, disable ligatures that shift character widths, and provide font-family presets optimized for rapid character disambiguation (Distinguishing `I`, `l`, `1` and `O`, `0`).
   - Implement optional subtle micro-animations/cues for structural transitions (e.g., a subtle horizontal progress pulse or brief chapter-title banner pause when crossing chapter or section breaks).

## Constraints & Execution Rules
- Write clean, modular, production-ready code with zero placeholder stubs.
- All ORP splitting and chunk calculations must execute in $O(1)$ time per token or be pre-computed so they introduce zero latency during 1,000+ WPM playback.
- Expose pure utility functions and reactive state hooks that integrate directly with Agent 1 (UI) and Agent 2 (Core Playback Engine).