import { useEffect, useRef, useState, useCallback } from 'react';
import type React from 'react';
import type { PlaybackControls, PlaybackState, PlaybackTelemetry } from '../types/rsvp';

export type ShortcutCategory = 'playback' | 'navigation' | 'speed' | 'view';

export interface ShortcutDefinition {
  id: string;
  keys: string[];
  label: string;
  description: string;
  category: ShortcutCategory;
}

export interface GestureDefinition {
  id: string;
  gesture: string;
  zone: string;
  label: string;
  description: string;
}

export const DEFAULT_SHORTCUT_DEFINITIONS: ShortcutDefinition[] = [
  // Playback
  {
    id: 'toggle-play',
    keys: ['Space'],
    label: 'Play / Pause',
    description: 'Toggle active RSVP stream playback or pause on the current word.',
    category: 'playback',
  },
  {
    id: 'restart-session',
    keys: ['R'],
    label: 'Restart Session',
    description: 'Reset reading position to word 0 (prompts for confirmation if past 10% progress).',
    category: 'playback',
  },
  {
    id: 'escape-action',
    keys: ['Esc'],
    label: 'Pause / Close Overlays',
    description: 'Close active modals or drawers, exit fullscreen mode, or pause playback.',
    category: 'playback',
  },

  // Navigation
  {
    id: 'step-word-or-sentence-back',
    keys: ['←'],
    label: 'Step Word / Prev Sentence',
    description: 'Step back 1 word when paused, skip to previous sentence when playing, or hold to scrub.',
    category: 'navigation',
  },
  {
    id: 'step-word-or-sentence-forward',
    keys: ['→'],
    label: 'Step Word / Next Sentence',
    description: 'Step forward 1 word when paused, skip to next sentence when playing, or hold to scrub.',
    category: 'navigation',
  },
  {
    id: 'skip-paragraph-back',
    keys: ['Shift', '←'],
    label: 'Previous Paragraph',
    description: 'Jump backward to the start of the previous paragraph boundary.',
    category: 'navigation',
  },
  {
    id: 'skip-paragraph-forward',
    keys: ['Shift', '→'],
    label: 'Next Paragraph',
    description: 'Jump forward to the start of the next paragraph boundary.',
    category: 'navigation',
  },
  {
    id: 'toggle-bookmark',
    keys: ['B'],
    label: 'Toggle Bookmark',
    description: 'Save or remove a bookmark at the current word index with surrounding context.',
    category: 'navigation',
  },

  // Speed
  {
    id: 'wpm-increase-small',
    keys: ['↑'],
    label: 'Increase Speed (+25 WPM)',
    description: 'Increment target reading speed by 25 words per minute.',
    category: 'speed',
  },
  {
    id: 'wpm-decrease-small',
    keys: ['↓'],
    label: 'Decrease Speed (-25 WPM)',
    description: 'Decrement target reading speed by 25 words per minute.',
    category: 'speed',
  },
  {
    id: 'wpm-increase-large',
    keys: ['Shift', '↑'],
    label: 'Boost Speed (+100 WPM)',
    description: 'Increment target reading speed by 100 words per minute.',
    category: 'speed',
  },
  {
    id: 'wpm-decrease-large',
    keys: ['Shift', '↓'],
    label: 'Reduce Speed (-100 WPM)',
    description: 'Decrement target reading speed by 100 words per minute.',
    category: 'speed',
  },

  // View
  {
    id: 'toggle-fullscreen',
    keys: ['F'],
    label: 'Fullscreen / Theatre Mode',
    description: 'Toggle distraction-free fullscreen theatre view.',
    category: 'view',
  },
  {
    id: 'toggle-context-drawer',
    keys: ['C'],
    label: 'Context Drawer',
    description: 'Toggle the surrounding paragraph context overlay drawer.',
    category: 'view',
  },
  {
    id: 'toggle-cheatsheet',
    keys: ['?', '/'],
    label: 'Shortcut Cheatsheet',
    description: 'Open or close this keyboard shortcut and touch gesture reference modal.',
    category: 'view',
  },
];

