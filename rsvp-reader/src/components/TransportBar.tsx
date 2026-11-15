import React from 'react';
import {
  PlaybackControls,
  PlaybackTelemetry,
  RSVPSettings,
} from '../types/rsvp';
import { THEME_PALETTES } from './ThemeProvider';
import {
  AlignLeft,
  Bookmark,
  ChevronFirst,
  ChevronLast,
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipBack,
  SkipForward,
} from 'lucide-react';

export interface TransportBarProps {
  telemetry: PlaybackTelemetry;
  controls: PlaybackControls;
  settings: RSVPSettings;
  isBookmarked?: boolean;
  onToggleBookmark: () => void;
  contextDrawerOpen: boolean;
  onToggleContextDrawer: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  hiddenInTheatre?: boolean;
}

export function formatTimeRemaining(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0:00';
  const totalSeconds = Math.ceil(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

export const TransportBar: React.FC<TransportBarProps> = ({
  telemetry,
  controls,
  settings,
  isBookmarked = false,
  onToggleBookmark,
  contextDrawerOpen,
  onToggleContextDrawer,
  isFullscreen,
  onToggleFullscreen,
  hiddenInTheatre = false,
}) => {
  const palette = THEME_PALETTES[settings.activeTheme] ?? THEME_PALETTES['oled-dark'];
  const orpColor = settings.orpAccentColor || palette.orpAccent;
  const isPlaying = telemetry.state === 'PLAYING';

  const handleRestartClick = () => {
    if (telemetry.progressPercentage > 10) {
      if (window.confirm('Restart reading from the beginning of this document?')) {
        controls.restart();
      }
    } else {
      controls.restart();
    }
  };

  return (
    <footer
      className={`w-full backdrop-blur-md bg-neutral-900/80 border-t border-neutral-800/60 rounded-t-3xl shadow-2xl transition-all duration-300 z-20 ${
        hiddenInTheatre
          ? 'opacity-0 translate-y-3 pointer-events-none'
          : 'opacity-100 translate-y-0'
      }`}
      style={{
        borderColor: palette.borderColor,
        color: palette.textPrimary,
      }}
      data-testid="transport-bar"
    >
      {/* Subtle iOS Now-Playing Capsule Grabber Indicator */}
      <div className="w-10 h-1 bg-neutral-600/70 rounded-full mx-auto mt-2 mb-0.5 pointer-events-none" />

      <div className="max-w-6xl mx-auto px-3.5 sm:px-5 pt-1.5 pb-3 flex flex-col gap-2.5">
        {/* Top Row: Interactive iOS Scrubber & Word Counter / Time Remaining */}
        <div className="flex items-center gap-3 text-xs">
          <span
            className="font-mono tabular-nums whitespace-nowrap min-w-[88px] sm:min-w-[100px] text-[11px] sm:text-xs"
            style={{ color: palette.textMuted }}
          >
            <strong style={{ color: palette.textPrimary }}>
              {telemetry.totalWords > 0 ? telemetry.currentWordIndex + 1 : 0}
            </strong>{' '}
            / {telemetry.totalWords.toLocaleString()}
          </span>

          <div className="relative flex-1 flex items-center min-h-[32px]">
            <input
              type="range"
              min={0}
              max={Math.max(0, telemetry.totalWords - 1)}
              value={telemetry.currentWordIndex}
              onChange={(e) => controls.seekToIndex(Number(e.target.value))}
              onTouchStart={(e) => e.stopPropagation()}
              onTouchMove={(e) => e.stopPropagation()}
              onTouchEnd={(e) => e.stopPropagation()}
              disabled={telemetry.totalWords === 0}
              aria-label="Reading progress scrubber"
              className="w-full h-2 rounded-full cursor-pointer touch-pan-x"
              style={{
                accentColor: orpColor,
              }}
              data-testid="progress-scrubber"
            />
          </div>

          <div
            className="flex items-center gap-1.5 sm:gap-2 font-mono tabular-nums whitespace-nowrap min-w-[110px] sm:min-w-[125px] justify-end text-[11px] sm:text-xs"
            style={{ color: palette.textMuted }}
          >
            <span>{Math.round(telemetry.progressPercentage)}%</span>
            <span>•</span>
            <span title="Estimated time remaining at current WPM">
              -{formatTimeRemaining(telemetry.estimatedTimeRemainingMs)}
            </span>
          </div>
        </div>

        {/* Bottom Row: Thumb-Zone Transport Buttons, WPM Speed Stepper Pill, Ergonomic Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
          {/* Left / Center-Thumb: Primary Playback & Sentence/Paragraph Navigation */}
          <div className="flex items-center gap-1 sm:gap-1.5 mx-auto sm:mx-0">
            <button
              type="button"
              onClick={handleRestartClick}
              title="Restart from beginning (R)"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2.5 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 transition-all active:scale-95 hover:opacity-90"
              style={{
                color: palette.textMuted,
                borderColor: palette.borderColor,
              }}
              data-testid="restart-button"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => controls.skipParagraphBackward()}
              title="Previous paragraph (Shift + Left)"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2.5 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 transition-all active:scale-95 hover:opacity-90"
              style={{
                color: palette.textMuted,
                borderColor: palette.borderColor,
              }}
              data-testid="skip-paragraph-back-button"
            >
              <ChevronFirst className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() =>
                isPlaying ? controls.skipSentenceBackward() : controls.stepBackward(1)
              }
              title={
                isPlaying
                  ? 'Previous sentence (Left Arrow)'
                  : 'Step back 1 word (Left Arrow)'
              }
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2.5 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 transition-all active:scale-95 hover:opacity-90"
              style={{
                color: palette.textPrimary,
                borderColor: palette.borderColor,
              }}
              data-testid="step-backward-button"
            >
              <SkipBack className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => controls.togglePlay()}
              disabled={telemetry.totalWords === 0}
              title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
              className="min-h-[52px] min-w-[52px] flex items-center justify-center w-14 h-14 rounded-full text-white shadow-xl transition-transform active:scale-95 disabled:opacity-40 mx-1"
              style={{ backgroundColor: orpColor }}
              data-testid="play-pause-button"
            >
              {isPlaying ? (
                <Pause className="w-6 h-6 fill-current" />
              ) : (
                <Play className="w-6 h-6 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                isPlaying ? controls.skipSentenceForward() : controls.stepForward(1)
              }
              title={
                isPlaying
                  ? 'Next sentence (Right Arrow)'
                  : 'Step forward 1 word (Right Arrow)'
              }
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2.5 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 transition-all active:scale-95 hover:opacity-90"
              style={{
                color: palette.textPrimary,
                borderColor: palette.borderColor,
              }}
              data-testid="step-forward-button"
            >
              <SkipForward className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => controls.skipParagraphForward()}
              title="Next paragraph (Shift + Right)"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2.5 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 transition-all active:scale-95 hover:opacity-90"
              style={{
                color: palette.textMuted,
                borderColor: palette.borderColor,
              }}
              data-testid="skip-paragraph-forward-button"
            >
              <ChevronLast className="w-4 h-4" />
            </button>
          </div>

          {/* Center: iOS WPM Speed Slider & Stepper Pill */}
          <div
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 mx-auto sm:mx-0"
            style={{
              borderColor: palette.borderColor,
            }}
            data-testid="wpm-stepper-pill"
          >
            <button
              type="button"
              onClick={() => controls.adjustWPM(-settings.wpmStepSize)}
              title={`Decrease speed by ${settings.wpmStepSize} WPM (Down Arrow)`}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl hover:opacity-80 active:scale-95 transition-all"
              style={{ color: palette.textMuted }}
              data-testid="wpm-decrease-button"
            >
              <Minus className="w-4 h-4" />
            </button>

            <input
              type="range"
              min={50}
              max={2000}
              step={25}
              value={telemetry.currentWPM}
              onChange={(e) => controls.setWPM(Number(e.target.value))}
              aria-label="Target WPM Speed"
              className="w-20 sm:w-28 h-1.5 cursor-pointer"
              style={{ accentColor: orpColor }}
            />

            <button
              type="button"
              onClick={() => controls.adjustWPM(settings.wpmStepSize)}
              title={`Increase speed by ${settings.wpmStepSize} WPM (Up Arrow)`}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl hover:opacity-80 active:scale-95 transition-all"
              style={{ color: palette.textMuted }}
              data-testid="wpm-increase-button"
            >
              <Plus className="w-4 h-4" />
            </button>

            <span
              className="font-mono text-xs font-semibold tabular-nums min-w-[68px] text-right pr-1"
              style={{ color: palette.textPrimary }}
            >
              {telemetry.currentWPM} <span className="font-normal opacity-60">WPM</span>
            </span>
          </div>

          {/* Right: Bookmark, Context Drawer, Fullscreen */}
          <div className="flex items-center gap-1.5 mx-auto sm:mx-0">
            <button
              type="button"
              onClick={onToggleBookmark}
              title="Bookmark current word (B)"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-2xl text-xs font-semibold backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 transition-all active:scale-95"
              style={{
                borderColor: isBookmarked ? orpColor : palette.borderColor,
                backgroundColor: isBookmarked ? `${orpColor}18` : undefined,
                color: isBookmarked ? orpColor : palette.textPrimary,
              }}
              data-testid="transport-bookmark-button"
            >
              <Bookmark
                className="w-4 h-4"
                fill={isBookmarked ? 'currentColor' : 'none'}
              />
              <span className="hidden sm:inline">Bookmark</span>
            </button>

            <button
              type="button"
              onClick={onToggleContextDrawer}
              title="Toggle surrounding context drawer (C)"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-2xl text-xs font-semibold backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 transition-all active:scale-95"
              style={{
                borderColor: contextDrawerOpen ? orpColor : palette.borderColor,
                backgroundColor: contextDrawerOpen ? `${orpColor}18` : undefined,
                color: contextDrawerOpen ? orpColor : palette.textPrimary,
              }}
              data-testid="transport-context-button"
            >
              <AlignLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Context</span>
            </button>

            <button
              type="button"
              onClick={onToggleFullscreen}
              title="Toggle fullscreen / theatre mode (F)"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2.5 rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 transition-all active:scale-95"
              style={{
                borderColor: palette.borderColor,
                color: palette.textPrimary,
              }}
              data-testid="transport-fullscreen-button"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default TransportBar;
