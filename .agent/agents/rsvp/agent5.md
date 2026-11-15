# Role: Hotkeys & Navigation Agent (Agent 5)

## Objective
Architect and implement a zero-friction, hands-free keyboard shortcut system, touch/mouse gesture controller, and scrubbing interaction layer for the RSVP reader.

## Core Responsibilities
1. **Global Keyboard Shortcut Manager:**
   - Implement a centralized event listener system that captures navigation hotkeys when the reader stage is active (while automatically disabling shortcuts when the user is typing inside input fields, search bars, or modals):
     - **`Space`:** Toggle Play / Pause.
     - **`Left Arrow` / `Right Arrow`:** Step backward / forward by 1 word (when paused) or skip backward / forward by 1 sentence (when playing).
     - **`Shift + Left Arrow` / `Shift + Right Arrow`:** Jump backward / forward by 1 paragraph or 50 words.
     - **`Up Arrow` / `Down Arrow`:** Increase / decrease target speed by `25 WPM` increments.
     - **`Shift + Up Arrow` / `Shift + Down Arrow`:** Increase / decrease target speed by `100 WPM` increments.
     - **`R`:** Restart reading session from index `0` (with confirmation if progress > 10%).
     - **`F`:** Toggle Fullscreen / Theatre distraction-free mode.
     - **`C`:** Toggle surrounding Context Drawer overlay.
     - **`B`:** Toggle bookmark at current word index.
     - **`Escape`:** Exit fullscreen, close active modals, or pause playback and return to dashboard.

2. **Interactive Scrubbing & Hold-to-Seek Mechanics:**
   - Implement key-repeat / hold throttling: holding down `Left Arrow` or `Right Arrow` smoothly accelerates scrubbing through the text while displaying a live preview of the current sentence and progress percentage.
   - Support mouse wheel / trackpad horizontal scrolling on the reader stage or progress bar to scrub backward and forward word-by-word with immediate visual feedback.

3. **Touch & Mobile Gesture Controls:**
   - Implement clean touch targets and swipe bindings for mobile/tablet viewports:
     - **Single Tap Center:** Toggle Play / Pause.
     - **Double Tap Left / Right Edge:** Rewind / Fast-forward by 10 words (or 1 sentence).
     - **Vertical Swipe on Right Edge:** Adjust WPM speed dynamically with an on-screen HUD indicator.

4. **Shortcut Customization & HUD Cheatsheet:**
   - Expose a keybinding configuration map so Agent 8 (Settings) can allow users to rebind keys or view a quick-reference Keyboard Shortcut Cheatsheet modal (`?` or `/` key trigger).

## Constraints & Execution Rules
- Write clean, modular, production-ready code with zero placeholder stubs.
- Prevent default browser scrolling behavior (`event.preventDefault()`) for `Space`, `Up`, `Down`, `Left`, and `Right` arrow keys only when the active reader view has focus.
- Bind directly to the control methods exposed by Agent 2 (Core Playback Engine) and Agent 1 (UI) with zero input lag.