export const DEFAULT_GESTURE_DEFINITIONS: GestureDefinition[] = [
  {
    id: 'tap-center',
    gesture: 'Single Tap',
    zone: 'Center Stage',
    label: 'Play / Pause',
    description: 'Tap the center of the reading stage to toggle playback.',
  },
  {
    id: 'double-tap-left',
    gesture: 'Double Tap',
    zone: 'Left Edge (30%)',
    label: 'Rewind 10 Words',
    description: 'Quickly double-tap the left side of the stage to rewind 10 words.',
  },
  {
    id: 'double-tap-right',
    gesture: 'Double Tap',
    zone: 'Right Edge (30%)',
    label: 'Fast-Forward 10 Words',
    description: 'Quickly double-tap the right side of the stage to skip ahead 10 words.',
  },
  {
    id: 'swipe-vertical-right',
    gesture: 'Vertical Swipe',
    zone: 'Right Edge (30%)',
    label: 'Adjust Target WPM',
    description: 'Drag up or down along the right edge to smoothly increase or decrease WPM.',
  },
  {
    id: 'wheel-scrub',
    gesture: 'Mouse Wheel / Trackpad',
    zone: 'Stage or Transport Bar',
    label: 'Word-by-Word Scrub',
    description: 'Scroll up/left to step backward or down/right to step forward through words.',
  },
];

/**
 * Determines whether a keyboard event originated inside an editable input,
 * textarea, select, contenteditable element, or a blocking text-input modal.
 */
export function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') {
    return false;
  }

  const el = target as HTMLElement;
  const tagName = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';

  if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT') {
    return true;
  }

  if (el.isContentEditable) {
    return true;
  }

  if (typeof el.getAttribute === 'function') {
    const contentEditableAttr = el.getAttribute('contenteditable');
    if (contentEditableAttr === 'true' || contentEditableAttr === '' || contentEditableAttr === 'plaintext-only') {
      return true;
    }
    if (el.getAttribute('data-hotkey-ignore') === 'true') {
      return true;
    }
  }

  if (typeof el.closest === 'function') {
    const editableAncestor = el.closest(
      'input, textarea, select, [contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"], [data-hotkey-ignore="true"]'
    );
    if (editableAncestor) {
      return true;
    }
  }

  return false;
}

export interface UseHotkeysOptions {
  /** Whether keyboard shortcuts are active (e.g., when reader view is active). Defaults to true. */
  enabled?: boolean;
  /** Alias for enabled. */
  isActive?: boolean;
  /** Whether a blocking text-input modal is currently open. */
  isModalOpen?: boolean;
  /** Alias for isModalOpen. */
  isInputModalOpen?: boolean;
  /** Optional grouped PlaybackControls object from the engine. */
  controls?: Partial<PlaybackControls>;
  /** Optional grouped PlaybackTelemetry object from the engine. */
  telemetry?: Partial<PlaybackTelemetry>;
  /** Current playback state (overrides telemetry.state if provided). */
  playbackState?: PlaybackState;
  /** Explicit boolean flag for whether playback is currently running. */
  isPlaying?: boolean;
  /** Current reading progress percentage (0 - 100). */
  progressPercentage?: number;
  /** Current word index. */
  currentWordIndex?: number;

  // Direct callbacks (used if provided, or falls back to `controls` methods)
  togglePlay?: () => void;
  onTogglePlay?: () => void;
  play?: () => void;
  onPlay?: () => void;
  pause?: () => void;
  onPause?: () => void;
  restart?: () => void;
  onRestart?: () => void;
  /** Triggered when pressing R while progressPercentage > 10. */
  onConfirmRestart?: () => void;
  onRequestRestartConfirm?: () => void;

