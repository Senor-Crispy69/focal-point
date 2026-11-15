import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Eraser,
  FileCheck2,
  Play,
  RotateCcw,
  Sliders,
  Sparkles,
  Wand2,
} from 'lucide-react';
import {
  HeadingAsteriskPlacement,
  IngestedDocument,
  RSVPSettings,
} from '../types/rsvp';
import { THEME_PALETTES } from '../components/ThemeProvider';
import {
  convertTextWithSymbols,
  stripConversionSymbols,
} from './textConverter';

export interface TextConversionsViewProps {
  documents: IngestedDocument[];
  activeDocumentId: string | null;
  settings: RSVPSettings;
  onUpdateSettings: (partial: Partial<RSVPSettings>) => void;
  onApplyToDocument: (
    documentId: string,
    convertedText: string
  ) => Promise<void> | void;
  onSaveAsNewDocument: (
    title: string,
    convertedText: string
  ) => Promise<void> | void;
  onBatchConvertDocuments: (
    mode: 'convert' | 'strip',
    options: {
      addHeadingAsterisk: boolean;
      headingAsteriskPlacement: HeadingAsteriskPlacement;
      addLongSentenceComma: boolean;
      longSentenceWordThreshold: number;
    }
  ) => Promise<number>;
}

const DEMO_CONVERSION_SAMPLE = `Chapter 1: Why Pacing Symbols Help

When you read dense material at high speed through a fixed focal point, your brain benefits enormously from subtle visual cues that mark structural transitions and lengthy grammatical clauses before the next thought arrives.

Short sentences stay brisk.

Chapter 2: Navigating Complex Ideas

Long technical explanations often combine nested prepositional phrases, qualifying clauses, and unfamiliar terminology that require an extra fraction of a second for working memory to integrate cleanly before moving onward.`;

