import React, { useMemo, useState } from 'react';
import {
  ChapterBoundary,
  DisplayChunk,
  PlaybackControls,
  PlaybackTelemetry,
  ReticleStyle,
  RSVPSettings,
  RSVPToken,
} from '../types/rsvp';
import {
  buildDisplayChunk,
  splitBionicWord,
  splitTokenByOrp,
} from '../ergonomics/orpEngine';
import { calculateTokenDelayMultiplier } from '../engine/delayCalculator';
import { stripTokenConversionSymbols } from '../conversions/textConverter';
import {
  READING_EFFICIENCY_TOOLS,
  RETICLE_STYLE_OPTIONS,
} from '../settings/settingsPresets';
import { THEME_PALETTES } from './ThemeProvider';
import {
  Bookmark as BookmarkIcon,
  Brain,
  Crosshair,
  Maximize2,
  Minimize2,
  Minus,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Type,
} from 'lucide-react';

export interface ReaderStageProps {
  telemetry: PlaybackTelemetry;
  controls: PlaybackControls;
  settings: RSVPSettings;
  tokens?: RSVPToken[];
  onUpdateSettings?: (patch: Partial<RSVPSettings>) => void;
  onOpenQuiz?: () => void;
  documentTitle?: string;
  chapterMap?: ChapterBoundary[];
  isBookmarked?: boolean;
  onToggleBookmark?: () => void;
  onWheel?: (e: React.WheelEvent<HTMLDivElement>) => void;
  onTouchStart?: (e: React.TouchEvent<HTMLDivElement>) => void;
  onTouchMove?: (e: React.TouchEvent<HTMLDivElement>) => void;
  onTouchEnd?: (e: React.TouchEvent<HTMLDivElement>) => void;
  theatreModeActive?: boolean;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
}

export interface StageGuidesOverlayProps {
  reticleGuideStyle: ReticleStyle;
  centerVerticalLineEnabled: boolean;
  centerHorizontalLineEnabled: boolean;
  focalBoundingBoxEnabled: boolean;
  peripheralVignetteEnabled: boolean;
  guideOpacity: number;
  orpColor: string;
  textMuted: string;
  bgPrimary: string;
  compact?: boolean;
}

/**
 * Shared Zero-CLS visual guide & reticle overlay used by both the main
 * ReaderStage and the SettingsModal live-preview mini stage.
 */