  stepForward?: (words?: number) => void;
  onStepForward?: (words?: number) => void;
  stepBackward?: (words?: number) => void;
  onStepBackward?: (words?: number) => void;
  skipSentenceForward?: () => void;
  onSkipSentenceForward?: () => void;
  skipSentenceBackward?: () => void;
  onSkipSentenceBackward?: () => void;
  skipParagraphForward?: () => void;
  onSkipParagraphForward?: () => void;
  skipParagraphBackward?: () => void;
  onSkipParagraphBackward?: () => void;
  adjustWPM?: (delta: number) => void;
  onAdjustWPM?: (delta: number) => void;

  // View & UI callbacks
  onToggleFullscreen?: () => void;
  toggleFullscreen?: () => void;
  onToggleContextDrawer?: () => void;
  toggleContextDrawer?: () => void;
  onToggleBookmark?: (wordIndex?: number) => void;
  toggleBookmark?: (wordIndex?: number) => void;
  onToggleCheatsheet?: () => void;
  toggleCheatsheet?: () => void;
  onEscape?: () => void;
  onCloseOverlays?: () => void;

  // Scrubbing lifecycle callbacks
  onScrubStart?: (direction: 'forward' | 'backward') => void;
  onScrubEnd?: () => void;
}

export interface UseHotkeysResult {
  isScrubbing: boolean;
  scrubDirection: 'forward' | 'backward' | null;
  scrubSpeedMultiplier: number;
  isRestartConfirmPending: boolean;
  confirmRestart: () => void;
  cancelRestart: () => void;
}

