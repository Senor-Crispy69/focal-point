# Project: FocalPoint RSVP — Cognitive Assessment & Reading Comprehension Engine

## Architecture
FocalPoint RSVP (`rsvp-reader/`) is a 100% client-side Vite 5 + React 18 + TypeScript 5 + Tailwind CSS 3 SPA deployed to Firebase Hosting with Firebase Auth and Cloud Firestore (zero backend servers, zero Cloud Functions, zero external LLM API keys).

The Cognitive Assessment & Reading Comprehension Engine is architected as a modular, deterministic, zero-API-key local NLP & discourse-analysis pipeline under `rsvp-reader/src/quiz/`, integrated seamlessly into FocalPoint's existing post-reading quiz trigger flow (`App.tsx`, `ReaderStage.tsx`), settings (`SettingsModal.tsx`, `settingsPresets.ts`), local/cloud persistence (`localPersistence.ts`, `cloudSyncService.ts`, `firestore.rules`), and analytics (`AnalyticsDashboard.tsx`).

### Data Flow
```text
IngestedDocument.rawText + settings.quizQuestionCount (4..30)
   │
   ▼ stripConversionSymbols()
textAnalyzer.ts  ──► DocumentAnalysis (cleanText, wordCount, distinctWordCount, paragraphs, annotated sentences)
   │
   ▼
tierPlanner.ts   ──► AssessmentPlan (Density Gate cap, fallback_applied, N=4 / 5..12 / 13..30 tier slots, section partitions)
   │
   ▼
cognitiveAssessmentEngine.ts + distractorEngine.ts
   │                 (question synthesis, false-association + over-generalization + contrast distractors,
   │                  blocklist check, character-length balancing, seeded A/B/C/D shuffle, verbatim 1–2 sentence excerpt)
   ▼
assessmentValidator.ts ──► Validated CognitiveAssessmentPayload (strict JSON schema)
   │
   ├──► RetentionQuizModal.tsx (inline 4..30 slider, metadata/fallback banner, A/B/C/D wrapped cards,
   │                            immediate 3-part Active Retrieval micro-feedback, auto-logged RetentionQuizResult)
   └──► retentionQuizGenerator.ts (backward-compatible adapter for legacy RetentionQuestion[] callers)
```

## Feature Inventory
Every Survey feature from `ORIGINAL_REQUEST.md` is assigned to Milestone M1 (none unassigned):

| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| F1 | Input Parameters & 4–30 Slider | `text` + `target_question_count` (`4..30`); update clamps in `settingsPresets.ts` & `localPersistence.ts` from `[3, 6]` to `[4, 30]`; replace `[3, 4, 5, 6]` buttons in `SettingsModal.tsx` with `4..30` range slider; add inline `4..30` slider in `RetentionQuizModal.tsx` wired to `onUpdateSettings` | M1 | survey (E1, E2, E3) |
| F2 | Volume & Density Gate | Generate `target_question_count` MCQs bounded `[4, 30]`; enforce Density Gate (~25–30 distinct words/question, e.g., `25` distinct words/question cap + non-redundant slot cap); set `fallback_applied: true` when `generated_questions < requested_questions` and display Density Gate notice in UI | M1 | survey (E1, E2, E3) |
| F3 | 4 Discrete Options (`A`–`D`) & Correct Key | Exactly 4 unique options keyed `A`, `B`, `C`, `D` with one unambiguous `correct_key`; render explicit `A`/`B`/`C`/`D` badges with full wrapped multi-line text (remove `truncate` clipping) | M1 | survey (E1, E2, E3) |
| F4 | Adaptive Tiering: $N = 4$ (Core Battery) | 1 `surface_recall`, 1 `core_concept`, 1 `inference`, 1 `anti_skim` (gracefully truncated if Density Gate caps below 4) | M1 | survey (E1, E3) |
| F5 | Adaptive Tiering: $5 \le N \le 12$ (Deep Retention Drill) | Even distribution across 4 core tiers + chronological sequence verification (`sequential_flow`) + explicit author intent / tone checks (schema-valid `core_concept` / `inference` tier) | M1 | survey (E1, E3) |
| F6 | Adaptive Tiering: $13 \le N \le 30$ (Exhaustive Mastery Deck) | Sequential start-to-finish thematic section partitioning; zero overlapping questions/concepts; ~40% factual recall (`surface_recall` + `sequential_flow`) and ~60% conceptual synthesis & inference (`core_concept` + `inference` + `anti_skim`) | M1 | survey (E1, E3) |
| F7 | Distractor Engineering | Zero throwaway options (strictly ban "All of the above" / "None of the above" / "Both/Neither of the above"); include 1 plausible false-association distractor (real passage terms paired incorrectly), 1 over-generalization distractor (exaggerated scope), and 1 contrast/reversal distractor; balanced character lengths across all 4 options (`maxLen / minLen <= 1.65`) | M1 | survey (E1, E3) |
| F8 | Feedback & Active Retrieval Engine | Immediate micro-feedback per question: (1) Status (`Correct` / `Incorrect`), (2) Verbatim 1–2 sentence `source_excerpt` (exact substring of normalized source text, no `…` truncation), (3) 1-sentence Cognitive Takeaway (`explanation`) explaining why the correct option holds and why the trap distractor fails | M1 | survey (E1, E2, E3) |
| F9 | Structured JSON Output & Validator | Valid, parseable JSON matching exact `ORIGINAL_REQUEST.md` schema (`assessment_metadata` + `questions[]`); strict runtime validator `validateAssessmentPayload()`; JSON export/copy utility | M1 | survey (E1, E3) |
| F10 | Backwards Compatibility, iOS HIG & Firestore Sync | Keep `generateRetentionQuiz` backward-compatible adapter, preserve 13-field `RetentionQuizResult` for `firestore.rules` & `AnalyticsDashboard`, preserve all iOS HIG modal classes (`w-10 h-1 bg-neutral-600 rounded-full mx-auto my-2`, `backdrop-blur-md bg-neutral-900/80`, `border-neutral-800/60`, `min-h-[44px] min-w-[44px]`, `data-scrollable="true"`), and keep all 42 existing Vitest tests green | M1 | survey (E1, E2, E3) |

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|--------------|--------|
| M1 | Cognitive Assessment Engine, UI Integration & Full Verification | Implement F1–F10 across `src/quiz/`, `src/types/rsvp.ts`, `src/settings/`, `src/storage/localPersistence.ts`, `src/App.tsx`, and comprehensive unit + integration tests | none | DONE (64/64 Vitest passed, `npm run build` exit 0, Iteration 2 Gate PASS: 2 Reviewers APPROVE, 2 Challengers APPROVE, Forensic Auditor CLEAN) |

## Interface Contracts

### `src/quiz/assessmentTypes.ts` (re-exported via `src/quiz/index.ts` and `src/types/rsvp.ts`)
```ts
export type CognitiveTier =
  | 'surface_recall'
  | 'core_concept'
  | 'inference'
  | 'anti_skim'
  | 'sequential_flow';

export type OptionKey = 'A' | 'B' | 'C' | 'D';

export interface AssessmentRequest {
  text: string;
  target_question_count: number; // Clamped integer in [4, 30]
}

export interface AssessmentMetadata {
  word_count: number;
  requested_questions: number;
  generated_questions: number;
  fallback_applied: boolean;
  target_retention_focus: string;
}

export interface AssessmentQuestion {
  id: number; // 1-based sequential integer
  tier: CognitiveTier;
  prompt: string;
  options: Record<OptionKey, string>;
  correct_key: OptionKey;
  source_excerpt: string; // Verbatim 1–2 sentences from normalized source text
  explanation: string; // 1-sentence cognitive takeaway
}

export interface CognitiveAssessmentPayload {
  assessment_metadata: AssessmentMetadata;
  questions: AssessmentQuestion[];
}

export interface QuestionFeedbackEvaluation {
  questionId: number;
  status: 'Correct' | 'Incorrect';
  isCorrect: boolean;
  selectedKey: OptionKey;
  correctKey: OptionKey;
  verbatimSnippet: string;
  cognitiveTakeaway: string;
}
```

