import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  Bookmark,
  IngestedDocument,
  LibraryBackupPayload,
  PlaybackState,
  ReadingProgress,
  ReadingSessionLog,
  RetentionQuizResult,
  RSVPSettings,
  RSVPToken,
  TokenizedPayload,
} from '../types/rsvp';
import { BUILT_IN_SAMPLE_DOCUMENTS } from '../ingestion/sampleTexts';
import { countWords, extractChaptersFromText } from '../ingestion/textSanitizer';
import {
  applyPreset,
  DEFAULT_RSVP_SETTINGS,
  validateAndClampSettings,
} from '../settings/settingsPresets';
import { tokenizeDocument } from '../tokenizer/tokenizer';
import {
  deleteDocumentFromDb,
  getAllDocumentsFromDb,
  getDocumentFromDb,
  getTokenizedPayloadFromDb,
  saveDocumentToDb,
} from './indexedDbStore';
import {
  addBookmark,
  exportLibraryBackup,
  getDocumentProgress,
  getLastActiveDocumentId,
  importLibraryBackup,
  isSamplesInitialized,
  loadBookmarks,
  loadProgressMap,
  loadQuizResults,
  loadSessionLogs,
  loadSettings,
  markSamplesInitialized,
  removeBookmark,
  removeBookmarksForDocument,
  removeDocumentProgress,
  saveQuizResult,
  saveReadingProgress,
  saveSessionLog,
  saveSettings,
  setLastActiveDocumentId,
  toggleBookmarkAtIndex,
} from './localPersistence';

export interface UseAppStoreOptions {
  autoInitSamples?: boolean;
  progressSaveIntervalMs?: number;
}

export interface AppStoreState {
  documents: IngestedDocument[];
  activeDocumentId: string | null;
  activeDocument: IngestedDocument | null;
  activeTokenizedPayload: TokenizedPayload | null;
  tokenizedPayload: TokenizedPayload | null;
  isLoadingLibrary: boolean;
  isTokenizing: boolean;
  settings: RSVPSettings;
  progressMap: Record<string, ReadingProgress>;
  activeProgress: ReadingProgress | null;
  bookmarks: Bookmark[];
  activeDocumentBookmarks: Bookmark[];
  sessions: ReadingSessionLog[];
  sessionLogs: ReadingSessionLog[];
  quizResults: RetentionQuizResult[];
  selectDocument: (documentId: string) => Promise<void>;
  setActiveDocumentId: (documentId: string | null) => Promise<void>;
  addDocument: (
    doc: IngestedDocument,
    tokenized?: TokenizedPayload,
    autoSelect?: boolean
  ) => Promise<TokenizedPayload>;
  saveDocument: (
    doc: IngestedDocument,
    tokenized?: TokenizedPayload,
    autoSelect?: boolean
  ) => Promise<TokenizedPayload>;
  updateDocumentContent: (
    documentId: string,
    newRawText: string,
    newTitle?: string
  ) => Promise<IngestedDocument | null>;
  deleteDocument: (documentId: string) => Promise<void>;
  removeDocument: (documentId: string) => Promise<void>;
  setDocumentCloudStatus: (
    documentId: string,
    storedInCloud: boolean
  ) => Promise<void>;
  restoreSampleDocuments: () => Promise<void>;
  updateSettings: (partial: Partial<RSVPSettings>) => void;
  setSettings: (
    updater: RSVPSettings | ((prev: RSVPSettings) => RSVPSettings)
  ) => void;
  resetSettings: () => void;
  applySettingsPreset: (presetId: string) => void;
  recordPlaybackProgress: (
    wordIndex: number,
    totalWords: number,
    playbackState: PlaybackState
  ) => void;
  saveProgressImmediate: (
    wordIndex?: number,
    totalWords?: number,
    completed?: boolean
  ) => void;
  updateReadingProgress: (progress: ReadingProgress) => void;
  addBookmarkForActive: (wordIndex: number, note?: string) => Bookmark | null;
  addBookmarkItem: (
    docId: string,
    wordIndex: number,
    tokens?: RSVPToken[],
    note?: string
  ) => Bookmark;
  removeBookmarkItem: (bookmarkId: string) => void;
  deleteBookmark: (bookmarkId: string) => void;
  toggleBookmark: (
    wordIndex: number,
    docId?: string,
    tokens?: RSVPToken[]
  ) => { added: boolean; bookmark?: Bookmark; removedId?: string };
  recordSessionLog: (log: ReadingSessionLog) => void;
  addSessionLog: (log: ReadingSessionLog) => void;
  recordQuizResult: (result: RetentionQuizResult) => void;
  exportBackup: () => Promise<LibraryBackupPayload>;
  importBackup: (jsonString: string) => Promise<LibraryBackupPayload>;
  refreshLibrary: () => Promise<void>;
}