export function useHotkeys(options: UseHotkeysOptions = {}): UseHotkeysResult {
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubDirection, setScrubDirection] = useState<'forward' | 'backward' | null>(null);
  const [scrubSpeedMultiplier, setScrubSpeedMultiplier] = useState(1);
  const [isRestartConfirmPending, setIsRestartConfirmPending] = useState(false);

  const optionsRef = useRef<UseHotkeysOptions>(options);
  optionsRef.current = options;

  const holdStartTimeRef = useRef<number | null>(null);
  const lastScrubTickRef = useRef<number>(0);
  const activeScrubKeyRef = useRef<'ArrowLeft' | 'ArrowRight' | null>(null);
  const restartConfirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearRestartConfirmTimer = useCallback(() => {
    if (restartConfirmTimerRef.current !== null) {
      clearTimeout(restartConfirmTimerRef.current);
      restartConfirmTimerRef.current = null;
    }
  }, []);

  const executeRestart = useCallback(() => {
    const opts = optionsRef.current;
    const fn = opts.onRestart ?? opts.restart ?? opts.controls?.restart;
    fn?.();
  }, []);

  const confirmRestart = useCallback(() => {
    clearRestartConfirmTimer();
    setIsRestartConfirmPending(false);
    executeRestart();
  }, [clearRestartConfirmTimer, executeRestart]);

  const cancelRestart = useCallback(() => {
    clearRestartConfirmTimer();
    setIsRestartConfirmPending(false);
  }, [clearRestartConfirmTimer]);

  const endScrubbing = useCallback(() => {
    if (activeScrubKeyRef.current !== null) {
      activeScrubKeyRef.current = null;
      holdStartTimeRef.current = null;
      lastScrubTickRef.current = 0;
      setIsScrubbing(false);
      setScrubDirection(null);
      setScrubSpeedMultiplier(1);
      optionsRef.current.onScrubEnd?.();
    }
  }, []);

  useEffect(() => {
    const isEnabled = (options.enabled ?? options.isActive ?? true) !== false;
    if (!isEnabled) {
      endScrubbing();
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      const opts = optionsRef.current;
      const enabled = (opts.enabled ?? opts.isActive ?? true) !== false;
      if (!enabled) return;

      // Always ignore events originating from text inputs, textareas, selects, or contenteditable nodes
      if (isEditableEventTarget(event.target)) {
        return;
      }

      const blockingModal = Boolean(opts.isModalOpen ?? opts.isInputModalOpen);
      const key = event.key;

      // Escape is always handled even if a modal/drawer is open
      if (key === 'Escape') {
        event.preventDefault();
        if (isRestartConfirmPending) {
          cancelRestart();
          return;
        }
        const escapeCb = opts.onEscape ?? opts.onCloseOverlays;
        if (escapeCb) {
          escapeCb();
        }
        const state = opts.playbackState ?? opts.telemetry?.state;
        const playing = opts.isPlaying ?? state === 'PLAYING';
        if (playing) {
          const pauseFn = opts.onPause ?? opts.pause ?? opts.controls?.pause;
          pauseFn?.();
        }
        return;
      }

      // Allow '?' or '/' to toggle the shortcut cheatsheet unless a blocking input modal is open
      if ((key === '?' || key === '/') && !event.metaKey && !event.ctrlKey && !event.altKey) {
        if (!blockingModal) {
          event.preventDefault();
          const toggleSheet = opts.onToggleCheatsheet ?? opts.toggleCheatsheet;
          toggleSheet?.();
        }
        return;
      }

      // If a blocking modal is open, ignore remaining reader shortcuts
      if (blockingModal) {
        return;
      }

      // Ignore modified shortcuts (Cmd/Ctrl/Alt + key) so browser shortcuts work normally
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }

      const state = opts.playbackState ?? opts.telemetry?.state;
      const isPlaying = opts.isPlaying ?? state === 'PLAYING';
      const progress = opts.progressPercentage ?? opts.telemetry?.progressPercentage ?? 0;
      const wordIndex = opts.currentWordIndex ?? opts.telemetry?.currentWordIndex ?? 0;

      // Space: Toggle Play / Pause
      if (key === ' ' || event.code === 'Space') {
        event.preventDefault();
        const toggleFn = opts.onTogglePlay ?? opts.togglePlay ?? opts.controls?.togglePlay;
        if (toggleFn) {
          toggleFn();
        } else if (isPlaying) {
          (opts.onPause ?? opts.pause ?? opts.controls?.pause)?.();
        } else {
          (opts.onPlay ?? opts.play ?? opts.controls?.play)?.();
        }
        return;
      }

      // ArrowLeft / ArrowRight navigation & accelerated hold-scrubbing
      if (key === 'ArrowLeft' || key === 'ArrowRight') {
        event.preventDefault();
        const isForward = key === 'ArrowRight';
        const direction: 'forward' | 'backward' = isForward ? 'forward' : 'backward';

        // Shift + ArrowLeft / ArrowRight: Skip by 1 paragraph
        if (event.shiftKey) {
          if (isForward) {
            const skipParaFwd =
              opts.onSkipParagraphForward ??
              opts.skipParagraphForward ??
              opts.controls?.skipParagraphForward;
            skipParaFwd?.();
          } else {
            const skipParaBwd =
              opts.onSkipParagraphBackward ??
              opts.skipParagraphBackward ??
              opts.controls?.skipParagraphBackward;
            skipParaBwd?.();
          }
          return;
        }

        const stepFwd = opts.onStepForward ?? opts.stepForward ?? opts.controls?.stepForward;
        const stepBwd = opts.onStepBackward ?? opts.stepBackward ?? opts.controls?.stepBackward;
        const skipSentFwd =
          opts.onSkipSentenceForward ??
          opts.skipSentenceForward ??
          opts.controls?.skipSentenceForward;
        const skipSentBwd =
          opts.onSkipSentenceBackward ??
          opts.skipSentenceBackward ??
          opts.controls?.skipSentenceBackward;

        // Key-repeat held scrubbing with smooth acceleration
        if (event.repeat) {
          const now = performance.now();
          if (activeScrubKeyRef.current !== key || holdStartTimeRef.current === null) {
            activeScrubKeyRef.current = key;
            holdStartTimeRef.current = now;
            lastScrubTickRef.current = 0;
            setIsScrubbing(true);
            setScrubDirection(direction);
            setScrubSpeedMultiplier(1);
            opts.onScrubStart?.(direction);
          }

          const heldMs = now - holdStartTimeRef.current;
          // Throttle repeat ticks to ~45ms for smooth visual pacing
          if (now - lastScrubTickRef.current < 45) {
            return;
          }
          lastScrubTickRef.current = now;

          let multiplier = 1;
          if (heldMs > 3000) {
            multiplier = 10;
          } else if (heldMs > 1600) {
            multiplier = 5;
          } else if (heldMs > 700) {
            multiplier = 2;
          }
          setScrubSpeedMultiplier(multiplier);

          if (isForward) {
            stepFwd?.(multiplier);
          } else {
            stepBwd?.(multiplier);
          }
          return;
        }

        // Single press (non-repeat)
        if (isPlaying) {
          if (isForward) {
            if (skipSentFwd) {
              skipSentFwd();
            } else {
              stepFwd?.(1);
            }
          } else {
            if (skipSentBwd) {
              skipSentBwd();
            } else {
              stepBwd?.(1);
            }
          }
        } else {
          if (isForward) {
            stepFwd?.(1);
          } else {
            stepBwd?.(1);
          }
        }
        return;
      }

      // ArrowUp / ArrowDown: Adjust WPM (+25 / -25, or +100 / -100 with Shift)
      if (key === 'ArrowUp' || key === 'ArrowDown') {
        event.preventDefault();
        const baseDelta = event.shiftKey ? 100 : 25;
        const signedDelta = key === 'ArrowUp' ? baseDelta : -baseDelta;
        const adjustFn = opts.onAdjustWPM ?? opts.adjustWPM ?? opts.controls?.adjustWPM;
        adjustFn?.(signedDelta);
        return;
      }

      // r / R: Restart session from index 0 (confirm if progressPercentage > 10)
      if (key === 'r' || key === 'R') {
        event.preventDefault();
        if (progress > 10) {
          const customConfirm = opts.onConfirmRestart ?? opts.onRequestRestartConfirm;
          if (customConfirm) {
            customConfirm();
            return;
          }
          if (isRestartConfirmPending) {
            confirmRestart();
          } else {
            setIsRestartConfirmPending(true);
            clearRestartConfirmTimer();
            restartConfirmTimerRef.current = setTimeout(() => {
              setIsRestartConfirmPending(false);
            }, 4000);
          }
        } else {
          cancelRestart();
          executeRestart();
        }
        return;
      }

      // f / F: Toggle Fullscreen / Theatre mode
      if (key === 'f' || key === 'F') {
        event.preventDefault();
        const toggleFs = opts.onToggleFullscreen ?? opts.toggleFullscreen;
        toggleFs?.();
        return;
      }

      // c / C: Toggle surrounding Context Drawer overlay
      if (key === 'c' || key === 'C') {
        event.preventDefault();
        const toggleDrawer = opts.onToggleContextDrawer ?? opts.toggleContextDrawer;
        toggleDrawer?.();
        return;
      }

      // b / B: Toggle bookmark at currentWordIndex
      if (key === 'b' || key === 'B') {
        event.preventDefault();
        const toggleBm = opts.onToggleBookmark ?? opts.toggleBookmark;
        toggleBm?.(wordIndex);
        return;
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        endScrubbing();
      }
    };

    const handleWindowBlur = () => {
      endScrubbing();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [
    options.enabled,
    options.isActive,
    isRestartConfirmPending,
    cancelRestart,
    clearRestartConfirmTimer,
    confirmRestart,
    endScrubbing,
    executeRestart,
  ]);

  useEffect(() => {
    return () => {
      clearRestartConfirmTimer();
    };
  }, [clearRestartConfirmTimer]);

  return {
    isScrubbing,
    scrubDirection,
    scrubSpeedMultiplier,
    isRestartConfirmPending,
    confirmRestart,
    cancelRestart,
  };
}

