import { DisplayChunk, RSVPToken } from '../types/rsvp';

const LEADING_PUNCT_REGEX = /^["'“”‘’(\[{<«¡¿`*]+/;
const TRAILING_PUNCT_REGEX = /["'“”‘’)\]}.,!?;:—\-…>»`*]+$/;

export interface OrpCalculationResult {
  orpIndex: number;
  cleanLength: number;
  leadingPunctCount: number;
}

export interface OrpTokenSplit {
  leftPrefix: string;
  orpChar: string;
  rightSuffix: string;
  orpIndex: number;
  cleanLength: number;
}

export interface BionicWordSplit {
  bionicPrefix: string;
  bionicSuffix: string;
}

export interface ContextWindowResult {
  tokens: RSVPToken[];
  startIndex: number;
  endIndex: number;
  activeIndex: number;
}

/**
 * Computes the deterministic Optimal Recognition Point (ORP) focal character index
 * based on the core word character count (ignoring leading quotes/brackets/parentheses
 * and trailing punctuation):
 *  - 1 char   -> core index 0
 *  - 2-5      -> core index 1
 *  - 6-9      -> core index 2
 *  - 10-13    -> core index 3
 *  - 14+      -> core index 4
 *
 * Offsets `orpIndex` by `leadingPunctCount` so leading quotes/brackets are never chosen
 * as the focal ORP letter (unless the token is purely punctuation, in which case index 0).
 */
export function calculateOrpIndex(word: string): OrpCalculationResult {
  if (!word || word.length === 0) {
    return {
      orpIndex: 0,
      cleanLength: 0,
      leadingPunctCount: 0,
    };
  }

  const leadingMatch = word.match(LEADING_PUNCT_REGEX);
  const leadingPunctCount = leadingMatch ? leadingMatch[0].length : 0;

  const withoutLeading = word.slice(leadingPunctCount);
  const coreWord = withoutLeading.replace(TRAILING_PUNCT_REGEX, '');
  const cleanLength = coreWord.length;

  // If the token is purely punctuation, fall back to index 0
  if (cleanLength === 0) {
    return {
      orpIndex: 0,
      cleanLength: 0,
      leadingPunctCount,
    };
  }

  let coreOrpIndex = 0;
  if (cleanLength === 1) {
    coreOrpIndex = 0;
  } else if (cleanLength <= 5) {
    coreOrpIndex = 1;
  } else if (cleanLength <= 9) {
    coreOrpIndex = 2;
  } else if (cleanLength <= 13) {
    coreOrpIndex = 3;
  } else {
    coreOrpIndex = 4;
  }

  const orpIndex = Math.min(word.length - 1, leadingPunctCount + coreOrpIndex);

  return {
    orpIndex,
    cleanLength,
    leadingPunctCount,
  };
}

/**
 * Splits a raw word token in O(1) time into `leftPrefix`, `orpChar`, and `rightSuffix`
 * around its deterministic ORP focal index.
 */
export function splitTokenByOrp(rawWord: string): OrpTokenSplit {
  if (!rawWord || rawWord.length === 0) {
    return {
      leftPrefix: '',
      orpChar: '',
      rightSuffix: '',
      orpIndex: 0,
      cleanLength: 0,
    };
  }

  const { orpIndex, cleanLength } = calculateOrpIndex(rawWord);
  const safeIndex = Math.min(Math.max(0, orpIndex), rawWord.length - 1);

  return {
    leftPrefix: rawWord.slice(0, safeIndex),
    orpChar: rawWord.charAt(safeIndex),
    rightSuffix: rawWord.slice(safeIndex + 1),
    orpIndex: safeIndex,
    cleanLength,
  };
}

/**
 * Bolds the initial 40% (`Math.ceil(cleanLength * 0.4)`) of the word's root letters
 * (including any leading punctuation in `bionicPrefix`) while leaving the remainder in `bionicSuffix`.
 */
export function splitBionicWord(rawWord: string): BionicWordSplit {
  if (!rawWord || rawWord.length === 0) {
    return {
      bionicPrefix: '',
      bionicSuffix: '',
    };
  }

  const { cleanLength, leadingPunctCount } = calculateOrpIndex(rawWord);

  if (cleanLength === 0) {
    const fallbackCount = Math.ceil(rawWord.length * 0.4);
    return {
      bionicPrefix: rawWord.slice(0, fallbackCount),
      bionicSuffix: rawWord.slice(fallbackCount),
    };
  }

  const rootBoldCount = Math.ceil(cleanLength * 0.4);
  const splitPos = Math.min(rawWord.length, leadingPunctCount + rootBoldCount);

  return {
    bionicPrefix: rawWord.slice(0, splitPos),
    bionicSuffix: rawWord.slice(splitPos),
  };
}

/**
 * Builds a 1, 2, or 3 word DisplayChunk starting at `startIndex`.
 * - For `chunkSize === 1`, returns the single token's precomputed ORP split and delayMultiplier.
 * - For `chunkSize > 1`, groups up to `chunkSize` consecutive tokens starting at `startIndex`,
 *   stopping immediately after any token with punctuation (`punctuationType !== 'none'`),
 *   `isSentenceEnd`, or `isParagraphEnd`, and never exceeding `maxCharWidth` (default 16 chars).
 */
export function buildDisplayChunk(
  tokens: RSVPToken[],
  startIndex: number,
  chunkSize: 1 | 2 | 3,
  maxCharWidth = 16
): DisplayChunk {
  if (!tokens || tokens.length === 0 || startIndex < 0 || startIndex >= tokens.length) {
    const safeStart = Math.max(0, startIndex);
    return {
      tokens: [],
      startIndex: safeStart,
      endIndex: safeStart,
      combinedRaw: '',
      leftPrefix: '',
      orpChar: '',
      rightSuffix: '',
      delayMultiplier: 1,
    };
  }

  const firstToken = tokens[startIndex];

  if (chunkSize === 1) {
    return {
      tokens: [firstToken],
      startIndex,
      endIndex: startIndex,
      combinedRaw: firstToken.raw,
      leftPrefix: firstToken.leftPrefix,
      orpChar: firstToken.orpChar,
      rightSuffix: firstToken.rightSuffix,
      delayMultiplier: firstToken.delayMultiplier,
    };
  }

  const chunkTokens: RSVPToken[] = [firstToken];
  let combinedRaw = firstToken.raw;

  const hasStoppingBoundary = (token: RSVPToken): boolean =>
    token.punctuationType !== 'none' ||
    token.isSentenceEnd ||
    token.isParagraphEnd ||
    Boolean(token.hasAsterisk) ||
    Boolean(token.hasExtraPeriodComma);

  if (!hasStoppingBoundary(firstToken)) {
    for (let offset = 1; offset < chunkSize; offset++) {
      const nextIdx = startIndex + offset;
      if (nextIdx >= tokens.length) {
        break;
      }

      const candidateToken = tokens[nextIdx];
      const candidateCombined = `${combinedRaw} ${candidateToken.raw}`;

      if (candidateCombined.length > maxCharWidth) {
        break;
      }

      chunkTokens.push(candidateToken);
      combinedRaw = candidateCombined;

      if (hasStoppingBoundary(candidateToken)) {
        break;
      }
    }
  }

  const endIndex = startIndex + chunkTokens.length - 1;

  if (chunkTokens.length === 1) {
    return {
      tokens: chunkTokens,
      startIndex,
      endIndex,
      combinedRaw: firstToken.raw,
      leftPrefix: firstToken.leftPrefix,
      orpChar: firstToken.orpChar,
      rightSuffix: firstToken.rightSuffix,
      delayMultiplier: firstToken.delayMultiplier,
    };
  }

  // Multi-word chunk ORP split: anchor near the optical center of the combined string
  // while ensuring the focal character is never an inter-word space.
  let focalIndex = Math.floor((combinedRaw.length - 1) * 0.38);
  const leadingMatch = combinedRaw.match(LEADING_PUNCT_REGEX);
  const leadingOffset = leadingMatch ? leadingMatch[0].length : 0;
  if (focalIndex < leadingOffset && leadingOffset < combinedRaw.length) {
    focalIndex = leadingOffset;
  }

  if (combinedRaw.charAt(focalIndex) === ' ') {
    if (focalIndex + 1 < combinedRaw.length && combinedRaw.charAt(focalIndex + 1) !== ' ') {
      focalIndex += 1;
    } else if (focalIndex > 0 && combinedRaw.charAt(focalIndex - 1) !== ' ') {
      focalIndex -= 1;
    }
  }

  const leftPrefix = combinedRaw.slice(0, focalIndex);
  const orpChar = combinedRaw.charAt(focalIndex);
  const rightSuffix = combinedRaw.slice(focalIndex + 1);

  const delayMultiplier = Number(
    chunkTokens.reduce((sum, token) => sum + token.delayMultiplier, 0).toFixed(4)
  );

  return {
    tokens: chunkTokens,
    startIndex,
    endIndex,
    combinedRaw,
    leftPrefix,
    orpChar,
    rightSuffix,
    delayMultiplier,
  };
}

/**
 * Extracts a sliding window of `+-radius` (default 50) words around `currentWordIndex`.
 */
export function getContextWindow(
  tokens: RSVPToken[],
  currentWordIndex: number,
  radius = 50
): ContextWindowResult {
  if (!tokens || tokens.length === 0) {
    return {
      tokens: [],
      startIndex: 0,
      endIndex: 0,
      activeIndex: 0,
    };
  }

  const safeRadius = Math.max(0, Math.floor(radius));
  const clampedActiveIndex = Math.min(Math.max(0, Math.floor(currentWordIndex)), tokens.length - 1);
  const startIndex = Math.max(0, clampedActiveIndex - safeRadius);
  const endIndex = Math.min(tokens.length - 1, clampedActiveIndex + safeRadius);

  return {
    tokens: tokens.slice(startIndex, endIndex + 1),
    startIndex,
    endIndex,
    activeIndex: clampedActiveIndex,
  };
}
