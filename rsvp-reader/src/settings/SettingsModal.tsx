import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Eye,
  Gauge,
  Layout,
  Pause,
  Play,
  RotateCcw,
  Sliders,
  Sparkles,
  Type,
  X,
  Zap,
} from 'lucide-react';
import {
  FontFamily,
  PunctuationType,
  RSVPSettings,
  ThemeId,
} from '../types/rsvp';
import { calculateTokenDelayMultiplier } from '../engine/delayCalculator';
import { stripTokenConversionSymbols } from '../conversions/textConverter';
import { StageGuidesOverlay } from '../components/ReaderStage';
import { getCognitiveBatteryMode } from '../quiz/assessmentTypes';
import {
  applyPreset,
  DEFAULT_RSVP_SETTINGS,
  ORP_ACCENT_SWATCHES,
  READING_EFFICIENCY_TOOLS,
  READING_PRESETS,
  RETICLE_STYLE_OPTIONS,
  THEME_METADATA,
  validateAndClampSettings,
} from './settingsPresets';

export interface SettingsModalProps {
  isOpen?: boolean;
  onClose: () => void;
  settings: RSVPSettings;
  onUpdateSettings?: (settings: RSVPSettings) => void;
  onChange?: (settings: RSVPSettings) => void;
  onSettingsChange?: (settings: RSVPSettings) => void;
  onResetDefaults?: () => void;
  onApplyPreset?: (presetId: string) => void;
}

interface PreviewToken {
  raw: string;
  cleanLength: number;
  punctuationType: PunctuationType;
  hasAsterisk: boolean;
  hasExtraPeriodComma: boolean;
}

const PREVIEW_PASSAGE = [
  '*Rapid',
  'Serial',
  'Visual',
  'Presentation',
  'eliminates',
  'saccadic',
  'eye',
  'movements,',
  'anchoring',
  'every',
  'word',
  'at',
  'its',
  'Optimal',
  'Recognition',
  'Point.,',
  'Customize',
  'your',
  'cadence,',
  'typography,',
  'and',
  'focal',
  'reticle',
  'for',
  'effortless',
  'comprehension.',
];

