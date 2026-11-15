import type { PunctuationType, RSVPSettings, RSVPToken } from '../types/rsvp';

export const MIN_WPM = 50;
export const MAX_WPM = 2000;
export const DEFAULT_RAMP_UP_WORDS = 6;
export const COLD_START_SPEED_FACTOR = 0.6;

/**
 * Clamps a WPM value to the supported [50, 2000] range.
 */
export function clampWpm(wpm: number): number {
  if (!Number.isFinite(wpm)) {
    return 350;
  }
  return Math.max(MIN_WPM, Math.min(MAX_WPM, Math.round(wpm)));
}

/**
 * Computes the base millisecond delay per word for a given WPM.
 * Formula: 60000 / Math.max(50, Math.min(2000, wpm))
 */
export function calculateBaseDelayMs(wpm: number): number {
  const safeWpm = Number.isFinite(wpm) ? Math.max(MIN_WPM, Math.min(MAX_WPM, wpm)) : 350;
  return 60000 / safeWpm;
}

const PUNCTUATION_EXTRA_PAUSE: Record<PunctuationType, number> = {
  'none': 0,
  'comma': 0.6,
  'semicolon': 0.6,
  'sentence-end': 1.4,
  'paragraph-break': 2.0,
};

export type TokenDelayInput = Pick<
  RSVPToken,
  'cleanLength' | 'punctuationType' | 'isNumeric'
> &
  Partial<Pick<RSVPToken, 'hasAsterisk' | 'hasExtraPeriodComma' | 'raw'>>;

export type TokenDelaySettings = Partial<
  Pick<
    RSVPSettings,
    | 'punctuationDelayMultiplier'
    | 'longWordDelayEnabled'
    | 'useConversionSymbols'
    | 'asteriskSlowdownEnabled'
    | 'asteriskDelayMultiplier'
    | 'commaSlowdownEnabled'
    | 'commaDelayMultiplier'
  >
>;

/**
 * Computes the cognitive delay multiplier for an individual token based on:
 * - Base multiplier: 1.0
 * - Long word (> 8 clean chars, when longWordDelayEnabled !== false): +0.1 per char above 8
 * - Numeric/alphanumeric (isNumeric === true): at least 1.5x
 * - Punctuation multipliers (scaled by punctuationDelayMultiplier ?? 1.0):
 *   - 'comma': adjustable via commaDelayMultiplier (default 1.6x, or 1.0x if commaSlowdownEnabled === false)
 *   - 'semicolon': 1.6x
 *   - 'sentence-end': 2.4x
 *   - 'paragraph-break': 3.0x
 * - Conversion symbol slowdowns (when useConversionSymbols !== false):
 *   - extra comma after period (`.,`): adds (commaDelayMultiplier - 1.0) * punctScale when commaSlowdownEnabled !== false
 *   - asterisk (`*`): adds (asteriskDelayMultiplier - 1.0) when asteriskSlowdownEnabled !== false
 */