export const TextConversionsView: React.FC<TextConversionsViewProps> = ({
  documents,
  activeDocumentId,
  settings,
  onUpdateSettings,
  onApplyToDocument,
  onSaveAsNewDocument,
  onBatchConvertDocuments,
}) => {
  const palette =
    THEME_PALETTES[settings.activeTheme] ?? THEME_PALETTES['oled-dark'];
  const orpColor = settings.orpAccentColor || palette.orpAccent;

  const [selectedDocId, setSelectedDocId] = useState<string>(
    activeDocumentId ?? documents[0]?.id ?? '__custom__'
  );
  const [sourceText, setSourceText] = useState<string>(() => {
    const initialDoc =
      documents.find((d) => d.id === activeDocumentId) ?? documents[0];
    return initialDoc?.rawText ?? DEMO_CONVERSION_SAMPLE;
  });
  const [newDocTitle, setNewDocTitle] = useState<string>('');
  const [addHeadingAsterisk, setAddHeadingAsterisk] = useState<boolean>(true);
  const [addLongSentenceComma, setAddLongSentenceComma] =
    useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isApplying, setIsApplying] = useState<boolean>(false);

  const selectedDoc = useMemo(
    () => documents.find((d) => d.id === selectedDocId) ?? null,
    [documents, selectedDocId]
  );

  // Keep selectedDocId synced if activeDocumentId changes or selected doc is deleted
  useEffect(() => {
    if (selectedDocId !== '__custom__' && !selectedDoc && documents.length > 0) {
      const fallback =
        documents.find((d) => d.id === activeDocumentId) ?? documents[0];
      setSelectedDocId(fallback.id);
      setSourceText(fallback.rawText);
    }
  }, [activeDocumentId, documents, selectedDoc, selectedDocId]);

  const conversionResult = useMemo(
    () =>
      convertTextWithSymbols(sourceText, {
        addHeadingAsterisk,
        headingAsteriskPlacement: settings.headingAsteriskPlacement,
        addLongSentenceComma,
        longSentenceWordThreshold: settings.longSentenceWordThreshold,
      }),
    [
      sourceText,
      addHeadingAsterisk,
      settings.headingAsteriskPlacement,
      addLongSentenceComma,
      settings.longSentenceWordThreshold,
    ]
  );

  const showToast = (msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => {
      setStatusMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const handleSelectDocumentChange = (docId: string) => {
    setSelectedDocId(docId);
    if (docId === '__custom__') {
      return;
    }
    const found = documents.find((d) => d.id === docId);
    if (found) {
      setSourceText(found.rawText);
      setNewDocTitle(`${found.title} (Converted)`);
    }
  };

  const handleCopyConverted = async () => {
    if (!conversionResult.convertedText) return;
    try {
      await navigator.clipboard?.writeText(conversionResult.convertedText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
      showToast('Converted text copied to clipboard.');
    } catch {
      showToast('Could not access clipboard in this browser.');
    }
  };

  const handleStripFromSource = () => {
    const cleaned = stripConversionSymbols(sourceText);
    setSourceText(cleaned);
    showToast('Stripped conversion symbols (* and .,) from input text.');
  };

  const handleApplyCurrentDoc = async () => {
    if (!selectedDoc || !conversionResult.convertedText.trim()) return;
    setIsApplying(true);
    try {
      await onApplyToDocument(selectedDoc.id, conversionResult.convertedText);
      showToast(`Applied conversion to "${selectedDoc.title}".`);
    } finally {
      setIsApplying(false);
    }
  };

  const handleSaveAsNewDoc = async () => {
    if (!conversionResult.convertedText.trim()) return;
    setIsApplying(true);
    try {
      const title =
        newDocTitle.trim() ||
        (selectedDoc ? `${selectedDoc.title} (Converted)` : 'Converted Text');
      await onSaveAsNewDocument(title, conversionResult.convertedText);
      showToast(`Saved "${title}" to Library.`);
    } finally {
      setIsApplying(false);
    }
  };

  const handleBatchConvert = async (mode: 'convert' | 'strip') => {
    if (documents.length === 0) return;
    setIsApplying(true);
    try {
      const count = await onBatchConvertDocuments(mode, {
        addHeadingAsterisk,
        headingAsteriskPlacement: settings.headingAsteriskPlacement,
        addLongSentenceComma,
        longSentenceWordThreshold: settings.longSentenceWordThreshold,
      });
      if (selectedDoc) {
        const refreshed =
          mode === 'convert'
            ? convertTextWithSymbols(selectedDoc.rawText, {
                addHeadingAsterisk,
                headingAsteriskPlacement: settings.headingAsteriskPlacement,
                addLongSentenceComma,
                longSentenceWordThreshold: settings.longSentenceWordThreshold,
              }).convertedText
            : stripConversionSymbols(selectedDoc.rawText);
        setSourceText(refreshed);
      }
      showToast(
        mode === 'convert'
          ? `Converted ${count} library document(s) with * headings and ., pauses.`
          : `Stripped conversion symbols from ${count} library document(s).`
      );
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div
      className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y px-4 sm:px-6 py-6 max-w-6xl w-full mx-auto space-y-6 pb-[calc(env(safe-area-inset-bottom)+5rem)]"
      data-testid="text-conversions-view"
      data-scrollable="true"
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
    >
      {/* iOS Header Card */}
      <div className="backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg">
        <div>
          <span
            className="text-[11px] font-semibold uppercase tracking-widest block mb-1"
            style={{ color: orpColor }}
          >
            iOS Symbol Pacing Studio
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight flex items-center gap-2.5">
            <Wand2 className="w-6 h-6 shrink-0" style={{ color: orpColor }} />
            <span>Text Conversions &amp; Symbol Pacing</span>
          </h1>
          <p className="text-xs sm:text-sm mt-1" style={{ color: palette.textMuted }}>
            Add an asterisk (<code>*</code>) to headings and an extra comma after
            periods (<code>.,</code>) on long sentences, then tune or disable
            their playback slowdown.
          </p>
        </div>

        {statusMessage && (
          <div
            role="status"
            className="px-4 py-2.5 rounded-2xl text-xs font-medium backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60"
            style={{
              borderColor: orpColor,
              color: palette.textPrimary,
            }}
          >
            {statusMessage}
          </div>
        )}
      </div>

      {/* Top Grid: Symbol Pacing Settings + Conversion Rules (iOS Inset Grouped Cards) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Card 1: Playback Symbol Pacing Settings */}
        <section
          className="p-5 rounded-3xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 space-y-5 shadow-lg"
          data-testid="symbol-pacing-controls"
        >
          <div
            className="flex items-center justify-between border-b border-neutral-800/60 pb-3"
          >
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4" style={{ color: orpColor }} />
              <h2 className="text-sm font-bold tracking-tight uppercase">
                Symbol Pacing Settings
              </h2>
            </div>

            <label className="min-h-[44px] min-w-[44px] inline-flex items-center gap-2 px-3 py-1.5 rounded-2xl border border-neutral-800/60 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={settings.useConversionSymbols}
                onChange={(e) =>
                  onUpdateSettings({ useConversionSymbols: e.target.checked })
                }
                className="h-4 w-4 rounded cursor-pointer"
                style={{ accentColor: orpColor }}
                data-testid="toggle-use-conversion-symbols"
              />
              <span>Use Symbols</span>
            </label>
          </div>

          <p className="text-xs leading-relaxed" style={{ color: palette.textMuted }}>
            When <strong>Use Symbols</strong> is turned off, the reader ignores
            conversion slowdowns and hides injected <code>*</code> / extra{' '}
            <code>,</code> markers during playback.
          </p>

          {/* Asterisk (*) Slowdown Control */}
          <div
            className="p-4 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 space-y-3"
            style={{
              opacity: settings.useConversionSymbols ? 1 : 0.55,
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <label
                  htmlFor="conv-asterisk-toggle"
                  className="text-sm font-semibold tracking-tight block"
                >
                  Asterisk (<code style={{ color: orpColor }}>*</code>) Heading
                  Slowdown
                </label>
                <span className="text-xs" style={{ color: palette.textMuted }}>
                  Slows down on heading tokens containing <code>*</code>
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <span
                  className="text-xs font-mono font-bold px-2.5 py-1 rounded-full border border-neutral-800/60"
                  style={{
                    backgroundColor: palette.bgSurface,
                    color:
                      settings.useConversionSymbols &&
                      settings.asteriskSlowdownEnabled
                        ? orpColor
                        : palette.textMuted,
                  }}
                >
                  {settings.useConversionSymbols &&
                  settings.asteriskSlowdownEnabled
                    ? `${settings.asteriskDelayMultiplier.toFixed(1)}x`
                    : 'Off'}
                </span>
                <input
                  id="conv-asterisk-toggle"
                  type="checkbox"
                  checked={settings.asteriskSlowdownEnabled}
                  disabled={!settings.useConversionSymbols}
                  onChange={(e) =>
                    onUpdateSettings({
                      asteriskSlowdownEnabled: e.target.checked,
                    })
                  }
                  className="h-5 w-5 rounded cursor-pointer disabled:opacity-40"
                  style={{ accentColor: orpColor }}
                  data-testid="toggle-asterisk-slowdown"
                />
              </div>
            </div>

            <div className="flex items-center gap-3">
              <input
                type="range"
                aria-label="Asterisk slowdown multiplier"
                min={1.0}
                max={5.0}
                step={0.1}
                disabled={
                  !settings.useConversionSymbols ||
                  !settings.asteriskSlowdownEnabled
                }
                value={settings.asteriskDelayMultiplier}
                onChange={(e) =>
                  onUpdateSettings({
                    asteriskDelayMultiplier: Number(e.target.value),
                  })
                }
                className="flex-1 min-h-[44px] cursor-pointer disabled:opacity-40"
                style={{ accentColor: orpColor }}
                data-testid="slider-asterisk-multiplier"
              />
              <input
                type="number"
                aria-label="Asterisk multiplier number"
                min={1.0}
                max={5.0}
                step={0.1}
                disabled={
                  !settings.useConversionSymbols ||
                  !settings.asteriskSlowdownEnabled
                }
                value={settings.asteriskDelayMultiplier}
                onChange={(e) =>
                  onUpdateSettings({
                    asteriskDelayMultiplier: Number(e.target.value),
                  })
                }
                className="w-16 min-h-[44px] px-2 py-1 rounded-xl border border-neutral-800/60 text-center text-xs font-mono"
                style={{
                  backgroundColor: palette.bgSurface,
                  color: palette.textPrimary,
                }}
              />
            </div>
            <div
              className="flex justify-between text-[11px]"
              style={{ color: palette.textMuted }}
            >
              <span>1.0x (Off)</span>
              <span>2.0x (Default)</span>
              <span>5.0x (Strong pause)</span>
            </div>
          </div>

          {/* Comma (, and .,) Slowdown Control */}
          <div
            className="p-4 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <label
                  htmlFor="conv-comma-toggle"
                  className="text-sm font-semibold tracking-tight block"
                >
                  Comma (<code style={{ color: orpColor }}>,</code> &amp;{' '}
                  <code style={{ color: orpColor }}>.,</code>) Slowdown
                </label>
                <span className="text-xs" style={{ color: palette.textMuted }}>
                  Adjusts comma dwell &amp; long-sentence extra comma after
                  period
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <span
                  className="text-xs font-mono font-bold px-2.5 py-1 rounded-full border border-neutral-800/60"
                  style={{
                    backgroundColor: palette.bgSurface,
                    color: settings.commaSlowdownEnabled
                      ? orpColor
                      : palette.textMuted,
                  }}
                >
                  {settings.commaSlowdownEnabled
                    ? `${settings.commaDelayMultiplier.toFixed(1)}x`
                    : 'Off'}
                </span>
                <input
                  id="conv-comma-toggle"
                  type="checkbox"
                  checked={settings.commaSlowdownEnabled}
                  onChange={(e) =>
                    onUpdateSettings({ commaSlowdownEnabled: e.target.checked })
                  }
                  className="h-5 w-5 rounded cursor-pointer"
                  style={{ accentColor: orpColor }}
                  data-testid="toggle-comma-slowdown"
                />
              </div>
            </div>

            <div className="flex items-center gap-3">
              <input
                type="range"
                aria-label="Comma slowdown multiplier"
                min={1.0}
                max={4.0}
                step={0.1}
                disabled={!settings.commaSlowdownEnabled}
                value={settings.commaDelayMultiplier}
                onChange={(e) =>
                  onUpdateSettings({
                    commaDelayMultiplier: Number(e.target.value),
                  })
                }
                className="flex-1 min-h-[44px] cursor-pointer disabled:opacity-40"
                style={{ accentColor: orpColor }}
                data-testid="slider-comma-multiplier"
              />
              <input
                type="number"
                aria-label="Comma multiplier number"
                min={1.0}
                max={4.0}
                step={0.1}
                disabled={!settings.commaSlowdownEnabled}
                value={settings.commaDelayMultiplier}
                onChange={(e) =>
                  onUpdateSettings({
                    commaDelayMultiplier: Number(e.target.value),
                  })
                }
                className="w-16 min-h-[44px] px-2 py-1 rounded-xl border border-neutral-800/60 text-center text-xs font-mono"
                style={{
                  backgroundColor: palette.bgSurface,
                  color: palette.textPrimary,
                }}
              />
            </div>
            <div
              className="flex justify-between text-[11px]"
              style={{ color: palette.textMuted }}
            >
              <span>1.0x (Off)</span>
              <span>1.6x (Default)</span>
              <span>4.0x (Deep pause)</span>
            </div>
          </div>
        </section>

        {/* Card 2: Text Conversion Rules */}
        <section
          className="p-5 rounded-3xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 space-y-5 shadow-lg"
          data-testid="conversion-rules-card"
        >
          <div
            className="flex items-center justify-between border-b border-neutral-800/60 pb-3"
          >
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4" style={{ color: orpColor }} />
              <h2 className="text-sm font-bold tracking-tight uppercase">
                Conversion Rules
              </h2>
            </div>
          </div>

          {/* Heading Asterisk Rule */}
          <div
            className="p-4 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <label
                  htmlFor="rule-heading-asterisk"
                  className="text-sm font-semibold tracking-tight block"
                >
                  Add Asterisk (<code>*</code>) to Every Heading
                </label>
                <span className="text-xs" style={{ color: palette.textMuted }}>
                  Detects Markdown headings, Chapter/Section headers, and
                  standalone titles
                </span>
              </div>
              <input
                id="rule-heading-asterisk"
                type="checkbox"
                checked={addHeadingAsterisk}
                onChange={(e) => setAddHeadingAsterisk(e.target.checked)}
                className="h-5 w-5 rounded cursor-pointer"
                style={{ accentColor: orpColor }}
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'prefix', label: '*Heading (Prefix)' },
                  { id: 'suffix', label: 'Heading* (Suffix)' },
                  { id: 'both', label: '*Heading* (Both)' },
                ] as { id: HeadingAsteriskPlacement; label: string }[]
              ).map((option) => {
                const active = settings.headingAsteriskPlacement === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    disabled={!addHeadingAsterisk}
                    onClick={() =>
                      onUpdateSettings({ headingAsteriskPlacement: option.id })
                    }
                    className="min-h-[44px] min-w-[44px] py-2 px-2.5 rounded-2xl text-xs font-semibold border border-neutral-800/60 transition-colors disabled:opacity-40"
                    style={{
                      borderColor: active ? orpColor : undefined,
                      backgroundColor: active ? `${orpColor}20` : palette.bgSurface,
                      color: active ? palette.textPrimary : palette.textMuted,
                    }}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Long Sentence Extra Comma Rule */}
          <div
            className="p-4 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <label
                  htmlFor="rule-long-sentence-comma"
                  className="text-sm font-semibold tracking-tight block"
                >
                  Add Extra Comma After Period (<code>.,</code>) on Long
                  Sentences
                </label>
                <span className="text-xs" style={{ color: palette.textMuted }}>
                  Preserves abbreviations (Dr., U.S.A., e.g.) and decimals
                  (3.14)
                </span>
              </div>
              <input
                id="rule-long-sentence-comma"
                type="checkbox"
                checked={addLongSentenceComma}
                onChange={(e) => setAddLongSentenceComma(e.target.checked)}
                className="h-5 w-5 rounded cursor-pointer"
                style={{ accentColor: orpColor }}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span style={{ color: palette.textMuted }}>
                  Minimum words to count as a long sentence
                </span>
                <span className="font-mono font-bold" style={{ color: orpColor }}>
                  {settings.longSentenceWordThreshold} words
                </span>
              </div>
              <input
                type="range"
                aria-label="Long sentence word threshold"
                min={8}
                max={50}
                step={1}
                disabled={!addLongSentenceComma}
                value={settings.longSentenceWordThreshold}
                onChange={(e) =>
                  onUpdateSettings({
                    longSentenceWordThreshold: Number(e.target.value),
                  })
                }
                className="w-full min-h-[44px] cursor-pointer disabled:opacity-40"
                style={{ accentColor: orpColor }}
                data-testid="slider-long-sentence-threshold"
              />
              <div
                className="flex justify-between text-[11px]"
                style={{ color: palette.textMuted }}
              >
                <span>8 words (Frequent)</span>
                <span>18 words (Default)</span>
                <span>50 words (Very long only)</span>
              </div>
            </div>
          </div>

          {/* Auto-Convert on Ingest Toggle */}
          <div
            className="p-4 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 flex items-center justify-between gap-3"
          >
            <div>
              <label
                htmlFor="rule-auto-convert-ingest"
                className="text-sm font-semibold tracking-tight block"
              >
                Auto-Convert Newly Pasted or Uploaded Texts
              </label>
              <span className="text-xs" style={{ color: palette.textMuted }}>
                Automatically apply <code>*</code> headings &amp;{' '}
                <code>.,</code> rules when adding new documents
              </span>
            </div>
            <input
              id="rule-auto-convert-ingest"
              type="checkbox"
              checked={settings.autoConvertOnIngest}
              onChange={(e) =>
                onUpdateSettings({ autoConvertOnIngest: e.target.checked })
              }
              className="h-5 w-5 rounded cursor-pointer shrink-0"
              style={{ accentColor: orpColor }}
            />
          </div>
        </section>
      </div>

      {/* Interactive Text Converter Studio (iOS Sheet / Inset Grouped Card) */}
      <section
        className="p-5 rounded-3xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 space-y-4 shadow-xl"
        data-testid="text-converter-studio"
      >
        <div className="w-10 h-1 bg-neutral-600 rounded-full mx-auto my-2" />
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <label
              htmlFor="converter-doc-select"
              className="text-xs font-semibold uppercase tracking-wider"
              style={{ color: palette.textMuted }}
            >
              Source Document:
            </label>
            <select
              id="converter-doc-select"
              value={selectedDocId}
              onChange={(e) => handleSelectDocumentChange(e.target.value)}
              className="min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-2xl border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 text-xs font-medium focus:outline-none"
              style={{
                color: palette.textPrimary,
              }}
            >
              {documents.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.title} ({doc.wordCount.toLocaleString()} words)
                </option>
              ))}
              <option value="__custom__">Custom Text Scratchpad</option>
            </select>

            <button
              type="button"
              onClick={() => {
                setSelectedDocId('__custom__');
                setSourceText(DEMO_CONVERSION_SAMPLE);
                setNewDocTitle('Demo Converted Passage');
              }}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-3.5 py-2 rounded-2xl text-xs font-semibold border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 transition-colors active:scale-95"
              style={{
                color: palette.textPrimary,
              }}
            >
              Load Sample
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isApplying || documents.length === 0}
              onClick={() => handleBatchConvert('convert')}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-2xl text-xs font-semibold border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 transition-colors disabled:opacity-40 active:scale-95"
              style={{
                color: palette.textPrimary,
              }}
            >
              <FileCheck2 className="w-4 h-4 shrink-0" style={{ color: orpColor }} />
              <span>Convert All Library Docs ({documents.length})</span>
            </button>

            <button
              type="button"
              disabled={isApplying || documents.length === 0}
              onClick={() => handleBatchConvert('strip')}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-2xl text-xs font-semibold border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 transition-colors disabled:opacity-40 active:scale-95"
              style={{
                color: palette.textMuted,
              }}
            >
              <RotateCcw className="w-4 h-4 shrink-0" />
              <span>Strip Symbols (All)</span>
            </button>
          </div>
        </div>

        {/* Live Conversion Metrics */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            className="px-3 py-1.5 rounded-full font-mono border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80"
          >
            <strong style={{ color: orpColor }}>
              {conversionResult.headingsConverted}
            </strong>{' '}
            heading(s) marked with <code>*</code>
          </span>
          <span
            className="px-3 py-1.5 rounded-full font-mono border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80"
          >
            <strong style={{ color: orpColor }}>
              {conversionResult.longSentencesConverted}
            </strong>{' '}
            long sentence(s) marked with <code>.,</code> (of{' '}
            {conversionResult.totalSentences})
          </span>
          <span
            className="px-3 py-1.5 rounded-full font-mono border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80"
            style={{
              color: palette.textMuted,
            }}
          >
            {conversionResult.wordCount.toLocaleString()} words
          </span>
        </div>

        {/* Dual Pane: Source Text vs Converted Preview */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="conversion-source-textarea"
                className="font-semibold tracking-tight"
              >
                Input Text
              </label>
              <button
                type="button"
                onClick={handleStripFromSource}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-2xl border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 text-xs font-medium hover:opacity-90"
                style={{ color: palette.textMuted }}
              >
                <Eraser className="w-3.5 h-3.5" />
                <span>Strip * &amp; ., from Input</span>
              </button>
            </div>
            <textarea
              id="conversion-source-textarea"
              rows={11}
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              placeholder="Paste or type text with headings and sentences here..."
              className="w-full p-4 rounded-2xl border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 text-xs sm:text-sm leading-relaxed font-sans resize-y focus:outline-none overscroll-contain touch-pan-y select-text"
              style={{
                color: palette.textPrimary,
              }}
              data-scrollable="true"
              onTouchStart={(e) => e.stopPropagation()}
              onTouchMove={(e) => e.stopPropagation()}
              data-testid="conversion-input-textarea"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="conversion-output-textarea"
                className="font-semibold tracking-tight flex items-center gap-1.5"
              >
                <span>Converted Output Preview</span>
                <ArrowRight className="w-3.5 h-3.5" style={{ color: orpColor }} />
              </label>
              <button
                type="button"
                onClick={handleCopyConverted}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-2xl border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 text-xs font-semibold hover:opacity-90"
                style={{ color: orpColor }}
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Output</span>
                  </>
                )}
              </button>
            </div>
            <textarea
              id="conversion-output-textarea"
              rows={11}
              readOnly
              value={conversionResult.convertedText}
              className="w-full p-4 rounded-2xl border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 text-xs sm:text-sm leading-relaxed font-sans resize-y focus:outline-none overscroll-contain touch-pan-y select-text"
              style={{
                color: palette.textPrimary,
              }}
              data-scrollable="true"
              onTouchStart={(e) => e.stopPropagation()}
              onTouchMove={(e) => e.stopPropagation()}
              data-testid="conversion-output-textarea"
            />
          </div>
        </div>

        {/* Save / Apply Actions */}
        <div
          className="pt-4 border-t border-neutral-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 flex-1 max-w-md">
            <input
              type="text"
              value={newDocTitle}
              onChange={(e) => setNewDocTitle(e.target.value)}
              placeholder="New document title (optional)"
              aria-label="New converted document title"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-2xl border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 text-xs focus:outline-none select-text"
              style={{
                color: palette.textPrimary,
              }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedDoc && (
              <button
                type="button"
                disabled={isApplying || !conversionResult.convertedText.trim()}
                onClick={handleApplyCurrentDoc}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-semibold text-white transition-transform active:scale-95 disabled:opacity-40"
                style={{ backgroundColor: orpColor }}
                data-testid="apply-conversion-btn"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Apply to “{selectedDoc.title}” &amp; Read</span>
              </button>
            )}

            <button
              type="button"
              disabled={isApplying || !conversionResult.convertedText.trim()}
              onClick={handleSaveAsNewDoc}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-semibold border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 transition-colors disabled:opacity-40 active:scale-95"
              style={{
                color: palette.textPrimary,
              }}
              data-testid="save-new-converted-btn"
            >
              <Wand2 className="w-4 h-4 shrink-0" style={{ color: orpColor }} />
              <span>Save as New Document &amp; Read</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};

export default TextConversionsView;
