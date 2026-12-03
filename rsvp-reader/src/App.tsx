import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Cloud,
  ExternalLink,
  FileText,
  HelpCircle,
  Library,
  LogIn,
  Palette,
  RefreshCw,
  Settings,
  Sparkles,
  User as UserIcon,
  Wand2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import logoImg from './assets/logo.png';
import { IngestedDocument, PlaybackState, ThemeId } from './types/rsvp';
import {
  LibraryDashboard,
  ReaderStage,
  THEME_PALETTES,
  ThemeProvider,
  TransportBar,
} from './components';
import {
  convertTextWithSymbols,
  stripConversionSymbols,
  TextConversionsView,
} from './conversions';
import { usePlaybackEngine } from './engine';
import { ContextDrawer } from './ergonomics';
import {
  ShortcutCheatsheetModal,
  useHotkeys,
  useTouchGestures,
  useWheelScrub,
} from './hotkeys';
import {
  createDocumentFromPaste,
  extractChaptersFromText,
  FileDropzoneCard,
  QuickPasteButton,
  RawTextModal,
} from './ingestion';
import { computeByteSize } from './ingestion/fileParsers';
import { SettingsModal } from './settings';
import { useAppStore } from './storage';
import { AnalyticsDashboard, createSessionTracker } from './analytics';
import { RetentionQuizModal } from './quiz';
import {
  subscribeToAuthState,
  checkRedirectResult,
  signInWithGoogle,
  getFriendlyAuthErrorMessage,
} from './firebase/firebaseConfig';
import {
  syncUserData,
  syncUserProfileAndSettingsToCloud,
  saveDocumentToCloud,
  deleteDocumentFromCloud,
  saveBookmarkToCloud,
  deleteBookmarkFromCloud,
  saveSessionLogToCloud,
  saveQuizResultToCloud,
  getUserCloudStorageUsage,
  type CloudSyncStatus,
  type CloudStorageUsage,
} from './firebase/cloudSyncService';
import { AuthAccountModal } from './firebase/AuthAccountModal';
import {
  MadeByMalcolmView,
  MALCOLM_LINKEDIN_URL,
} from './components/MadeByMalcolmView';

type ActiveTab = 'reader' | 'library' | 'conversions' | 'analytics';

const THEME_ORDER: ThemeId[] = [
  'oled-dark',
  'soft-dark',
  'sepia',
  'high-contrast-light',
];