### Engine Entry Points (`src/quiz/cognitiveAssessmentEngine.ts`)
- `generateCognitiveAssessment(request: AssessmentRequest, options?: { seed?: number }): CognitiveAssessmentPayload`
- `generateCognitiveAssessmentJSON(request: AssessmentRequest, options?: { seed?: number }): string`
- `evaluateQuestionResponse(question: AssessmentQuestion, selectedKey: OptionKey): QuestionFeedbackEvaluation`
- `validateAssessmentPayload(payload: unknown, sourceText?: string): { valid: boolean; errors: string[] }` (`src/quiz/assessmentValidator.ts`)

### Backward Compatibility (`src/quiz/retentionQuizGenerator.ts`)
- `generateRetentionQuiz(doc: IngestedDocument, questionCount?: number, attemptSeed?: number): RetentionQuestion[]` — delegates to `generateCognitiveAssessment` and maps to `RetentionQuestion[]` so existing callers and tests remain 100% compatible.

### UI & Persistence Contracts
- `settingsPresets.ts` (`validateAndClampSettings`) & `localPersistence.ts` (`sanitizeSettings`): clamp `quizQuestionCount` to `[4, 30]` (default `4`).
- `SettingsModal.tsx`: `<input type="range" min={4} max={30} step={1} />` with live count and cognitive tier mode label (`Core Battery`, `Deep Retention Drill`, `Exhaustive Mastery Deck`).
- `RetentionQuizModal.tsx`: receives `onUpdateSettings?: (partial: Partial<UserSettings>) => void` from `App.tsx`; exposes inline `4..30` slider; displays `assessment_metadata` + Density Gate banner when `fallback_applied === true`; renders `A`/`B`/`C`/`D` full-text wrapped option cards; renders immediate 3-part active-retrieval micro-feedback (`Status`, `Verbatim Text Snippet`, `Cognitive Takeaway`); emits standard 13-field `RetentionQuizResult` to `onCompleteQuiz`.

## Code Layout
All application code resides under `/home/antigravity/Senor-Crispy69/focal-point/rsvp-reader/`:
- `rsvp-reader/src/quiz/assessmentTypes.ts` (new)
- `rsvp-reader/src/quiz/textAnalyzer.ts` (new)
- `rsvp-reader/src/quiz/tierPlanner.ts` (new)
- `rsvp-reader/src/quiz/distractorEngine.ts` (new)
- `rsvp-reader/src/quiz/assessmentValidator.ts` (new)
- `rsvp-reader/src/quiz/cognitiveAssessmentEngine.ts` (new)
- `rsvp-reader/src/quiz/retentionQuizGenerator.ts` (modified)
- `rsvp-reader/src/quiz/RetentionQuizModal.tsx` (modified)
- `rsvp-reader/src/quiz/index.ts` (modified)
- `rsvp-reader/src/types/rsvp.ts` (modified)
- `rsvp-reader/src/settings/settingsPresets.ts` (modified)
- `rsvp-reader/src/settings/SettingsModal.tsx` (modified)
- `rsvp-reader/src/storage/localPersistence.ts` (modified)
- `rsvp-reader/src/App.tsx` (modified)
- `rsvp-reader/src/__tests__/cognitiveAssessment.test.ts` (new — comprehensive unit, boundary, tiering, distractor, verbatim, schema, and React UI integration tests)
- `rsvp-reader/src/__tests__/rsvp.test.ts` (existing 42 tests — must continue passing)

## Canonical Build & Test Commands
Run from `/home/antigravity/Senor-Crispy69/focal-point/rsvp-reader`:
- Tests: `npx vitest run`
- Build & Type-check: `npm run build` (`tsc -b && vite build`)
