import React, { useRef, useState } from 'react';
import {
  Bookmark,
  IngestedDocument,
  ReadingProgress,
  ReadingSessionLog,
  RSVPSettings,
} from '../types/rsvp';
import { THEME_PALETTES } from './ThemeProvider';
import {
  BookMarked,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Clock,
  Cloud,
  CloudOff,
  CloudUpload,
  Download,
  FileText,
  FolderOpen,
  HardDrive,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { CloudStorageUsage } from '../firebase/cloudSyncService';
import { formatBytes } from '../firebase/cloudSyncService';

export interface LibraryDashboardProps {
  documents: IngestedDocument[];
  activeDocumentId: string | null;
  progressMap: Record<string, ReadingProgress>;
  bookmarks: Bookmark[];
  recentSessions?: ReadingSessionLog[];
  settings: RSVPSettings;
  cloudStorageUsage?: CloudStorageUsage | null;
  isLoggedIn?: boolean;
  onSelectDocument: (doc: IngestedDocument, startWordIndex?: number) => void;
  onDeleteDocument: (docId: string) => void;
  onRemoveBookmark: (bookmarkId: string) => void;
  onOpenUploadModal?: () => void;
  onOpenRawTextModal?: () => void;
  onQuickPaste?: () => void;
  onExportBackup: () => Promise<void> | void;
  onImportBackup: (jsonString: string) => Promise<void> | void;
  onRestoreSamples?: () => void;
  onTriggerSync?: () => Promise<void> | void;
  onSaveDocToCloud?: (doc: IngestedDocument) => Promise<void> | void;
  onRemoveDocFromCloud?: (docId: string) => Promise<void> | void;
  onRequireLogin?: () => void;
  ingestionSlot?: React.ReactNode;
}

const SOURCE_BADGE_LABELS: Record<IngestedDocument['sourceType'], string> = {
  pdf: 'PDF',
  epub: 'EPUB',
  txt: 'TXT',
  md: 'Markdown',
  paste: 'Clipboard',
  sample: 'Sample',
};

export const LibraryDashboard: React.FC<LibraryDashboardProps> = ({
  documents,
  activeDocumentId,
  progressMap,
  bookmarks,
  recentSessions = [],
  settings,
  cloudStorageUsage,
  isLoggedIn = false,
  onSelectDocument,
  onDeleteDocument,
  onRemoveBookmark,
  onOpenRawTextModal,
  onQuickPaste,
  onExportBackup,
  onImportBackup,
  onRestoreSamples,
  onTriggerSync,
  onSaveDocToCloud,
  onRemoveDocFromCloud,
  onRequireLogin,
  ingestionSlot,
}) => {
  const palette = THEME_PALETTES[settings.activeTheme] ?? THEME_PALETTES['oled-dark'];
  const orpColor = settings.orpAccentColor || palette.orpAccent;
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const [filterTab, setFilterTab] = useState<'all' | 'samples' | 'bookmarks'>('all');
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const [activeSheetSession, setActiveSheetSession] = useState<ReadingSessionLog | null>(null);

  const filteredDocuments = documents.filter((doc) => {
    if (filterTab === 'samples') return doc.sourceType === 'sample';
    return true;
  });

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await onImportBackup(text);
      setBackupMessage('Library backup imported successfully.');
      setTimeout(() => setBackupMessage(null), 4000);
    } catch (err) {
      setBackupMessage(
        err instanceof Error ? `Import failed: ${err.message}` : 'Failed to import JSON backup.'
      );
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div
      className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y px-4 sm:px-6 py-6 max-w-6xl w-full mx-auto space-y-6 pb-[calc(env(safe-area-inset-bottom)+5rem)]"
      data-testid="library-dashboard"
      data-scrollable="true"
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
    >
      {/* iOS Large Title Header & Quick Action Pill Bar */}
      <div className="backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 rounded-3xl p-5 sm:p-6 shadow-lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span
              className="text-[11px] font-semibold uppercase tracking-widest block mb-1"
              style={{ color: orpColor }}
            >
              iOS Reading Library
            </span>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Document Library</h1>
            <p className="text-xs sm:text-sm mt-1" style={{ color: palette.textMuted }}>
              Upload books, paste articles, or resume from your saved reading checkpoints.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onQuickPaste && (
              <button
                type="button"
                onClick={onQuickPaste}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-semibold backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 transition-all active:scale-95"
                style={{
                  color: palette.textPrimary,
                }}
              >
                <Sparkles className="w-4 h-4 shrink-0" style={{ color: orpColor }} />
                <span>Quick Paste</span>
              </button>
            )}

            {onOpenRawTextModal && (
              <button
                type="button"
                onClick={onOpenRawTextModal}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-semibold backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 transition-all active:scale-95"
                style={{
                  color: palette.textPrimary,
                }}
              >
                <FileText className="w-4 h-4 shrink-0" style={{ color: orpColor }} />
                <span>Paste / Edit Text</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onExportBackup()}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-semibold backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 transition-all active:scale-95"
              style={{
                color: palette.textPrimary,
              }}
              title="Export documents, progress, bookmarks & settings as JSON"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Export JSON</span>
            </button>

            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-semibold backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 transition-all active:scale-95"
              style={{
                color: palette.textPrimary,
              }}
              title="Restore library backup from JSON file"
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span>Import JSON</span>
            </button>
            <input
              ref={backupInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportFileChange}
              className="hidden"
            />
          </div>
        </div>
      </div>

      {backupMessage && (
        <div
          className="px-4 py-3 rounded-2xl text-xs font-medium backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60"
          style={{
            borderColor: orpColor,
            color: palette.textPrimary,
          }}
        >
          {backupMessage}
        </div>
      )}

      {/* Optional Embedded Ingestion Dropzone Slot */}
      {ingestionSlot && <div>{ingestionSlot}</div>}

      {/* Firebase Cloud Storage Quota & Cross-Device Sync Card */}
      <div
        className="p-5 rounded-3xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 shadow-lg space-y-3"
        data-testid="firebase-cloud-storage-card"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400 shrink-0">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold tracking-tight text-white">
                  Firebase Cloud Storage
                </h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-neutral-800 border border-neutral-700 text-sky-300">
                  50 MB Max
                </span>
              </div>
              <p className="text-xs text-neutral-400 mt-0.5">
                {isLoggedIn
                  ? `${cloudStorageUsage?.formattedUsed || '0 MB'} used of 50.0 MB (${cloudStorageUsage?.percentage || 0}%) • ${documents.filter((d) => d.storedInCloud).length} document(s) synced across devices`
                  : 'Sign in with Google to enable 50 MB of free cross-device Cloud Storage for all your documents.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-center">
            {isLoggedIn ? (
              onTriggerSync && (
                <button
                  type="button"
                  onClick={() => onTriggerSync()}
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs font-semibold backdrop-blur-md bg-neutral-800/80 border border-neutral-700/60 hover:bg-neutral-700/80 active:scale-95 transition-all text-neutral-200 cursor-pointer"
                  title="Sync with Firebase Cloud"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-sky-400" />
                  <span>Sync Cloud</span>
                </button>
              )
            ) : (
              onRequireLogin && (
                <button
                  type="button"
                  onClick={onRequireLogin}
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-2xl text-xs font-semibold text-white shadow-md transition-all active:scale-95 cursor-pointer"
                  style={{ backgroundColor: orpColor }}
                >
                  <Cloud className="w-3.5 h-3.5 fill-current" />
                  <span>Sign in to Enable</span>
                </button>
              )
            )}
          </div>
        </div>

        {/* 50MB Quota Progress Bar */}
        {isLoggedIn && (
          <div className="space-y-1.5 pt-1">
            <div className="w-full h-2 rounded-full bg-neutral-800 overflow-hidden border border-neutral-800">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${Math.min(100, Math.max(1, cloudStorageUsage?.percentage || 0))}%`,
                  backgroundColor:
                    (cloudStorageUsage?.percentage || 0) > 90
                      ? '#EF4444'
                      : (cloudStorageUsage?.percentage || 0) > 75
                        ? '#F59E0B'
                        : '#38BDF8',
                }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-neutral-400">
              <span>{cloudStorageUsage?.formattedUsed || '0 MB'} used</span>
              <span>
                {cloudStorageUsage
                  ? `${Math.max(0, 50 - cloudStorageUsage.usedBytes / (1024 * 1024)).toFixed(1)} MB available`
                  : '50.0 MB available'}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* iOS Segmented Filter Control */}
      <div
        className="p-1.5 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 flex flex-wrap items-center gap-1.5"
        role="tablist"
        aria-label="Library filter tabs"
      >
        <button
          type="button"
          onClick={() => setFilterTab('all')}
          className="flex-1 min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold tracking-tight transition-all active:scale-98"
          style={{
            backgroundColor: filterTab === 'all' ? orpColor : 'transparent',
            color: filterTab === 'all' ? '#FFFFFF' : palette.textPrimary,
          }}
        >
          <FolderOpen className="w-4 h-4 shrink-0" />
          <span>All Documents ({documents.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setFilterTab('samples')}
          className="flex-1 min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold tracking-tight transition-all active:scale-98"
          style={{
            backgroundColor: filterTab === 'samples' ? orpColor : 'transparent',
            color: filterTab === 'samples' ? '#FFFFFF' : palette.textPrimary,
          }}
        >
          <BookOpen className="w-4 h-4 shrink-0" />
          <span>Sample Texts ({documents.filter((d) => d.sourceType === 'sample').length})</span>
        </button>

        <button
          type="button"
          onClick={() => setFilterTab('bookmarks')}
          className="flex-1 min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold tracking-tight transition-all active:scale-98"
          style={{
            backgroundColor: filterTab === 'bookmarks' ? orpColor : 'transparent',
            color: filterTab === 'bookmarks' ? '#FFFFFF' : palette.textPrimary,
          }}
        >
          <BookMarked className="w-4 h-4 shrink-0" />
          <span>Bookmarks ({bookmarks.length})</span>
        </button>
      </div>

      {/* Bookmarks Sheet / Inset Grouped View */}
      {filterTab === 'bookmarks' ? (
        <div
          className="backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 rounded-3xl p-5 space-y-4 shadow-xl"
          data-testid="bookmarks-sheet-card"
        >
          <div className="w-10 h-1 bg-neutral-600 rounded-full mx-auto my-2" />
          <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3">
            <div>
              <h2 className="text-base font-bold tracking-tight">Saved Reading Bookmarks</h2>
              <p className="text-xs" style={{ color: palette.textMuted }}>
                Tap any saved checkpoint to jump directly back into the RSVP stream
              </p>
            </div>
            <span
              className="text-xs font-mono font-semibold px-2.5 py-1 rounded-full border border-neutral-800/60"
              style={{ color: orpColor }}
            >
              {bookmarks.length} saved
            </span>
          </div>

          {bookmarks.length === 0 ? (
            <div
              className="p-8 rounded-2xl border border-neutral-800/60 text-center text-sm"
              style={{
                color: palette.textMuted,
              }}
            >
              No bookmarks saved yet. Press <strong>B</strong> while reading to save a checkpoint.
            </div>
          ) : (
            <div className="space-y-3">
              {bookmarks.map((bm) => {
                const doc = documents.find((d) => d.id === bm.documentId);
                return (
                  <div
                    key={bm.id}
                    className="p-4 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold tracking-tight" style={{ color: orpColor }}>
                          {doc?.title ?? 'Saved Document'}
                        </span>
                        <span style={{ color: palette.textMuted }}>
                          • Word #{bm.wordIndex + 1}
                        </span>
                        <span style={{ color: palette.textMuted }}>
                          • {new Date(bm.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                      <p
                        className="text-sm italic line-clamp-2 leading-relaxed"
                        style={{ color: palette.textPrimary }}
                      >
                        “{bm.contextSnippet}”
                      </p>
                      {bm.note && (
                        <p className="text-xs" style={{ color: palette.textMuted }}>
                          Note: {bm.note}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                      {doc && (
                        <button
                          type="button"
                          onClick={() => onSelectDocument(doc, bm.wordIndex)}
                          className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-2xl text-xs font-semibold text-white transition-transform active:scale-95"
                          style={{ backgroundColor: orpColor }}
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Jump Here</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onRemoveBookmark(bm.id)}
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2.5 rounded-2xl border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 transition-colors hover:opacity-80"
                        style={{
                          color: palette.textMuted,
                        }}
                        title="Delete bookmark"
                        aria-label="Delete bookmark"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : filteredDocuments.length === 0 ? (
        <div
          className="p-8 sm:p-12 rounded-3xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 text-center space-y-4 shadow-xl"
          data-testid="library-empty-state"
        >
          <div
            className="w-16 h-16 rounded-3xl mx-auto flex items-center justify-center text-white shadow-lg"
            style={{ backgroundColor: `${orpColor}22`, border: `1px solid ${orpColor}44` }}
          >
            <BookOpen className="w-8 h-8" style={{ color: orpColor }} />
          </div>

          <div className="max-w-md mx-auto space-y-2">
            <h3 className="text-xl font-bold tracking-tight text-white">
              {filterTab === 'samples'
                ? 'No Sample Texts in Library'
                : 'Your Reading Library is Empty'}
            </h3>
            <p className="text-xs sm:text-sm text-neutral-400 leading-relaxed">
              {filterTab === 'samples'
                ? 'Load the curated scientific RSVP texts to test focal alignment, pacing, and retention quizzes.'
                : 'Upload an EPUB, PDF, Markdown, or text file, paste text from your clipboard, or load built-in sample texts to test out RSVP pacing.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {onOpenRawTextModal && (
              <button
                type="button"
                onClick={onOpenRawTextModal}
                className="min-h-[44px] px-5 py-2.5 rounded-2xl text-xs font-semibold text-white shadow-md active:scale-95 transition-all cursor-pointer"
                style={{ backgroundColor: orpColor }}
              >
                Paste or Type Text
              </button>
            )}
            {onRestoreSamples && (
              <button
                type="button"
                onClick={onRestoreSamples}
                className="min-h-[44px] px-5 py-2.5 rounded-2xl text-xs font-semibold text-neutral-200 border border-neutral-700/80 hover:bg-neutral-800/80 active:scale-95 transition-all flex items-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" style={{ color: orpColor }} />
                <span>Load Sample Texts</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        /* iOS Books / Inset Grouped Documents Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDocuments.map((doc) => {
            const prog = progressMap[doc.id];
            const pct = prog ? Math.round(prog.progressPercentage) : 0;
            const currentWord = prog ? prog.currentWordIndex : 0;
            const isActive = doc.id === activeDocumentId;
            const estMinutes = Math.max(
              1,
              Math.ceil((doc.wordCount - currentWord) / Math.max(100, settings.defaultWPM))
            );
            const docBookmarks = bookmarks.filter((b) => b.documentId === doc.id);

            return (
              <div
                key={doc.id}
                className="p-5 rounded-3xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 flex flex-col justify-between gap-4 transition-all shadow-lg"
                style={{
                  borderColor: isActive ? orpColor : undefined,
                  boxShadow: isActive ? `0 0 0 1px ${orpColor}` : undefined,
                }}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold uppercase tracking-wider border border-neutral-800/60"
                        style={{
                          backgroundColor: palette.bgElevated,
                          color: orpColor,
                        }}
                      >
                        {SOURCE_BADGE_LABELS[doc.sourceType] ?? doc.sourceType}
                      </span>
                      {doc.storedInCloud ? (
                        <span
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono font-medium bg-sky-500/15 border border-sky-500/30 text-sky-400"
                          title="Stored in Firebase Cloud across devices"
                        >
                          <Cloud className="w-3 h-3" />
                          <span>Cloud ({formatBytes(doc.storageBytes || doc.rawText.length)})</span>
                        </span>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono font-medium bg-neutral-800/80 border border-neutral-700/60 text-neutral-400"
                          title="Stored locally in device IndexedDB"
                        >
                          <HardDrive className="w-3 h-3" />
                          <span>Local ({formatBytes(doc.storageBytes || doc.rawText.length)})</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      {prog?.completedStatus && (
                        <span
                          className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 px-2 py-1"
                          title="Completed"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteDocument(doc.id)}
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-2xl hover:bg-neutral-800/50 opacity-75 hover:opacity-100 transition-all"
                        style={{ color: palette.textMuted }}
                        title="Delete document"
                        aria-label={`Delete ${doc.title}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <h3 className="font-bold text-base tracking-tight line-clamp-2 leading-snug">
                    {doc.title}
                  </h3>

                  <p
                    className="text-xs line-clamp-2 leading-relaxed"
                    style={{ color: palette.textMuted }}
                  >
                    {doc.rawText.slice(0, 140)}...
                  </p>
                </div>

                <div className="space-y-3.5 pt-2 border-t border-neutral-800/60">
                  {/* Metadata stats */}
                  <div
                    className="flex items-center justify-between text-xs font-mono"
                    style={{ color: palette.textMuted }}
                  >
                    <span>{doc.wordCount.toLocaleString()} words</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />~{estMinutes}m at {settings.defaultWPM} WPM
                    </span>
                  </div>

                  {/* Progress bar */}
                  <div className="space-y-1.5">
                    <div
                      className="w-full h-2 rounded-full overflow-hidden"
                      style={{ backgroundColor: palette.bgElevated }}
                    >
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.min(100, Math.max(0, pct))}%`,
                          backgroundColor: orpColor,
                        }}
                      />
                    </div>
                    <div
                      className="flex items-center justify-between text-[11px]"
                      style={{ color: palette.textMuted }}
                    >
                      <span>
                        {pct > 0
                          ? `${pct}% read (word ${currentWord + 1})`
                          : 'Unstarted'}
                      </span>
                      {docBookmarks.length > 0 && (
                        <span>{docBookmarks.length} bookmark(s)</span>
                      )}
                    </div>
                  </div>

                  {/* Action buttons with 44x44pt touch target compliance */}
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onSelectDocument(doc, currentWord)}
                      className="flex-1 min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl text-xs font-semibold text-white transition-transform active:scale-98 cursor-pointer"
                      style={{ backgroundColor: orpColor }}
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>{pct > 0 && pct < 100 ? 'Resume Reading' : 'Read Now'}</span>
                    </button>

                    {/* Cloud storage toggle button */}
                    {doc.storedInCloud ? (
                      onRemoveDocFromCloud && (
                        <button
                          type="button"
                          onClick={() => onRemoveDocFromCloud(doc.id)}
                          className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-2xl text-xs font-medium border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 hover:bg-neutral-800/80 transition-colors text-neutral-400 hover:text-amber-400 cursor-pointer"
                          title="Remove from Firebase Cloud to free up quota, keeping your local copy"
                          aria-label={`Unsync ${doc.title} from cloud`}
                        >
                          <CloudOff className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Unsync</span>
                        </button>
                      )
                    ) : (
                      onSaveDocToCloud && (
                        <button
                          type="button"
                          onClick={() => onSaveDocToCloud(doc)}
                          className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-2xl text-xs font-medium border border-sky-500/30 backdrop-blur-md bg-sky-500/10 hover:bg-sky-500/20 transition-colors text-sky-400 cursor-pointer"
                          title="Save to Firebase Cloud for cross-device sync (50MB quota)"
                          aria-label={`Save ${doc.title} to cloud`}
                        >
                          <CloudUpload className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">To Cloud</span>
                        </button>
                      )
                    )}

                    {pct > 0 && (
                      <button
                        type="button"
                        onClick={() => onSelectDocument(doc, 0)}
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1 py-2.5 px-3.5 rounded-2xl text-xs font-medium border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 transition-colors active:scale-95 cursor-pointer"
                        style={{
                          color: palette.textMuted,
                        }}
                        title="Start from word 1"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Restart</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* iOS Bottom Sheet / Inset Grouped Card for Recent Sessions & Saved Checkpoints */}
      <div
        className="p-5 rounded-3xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 space-y-4 shadow-xl"
        data-testid="library-sessions-sheet"
      >
        <div className="w-10 h-1 bg-neutral-600 rounded-full mx-auto my-2" />
        <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3">
          <div>
            <h2 className="text-sm font-bold tracking-tight">Recent Reading Sessions &amp; Telemetry</h2>
            <p className="text-xs" style={{ color: palette.textMuted }}>
              Tap a session card to inspect detailed telemetry in the bottom sheet
            </p>
          </div>
          <span className="text-xs font-mono" style={{ color: palette.textMuted }}>
            {recentSessions.length} session(s)
          </span>
        </div>

        {recentSessions.length === 0 ? (
          <div className="py-4 text-center text-xs" style={{ color: palette.textMuted }}>
            Complete a reading session to see your recent speed &amp; comprehension logs here.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {recentSessions.slice(0, 6).map((session) => (
              <button
                key={session.sessionId}
                type="button"
                onClick={() => setActiveSheetSession(session)}
                className="min-h-[44px] min-w-[44px] w-full text-left p-3.5 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 text-xs space-y-1.5 transition-all hover:border-neutral-700 active:scale-98"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold tracking-tight truncate">
                    {session.documentTitle || 'Reading Session'}
                  </span>
                  <ChevronRight className="w-4 h-4 shrink-0 opacity-50" />
                </div>
                <div
                  className="flex items-center justify-between font-mono text-[11px]"
                  style={{ color: palette.textMuted }}
                >
                  <span>{session.wordsRead} words</span>
                  <span style={{ color: orpColor }}>
                    {Math.round(session.effectiveWPM)} eff. WPM
                  </span>
                  <span>{session.comprehensionStabilityScore}% focus</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Native iOS Slide-Up Detail Sheet for Selected Session */}
      {activeSheetSession && (
        <div
          className="fixed inset-0 z-50 flex flex-col justify-end bg-black/60 backdrop-blur-sm"
          onClick={() => setActiveSheetSession(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Session Telemetry Details"
        >
          <div
            className="w-full max-w-lg mx-auto backdrop-blur-md bg-neutral-900/80 rounded-t-3xl border-t border-neutral-800/60 p-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-neutral-600 rounded-full mx-auto my-2" />
            <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3">
              <div>
                <span className="text-[11px] uppercase tracking-wider font-semibold" style={{ color: orpColor }}>
                  Session Telemetry Sheet
                </span>
                <h3 className="text-base font-bold tracking-tight">
                  {activeSheetSession.documentTitle || 'Reading Session'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveSheetSession(null)}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full border border-neutral-800/60 bg-neutral-800/50"
                aria-label="Close session sheet"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-2xl border border-neutral-800/60 bg-neutral-900/60">
                <div className="opacity-60">Effective WPM</div>
                <div className="text-lg font-bold font-mono mt-0.5" style={{ color: orpColor }}>
                  {Math.round(activeSheetSession.effectiveWPM)} WPM
                </div>
              </div>
              <div className="p-3.5 rounded-2xl border border-neutral-800/60 bg-neutral-900/60">
                <div className="opacity-60">Stability Score</div>
                <div className="text-lg font-bold font-mono mt-0.5 text-emerald-400">
                  {activeSheetSession.comprehensionStabilityScore}%
                </div>
              </div>
              <div className="p-3.5 rounded-2xl border border-neutral-800/60 bg-neutral-900/60">
                <div className="opacity-60">Words Read</div>
                <div className="text-base font-bold font-mono mt-0.5">
                  {activeSheetSession.wordsRead.toLocaleString()} words
                </div>
              </div>
              <div className="p-3.5 rounded-2xl border border-neutral-800/60 bg-neutral-900/60">
                <div className="opacity-60">Peak Velocity</div>
                <div className="text-base font-bold font-mono mt-0.5">
                  {Math.round(activeSheetSession.peakWPM)} WPM
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default LibraryDashboard;