export function calculateTokenDelayMultiplier(
  token: TokenDelayInput,
  settings?: TokenDelaySettings
): number {
  let multiplier = 1.0;

  const longWordEnabled = settings?.longWordDelayEnabled !== false;
  if (longWordEnabled && token.cleanLength > 8) {
    multiplier += (token.cleanLength - 8) * 0.1;
  }

  if (token.isNumeric) {
    multiplier = Math.max(multiplier, 1.5);
  }

  const punctScale = settings?.punctuationDelayMultiplier ?? 1.0;
  const commaSlowdownEnabled = settings?.commaSlowdownEnabled !== false;
  const commaExtra = Math.max(0, (settings?.commaDelayMultiplier ?? 1.6) - 1.0);

  if (token.punctuationType === 'comma') {
    if (commaSlowdownEnabled && commaExtra > 0) {
      multiplier += commaExtra * punctScale;
    }
  } else {
    const punctExtra = PUNCTUATION_EXTRA_PAUSE[token.punctuationType] ?? 0;
    if (punctExtra > 0) {
      multiplier += punctExtra * punctScale;
    }
  }

  const useSymbols = settings?.useConversionSymbols !== false;
  const hasAsterisk =
    token.hasAsterisk ?? (typeof token.raw === 'string' && token.raw.includes('*'));
  const hasExtraPeriodComma =
    token.hasExtraPeriodComma ??
    (token.punctuationType !== 'comma' &&
      typeof token.raw === 'string' &&
      /[.!?…],+$/.test(token.raw.replace(/["'“”‘’)\]}»`>*]+$/, '')));

  if (useSymbols && hasExtraPeriodComma && commaSlowdownEnabled && commaExtra > 0) {
    multiplier += commaExtra * punctScale;
  }

  const asteriskSlowdownEnabled = settings?.asteriskSlowdownEnabled !== false;
  if (useSymbols && hasAsterisk && asteriskSlowdownEnabled) {
    const asteriskExtra = Math.max(0, (settings?.asteriskDelayMultiplier ?? 2.0) - 1.0);
    multiplier += asteriskExtra;
  }

  return Math.round(multiplier * 1000) / 1000;
}

/**
 * Computes the cold-start acceleration speed factor over the first `rampUpWords` words after hitting Play.
 * Linearly ramps speed factor from 0.6 (at word 0) to 1.0 (at word `rampUpWords`).
 * The word delay divides by this factor (`delayMs = baseDelayMs * tokenMultiplier / speedFactor`).
 */
export function calculateRampUpFactor(
  wordsSincePlay: number,
  rampUpEnabled: boolean,
  rampUpWords: number = DEFAULT_RAMP_UP_WORDS
): number {
  if (!rampUpEnabled || rampUpWords <= 0 || wordsSincePlay >= rampUpWords) {
    return 1.0;
  }
  const safeWords = Math.max(0, wordsSincePlay);
  const progress = safeWords / rampUpWords;
  const factor = COLD_START_SPEED_FACTOR + (1.0 - COLD_START_SPEED_FACTOR) * progress;
  return Math.round(factor * 10000) / 10000;
}

/**
 * Computes the exact display duration in milliseconds for the active token (or multi-word chunk).
 */
export function calculateWordDelayMs(
  token: RSVPToken,
  targetWpm: number,
  wordsSincePlay: number,
  settings: RSVPSettings,
  chunkMultiplier?: number
): number {
  const baseDelayMs = calculateBaseDelayMs(targetWpm);
  const tokenMultiplier = calculateTokenDelayMultiplier(token, settings);

  const effectiveMultiplier =
    chunkMultiplier !== undefined && Number.isFinite(chunkMultiplier) && chunkMultiplier > 0
      ? tokenMultiplier === 1.0
        ? chunkMultiplier
        : Math.max(tokenMultiplier, chunkMultiplier)
      : tokenMultiplier;

  const rampUpFactor = calculateRampUpFactor(
    wordsSincePlay,
    settings.rampUpEnabled,
    settings.rampUpWords ?? DEFAULT_RAMP_UP_WORDS
  );

  const delayMs = (baseDelayMs * effectiveMultiplier) / rampUpFactor;
  return Math.round(delayMs * 1000) / 1000;
}

/**
 * Accurately sums the weighted delays of all remaining tokens from `currentIndex` to the end of the document.
 */
export function calculateEstimatedTimeRemainingMs(
  tokens: RSVPToken[],
  currentIndex: number,
  targetWpm: number,
  settings: RSVPSettings
): number {
  if (!tokens || tokens.length === 0 || currentIndex >= tokens.length) {
    return 0;
  }

  const startIdx = Math.max(0, Math.floor(currentIndex));
  const baseDelayMs = calculateBaseDelayMs(targetWpm);
  let totalMs = 0;

  for (let i = startIdx; i < tokens.length; i++) {
    const tokenMultiplier = calculateTokenDelayMultiplier(tokens[i], settings);
    totalMs += baseDelayMs * tokenMultiplier;
  }

  return Math.round(totalMs * 1000) / 1000;
}