export interface UseWheelScrubOptions {
  /** Whether wheel scrubbing is enabled. Defaults to true. */
  enabled?: boolean;
  /** Optional ref to attach non-passive wheel listener directly. */
  targetRef?: React.RefObject<HTMLElement | null>;
  /** Optional PlaybackControls object. */
  controls?: Partial<PlaybackControls>;
  /** Direct callback to step forward by N words. */
  stepForward?: (words?: number) => void;
  onStepForward?: (words?: number) => void;
  /** Direct callback to step backward by N words. */
  stepBackward?: (words?: number) => void;
  onStepBackward?: (words?: number) => void;
  /** Accumulated wheel delta threshold per word step (default: 24). */
  deltaThreshold?: number;
  /** Minimum ms between consecutive wheel step actions (default: 30ms). */
  throttleMs?: number;
  /** Debounce ms before ending wheel scrub state after scrolling stops (default: 180ms). */
  debounceMs?: number;
  /** Optional callbacks when wheel scrubbing starts/ends. */
  onScrubStart?: () => void;
  onScrubEnd?: () => void;
}

export interface UseWheelScrubResult {
  onWheel: (event: React.WheelEvent | WheelEvent) => void;
  isWheelScrubbing: boolean;
}

export function useWheelScrub(options: UseWheelScrubOptions = {}): UseWheelScrubResult {
  const [isWheelScrubbing, setIsWheelScrubbing] = useState(false);
  const optionsRef = useRef<UseWheelScrubOptions>(options);
  optionsRef.current = options;

  const accumulatedDeltaRef = useRef<number>(0);
  const lastStepTimeRef = useRef<number>(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isScrubbingRef = useRef<boolean>(false);

  const handleWheel = useCallback((event: React.WheelEvent | WheelEvent) => {
    const opts = optionsRef.current;
    if (opts.enabled === false) return;

    const primaryDelta =
      Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
    if (primaryDelta === 0) return;

    if (event.cancelable) {
      event.preventDefault();
    }

    const threshold = opts.deltaThreshold ?? 24;
    const throttleMs = opts.throttleMs ?? 30;
    const debounceMs = opts.debounceMs ?? 180;

    if (!isScrubbingRef.current) {
      isScrubbingRef.current = true;
      setIsWheelScrubbing(true);
      opts.onScrubStart?.();
    }

    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      isScrubbingRef.current = false;
      accumulatedDeltaRef.current = 0;
      setIsWheelScrubbing(false);
      optionsRef.current.onScrubEnd?.();
    }, debounceMs);

    accumulatedDeltaRef.current += primaryDelta;
    const now = performance.now();

    if (now - lastStepTimeRef.current < throttleMs) {
      return;
    }

    const absAccum = Math.abs(accumulatedDeltaRef.current);
    // Support both discrete mouse wheels and smooth trackpads
    const rawSteps = absAccum >= threshold ? Math.floor(absAccum / threshold) : 1;
    if (absAccum < threshold * 0.4) {
      return;
    }

    const steps = Math.min(5, Math.max(1, rawSteps));
    const isForward = accumulatedDeltaRef.current > 0;
    accumulatedDeltaRef.current = 0;
    lastStepTimeRef.current = now;

    if (isForward) {
      const fwd = opts.onStepForward ?? opts.stepForward ?? opts.controls?.stepForward;
      fwd?.(steps);
    } else {
      const bwd = opts.onStepBackward ?? opts.stepBackward ?? opts.controls?.stepBackward;
      bwd?.(steps);
    }
  }, []);

  useEffect(() => {
    const el = options.targetRef?.current;
    if (!el || options.enabled === false) return;

    const listener = (e: WheelEvent) => handleWheel(e);
    el.addEventListener('wheel', listener, { passive: false });
    return () => {
      el.removeEventListener('wheel', listener);
    };
  }, [options.targetRef, options.enabled, handleWheel]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  return {
    onWheel: handleWheel,
    isWheelScrubbing,
  };
}