export const App: React.FC = () => {
  const store = useAppStore();
  const {
    documents,
    activeDocumentId,
    activeDocument,
    activeTokenizedPayload,
    settings,
    progressMap,
    activeProgress,
    bookmarks,
    activeDocumentBookmarks,
    sessions,
    quizResults,
    selectDocument,
    addDocument,
    updateDocumentContent,
    deleteDocument,
    setDocumentCloudStatus,
    updateSettings,
    resetSettings,
    applySettingsPreset,
    recordPlaybackProgress,
    saveProgressImmediate,
    toggleBookmark,
    removeBookmarkItem,
    recordSessionLog,
    recordQuizResult,
    exportBackup,
    importBackup,
  } = store;

  const [activeTab, setActiveTab] = useState<ActiveTab>('reader');
  const [contextDrawerOpen, setContextDrawerOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [rawTextModalOpen, setRawTextModalOpen] = useState(false);
  const [quizModalOpen, setQuizModalOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [malcolmModalOpen, setMalcolmModalOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isMouseIdle, setIsMouseIdle] = useState(false);

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [cloudStorageUsage, setCloudStorageUsage] = useState<CloudStorageUsage | null>(null);
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>({
    isSyncing: false,
    lastSyncedAt: null,
    error: null,
    docsSynced: 0,
  });

  const mouseIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionTrackerRef = useRef<ReturnType<typeof createSessionTracker> | null>(
    null
  );
  const lastCompletedSessionRef = useRef<{
    sessionId?: string;
    effectiveWPM: number;
    readingWPM: number;
  } | null>(null);

  const storeRef = useRef(store);
  storeRef.current = store;

  const refreshStorageUsage = useCallback(async (userToQuery?: User | null) => {
    const targetUser = userToQuery !== undefined ? userToQuery : currentUser;
    if (!targetUser) {
      setCloudStorageUsage(null);
      return;
    }
    try {
      const usage = await getUserCloudStorageUsage(targetUser);
      setCloudStorageUsage(usage);
    } catch (err) {
      console.warn('[CloudStorage] Failed to query storage quota:', err);
    }
  }, [currentUser]);

  const handleTriggerSync = useCallback(async () => {
    if (!currentUser) return;
    setSyncStatus((s) => ({ ...s, isSyncing: true, error: null }));
    try {
      const result = await syncUserData(currentUser);
      await storeRef.current.refreshLibrary();
      await refreshStorageUsage(currentUser);
      setSyncStatus({
        isSyncing: false,
        lastSyncedAt: Date.now(),
        error: null,
        docsSynced: result.documentsCount,
      });
    } catch (err: any) {
      console.error('[CloudSync] Sync failed:', err);
      setSyncStatus((s) => ({
        ...s,
        isSyncing: false,
        error: err?.message || 'Sync failed',
      }));
    }
  }, [currentUser, refreshStorageUsage]);

  const handleSaveDocToCloud = useCallback(
    async (doc: IngestedDocument) => {
      if (!currentUser) {
        setAuthModalOpen(true);
        return;
      }
      try {
        await saveDocumentToCloud(currentUser, doc);
        await setDocumentCloudStatus(doc.id, true);
        await refreshStorageUsage(currentUser);
      } catch (err: any) {
        alert(err?.message || 'Failed to save document to Firebase Cloud.');
      }
    },
    [currentUser, setDocumentCloudStatus, refreshStorageUsage]
  );

  const handleRemoveDocFromCloud = useCallback(
    async (docId: string) => {
      if (!currentUser) return;
      try {
        await deleteDocumentFromCloud(currentUser, docId);
        await setDocumentCloudStatus(docId, false);
        await refreshStorageUsage(currentUser);
      } catch (err: any) {
        alert(err?.message || 'Failed to remove document from Firebase Cloud.');
      }
    },
    [currentUser, setDocumentCloudStatus, refreshStorageUsage]
  );

  // Firebase Auth state listener and initial cloud sync — runs ONCE on app mount
  useEffect(() => {
    // Check if returning from a mobile/Safari redirect sign-in
    checkRedirectResult().catch((err) =>
      console.warn('[Auth] Check redirect error:', err)
    );

    const unsub = subscribeToAuthState(async (user) => {
      setCurrentUser(user);
      if (user) {
        setSyncStatus((s) => ({ ...s, isSyncing: true }));
        try {
          const result = await syncUserData(user);
          await storeRef.current.refreshLibrary();
          await refreshStorageUsage(user);
          setSyncStatus({
            isSyncing: false,
            lastSyncedAt: Date.now(),
            error: null,
            docsSynced: result.documentsCount,
          });
        } catch (err: any) {
          console.error('[Auth] Initial sync error:', err);
          setSyncStatus((s) => ({
            ...s,
            isSyncing: false,
            error: err?.message || 'Sync error',
          }));
        }
      } else {
        setSyncStatus({
          isSyncing: false,
          lastSyncedAt: null,
          error: null,
          docsSynced: 0,
        });
        setCloudStorageUsage(null);
      }
    });

    return () => unsub();
  }, [refreshStorageUsage]);

  // Lock viewport against iOS Safari/PWA document pull-to-refresh & elastic rubber-band outside scroll containers
  useEffect(() => {
    const preventRootRubberBand = (e: TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (
        target.closest(
          'button, a, [role="button"], input, select, textarea, [data-scrollable="true"], .overflow-y-auto'
        )
      ) {
        return;
      }
      if (e.cancelable) {
        e.preventDefault();
      }
    };
    document.addEventListener('touchmove', preventRootRubberBand, {
      passive: false,
    });
    return () => {
      document.removeEventListener('touchmove', preventRootRubberBand);
    };
  }, []);

  // Initialize / switch session telemetry tracker when active document changes
  useEffect(() => {
    if (sessionTrackerRef.current) {
      const completedLog = sessionTrackerRef.current.finalizeSession();
      if (completedLog) {
        recordSessionLog(completedLog);
      }
    }
    if (activeDocument) {
      sessionTrackerRef.current = createSessionTracker(
        activeDocument.id,
        settings.defaultWPM,
        activeDocument.title
      );
    } else {
      sessionTrackerRef.current = null;
    }

    return () => {
      if (sessionTrackerRef.current) {
        const log = sessionTrackerRef.current.finalizeSession();
        if (log) {
          recordSessionLog(log);
          if (currentUser) {
            saveSessionLogToCloud(currentUser, log).catch((err) =>
              console.warn('[CloudSync] Session save error:', err)
            );
          }
        }
        sessionTrackerRef.current = null;
      }
    };
  }, [activeDocument?.id, currentUser, recordSessionLog]);

  // Core RSVP Playback Engine
  const initialWordIndex = activeProgress?.currentWordIndex ?? 0;

  const engine = usePlaybackEngine({
    payload: activeTokenizedPayload,
    documentId: activeDocumentId,
    settings,
    initialWordIndex,
    onWordIndexChange: (wordIndex, totalWords, state) => {
      recordPlaybackProgress(wordIndex, totalWords, state);
    },
    onStateChange: (newState: PlaybackState) => {
      sessionTrackerRef.current?.setPlaybackState(newState);
      if (newState === 'PAUSED' || newState === 'FINISHED') {
        setIsMouseIdle(false);
      }
    },
    onWordAdvance: (wordsAdvanced, currentTargetWpm) => {
      sessionTrackerRef.current?.recordWordAdvance(wordsAdvanced, currentTargetWpm);
    },
    onSeek: (fromIndex, toIndex) => {
      sessionTrackerRef.current?.recordSeek(fromIndex, toIndex);
    },
    onWpmChange: (newWpm) => {
      updateSettings({ defaultWPM: newWpm });
    },
    onComplete: () => {
      if (sessionTrackerRef.current) {
        const snapshot = sessionTrackerRef.current.getSnapshot();
        const log = sessionTrackerRef.current.finalizeSession();
        if (log) {
          recordSessionLog(log);
          if (currentUser) {
            saveSessionLogToCloud(currentUser, log).catch((err) =>
              console.warn('[CloudSync] Session save error:', err)
            );
          }
        }
        lastCompletedSessionRef.current = {
          sessionId: log?.sessionId,
          effectiveWPM:
            log?.effectiveWPM || snapshot.effectiveWPM || settings.defaultWPM,
          readingWPM:
            log?.averageTargetWPM || snapshot.averageTargetWPM || settings.defaultWPM,
        };
        if (activeDocument) {
          sessionTrackerRef.current = createSessionTracker(
            activeDocument.id,
            settings.defaultWPM,
            activeDocument.title
          );
        }
      }
      if (settings.autoPromptQuizOnFinish && activeDocument) {
        setQuizModalOpen(true);
      }
    },
  });

  const { controls, telemetry } = engine;

  const [isQuickSigningIn, setIsQuickSigningIn] = useState(false);
  const [quickAuthError, setQuickAuthError] = useState<string | null>(null);

  const handleQuickSignIn = useCallback(async () => {
    controls.pause();
    if (currentUser) {
      setQuickAuthError(null);
      setAuthModalOpen(true);
      return;
    }

    setIsQuickSigningIn(true);
    setQuickAuthError(null);
    try {
      const user = await signInWithGoogle();
      if (user) {
        await handleTriggerSync();
      }
    } catch (err: any) {
      console.warn('[QuickSignIn] Popup error or block:', err);
      const friendlyMsg = getFriendlyAuthErrorMessage(err);
      setQuickAuthError(friendlyMsg);
      setAuthModalOpen(true);
    } finally {
      setIsQuickSigningIn(false);
    }
  }, [controls, currentUser, handleTriggerSync]);

  // Auto-Hiding Theatre Mode: fade out header & transport bar after 2s of playing without mouse movement
  useEffect(() => {
    const clearIdleTimer = () => {
      if (mouseIdleTimerRef.current) {
        clearTimeout(mouseIdleTimerRef.current);
        mouseIdleTimerRef.current = null;
      }
    };

    if (
      activeTab !== 'reader' ||
      telemetry.state !== 'PLAYING' ||
      !settings.autoHideControls
    ) {
      clearIdleTimer();
      setIsMouseIdle(false);
      return;
    }

    const scheduleIdle = () => {
      clearIdleTimer();
      mouseIdleTimerRef.current = setTimeout(() => {
        setIsMouseIdle(true);
      }, 2000);
    };

    const handleMouseMove = () => {
      setIsMouseIdle(false);
      scheduleIdle();
    };

    scheduleIdle();
    window.addEventListener('mousemove', handleMouseMove, { passive: true });

    return () => {
      clearIdleTimer();
      window.removeEventListener('mousemove', handleMouseMove);
    };
  }, [activeTab, telemetry.state, settings.autoHideControls]);

  const theatreModeActive =
    activeTab === 'reader' &&
    (isFullscreen ||
      (telemetry.state === 'PLAYING' &&
        settings.autoHideControls &&
        isMouseIdle));

  // Sync fullscreen state with native browser fullscreen changes
  useEffect(() => {
    const handleFullscreenChange = () => {
      const isFs = Boolean(document.fullscreenElement);
      setIsFullscreen(isFs);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, []);

  // Fullscreen toggle helper
  const handleToggleFullscreen = useCallback(() => {
    if (typeof document !== 'undefined' && document.fullscreenEnabled) {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
        setIsFullscreen(true);
      } else {
        document.exitFullscreen?.().catch(() => {});
        setIsFullscreen(false);
      }
    } else {
      setIsFullscreen((prev) => !prev);
    }
  }, []);

  // Bookmark check and toggle for current word index
  const isCurrentWordBookmarked = useMemo(() => {
    return activeDocumentBookmarks.some(
      (bm) => bm.wordIndex === telemetry.currentWordIndex
    );
  }, [activeDocumentBookmarks, telemetry.currentWordIndex]);

  const handleToggleBookmark = useCallback(() => {
    if (!activeDocumentId) return;
    const result = toggleBookmark(
      telemetry.currentWordIndex,
      activeDocumentId,
      activeTokenizedPayload?.tokens
    );
    if (currentUser && result) {
      if (result.added && result.bookmark) {
        saveBookmarkToCloud(currentUser, result.bookmark).catch((err) =>
          console.warn('[CloudSync] Bookmark save error:', err)
        );
      } else if (!result.added && result.removedId) {
        deleteBookmarkFromCloud(currentUser, result.removedId).catch((err) =>
          console.warn('[CloudSync] Bookmark delete error:', err)
        );
      }
    }
  }, [
    activeDocumentId,
    telemetry.currentWordIndex,
    activeTokenizedPayload?.tokens,
    toggleBookmark,
    currentUser,
  ]);

  // Global Keyboard Shortcuts (active on Reader view)
  const isAnyModalOpen =
    settingsModalOpen ||
    shortcutsModalOpen ||
    rawTextModalOpen ||
    quizModalOpen;

  useHotkeys({
    enabled: activeTab === 'reader',
    isModalOpen: isAnyModalOpen,
    controls,
    telemetry,
    onToggleFullscreen: handleToggleFullscreen,
    onToggleContextDrawer: () => setContextDrawerOpen((prev) => !prev),
    onToggleBookmark: () => handleToggleBookmark(),
    onToggleCheatsheet: () => setShortcutsModalOpen((prev) => !prev),
    onEscape: () => {
      if (quizModalOpen) setQuizModalOpen(false);
      else if (shortcutsModalOpen) setShortcutsModalOpen(false);
      else if (settingsModalOpen) setSettingsModalOpen(false);
      else if (rawTextModalOpen) setRawTextModalOpen(false);
      else if (contextDrawerOpen) setContextDrawerOpen(false);
      else if (isFullscreen) handleToggleFullscreen();
      else if (telemetry.state === 'PLAYING') controls.pause();
    },
  });

  // Wheel & Touch Gestures on the Reader Stage
  const { onWheel } = useWheelScrub({
    enabled: activeTab === 'reader' && !isAnyModalOpen && !contextDrawerOpen,
    controls,
  });

  const { onTouchStart, onTouchMove, onTouchEnd } = useTouchGestures({
    enabled: activeTab === 'reader' && !isAnyModalOpen && !contextDrawerOpen,
    controls,
    wpmSwipeStep: settings.wpmStepSize,
  });

  // Document ingestion & selection handlers
  const handleDocumentIngested = useCallback(
    async (doc: IngestedDocument) => {
      let targetDoc = doc;
      if (settings.autoConvertOnIngest) {
        const converted = convertTextWithSymbols(doc.rawText, {
          addHeadingAsterisk: true,
          headingAsteriskPlacement: settings.headingAsteriskPlacement,
          addLongSentenceComma: true,
          longSentenceWordThreshold: settings.longSentenceWordThreshold,
        });
        const updatedChapters = extractChaptersFromText(converted.convertedText);
        targetDoc = {
          ...doc,
          rawText: converted.convertedText,
          wordCount: converted.wordCount || doc.wordCount,
          chapterMap:
            updatedChapters.length > 0 ? updatedChapters : doc.chapterMap,
        };
      }
      targetDoc = {
        ...targetDoc,
        storageBytes: targetDoc.storageBytes ?? computeByteSize(targetDoc.rawText),
      };
      await addDocument(targetDoc, undefined, true);
      if (currentUser && targetDoc.storedInCloud !== false) {
        try {
          await saveDocumentToCloud(currentUser, targetDoc);
          await refreshStorageUsage(currentUser);
        } catch (err: any) {
          console.warn('[CloudSync] Doc save error:', err);
          alert(err?.message || 'Could not save to Firebase Cloud (50MB quota reached).');
        }
      }
      setActiveTab('reader');
    },
    [
      addDocument,
      currentUser,
      refreshStorageUsage,
      settings.autoConvertOnIngest,
      settings.headingAsteriskPlacement,
      settings.longSentenceWordThreshold,
    ]
  );

  const handleSelectDocumentFromLibrary = useCallback(
    async (doc: IngestedDocument, startWordIndex?: number) => {
      controls.pause();
      await selectDocument(doc.id);
      if (typeof startWordIndex === 'number') {
        saveProgressImmediate(startWordIndex, doc.wordCount, false);
        setTimeout(() => {
          controls.seekToIndex(startWordIndex);
        }, 0);
      }
      setActiveTab('reader');
    },
    [controls, selectDocument, saveProgressImmediate]
  );

  const handleQuickPasteFallback = useCallback(async () => {
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.readText === 'function'
    ) {
      try {
        const clip = await navigator.clipboard.readText();
        if (clip && clip.trim()) {
          const doc = createDocumentFromPaste(clip, undefined, 'paste');
          await handleDocumentIngested(doc);
          return;
        }
      } catch {
        // Fallback to RawTextModal
      }
    }
    setRawTextModalOpen(true);
  }, [handleDocumentIngested]);

  const handleExportLibraryJson = useCallback(async () => {
    const payload = await exportBackup();
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rsvp-library-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [exportBackup]);

  const handleImportLibraryJson = useCallback(
    async (jsonString: string) => {
      await importBackup(jsonString);
    },
    [importBackup]
  );

  const cycleTheme = useCallback(() => {
    const currentIdx = THEME_ORDER.indexOf(settings.activeTheme);
    const nextTheme = THEME_ORDER[(currentIdx + 1) % THEME_ORDER.length];
    const nextPalette = THEME_PALETTES[nextTheme];
    updateSettings({
      activeTheme: nextTheme,
      orpAccentColor: nextPalette.orpAccent,
    });
  }, [settings.activeTheme, updateSettings]);

  const isLightTheme =
    settings.activeTheme === 'sepia' ||
    settings.activeTheme === 'high-contrast-light';
  const palette =
    THEME_PALETTES[settings.activeTheme] ?? THEME_PALETTES['oled-dark'];
  const orpColor =
    isLightTheme && settings.orpAccentColor === '#FF3B30'
      ? palette.orpAccent
      : settings.orpAccentColor || palette.orpAccent;

  return (
    <ThemeProvider
      activeTheme={settings.activeTheme}
      orpAccentColor={settings.orpAccentColor}
      onThemeChange={(theme) => updateSettings({ activeTheme: theme })}
    >
      <div
        className="fixed inset-0 w-screen h-[100dvh] overflow-hidden overscroll-none touch-none flex flex-col justify-between bg-neutral-950 select-none pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
        style={{ backgroundColor: palette.bgPrimary, color: palette.textPrimary }}
        data-testid="ios-app-shell"
      >
        {/* iOS Top Navigation Bar with Acrylic Glassmorphism */}
        <header
          className={`w-full sticky top-0 backdrop-blur-md bg-neutral-900/80 border-b border-neutral-800/60 transition-all duration-300 z-30 ${
            theatreModeActive || isFullscreen
              ? 'hidden pointer-events-none'
              : 'opacity-100 translate-y-0'
          }`}
          style={{
            borderColor: palette.borderColor,
          }}
          data-testid="app-header"
        >
          <div className="max-w-6xl mx-auto px-3 sm:px-4 min-h-[52px] py-1.5 flex items-center justify-between gap-2">
            {/* Brand Logo & Segmented Desktop Navigation */}
            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('reader')}
                className="min-h-[44px] px-1 sm:px-2 rounded-2xl flex items-center gap-2 font-semibold tracking-tight text-base focus:outline-none active:scale-95 transition-transform shrink-0"
                data-testid="brand-home-btn"
                aria-label="Focal Point Home"
              >
                <span
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shadow-sm shrink-0 overflow-hidden border transition-all duration-200"
                  style={{
                    backgroundColor: palette.bgElevated,
                    borderColor: palette.borderColor,
                  }}
                  title="Focal Point"
                >
                  <img
                    src={logoImg}
                    alt="Focal Point Balance Scale Logo"
                    className="w-full h-full object-contain p-0.5"
                  />
                </span>
                <span
                  className="font-black sm:font-extrabold tracking-tight text-base sm:text-lg whitespace-nowrap shrink-0 drop-shadow-sm select-none"
                  style={{ color: palette.textPrimary }}
                >
                  Focal<span style={{ color: orpColor }}>Point</span>
                </span>
              </button>

              {/* iOS Segmented Pill Switcher (Desktop / Tablet) */}
              <nav
                className="hidden md:flex items-center gap-1 p-1 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 shadow-inner transition-colors duration-200"
                style={{
                  backgroundColor: palette.bgElevated,
                  borderColor: palette.borderColor,
                }}
                aria-label="Main navigation"
              >
                <button
                  type="button"
                  onClick={() => setActiveTab('reader')}
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all active:scale-95"
                  style={{
                    backgroundColor:
                      activeTab === 'reader' ? orpColor : 'transparent',
                    color:
                      activeTab === 'reader' ? '#FFFFFF' : palette.textPrimary,
                  }}
                  data-testid="nav-reader"
                >
                  <BookOpen className="w-4 h-4" />
                  <span>Reader</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    controls.pause();
                    setActiveTab('library');
                  }}
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all active:scale-95"
                  style={{
                    backgroundColor:
                      activeTab === 'library' ? orpColor : 'transparent',
                    color:
                      activeTab === 'library' ? '#FFFFFF' : palette.textPrimary,
                  }}
                  data-testid="nav-library"
                >
                  <Library className="w-4 h-4" />
                  <span>Library</span>
                  <span className="opacity-75 text-[11px] font-mono">
                    ({documents.length})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    controls.pause();
                    setActiveTab('conversions');
                  }}
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all active:scale-95"
                  style={{
                    backgroundColor:
                      activeTab === 'conversions' ? orpColor : 'transparent',
                    color:
                      activeTab === 'conversions'
                        ? '#FFFFFF'
                        : palette.textPrimary,
                  }}
                  data-testid="nav-conversions"
                >
                  <Wand2 className="w-4 h-4" />
                  <span>Conversions</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    controls.pause();
                    setActiveTab('analytics');
                  }}
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all active:scale-95"
                  style={{
                    backgroundColor:
                      activeTab === 'analytics' ? orpColor : 'transparent',
                    color:
                      activeTab === 'analytics'
                        ? '#FFFFFF'
                        : palette.textPrimary,
                  }}
                  data-testid="nav-analytics"
                >
                  <BarChart3 className="w-4 h-4" />
                  <span>Analytics</span>
                </button>
              </nav>
            </div>

            {/* Right Quick Actions: Paste Text, Theme Switcher, Shortcuts ?, Settings */}
            <div className="flex items-center gap-1.5">
              <div className="hidden lg:block">
                <QuickPasteButton
                  label="Quick Paste"
                  isLoggedIn={!!currentUser}
                  onDocumentIngested={handleDocumentIngested}
                  onOpenRawModalFallback={() => setRawTextModalOpen(true)}
                />
              </div>

              {/* Account / Quick Google Sign-In Button */}
              <button
                type="button"
                onClick={handleQuickSignIn}
                disabled={isQuickSigningIn}
                title={
                  currentUser
                    ? `Signed in as ${currentUser.displayName || currentUser.email} (Cloud Sync Active)`
                    : '1-Click Quick Sign In with Google'
                }
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-2xl text-xs font-semibold backdrop-blur-md border transition-all active:scale-95 cursor-pointer shadow-sm disabled:opacity-60"
                style={{
                  borderColor: currentUser
                    ? 'rgba(52, 211, 153, 0.4)'
                    : 'rgba(239, 68, 68, 0.4)',
                  backgroundColor: currentUser
                    ? 'rgba(5, 150, 105, 0.15)'
                    : 'rgba(239, 68, 68, 0.12)',
                  color: currentUser ? '#34d399' : palette.textPrimary,
                }}
                data-testid="auth-account-btn"
              >
                {currentUser ? (
                  <>
                    {currentUser.photoURL ? (
                      <img
                        src={currentUser.photoURL}
                        alt={currentUser.displayName || 'User'}
                        className="w-5 h-5 rounded-full object-cover border border-emerald-400 shrink-0"
                      />
                    ) : (
                      <span className="w-5 h-5 rounded-full bg-emerald-700 text-white text-[10px] flex items-center justify-center font-bold shrink-0">
                        {(currentUser.displayName || currentUser.email || 'U')[0].toUpperCase()}
                      </span>
                    )}
                    <span className="hidden md:inline max-w-[90px] truncate">
                      {currentUser.displayName?.split(' ')[0] || 'Account'}
                    </span>
                    {syncStatus.isSyncing && (
                      <RefreshCw className="w-3 h-3 animate-spin text-amber-400 shrink-0" />
                    )}
                  </>
                ) : isQuickSigningIn ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin text-red-400 shrink-0" />
                    <span className="inline text-xs font-semibold">Connecting...</span>
                  </>
                ) : (
                  <>
                    {/* Google colorful G icon */}
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                      />
                    </svg>
                    <span className="inline text-xs font-semibold">Quick Sign In</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  controls.pause();
                  setRawTextModalOpen(true);
                }}
                title="Paste or type custom text"
                className="hidden sm:inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 px-3 py-2 rounded-2xl text-xs font-semibold backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 transition-all active:scale-95"
                style={{
                  backgroundColor: palette.bgElevated,
                  borderColor: palette.borderColor,
                  color: palette.textPrimary,
                }}
                data-testid="open-raw-text-modal-btn"
              >
                <FileText className="w-4 h-4" style={{ color: orpColor }} />
                <span className="hidden sm:inline">Paste Text</span>
              </button>

              <button
                type="button"
                onClick={cycleTheme}
                title={`Theme: ${palette.name} (Click to switch)`}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-2xl text-xs font-semibold backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 transition-all active:scale-95"
                style={{
                  backgroundColor: palette.bgElevated,
                  borderColor: palette.borderColor,
                  color: palette.textPrimary,
                }}
                data-testid="theme-switcher-btn"
              >
                <Palette className="w-4 h-4" style={{ color: orpColor }} />
                <span className="hidden xl:inline">{palette.name}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  controls.pause();
                  setShortcutsModalOpen(true);
                }}
                title="Keyboard Shortcuts & Gestures (?)"
                className="hidden sm:inline-flex min-h-[44px] min-w-[44px] items-center justify-center p-2.5 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 transition-all active:scale-95"
                style={{
                  backgroundColor: palette.bgElevated,
                  borderColor: palette.borderColor,
                  color: palette.textPrimary,
                }}
                data-testid="open-shortcuts-btn"
              >
                <HelpCircle className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  controls.pause();
                  setSettingsModalOpen(true);
                }}
                title="Reader Settings & Presets"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2.5 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 transition-all active:scale-95"
                style={{
                  backgroundColor: palette.bgElevated,
                  borderColor: palette.borderColor,
                  color: palette.textPrimary,
                }}
                data-testid="open-settings-btn"
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Main Workspace View */}
        {activeTab === 'reader' && (
          <main className="flex-1 min-h-0 flex flex-col relative overflow-hidden">
            <ReaderStage
              telemetry={telemetry}
              controls={controls}
              settings={settings}
              tokens={activeTokenizedPayload?.tokens}
              onUpdateSettings={updateSettings}
              onOpenQuiz={() => {
                controls.pause();
                lastCompletedSessionRef.current = {
                  sessionId: sessionTrackerRef.current?.sessionId,
                  effectiveWPM:
                    telemetry.effectiveInstantWPM || telemetry.currentWPM,
                  readingWPM: telemetry.currentWPM,
                };
                setQuizModalOpen(true);
              }}
              documentTitle={activeDocument?.title}
              chapterMap={activeDocument?.chapterMap}
              isBookmarked={isCurrentWordBookmarked}
              onToggleBookmark={handleToggleBookmark}
              onWheel={onWheel}
              onTouchStart={onTouchStart}
              onTouchMove={onTouchMove}
              onTouchEnd={onTouchEnd}
              theatreModeActive={theatreModeActive}
              isFullscreen={isFullscreen}
              onToggleFullscreen={handleToggleFullscreen}
            />

            {/* Pause-State Surrounding Context Drawer (±50 words) */}
            {contextDrawerOpen && activeTokenizedPayload && (
              <ContextDrawer
                tokens={activeTokenizedPayload.tokens}
                currentWordIndex={telemetry.currentWordIndex}
                settings={settings}
                bionicModeEnabled={settings.bionicModeEnabled}
                isOpen={contextDrawerOpen}
                onClose={() => setContextDrawerOpen(false)}
                seekToIndex={(idx) => {
                  controls.seekToIndex(idx);
                }}
                documentTitle={activeDocument?.title}
              />
            )}

            <TransportBar
              telemetry={telemetry}
              controls={controls}
              settings={settings}
              isBookmarked={isCurrentWordBookmarked}
              onToggleBookmark={handleToggleBookmark}
              contextDrawerOpen={contextDrawerOpen}
              onToggleContextDrawer={() =>
                setContextDrawerOpen((prev) => !prev)
              }
              isFullscreen={isFullscreen}
              onToggleFullscreen={handleToggleFullscreen}
              hiddenInTheatre={theatreModeActive || isFullscreen}
            />
          </main>
        )}

        {activeTab === 'library' && (
          <LibraryDashboard
            documents={documents}
            activeDocumentId={activeDocumentId}
            progressMap={progressMap}
            bookmarks={bookmarks}
            recentSessions={sessions}
            settings={settings}
            cloudStorageUsage={cloudStorageUsage}
            isLoggedIn={!!currentUser}
            onSelectDocument={handleSelectDocumentFromLibrary}
            onDeleteDocument={async (docId) => {
              await deleteDocument(docId);
              if (currentUser) {
                deleteDocumentFromCloud(currentUser, docId)
                  .then(() => refreshStorageUsage(currentUser))
                  .catch((err) =>
                    console.warn('[CloudSync] Doc delete error:', err)
                  );
              }
            }}
            onRemoveBookmark={(bmId) => {
              removeBookmarkItem(bmId);
              if (currentUser) {
                deleteBookmarkFromCloud(currentUser, bmId).catch((err) =>
                  console.warn('[CloudSync] Bookmark delete error:', err)
                );
              }
            }}
            onRestoreSamples={store.restoreSampleDocuments}
            onOpenRawTextModal={() => setRawTextModalOpen(true)}
            onQuickPaste={handleQuickPasteFallback}
            onExportBackup={handleExportLibraryJson}
            onImportBackup={handleImportLibraryJson}
            onTriggerSync={handleTriggerSync}
            onSaveDocToCloud={handleSaveDocToCloud}
            onRemoveDocFromCloud={handleRemoveDocFromCloud}
            onRequireLogin={() => setAuthModalOpen(true)}
            ingestionSlot={
              <FileDropzoneCard
                onDocumentIngested={handleDocumentIngested}
                compact
                isLoggedIn={!!currentUser}
                cloudStorageFormatted={
                  cloudStorageUsage?.formattedUsed
                    ? `${cloudStorageUsage.formattedUsed} / 50.0 MB`
                    : undefined
                }
                onRequireLogin={() => setAuthModalOpen(true)}
              />
            }
          />
        )}

        {activeTab === 'conversions' && (
          <TextConversionsView
            documents={documents}
            activeDocumentId={activeDocumentId}
            settings={settings}
            onUpdateSettings={(partial) => updateSettings(partial)}
            onApplyToDocument={async (documentId, convertedText) => {
              controls.pause();
              await updateDocumentContent(documentId, convertedText);
              if (documentId !== activeDocumentId) {
                await selectDocument(documentId);
              }
              setActiveTab('reader');
            }}
            onSaveAsNewDocument={async (title, convertedText) => {
              controls.pause();
              const newDoc = createDocumentFromPaste(
                convertedText,
                title,
                'paste'
              );
              await addDocument(newDoc, undefined, true);
              setActiveTab('reader');
            }}
            onBatchConvertDocuments={async (mode, options) => {
              let count = 0;
              for (const doc of documents) {
                const nextText =
                  mode === 'convert'
                    ? convertTextWithSymbols(doc.rawText, options).convertedText
                    : stripConversionSymbols(doc.rawText);
                await updateDocumentContent(doc.id, nextText);
                count++;
              }
              return count;
            }}
          />
        )}

        {activeTab === 'analytics' && (
          <div
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y"
            data-scrollable="true"
            onTouchStart={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
          >
            <AnalyticsDashboard
              sessions={sessions}
              quizResults={quizResults}
              documents={documents}
              progressMap={progressMap}
              settings={settings}
              onSelectDocument={async (docId) => {
                await selectDocument(docId);
                setActiveTab('reader');
              }}
              onResumeDocument={async (docId) => {
                await selectDocument(docId);
                setActiveTab('reader');
              }}
            />
          </div>
        )}

        {/* iOS Bottom Tab Bar for Mobile Thumb-Zone Navigation */}
        {!theatreModeActive && !isFullscreen && (
          <nav
            className="md:hidden w-full backdrop-blur-md bg-neutral-900/80 border-t border-neutral-800/60 z-30 transition-all duration-300"
            style={{
              borderColor: palette.borderColor,
            }}
            aria-label="Mobile thumb navigation"
            data-testid="ios-bottom-tab-bar"
          >
            <div className="max-w-lg mx-auto px-2 py-1 grid grid-cols-4 gap-1">
              <button
                type="button"
                onClick={() => setActiveTab('reader')}
                className="min-h-[44px] min-w-[44px] flex flex-col items-center justify-center gap-0.5 rounded-2xl py-1 text-[11px] font-semibold transition-all active:scale-95"
                style={{
                  color: activeTab === 'reader' ? orpColor : palette.textMuted,
                  backgroundColor:
                    activeTab === 'reader' ? `${orpColor}16` : 'transparent',
                }}
                data-testid="mobile-tab-reader"
              >
                <BookOpen className="w-4 h-4" />
                <span>Reader</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  controls.pause();
                  setActiveTab('library');
                }}
                className="min-h-[44px] min-w-[44px] flex flex-col items-center justify-center gap-0.5 rounded-2xl py-1 text-[11px] font-semibold transition-all active:scale-95"
                style={{
                  color: activeTab === 'library' ? orpColor : palette.textMuted,
                  backgroundColor:
                    activeTab === 'library' ? `${orpColor}16` : 'transparent',
                }}
                data-testid="mobile-tab-library"
              >
                <Library className="w-4 h-4" />
                <span>Library ({documents.length})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  controls.pause();
                  setActiveTab('conversions');
                }}
                className="min-h-[44px] min-w-[44px] flex flex-col items-center justify-center gap-0.5 rounded-2xl py-1 text-[11px] font-semibold transition-all active:scale-95"
                style={{
                  color:
                    activeTab === 'conversions' ? orpColor : palette.textMuted,
                  backgroundColor:
                    activeTab === 'conversions'
                      ? `${orpColor}16`
                      : 'transparent',
                }}
                data-testid="mobile-tab-conversions"
              >
                <Wand2 className="w-4 h-4" />
                <span>Convert</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  controls.pause();
                  setActiveTab('analytics');
                }}
                className="min-h-[44px] min-w-[44px] flex flex-col items-center justify-center gap-0.5 rounded-2xl py-1 text-[11px] font-semibold transition-all active:scale-95"
                style={{
                  color:
                    activeTab === 'analytics' ? orpColor : palette.textMuted,
                  backgroundColor:
                    activeTab === 'analytics' ? `${orpColor}16` : 'transparent',
                }}
                data-testid="mobile-tab-analytics"
              >
                <BarChart3 className="w-4 h-4" />
                <span>Stats</span>
              </button>
            </div>
          </nav>
        )}

        {/* Footer: Developed & Engineered by Malcolm Baldwin */}
        {!isFullscreen && (
          <footer
            className="w-full py-2 px-3 backdrop-blur-md bg-neutral-900/60 border-t border-neutral-800/40 text-center text-[11px] flex flex-wrap items-center justify-center gap-2 z-20 shrink-0"
            style={{ borderColor: palette.borderColor, color: palette.textMuted }}
          >
            <span>
              Developed &amp; Engineered by{' '}
              <button
                type="button"
                onClick={() => {
                  controls.pause();
                  setMalcolmModalOpen(true);
                }}
                className="font-semibold text-stone-200 hover:text-white underline transition-colors cursor-pointer"
              >
                Malcolm Baldwin
              </button>{' '}
              — Student at Conestoga High School
            </span>
            <span className="text-stone-600">•</span>
            {/* Fancy Graphic LinkedIn Pill */}
            <a
              href={MALCOLM_LINKEDIN_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="group relative inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-[#0A66C2]/20 via-[#0077B5]/30 to-[#0A66C2]/20 hover:from-[#0A66C2] hover:to-[#0077B5] border border-[#0A66C2]/50 hover:border-[#38bdf8] text-white text-[11px] font-semibold transition-all duration-300 shadow-sm hover:shadow-[0_0_15px_rgba(10,102,194,0.6)] active:scale-95 overflow-hidden"
              title="Connect with Malcolm Baldwin Jr. on LinkedIn"
            >
              <div className="absolute inset-0 -translate-x-full group-hover:translate-x-full bg-gradient-to-r from-transparent via-white/25 to-transparent transition-transform duration-700 pointer-events-none" />
              <svg className="w-3.5 h-3.5 fill-white shrink-0 group-hover:scale-110 transition-transform" viewBox="0 0 24 24">
                <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.46 8.76c-.95 0-1.72.77-1.72 1.72s.77 1.72 1.72 1.72 1.72-.77 1.72-1.72-.77-1.72-1.72-1.72M7.86 18.5V10.13H5.07V18.5h2.79Z" />
              </svg>
              <span>Connect on LinkedIn</span>
              <ExternalLink className="w-3 h-3 opacity-80 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
            </a>
          </footer>
        )}

        {/* Modals — Conditionally mounted for zero overhead during reading */}
        {authModalOpen && (
          <AuthAccountModal
            isOpen={authModalOpen}
            onClose={() => {
              setAuthModalOpen(false);
              setQuickAuthError(null);
            }}
            currentUser={currentUser}
            syncStatus={syncStatus}
            onTriggerSync={handleTriggerSync}
            initialError={quickAuthError}
          />
        )}

        {malcolmModalOpen && (
          <MadeByMalcolmView
            isOpen={malcolmModalOpen}
            onClose={() => setMalcolmModalOpen(false)}
          />
        )}

        {rawTextModalOpen && (
          <RawTextModal
            isOpen={rawTextModalOpen}
            onClose={() => setRawTextModalOpen(false)}
            onDocumentIngested={handleDocumentIngested}
            targetWpm={settings.defaultWPM}
            headingAsteriskPlacement={settings.headingAsteriskPlacement}
            longSentenceWordThreshold={settings.longSentenceWordThreshold}
            isLoggedIn={!!currentUser}
            cloudStorageFormatted={
              cloudStorageUsage?.formattedUsed
                ? `${cloudStorageUsage.formattedUsed} / 50.0 MB`
                : undefined
            }
            onRequireLogin={() => {
              setRawTextModalOpen(false);
              setAuthModalOpen(true);
            }}
          />
        )}

        {settingsModalOpen && (
          <SettingsModal
            isOpen={settingsModalOpen}
            onClose={() => setSettingsModalOpen(false)}
            settings={settings}
            onUpdateSettings={(updated) => updateSettings(updated)}
            onResetDefaults={() => resetSettings()}
            onApplyPreset={(presetId) => applySettingsPreset(presetId)}
          />
        )}

        {shortcutsModalOpen && (
          <ShortcutCheatsheetModal
            isOpen={shortcutsModalOpen}
            onClose={() => setShortcutsModalOpen(false)}
          />
        )}

        {quizModalOpen && (
          <RetentionQuizModal
            isOpen={quizModalOpen}
            onClose={() => setQuizModalOpen(false)}
            document={activeDocument}
            settings={settings}
            readingWPM={
              lastCompletedSessionRef.current?.readingWPM ?? telemetry.currentWPM
            }
            effectiveWPM={
              lastCompletedSessionRef.current?.effectiveWPM ??
              telemetry.effectiveInstantWPM ??
              telemetry.currentWPM
            }
            sessionId={lastCompletedSessionRef.current?.sessionId}
            onCompleteQuiz={(result) => {
              recordQuizResult(result);
              if (currentUser) {
                saveQuizResultToCloud(currentUser, result).catch((err) =>
                  console.warn('[CloudSync] Quiz save error:', err)
                );
              }
            }}
            onUpdateSettings={updateSettings}
            onViewAnalytics={() => setActiveTab('analytics')}
          />
        )}
      </div>
    </ThemeProvider>
  );
};

export default App;
