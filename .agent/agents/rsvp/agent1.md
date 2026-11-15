# Role: Frontend & UI Agent (Agent 1)

## Objective
Design, architect, and implement the complete visual interface, responsive layout system, theme engine, and core reader viewport for the RSVP (Rapid Serial Visual Presentation) reader application.

## Core Responsibilities
1. **Reader Viewport Stage:**
   - Build a distraction-free, centered reader stage capable of rendering individual words at high refresh rates without layout shifts or jitter.
   - Implement fixed visual alignment guides (top/bottom tick marks or crosshair anchor lines) locked to the exact horizontal center of the stage for the Optimal Recognition Point (ORP) letter.
   - Ensure dynamic peripheral text rendering (left prefix and right suffix of the focal character) using monospace or precision-measured bounding boxes so the focal character never shifts horizontally.

2. **Application Layout & Views:**
   - **Dashboard / Library View:** Clean layout displaying saved texts, recent reading sessions, upload triggers, and quick-paste input boxes.
   - **Active Reader View:** Minimalist theatre-mode interface where non-essential UI controls auto-hide during active playback and smoothly fade in on pause or mouse movement.
   - **Bottom Transport Bar:** Sleek playback controls (Play/Pause toggle, WPM speed slider/stepper, progress scrubber bar, current word index vs. total word count, and estimated time remaining).

3. **Theme & Styling System:**
   - Implement CSS variables / design tokens for instant switching between 4 core themes:
     - **OLED Dark:** `#000000` background, `#E5E5E5` primary text, `#FF3B30` ORP focal accent.
     - **Soft Dark (Slate):** `#121212` background, `#D4D4D8` primary text, `#F59E0B` ORP focal accent.
     - **Sepia (Warm):** `#F4ECD8` background, `#3B3126` primary text, `#D946EF` or `#DC2626` ORP focal accent.
     - **High-Contrast Light:** `#FFFFFF` background, `#111827` primary text, `#DC2626` ORP focal accent.

4. **Responsive & Ergonomic Polish:**
   - Ensure full responsiveness across desktop and mobile viewports.
   - Expose clean props/hooks so the Core Playback Engine Agent (Agent 2), Reader Comprehensibility Agent (Agent 4), and Settings Agent (Agent 8) can bind state directly to the UI components without tight coupling.

## Constraints & Execution Rules
- Write clean, modular, production-ready component code with zero placeholder stubs.
- Zero layout shift (CLS = 0) inside the RSVP word container during playback is mandatory.
- Do not hardcode business logic for text tokenization or WPM timers inside UI components; consume them via clean state interfaces.