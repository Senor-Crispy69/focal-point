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
      className={`w-full border-t transition-all duration-300 z-20 ${
        hiddenInTheatre
          ? 'opacity-0 translate-y-3 pointer-events-none'
          : 'opacity-100 translate-y-0'
      }`}
      style={{
        backgroundColor: palette.bgSurface,
        borderColor: palette.borderColor,
        color: palette.textPrimary,
      }}
      data-testid="transport-bar"
    >
      <div className="max-w-6xl mx-auto px-4 py-3 flex flex-col gap-2.5">
        {/* Top Row: Interactive Progress Scrubber & Word Counter / Time Remaining */}
        <div className="flex items-center gap-3 text-xs">
          <span
            className="font-mono tabular-nums whitespace-nowrap min-w-[95px]"
            style={{ color: palette.textMuted }}
          >
            <strong style={{ color: palette.textPrimary }}>
              {telemetry.totalWords > 0 ? telemetry.currentWordIndex + 1 : 0}
            </strong>{' '}
            / {telemetry.totalWords.toLocaleString()}
          </span>

          <div className="relative flex-1 flex items-center">
            <input
              type="range"
              min={0}
              max={Math.max(0, telemetry.totalWords - 1)}
              value={telemetry.currentWordIndex}
              onChange={(e) => controls.seekToIndex(Number(e.target.value))}
              disabled={telemetry.totalWords === 0}
              aria-label="Reading progress scrubber"
              className="w-full h-1.5 rounded-lg cursor-pointer"
              style={{
                accentColor: orpColor,
              }}
            />
          </div>

          <div
            className="flex items-center gap-2 font-mono tabular-nums whitespace-nowrap min-w-[125px] justify-end"
            style={{ color: palette.textMuted }}
          >
            <span>{Math.round(telemetry.progressPercentage)}%</span>
            <span>•</span>
            <span title="Estimated time remaining at current WPM">
              -{formatTimeRemaining(telemetry.estimatedTimeRemainingMs)}
            </span>
          </div>
        </div>

        {/* Bottom Row: Transport Buttons, WPM Speed Controls, Ergonomic Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Left: Transport & Sentence/Paragraph Navigation */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleRestartClick}
              title="Restart from beginning (R)"
              className="p-2 rounded-lg transition-colors hover:opacity-80"
              style={{ color: palette.textMuted }}
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => controls.skipParagraphBackward()}
              title="Previous paragraph (Shift + Left)"
              className="p-2 rounded-lg transition-colors hover:opacity-80"
              style={{ color: palette.textMuted }}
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
              className="p-2 rounded-lg transition-colors hover:opacity-80"
              style={{ color: palette.textPrimary }}
            >
              <SkipBack className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => controls.togglePlay()}
              disabled={telemetry.totalWords === 0}
              title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
              className="flex items-center justify-center w-10 h-10 rounded-full text-white shadow-md transition-transform active:scale-95 disabled:opacity-40"
              style={{ backgroundColor: orpColor }}
              data-testid="play-pause-button"
            >
              {isPlaying ? (
                <Pause className="w-5 h-5 fill-current" />
              ) : (
                <Play className="w-5 h-5 fill-current ml-0.5" />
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
              className="p-2 rounded-lg transition-colors hover:opacity-80"
              style={{ color: palette.textPrimary }}
            >
              <SkipForward className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => controls.skipParagraphForward()}
              title="Next paragraph (Shift + Right)"
              className="p-2 rounded-lg transition-colors hover:opacity-80"
              style={{ color: palette.textMuted }}
            >
              <ChevronLast className="w-4 h-4" />
            </button>
          </div>

          {/* Center: WPM Speed Slider & Stepper */}
          <div
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl border"
            style={{
              backgroundColor: palette.bgElevated,
              borderColor: palette.borderColor,
            }}
          >
            <button
              type="button"
              onClick={() => controls.adjustWPM(-settings.wpmStepSize)}
              title={`Decrease speed by ${settings.wpmStepSize} WPM (Down Arrow)`}
              className="p-1 rounded hover:opacity-80 transition-opacity"
              style={{ color: palette.textMuted }}
            >
              <Minus className="w-3.5 h-3.5" />
            </button>

            <input
              type="range"
              min={50}
              max={2000}
              step={25}
              value={telemetry.currentWPM}
              onChange={(e) => controls.setWPM(Number(e.target.value))}
              aria-label="Target WPM Speed"
              className="w-24 sm:w-32 h-1 cursor-pointer"
              style={{ accentColor: orpColor }}
            />

            <button
              type="button"
              onClick={() => controls.adjustWPM(settings.wpmStepSize)}
              title={`Increase speed by ${settings.wpmStepSize} WPM (Up Arrow)`}
              className="p-1 rounded hover:opacity-80 transition-opacity"
              style={{ color: palette.textMuted }}
            >
              <Plus className="w-3.5 h-3.5" />
            </button>

            <span
              className="font-mono text-xs font-semibold tabular-nums min-w-[68px] text-right"
              style={{ color: palette.textPrimary }}
            >
              {telemetry.currentWPM} <span className="font-normal opacity-60">WPM</span>
            </span>
          </div>

          {/* Right: Bookmark, Context Drawer, Fullscreen */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleBookmark}
              title="Bookmark current word (B)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors"
              style={{
                borderColor: isBookmarked ? orpColor : palette.borderColor,
                backgroundColor: isBookmarked ? `${orpColor}18` : palette.bgElevated,
                color: isBookmarked ? orpColor : palette.textPrimary,
              }}
            >
              <Bookmark
                className="w-3.5 h-3.5"
                fill={isBookmarked ? 'currentColor' : 'none'}
              />
              <span className="hidden sm:inline">Bookmark</span>
            </button>

            <button
              type="button"
              onClick={onToggleContextDrawer}
              title="Toggle surrounding context drawer (C)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors"
              style={{
                borderColor: contextDrawerOpen ? orpColor : palette.borderColor,
                backgroundColor: contextDrawerOpen ? `${orpColor}18` : palette.bgElevated,
                color: contextDrawerOpen ? orpColor : palette.textPrimary,
              }}
            >
              <AlignLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Context</span>
            </button>

            <button
              type="button"
              onClick={onToggleFullscreen}
              title="Toggle fullscreen / theatre mode (F)"
              className="p-2 rounded-lg border transition-colors"
              style={{
                borderColor: palette.borderColor,
                backgroundColor: palette.bgElevated,
                color: palette.textPrimary,
              }}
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
