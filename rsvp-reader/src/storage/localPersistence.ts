import type {
  Bookmark,
  IngestedDocument,
  LibraryBackupPayload,
  ReadingProgress,
  ReadingSessionLog,
  RetentionQuizResult,
  ReticleStyle,
  RSVPSettings,
  RSVPToken,
} from '../types/rsvp';
import { VALID_RETICLE_STYLES } from '../settings/settingsPresets';
import {
  clearAllDocumentsFromDb,
  getAllDocumentsFromDb,
  saveDocumentToDb,
} from './indexedDbStore';

export const STORAGE_KEYS = {
  SETTINGS: 'rsvp_reader_settings_v1',
  PROGRESS_MAP: 'rsvp_reader_progress_v1',
  BOOKMARKS: 'rsvp_reader_bookmarks_v1',
  SESSIONS: 'rsvp_reader_sessions_v1',
  QUIZ_RESULTS: 'rsvp_reader_quiz_results_v1',
  LAST_ACTIVE_DOC_ID: 'rsvp_reader_last_active_doc_v1',
  INITIALIZED_SAMPLES: 'rsvp_reader_samples_initialized_v1',
} as const;

export const DEFAULT_PERSISTED_SETTINGS: RSVPSettings = {
  defaultWPM: 350,
  wpmStepSize: 25,
  rampUpEnabled: true,
  rampUpWords: 6,
  punctuationDelayMultiplier: 1.0,
  longWordDelayEnabled: true,
  fontFamily: 'Inter',
  fontSizePx: 48,
  fontWeight: 500,
  orpHighlightEnabled: true,
  orpAccentColor: '#FF3B30',
  reticleGuideStyle: 'crosshair',
  bionicModeEnabled: false,
  chunkSize: 1,
  activeTheme: 'oled-dark',
  autoHideControls: true,
  showProgressBar: true,
  showTelemetryHUD: true,
  dailyGoalWords: 5000,
  dailyGoalMinutes: 15,
  useConversionSymbols: true,
  asteriskSlowdownEnabled: true,
  asteriskDelayMultiplier: 2.0,
  commaSlowdownEnabled: true,
  commaDelayMultiplier: 1.6,
  autoConvertOnIngest: false,
  longSentenceWordThreshold: 18,
  headingAsteriskPlacement: 'prefix',
  centerVerticalLineEnabled: false,
  centerHorizontalLineEnabled: false,
  focalBoundingBoxEnabled: false,
  peripheralVignetteEnabled: false,
  ghostContextWordsEnabled: false,
  rhythmPulseEnabled: false,
  guideOpacity: 0.45,
  autoPromptQuizOnFinish: true,
  quizQuestionCount: 4,
};

const fallbackStorage = new Map<string, string>();

function readRawItem(key: string): string | null {
  try {
    if (typeof localStorage !== 'undefined' && localStorage !== null) {
      return localStorage.getItem(key);
    }
  } catch {
    // Fallback to memory map if localStorage throws security errors
  }
  return fallbackStorage.get(key) ?? null;
}

function writeRawItem(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined' && localStorage !== null) {
      localStorage.setItem(key, value);
    }
  } catch {
    // Fallback to memory map if localStorage throws QuotaExceededError
  }
  fallbackStorage.set(key, value);
}

