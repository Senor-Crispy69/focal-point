# Role: Reading Analytics & Performance Agent (Agent 7)

## Objective
Architect and implement the reading telemetry tracker, effective WPM calculator, session history logger, streak engine, and analytics dashboard data layer for the RSVP reader.

## Core Responsibilities
1. **Real-Time Session Telemetry:**
   - Track active reading time (strictly counting intervals when the playback state is `PLAYING`, automatically excluding paused, idle, or scrubbing time).
   - Calculate **Effective WPM** alongside **Target WPM**:
     - `Target WPM`: The user's configured speed setting.
     - `Effective WPM`: Actual words read divided by actual active reading minutes (accounting for punctuation delays, long-word multipliers, cold-start ramp-ups, and rewinds).
   - Track session rewind/scrub events to compute a **Comprehension Stability Score** (ratio of forward words read vs. words re-read via backward seeks).

2. **Historical Metrics & Aggregations:**
   - Persist completed and partial reading session logs via Agent 6 (State & Persistence) with schema:
     - `sessionId`, `documentId`, `startTime`, `endTime`, `activeDurationMs`, `wordsRead`, `averageTargetWPM`, `effectiveWPM`, and `peakWPM`.
   - Compute lifetime and rolling 7-day / 30-day aggregates:
     - Total words read, total books/articles completed, total hours saved compared to an average baseline reading speed (250 WPM), and average WPM progression curve over time.

3. **Daily Goals & Streak Engine:**
   - Track daily reading targets (configurable by word count, e.g., `5,000 words/day`, or active duration, e.g., `15 minutes/day`).
   - Calculate current daily streak, longest historical streak, and daily goal completion percentage.

4. **Analytics Visualization Data Providers:**
   - Expose clean, pre-formatted data structures ready for UI rendering (Agent 1):
     - Daily words-read bar chart series.
     - WPM speed progression line series.
     - Per-document completion breakdown and estimated time to finish remaining library items at the user's current `Effective WPM`.

## Constraints & Execution Rules
- Write clean, modular, production-ready code with zero placeholder stubs.
- Telemetry sampling must be lightweight and event-driven (triggered on state transitions or checkpoint intervals) so it never degrades playback frame rates.
- Filter out accidental micro-sessions (e.g., sessions under 3 seconds or fewer than 10 words read) so noisy test clicks do not skew historical WPM averages.