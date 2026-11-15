import React, { useCallback, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  Cloud,
  CloudUpload,
  FileText,
  FileUp,
  Loader2,
  Play,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import {
  DocumentSourceType,
  HeadingAsteriskPlacement,
  IngestedDocument,
  IngestionState,
} from '../types/rsvp';
import { convertTextWithSymbols } from '../conversions/textConverter';
import { createDocumentFromPaste, parseUploadedFile } from './fileParsers';
import { countWords } from './textSanitizer';

export interface FileDropzoneCardProps {
  onDocumentIngested?: (doc: IngestedDocument) => void;
  onDocumentReady?: (doc: IngestedDocument) => void;
  onUploadComplete?: (doc: IngestedDocument) => void;
  onError?: (message: string) => void;
  className?: string;
  compact?: boolean;
  isLoggedIn?: boolean;
  cloudStorageFormatted?: string;
  onRequireLogin?: () => void;
}

export const FileDropzoneCard: React.FC<FileDropzoneCardProps> = ({
  onDocumentIngested,
  onDocumentReady,
  onUploadComplete,
  onError,
  className = '',
  compact = false,
  isLoggedIn = false,
  cloudStorageFormatted,
  onRequireLogin,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [ingestionState, setIngestionState] = useState<IngestionState>('IDLE');
  const [progressPercent, setProgressPercent] = useState<number>(0);
  const [statusText, setStatusText] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastUploadedTitle, setLastUploadedTitle] = useState<string | null>(null);
  const [saveToCloud, setSaveToCloud] = useState<boolean>(true);

  const notifySuccess = useCallback(
    (doc: IngestedDocument) => {
      onDocumentIngested?.(doc);
      onDocumentReady?.(doc);
      onUploadComplete?.(doc);
    },
    [onDocumentIngested, onDocumentReady, onUploadComplete]
  );

  const handleFile = useCallback(
    async (file: File) => {
      setErrorMessage(null);
      setIngestionState('PARSING');
      setProgressPercent(5);
      setStatusText(`Loading "${file.name}"...`);

      try {
        const doc = await parseUploadedFile(file, (percent, status) => {
          setProgressPercent(percent);
          setStatusText(status);
        });
        doc.storedInCloud = saveToCloud && isLoggedIn;
        setIngestionState('READY');
        setProgressPercent(100);
        setLastUploadedTitle(`${doc.title} (${doc.wordCount.toLocaleString()} words)`);
        setStatusText('Ready to read!');
        notifySuccess(doc);
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to parse the selected file. Please verify the file is not corrupted.';
        setIngestionState('ERROR');
        setErrorMessage(msg);
        setStatusText('');
        onError?.(msg);
      }
    },
    [notifySuccess, onError]
  );

  const onInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await handleFile(file);
    }
    e.target.value = '';
  };

  const onDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) {
      setIsDragging(true);
    }
  };

  const onDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const onDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await handleFile(file);
    }
  };

  return (
    <div className={`w-full ${className}`} data-testid="file-dropzone-card">
      <div
        role="button"
        tabIndex={0}
        onClick={() => {
          if (ingestionState !== 'PARSING') {
            fileInputRef.current?.click();
          }
        }}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && ingestionState !== 'PARSING') {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        className={`relative rounded-3xl border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 transition-all cursor-pointer select-none min-h-[44px] min-w-[44px] shadow-lg ${
          compact ? 'p-4' : 'p-6 sm:p-8'
        }`}
        style={{
          borderColor: isDragging
            ? 'var(--orp-accent, #FF3B30)'
            : ingestionState === 'ERROR'
              ? '#EF4444'
              : undefined,
          backgroundColor: isDragging ? 'rgba(255, 59, 48, 0.10)' : undefined,
          color: 'var(--text-primary, #E5E5E5)',
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".txt,.md,.markdown,.pdf,.epub,text/plain,text/markdown,application/pdf,application/epub+zip"
          onChange={onInputChange}
          className="hidden"
          data-testid="file-dropzone-input"
        />

        <div className="flex flex-col items-center justify-center text-center space-y-3">
          {ingestionState === 'PARSING' ? (
            <>
              <Loader2
                className="w-8 h-8 animate-spin"
                style={{ color: 'var(--orp-accent, #FF3B30)' }}
              />
              <div className="space-y-1.5 w-full max-w-md">
                <p className="text-sm font-medium">{statusText || 'Parsing document...'}</p>
                <div className="w-full h-2 rounded-full overflow-hidden bg-neutral-800/80 border border-neutral-800/60">
                  <div
                    className="h-full transition-all duration-200 rounded-full"
                    style={{
                      width: `${Math.max(5, Math.min(100, progressPercent))}%`,
                      backgroundColor: 'var(--orp-accent, #FF3B30)',
                    }}
                  />
                </div>
                <p
                  className="text-xs font-mono"
                  style={{ color: 'var(--text-muted, #9CA3AF)' }}
                >
                  {progressPercent}%
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="w-12 h-12 rounded-2xl flex items-center justify-center bg-neutral-800/80 border border-neutral-800/60 shadow-inner">
                <FileUp
                  className="w-5 h-5"
                  style={{ color: 'var(--orp-accent, #FF3B30)' }}
                />
              </div>

              <div className="space-y-1">
                <p className="text-sm font-semibold tracking-tight">
                  Drop a book or article here, or{' '}
                  <span
                    className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-2 underline font-semibold"
                    style={{ color: 'var(--orp-accent, #FF3B30)' }}
                  >
                    browse files
                  </span>
                </p>
                <p
                  className="text-xs"
                  style={{ color: 'var(--text-muted, #9CA3AF)' }}
                >
                  Supports <strong>.PDF</strong>, <strong>.EPUB</strong>,{' '}
                  <strong>.MD</strong>, and <strong>.TXT</strong> — 100% client-side privacy
                </p>
              </div>

              {ingestionState === 'READY' && lastUploadedTitle && (
                <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Loaded: {lastUploadedTitle}</span>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Cloud Storage cross-device sync option (50MB limit) */}
      <div
        className="mt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-3 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 text-xs shadow-md"
        data-testid="cloud-sync-option-row"
      >
        <label className="flex items-center gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={saveToCloud}
            onChange={(e) => setSaveToCloud(e.target.checked)}
            className="w-4 h-4 rounded text-red-500 focus:ring-0 cursor-pointer accent-[#FF3B30]"
            data-testid="cloud-sync-checkbox"
          />
          <Cloud className="w-4 h-4 text-sky-400 shrink-0" />
          <span className="font-semibold text-neutral-200">
            Save to Firebase Cloud across devices (50 MB limit)
          </span>
        </label>

        <div className="flex items-center gap-2 text-[11px] text-neutral-400 pl-6 sm:pl-0">
          {isLoggedIn ? (
            <span className="font-mono text-emerald-400">
              {cloudStorageFormatted ? `Cloud: ${cloudStorageFormatted}` : 'Cloud ready (50 MB)'}
            </span>
          ) : (
            <button
              type="button"
              onClick={onRequireLogin}
              className="text-sky-400 underline hover:text-sky-300 font-medium cursor-pointer"
            >
              Sign in for cross-device sync
            </button>
          )}
        </div>
      </div>
      <p className="mt-1.5 text-[11px] text-neutral-500 px-1">
        * PDFs automatically discard images and convert text to Markdown (.md) for fast cross-device reading.
      </p>

      {errorMessage && (
        <div
          role="alert"
          className="mt-3 p-3.5 rounded-2xl border border-red-500/40 backdrop-blur-md bg-neutral-900/80 text-red-300 flex items-center justify-between gap-3 text-xs"
          data-testid="ingestion-error-alert"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold block text-red-200">Upload Error</span>
              <span>{errorMessage}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setErrorMessage(null);
              setIngestionState('IDLE');
            }}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-xl hover:bg-red-500/20 text-red-300 transition-colors"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};

export interface QuickPasteButtonProps {
  onDocumentIngested?: (doc: IngestedDocument) => void;
  onDocumentReady?: (doc: IngestedDocument) => void;
  onOpenRawModalFallback?: () => void;
  onError?: (message: string) => void;
  className?: string;
  label?: string;
  isLoggedIn?: boolean;
  saveToCloudDefault?: boolean;
}

export const QuickPasteButton: React.FC<QuickPasteButtonProps> = ({
  onDocumentIngested,
  onDocumentReady,
  onOpenRawModalFallback,
  onError,
  className = '',
  label = 'Quick Paste Clipboard',
  isLoggedIn = false,
  saveToCloudDefault = true,
}) => {
  const [isReadingClipboard, setIsReadingClipboard] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleQuickPaste = async () => {
    setIsReadingClipboard(true);
    setFeedback(null);

    try {
      let clipboardText = '';
      if (
        typeof navigator !== 'undefined' &&
        navigator.clipboard &&
        typeof navigator.clipboard.readText === 'function'
      ) {
        try {
          clipboardText = await navigator.clipboard.readText();
        } catch {
          clipboardText = '';
        }
      }

      if (!clipboardText || !clipboardText.trim()) {
        if (onOpenRawModalFallback) {
          onOpenRawModalFallback();
          return;
        }
        if (typeof window !== 'undefined' && typeof window.prompt === 'function') {
          const prompted = window.prompt('Paste your text below to begin RSVP reading:');
          if (prompted && prompted.trim()) {
            clipboardText = prompted;
          }
        }
      }

      if (!clipboardText || !clipboardText.trim()) {
        const msg = 'Clipboard is empty or permission was denied.';
        setFeedback(msg);
        onError?.(msg);
        return;
      }

      const doc = createDocumentFromPaste(clipboardText, undefined, 'paste');
      doc.storedInCloud = saveToCloudDefault && isLoggedIn;
      onDocumentIngested?.(doc);
      onDocumentReady?.(doc);
      setFeedback(`Loaded ${doc.wordCount} words`);
      setTimeout(() => setFeedback(null), 2500);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not paste text from clipboard.';
      setFeedback(msg);
      onError?.(msg);
    } finally {
      setIsReadingClipboard(false);
    }
  };

  return (
    <div className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={handleQuickPaste}
        disabled={isReadingClipboard}
        className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-medium backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 transition-all hover:bg-neutral-800/80 active:scale-95 ${className}`}
        style={{
          color: 'var(--text-primary, #E5E5E5)',
        }}
        data-testid="quick-paste-button"
      >
        {isReadingClipboard ? (
          <Loader2
            className="w-4 h-4 animate-spin"
            style={{ color: 'var(--orp-accent, #FF3B30)' }}
          />
        ) : (
          <ClipboardPaste
            className="w-4 h-4"
            style={{ color: 'var(--orp-accent, #FF3B30)' }}
          />
        )}
        <span>{label}</span>
      </button>
      {feedback && (
        <span
          className="text-xs"
          style={{ color: 'var(--text-muted, #9CA3AF)' }}
        >
          {feedback}
        </span>
      )}
    </div>
  );
};

export interface RawTextModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDocumentIngested?: (doc: IngestedDocument) => void;
  onDocumentReady?: (doc: IngestedDocument) => void;
  onSubmit?: (doc: IngestedDocument) => void;
  initialTitle?: string;
  initialText?: string;
  targetWpm?: number;
  headingAsteriskPlacement?: HeadingAsteriskPlacement;
  longSentenceWordThreshold?: number;
  isLoggedIn?: boolean;
  cloudStorageFormatted?: string;
  onRequireLogin?: () => void;
}

export const RawTextModal: React.FC<RawTextModalProps> = ({
  isOpen,
  onClose,
  onDocumentIngested,
  onDocumentReady,
  onSubmit,
  initialTitle = '',
  initialText = '',
  targetWpm = 350,
  headingAsteriskPlacement = 'prefix',
  longSentenceWordThreshold = 18,
  isLoggedIn = false,
  cloudStorageFormatted,
  onRequireLogin,
}) => {
  const [title, setTitle] = useState(initialTitle);
  const [rawText, setRawText] = useState(initialText);
  const [sourceFormat, setSourceFormat] = useState<DocumentSourceType>('paste');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [conversionNote, setConversionNote] = useState<string | null>(null);
  const [saveToCloud, setSaveToCloud] = useState<boolean>(true);

  if (!isOpen) return null;

  const liveWordCount = countWords(rawText);
  const estimatedMinutes =
    liveWordCount > 0 ? Math.max(1, Math.ceil(liveWordCount / Math.max(50, targetWpm))) : 0;

  const handleConvertInsideModal = () => {
    if (!rawText.trim()) {
      setErrorMsg('Enter some text first to apply conversions.');
      return;
    }
    const result = convertTextWithSymbols(rawText, {
      addHeadingAsterisk: true,
      headingAsteriskPlacement,
      addLongSentenceComma: true,
      longSentenceWordThreshold,
    });
    setRawText(result.convertedText);
    if (sourceFormat === 'md') {
      setSourceFormat('paste');
    }
    setErrorMsg(null);
    setConversionNote(
      `Converted: ${result.headingsConverted} heading(s) marked with *, ${result.longSentencesConverted} long sentence(s) marked with .,`
    );
  };

  const handleStartReading = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    try {
      const doc = createDocumentFromPaste(
        rawText,
        title.trim() ? title.trim() : undefined,
        sourceFormat
      );
      doc.storedInCloud = saveToCloud && isLoggedIn;
      onDocumentIngested?.(doc);
      onDocumentReady?.(doc);
      onSubmit?.(doc);
      setTitle('');
      setRawText('');
      setConversionNote(null);
      onClose();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Please enter some readable text before starting.'
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-end bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="raw-text-modal-title"
      data-testid="raw-text-modal"
    >
      <div
        className="w-full max-w-2xl mx-auto rounded-t-3xl border-t border-x border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh] pb-[env(safe-area-inset-bottom)]"
        style={{
          color: 'var(--text-primary, #E5E5E5)',
        }}
      >
        {/* Mandatory iOS Drag Handle Pill */}
        <div className="w-10 h-1 bg-neutral-600 rounded-full mx-auto my-2" />

        {/* Sheet Header */}
        <div className="px-6 py-3.5 border-b border-neutral-800/60 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-neutral-800/80 border border-neutral-800/60 flex items-center justify-center shrink-0">
              <FileText
                className="w-4 h-4"
                style={{ color: 'var(--orp-accent, #FF3B30)' }}
              />
            </div>
            <h2 id="raw-text-modal-title" className="text-base font-bold tracking-tight">
              Paste or Edit Text for Speed Reading
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full bg-neutral-800/70 hover:bg-neutral-700/80 border border-neutral-800/60 opacity-80 hover:opacity-100 transition-all"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form
          onSubmit={handleStartReading}
          className="p-6 space-y-4 overflow-y-auto overscroll-contain touch-pan-y flex-1 min-h-0"
          data-scrollable="true"
          onTouchStart={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-2xl border border-neutral-800/60 bg-neutral-950/40">
            <div className="sm:col-span-2 space-y-1.5">
              <label
                htmlFor="rsvp-custom-title"
                className="block text-xs font-medium"
                style={{ color: 'var(--text-muted, #9CA3AF)' }}
              >
                Document Title (optional — inferred automatically if blank)
              </label>
              <input
                id="rsvp-custom-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Q3 Research Paper or Chapter 4 Notes"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl border border-neutral-800/60 bg-neutral-900/90 text-sm focus:outline-none select-text"
                style={{
                  color: 'var(--text-primary, #E5E5E5)',
                }}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="rsvp-source-format"
                className="block text-xs font-medium"
                style={{ color: 'var(--text-muted, #9CA3AF)' }}
              >
                Formatting Mode
              </label>
              <select
                id="rsvp-source-format"
                value={sourceFormat}
                onChange={(e) => setSourceFormat(e.target.value as DocumentSourceType)}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-2xl border border-neutral-800/60 bg-neutral-900/90 text-sm focus:outline-none"
                style={{
                  color: 'var(--text-primary, #E5E5E5)',
                }}
              >
                <option value="paste">Plain Text / Article</option>
                <option value="md">Markdown (Strip Syntax)</option>
              </select>
            </div>
          </div>

          <div className="space-y-2 p-4 rounded-2xl border border-neutral-800/60 bg-neutral-950/40">
            <div className="flex items-center justify-between">
              <label
                htmlFor="rsvp-raw-textarea"
                className="block text-xs font-medium"
                style={{ color: 'var(--text-muted, #9CA3AF)' }}
              >
                Reading Content
              </label>
              <span
                className="text-xs font-mono"
                style={{ color: 'var(--text-muted, #9CA3AF)' }}
              >
                {liveWordCount.toLocaleString()} words
                {liveWordCount > 0 ? ` • ~${estimatedMinutes} min at ${targetWpm} WPM` : ''}
              </span>
            </div>

            <textarea
              id="rsvp-raw-textarea"
              rows={9}
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                if (errorMsg) setErrorMsg(null);
                if (conversionNote) setConversionNote(null);
              }}
              placeholder="Paste any article, essay, book chapter, or Markdown notes here..."
              className="w-full p-3.5 rounded-2xl border border-neutral-800/60 bg-neutral-900/90 text-sm leading-relaxed font-sans resize-y focus:outline-none overscroll-contain touch-pan-y select-text"
              style={{
                color: 'var(--text-primary, #E5E5E5)',
              }}
              data-scrollable="true"
              onTouchStart={(e) => e.stopPropagation()}
              onTouchMove={(e) => e.stopPropagation()}
              data-testid="raw-text-textarea"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={handleConvertInsideModal}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-medium backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 hover:bg-neutral-800/80 active:scale-95 transition-all"
                style={{
                  color: 'var(--text-primary, #E5E5E5)',
                }}
                data-testid="raw-text-convert-btn"
              >
                <Wand2
                  className="w-4 h-4"
                  style={{ color: 'var(--orp-accent, #FF3B30)' }}
                />
                Convert Text (* Headings &amp; ., Long Sentences)
              </button>
              {conversionNote && (
                <span
                  className="text-xs"
                  style={{ color: 'var(--orp-accent, #FF3B30)' }}
                >
                  {conversionNote}
                </span>
              )}
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="p-3.5 rounded-2xl border border-red-500/40 bg-red-500/10 text-red-300 text-xs flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Cloud Storage cross-device sync option */}
          <div
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-3 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 text-xs shadow-md"
            data-testid="rawtext-cloud-sync-row"
          >
            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={saveToCloud}
                onChange={(e) => setSaveToCloud(e.target.checked)}
                className="w-4 h-4 rounded text-red-500 focus:ring-0 cursor-pointer accent-[#FF3B30]"
                data-testid="rawtext-cloud-sync-checkbox"
              />
              <Cloud className="w-4 h-4 text-sky-400 shrink-0" />
              <span className="font-semibold text-neutral-200">
                Save to Firebase Cloud across devices (50 MB limit)
              </span>
            </label>

            <div className="flex items-center gap-2 text-[11px] text-neutral-400 pl-6 sm:pl-0 font-mono">
              {isLoggedIn ? (
                <span className="text-emerald-400">
                  {cloudStorageFormatted ? `Cloud: ${cloudStorageFormatted}` : 'Cloud ready (50 MB)'}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onRequireLogin}
                  className="text-sky-400 underline hover:text-sky-300 font-sans cursor-pointer"
                >
                  Sign in for cross-device sync
                </button>
              )}
            </div>
          </div>

          {/* Footer Buttons */}
          <div className="pt-3 border-t border-neutral-800/60 flex items-center justify-between gap-3">
            <span
              className="text-xs hidden sm:inline-flex items-center gap-1.5"
              style={{ color: 'var(--text-muted, #9CA3AF)' }}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Line-break hyphens &amp; smart quotes are normalized automatically
            </span>

            <div className="flex items-center gap-2.5 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-medium backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 hover:bg-neutral-800/80 active:scale-95 transition-all"
                style={{
                  color: 'var(--text-primary, #E5E5E5)',
                }}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-2xl text-xs sm:text-sm font-semibold text-white shadow-lg transition-transform active:scale-95"
                style={{ backgroundColor: 'var(--orp-accent, #FF3B30)' }}
                data-testid="raw-text-submit"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Start Reading Now
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