function removeRawItem(key: string): void {
  try {
    if (typeof localStorage !== 'undefined' && localStorage !== null) {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore
  }
  fallbackStorage.delete(key);
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.max(min, Math.min(max, num));
}

function normalizeSettings(raw: Partial<RSVPSettings> | null | undefined): RSVPSettings {
  const merged = { ...DEFAULT_PERSISTED_SETTINGS, ...(raw ?? {}) };
  const chunkSize: 1 | 2 | 3 =
    merged.chunkSize === 2 || merged.chunkSize === 3 ? merged.chunkSize : 1;
  const fontWeight: 400 | 500 | 600 =
    merged.fontWeight === 400 || merged.fontWeight === 600 ? merged.fontWeight : 500;

  return {
    ...merged,
    defaultWPM: Math.round(clampNumber(merged.defaultWPM, 50, 2000, DEFAULT_PERSISTED_SETTINGS.defaultWPM)),
    wpmStepSize: Math.round(clampNumber(merged.wpmStepSize, 5, 250, DEFAULT_PERSISTED_SETTINGS.wpmStepSize)),
    rampUpEnabled: Boolean(merged.rampUpEnabled),
    rampUpWords: Math.round(clampNumber(merged.rampUpWords, 1, 20, DEFAULT_PERSISTED_SETTINGS.rampUpWords)),
    punctuationDelayMultiplier: Number(
      clampNumber(
        merged.punctuationDelayMultiplier,
        0.5,
        3.0,
        DEFAULT_PERSISTED_SETTINGS.punctuationDelayMultiplier
      ).toFixed(2)
    ),
    longWordDelayEnabled: Boolean(merged.longWordDelayEnabled),
    fontSizePx: Math.round(clampNumber(merged.fontSizePx, 24, 96, DEFAULT_PERSISTED_SETTINGS.fontSizePx)),
    fontWeight,
    orpHighlightEnabled: Boolean(merged.orpHighlightEnabled),
    bionicModeEnabled: Boolean(merged.bionicModeEnabled),
    chunkSize,
    autoHideControls: Boolean(merged.autoHideControls),
    showProgressBar: Boolean(merged.showProgressBar),
    showTelemetryHUD: Boolean(merged.showTelemetryHUD),
    dailyGoalWords: Math.round(
      clampNumber(merged.dailyGoalWords, 100, 100000, DEFAULT_PERSISTED_SETTINGS.dailyGoalWords)
    ),
    dailyGoalMinutes: Math.round(
      clampNumber(merged.dailyGoalMinutes, 1, 600, DEFAULT_PERSISTED_SETTINGS.dailyGoalMinutes)
    ),
    useConversionSymbols: Boolean(merged.useConversionSymbols),
    asteriskSlowdownEnabled: Boolean(merged.asteriskSlowdownEnabled),
    asteriskDelayMultiplier: Number(
      clampNumber(
        merged.asteriskDelayMultiplier,
        1.0,
        5.0,
        DEFAULT_PERSISTED_SETTINGS.asteriskDelayMultiplier
      ).toFixed(2)
    ),
    commaSlowdownEnabled: Boolean(merged.commaSlowdownEnabled),
    commaDelayMultiplier: Number(
      clampNumber(
        merged.commaDelayMultiplier,
        1.0,
        4.0,
        DEFAULT_PERSISTED_SETTINGS.commaDelayMultiplier
      ).toFixed(2)
    ),
    autoConvertOnIngest: Boolean(merged.autoConvertOnIngest),
    longSentenceWordThreshold: Math.round(
      clampNumber(
        merged.longSentenceWordThreshold,
        8,
        50,
        DEFAULT_PERSISTED_SETTINGS.longSentenceWordThreshold
      )
    ),
    headingAsteriskPlacement:
      merged.headingAsteriskPlacement === 'suffix' ||
      merged.headingAsteriskPlacement === 'both'
        ? merged.headingAsteriskPlacement
        : 'prefix',
    reticleGuideStyle: VALID_RETICLE_STYLES.includes(
      merged.reticleGuideStyle as ReticleStyle
    )
      ? (merged.reticleGuideStyle as ReticleStyle)
      : DEFAULT_PERSISTED_SETTINGS.reticleGuideStyle,
    centerVerticalLineEnabled: Boolean(merged.centerVerticalLineEnabled),
    centerHorizontalLineEnabled: Boolean(merged.centerHorizontalLineEnabled),
    focalBoundingBoxEnabled: Boolean(merged.focalBoundingBoxEnabled),
    peripheralVignetteEnabled: Boolean(merged.peripheralVignetteEnabled),
    ghostContextWordsEnabled: Boolean(merged.ghostContextWordsEnabled),
    rhythmPulseEnabled: Boolean(merged.rhythmPulseEnabled),
    guideOpacity: Number(
      clampNumber(
        merged.guideOpacity,
        0.1,
        1.0,
        DEFAULT_PERSISTED_SETTINGS.guideOpacity
      ).toFixed(2)
    ),
    autoPromptQuizOnFinish: Boolean(merged.autoPromptQuizOnFinish),
    quizQuestionCount: Math.round(
      clampNumber(
        merged.quizQuestionCount,
        2,
        200,
        DEFAULT_PERSISTED_SETTINGS.quizQuestionCount
      )
    ),
  };
}

// ============================================================================
// Settings Persistence
// ============================================================================

export function loadSettings(): RSVPSettings {
  const raw = readRawItem(STORAGE_KEYS.SETTINGS);
  if (!raw) {
    return { ...DEFAULT_PERSISTED_SETTINGS };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<RSVPSettings>;
    return normalizeSettings(parsed);
  } catch {
    return { ...DEFAULT_PERSISTED_SETTINGS };
  }
}

export function saveSettings(settings: RSVPSettings): void {
  const normalized = normalizeSettings(settings);
  writeRawItem(STORAGE_KEYS.SETTINGS, JSON.stringify(normalized));
}

// ============================================================================
// Reading Progress Persistence
// ============================================================================

export function loadProgressMap(): Record<string, ReadingProgress> {
  const raw = readRawItem(STORAGE_KEYS.PROGRESS_MAP);
  if (!raw) {
    return {};
  }
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, ReadingProgress>;
    }
    return {};
  } catch {
    return {};
  }
}

