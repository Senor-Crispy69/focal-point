import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  FileText,
  HelpCircle,
  Library,
  Palette,
  Settings,
  Wand2,
  Zap,
} from 'lucide-react';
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
import { SettingsModal } from './settings';
import { useAppStore } from './storage';
import { AnalyticsDashboard, createSessionTracker } from './analytics';
import { RetentionQuizModal } from './quiz';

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
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isMouseIdle, setIsMouseIdle] = useState(false);

  const mouseIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionTrackerRef = useRef<ReturnType<typeof createSessionTracker> | null>(
    null
  );
  const lastCompletedSessionRef = useRef<{
    sessionId?: string;
    effectiveWPM: number;
    readingWPM: number;
  } | null>(null);

  // Lock viewport against iOS Safari/PWA document pull-to-refresh & elastic rubber-band outside scroll containers
  useEffect(() => {
    const preventRootRubberBand = (e: TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (
        target.closest(
          '[data-scrollable="true"], .overflow-y-auto, input[type="range"], textarea'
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
        }
        sessionTrackerRef.current = null;
      }
    };
  }, [activeDocument?.id]);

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
    toggleBookmark(
      telemetry.currentWordIndex,
      activeDocumentId,
      activeTokenizedPayload?.tokens
    );
  }, [
    activeDocumentId,
    telemetry.currentWordIndex,
    activeTokenizedPayload?.tokens,
    toggleBookmark,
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
      await addDocument(targetDoc, undefined, true);
      setActiveTab('reader');
    },
    [
      addDocument,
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
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setActiveTab('reader')}
                className="min-h-[44px] min-w-[44px] px-2 rounded-2xl flex items-center gap-2 font-semibold tracking-tight text-base focus:outline-none active:scale-95 transition-transform"
                data-testid="brand-home-btn"
              >
                <span
                  className="w-8 h-8 rounded-xl flex items-center justify-center text-white shadow-sm shrink-0"
                  style={{ backgroundColor: orpColor }}
                >
                  <Zap className="w-4 h-4 fill-current" />
                </span>
                <span className="truncate font-bold tracking-tight">
                  Focal<span style={{ color: orpColor }}>Point</span>
                </span>
              </button>

              {/* iOS Segmented Pill Switcher (Desktop / Tablet) */}
              <nav
                className="hidden md:flex items-center gap-1 p-1 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 shadow-inner"
                style={{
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
                  onDocumentIngested={handleDocumentIngested}
                  onOpenRawModalFallback={() => setRawTextModalOpen(true)}
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  controls.pause();
                  setRawTextModalOpen(true);
                }}
                title="Paste or type custom text"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-2xl text-xs font-semibold backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 transition-all active:scale-95"
                style={{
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
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2.5 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 transition-all active:scale-95"
                style={{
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
            onSelectDocument={handleSelectDocumentFromLibrary}
            onDeleteDocument={(docId) => deleteDocument(docId)}
            onRemoveBookmark={(bmId) => removeBookmarkItem(bmId)}
            onOpenRawTextModal={() => setRawTextModalOpen(true)}
            onQuickPaste={handleQuickPasteFallback}
            onExportBackup={handleExportLibraryJson}
            onImportBackup={handleImportLibraryJson}
            ingestionSlot={
              <FileDropzoneCard
                onDocumentIngested={handleDocumentIngested}
                compact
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

        {/* Modals */}
        <RawTextModal
          isOpen={rawTextModalOpen}
          onClose={() => setRawTextModalOpen(false)}
          onDocumentIngested={handleDocumentIngested}
          targetWpm={settings.defaultWPM}
          headingAsteriskPlacement={settings.headingAsteriskPlacement}
          longSentenceWordThreshold={settings.longSentenceWordThreshold}
        />

        <SettingsModal
          isOpen={settingsModalOpen}
          onClose={() => setSettingsModalOpen(false)}
          settings={settings}
          onUpdateSettings={(updated) => updateSettings(updated)}
          onResetDefaults={() => resetSettings()}
          onApplyPreset={(presetId) => applySettingsPreset(presetId)}
        />

        <ShortcutCheatsheetModal
          isOpen={shortcutsModalOpen}
          onClose={() => setShortcutsModalOpen(false)}
        />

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
          onCompleteQuiz={(result) => recordQuizResult(result)}
          onViewAnalytics={() => setActiveTab('analytics')}
        />
      </div>
    </ThemeProvider>
  );
};

export default App;
