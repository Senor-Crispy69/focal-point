import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  DisplayChunk,
  PlaybackControls,
  PlaybackState,
  PlaybackTelemetry,
  RSVPSettings,
  RSVPToken,
  TokenizedPayload,
} from '../types/rsvp';
import { buildDisplayChunk } from '../ergonomics/orpEngine';
import {
  calculateEstimatedTimeRemainingMs,
  calculateTokenDelayMultiplier,
  calculateWordDelayMs,
  clampWpm,
} from './delayCalculator';

export interface UsePlaybackEngineOptions {
  /** Tokenized document payload (contains tokens, sentenceStartIndices, paragraphStartIndices). */
  payload?: TokenizedPayload | null;
  /** Alias for payload. */
  tokenizedPayload?: TokenizedPayload | null;
  /** Direct array of RSVPToken if payload is not passed. */
  tokens?: RSVPToken[];
  /** Explicit sentence boundary indices (overrides or supplements payload.sentenceStartIndices). */
  sentenceStartIndices?: number[];
  /** Explicit paragraph boundary indices (overrides or supplements payload.paragraphStartIndices). */
  paragraphStartIndices?: number[];
  /** Optional active document identifier used to reset/restore index on document switch. */
  documentId?: string | null;
  /** Active user settings. */
  settings: RSVPSettings;
  /** Optional starting word index when a document loads. */
  initialWordIndex?: number;
  /** Optional initial WPM override (defaults to settings.defaultWPM). */
  initialWPM?: number;
  /** Fired whenever currentWordIndex or playback state changes. */
  onWordIndexChange?: (wordIndex: number, totalWords: number, state: PlaybackState) => void;
  /** Alias for onWordIndexChange (matches recordPlaybackProgress signature). */
  onProgressChange?: (wordIndex: number, totalWords: number, state: PlaybackState) => void;
  /** Fired when playback state transitions. */
  onStateChange?: (state: PlaybackState) => void;
  /** Fired when playback advances automatically by N words during PLAYING. */
  onWordAdvance?: (wordsAdvanced: number, currentTargetWpm: number, newIndex: number) => void;
  /** Fired when user seeks or steps manually from one word index to another. */
  onSeek?: (fromIndex: number, toIndex: number) => void;
  /** Fired when target WPM is changed via setWPM or adjustWPM. */
  onWpmChange?: (wpm: number) => void;
  /** Fired when playback reaches the end of the document and transitions to FINISHED. */
  onComplete?: () => void;
  /** Alias for onComplete. */
  onFinish?: () => void;
}

export interface UsePlaybackEngineResult extends PlaybackControls, PlaybackTelemetry {
  controls: PlaybackControls;
  telemetry: PlaybackTelemetry;
  setScrubbing: (isScrubbing: boolean) => void;
}

/**
 * O(log n) binary search for the smallest boundary index strictly greater than `currentIndex`.
 * If no boundary exists after `currentIndex`, returns `Math.max(0, totalWords - 1)`.
 */