export function saveProgressMap(progressMap: Record<string, ReadingProgress>): void {
  writeRawItem(STORAGE_KEYS.PROGRESS_MAP, JSON.stringify(progressMap));
}

export function saveReadingProgress(progress: ReadingProgress): void {
  if (!progress || !progress.documentId) {
    return;
  }
  const map = loadProgressMap();
  const safeTotal = Math.max(0, progress.totalWords);
  const safeIndex =
    safeTotal > 0
      ? Math.max(0, Math.min(safeTotal - 1, Math.floor(progress.currentWordIndex)))
      : 0;
  const computedPercentage =
    safeTotal > 0
      ? Math.min(100, Math.max(0, ((safeIndex + 1) / safeTotal) * 100))
      : 0;

  map[progress.documentId] = {
    documentId: progress.documentId,
    currentWordIndex: safeIndex,
    totalWords: safeTotal,
    progressPercentage:
      typeof progress.progressPercentage === 'number' && Number.isFinite(progress.progressPercentage)
        ? Math.min(100, Math.max(0, progress.progressPercentage))
        : computedPercentage,
    lastReadTimestamp: progress.lastReadTimestamp || Date.now(),
    completedStatus:
      typeof progress.completedStatus === 'boolean'
        ? progress.completedStatus
        : safeTotal > 0 && safeIndex >= safeTotal - 1,
  };
  saveProgressMap(map);
}

export function getDocumentProgress(documentId: string): ReadingProgress | null {
  const map = loadProgressMap();
  return map[documentId] ?? null;
}

export function removeDocumentProgress(documentId: string): void {
  const map = loadProgressMap();
  if (documentId in map) {
    delete map[documentId];
    saveProgressMap(map);
  }
}

// ============================================================================
// Bookmarks Persistence
// ============================================================================

function loadAllBookmarksInternal(): Bookmark[] {
  const raw = readRawItem(STORAGE_KEYS.BOOKMARKS);
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Bookmark[]) : [];
  } catch {
    return [];
  }
}

export function saveAllBookmarksInternal(bookmarks: Bookmark[]): void {
  writeRawItem(STORAGE_KEYS.BOOKMARKS, JSON.stringify(bookmarks));
}