export const StageGuidesOverlay: React.FC<StageGuidesOverlayProps> = ({
  reticleGuideStyle,
  centerVerticalLineEnabled,
  centerHorizontalLineEnabled,
  focalBoundingBoxEnabled,
  peripheralVignetteEnabled,
  guideOpacity,
  orpColor,
  textMuted,
  bgPrimary,
  compact = false,
}) => {
  const safeOpacity = Math.max(0.1, Math.min(1, guideOpacity || 0.45));
  const isDarkBg =
    bgPrimary.toLowerCase() === '#000000' ||
    bgPrimary.toLowerCase() === '#121212';

  return (
    <>
      {/* Efficiency Tool: Peripheral Distraction Vignette */}
      {peripheralVignetteEnabled && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: isDarkBg
              ? 'radial-gradient(ellipse 52% 62% at 50% 50%, transparent 25%, rgba(0, 0, 0, 0.55) 72%, rgba(0, 0, 0, 0.9) 100%)'
              : 'radial-gradient(ellipse 52% 62% at 50% 50%, transparent 28%, rgba(15, 23, 42, 0.16) 75%, rgba(15, 23, 42, 0.36) 100%)',
            opacity: Math.min(1, safeOpacity + 0.35),
          }}
          data-testid={compact ? 'preview-peripheral-vignette' : 'peripheral-vignette'}
        />
      )}

      {/* Efficiency Tool: Focal Letterbox Bounding Frame */}
      {focalBoundingBoxEnabled && (
        <div
          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 inset-x-4 sm:inset-x-12 border-y ${
            compact ? 'h-14' : 'h-24'
          }`}
          style={{
            borderColor: textMuted,
            backgroundColor: `${textMuted}0C`,
            opacity: safeOpacity,
          }}
          data-testid={compact ? 'preview-focal-bounding-box' : 'focal-bounding-box'}
        />
      )}

      {/* Centralization Line: Full-Width Horizontal Stabilization Baseline */}
      {centerHorizontalLineEnabled && (
        <div
          className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 flex items-center justify-between"
          style={{ opacity: safeOpacity * 0.85 }}
          data-testid={compact ? 'preview-center-horizontal-line' : 'center-horizontal-line'}
        >
          <div className="w-2 h-2 border-l border-y" style={{ borderColor: orpColor }} />
          <div
            className="flex-1 h-px border-t border-dashed"
            style={{ borderColor: textMuted }}
          />
          <div className="w-2 h-2 border-r border-y" style={{ borderColor: orpColor }} />
        </div>
      )}

      {/* Centralization Line: Full-Height Vertical ORP Axis */}
      {centerVerticalLineEnabled && (
        <div
          className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 flex flex-col items-center justify-between"
          style={{ opacity: safeOpacity }}
          data-testid={compact ? 'preview-center-vertical-line' : 'center-vertical-line'}
        >
          <div
            className="w-0 h-0 border-l-[4px] border-r-[4px] border-t-[5px] border-l-transparent border-r-transparent"
            style={{ borderTopColor: orpColor }}
          />
          <div
            className="flex-1 w-px border-l border-dashed"
            style={{ borderColor: orpColor }}
          />
          <div
            className="w-0 h-0 border-l-[4px] border-r-[4px] border-b-[5px] border-l-transparent border-r-transparent"
            style={{ borderBottomColor: orpColor }}
          />
        </div>
      )}

      {/* Reticle Guide: Crosshair */}
      {reticleGuideStyle === 'crosshair' && (
        <div
          className={`absolute inset-0 pointer-events-none flex flex-col justify-between items-center ${
            compact ? 'py-1.5 px-4' : ''
          }`}
          style={{ opacity: Math.min(1, safeOpacity + 0.25) }}
          data-testid={compact ? 'preview-reticle-crosshair' : 'reticle-crosshair'}
        >
          <div className="w-full max-w-2xl flex flex-col items-center">
            <div
              className="w-full h-[1px] opacity-40"
              style={{ backgroundColor: textMuted }}
            />
            <div
              className={`w-[2px] ${compact ? 'h-2.5' : 'h-5'} opacity-90`}
              style={{ backgroundColor: orpColor }}
            />
          </div>
          <div className="w-full max-w-2xl flex flex-col items-center">
            <div
              className={`w-[2px] ${compact ? 'h-2.5' : 'h-5'} opacity-90`}
              style={{ backgroundColor: orpColor }}
            />
            <div
              className="w-full h-[1px] opacity-40"
              style={{ backgroundColor: textMuted }}
            />
          </div>
        </div>
      )}

      {/* Reticle Guide: Ticks */}
      {reticleGuideStyle === 'ticks' && (
        <div
          className={`absolute inset-0 pointer-events-none flex flex-col justify-between items-center ${
            compact ? 'py-2' : 'py-6'
          }`}
          style={{ opacity: Math.min(1, safeOpacity + 0.3) }}
          data-testid={compact ? 'preview-reticle-ticks' : 'reticle-ticks'}
        >
          <div
            className={`w-[2px] rounded-full ${compact ? 'h-2.5' : 'h-4'}`}
            style={{ backgroundColor: orpColor }}
          />
          <div
            className={`w-[2px] rounded-full ${compact ? 'h-2.5' : 'h-4'}`}
            style={{ backgroundColor: orpColor }}
          />
        </div>
      )}

      {/* Reticle Guide: Minimal Dot */}
      {reticleGuideStyle === 'minimal-dot' && (
        <div
          className={`absolute inset-0 pointer-events-none flex flex-col justify-between items-center ${
            compact ? 'py-2.5' : 'py-8'
          }`}
          style={{ opacity: Math.min(1, safeOpacity + 0.35) }}
          data-testid={compact ? 'preview-reticle-minimal-dot' : 'reticle-minimal-dot'}
        >
          <div
            className={`${compact ? 'w-1.5 h-1.5' : 'w-2 h-2'} rounded-full`}
            style={{ backgroundColor: orpColor }}
          />
          <div
            className={`${compact ? 'w-1.5 h-1.5' : 'w-2 h-2'} rounded-full`}
            style={{ backgroundColor: orpColor }}
          />
        </div>
      )}

      {/* Reticle Guide: Focus Brackets [ ] */}
      {reticleGuideStyle === 'brackets' && (
        <div
          className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-between ${
            compact ? 'w-32 h-14' : 'w-56 h-24'
          }`}
          style={{ opacity: Math.min(1, safeOpacity + 0.3) }}
          data-testid={compact ? 'preview-reticle-brackets' : 'reticle-brackets'}
        >
          <div
            className={`${compact ? 'w-2.5' : 'w-3.5'} h-full border-l-2 border-y-2 rounded-l`}
            style={{ borderColor: orpColor }}
          />
          <div className="h-full flex flex-col justify-between items-center py-0.5">
            <div className="w-1 h-1 rounded-full" style={{ backgroundColor: orpColor }} />
            <div className="w-1 h-1 rounded-full" style={{ backgroundColor: orpColor }} />
          </div>
          <div
            className={`${compact ? 'w-2.5' : 'w-3.5'} h-full border-r-2 border-y-2 rounded-r`}
            style={{ borderColor: orpColor }}
          />
        </div>
      )}

      {/* Reticle Guide: Aperture Tunnel */}
      {reticleGuideStyle === 'tunnel' && (
        <div
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
          style={{ opacity: safeOpacity }}
          data-testid={compact ? 'preview-reticle-tunnel' : 'reticle-tunnel'}
        >
          <div
            className={`absolute rounded-full border border-dashed ${
              compact ? 'w-44 h-20' : 'w-80 h-36'
            }`}
            style={{ borderColor: textMuted }}
          />
          <div
            className={`absolute rounded-full border-2 ${
              compact ? 'w-20 h-14' : 'w-36 h-24'
            }`}
            style={{ borderColor: orpColor }}
          />
        </div>
      )}

      {/* Reticle Guide: Laser Axis */}
      {reticleGuideStyle === 'laser-line' && (
        <div
          className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 flex flex-col items-center justify-center"
          style={{ opacity: Math.min(1, safeOpacity + 0.25) }}
          data-testid={compact ? 'preview-reticle-laser-line' : 'reticle-laser-line'}
        >
          <div
            className="w-[2px] h-full"
            style={{
              background: `linear-gradient(to bottom, ${orpColor}, ${orpColor}33 42%, ${orpColor}33 58%, ${orpColor})`,
              boxShadow: `0 0 8px ${orpColor}66`,
            }}
          />
        </div>
      )}

      {/* Reticle Guide: Horizon Runway Rails */}
      {reticleGuideStyle === 'horizon' && (
        <div
          className={`pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-xl flex flex-col justify-between items-center ${
            compact ? 'h-12 px-6' : 'h-20 px-4'
          }`}
          style={{ opacity: Math.min(1, safeOpacity + 0.2) }}
          data-testid={compact ? 'preview-reticle-horizon' : 'reticle-horizon'}
        >
          <div className="w-full flex flex-col items-center">
            <div className="w-full h-[1px]" style={{ backgroundColor: textMuted }} />
            <div className="w-[2px] h-2" style={{ backgroundColor: orpColor }} />
          </div>
          <div className="w-full flex flex-col items-center">
            <div className="w-[2px] h-2" style={{ backgroundColor: orpColor }} />
            <div className="w-full h-[1px]" style={{ backgroundColor: textMuted }} />
          </div>
        </div>
      )}

      {/* Reticle Guide: Corner Viewfinder */}
      {reticleGuideStyle === 'corner-frame' && (
        <div
          className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 ${
            compact ? 'w-56 h-16' : 'w-full max-w-lg h-32'
          }`}
          style={{ opacity: Math.min(1, safeOpacity + 0.25) }}
          data-testid={compact ? 'preview-reticle-corner-frame' : 'reticle-corner-frame'}
        >
          <div
            className={`absolute top-0 left-0 border-t-2 border-l-2 ${
              compact ? 'w-3 h-3' : 'w-5 h-5'
            }`}
            style={{ borderColor: orpColor }}
          />
          <div
            className={`absolute top-0 right-0 border-t-2 border-r-2 ${
              compact ? 'w-3 h-3' : 'w-5 h-5'
            }`}
            style={{ borderColor: orpColor }}
          />
          <div
            className={`absolute bottom-0 left-0 border-b-2 border-l-2 ${
              compact ? 'w-3 h-3' : 'w-5 h-5'
            }`}
            style={{ borderColor: orpColor }}
          />
          <div
            className={`absolute bottom-0 right-0 border-b-2 border-r-2 ${
              compact ? 'w-3 h-3' : 'w-5 h-5'
            }`}
            style={{ borderColor: orpColor }}
          />
          <div
            className="absolute top-0 left-1/2 -translate-x-1/2 w-[2px] h-2.5"
            style={{ backgroundColor: orpColor }}
          />
          <div
            className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[2px] h-2.5"
            style={{ backgroundColor: orpColor }}
          />
        </div>
      )}
    </>
  );
};

const FONT_FAMILY_CSS: Record<RSVPSettings['fontFamily'], string> = {
  'Inter': "'Inter', system-ui, -apple-system, sans-serif",
  'JetBrains Mono': "'JetBrains Mono', monospace",
  'Atkinson Hyperlegible': "'Atkinson Hyperlegible', sans-serif",
  'OpenDyslexic': "'OpenDyslexic', sans-serif",
};

/**
 * Renders a word or chunk with optional Bionic reading bolding while keeping the
 * exact ORP character locked at the center column.
 */
function renderPrefixWithBionic(
  leftPrefix: string,
  token: RSVPToken | null,
  chunk: DisplayChunk | null,
  bionicEnabled: boolean
): React.ReactNode {
  if (!bionicEnabled || !leftPrefix) {
    return leftPrefix;
  }

  // For single-word display, use bionicPrefix length to determine how many characters of leftPrefix are bolded
  if (token && (!chunk || chunk.tokens.length <= 1)) {
    const boldLen = token.bionicPrefix.length;
    const boldPart = leftPrefix.slice(0, Math.min(leftPrefix.length, boldLen));
    const normalPart = leftPrefix.slice(Math.min(leftPrefix.length, boldLen));
    return (
      <>
        {boldPart && <strong className="font-bold opacity-100">{boldPart}</strong>}
        {normalPart && <span className="opacity-100">{normalPart}</span>}
      </>
    );
  }

  // For multi-word chunk display, bold initial 40% of each whitespace-separated word segment
  const parts = leftPrefix.split(/(\s+)/);
  return parts.map((part, idx) => {
    if (/^\s+$/.test(part) || !part) return <React.Fragment key={idx}>{part}</React.Fragment>;
    const boldCount = Math.max(1, Math.ceil(part.length * 0.4));
    return (
      <React.Fragment key={idx}>
        <strong className="font-bold opacity-100">{part.slice(0, boldCount)}</strong>
        <span className="opacity-100">{part.slice(boldCount)}</span>
      </React.Fragment>
    );
  });
}

function renderSuffixWithBionic(
  rightSuffix: string,
  leftPrefix: string,
  orpChar: string,
  token: RSVPToken | null,
  chunk: DisplayChunk | null,
  bionicEnabled: boolean
): React.ReactNode {
  if (!bionicEnabled || !rightSuffix) {
    return rightSuffix;
  }

  if (token && (!chunk || chunk.tokens.length <= 1)) {
    const consumedLen = leftPrefix.length + orpChar.length;
    const remainingBold = Math.max(0, token.bionicPrefix.length - consumedLen);
    const boldPart = rightSuffix.slice(0, remainingBold);
    const normalPart = rightSuffix.slice(remainingBold);
    return (
      <>
        {boldPart && <strong className="font-bold opacity-100">{boldPart}</strong>}
        {normalPart && <span className="opacity-100">{normalPart}</span>}
      </>
    );
  }

  // Multi-word suffix: first segment may be continuation of the center word
  const parts = rightSuffix.split(/(\s+)/);
  return parts.map((part, idx) => {
    if (/^\s+$/.test(part) || !part) return <React.Fragment key={idx}>{part}</React.Fragment>;
    if (idx === 0) {
      return <span key={idx} className="opacity-100">{part}</span>;
    }
    const boldCount = Math.max(1, Math.ceil(part.length * 0.4));
    return (
      <React.Fragment key={idx}>
        <strong className="font-bold opacity-100">{part.slice(0, boldCount)}</strong>
        <span className="opacity-100">{part.slice(boldCount)}</span>
      </React.Fragment>
    );
  });
}

export const ReaderStage: React.FC<ReaderStageProps> = ({
  telemetry,
  controls,
  settings,
  tokens = [],
  onUpdateSettings,
  onOpenQuiz,
  documentTitle,
  chapterMap = [],
  isBookmarked = false,
  onToggleBookmark,
  onWheel,
  onTouchStart,
  onTouchMove,
  onTouchEnd,
  theatreModeActive = false,
  isFullscreen = false,
  onToggleFullscreen,
}) => {
  const [fontPopoverOpen, setFontPopoverOpen] = useState(false);

  const palette = THEME_PALETTES[settings.activeTheme] ?? THEME_PALETTES['oled-dark'];
  const isLightTheme = settings.activeTheme === 'sepia' || settings.activeTheme === 'high-contrast-light';
  const orpColor = settings.orpHighlightEnabled
    ? (isLightTheme && settings.orpAccentColor === '#FF3B30'
        ? palette.orpAccent
        : (settings.orpAccentColor || palette.orpAccent))
    : palette.textPrimary;

  const rawActiveChunk = telemetry.activeChunk;
  const rawActiveToken = telemetry.activeToken;

  const { activeToken, activeChunk } = useMemo<{
    activeToken: RSVPToken | null;
    activeChunk: DisplayChunk | null;
  }>(() => {
    if (settings.useConversionSymbols || !rawActiveToken) {
      return { activeToken: rawActiveToken, activeChunk: rawActiveChunk };
    }

    const cleanToken = (tok: RSVPToken): RSVPToken => {
      const stripped = stripTokenConversionSymbols(tok.raw);
      if (stripped === tok.raw) return tok;
      const orpSplit = splitTokenByOrp(stripped);
      const bionicSplit = splitBionicWord(stripped);
      return {
        ...tok,
        raw: stripped,
        leftPrefix: orpSplit.leftPrefix,
        orpChar: orpSplit.orpChar,
        rightSuffix: orpSplit.rightSuffix,
        orpIndex: orpSplit.orpIndex,
        cleanLength: orpSplit.cleanLength,
        bionicPrefix: bionicSplit.bionicPrefix,
        bionicSuffix: bionicSplit.bionicSuffix,
      };
    };

    const cleanedToken = cleanToken(rawActiveToken);
    if (!rawActiveChunk) {
      return { activeToken: cleanedToken, activeChunk: null };
    }

    const cleanedChunkTokens = rawActiveChunk.tokens.map(cleanToken);
    const rebuiltChunk = buildDisplayChunk(
      cleanedChunkTokens,
      0,
      settings.chunkSize
    );
    return {
      activeToken: cleanedToken,
      activeChunk: {
        ...rebuiltChunk,
        startIndex: rawActiveChunk.startIndex,
        endIndex: rawActiveChunk.endIndex,
      },
    };
  }, [
    settings.useConversionSymbols,
    settings.chunkSize,
    rawActiveToken,
    rawActiveChunk,
  ]);

  const leftPrefix = activeChunk ? activeChunk.leftPrefix : activeToken?.leftPrefix ?? '';
  const orpChar = activeChunk ? activeChunk.orpChar : activeToken?.orpChar ?? '';
  const rightSuffix = activeChunk ? activeChunk.rightSuffix : activeToken?.rightSuffix ?? '';

  const activeHasAsterisk = Boolean(
    settings.useConversionSymbols &&
      settings.asteriskSlowdownEnabled &&
      (rawActiveChunk
        ? rawActiveChunk.tokens.some((t) => t.hasAsterisk)
        : rawActiveToken?.hasAsterisk)
  );
  const activeHasExtraPeriodComma = Boolean(
    settings.useConversionSymbols &&
      settings.commaSlowdownEnabled &&
      (rawActiveChunk
        ? rawActiveChunk.tokens.some((t) => t.hasExtraPeriodComma)
        : rawActiveToken?.hasExtraPeriodComma)
  );

  // Active chapter calculation based on currentWordIndex
  const currentChapter = useMemo(() => {
    if (!chapterMap || chapterMap.length === 0) return null;
    let active: ChapterBoundary | null = chapterMap[0];
    for (const ch of chapterMap) {
      if (ch.startWordIndex <= telemetry.currentWordIndex) {
        active = ch;
      } else {
        break;
      }
    }
    return active;
  }, [chapterMap, telemetry.currentWordIndex]);

  const isOrpBoldBionic = useMemo(() => {
    if (!settings.bionicModeEnabled) return false;
    if (activeToken && (!activeChunk || activeChunk.tokens.length <= 1)) {
      return activeToken.bionicPrefix.length > leftPrefix.length;
    }
    return true;
  }, [settings.bionicModeEnabled, activeToken, activeChunk, leftPrefix.length]);

  const { prevGhostWord, nextGhostWord } = useMemo(() => {
    if (!settings.ghostContextWordsEnabled || !tokens || tokens.length === 0) {
      return { prevGhostWord: '', nextGhostWord: '' };
    }
    const formatGhost = (raw: string) =>
      settings.useConversionSymbols ? raw : stripTokenConversionSymbols(raw);

    const startIdx = activeChunk ? activeChunk.startIndex : telemetry.currentWordIndex;
    const endIdx = activeChunk ? activeChunk.endIndex : telemetry.currentWordIndex;
    const prevTok = startIdx > 0 ? tokens[startIdx - 1] : undefined;
    const nextTok = endIdx + 1 < tokens.length ? tokens[endIdx + 1] : undefined;

    return {
      prevGhostWord: prevTok ? formatGhost(prevTok.raw) : '',
      nextGhostWord: nextTok ? formatGhost(nextTok.raw) : '',
    };
  }, [
    settings.ghostContextWordsEnabled,
    settings.useConversionSymbols,
    tokens,
    activeChunk,
    telemetry.currentWordIndex,
  ]);

  const activeDelayMultiplier = useMemo(() => {
    if (!settings.rhythmPulseEnabled || !rawActiveToken) return 1.0;
    if (rawActiveChunk && rawActiveChunk.tokens.length > 0) {
      return Math.max(
        ...rawActiveChunk.tokens.map((t) =>
          calculateTokenDelayMultiplier(t, settings)
        )
      );
    }
    return calculateTokenDelayMultiplier(rawActiveToken, settings);
  }, [settings, rawActiveToken, rawActiveChunk]);

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    // Ignore clicks on buttons, form controls, or quick-toggle focus bar
    if (
      (e.target as HTMLElement).closest(
        'button, select, input, label, [data-no-stage-toggle]'
      )
    ) {
      return;
    }
    controls.togglePlay();
  };

  return (
    <div
      className={`relative flex-1 min-h-0 flex flex-col items-center justify-center select-none overflow-hidden overscroll-none touch-none cursor-pointer ${
        isFullscreen
          ? 'fixed inset-0 z-40 p-0 m-0 w-screen h-[100dvh]'
          : 'pt-20 pb-6 px-3 sm:px-6'
      }`}
      style={{
        backgroundColor: palette.bgPrimary,
        color: palette.textPrimary,
      }}
      onClick={handleStageClick}
      onWheel={onWheel}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      role="region"
      aria-label="RSVP Reader Stage"
      data-testid="reader-stage"
    >
      {/* Discreet Exit Fullscreen Button in Extreme Corner for iOS Touch */}
      {isFullscreen && (
        <button
          type="button"
          data-no-stage-toggle="true"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFullscreen?.();
          }}
          aria-label="Exit Fullscreen"
          data-testid="exit-fullscreen-btn"
          title="Exit Fullscreen (Esc or F)"
          className={`fixed z-50 min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2.5 rounded-full backdrop-blur-md bg-neutral-900/70 hover:bg-neutral-900/90 border border-neutral-800/60 text-neutral-300 hover:text-white transition-all duration-300 active:scale-95 shadow-lg ${
            telemetry.state === 'PLAYING'
              ? 'opacity-0 hover:opacity-100 pointer-events-none hover:pointer-events-auto'
              : 'opacity-70 hover:opacity-100 pointer-events-auto'
          }`}
          style={{
            top: 'max(0.75rem, env(safe-area-inset-top))',
            right: 'max(0.75rem, env(safe-area-inset-right))',
          }}
        >
          <Minimize2 className="w-5 h-5" />
        </button>
      )}

      {/* Top Floating Acrylic Telemetry HUD & Chapter Indicator (Hidden in Fullscreen/Theatre) */}
      {settings.showTelemetryHUD && !theatreModeActive && !isFullscreen && (
        <div
          data-no-stage-toggle="true"
          onClick={(e) => e.stopPropagation()}
          className="absolute top-3 inset-x-3 sm:inset-x-6 z-20 flex items-center justify-between gap-2 px-3.5 py-1.5 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 shadow-lg text-xs transition-all duration-300 opacity-95"
          style={{
            color: palette.textMuted,
            borderColor: palette.borderColor,
          }}
          data-testid="reader-floating-hud"
        >
          <div className="flex items-center gap-2 truncate max-w-[52%] sm:max-w-[60%]">
            {documentTitle && (
              <span
                className="font-semibold truncate text-xs sm:text-sm tracking-tight"
                style={{ color: palette.textPrimary }}
              >
                {documentTitle}
              </span>
            )}
            {currentChapter && (
              <span
                className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 truncate text-[11px] font-medium"
                style={{
                  borderColor: palette.borderColor,
                  color: palette.textPrimary,
                }}
                data-testid="hud-chapter-badge"
              >
                {currentChapter.title}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 pointer-events-auto">
            {activeHasAsterisk && (
              <span
                className="inline-flex items-center px-2.5 py-1 rounded-xl text-[11px] font-semibold border backdrop-blur-md bg-neutral-900/80 border-neutral-800/60"
                style={{
                  borderColor: orpColor,
                  backgroundColor: `${orpColor}18`,
                  color: palette.textPrimary,
                }}
                data-testid="hud-asterisk-badge"
              >
                * Heading ({settings.asteriskDelayMultiplier.toFixed(1)}x)
              </span>
            )}
            {activeHasExtraPeriodComma && (
              <span
                className="inline-flex items-center px-2.5 py-1 rounded-xl text-[11px] font-semibold border backdrop-blur-md bg-neutral-900/80 border-neutral-800/60"
                style={{
                  borderColor: orpColor,
                  backgroundColor: `${orpColor}18`,
                  color: palette.textPrimary,
                }}
                data-testid="hud-period-comma-badge"
              >
                ., Long Pause
              </span>
            )}
            {settings.bionicModeEnabled && (
              <span
                className="hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-medium backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60"
                style={{
                  borderColor: palette.borderColor,
                  color: palette.textPrimary,
                }}
              >
                <Sparkles className="w-3 h-3" style={{ color: orpColor }} />
                Bionic
              </span>
            )}
            {settings.chunkSize > 1 && (
              <span
                className="hidden md:inline-flex items-center px-2.5 py-1 rounded-xl text-[11px] font-medium backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60"
                style={{
                  borderColor: palette.borderColor,
                  color: palette.textPrimary,
                }}
              >
                {settings.chunkSize}-Word Chunk
              </span>
            )}
            <span className="font-mono tabular-nums text-xs font-semibold px-1.5">
              {telemetry.currentWPM} <span className="opacity-60 font-normal">WPM</span>
              {telemetry.state === 'PLAYING' &&
                telemetry.effectiveInstantWPM > 0 &&
                telemetry.effectiveInstantWPM !== telemetry.currentWPM && (
                  <span className="ml-1 opacity-60 hidden sm:inline">
                    (eff. {Math.round(telemetry.effectiveInstantWPM)})
                  </span>
                )}
            </span>

            {/* iOS Typography "Aa" Font-Size Popover Trigger */}
            {onUpdateSettings && (
              <div className="relative">
                <button
                  type="button"
                  data-testid="reader-font-toggle-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    setFontPopoverOpen((prev) => !prev);
                  }}
                  title="Adjust Reading Font Size (Aa)"
                  aria-expanded={fontPopoverOpen}
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1 px-2.5 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 font-semibold transition-all active:scale-95"
                  style={{
                    borderColor: fontPopoverOpen ? orpColor : palette.borderColor,
                    color: fontPopoverOpen ? orpColor : palette.textPrimary,
                  }}
                >
                  <Type className="w-4 h-4" />
                  <span className="text-[11px] font-mono">{settings.fontSizePx}</span>
                </button>

                {fontPopoverOpen && (
                  <div
                    data-testid="reader-font-popover"
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-0 mt-2 w-60 p-3 rounded-3xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 shadow-2xl z-30 flex flex-col gap-2.5"
                    style={{
                      borderColor: palette.borderColor,
                      color: palette.textPrimary,
                    }}
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider opacity-70">
                      <span>Stage Typography</span>
                      <span className="font-mono">{settings.fontSizePx}px</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        data-testid="reader-font-decrease-btn"
                        onClick={() =>
                          onUpdateSettings({
                            fontSizePx: Math.max(24, settings.fontSizePx - 4),
                          })
                        }
                        className="min-h-[44px] min-w-[44px] flex-1 inline-flex items-center justify-center gap-1 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 text-xs font-semibold active:scale-95 transition-transform"
                        style={{ borderColor: palette.borderColor }}
                      >
                        <Minus className="w-3.5 h-3.5" />
                        <span>A-</span>
                      </button>
                      <button
                        type="button"
                        data-testid="reader-font-increase-btn"
                        onClick={() =>
                          onUpdateSettings({
                            fontSizePx: Math.min(96, settings.fontSizePx + 4),
                          })
                        }
                        className="min-h-[44px] min-w-[44px] flex-1 inline-flex items-center justify-center gap-1 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 text-xs font-semibold active:scale-95 transition-transform"
                        style={{ borderColor: palette.borderColor }}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>A+</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {onOpenQuiz && telemetry.totalWords > 0 && (
              <button
                type="button"
                data-testid="reader-quiz-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenQuiz();
                }}
                title="Take Retention Quiz"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1 px-2.5 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 transition-all active:scale-95"
                style={{
                  borderColor: palette.borderColor,
                  color: palette.textPrimary,
                }}
              >
                <Brain className="w-4 h-4" style={{ color: orpColor }} />
              </button>
            )}

            {onToggleBookmark && (
              <button
                type="button"
                data-testid="stage-bookmark-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleBookmark();
                }}
                title={isBookmarked ? 'Remove bookmark (B)' : 'Bookmark this word (B)'}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 transition-all active:scale-95"
                style={{
                  borderColor: isBookmarked ? orpColor : palette.borderColor,
                  color: isBookmarked ? orpColor : palette.textMuted,
                  backgroundColor: isBookmarked ? `${orpColor}18` : undefined,
                }}
              >
                <BookmarkIcon
                  className="w-4 h-4"
                  fill={isBookmarked ? 'currentColor' : 'none'}
                />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Fixed Zero-CLS Focal Reticle Container */}
      <div
        className="relative w-full max-w-5xl px-4 flex flex-col items-center justify-center my-auto"
        style={{ height: '240px' }}
        data-testid="rsvp-stage-box"
      >
        {/* Efficiency Tool: Ghost Word Preview (±1 word for lexical anticipation) */}
        {settings.ghostContextWordsEnabled &&
          telemetry.totalWords > 0 &&
          (prevGhostWord || nextGhostWord) && (
            <div
              className="pointer-events-none absolute bottom-3 inset-x-8 z-0 flex items-center justify-center gap-4 text-xs sm:text-sm font-medium tracking-wide"
              style={{
                color: palette.textMuted,
                opacity: Math.max(0.25, Math.min(0.8, settings.guideOpacity * 0.85)),
              }}
              data-testid="ghost-context-words"
            >
              <span className="flex-1 text-right truncate">
                {prevGhostWord ? `‹ ${prevGhostWord}` : ''}
              </span>
              <span className="text-[10px] opacity-40">•</span>
              <span className="flex-1 text-left truncate">
                {nextGhostWord ? `${nextGhostWord} ›` : ''}
              </span>
            </div>
          )}

        {/* Shared Reticles, Centralization Lines, Letterbox & Vignette */}
        <StageGuidesOverlay
          reticleGuideStyle={settings.reticleGuideStyle}
          centerVerticalLineEnabled={settings.centerVerticalLineEnabled}
          centerHorizontalLineEnabled={settings.centerHorizontalLineEnabled}
          focalBoundingBoxEnabled={settings.focalBoundingBoxEnabled}
          peripheralVignetteEnabled={settings.peripheralVignetteEnabled}
          guideOpacity={settings.guideOpacity}
          orpColor={orpColor}
          textMuted={palette.textMuted}
          bgPrimary={palette.bgPrimary}
        />

        {/* Three-Column Fixed Anchor Word Stage (CLS = 0) */}
        {telemetry.totalWords > 0 && activeToken ? (
          <div
            className="relative z-10 w-full grid items-baseline whitespace-pre leading-none tracking-normal"
            style={{
              gridTemplateColumns: '1fr auto 1fr',
              fontFamily: FONT_FAMILY_CSS[settings.fontFamily] || FONT_FAMILY_CSS['Inter'],
              fontSize: `${settings.fontSizePx}px`,
              fontWeight: settings.fontWeight,
              letterSpacing: '0.01em',
            }}
            data-testid="orp-word-grid"
          >
            {/* Left Prefix: Right-aligned immediately adjacent to ORP */}
            <div
              className="text-right overflow-visible whitespace-pre"
              style={{ color: palette.textPrimary }}
              data-testid="orp-left-prefix"
            >
              {renderPrefixWithBionic(
                leftPrefix,
                activeToken,
                activeChunk,
                settings.bionicModeEnabled
              )}
            </div>

            {/* Center ORP Focal Character: Locked at exact 50% horizontal center */}
            <div
              className={`text-center px-0 ${
                isOrpBoldBionic || settings.orpHighlightEnabled ? 'font-bold' : ''
              }`}
              style={{ color: orpColor }}
              data-testid="orp-focal-char"
            >
              {orpChar}
            </div>

            {/* Right Suffix: Left-aligned immediately adjacent to ORP */}
            <div
              className="text-left overflow-visible whitespace-pre"
              style={{ color: palette.textPrimary }}
              data-testid="orp-right-suffix"
            >
              {renderSuffixWithBionic(
                rightSuffix,
                leftPrefix,
                orpChar,
                activeToken,
                activeChunk,
                settings.bionicModeEnabled
              )}
            </div>
          </div>
        ) : (
          <div className="relative z-10 text-center opacity-50 text-sm">
            No words loaded. Select or upload a document from the Library.
          </div>
        )}

        {/* Efficiency Tool: Cadence Rhythm Pulse Indicator */}
        {settings.rhythmPulseEnabled && telemetry.totalWords > 0 && (
          <div
            className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2"
            data-testid="rhythm-pulse-indicator"
          >
            <div
              className="h-1 rounded-full transition-all duration-150"
              style={{
                width:
                  activeDelayMultiplier >= 1.8
                    ? '128px'
                    : activeDelayMultiplier >= 1.25
                      ? '72px'
                      : '28px',
                backgroundColor:
                  activeDelayMultiplier >= 1.25 ? orpColor : palette.textMuted,
                opacity: activeDelayMultiplier >= 1.25 ? 0.9 : 0.35,
                boxShadow:
                  activeDelayMultiplier >= 1.8 ? `0 0 10px ${orpColor}88` : 'none',
              }}
            />
            {activeDelayMultiplier > 1.15 && (
              <span
                className="text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded"
                style={{
                  color: orpColor,
                  backgroundColor: `${orpColor}18`,
                }}
              >
                ×{activeDelayMultiplier.toFixed(1)}
              </span>
            )}
          </div>
        )}
      </div>

      {/* State Overlays: Paused / Finished Post-Reading Quiz Card / Scrubbing hint (Flow in normal mode, absolute in fullscreen) */}
      {!isFullscreen && (
        <div className="min-h-[48px] flex flex-wrap items-center justify-center gap-2.5 px-4">
          {telemetry.state === 'FINISHED' && (
            <div
              data-no-stage-toggle="true"
              onClick={(e) => e.stopPropagation()}
              className="flex flex-wrap items-center justify-center gap-2.5 p-2.5 rounded-3xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 shadow-xl"
              style={{ borderColor: palette.borderColor }}
              data-testid="post-reading-quiz-card"
            >
              {onOpenQuiz && telemetry.totalWords > 0 && (
                <button
                  type="button"
                  data-testid="open-retention-quiz-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenQuiz();
                  }}
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-2xl text-xs font-semibold text-white transition-transform active:scale-95 shadow-sm"
                  style={{
                    backgroundColor: orpColor,
                  }}
                >
                  <Brain className="w-4 h-4" />
                  Take Retention Quiz
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  controls.restart();
                  controls.play();
                }}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-2xl text-xs font-semibold backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 transition-transform active:scale-95"
                style={{
                  borderColor: orpColor,
                  backgroundColor: `${orpColor}15`,
                  color: palette.textPrimary,
                }}
              >
                <RotateCcw className="w-4 h-4" style={{ color: orpColor }} />
                Finished reading — Tap or press R to read again
              </button>
            </div>
          )}

          {(telemetry.state === 'IDLE' || telemetry.state === 'PAUSED') &&
            telemetry.totalWords > 0 && (
              <div
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 text-xs opacity-75 transition-opacity hover:opacity-100"
                style={{
                  color: palette.textMuted,
                  borderColor: palette.borderColor,
                }}
              >
                <Play className="w-3.5 h-3.5" style={{ color: orpColor }} />
                <span>Tap stage or Space to play • C for context</span>
              </div>
            )}

          {telemetry.state === 'SCRUBBING' && (
            <div
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 text-xs font-mono"
              style={{
                color: orpColor,
                borderColor: palette.borderColor,
              }}
            >
              Scrubbing • Word {telemetry.currentWordIndex + 1} of {telemetry.totalWords}
            </div>
          )}
        </div>
      )}

      {/* Finished Quiz Card for Fullscreen View (Positioned non-obstructively at bottom) */}
      {isFullscreen && telemetry.state === 'FINISHED' && (
        <div
          data-no-stage-toggle="true"
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-6 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-2.5 p-2.5 rounded-3xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 shadow-xl"
          style={{ borderColor: palette.borderColor }}
          data-testid="post-reading-quiz-card"
        >
          {onOpenQuiz && telemetry.totalWords > 0 && (
            <button
              type="button"
              data-testid="open-retention-quiz-btn"
              onClick={(e) => {
                e.stopPropagation();
                onOpenQuiz();
              }}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-2xl text-xs font-semibold text-white transition-transform active:scale-95 shadow-sm"
              style={{
                backgroundColor: orpColor,
              }}
            >
              <Brain className="w-4 h-4" />
              Take Retention Quiz
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              controls.restart();
              controls.play();
            }}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-2xl text-xs font-semibold backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 transition-transform active:scale-95"
            style={{
              borderColor: orpColor,
              backgroundColor: `${orpColor}15`,
              color: palette.textPrimary,
            }}
          >
            <RotateCcw className="w-4 h-4" style={{ color: orpColor }} />
            Finished reading — Tap to read again
          </button>
        </div>
      )}

      {/* Focus & Visual Efficiency Quick-Toggle Toolbar (Hidden in Fullscreen/Theatre) */}
      {onUpdateSettings && !theatreModeActive && !isFullscreen && (
        <div
          data-no-stage-toggle="true"
          data-testid="focus-efficiency-bar"
          onClick={(e) => e.stopPropagation()}
          className="mt-2 px-3 py-1.5 rounded-3xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 flex flex-wrap items-center justify-center gap-1.5 max-w-4xl transition-all duration-300 opacity-95 hover:opacity-100"
          style={{ borderColor: palette.borderColor }}
        >
          {/* Reticle Quick Selector */}
          <label
            className="min-h-[44px] min-w-[44px] inline-flex items-center gap-1.5 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 px-3 py-1.5 text-xs font-medium"
            style={{
              borderColor: palette.borderColor,
              color: palette.textMuted,
            }}
            title="Select Reticle Guide Style"
          >
            <Crosshair className="w-3.5 h-3.5" style={{ color: orpColor }} />
            <span className="hidden sm:inline">Reticle:</span>
            <select
              aria-label="Quick Reticle Style"
              data-testid="quick-reticle-select"
              value={settings.reticleGuideStyle}
              onChange={(e) =>
                onUpdateSettings({
                  reticleGuideStyle: e.target.value as ReticleStyle,
                })
              }
              className="bg-transparent focus:outline-none cursor-pointer font-semibold min-h-[36px]"
              style={{ color: palette.textPrimary }}
            >
              {RETICLE_STYLE_OPTIONS.map((option) => (
                <option
                  key={option.id}
                  value={option.id}
                  className="bg-zinc-900 text-zinc-100"
                >
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          {/* Toggleable Centralization Lines & Reading Efficiency Pills */}
          {READING_EFFICIENCY_TOOLS.map((tool) => {
            const active = settings[tool.key];
            return (
              <button
                key={tool.key}
                type="button"
                title={tool.description}
                aria-pressed={active}
                data-testid={`quick-toggle-${tool.key}`}
                onClick={() => onUpdateSettings({ [tool.key]: !active })}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 px-3 py-1.5 text-xs font-medium transition-all active:scale-95"
                style={{
                  borderColor: active ? orpColor : palette.borderColor,
                  backgroundColor: active ? `${orpColor}1A` : undefined,
                  color: active ? palette.textPrimary : palette.textMuted,
                }}
              >
                {tool.shortLabel}
              </button>
            );
          })}

          {/* ORP & Bionic Quick Toggles */}
          <button
            type="button"
            title="Toggle ORP Center Color Accent"
            aria-pressed={settings.orpHighlightEnabled}
            data-testid="quick-toggle-orpHighlightEnabled"
            onClick={() =>
              onUpdateSettings({
                orpHighlightEnabled: !settings.orpHighlightEnabled,
              })
            }
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 px-3 py-1.5 text-xs font-medium transition-all active:scale-95"
            style={{
              borderColor: settings.orpHighlightEnabled
                ? orpColor
                : palette.borderColor,
              backgroundColor: settings.orpHighlightEnabled
                ? `${orpColor}1A`
                : undefined,
              color: settings.orpHighlightEnabled
                ? palette.textPrimary
                : palette.textMuted,
            }}
          >
            ORP
          </button>
          <button
            type="button"
            title="Toggle Bionic Word Stem Anchors"
            aria-pressed={settings.bionicModeEnabled}
            data-testid="quick-toggle-bionicModeEnabled"
            onClick={() =>
              onUpdateSettings({
                bionicModeEnabled: !settings.bionicModeEnabled,
              })
            }
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 px-3 py-1.5 text-xs font-medium transition-all active:scale-95"
            style={{
              borderColor: settings.bionicModeEnabled
                ? orpColor
                : palette.borderColor,
              backgroundColor: settings.bionicModeEnabled
                ? `${orpColor}1A`
                : undefined,
              color: settings.bionicModeEnabled
                ? palette.textPrimary
                : palette.textMuted,
            }}
          >
            Bionic
          </button>
          {onOpenQuiz && telemetry.totalWords > 0 && (
            <button
              type="button"
              title="Launch Retention Quiz & Log Comprehension Score"
              data-testid="quick-open-quiz-btn"
              onClick={onOpenQuiz}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 px-3 py-1.5 text-xs font-semibold transition-all active:scale-95"
              style={{
                borderColor: orpColor,
                backgroundColor: `${orpColor}18`,
                color: palette.textPrimary,
              }}
            >
              <Brain className="w-3.5 h-3.5" style={{ color: orpColor }} />
              Quiz
            </button>
          )}
        </div>
      )}

      {/* Ultra-subtle bottom edge progress line when showProgressBar is enabled */}
      {settings.showProgressBar && (
        <div
          className="absolute bottom-0 inset-x-0 h-[2px] pointer-events-none"
          style={{ backgroundColor: palette.borderColor }}
        >
          <div
            className="h-full transition-all duration-75"
            style={{
              width: `${Math.min(100, Math.max(0, telemetry.progressPercentage))}%`,
              backgroundColor: orpColor,
            }}
          />
        </div>
      )}
    </div>
  );
};

export default ReaderStage;
