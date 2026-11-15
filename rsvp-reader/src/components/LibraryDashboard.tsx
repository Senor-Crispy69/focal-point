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
  Clock,
  Download,
  FileText,
  FolderOpen,
  Play,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';

export interface LibraryDashboardProps {
  documents: IngestedDocument[];
  activeDocumentId: string | null;
  progressMap: Record<string, ReadingProgress>;
  bookmarks: Bookmark[];
  recentSessions?: ReadingSessionLog[];
  settings: RSVPSettings;
  onSelectDocument: (doc: IngestedDocument, startWordIndex?: number) => void;
  onDeleteDocument: (docId: string) => void;
  onRemoveBookmark: (bookmarkId: string) => void;
  onOpenUploadModal?: () => void;
  onOpenRawTextModal?: () => void;
  onQuickPaste?: () => void;
  onExportBackup: () => Promise<void> | void;
  onImportBackup: (jsonString: string) => Promise<void> | void;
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
  onSelectDocument,
  onDeleteDocument,
  onRemoveBookmark,
  onOpenRawTextModal,
  onQuickPaste,
  onExportBackup,
  onImportBackup,
  ingestionSlot,
}) => {
  const palette = THEME_PALETTES[settings.activeTheme] ?? THEME_PALETTES['oled-dark'];
  const orpColor = settings.orpAccentColor || palette.orpAccent;
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const [filterTab, setFilterTab] = useState<'all' | 'samples' | 'bookmarks'>('all');
  const [backupMessage, setBackupMessage] = useState<string | null>(null);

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
      className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 max-w-6xl w-full mx-auto space-y-8"
      data-testid="library-dashboard"
    >
      {/* Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Document Library</h1>
          <p className="text-sm mt-1" style={{ color: palette.textMuted }}>
            Upload books, paste articles, or resume from your saved reading checkpoints.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onQuickPaste && (
            <button
              type="button"
              onClick={onQuickPaste}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors"
              style={{
                borderColor: palette.borderColor,
                backgroundColor: palette.bgElevated,
                color: palette.textPrimary,
              }}
            >
              <Sparkles className="w-3.5 h-3.5" style={{ color: orpColor }} />
              Quick Paste
            </button>
          )}

          {onOpenRawTextModal && (
            <button
              type="button"
              onClick={onOpenRawTextModal}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors"
              style={{
                borderColor: palette.borderColor,
                backgroundColor: palette.bgElevated,
                color: palette.textPrimary,
              }}
            >
              <FileText className="w-3.5 h-3.5" />
              Paste / Edit Text
            </button>
          )}

          <button
            type="button"
            onClick={() => onExportBackup()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors"
            style={{
              borderColor: palette.borderColor,
              backgroundColor: palette.bgElevated,
              color: palette.textPrimary,
            }}
            title="Export documents, progress, bookmarks & settings as JSON"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON
          </button>

          <button
            type="button"
            onClick={() => backupInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors"
            style={{
              borderColor: palette.borderColor,
              backgroundColor: palette.bgElevated,
              color: palette.textPrimary,
            }}
            title="Restore library backup from JSON file"
          >
            <Upload className="w-3.5 h-3.5" />
            Import JSON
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

      {backupMessage && (
        <div
          className="px-4 py-2.5 rounded-lg text-xs font-medium border"
          style={{
            borderColor: orpColor,
            backgroundColor: `${orpColor}15`,
            color: palette.textPrimary,
          }}
        >
          {backupMessage}
        </div>
      )}

      {/* Optional Embedded Ingestion Dropzone Slot */}
      {ingestionSlot && <div>{ingestionSlot}</div>}

      {/* Filter Tabs */}
      <div
        className="flex items-center gap-2 border-b pb-3"
        style={{ borderColor: palette.borderColor }}
      >
        <button
          type="button"
          onClick={() => setFilterTab('all')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors"
          style={{
            backgroundColor: filterTab === 'all' ? orpColor : palette.bgElevated,
            color: filterTab === 'all' ? '#FFFFFF' : palette.textPrimary,
          }}
        >
          <FolderOpen className="w-3.5 h-3.5" />
          All Documents ({documents.length})
        </button>

        <button
          type="button"
          onClick={() => setFilterTab('samples')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors"
          style={{
            backgroundColor: filterTab === 'samples' ? orpColor : palette.bgElevated,
            color: filterTab === 'samples' ? '#FFFFFF' : palette.textPrimary,
          }}
        >
          <BookOpen className="w-3.5 h-3.5" />
          Sample Texts ({documents.filter((d) => d.sourceType === 'sample').length})
        </button>

        <button
          type="button"
          onClick={() => setFilterTab('bookmarks')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors"
          style={{
            backgroundColor: filterTab === 'bookmarks' ? orpColor : palette.bgElevated,
            color: filterTab === 'bookmarks' ? '#FFFFFF' : palette.textPrimary,
          }}
        >
          <BookMarked className="w-3.5 h-3.5" />
          Bookmarks ({bookmarks.length})
        </button>
      </div>

      {/* Bookmarks View */}
      {filterTab === 'bookmarks' ? (
        <div className="space-y-3">
          {bookmarks.length === 0 ? (
            <div
              className="p-8 rounded-xl border text-center text-sm"
              style={{
                borderColor: palette.borderColor,
                backgroundColor: palette.bgSurface,
                color: palette.textMuted,
              }}
            >
              No bookmarks saved yet. Press <strong>B</strong> while reading to save a checkpoint.
            </div>
          ) : (
            bookmarks.map((bm) => {
              const doc = documents.find((d) => d.id === bm.documentId);
              return (
                <div
                  key={bm.id}
                  className="p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  style={{
                    borderColor: palette.borderColor,
                    backgroundColor: palette.bgSurface,
                  }}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold" style={{ color: orpColor }}>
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
                      className="text-sm italic line-clamp-2"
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

                  <div className="flex items-center gap-2 self-end sm:self-center">
                    {doc && (
                      <button
                        type="button"
                        onClick={() => onSelectDocument(doc, bm.wordIndex)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white"
                        style={{ backgroundColor: orpColor }}
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        Jump Here
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onRemoveBookmark(bm.id)}
                      className="p-1.5 rounded-lg border transition-colors hover:opacity-80"
                      style={{
                        borderColor: palette.borderColor,
                        color: palette.textMuted,
                      }}
                      title="Delete bookmark"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        /* Documents Grid */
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
                className="p-5 rounded-xl border flex flex-col justify-between gap-4 transition-all"
                style={{
                  backgroundColor: palette.bgSurface,
                  borderColor: isActive ? orpColor : palette.borderColor,
                  boxShadow: isActive ? `0 0 0 1px ${orpColor}` : undefined,
                }}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold uppercase tracking-wider"
                      style={{
                        backgroundColor: palette.bgElevated,
                        color: orpColor,
                      }}
                    >
                      {SOURCE_BADGE_LABELS[doc.sourceType] ?? doc.sourceType}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {prog?.completedStatus && (
                        <span
                          className="inline-flex items-center gap-1 text-xs font-medium text-emerald-500"
                          title="Completed"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteDocument(doc.id)}
                        className="p-1 rounded hover:opacity-100 opacity-60 transition-opacity"
                        style={{ color: palette.textMuted }}
                        title="Delete document"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <h3 className="font-semibold text-base line-clamp-2 leading-snug">
                    {doc.title}
                  </h3>

                  <p
                    className="text-xs line-clamp-2 leading-relaxed"
                    style={{ color: palette.textMuted }}
                  >
                    {doc.rawText.slice(0, 140)}...
                  </p>
                </div>

                <div className="space-y-3 pt-2">
                  {/* Metadata stats */}
                  <div
                    className="flex items-center justify-between text-xs font-mono"
                    style={{ color: palette.textMuted }}
                  >
                    <span>{doc.wordCount.toLocaleString()} words</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />~{estMinutes}m at {settings.defaultWPM} WPM
                    </span>
                  </div>

                  {/* Progress bar */}
                  <div className="space-y-1">
                    <div
                      className="w-full h-1.5 rounded-full overflow-hidden"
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

                  {/* Action button */}
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onSelectDocument(doc, currentWord)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold text-white transition-transform active:scale-98"
                      style={{ backgroundColor: orpColor }}
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      {pct > 0 && pct < 100 ? 'Resume Reading' : 'Read Now'}
                    </button>

                    {pct > 0 && (
                      <button
                        type="button"
                        onClick={() => onSelectDocument(doc, 0)}
                        className="py-2 px-2.5 rounded-lg text-xs border transition-colors"
                        style={{
                          borderColor: palette.borderColor,
                          backgroundColor: palette.bgElevated,
                          color: palette.textMuted,
                        }}
                        title="Start from word 1"
                      >
                        Restart
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Recent Sessions Mini-Table */}
      {recentSessions.length > 0 && filterTab !== 'bookmarks' && (
        <div
          className="p-5 rounded-xl border space-y-3"
          style={{
            backgroundColor: palette.bgSurface,
            borderColor: palette.borderColor,
          }}
        >
          <h2 className="text-sm font-semibold">Recent Reading Sessions</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {recentSessions.slice(0, 6).map((session) => (
              <div
                key={session.sessionId}
                className="p-3 rounded-lg border text-xs space-y-1"
                style={{
                  backgroundColor: palette.bgElevated,
                  borderColor: palette.borderColor,
                }}
              >
                <div className="font-medium truncate">
                  {session.documentTitle || 'Reading Session'}
                </div>
                <div
                  className="flex items-center justify-between font-mono"
                  style={{ color: palette.textMuted }}
                >
                  <span>{session.wordsRead} words</span>
                  <span style={{ color: orpColor }}>
                    {Math.round(session.effectiveWPM)} eff. WPM
                  </span>
                  <span>{session.comprehensionStabilityScore}% focus</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default LibraryDashboard;
