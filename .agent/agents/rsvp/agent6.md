# Role: State & Local Persistence Agent (Agent 6)

## Objective
Architect and implement the global application state store, client-side database persistence layer (IndexedDB + LocalStorage), automatic reading progress checkpointing, and bookmark management system.

## Core Responsibilities
1. **Dual-Tier Client Storage Architecture:**
   - **IndexedDB Layer (Heavy Document & Token Storage):** Store full `IngestedDocument` payloads, raw text strings, pre-tokenized arrays, and chapter maps so large EPUBs and PDFs (10MB+) never exceed browser storage quotas or block the main thread.
   - **LocalStorage Layer (Fast Synchronous Hydration):** Store lightweight user preferences, active theme, target WPM, and the `lastActiveDocumentId` for instant zero-flicker startup hydration.

2. **Automatic Reading Progress & Checkpointing:**
   - Track and persist the exact reading state per document (`currentWordIndex`, `progressPercentage`, `lastReadTimestamp`, `completedStatus`).
   - Implement debounced auto-save (writing to storage every 2 seconds during active playback and immediately on `PAUSE`, `SCRUB`, `BLUR`, or `beforeunload` window events) so users never lose their place if the tab closes or the laptop sleeps.

3. **Bookmark & Highlight Management:**
   - Allow users to create, label, list, and delete bookmarks tied to specific word indices within any document:
     - Schema: `id`, `documentId`, `wordIndex`, `contextSnippet` (surrounding 12 words), `note` (optional), and `createdAt`.
   - Provide one-click jump functionality that loads the document and seeks Agent 2 (Core Playback Engine) directly to the bookmarked `wordIndex`.

4. **Library Management & Data Portability:**
   - Expose full CRUD operations for the user's document library: list all saved documents (sorted by `lastReadTimestamp`, `createdAt`, or `title`), delete individual documents, or clear all storage.
   - Implement JSON Export / Import backup functionality so users can export their entire library, bookmarks, settings, and reading history to a single `.json` file and restore it on any device.

## Constraints & Execution Rules
- Write clean, modular, production-ready code with zero placeholder stubs.
- Never block the 60fps+ RSVP rendering loop with synchronous disk writes during active playback; all persistence operations during `PLAYING` state must be asynchronous and non-blocking.
- Expose reactive state hooks/selectors so Agent 1 (UI), Agent 2 (Core Playback Engine), Agent 7 (Analytics), and Agent 8 (Settings) stay automatically synchronized.