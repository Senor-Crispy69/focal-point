export {
  MIN_WPM,
  MAX_WPM,
  DEFAULT_RAMP_UP_WORDS,
  COLD_START_SPEED_FACTOR,
  clampWpm,
  calculateBaseDelayMs,
  calculateTokenDelayMultiplier,
  calculateRampUpFactor,
  calculateWordDelayMs,
  calculateEstimatedTimeRemainingMs,
} from './delayCalculator';

export {
  usePlaybackEngine,
  type UsePlaybackEngineOptions,
  type UsePlaybackEngineResult,
} from './usePlaybackEngine';