export interface UseTouchGesturesOptions {
  /** Whether touch gestures are enabled. Defaults to true. */
  enabled?: boolean;
  /** Optional ref to attach touch listeners directly. */
  targetRef?: React.RefObject<HTMLElement | null>;
  /** Optional PlaybackControls object. */
  controls?: Partial<PlaybackControls>;
  /** Direct callback for center single-tap Play/Pause. */
  togglePlay?: () => void;
  onTogglePlay?: () => void;
  /** Direct callback for fast-forwarding words on right-edge double-tap. */
  stepForward?: (words?: number) => void;
  onStepForward?: (words?: number) => void;
  /** Direct callback for rewinding words on left-edge double-tap. */
  stepBackward?: (words?: number) => void;
  onStepBackward?: (words?: number) => void;
  /** Direct callback for right-edge vertical swipe WPM adjustment. */
  adjustWPM?: (delta: number) => void;
  onAdjustWPM?: (delta: number) => void;
  /** Words to skip on left/right edge double-tap (default: 10). */
  doubleTapSkipWords?: number;
  /** WPM step per vertical swipe increment (default: 25). */
  wpmSwipeStep?: number;
}

export type TouchGestureAction =
  | 'tap-center-play-pause'
  | 'double-tap-left-rewind'
  | 'double-tap-right-forward'
  | 'swipe-right-wpm'
  | null;