export function extractBookmarkSnippet(wordIndex: number, tokens: RSVPToken[]): string {
  if (!Array.isArray(tokens) || tokens.length === 0) {
    return `Word #${Math.max(1, wordIndex + 1)}`;
  }
  const clampedIndex = Math.max(0, Math.min(tokens.length - 1, wordIndex));
  const windowSize = 12;
  const halfBefore = 5;
  let start = Math.max(0, clampedIndex - halfBefore);
  let end = Math.min(tokens.length, start + windowSize);
  if (end - start < windowSize && start > 0) {
    start = Math.max(0, end - windowSize);
  }
  const slice = tokens.slice(start, end).map((t) => t.raw);
  const prefixEllipsis = start > 0 ? '…' : '';
  const suffixEllipsis = end < tokens.length ? '…' : '';
  return `${prefixEllipsis}${slice.join(' ')}${suffixEllipsis}`.trim();
}

export function loadBookmarks(documentId?: string): Bookmark[] {
  const all = loadAllBookmarksInternal();
  const filtered = documentId ? all.filter((b) => b.documentId === documentId) : all;
  return [...filtered].sort((a, b) => a.wordIndex - b.wordIndex || a.createdAt - b.createdAt);
}

export function addBookmark(
  docId: string,
  wordIndex: number,
  tokens: RSVPToken[],
  note?: string
): Bookmark {
  const all = loadAllBookmarksInternal();
  const safeIndex = Math.max(0, Math.floor(wordIndex));
  const snippet = extractBookmarkSnippet(safeIndex, tokens);

  const existingIdx = all.findIndex(
    (b) => b.documentId === docId && b.wordIndex === safeIndex
  );

  const bookmark: Bookmark = {
    id:
      existingIdx >= 0
        ? all[existingIdx].id
        : `bm_${docId}_${safeIndex}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    documentId: docId,
    wordIndex: safeIndex,
    contextSnippet: snippet,
    note: note !== undefined ? note : existingIdx >= 0 ? all[existingIdx].note : undefined,
    createdAt: Date.now(),
  };

  if (existingIdx >= 0) {
    all[existingIdx] = bookmark;
  } else {
    all.push(bookmark);
  }

  saveAllBookmarksInternal(all);
  return bookmark;
}

export function removeBookmark(id: string): void {
  const all = loadAllBookmarksInternal();
  const next = all.filter((b) => b.id !== id);
  saveAllBookmarksInternal(next);
}

export function removeBookmarksForDocument(documentId: string): void {
  const all = loadAllBookmarksInternal();
  const next = all.filter((b) => b.documentId !== documentId);
  saveAllBookmarksInternal(next);
}

export function toggleBookmarkAtIndex(
  docId: string,
  wordIndex: number,
  tokens: RSVPToken[]
): { added: boolean; bookmark?: Bookmark; removedId?: string } {
  const all = loadAllBookmarksInternal();
  const safeIndex = Math.max(0, Math.floor(wordIndex));
  const existing = all.find((b) => b.documentId === docId && b.wordIndex === safeIndex);

  if (existing) {
    removeBookmark(existing.id);
    return { added: false, removedId: existing.id };
  }

  const created = addBookmark(docId, safeIndex, tokens);
  return { added: true, bookmark: created };
}

// ============================================================================
// Reading Session Logs Persistence
// ============================================================================

export function loadSessionLogs(): ReadingSessionLog[] {
  const raw = readRawItem(STORAGE_KEYS.SESSIONS);
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ReadingSessionLog[]) : [];
  } catch {
    return [];
  }
}

export function saveSessionLog(log: ReadingSessionLog): void {
  if (!log || !log.sessionId) {
    return;
  }
  const sessions = loadSessionLogs();
  const existingIdx = sessions.findIndex((s) => s.sessionId === log.sessionId);
  if (existingIdx >= 0) {
    sessions[existingIdx] = log;
  } else {
    sessions.push(log);
  }
  // Keep up to 1,000 recent sessions to bound LocalStorage usage
  const trimmed = sessions.length > 1000 ? sessions.slice(sessions.length - 1000) : sessions;
  writeRawItem(STORAGE_KEYS.SESSIONS, JSON.stringify(trimmed));
}

export function clearSessionLogs(): void {
  writeRawItem(STORAGE_KEYS.SESSIONS, JSON.stringify([]));
}

// ============================================================================
// Post-Reading Retention Quiz Results Persistence
// ============================================================================

export function loadQuizResults(documentId?: string): RetentionQuizResult[] {
  const raw = readRawItem(STORAGE_KEYS.QUIZ_RESULTS);
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const results = parsed as RetentionQuizResult[];
    const filtered = documentId
      ? results.filter((q) => q && q.documentId === documentId)
      : results.filter((q) => Boolean(q && q.quizId));
    return [...filtered].sort((a, b) => b.timestamp - a.timestamp);
  } catch {
    return [];
  }
}

export function saveQuizResult(result: RetentionQuizResult): void {
  if (!result || !result.quizId || !result.documentId) {
    return;
  }

  const all = loadQuizResults();
  const existingIdx = all.findIndex((q) => q.quizId === result.quizId);
  if (existingIdx >= 0) {
    all[existingIdx] = result;
  } else {
    all.push(result);
  }
  const ordered = [...all].sort((a, b) => a.timestamp - b.timestamp);
  const trimmed = ordered.length > 500 ? ordered.slice(ordered.length - 500) : ordered;
  writeRawItem(STORAGE_KEYS.QUIZ_RESULTS, JSON.stringify(trimmed));

  // Automatically attach retention score back to the corresponding reading session log
  const sessions = loadSessionLogs();
  if (sessions.length > 0) {
    let targetIdx = -1;
    if (result.sessionId) {
      targetIdx = sessions.findIndex((s) => s.sessionId === result.sessionId);
    }
    if (targetIdx < 0) {
      let bestTime = -1;
      for (let i = 0; i < sessions.length; i++) {
        const s = sessions[i];
        if (s.documentId === result.documentId) {
          const ts = s.endTime || s.startTime;
          if (ts >= bestTime) {
            bestTime = ts;
            targetIdx = i;
          }
        }
      }
    }
    if (targetIdx >= 0) {
      sessions[targetIdx] = {
        ...sessions[targetIdx],
        retentionScorePercentage: result.scorePercentage,
        quizId: result.quizId,
      };
      writeRawItem(STORAGE_KEYS.SESSIONS, JSON.stringify(sessions));
    }
  }
}

export function clearQuizResults(): void {
  writeRawItem(STORAGE_KEYS.QUIZ_RESULTS, JSON.stringify([]));
}

// ============================================================================
// Last Active Document ID
// ============================================================================

export function getLastActiveDocumentId(): string | null {
  return readRawItem(STORAGE_KEYS.LAST_ACTIVE_DOC_ID);
}

export function setLastActiveDocumentId(id: string | null): void {
  if (id === null || id === '') {
    removeRawItem(STORAGE_KEYS.LAST_ACTIVE_DOC_ID);
  } else {
    writeRawItem(STORAGE_KEYS.LAST_ACTIVE_DOC_ID, id);
  }
}

export function isSamplesInitialized(): boolean {
  return readRawItem(STORAGE_KEYS.INITIALIZED_SAMPLES) === 'true';
}

export function markSamplesInitialized(): void {
  writeRawItem(STORAGE_KEYS.INITIALIZED_SAMPLES, 'true');
}

// ============================================================================
// Full Library Backup Export & Import
// ============================================================================

export async function exportLibraryBackup(): Promise<LibraryBackupPayload> {
  const documents = await getAllDocumentsFromDb();
  const progressMap = loadProgressMap();
  const bookmarks = loadBookmarks();
  const settings = loadSettings();
  const sessions = loadSessionLogs();
  const quizResults = loadQuizResults();

  return {
    version: 1,
    exportedAt: Date.now(),
    documents,
    progressMap,
    bookmarks,
    settings,
    sessions,
    quizResults,
  };
}

function isValidIngestedDocument(doc: unknown): doc is IngestedDocument {
  if (!doc || typeof doc !== 'object') return false;
  const candidate = doc as Partial<IngestedDocument>;
  return (
    typeof candidate.id === 'string' &&
    candidate.id.length > 0 &&
    typeof candidate.title === 'string' &&
    typeof candidate.rawText === 'string' &&
    typeof candidate.wordCount === 'number' &&
    typeof candidate.createdAt === 'number'
  );
}

export async function importLibraryBackup(jsonString: string): Promise<LibraryBackupPayload> {
  if (typeof jsonString !== 'string' || jsonString.trim().length === 0) {
    throw new Error('Backup payload must be a non-empty JSON string.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonString);
  } catch {
    throw new Error('Invalid JSON in library backup file.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid library backup root object.');
  }

  const candidate = parsed as Partial<LibraryBackupPayload>;

  if (typeof candidate.version !== 'number' || candidate.version < 1) {
    throw new Error('Unsupported or missing library backup version.');
  }

  if (!Array.isArray(candidate.documents)) {
    throw new Error('Invalid library backup: documents array is required.');
  }

  const validDocuments: IngestedDocument[] = candidate.documents
    .filter(isValidIngestedDocument)
    .map((doc) => ({
      ...doc,
      sourceType: doc.sourceType ?? 'txt',
      chapterMap: Array.isArray(doc.chapterMap) ? doc.chapterMap : [],
    }));

  const normalizedSettings = normalizeSettings(candidate.settings);
  const progressMap: Record<string, ReadingProgress> =
    candidate.progressMap &&
    typeof candidate.progressMap === 'object' &&
    !Array.isArray(candidate.progressMap)
      ? (candidate.progressMap as Record<string, ReadingProgress>)
      : {};

  const bookmarks: Bookmark[] = Array.isArray(candidate.bookmarks)
    ? (candidate.bookmarks as Bookmark[]).filter(
        (b) =>
          b &&
          typeof b.id === 'string' &&
          typeof b.documentId === 'string' &&
          typeof b.wordIndex === 'number'
      )
    : [];

  const sessions: ReadingSessionLog[] = Array.isArray(candidate.sessions)
    ? (candidate.sessions as ReadingSessionLog[]).filter(
        (s) =>
          s &&
          typeof s.sessionId === 'string' &&
          typeof s.documentId === 'string' &&
          typeof s.wordsRead === 'number'
      )
    : [];

  const quizResults: RetentionQuizResult[] = Array.isArray(candidate.quizResults)
    ? (candidate.quizResults as RetentionQuizResult[]).filter(
        (q) =>
          q &&
          typeof q.quizId === 'string' &&
          typeof q.documentId === 'string' &&
          typeof q.scorePercentage === 'number'
      )
    : [];

  await clearAllDocumentsFromDb();
  for (const doc of validDocuments) {
    await saveDocumentToDb(doc);
  }

  saveSettings(normalizedSettings);
  saveProgressMap(progressMap);
  saveAllBookmarksInternal(bookmarks);
  writeRawItem(STORAGE_KEYS.SESSIONS, JSON.stringify(sessions));
  writeRawItem(STORAGE_KEYS.QUIZ_RESULTS, JSON.stringify(quizResults));

  if (validDocuments.length > 0) {
    setLastActiveDocumentId(validDocuments[0].id);
  }

  return {
    version: candidate.version,
    exportedAt: typeof candidate.exportedAt === 'number' ? candidate.exportedAt : Date.now(),
    documents: validDocuments,
    progressMap,
    bookmarks,
    settings: normalizedSettings,
    sessions,
    quizResults,
  };
}