const AppStoreContext = createContext<AppStoreState | null>(null);

function buildReadingProgress(
  documentId: string,
  wordIndex: number,
  totalWords: number,
  completedOverride?: boolean
): ReadingProgress {
  const safeTotal = Math.max(0, totalWords);
  const safeIndex =
    safeTotal > 0 ? Math.max(0, Math.min(safeTotal - 1, Math.floor(wordIndex))) : 0;
  const progressPercentage =
    safeTotal > 0
      ? Number(Math.min(100, Math.max(0, ((safeIndex + 1) / safeTotal) * 100)).toFixed(2))
      : 0;
  const completedStatus =
    completedOverride !== undefined
      ? completedOverride
      : safeTotal > 0 && safeIndex >= safeTotal - 1;

  return {
    documentId,
    currentWordIndex: safeIndex,
    totalWords: safeTotal,
    progressPercentage,
    lastReadTimestamp: Date.now(),
    completedStatus,
  };
}

export function useAppStoreInternal(options: UseAppStoreOptions = {}): AppStoreState {
  const { autoInitSamples = false, progressSaveIntervalMs = 2000 } = options;

  const payloadCacheRef = useRef<Map<string, TokenizedPayload>>(new Map());
  const latestProgressRef = useRef<ReadingProgress | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [documents, setDocuments] = useState<IngestedDocument[]>(() =>
    autoInitSamples ? [...BUILT_IN_SAMPLE_DOCUMENTS] : []
  );
  const [activeDocumentId, setActiveDocIdState] = useState<string | null>(() => {
    const savedId = getLastActiveDocumentId();
    if (savedId) return savedId;
    return autoInitSamples && BUILT_IN_SAMPLE_DOCUMENTS.length > 0
      ? BUILT_IN_SAMPLE_DOCUMENTS[0].id
      : null;
  });
  const [activeTokenizedPayload, setActiveTokenizedPayload] =
    useState<TokenizedPayload | null>(() => {
      if (!autoInitSamples || BUILT_IN_SAMPLE_DOCUMENTS.length === 0) return null;
      const savedId = getLastActiveDocumentId();
      const initialDoc =
        BUILT_IN_SAMPLE_DOCUMENTS.find((d) => d.id === savedId) ??
        BUILT_IN_SAMPLE_DOCUMENTS[0];
      if (!initialDoc) return null;
      const payload = tokenizeDocument(initialDoc);
      payloadCacheRef.current.set(initialDoc.id, payload);
      return payload;
    });

  const [isLoadingLibrary, setIsLoadingLibrary] = useState<boolean>(true);
  const [isTokenizing, setIsTokenizing] = useState<boolean>(false);
  const [settings, setSettingsState] = useState<RSVPSettings>(() => loadSettings());
  const [progressMap, setProgressMap] = useState<Record<string, ReadingProgress>>(() =>
    loadProgressMap()
  );
  const [bookmarks, setBookmarks] = useState<Bookmark[]>(() => loadBookmarks());
  const [sessions, setSessions] = useState<ReadingSessionLog[]>(() => loadSessionLogs());
  const [quizResults, setQuizResults] = useState<RetentionQuizResult[]>(() =>
    loadQuizResults()
  );

  const ensureTokenizedPayload = useCallback(
    async (doc: IngestedDocument): Promise<TokenizedPayload> => {
      const cached = payloadCacheRef.current.get(doc.id);
      if (cached) {
        return cached;
      }

      const fromDb = await getTokenizedPayloadFromDb(doc.id);
      if (fromDb && Array.isArray(fromDb.tokens) && fromDb.tokens.length > 0) {
        payloadCacheRef.current.set(doc.id, fromDb);
        return fromDb;
      }

      setIsTokenizing(true);
      try {
        const computed = tokenizeDocument(doc);
        payloadCacheRef.current.set(doc.id, computed);
        await saveDocumentToDb(doc, computed);
        return computed;
      } finally {
        setIsTokenizing(false);
      }
    },
    []
  );

  const flushPendingProgress = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const pending = latestProgressRef.current;
    if (pending) {
      saveReadingProgress(pending);
      setProgressMap((prev) => ({
        ...prev,
        [pending.documentId]: pending,
      }));
      latestProgressRef.current = null;
    }
  }, []);

  // Attach blur, visibilitychange, and beforeunload listeners for zero-loss persistence
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleBlur = () => {
      flushPendingProgress();
    };
    const handleBeforeUnload = () => {
      flushPendingProgress();
    };
    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        flushPendingProgress();
      }
    };

    window.addEventListener('blur', handleBlur);
    window.addEventListener('beforeunload', handleBeforeUnload);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      flushPendingProgress();
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [flushPendingProgress]);

  const refreshLibrary = useCallback(async () => {
    setIsLoadingLibrary(true);
    try {
      let storedDocs = await getAllDocumentsFromDb();

      if (storedDocs.length === 0 && autoInitSamples && !isSamplesInitialized()) {
        for (const sampleDoc of BUILT_IN_SAMPLE_DOCUMENTS) {
          const payload =
            payloadCacheRef.current.get(sampleDoc.id) ?? tokenizeDocument(sampleDoc);
          payloadCacheRef.current.set(sampleDoc.id, payload);
          await saveDocumentToDb(sampleDoc, payload);
        }
        markSamplesInitialized();
        storedDocs = await getAllDocumentsFromDb();
      }

      if (storedDocs.length === 0 && autoInitSamples && BUILT_IN_SAMPLE_DOCUMENTS.length > 0) {
        storedDocs = [...BUILT_IN_SAMPLE_DOCUMENTS];
      }

      setDocuments(storedDocs);
      setProgressMap(loadProgressMap());
      setBookmarks(loadBookmarks());
      setSessions(loadSessionLogs());
      setQuizResults(loadQuizResults());
      setSettingsState(loadSettings());

      const preferredId = getLastActiveDocumentId();
      const targetDoc =
        storedDocs.find((d) => d.id === preferredId) ?? storedDocs[0] ?? null;

      if (targetDoc) {
        setActiveDocIdState(targetDoc.id);
        setLastActiveDocumentId(targetDoc.id);
        const payload = await ensureTokenizedPayload(targetDoc);
        setActiveTokenizedPayload(payload);
      } else {
        setActiveDocIdState(null);
        setActiveTokenizedPayload(null);
      }
    } finally {
      setIsLoadingLibrary(false);
    }
  }, [autoInitSamples, ensureTokenizedPayload]);

  useEffect(() => {
    void refreshLibrary();
  }, [refreshLibrary]);

  const selectDocument = useCallback(
    async (documentId: string) => {
      flushPendingProgress();
      let doc =
        documents.find((d) => d.id === documentId) ??
        (await getDocumentFromDb(documentId));

      if (!doc) {
        return;
      }

      const updatedDoc: IngestedDocument = {
        ...doc,
        lastReadTimestamp: Date.now(),
      };

      setActiveDocIdState(updatedDoc.id);
      setLastActiveDocumentId(updatedDoc.id);

      const payload = await ensureTokenizedPayload(updatedDoc);
      await saveDocumentToDb(updatedDoc, payload);

      setDocuments((prev) => {
        const exists = prev.some((d) => d.id === updatedDoc.id);
        const next = exists
          ? prev.map((d) => (d.id === updatedDoc.id ? updatedDoc : d))
          : [updatedDoc, ...prev];
        return [...next].sort(
          (a, b) => (b.lastReadTimestamp ?? b.createdAt) - (a.lastReadTimestamp ?? a.createdAt)
        );
      });
      setActiveTokenizedPayload(payload);
    },
    [documents, ensureTokenizedPayload, flushPendingProgress]
  );

  const setActiveDocumentId = useCallback(
    async (documentId: string | null) => {
      if (!documentId) {
        flushPendingProgress();
        setActiveDocIdState(null);
        setLastActiveDocumentId(null);
        setActiveTokenizedPayload(null);
        return;
      }
      await selectDocument(documentId);
    },
    [flushPendingProgress, selectDocument]
  );

  const addDocument = useCallback(
    async (
      doc: IngestedDocument,
      tokenized?: TokenizedPayload,
      autoSelect = true
    ): Promise<TokenizedPayload> => {
      flushPendingProgress();
      const payload = tokenized ?? tokenizeDocument(doc);
      const enrichedDoc: IngestedDocument = {
        ...doc,
        wordCount: payload.totalWords || doc.wordCount,
        lastReadTimestamp: autoSelect ? Date.now() : doc.lastReadTimestamp,
      };

      payloadCacheRef.current.set(enrichedDoc.id, payload);
      await saveDocumentToDb(enrichedDoc, payload);

      setDocuments((prev) => {
        const filtered = prev.filter((d) => d.id !== enrichedDoc.id);
        return [enrichedDoc, ...filtered].sort(
          (a, b) => (b.lastReadTimestamp ?? b.createdAt) - (a.lastReadTimestamp ?? a.createdAt)
        );
      });

      const existingProgress = getDocumentProgress(enrichedDoc.id);
      if (!existingProgress) {
        const initialProgress = buildReadingProgress(
          enrichedDoc.id,
          0,
          payload.totalWords,
          false
        );
        initialProgress.progressPercentage = 0;
        saveReadingProgress(initialProgress);
        setProgressMap((prev) => ({
          ...prev,
          [enrichedDoc.id]: initialProgress,
        }));
      }

      if (autoSelect) {
        setActiveDocIdState(enrichedDoc.id);
        setLastActiveDocumentId(enrichedDoc.id);
        setActiveTokenizedPayload(payload);
      } else if (enrichedDoc.id === activeDocumentId) {
        setActiveTokenizedPayload(payload);
      }

      return payload;
    },
    [activeDocumentId, flushPendingProgress]
  );

  const updateDocumentContent = useCallback(
    async (
      documentId: string,
      newRawText: string,
      newTitle?: string
    ): Promise<IngestedDocument | null> => {
      flushPendingProgress();
      const existing =
        documents.find((d) => d.id === documentId) ??
        (await getDocumentFromDb(documentId));
      if (!existing) return null;

      const updatedChapters = extractChaptersFromText(newRawText);
      const draftDoc: IngestedDocument = {
        ...existing,
        title: newTitle && newTitle.trim() ? newTitle.trim() : existing.title,
        rawText: newRawText,
        chapterMap:
          updatedChapters.length > 0 ? updatedChapters : existing.chapterMap,
      };
      const payload = tokenizeDocument(draftDoc);
      const updatedDoc: IngestedDocument = {
        ...draftDoc,
        wordCount: payload.totalWords || countWords(newRawText),
      };

      payloadCacheRef.current.set(updatedDoc.id, payload);
      await saveDocumentToDb(updatedDoc, payload);

      setDocuments((prev) =>
        prev.map((d) => (d.id === updatedDoc.id ? updatedDoc : d))
      );

      const existingProgress = getDocumentProgress(updatedDoc.id);
      if (existingProgress) {
        const clampedIdx =
          payload.totalWords > 0
            ? Math.min(existingProgress.currentWordIndex, payload.totalWords - 1)
            : 0;
        const nextProg = buildReadingProgress(
          updatedDoc.id,
          clampedIdx,
          payload.totalWords,
          existingProgress.completedStatus && clampedIdx >= payload.totalWords - 1
        );
        saveReadingProgress(nextProg);
        setProgressMap((prev) => ({
          ...prev,
          [updatedDoc.id]: nextProg,
        }));
      }

      if (updatedDoc.id === activeDocumentId) {
        setActiveTokenizedPayload(payload);
      }

      return updatedDoc;
    },
    [activeDocumentId, documents, flushPendingProgress]
  );

  const deleteDocument = useCallback(
    async (documentId: string) => {
      flushPendingProgress();
      payloadCacheRef.current.delete(documentId);
      await deleteDocumentFromDb(documentId);
      removeDocumentProgress(documentId);
      removeBookmarksForDocument(documentId);

      setProgressMap(loadProgressMap());
      setBookmarks(loadBookmarks());

      const remaining = await getAllDocumentsFromDb();
      setDocuments(remaining);

      if (activeDocumentId === documentId) {
        const nextDoc = remaining[0] ?? null;
        if (nextDoc) {
          setActiveDocIdState(nextDoc.id);
          setLastActiveDocumentId(nextDoc.id);
          const payload = await ensureTokenizedPayload(nextDoc);
          setActiveTokenizedPayload(payload);
        } else {
          setActiveDocIdState(null);
          setLastActiveDocumentId(null);
          setActiveTokenizedPayload(null);
        }
      }
    },
    [activeDocumentId, ensureTokenizedPayload, flushPendingProgress]
  );

  const setDocumentCloudStatus = useCallback(
    async (documentId: string, storedInCloud: boolean) => {
      const doc =
        documents.find((d) => d.id === documentId) ??
        (await getDocumentFromDb(documentId));
      if (!doc) return;
      const updated: IngestedDocument = { ...doc, storedInCloud };
      await saveDocumentToDb(updated);
      setDocuments((prev) =>
        prev.map((d) => (d.id === documentId ? updated : d))
      );
    },
    [documents]
  );

  const restoreSampleDocuments = useCallback(async () => {
    for (const sampleDoc of BUILT_IN_SAMPLE_DOCUMENTS) {
      const payload = tokenizeDocument(sampleDoc);
      payloadCacheRef.current.set(sampleDoc.id, payload);
      await saveDocumentToDb(sampleDoc, payload);
    }
    markSamplesInitialized();
    const allDocs = await getAllDocumentsFromDb();
    setDocuments(allDocs);
    if (!activeDocumentId && allDocs.length > 0) {
      await selectDocument(allDocs[0].id);
    }
  }, [activeDocumentId, selectDocument]);

  const updateSettings = useCallback((partial: Partial<RSVPSettings>) => {
    setSettingsState((prev) => {
      const next = validateAndClampSettings(partial, prev);
      saveSettings(next);
      return next;
    });
  }, []);

  const setSettings = useCallback(
    (updater: RSVPSettings | ((prev: RSVPSettings) => RSVPSettings)) => {
      setSettingsState((prev) => {
        const rawNext = typeof updater === 'function' ? updater(prev) : updater;
        const clamped = validateAndClampSettings(rawNext, prev);
        saveSettings(clamped);
        return clamped;
      });
    },
    []
  );

  const resetSettings = useCallback(() => {
    const defaults = { ...DEFAULT_RSVP_SETTINGS };
    saveSettings(defaults);
    setSettingsState(defaults);
  }, []);

  const applySettingsPreset = useCallback((presetId: string) => {
    setSettingsState((prev) => {
      const next = applyPreset(prev, presetId);
      saveSettings(next);
      return next;
    });
  }, []);

  const updateReadingProgress = useCallback((progress: ReadingProgress) => {
    latestProgressRef.current = null;
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    saveReadingProgress(progress);
    setProgressMap((prev) => ({
      ...prev,
      [progress.documentId]: progress,
    }));
  }, []);

  const recordPlaybackProgress = useCallback(
    (wordIndex: number, totalWords: number, playbackState: PlaybackState) => {
      if (!activeDocumentId) return;

      const progress = buildReadingProgress(
        activeDocumentId,
        wordIndex,
        totalWords,
        playbackState === 'FINISHED' ? true : undefined
      );
      latestProgressRef.current = progress;

      if (
        playbackState === 'PAUSED' ||
        playbackState === 'SCRUBBING' ||
        playbackState === 'FINISHED' ||
        playbackState === 'IDLE'
      ) {
        flushPendingProgress();
        return;
      }

      // During active PLAYING, debounce saves every 2 seconds
      if (debounceTimerRef.current === null) {
        debounceTimerRef.current = setTimeout(() => {
          debounceTimerRef.current = null;
          const pending = latestProgressRef.current;
          if (pending) {
            saveReadingProgress(pending);
            setProgressMap((prev) => ({
              ...prev,
              [pending.documentId]: pending,
            }));
            latestProgressRef.current = null;
          }
        }, progressSaveIntervalMs);
      }
    },
    [activeDocumentId, flushPendingProgress, progressSaveIntervalMs]
  );

  const saveProgressImmediate = useCallback(
    (wordIndex?: number, totalWords?: number, completed?: boolean) => {
      if (wordIndex !== undefined && activeDocumentId) {
        const resolvedTotal =
          totalWords ??
          activeTokenizedPayload?.totalWords ??
          documents.find((d) => d.id === activeDocumentId)?.wordCount ??
          0;
        const progress = buildReadingProgress(
          activeDocumentId,
          wordIndex,
          resolvedTotal,
          completed
        );
        latestProgressRef.current = progress;
      }
      flushPendingProgress();
    },
    [activeDocumentId, activeTokenizedPayload, documents, flushPendingProgress]
  );

  const addBookmarkItem = useCallback(
    (
      docId: string,
      wordIndex: number,
      tokens?: RSVPToken[],
      note?: string
    ): Bookmark => {
      const resolvedTokens =
        tokens ??
        payloadCacheRef.current.get(docId)?.tokens ??
        (docId === activeDocumentId ? activeTokenizedPayload?.tokens : undefined) ??
        [];
      const created = addBookmark(docId, wordIndex, resolvedTokens, note);
      setBookmarks(loadBookmarks());
      return created;
    },
    [activeDocumentId, activeTokenizedPayload]
  );

  const addBookmarkForActive = useCallback(
    (wordIndex: number, note?: string): Bookmark | null => {
      if (!activeDocumentId) return null;
      return addBookmarkItem(
        activeDocumentId,
        wordIndex,
        activeTokenizedPayload?.tokens ?? [],
        note
      );
    },
    [activeDocumentId, activeTokenizedPayload, addBookmarkItem]
  );

  const removeBookmarkItem = useCallback((bookmarkId: string) => {
    removeBookmark(bookmarkId);
    setBookmarks(loadBookmarks());
  }, []);

  const toggleBookmark = useCallback(
    (
      wordIndex: number,
      docId?: string,
      tokens?: RSVPToken[]
    ): { added: boolean; bookmark?: Bookmark } => {
      const targetDocId = docId ?? activeDocumentId;
      if (!targetDocId) {
        return { added: false };
      }
      const resolvedTokens =
        tokens ??
        payloadCacheRef.current.get(targetDocId)?.tokens ??
        (targetDocId === activeDocumentId ? activeTokenizedPayload?.tokens : undefined) ??
        [];
      const result = toggleBookmarkAtIndex(targetDocId, wordIndex, resolvedTokens);
      setBookmarks(loadBookmarks());
      return result;
    },
    [activeDocumentId, activeTokenizedPayload]
  );

  const recordSessionLog = useCallback((log: ReadingSessionLog) => {
    saveSessionLog(log);
    setSessions(loadSessionLogs());
  }, []);

  const recordQuizResult = useCallback((result: RetentionQuizResult) => {
    saveQuizResult(result);
    setQuizResults(loadQuizResults());
    setSessions(loadSessionLogs());
  }, []);

  const exportBackup = useCallback(async (): Promise<LibraryBackupPayload> => {
    flushPendingProgress();
    return exportLibraryBackup();
  }, [flushPendingProgress]);

  const importBackup = useCallback(
    async (jsonString: string): Promise<LibraryBackupPayload> => {
      flushPendingProgress();
      payloadCacheRef.current.clear();
      const restored = await importLibraryBackup(jsonString);
      await refreshLibrary();
      return restored;
    },
    [flushPendingProgress, refreshLibrary]
  );

  const activeDocument = useMemo(
    () => documents.find((d) => d.id === activeDocumentId) ?? null,
    [documents, activeDocumentId]
  );

  const activeProgress = useMemo(
    () => (activeDocumentId ? progressMap[activeDocumentId] ?? null : null),
    [activeDocumentId, progressMap]
  );

  const activeDocumentBookmarks = useMemo(
    () =>
      activeDocumentId
        ? bookmarks.filter((b) => b.documentId === activeDocumentId)
        : [],
    [activeDocumentId, bookmarks]
  );

  return useMemo(
    () => ({
      documents,
      activeDocumentId,
      activeDocument,
      activeTokenizedPayload,
      tokenizedPayload: activeTokenizedPayload,
      isLoadingLibrary,
      isTokenizing,
      settings,
      progressMap,
      activeProgress,
      bookmarks,
      activeDocumentBookmarks,
      sessions,
      sessionLogs: sessions,
      quizResults,
      selectDocument,
      setActiveDocumentId,
      addDocument,
      saveDocument: addDocument,
      updateDocumentContent,
      deleteDocument,
      removeDocument: deleteDocument,
      setDocumentCloudStatus,
      restoreSampleDocuments,
      updateSettings,
      setSettings,
      resetSettings,
      applySettingsPreset,
      recordPlaybackProgress,
      saveProgressImmediate,
      updateReadingProgress,
      addBookmarkForActive,
      addBookmarkItem,
      removeBookmarkItem,
      deleteBookmark: removeBookmarkItem,
      toggleBookmark,
      recordSessionLog,
      addSessionLog: recordSessionLog,
      recordQuizResult,
      exportBackup,
      importBackup,
      refreshLibrary,
    }),
    [
      documents,
      activeDocumentId,
      activeDocument,
      activeTokenizedPayload,
      isLoadingLibrary,
      isTokenizing,
      settings,
      progressMap,
      activeProgress,
      bookmarks,
      activeDocumentBookmarks,
      sessions,
      quizResults,
      selectDocument,
      setActiveDocumentId,
      addDocument,
      updateDocumentContent,
      deleteDocument,
      setDocumentCloudStatus,
      restoreSampleDocuments,
      updateSettings,
      setSettings,
      resetSettings,
      applySettingsPreset,
      recordPlaybackProgress,
      saveProgressImmediate,
      updateReadingProgress,
      addBookmarkForActive,
      addBookmarkItem,
      removeBookmarkItem,
      toggleBookmark,
      recordSessionLog,
      recordQuizResult,
      exportBackup,
      importBackup,
      refreshLibrary,
    ]
  );
}

export interface AppStoreProviderProps {
  children: React.ReactNode;
  options?: UseAppStoreOptions;
}

export const AppStoreProvider: React.FC<AppStoreProviderProps> = ({
  children,
  options,
}) => {
  const store = useAppStoreInternal(options);
  return React.createElement(AppStoreContext.Provider, { value: store }, children);
};

export function useAppStore(options?: UseAppStoreOptions): AppStoreState {
  const context = useContext(AppStoreContext);
  const standalone = useAppStoreInternal(
    context ? { ...options, autoInitSamples: false } : options
  );
  return context ?? standalone;
}