function computePreviewOrpIndex(raw: string): {
  orpIndex: number;
  cleanLength: number;
} {
  const leadingMatch = raw.match(/^["'“‘(\[{<*]+/);
  const leadingCount = leadingMatch ? leadingMatch[0].length : 0;
  const clean = raw.replace(/^["'“‘(\[{<*]+|["'”’)\]}>.,!?;:—\-*]+$/g, '');
  const cleanLength = clean.length;

  if (cleanLength === 0) {
    return { orpIndex: 0, cleanLength: 0 };
  }
  let coreIndex = 0;
  if (cleanLength === 1) coreIndex = 0;
  else if (cleanLength <= 5) coreIndex = 1;
  else if (cleanLength <= 9) coreIndex = 2;
  else if (cleanLength <= 13) coreIndex = 3;
  else coreIndex = 4;

  const orpIndex = Math.min(raw.length - 1, leadingCount + coreIndex);
  return { orpIndex, cleanLength };
}

function splitPreviewWord(raw: string): {
  leftPrefix: string;
  orpChar: string;
  rightSuffix: string;
  bionicPrefix: string;
  bionicSuffix: string;
  cleanLength: number;
} {
  const { orpIndex, cleanLength } = computePreviewOrpIndex(raw);
  const leftPrefix = raw.slice(0, orpIndex);
  const orpChar = raw.charAt(orpIndex) || '';
  const rightSuffix = raw.slice(orpIndex + 1);

  const leadingMatch = raw.match(/^["'“‘(\[{<*]+/);
  const leadingCount = leadingMatch ? leadingMatch[0].length : 0;
  const boldCount = Math.min(
    raw.length,
    leadingCount + Math.max(1, Math.ceil(cleanLength * 0.4))
  );

  return {
    leftPrefix,
    orpChar,
    rightSuffix,
    bionicPrefix: raw.slice(0, boldCount),
    bionicSuffix: raw.slice(boldCount),
    cleanLength,
  };
}

function getFontFamilyCss(fontFamily: FontFamily): string {
  switch (fontFamily) {
    case 'JetBrains Mono':
      return '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
    case 'Atkinson Hyperlegible':
      return '"Atkinson Hyperlegible", system-ui, -apple-system, sans-serif';
    case 'OpenDyslexic':
      return '"OpenDyslexic", "Comic Sans MS", system-ui, sans-serif';
    case 'Inter':
    default:
      return '"Inter", system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  }
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen = true,
  onClose,
  settings,
  onUpdateSettings,
  onChange,
  onSettingsChange,
  onResetDefaults,
  onApplyPreset,
}) => {
  const [previewPlaying, setPreviewPlaying] = useState<boolean>(true);
  const [previewIndex, setPreviewIndex] = useState<number>(0);
  const wordsPlayedRef = useRef<number>(0);

  const previewTokens: PreviewToken[] = useMemo(() => {
    return PREVIEW_PASSAGE.map((rawToken) => {
      const displayRaw = settings.useConversionSymbols
        ? rawToken
        : stripTokenConversionSymbols(rawToken);
      const { cleanLength } = computePreviewOrpIndex(displayRaw);
      const hasAsterisk = rawToken.includes('*');
      const hasExtraPeriodComma = /\.,$/.test(rawToken);
      let punctuationType: PunctuationType = 'none';
      if (hasExtraPeriodComma || /[.!?]$/.test(rawToken)) {
        punctuationType = 'sentence-end';
      } else if (/,$/.test(rawToken)) {
        punctuationType = 'comma';
      } else if (/[;:]$/.test(rawToken)) {
        punctuationType = 'semicolon';
      }
      return {
        raw: displayRaw,
        cleanLength,
        punctuationType,
        hasAsterisk,
        hasExtraPeriodComma,
      };
    });
  }, [settings.useConversionSymbols]);

  const previewChunk = useMemo(() => {
    const startIdx = previewIndex % previewTokens.length;
    const chunkSize = settings.chunkSize;
    const picked: PreviewToken[] = [previewTokens[startIdx]];

    if (chunkSize > 1) {
      let currentLen = previewTokens[startIdx].raw.length;
      for (let offset = 1; offset < chunkSize; offset++) {
        const prev = picked[picked.length - 1];
        if (
          prev.punctuationType !== 'none' ||
          prev.hasAsterisk ||
          prev.hasExtraPeriodComma
        ) {
          break;
        }
        const candidate = previewTokens[(startIdx + offset) % previewTokens.length];
        if (currentLen + 1 + candidate.raw.length > 16) break;
        picked.push(candidate);
        currentLen += 1 + candidate.raw.length;
      }
    }

    const combinedRaw = picked.map((t) => t.raw).join(' ');
    const split = splitPreviewWord(combinedRaw);
    const wordsSplit = picked.map((t) => splitPreviewWord(t.raw));

    return {
      picked,
      combinedRaw,
      ...split,
      wordsSplit,
      stepCount: picked.length,
    };
  }, [previewIndex, previewTokens, settings.chunkSize]);

  useEffect(() => {
    if (!isOpen || !previewPlaying) return;

    const baseDelay = 60000 / Math.max(50, Math.min(2000, settings.defaultWPM));
    const lastToken =
      previewChunk.picked[previewChunk.picked.length - 1] ?? previewTokens[0];

    let multiplier = calculateTokenDelayMultiplier(
      {
        cleanLength: lastToken.cleanLength,
        punctuationType: lastToken.punctuationType,
        isNumeric: false,
        hasAsterisk: lastToken.hasAsterisk,
        hasExtraPeriodComma: lastToken.hasExtraPeriodComma,
      },
      settings
    );
    if (previewChunk.stepCount > 1) {
      multiplier *= 1 + (previewChunk.stepCount - 1) * 0.65;
    }

    let rampSpeedFactor = 1.0;
    if (
      settings.rampUpEnabled &&
      wordsPlayedRef.current < settings.rampUpWords
    ) {
      const progress =
        wordsPlayedRef.current / Math.max(1, settings.rampUpWords);
      rampSpeedFactor = 0.6 + 0.4 * progress;
    }

    const delayMs = Math.max(
      25,
      Math.round((baseDelay * multiplier) / rampSpeedFactor)
    );

    const timer = window.setTimeout(() => {
      wordsPlayedRef.current += previewChunk.stepCount;
      setPreviewIndex(
        (prev) => (prev + previewChunk.stepCount) % previewTokens.length
      );
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [
    isOpen,
    previewPlaying,
    previewIndex,
    previewChunk,
    previewTokens,
    settings,
  ]);

  if (!isOpen) return null;

  const emitSettings = (next: RSVPSettings) => {
    onUpdateSettings?.(next);
    onChange?.(next);
    onSettingsChange?.(next);
  };

  const handlePatch = (patch: Partial<RSVPSettings>) => {
    const validated = validateAndClampSettings(patch, settings);
    emitSettings(validated);
  };

  const handlePresetClick = (presetId: string) => {
    const next = applyPreset(settings, presetId);
    emitSettings(next);
    onApplyPreset?.(presetId);
    wordsPlayedRef.current = 0;
  };

  const handleReset = () => {
    const defaults = validateAndClampSettings({}, DEFAULT_RSVP_SETTINGS);
    emitSettings(defaults);
    onResetDefaults?.();
    wordsPlayedRef.current = 0;
  };

  const isPresetActive = (presetId: string): boolean => {
    const preset = READING_PRESETS.find((p) => p.id === presetId);
    if (!preset) return false;
    return Object.entries(preset.settings).every(
      ([key, val]) => settings[key as keyof RSVPSettings] === val
    );
  };

  const activeThemeMeta =
    THEME_METADATA.find((t) => t.id === settings.activeTheme) ??
    THEME_METADATA[0];

  const scaledPreviewFontPx = Math.round(
    Math.min(54, Math.max(20, settings.fontSizePx * 0.65))
  );

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-end items-center bg-black/60 backdrop-blur-sm sm:px-4 sm:pt-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rsvp-settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-4xl max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-3xl border-t border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 text-neutral-100 shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)] transition-transform duration-300 ease-out">
        {/* iOS Drag Handle Pill */}
        <div className="pt-1.5 pb-0.5 shrink-0">
          <div className="w-10 h-1 bg-neutral-600 rounded-full mx-auto my-2" />
        </div>

        {/* Sheet Navigation Bar Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-3 border-b border-neutral-800/60 bg-neutral-900/60 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-red-500/15 border border-red-500/30 text-red-400">
              <Sliders className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="rsvp-settings-modal-title"
                className="text-base sm:text-lg font-semibold tracking-tight text-white truncate"
              >
                Reader Settings & Ergonomics
              </h2>
              <p className="text-xs text-neutral-400 truncate">
                Fine-tune velocity, optical recognition point alignment, and
                visual ergonomics
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleReset}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 rounded-2xl border border-neutral-800/60 bg-neutral-800/70 px-3.5 py-2 text-xs font-medium text-neutral-200 hover:bg-neutral-800 hover:text-white active:scale-[0.98] transition-all"
              title="Reset all settings to factory defaults"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reset to Defaults</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full bg-neutral-800/80 border border-neutral-800/60 p-2 text-neutral-300 hover:bg-neutral-700 hover:text-white active:scale-95 transition-all"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Live-Preview Mini-RSVP Widget */}
        <div className="px-5 sm:px-6 pt-3.5 pb-3.5 bg-neutral-950/50 border-b border-neutral-800/60 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              Live-Preview Mini-RSVP Stage
            </span>
            <div className="flex items-center gap-2.5 text-xs text-neutral-400">
              <span>
                <strong className="text-neutral-200">{settings.defaultWPM}</strong>{' '}
                WPM
              </span>
              <span>•</span>
              <span>
                <strong className="text-neutral-200">{settings.chunkSize}</strong>{' '}
                {settings.chunkSize === 1 ? 'word' : 'words'}/flash
              </span>
              <span className="hidden sm:inline">•</span>
              <span className="hidden sm:inline">{settings.fontFamily}</span>
              <button
                type="button"
                onClick={() => {
                  wordsPlayedRef.current = 0;
                  setPreviewPlaying((p) => !p);
                }}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-800/60 bg-neutral-800/80 px-3 py-1.5 text-xs font-medium text-neutral-200 hover:bg-neutral-700 active:scale-95 transition-all"
              >
                {previewPlaying ? (
                  <>
                    <Pause className="w-3.5 h-3.5" /> Pause
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" /> Play
                  </>
                )}
              </button>
            </div>
          </div>

          <div
            className="relative flex items-center justify-center h-28 rounded-2xl border border-neutral-800/60 overflow-hidden select-none transition-colors duration-200 shadow-inner"
            style={{
              backgroundColor: activeThemeMeta.bgHex,
              color: activeThemeMeta.textHex,
            }}
            data-testid="live-preview-mini-rsvp"
          >
            {/* Reticles, Centralization Lines, Letterbox & Peripheral Vignette */}
            <StageGuidesOverlay
              compact
              reticleGuideStyle={settings.reticleGuideStyle}
              centerVerticalLineEnabled={settings.centerVerticalLineEnabled}
              centerHorizontalLineEnabled={settings.centerHorizontalLineEnabled}
              focalBoundingBoxEnabled={settings.focalBoundingBoxEnabled}
              peripheralVignetteEnabled={settings.peripheralVignetteEnabled}
              guideOpacity={settings.guideOpacity}
              orpColor={settings.orpAccentColor}
              textMuted={activeThemeMeta.textHex}
              bgPrimary={activeThemeMeta.bgHex}
            />

            {/* Word Display Locked to ORP Center */}
            <div
              className="relative z-10 w-full flex items-baseline justify-center whitespace-nowrap px-4"
              style={{
                fontFamily: getFontFamilyCss(settings.fontFamily),
                fontSize: `${scaledPreviewFontPx}px`,
                fontWeight: settings.fontWeight,
                lineHeight: 1.15,
              }}
            >
              {settings.bionicModeEnabled ? (
                <div className="flex items-baseline justify-center gap-3">
                  {previewChunk.wordsSplit.map((w, idx) => (
                    <span key={idx} className="inline-flex items-baseline">
                      <span style={{ fontWeight: 700 }}>{w.bionicPrefix}</span>
                      <span style={{ opacity: 0.85 }}>{w.bionicSuffix}</span>
                    </span>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-[1fr_auto_1fr] w-full items-baseline">
                  <span className="text-right whitespace-pre">
                    {previewChunk.leftPrefix}
                  </span>
                  <span
                    className="font-bold"
                    style={{
                      color: settings.orpHighlightEnabled
                        ? settings.orpAccentColor
                        : activeThemeMeta.textHex,
                    }}
                  >
                    {previewChunk.orpChar}
                  </span>
                  <span className="text-left whitespace-pre">
                    {previewChunk.rightSuffix}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Scrollable Settings Body (iOS Inset Grouped List Style) */}
        <div
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y px-5 sm:px-6 py-5 space-y-6"
          data-scrollable="true"
          onTouchStart={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
        >
          {/* 1-Click Reading Mode Presets */}
          <section
            aria-labelledby="presets-heading"
            className="rounded-2xl border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 p-4 sm:p-5"
          >
            <div className="flex items-center gap-2 mb-3">
              <Zap className="w-4 h-4 text-amber-400" />
              <h3
                id="presets-heading"
                className="text-xs font-semibold uppercase tracking-wider text-neutral-300"
              >
                1-Click Reading Mode Presets
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {READING_PRESETS.map((preset) => {
                const active = isPresetActive(preset.id);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handlePresetClick(preset.id)}
                    data-testid={`preset-btn-${preset.id}`}
                    className={`min-h-[44px] min-w-[44px] flex flex-col items-start text-left rounded-2xl border p-3.5 transition-all active:scale-[0.99] ${
                      active
                        ? 'border-red-500 bg-red-500/15 text-white shadow-sm'
                        : 'border-neutral-800/60 bg-neutral-950/60 text-neutral-200 hover:border-neutral-700 hover:bg-neutral-900'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full mb-1">
                      <span className="text-sm font-semibold">
                        {preset.name}
                      </span>
                      {active && (
                        <span className="rounded-full bg-red-500/20 px-2 py-0.5 text-[10px] font-semibold text-red-300">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-neutral-400 leading-relaxed">
                      {preset.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Category 1: Playback & Pacing */}
          <section
            aria-labelledby="playback-heading"
            className="rounded-2xl border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 p-5 space-y-5"
          >
            <div className="flex items-center gap-2 border-b border-neutral-800/60 pb-3">
              <Gauge className="w-4 h-4 text-red-400" />
              <h3
                id="playback-heading"
                className="text-xs font-semibold uppercase tracking-wider text-neutral-200"
              >
                Playback & Pacing
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Target WPM */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="setting-default-wpm"
                    className="text-sm font-medium text-neutral-200"
                  >
                    Target Speed (WPM)
                  </label>
                  <span className="text-sm font-mono font-semibold text-red-400">
                    {settings.defaultWPM} WPM
                  </span>
                </div>
                <input
                  id="setting-default-wpm"
                  type="range"
                  min={50}
                  max={2000}
                  step={settings.wpmStepSize}
                  value={settings.defaultWPM}
                  onChange={(e) =>
                    handlePatch({ defaultWPM: Number(e.target.value) })
                  }
                  className="w-full accent-red-500 cursor-pointer"
                />
                <div className="flex items-center justify-between text-xs text-neutral-500">
                  <span>50 WPM</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        handlePatch({
                          defaultWPM: settings.defaultWPM - settings.wpmStepSize,
                        })
                      }
                      className="min-h-[44px] min-w-[44px] rounded-xl bg-neutral-800 px-3 py-1.5 text-neutral-200 hover:bg-neutral-700 active:scale-95 transition-all"
                    >
                      -{settings.wpmStepSize}
                    </button>
                    <input
                      type="number"
                      aria-label="Target WPM number"
                      min={50}
                      max={2000}
                      value={settings.defaultWPM}
                      onChange={(e) =>
                        handlePatch({ defaultWPM: Number(e.target.value) })
                      }
                      className="min-h-[44px] w-20 rounded-xl border border-neutral-800/60 bg-neutral-950 px-2 py-1 text-center text-xs text-neutral-100"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        handlePatch({
                          defaultWPM: settings.defaultWPM + settings.wpmStepSize,
                        })
                      }
                      className="min-h-[44px] min-w-[44px] rounded-xl bg-neutral-800 px-3 py-1.5 text-neutral-200 hover:bg-neutral-700 active:scale-95 transition-all"
                    >
                      +{settings.wpmStepSize}
                    </button>
                  </div>
                  <span>2000 WPM</span>
                </div>
              </div>

              {/* WPM Step Size */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="setting-wpm-step"
                    className="text-sm font-medium text-neutral-200"
                  >
                    WPM Step Size
                  </label>
                  <span className="text-xs font-mono text-neutral-400">
                    ±{settings.wpmStepSize} WPM
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {[10, 25, 50, 100].map((stepVal) => (
                    <button
                      key={stepVal}
                      type="button"
                      onClick={() => handlePatch({ wpmStepSize: stepVal })}
                      className={`min-h-[44px] min-w-[44px] flex-1 rounded-xl border py-2 text-xs font-medium transition-colors ${
                        settings.wpmStepSize === stepVal
                          ? 'border-red-500 bg-red-500/15 text-white'
                          : 'border-neutral-800/60 bg-neutral-950/70 text-neutral-400 hover:border-neutral-700'
                      }`}
                    >
                      {stepVal}
                    </button>
                  ))}
                  <input
                    id="setting-wpm-step"
                    type="number"
                    min={5}
                    max={250}
                    value={settings.wpmStepSize}
                    onChange={(e) =>
                      handlePatch({ wpmStepSize: Number(e.target.value) })
                    }
                    className="min-h-[44px] w-20 rounded-xl border border-neutral-800/60 bg-neutral-950 px-2.5 py-1.5 text-center text-xs text-neutral-100"
                  />
                </div>
                <p className="text-xs text-neutral-500">
                  Increment applied when adjusting speed via hotkeys or stepper
                  buttons (5–250).
                </p>
              </div>

              {/* Punctuation Delay Multiplier */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="setting-punctuation-multiplier"
                    className="text-sm font-medium text-neutral-200"
                  >
                    Punctuation Delay Multiplier
                  </label>
                  <span className="text-sm font-mono font-semibold text-neutral-200">
                    {settings.punctuationDelayMultiplier.toFixed(1)}x
                  </span>
                </div>
                <input
                  id="setting-punctuation-multiplier"
                  type="range"
                  min={0.5}
                  max={3.0}
                  step={0.1}
                  value={settings.punctuationDelayMultiplier}
                  onChange={(e) =>
                    handlePatch({
                      punctuationDelayMultiplier: Number(e.target.value),
                    })
                  }
                  className="w-full accent-red-500 cursor-pointer"
                />
                <div className="flex justify-between text-xs text-neutral-500">
                  <span>0.5x (Minimal pause)</span>
                  <span>1.0x (Standard)</span>
                  <span>3.0x (Deep pause)</span>
                </div>
              </div>

              {/* Cold-Start Ramp-Up & Long-Word Delay */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <label
                      htmlFor="setting-ramp-up-enabled"
                      className="text-sm font-medium text-neutral-200 block"
                    >
                      Cold-Start Ramp-Up
                    </label>
                    <span className="text-xs text-neutral-500">
                      Smoothly accelerate from 60% to 100% WPM on play
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      id="setting-ramp-up-words"
                      type="number"
                      aria-label="Ramp-up word count"
                      min={1}
                      max={20}
                      disabled={!settings.rampUpEnabled}
                      value={settings.rampUpWords}
                      onChange={(e) =>
                        handlePatch({ rampUpWords: Number(e.target.value) })
                      }
                      className="min-h-[44px] w-16 rounded-xl border border-neutral-800/60 bg-neutral-950 px-2 py-1 text-center text-xs text-neutral-100 disabled:opacity-40"
                    />
                    <span className="text-xs text-neutral-400">words</span>
                    <input
                      id="setting-ramp-up-enabled"
                      type="checkbox"
                      checked={settings.rampUpEnabled}
                      onChange={(e) =>
                        handlePatch({ rampUpEnabled: e.target.checked })
                      }
                      className="h-5 w-5 rounded accent-red-500 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-neutral-800/60">
                  <div>
                    <label
                      htmlFor="setting-long-word-delay"
                      className="text-sm font-medium text-neutral-200 block"
                    >
                      Long-Word Micro-Delay
                    </label>
                    <span className="text-xs text-neutral-500">
                      Add +10% dwell time per character over 8 letters
                    </span>
                  </div>
                  <input
                    id="setting-long-word-delay"
                    type="checkbox"
                    checked={settings.longWordDelayEnabled}
                    onChange={(e) =>
                      handlePatch({ longWordDelayEnabled: e.target.checked })
                    }
                    className="h-5 w-5 rounded accent-red-500 cursor-pointer"
                  />
                </div>
              </div>
            </div>

            {/* Conversion Symbols & Pacing (* & .,) */}
            <div
              className="pt-4 border-t border-neutral-800/60 space-y-4"
              data-testid="settings-conversion-symbols"
            >
              <div className="flex items-center justify-between gap-4">
                <div>
                  <label
                    htmlFor="setting-use-conversion-symbols"
                    className="text-sm font-medium text-neutral-200 block"
                  >
                    Use Conversion Symbols (<code className="text-red-400">*</code>{' '}
                    Headings &amp; <code className="text-red-400">.,</code> Long
                    Sentences)
                  </label>
                  <span className="text-xs text-neutral-500">
                    Honor heading asterisks and extra period-commas for pacing (turn
                    off to read without conversion pauses or symbols)
                  </span>
                </div>
                <input
                  id="setting-use-conversion-symbols"
                  type="checkbox"
                  checked={settings.useConversionSymbols}
                  onChange={(e) =>
                    handlePatch({ useConversionSymbols: e.target.checked })
                  }
                  className="h-5 w-5 rounded accent-red-500 cursor-pointer shrink-0"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Asterisk (*) Slowdown */}
                <div className="space-y-2 rounded-2xl border border-neutral-800/60 bg-neutral-950/60 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <label
                        htmlFor="setting-asterisk-slowdown-enabled"
                        className="text-sm font-medium text-neutral-200 block"
                      >
                        Asterisk (<code className="text-red-400">*</code>) Slowdown
                      </label>
                      <span className="text-xs text-neutral-500">
                        Extra dwell multiplier on heading tokens with{' '}
                        <code>*</code>
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-semibold text-red-400">
                        {settings.asteriskSlowdownEnabled &&
                        settings.useConversionSymbols
                          ? `${settings.asteriskDelayMultiplier.toFixed(1)}x`
                          : 'Off'}
                      </span>
                      <input
                        id="setting-asterisk-slowdown-enabled"
                        type="checkbox"
                        checked={settings.asteriskSlowdownEnabled}
                        disabled={!settings.useConversionSymbols}
                        onChange={(e) =>
                          handlePatch({
                            asteriskSlowdownEnabled: e.target.checked,
                          })
                        }
                        className="h-5 w-5 rounded accent-red-500 cursor-pointer disabled:opacity-40"
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-3 pt-1">
                    <input
                      id="setting-asterisk-multiplier"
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
                        handlePatch({
                          asteriskDelayMultiplier: Number(e.target.value),
                        })
                      }
                      className="flex-1 accent-red-500 cursor-pointer disabled:opacity-40"
                    />
                    <input
                      type="number"
                      aria-label="Asterisk slowdown multiplier value"
                      min={1.0}
                      max={5.0}
                      step={0.1}
                      disabled={
                        !settings.useConversionSymbols ||
                        !settings.asteriskSlowdownEnabled
                      }
                      value={settings.asteriskDelayMultiplier}
                      onChange={(e) =>
                        handlePatch({
                          asteriskDelayMultiplier: Number(e.target.value),
                        })
                      }
                      className="min-h-[44px] w-16 rounded-xl border border-neutral-800/60 bg-neutral-900 px-2 py-1 text-center text-xs text-neutral-100 disabled:opacity-40"
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-neutral-500">
                    <span>1.0x (None)</span>
                    <span>2.0x (Default)</span>
                    <span>5.0x (Long pause)</span>
                  </div>
                </div>

                {/* Comma (, & .,) Slowdown */}
                <div className="space-y-2 rounded-2xl border border-neutral-800/60 bg-neutral-950/60 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <label
                        htmlFor="setting-comma-slowdown-enabled"
                        className="text-sm font-medium text-neutral-200 block"
                      >
                        Comma (<code className="text-red-400">,</code> &amp;{' '}
                        <code className="text-red-400">.,</code>) Slowdown
                      </label>
                      <span className="text-xs text-neutral-500">
                        Dwell multiplier for commas &amp; long-sentence extra commas
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-semibold text-red-400">
                        {settings.commaSlowdownEnabled
                          ? `${settings.commaDelayMultiplier.toFixed(1)}x`
                          : 'Off'}
                      </span>
                      <input
                        id="setting-comma-slowdown-enabled"
                        type="checkbox"
                        checked={settings.commaSlowdownEnabled}
                        onChange={(e) =>
                          handlePatch({ commaSlowdownEnabled: e.target.checked })
                        }
                        className="h-5 w-5 rounded accent-red-500 cursor-pointer"
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-3 pt-1">
                    <input
                      id="setting-comma-multiplier"
                      type="range"
                      aria-label="Comma slowdown multiplier"
                      min={1.0}
                      max={4.0}
                      step={0.1}
                      disabled={!settings.commaSlowdownEnabled}
                      value={settings.commaDelayMultiplier}
                      onChange={(e) =>
                        handlePatch({
                          commaDelayMultiplier: Number(e.target.value),
                        })
                      }
                      className="flex-1 accent-red-500 cursor-pointer disabled:opacity-40"
                    />
                    <input
                      type="number"
                      aria-label="Comma slowdown multiplier value"
                      min={1.0}
                      max={4.0}
                      step={0.1}
                      disabled={!settings.commaSlowdownEnabled}
                      value={settings.commaDelayMultiplier}
                      onChange={(e) =>
                        handlePatch({
                          commaDelayMultiplier: Number(e.target.value),
                        })
                      }
                      className="min-h-[44px] w-16 rounded-xl border border-neutral-800/60 bg-neutral-900 px-2 py-1 text-center text-xs text-neutral-100 disabled:opacity-40"
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-neutral-500">
                    <span>1.0x (None)</span>
                    <span>1.6x (Default)</span>
                    <span>4.0x (Deep pause)</span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Category 2: Typography & Display */}
          <section
            aria-labelledby="typography-heading"
            className="rounded-2xl border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 p-5 space-y-5"
          >
            <div className="flex items-center gap-2 border-b border-neutral-800/60 pb-3">
              <Type className="w-4 h-4 text-red-400" />
              <h3
                id="typography-heading"
                className="text-xs font-semibold uppercase tracking-wider text-neutral-200"
              >
                Typography & Display
              </h3>
            </div>

            {/* Font Family */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-neutral-200 block">
                Font Family
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {(
                  [
                    'Inter',
                    'JetBrains Mono',
                    'Atkinson Hyperlegible',
                    'OpenDyslexic',
                  ] as FontFamily[]
                ).map((font) => {
                  const selected = settings.fontFamily === font;
                  return (
                    <button
                      key={font}
                      type="button"
                      onClick={() => handlePatch({ fontFamily: font })}
                      style={{ fontFamily: getFontFamilyCss(font) }}
                      className={`min-h-[44px] min-w-[44px] rounded-2xl border p-3 text-left transition-all active:scale-[0.99] ${
                        selected
                          ? 'border-red-500 bg-red-500/15 text-white'
                          : 'border-neutral-800/60 bg-neutral-950/60 text-neutral-300 hover:border-neutral-700'
                      }`}
                    >
                      <div className="text-sm font-semibold truncate">
                        {font}
                      </div>
                      <div className="text-xs text-neutral-400 mt-0.5">
                        Aa Bb Cc 123
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Font Size Slider */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="setting-font-size"
                    className="text-sm font-medium text-neutral-200"
                  >
                    Stage Font Size
                  </label>
                  <span className="text-sm font-mono font-semibold text-neutral-200">
                    {settings.fontSizePx}px
                  </span>
                </div>
                <input
                  id="setting-font-size"
                  type="range"
                  min={24}
                  max={96}
                  step={2}
                  value={settings.fontSizePx}
                  onChange={(e) =>
                    handlePatch({ fontSizePx: Number(e.target.value) })
                  }
                  className="w-full accent-red-500 cursor-pointer"
                />
                <div className="flex justify-between text-xs text-neutral-500">
                  <span>24px (Compact)</span>
                  <span>48px (Standard)</span>
                  <span>96px (Theatre XL)</span>
                </div>
              </div>

              {/* Font Weight */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-neutral-200 block">
                  Font Weight
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { weight: 400, label: '400 Regular' },
                      { weight: 500, label: '500 Medium' },
                      { weight: 600, label: '600 SemiBold' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.weight}
                      type="button"
                      onClick={() => handlePatch({ fontWeight: item.weight })}
                      className={`min-h-[44px] min-w-[44px] rounded-xl border py-2 px-3 text-xs transition-colors ${
                        settings.fontWeight === item.weight
                          ? 'border-red-500 bg-red-500/15 text-white font-semibold'
                          : 'border-neutral-800/60 bg-neutral-950/60 text-neutral-300 hover:border-neutral-700'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Category 3: Comprehension & Guides */}
          <section
            aria-labelledby="comprehension-heading"
            className="rounded-2xl border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 p-5 space-y-5"
          >
            <div className="flex items-center gap-2 border-b border-neutral-800/60 pb-3">
              <Eye className="w-4 h-4 text-red-400" />
              <h3
                id="comprehension-heading"
                className="text-xs font-semibold uppercase tracking-wider text-neutral-200"
              >
                Comprehension & Guides
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* ORP Highlight & Color Swatches */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <label
                      htmlFor="setting-orp-highlight"
                      className="text-sm font-medium text-neutral-200 block"
                    >
                      ORP Focal Character Highlight
                    </label>
                    <span className="text-xs text-neutral-500">
                      Accentuate the Optimal Recognition Point pivot letter
                    </span>
                  </div>
                  <input
                    id="setting-orp-highlight"
                    type="checkbox"
                    checked={settings.orpHighlightEnabled}
                    onChange={(e) =>
                      handlePatch({ orpHighlightEnabled: e.target.checked })
                    }
                    className="h-5 w-5 rounded accent-red-500 cursor-pointer"
                  />
                </div>

                <div className="flex items-center gap-2.5 pt-1 flex-wrap">
                  <input
                    type="color"
                    aria-label="ORP Accent Color Picker"
                    value={settings.orpAccentColor}
                    onChange={(e) =>
                      handlePatch({ orpAccentColor: e.target.value })
                    }
                    className="min-h-[44px] min-w-[44px] h-11 w-11 rounded-xl border border-neutral-800/60 bg-neutral-900 cursor-pointer p-1"
                  />
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {ORP_ACCENT_SWATCHES.map((swatch) => (
                      <button
                        key={swatch.color}
                        type="button"
                        title={swatch.label}
                        aria-label={`Select ORP color ${swatch.label}`}
                        onClick={() =>
                          handlePatch({ orpAccentColor: swatch.color })
                        }
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-neutral-800/60 bg-neutral-950/60 hover:bg-neutral-800/60 transition-all"
                      >
                        <span
                          className={`h-6 w-6 rounded-full border transition-transform ${
                            settings.orpAccentColor.toLowerCase() ===
                            swatch.color.toLowerCase()
                              ? 'scale-110 border-white ring-2 ring-white/30'
                              : 'border-neutral-700'
                          }`}
                          style={{ backgroundColor: swatch.color }}
                        />
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Reticle Guide Style */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-neutral-200 block">
                  Reticle Guide Style
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {RETICLE_STYLE_OPTIONS.map((reticle) => (
                    <button
                      key={reticle.id}
                      type="button"
                      data-testid={`reticle-option-${reticle.id}`}
                      onClick={() =>
                        handlePatch({ reticleGuideStyle: reticle.id })
                      }
                      className={`min-h-[44px] min-w-[44px] text-left rounded-xl border py-2.5 px-3 transition-colors ${
                        settings.reticleGuideStyle === reticle.id
                          ? 'border-red-500 bg-red-500/15 text-white'
                          : 'border-neutral-800/60 bg-neutral-950/60 text-neutral-300 hover:border-neutral-700'
                      }`}
                    >
                      <div className="text-xs font-semibold">{reticle.label}</div>
                      <div className="text-[11px] text-neutral-400 mt-0.5 leading-snug">
                        {reticle.description}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Guide & Line Opacity */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="setting-guide-opacity"
                    className="text-sm font-medium text-neutral-200"
                  >
                    Reticle & Line Opacity
                  </label>
                  <span className="text-xs font-mono text-neutral-300 bg-neutral-800 px-2 py-0.5 rounded-lg">
                    {Math.round(settings.guideOpacity * 100)}%
                  </span>
                </div>
                <input
                  id="setting-guide-opacity"
                  type="range"
                  min={0.1}
                  max={1.0}
                  step={0.05}
                  value={settings.guideOpacity}
                  onChange={(e) =>
                    handlePatch({ guideOpacity: Number(e.target.value) })
                  }
                  className="w-full accent-red-500 cursor-pointer"
                />
                <div className="flex justify-between text-[11px] text-neutral-500">
                  <span>10% Subtle</span>
                  <span>45% Balanced</span>
                  <span>100% Crisp</span>
                </div>
              </div>

              {/* Centralization Lines & Visual Efficiency Tools */}
              <div className="space-y-2.5 pt-2 border-t border-neutral-800/60">
                <div>
                  <span className="text-sm font-medium text-neutral-200 block">
                    Centralization Lines & Visual Efficiency Tools
                  </span>
                  <span className="text-xs text-neutral-500">
                    Toggle optical guides and distraction filters independently
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {READING_EFFICIENCY_TOOLS.map((tool) => {
                    const checked = settings[tool.key];
                    return (
                      <label
                        key={tool.key}
                        htmlFor={`setting-${tool.key}`}
                        className={`min-h-[44px] flex items-start justify-between gap-3 rounded-2xl border p-3 cursor-pointer transition-colors ${
                          checked
                            ? 'border-red-500/70 bg-red-500/10'
                            : 'border-neutral-800/60 bg-neutral-950/60 hover:border-neutral-700'
                        }`}
                      >
                        <div>
                          <span className="text-xs font-semibold text-neutral-200 block">
                            {tool.label}
                          </span>
                          <span className="text-[11px] text-neutral-400 leading-snug block mt-0.5">
                            {tool.description}
                          </span>
                        </div>
                        <input
                          id={`setting-${tool.key}`}
                          data-testid={`setting-toggle-${tool.key}`}
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            handlePatch({ [tool.key]: e.target.checked })
                          }
                          className="mt-0.5 h-5 w-5 rounded accent-red-500 cursor-pointer shrink-0"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Bionic Reading Mode */}
              <div className="flex items-center justify-between">
                <div>
                  <label
                    htmlFor="setting-bionic-mode"
                    className="text-sm font-medium text-neutral-200 block"
                  >
                    Bionic Reading Mode
                  </label>
                  <span className="text-xs text-neutral-500">
                    Bold the leading 40% of word stems for lexical anchoring
                  </span>
                </div>
                <input
                  id="setting-bionic-mode"
                  type="checkbox"
                  checked={settings.bionicModeEnabled}
                  onChange={(e) =>
                    handlePatch({ bionicModeEnabled: e.target.checked })
                  }
                  className="h-5 w-5 rounded accent-red-500 cursor-pointer"
                />
              </div>

              {/* Multi-word Chunk Size */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-neutral-200 block">
                  Multi-Word Chunk Size
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {([1, 2, 3] as const).map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => handlePatch({ chunkSize: size })}
                      className={`min-h-[44px] min-w-[44px] rounded-xl border py-2 px-3 text-xs font-medium transition-colors ${
                        settings.chunkSize === size
                          ? 'border-red-500 bg-red-500/15 text-white'
                          : 'border-neutral-800/60 bg-neutral-950/60 text-neutral-300 hover:border-neutral-700'
                      }`}
                    >
                      {size} {size === 1 ? 'Word' : 'Words'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Post-Reading Retention Quiz Settings */}
              <div className="space-y-4 pt-3 border-t border-neutral-800/60">
                <div className="flex items-center justify-between">
                  <div>
                    <label
                      htmlFor="setting-auto-quiz-finish"
                      className="text-sm font-medium text-neutral-200 block"
                    >
                      Auto-Launch Retention Quiz on Finish
                    </label>
                    <span className="text-xs text-neutral-500">
                      Automatically ask retention questions after finishing a document and log score to Analytics
                    </span>
                  </div>
                  <input
                    id="setting-auto-quiz-finish"
                    data-testid="setting-auto-quiz-finish"
                    type="checkbox"
                    checked={settings.autoPromptQuizOnFinish}
                    onChange={(e) =>
                      handlePatch({ autoPromptQuizOnFinish: e.target.checked })
                    }
                    className="h-5 w-5 rounded accent-red-500 cursor-pointer"
                  />
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="setting-quiz-question-count"
                      className="text-sm font-medium text-neutral-200"
                    >
                      Target Assessment Questions
                    </label>
                    <div className="flex items-center gap-2">
                      <span
                        data-testid="setting-quiz-battery-mode"
                        className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full border border-red-500/40 bg-red-500/15 text-red-300"
                      >
                        {getCognitiveBatteryMode(settings.quizQuestionCount)}
                      </span>
                      <span className="text-xs font-mono font-semibold text-white">
                        {Math.max(4, Math.min(30, settings.quizQuestionCount || 4))} Qs
                      </span>
                    </div>
                  </div>
                  <input
                    id="setting-quiz-question-count"
                    data-testid="setting-quiz-question-count-slider"
                    type="range"
                    min={4}
                    max={30}
                    step={1}
                    aria-label="Target assessment question count"
                    value={Math.max(4, Math.min(30, settings.quizQuestionCount || 4))}
                    onChange={(e) =>
                      handlePatch({ quizQuestionCount: Number(e.target.value) })
                    }
                    className="w-full min-h-[44px] cursor-pointer accent-red-500"
                  />
                  <div className="flex items-center justify-between text-[11px] text-neutral-500">
                    <span>4 • Core Battery</span>
                    <span>5–12 • Deep Retention</span>
                    <span>13–30 • Mastery Deck</span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Category 4: Theme & Interface */}
          <section
            aria-labelledby="theme-heading"
            className="rounded-2xl border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 p-5 space-y-5"
          >
            <div className="flex items-center gap-2 border-b border-neutral-800/60 pb-3">
              <Layout className="w-4 h-4 text-red-400" />
              <h3
                id="theme-heading"
                className="text-xs font-semibold uppercase tracking-wider text-neutral-200"
              >
                Theme & Interface
              </h3>
            </div>

            {/* 4 Theme Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {THEME_METADATA.map((theme) => {
                const isSelected = settings.activeTheme === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() =>
                      handlePatch({
                        activeTheme: theme.id as ThemeId,
                        orpAccentColor: theme.defaultOrpHex,
                      })
                    }
                    data-testid={`theme-card-${theme.id}`}
                    className={`min-h-[44px] min-w-[44px] flex flex-col justify-between rounded-2xl border p-3.5 text-left transition-all active:scale-[0.99] ${
                      isSelected
                        ? 'border-red-500 bg-red-500/10 ring-1 ring-red-500/40'
                        : 'border-neutral-800/60 bg-neutral-950/60 hover:border-neutral-700'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm font-semibold text-white">
                          {theme.name}
                        </span>
                        <span
                          className="h-4 w-4 rounded-full border border-neutral-600"
                          style={{ backgroundColor: theme.bgHex }}
                        />
                      </div>
                      <p className="text-xs text-neutral-400 mb-3">
                        {theme.description}
                      </p>
                    </div>
                    <div
                      className="w-full rounded-xl px-2.5 py-1.5 text-center text-xs font-semibold border border-neutral-700/50"
                      style={{
                        backgroundColor: theme.bgHex,
                        color: theme.textHex,
                      }}
                    >
                      rea<span style={{ color: theme.defaultOrpHex }}>d</span>er
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Interface Toggles & Daily Reading Goals */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="setting-auto-hide"
                    className="text-sm text-neutral-200"
                  >
                    Auto-Hide Theatre Controls (after 2s idle)
                  </label>
                  <input
                    id="setting-auto-hide"
                    type="checkbox"
                    checked={settings.autoHideControls}
                    onChange={(e) =>
                      handlePatch({ autoHideControls: e.target.checked })
                    }
                    className="h-5 w-5 rounded accent-red-500 cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between">
                  <label
                    htmlFor="setting-show-progress"
                    className="text-sm text-neutral-200"
                  >
                    Show Bottom Progress Bar
                  </label>
                  <input
                    id="setting-show-progress"
                    type="checkbox"
                    checked={settings.showProgressBar}
                    onChange={(e) =>
                      handlePatch({ showProgressBar: e.target.checked })
                    }
                    className="h-5 w-5 rounded accent-red-500 cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between">
                  <label
                    htmlFor="setting-show-telemetry"
                    className="text-sm text-neutral-200"
                  >
                    Show Live Telemetry HUD
                  </label>
                  <input
                    id="setting-show-telemetry"
                    type="checkbox"
                    checked={settings.showTelemetryHUD}
                    onChange={(e) =>
                      handlePatch({ showTelemetryHUD: e.target.checked })
                    }
                    className="h-5 w-5 rounded accent-red-500 cursor-pointer"
                  />
                </div>
              </div>

              {/* Daily Reading Goals */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="setting-daily-words"
                    className="text-sm text-neutral-200"
                  >
                    Daily Word Goal
                  </label>
                  <input
                    id="setting-daily-words"
                    type="number"
                    min={100}
                    max={100000}
                    step={500}
                    value={settings.dailyGoalWords}
                    onChange={(e) =>
                      handlePatch({ dailyGoalWords: Number(e.target.value) })
                    }
                    className="min-h-[44px] w-28 rounded-xl border border-neutral-800/60 bg-neutral-950 px-2.5 py-1.5 text-right text-xs text-neutral-100"
                  />
                </div>

                <div className="flex items-center justify-between">
                  <label
                    htmlFor="setting-daily-minutes"
                    className="text-sm text-neutral-200"
                  >
                    Daily Active Minutes Goal
                  </label>
                  <input
                    id="setting-daily-minutes"
                    type="number"
                    min={1}
                    max={600}
                    step={5}
                    value={settings.dailyGoalMinutes}
                    onChange={(e) =>
                      handlePatch({ dailyGoalMinutes: Number(e.target.value) })
                    }
                    className="min-h-[44px] w-28 rounded-xl border border-neutral-800/60 bg-neutral-950 px-2.5 py-1.5 text-right text-xs text-neutral-100"
                  />
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Sheet Footer */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-3.5 border-t border-neutral-800/60 bg-neutral-900/80 shrink-0">
          <span className="text-xs text-neutral-400">
            All changes are applied and persisted automatically
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-2xl bg-red-600 hover:bg-red-500 active:scale-95 px-6 py-2 text-xs font-semibold text-white transition-all shadow-sm"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

export default SettingsModal;