function findNextBoundary(
  boundaries: number[],
  currentIndex: number,
  totalWords: number
): number {
  if (totalWords <= 0) return 0;
  if (!boundaries || boundaries.length === 0) {
    return Math.min(totalWords - 1, currentIndex + 1);
  }

  let low = 0;
  let high = boundaries.length - 1;
  let result = -1;

  while (low <= high) {
    const mid = (low + high) >>> 1;
    if (boundaries[mid] > currentIndex) {
      result = boundaries[mid];
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }

  return result !== -1 ? Math.min(totalWords - 1, result) : Math.max(0, totalWords - 1);
}

/**
 * O(log n) binary search for the largest boundary index strictly less than `currentIndex`.
 * If no boundary exists before `currentIndex`, returns `0`.
 */
function findPrevBoundary(boundaries: number[], currentIndex: number): number {
  if (currentIndex <= 0 || !boundaries || boundaries.length === 0) {
    return 0;
  }

  let low = 0;
  let high = boundaries.length - 1;
  let result = 0;

  while (low <= high) {
    const mid = (low + high) >>> 1;
    if (boundaries[mid] < currentIndex) {
      result = boundaries[mid];
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return Math.max(0, result);
}

export function usePlaybackEngine(options: UsePlaybackEngineOptions): UsePlaybackEngineResult {
  const resolvedPayload = options.payload ?? options.tokenizedPayload ?? null;
  const tokens = useMemo<RSVPToken[]>(
    () => resolvedPayload?.tokens ?? options.tokens ?? [],
    [resolvedPayload, options.tokens]
  );

  const sentenceStartIndices = useMemo<number[]>(() => {
    if (options.sentenceStartIndices && options.sentenceStartIndices.length > 0) {
      return options.sentenceStartIndices;
    }
    if (resolvedPayload?.sentenceStartIndices && resolvedPayload.sentenceStartIndices.length > 0) {
      return resolvedPayload.sentenceStartIndices;
    }
    const derived: number[] = [];
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i].isSentenceStart || i === 0) {
        derived.push(i);
      }
    }
    return derived;
  }, [options.sentenceStartIndices, resolvedPayload, tokens]);

  const paragraphStartIndices = useMemo<number[]>(() => {
    if (options.paragraphStartIndices && options.paragraphStartIndices.length > 0) {
      return options.paragraphStartIndices;
    }
    if (resolvedPayload?.paragraphStartIndices && resolvedPayload.paragraphStartIndices.length > 0) {
      return resolvedPayload.paragraphStartIndices;
    }
    const derived: number[] = [];
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i].isParagraphStart || i === 0) {
        derived.push(i);
      }
    }
    return derived;
  }, [options.paragraphStartIndices, resolvedPayload, tokens]);

  const totalWords = tokens.length;
  const resolvedDocId = options.documentId ?? resolvedPayload?.documentId ?? null;

  const [state, setState] = useState<PlaybackState>('IDLE');
  const [currentWordIndex, setCurrentWordIndex] = useState<number>(() => {
    const init = options.initialWordIndex ?? 0;
    return totalWords > 0 ? Math.max(0, Math.min(totalWords - 1, Math.floor(init))) : 0;
  });
  const [currentWPM, setCurrentWPMState] = useState<number>(() =>
    clampWpm(options.initialWPM ?? options.settings.defaultWPM ?? 350)
  );
  const [wordsSincePlay, setWordsSincePlay] = useState<number>(0);

  // Mutable refs for the drift-compensated requestAnimationFrame loop
  const stateRef = useRef<PlaybackState>(state);
  stateRef.current = state;

  const indexRef = useRef<number>(currentWordIndex);
  indexRef.current = currentWordIndex;

  const wpmRef = useRef<number>(currentWPM);
  wpmRef.current = currentWPM;

  const wordsSincePlayRef = useRef<number>(wordsSincePlay);
  wordsSincePlayRef.current = wordsSincePlay;

  const tokensRef = useRef<RSVPToken[]>(tokens);
  tokensRef.current = tokens;

  const settingsRef = useRef<RSVPSettings>(options.settings);
  settingsRef.current = options.settings;

  const callbacksRef = useRef(options);
  callbacksRef.current = options;

  const rafIdRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number | null>(null);
  const accumulatedTimeRef = useRef<number>(0);
  const prevDocIdRef = useRef<string | null>(resolvedDocId);
  const prevDefaultWpmRef = useRef<number>(options.settings.defaultWPM);

  const cancelAnimationLoop = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    lastFrameTimeRef.current = null;
  }, []);

  const updateState = useCallback((nextState: PlaybackState) => {
    if (stateRef.current !== nextState) {
      stateRef.current = nextState;
      setState(nextState);
      callbacksRef.current.onStateChange?.(nextState);
    }
  }, []);

  const notifyProgress = useCallback(
    (wordIdx: number, total: number, pbState: PlaybackState) => {
      callbacksRef.current.onWordIndexChange?.(wordIdx, total, pbState);
      callbacksRef.current.onProgressChange?.(wordIdx, total, pbState);
    },
    []
  );

  // Sync WPM when settings.defaultWPM is updated externally
  useEffect(() => {
    const nextDefault = clampWpm(options.settings.defaultWPM);
    if (prevDefaultWpmRef.current !== nextDefault) {
      prevDefaultWpmRef.current = nextDefault;
      wpmRef.current = nextDefault;
      setCurrentWPMState(nextDefault);
    }
  }, [options.settings.defaultWPM]);

  // Reset playback state and clamp/restore index when switching documents
  useEffect(() => {
    if (prevDocIdRef.current !== resolvedDocId) {
      prevDocIdRef.current = resolvedDocId;
      cancelAnimationLoop();
      accumulatedTimeRef.current = 0;
      wordsSincePlayRef.current = 0;
      setWordsSincePlay(0);

      const initIdx = options.initialWordIndex ?? 0;
      const clampedIdx =
        tokens.length > 0 ? Math.max(0, Math.min(tokens.length - 1, Math.floor(initIdx))) : 0;
      indexRef.current = clampedIdx;
      setCurrentWordIndex(clampedIdx);
      updateState('IDLE');
    } else if (tokens.length > 0 && indexRef.current >= tokens.length) {
      const clampedIdx = tokens.length - 1;
      indexRef.current = clampedIdx;
      setCurrentWordIndex(clampedIdx);
    }
  }, [resolvedDocId, tokens.length, options.initialWordIndex, cancelAnimationLoop, updateState]);

  /**
   * Computes the DisplayChunk and delay in milliseconds for the token at `wordIdx`.
   */
  const computeStepConfig = useCallback(
    (
      wordIdx: number,
      tokenList: RSVPToken[],
      targetWpm: number,
      playedCount: number,
      currentSettings: RSVPSettings
    ): { delayMs: number; advanceCount: number } => {
      const token = tokenList[wordIdx];
      if (!token) {
        return { delayMs: 200, advanceCount: 1 };
      }

      const chunkSize = currentSettings.chunkSize ?? 1;
      if (chunkSize === 1) {
        const delayMs = calculateWordDelayMs(token, targetWpm, playedCount, currentSettings);
        return { delayMs, advanceCount: 1 };
      }

      const chunk = buildDisplayChunk(tokenList, wordIdx, chunkSize);
      const advanceCount = Math.max(1, chunk.tokens.length);
      const chunkMultiplier = chunk.tokens.reduce(
        (sum, t) => sum + calculateTokenDelayMultiplier(t, currentSettings),
        0
      );
      const delayMs = calculateWordDelayMs(
        token,
        targetWpm,
        playedCount,
        currentSettings,
        chunkMultiplier
      );

      return { delayMs, advanceCount };
    },
    []
  );

  // Drift-compensated requestAnimationFrame timing loop
  useEffect(() => {
    if (state !== 'PLAYING') {
      cancelAnimationLoop();
      return;
    }

    if (tokensRef.current.length === 0) {
      updateState('IDLE');
      return;
    }

    lastFrameTimeRef.current = performance.now();

    const tick = (now: number) => {
      if (stateRef.current !== 'PLAYING') {
        return;
      }

      const tokenList = tokensRef.current;
      const total = tokenList.length;
      if (total === 0) {
        updateState('IDLE');
        return;
      }

      const prevFrameTime = lastFrameTimeRef.current ?? now;
      // Cap single-frame delta at 250ms to prevent massive jumps when returning from a backgrounded tab
      const rawDelta = Math.max(0, now - prevFrameTime);
      const delta = Math.min(rawDelta, 250);
      lastFrameTimeRef.current = now;
      accumulatedTimeRef.current += delta;

      let currentIdx = indexRef.current;
      let playedCount = wordsSincePlayRef.current;
      let wordsAdvancedThisFrame = 0;
      let reachedEnd = false;

      while (currentIdx < total) {
        const { delayMs, advanceCount } = computeStepConfig(
          currentIdx,
          tokenList,
          wpmRef.current,
          playedCount,
          settingsRef.current
        );

        const safeDelayMs = Math.max(10, delayMs);
        if (accumulatedTimeRef.current < safeDelayMs) {
          break;
        }

        // Subtract exact word delay to preserve sub-frame remainder and prevent cumulative drift
        accumulatedTimeRef.current -= safeDelayMs;
        playedCount += advanceCount;
        wordsAdvancedThisFrame += advanceCount;

        const nextIdx = currentIdx + advanceCount;
        if (nextIdx >= total) {
          currentIdx = total - 1;
          reachedEnd = true;
          accumulatedTimeRef.current = 0;
          break;
        } else {
          currentIdx = nextIdx;
        }
      }

      if (wordsAdvancedThisFrame > 0) {
        indexRef.current = currentIdx;
        wordsSincePlayRef.current = playedCount;
        setCurrentWordIndex(currentIdx);
        setWordsSincePlay(playedCount);

        callbacksRef.current.onWordAdvance?.(
          wordsAdvancedThisFrame,
          wpmRef.current,
          currentIdx
        );

        if (reachedEnd) {
          cancelAnimationLoop();
          updateState('FINISHED');
          notifyProgress(currentIdx, total, 'FINISHED');
          callbacksRef.current.onComplete?.();
          callbacksRef.current.onFinish?.();
          return;
        } else {
          notifyProgress(currentIdx, total, 'PLAYING');
        }
      }

      rafIdRef.current = requestAnimationFrame(tick);
    };

    rafIdRef.current = requestAnimationFrame(tick);

    return () => {
      cancelAnimationLoop();
    };
  }, [state, cancelAnimationLoop, computeStepConfig, notifyProgress, updateState]);

  // Strict cleanup on unmount
  useEffect(() => {
    return () => {
      cancelAnimationLoop();
    };
  }, [cancelAnimationLoop]);

  const play = useCallback(() => {
    const total = tokensRef.current.length;
    if (total === 0) return;

    // If at the very end or FINISHED, restart from index 0
    if (indexRef.current >= total - 1 || stateRef.current === 'FINISHED') {
      indexRef.current = 0;
      setCurrentWordIndex(0);
    }

    accumulatedTimeRef.current = 0;
    wordsSincePlayRef.current = 0;
    setWordsSincePlay(0);
    lastFrameTimeRef.current = performance.now();

    updateState('PLAYING');
    notifyProgress(indexRef.current, total, 'PLAYING');
  }, [notifyProgress, updateState]);

  const pause = useCallback(() => {
    cancelAnimationLoop();
    accumulatedTimeRef.current = 0;
    if (stateRef.current === 'PLAYING' || stateRef.current === 'SCRUBBING') {
      updateState('PAUSED');
      notifyProgress(indexRef.current, tokensRef.current.length, 'PAUSED');
    }
  }, [cancelAnimationLoop, notifyProgress, updateState]);

  const togglePlay = useCallback(() => {
    if (stateRef.current === 'PLAYING') {
      pause();
    } else {
      play();
    }
  }, [pause, play]);

  const stop = useCallback(() => {
    cancelAnimationLoop();
    accumulatedTimeRef.current = 0;
    wordsSincePlayRef.current = 0;
    setWordsSincePlay(0);
    indexRef.current = 0;
    setCurrentWordIndex(0);
    updateState('IDLE');
    notifyProgress(0, tokensRef.current.length, 'IDLE');
  }, [cancelAnimationLoop, notifyProgress, updateState]);

  const restart = useCallback(() => {
    const prevIdx = indexRef.current;
    cancelAnimationLoop();
    accumulatedTimeRef.current = 0;
    wordsSincePlayRef.current = 0;
    setWordsSincePlay(0);
    indexRef.current = 0;
    setCurrentWordIndex(0);
    if (prevIdx !== 0) {
      callbacksRef.current.onSeek?.(prevIdx, 0);
    }
    updateState('IDLE');
    notifyProgress(0, tokensRef.current.length, 'IDLE');
  }, [cancelAnimationLoop, notifyProgress, updateState]);

  const seekToIndex = useCallback(
    (targetIndex: number) => {
      const total = tokensRef.current.length;
      if (total === 0) return;

      const clamped = Math.max(0, Math.min(total - 1, Math.floor(targetIndex)));
      const prevIdx = indexRef.current;

      accumulatedTimeRef.current = 0;
      lastFrameTimeRef.current = performance.now();

      indexRef.current = clamped;
      setCurrentWordIndex(clamped);

      if (clamped !== prevIdx) {
        callbacksRef.current.onSeek?.(prevIdx, clamped);
      }

      if (stateRef.current === 'FINISHED' && clamped < total - 1) {
        updateState('PAUSED');
        notifyProgress(clamped, total, 'PAUSED');
      } else {
        notifyProgress(clamped, total, stateRef.current);
      }
    },
    [notifyProgress, updateState]
  );

  const seekByProgress = useCallback(
    (percentage: number) => {
      const total = tokensRef.current.length;
      if (total === 0) return;
      const clampedPct = Math.max(0, Math.min(100, percentage));
      const targetIndex = Math.round((clampedPct / 100) * (total - 1));
      seekToIndex(targetIndex);
    },
    [seekToIndex]
  );

  const stepForward = useCallback(
    (words = 1) => {
      const step = Math.max(1, Math.floor(words));
      seekToIndex(indexRef.current + step);
    },
    [seekToIndex]
  );

  const stepBackward = useCallback(
    (words = 1) => {
      const step = Math.max(1, Math.floor(words));
      seekToIndex(indexRef.current - step);
    },
    [seekToIndex]
  );

  const skipSentenceForward = useCallback(() => {
    const nextIdx = findNextBoundary(
      sentenceStartIndices,
      indexRef.current,
      tokensRef.current.length
    );
    seekToIndex(nextIdx);
  }, [sentenceStartIndices, seekToIndex]);

  const skipSentenceBackward = useCallback(() => {
    const prevIdx = findPrevBoundary(sentenceStartIndices, indexRef.current);
    seekToIndex(prevIdx);
  }, [sentenceStartIndices, seekToIndex]);

  const skipParagraphForward = useCallback(() => {
    const nextIdx = findNextBoundary(
      paragraphStartIndices,
      indexRef.current,
      tokensRef.current.length
    );
    seekToIndex(nextIdx);
  }, [paragraphStartIndices, seekToIndex]);

  const skipParagraphBackward = useCallback(() => {
    const prevIdx = findPrevBoundary(paragraphStartIndices, indexRef.current);
    seekToIndex(prevIdx);
  }, [paragraphStartIndices, seekToIndex]);

  const setWPM = useCallback((wpm: number) => {
    const clamped = clampWpm(wpm);
    wpmRef.current = clamped;
    setCurrentWPMState(clamped);
    callbacksRef.current.onWpmChange?.(clamped);
  }, []);

  const adjustWPM = useCallback(
    (delta: number) => {
      setWPM(wpmRef.current + delta);
    },
    [setWPM]
  );

  const setScrubbing = useCallback(
    (isScrubbing: boolean) => {
      if (isScrubbing) {
        cancelAnimationLoop();
        accumulatedTimeRef.current = 0;
        updateState('SCRUBBING');
      } else if (stateRef.current === 'SCRUBBING') {
        updateState('PAUSED');
        notifyProgress(indexRef.current, tokensRef.current.length, 'PAUSED');
      }
    },
    [cancelAnimationLoop, notifyProgress, updateState]
  );

  const activeToken: RSVPToken | null = useMemo(() => {
    if (totalWords === 0 || currentWordIndex < 0 || currentWordIndex >= totalWords) {
      return null;
    }
    return tokens[currentWordIndex];
  }, [tokens, totalWords, currentWordIndex]);

  const activeChunk: DisplayChunk | null = useMemo(() => {
    if (!activeToken || totalWords === 0) {
      return null;
    }
    const chunkSize = options.settings.chunkSize ?? 1;
    return buildDisplayChunk(tokens, currentWordIndex, chunkSize);
  }, [activeToken, tokens, totalWords, currentWordIndex, options.settings.chunkSize]);

  const effectiveInstantWPM = useMemo(() => {
    if (!activeToken) return currentWPM;
    if (state !== 'PLAYING') return currentWPM;

    const wordsInChunk = activeChunk ? Math.max(1, activeChunk.tokens.length) : 1;
    const chunkMult =
      wordsInChunk > 1 && activeChunk
        ? activeChunk.tokens.reduce(
            (sum, t) => sum + calculateTokenDelayMultiplier(t, options.settings),
            0
          )
        : undefined;

    const delayMs = calculateWordDelayMs(
      activeToken,
      currentWPM,
      wordsSincePlay,
      options.settings,
      chunkMult
    );
    if (delayMs <= 0) return currentWPM;
    return Math.round((60000 / delayMs) * wordsInChunk);
  }, [activeToken, activeChunk, currentWPM, state, wordsSincePlay, options.settings]);

  const progressPercentage = useMemo(() => {
    if (totalWords <= 0) return 0;
    if (state === 'FINISHED') return 100;
    if (currentWordIndex <= 0 && state === 'IDLE') return 0;
    return Number(
      Math.min(100, Math.max(0, ((currentWordIndex + 1) / totalWords) * 100)).toFixed(2)
    );
  }, [currentWordIndex, totalWords, state]);

  const estimatedTimeRemainingMs = useMemo(() => {
    if (totalWords === 0 || state === 'FINISHED') return 0;
    return calculateEstimatedTimeRemainingMs(
      tokens,
      currentWordIndex,
      currentWPM,
      options.settings
    );
  }, [tokens, totalWords, currentWordIndex, currentWPM, options.settings, state]);

  const controls: PlaybackControls = useMemo(
    () => ({
      play,
      pause,
      togglePlay,
      stop,
      restart,
      seekToIndex,
      seekByProgress,
      stepForward,
      stepBackward,
      skipSentenceForward,
      skipSentenceBackward,
      skipParagraphForward,
      skipParagraphBackward,
      setWPM,
      adjustWPM,
    }),
    [
      play,
      pause,
      togglePlay,
      stop,
      restart,
      seekToIndex,
      seekByProgress,
      stepForward,
      stepBackward,
      skipSentenceForward,
      skipSentenceBackward,
      skipParagraphForward,
      skipParagraphBackward,
      setWPM,
      adjustWPM,
    ]
  );

  const telemetry: PlaybackTelemetry = useMemo(
    () => ({
      state,
      currentWordIndex,
      totalWords,
      currentWPM,
      effectiveInstantWPM,
      progressPercentage,
      estimatedTimeRemainingMs,
      activeToken,
      activeChunk,
    }),
    [
      state,
      currentWordIndex,
      totalWords,
      currentWPM,
      effectiveInstantWPM,
      progressPercentage,
      estimatedTimeRemainingMs,
      activeToken,
      activeChunk,
    ]
  );

  return {
    ...controls,
    ...telemetry,
    controls,
    telemetry,
    setScrubbing,
  };
}