export interface UseTouchGesturesResult {
  onTouchStart: (event: React.TouchEvent | TouchEvent) => void;
  onTouchMove: (event: React.TouchEvent | TouchEvent) => void;
  onTouchEnd: (event: React.TouchEvent | TouchEvent) => void;
  onTouchCancel: () => void;
  isSwipingWPM: boolean;
  lastGesture: TouchGestureAction;
}

interface TouchSession {
  startX: number;
  startY: number;
  lastWpmStepY: number;
  startTime: number;
  zone: 'left' | 'center' | 'right';
  didSwipeWPM: boolean;
  didMoveTooMuch: boolean;
}

export function useTouchGestures(options: UseTouchGesturesOptions = {}): UseTouchGesturesResult {
  const [isSwipingWPM, setIsSwipingWPM] = useState(false);
  const [lastGesture, setLastGesture] = useState<TouchGestureAction>(null);

  const optionsRef = useRef<UseTouchGesturesOptions>(options);
  optionsRef.current = options;

  const sessionRef = useRef<TouchSession | null>(null);
  const lastEdgeTapRef = useRef<{ zone: 'left' | 'right'; time: number } | null>(null);

  const resolveTouchZone = (
    clientX: number,
    target: EventTarget | null
  ): 'left' | 'center' | 'right' => {
    let left = 0;
    let width = typeof window !== 'undefined' ? window.innerWidth || 375 : 375;

    if (target && typeof (target as HTMLElement).getBoundingClientRect === 'function') {
      const rect = (target as HTMLElement).getBoundingClientRect();
      if (rect.width > 0) {
        left = rect.left;
        width = rect.width;
      }
    }

    const ratio = (clientX - left) / width;
    if (ratio < 0.3) return 'left';
    if (ratio > 0.7) return 'right';
    return 'center';
  };

  const onTouchStart = useCallback((event: React.TouchEvent | TouchEvent) => {
    event.stopPropagation();
    const opts = optionsRef.current;
    if (opts.enabled === false) return;
    if (!event.touches || event.touches.length !== 1) return;

    const touch = event.touches[0];
    const zone = resolveTouchZone(touch.clientX, event.currentTarget ?? event.target);

    sessionRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      lastWpmStepY: touch.clientY,
      startTime: performance.now(),
      zone,
      didSwipeWPM: false,
      didMoveTooMuch: false,
    };
  }, []);

  const onTouchMove = useCallback((event: React.TouchEvent | TouchEvent) => {
    event.stopPropagation();
    if (event.cancelable) {
      event.preventDefault();
    }
    const opts = optionsRef.current;
    if (opts.enabled === false) return;
    const session = sessionRef.current;
    if (!session || !event.touches || event.touches.length !== 1) return;

    const touch = event.touches[0];
    const dx = touch.clientX - session.startX;
    const dy = touch.clientY - session.startY;

    if (Math.hypot(dx, dy) > 16) {
      session.didMoveTooMuch = true;
    }

    // Vertical swipe on right edge adjusts WPM
    if (session.zone === 'right') {
      const stepPx = 28;
      const deltaFromLastStep = session.lastWpmStepY - touch.clientY; // positive = swipe up = +WPM
      if (Math.abs(deltaFromLastStep) >= stepPx && Math.abs(dy) > Math.abs(dx) * 1.2) {
        const steps = Math.trunc(deltaFromLastStep / stepPx);
        session.lastWpmStepY -= steps * stepPx;
        session.didSwipeWPM = true;
        setIsSwipingWPM(true);
        setLastGesture('swipe-right-wpm');

        const wpmStep = opts.wpmSwipeStep ?? 25;
        const adjustFn = opts.onAdjustWPM ?? opts.adjustWPM ?? opts.controls?.adjustWPM;
        adjustFn?.(steps * wpmStep);
      }
    }
  }, []);

  const onTouchEnd = useCallback((event: React.TouchEvent | TouchEvent) => {
    event.stopPropagation();
    const opts = optionsRef.current;
    const session = sessionRef.current;
    sessionRef.current = null;
    setIsSwipingWPM(false);

    if (opts.enabled === false || !session) return;
    if (session.didSwipeWPM || session.didMoveTooMuch) return;

    const now = performance.now();
    const duration = now - session.startTime;
    if (duration > 400) return;

    const skipWords = opts.doubleTapSkipWords ?? 10;

    if (session.zone === 'center') {
      if (event.cancelable) {
        event.preventDefault();
      }
      setLastGesture('tap-center-play-pause');
      const toggleFn = opts.onTogglePlay ?? opts.togglePlay ?? opts.controls?.togglePlay;
      toggleFn?.();
      return;
    }

    // Left or Right edge: detect double-tap within 320ms
    const prevTap = lastEdgeTapRef.current;
    if (prevTap && prevTap.zone === session.zone && now - prevTap.time <= 320) {
      lastEdgeTapRef.current = null;
      if (event.cancelable) {
        event.preventDefault();
      }
      if (session.zone === 'left') {
        setLastGesture('double-tap-left-rewind');
        const bwd = opts.onStepBackward ?? opts.stepBackward ?? opts.controls?.stepBackward;
        bwd?.(skipWords);
      } else {
        setLastGesture('double-tap-right-forward');
        const fwd = opts.onStepForward ?? opts.stepForward ?? opts.controls?.stepForward;
        fwd?.(skipWords);
      }
    } else {
      lastEdgeTapRef.current = { zone: session.zone, time: now };
    }
  }, []);

  const onTouchCancel = useCallback(() => {
    sessionRef.current = null;
    setIsSwipingWPM(false);
  }, []);

  useEffect(() => {
    const el = options.targetRef?.current;
    if (!el || options.enabled === false) return;

    const handleStart = (e: TouchEvent) => onTouchStart(e);
    const handleMove = (e: TouchEvent) => onTouchMove(e);
    const handleEnd = (e: TouchEvent) => onTouchEnd(e);
    const handleCancel = () => onTouchCancel();

    el.addEventListener('touchstart', handleStart, { passive: true });
    el.addEventListener('touchmove', handleMove, { passive: false });
    el.addEventListener('touchend', handleEnd, { passive: false });
    el.addEventListener('touchcancel', handleCancel);

    return () => {
      el.removeEventListener('touchstart', handleStart);
      el.removeEventListener('touchmove', handleMove);
      el.removeEventListener('touchend', handleEnd);
      el.removeEventListener('touchcancel', handleCancel);
    };
  }, [options.targetRef, options.enabled, onTouchStart, onTouchMove, onTouchEnd, onTouchCancel]);

  return {
    onTouchStart,
    onTouchMove,
    onTouchEnd,
    onTouchCancel,
    isSwipingWPM,
    lastGesture,
  };
}
