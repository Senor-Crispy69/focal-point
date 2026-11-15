import type {
  IngestedDocument,
  PunctuationType,
  RSVPToken,
  TokenizedPayload,
} from '../types/rsvp';

const LEADING_PUNCT_REGEX = /^["'“”‘’(\[{<«¡¿`*]+/;
const TRAILING_PUNCT_REGEX = /["'“”‘’)\]}.,!?;:—–\-…>»`*]+$/;
const CLOSING_WRAPPER_REGEX = /["'“”‘’)\]}»`>*]+$/;
const URL_OR_EMAIL_REGEX =
  /^(?:https?:\/\/\S+|www\.\S+|[^\s@]+@[^\s@]+\.[^\s@]+)$/i;
const MULTI_PERIOD_ABBR_REGEX = /^(?:[A-Za-z]{1,3}\.){2,}$/;
const SINGLE_INITIAL_REGEX = /^[A-Z]\.$/;

const ABBREVIATIONS_LOWER = new Set<string>([
  'dr.',
  'mr.',
  'mrs.',
  'ms.',
  'prof.',
  'sr.',
  'jr.',
  'st.',
  'vs.',
  'v.',
  'etc.',
  'e.g.',
  'i.e.',
  'cf.',
  'al.',
  'et.',
  'viz.',
  'u.s.',
  'u.s.a.',
  'u.k.',
  'e.u.',
  'u.n.',
  'ph.d.',
  'm.d.',
  'b.a.',
  'm.a.',
  'b.s.',
  'm.s.',
  'j.d.',
  'd.d.s.',
  'esq.',
  'a.m.',
  'p.m.',
  'b.c.',
  'a.d.',
  'jan.',
  'feb.',
  'mar.',
  'apr.',
  'jun.',
  'jul.',
  'aug.',
  'sept.',
  'sep.',
  'oct.',
  'nov.',
  'dec.',
  'fig.',
  'no.',
  'nos.',
  'vol.',
  'vols.',
  'pp.',
  'p.',
  'ch.',
  'sec.',
  'inc.',
  'corp.',
  'ltd.',
  'co.',
  'llc.',
  'ave.',
  'blvd.',
  'rd.',
  'ln.',
  'mt.',
  'ft.',
  'gov.',
  'sen.',
  'rep.',
  'gen.',
  'col.',
  'maj.',
  'capt.',
  'lt.',
  'sgt.',
  'rev.',
  'hon.',
  'approx.',
  'min.',
  'max.',
  'dept.',
  'est.',
  'misc.',
  'assn.',
  'univ.',
]);

const PUNCTUATION_EXTRA_PAUSE: Record<PunctuationType, number> = {
  'none': 0,
  'comma': 0.6,
  'semicolon': 0.6,
  'sentence-end': 1.4,
  'paragraph-break': 2.0,
};

export interface AsyncTokenizeOptions {
  chunkSize?: number;
  onFirstChunkReady?: (partial: TokenizedPayload) => void;
  onProgress?: (percent: number) => void;
}

interface RawSplitPiece {
  raw: string;
  isCompoundContinuation: boolean;
}

function isUrlOrEmail(rawWord: string): boolean {
  const unwrapped = rawWord
    .replace(LEADING_PUNCT_REGEX, '')
    .replace(/["'“”‘’)\]}.,!?;:>»`]+$/, '');
  return URL_OR_EMAIL_REGEX.test(unwrapped);
}

/**
 * Checks whether a token (with any trailing closing quotes/brackets/commas stripped)
 * is a known abbreviation or multi-period acronym (e.g., Dr., U.S.A., e.g., Ph.D.).
 */
export function isAbbreviationToken(rawWord: string): boolean {
  const stripped = rawWord
    .replace(LEADING_PUNCT_REGEX, '')
    .replace(CLOSING_WRAPPER_REGEX, '')
    .replace(/[,;:!?]+$/, '');

  if (!stripped.endsWith('.')) {
    return false;
  }

  const lower = stripped.toLowerCase();
  if (ABBREVIATIONS_LOWER.has(lower)) {
    return true;
  }

  if (MULTI_PERIOD_ABBR_REGEX.test(stripped)) {
    return true;
  }

  if (SINGLE_INITIAL_REGEX.test(stripped)) {
    return true;
  }

  return false;
}

function isAlphaNumericChar(ch: string | undefined): boolean {
  if (!ch) return false;
  const code = ch.charCodeAt(0);
  return (
    (code >= 48 && code <= 57) || // 0-9
    (code >= 65 && code <= 90) || // A-Z
    (code >= 97 && code <= 122) || // a-z
    code > 127 // non-ASCII letters
  );
}

/**
 * Splits a single whitespace-delimited token on internal em-dashes (`"wait—what"` -> `["wait—", "what"]`)
 * and compound hyphens (`"state-of-the-art"` -> `["state-", "of-", "the-", "art"]`),
 * while keeping negative numbers (`-3.14`), standalone dashes, URLs, and emails intact.
 */
export function splitCompoundToken(rawWord: string): RawSplitPiece[] {
  if (!rawWord) {
    return [];
  }

  if (
    isUrlOrEmail(rawWord) ||
    /^[-—–]+$/.test(rawWord) ||
    /^[-—–]+\$?\d/.test(rawWord)
  ) {
    return [{ raw: rawWord, isCompoundContinuation: false }];
  }

  // Step 1: Split on internal em-dashes (—) keeping trailing em-dash on left piece
  const emDashPieces: string[] = [];
  if (rawWord.includes('—')) {
    let start = 0;
    for (let i = 0; i < rawWord.length; i++) {
      if (rawWord[i] === '—' && i > start && i < rawWord.length - 1) {
        // If multiple consecutive em-dashes exist, include them on the left token
        while (i + 1 < rawWord.length - 1 && rawWord[i + 1] === '—') {
          i++;
        }
        if (i < rawWord.length - 1) {
          emDashPieces.push(rawWord.slice(start, i + 1));
          start = i + 1;
        }
      }
    }
    if (start < rawWord.length) {
      emDashPieces.push(rawWord.slice(start));
    }
  } else {
    emDashPieces.push(rawWord);
  }

  // Step 2: Split each piece on internal compound hyphens (-) between alphanumeric characters
  const finalPieces: string[] = [];
  for (let p = 0; p < emDashPieces.length; p++) {
    const piece = emDashPieces[p];
    if (!piece.includes('-') || /^[-—–]+\$?\d/.test(piece)) {
      finalPieces.push(piece);
      continue;
    }

    let start = 0;
    for (let i = 0; i < piece.length; i++) {
      if (
        piece[i] === '-' &&
        i > start &&
        i < piece.length - 1 &&
        isAlphaNumericChar(piece[i - 1]) &&
        isAlphaNumericChar(piece[i + 1])
      ) {
        finalPieces.push(piece.slice(start, i + 1));
        start = i + 1;
      }
    }
    if (start < piece.length) {
      finalPieces.push(piece.slice(start));
    }
  }

  return finalPieces.map((raw, idx) => ({
    raw,
    isCompoundContinuation: idx < finalPieces.length - 1,
  }));
}

function computeTokenOrpAndBionic(rawWord: string): {
  cleanWord: string;
  cleanLength: number;
  leftPrefix: string;
  orpChar: string;
  rightSuffix: string;
  orpIndex: number;
  bionicPrefix: string;
  bionicSuffix: string;
} {
  if (!rawWord || rawWord.length === 0) {
    return {
      cleanWord: '',
      cleanLength: 0,
      leftPrefix: '',
      orpChar: '',
      rightSuffix: '',
      orpIndex: 0,
      bionicPrefix: '',
      bionicSuffix: '',
    };
  }

  const leadingMatch = rawWord.match(LEADING_PUNCT_REGEX);
  const leadingPunctCount = leadingMatch ? leadingMatch[0].length : 0;

  const withoutLeading = rawWord.slice(leadingPunctCount);
  const cleanWord = withoutLeading.replace(TRAILING_PUNCT_REGEX, '');
  const cleanLength = cleanWord.length;

  let orpIndex = 0;
  if (cleanLength > 0) {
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
    orpIndex = Math.min(rawWord.length - 1, leadingPunctCount + coreOrpIndex);
  }

  const leftPrefix = rawWord.slice(0, orpIndex);
  const orpChar = rawWord.charAt(orpIndex);
  const rightSuffix = rawWord.slice(orpIndex + 1);

  let bionicSplitPos: number;
  if (cleanLength === 0) {
    bionicSplitPos = Math.ceil(rawWord.length * 0.4);
  } else {
    const rootBoldCount = Math.ceil(cleanLength * 0.4);
    bionicSplitPos = Math.min(rawWord.length, leadingPunctCount + rootBoldCount);
  }

  const bionicPrefix = rawWord.slice(0, bionicSplitPos);
  const bionicSuffix = rawWord.slice(bionicSplitPos);

  return {
    cleanWord,
    cleanLength,
    leftPrefix,
    orpChar,
    rightSuffix,
    orpIndex,
    bionicPrefix,
    bionicSuffix,
  };
}

function computeDelayMultiplier(
  cleanLength: number,
  punctuationType: PunctuationType,
  isNumeric: boolean,
  hasAsterisk = false,
  hasExtraPeriodComma = false
): number {
  let multiplier = 1.0;

  if (cleanLength > 8) {
    multiplier += (cleanLength - 8) * 0.1;
  }

  if (isNumeric) {
    multiplier = Math.max(multiplier, 1.5);
  }

  const punctExtra = PUNCTUATION_EXTRA_PAUSE[punctuationType] ?? 0;
  if (punctExtra > 0) {
    multiplier += punctExtra;
  }

  if (hasExtraPeriodComma) {
    multiplier += PUNCTUATION_EXTRA_PAUSE.comma;
  }

  if (hasAsterisk) {
    multiplier += 1.0;
  }

  return Math.round(multiplier * 1000) / 1000;
}

function classifyLexicalPunctuation(
  rawWord: string,
  isCompoundContinuation: boolean
): {
  punctuationType: PunctuationType;
  isSentenceEnd: boolean;
  hasExtraPeriodComma: boolean;
} {
  if (isCompoundContinuation) {
    return {
      punctuationType: 'none',
      isSentenceEnd: false,
      hasExtraPeriodComma: false,
    };
  }

  const unwrapped = rawWord.replace(CLOSING_WRAPPER_REGEX, '');
  if (!unwrapped) {
    return {
      punctuationType: 'none',
      isSentenceEnd: false,
      hasExtraPeriodComma: false,
    };
  }

  // Check abbreviations and URLs/emails so their periods do not trigger false sentence-end pauses
  if (isAbbreviationToken(unwrapped) || isUrlOrEmail(unwrapped)) {
    if (unwrapped.endsWith(',')) {
      return {
        punctuationType: 'comma',
        isSentenceEnd: false,
        hasExtraPeriodComma: false,
      };
    }
    if (unwrapped.endsWith(';') || unwrapped.endsWith(':')) {
      return {
        punctuationType: 'semicolon',
        isSentenceEnd: false,
        hasExtraPeriodComma: false,
      };
    }
    if (/[!?…]+$/.test(unwrapped)) {
      return {
        punctuationType: 'sentence-end',
        isSentenceEnd: true,
        hasExtraPeriodComma: false,
      };
    }
    return {
      punctuationType: 'none',
      isSentenceEnd: false,
      hasExtraPeriodComma: false,
    };
  }

  // Extra comma placed immediately after a sentence-ending period (e.g. "word.,")
  if (/[.!?…],+$/.test(unwrapped)) {
    return {
      punctuationType: 'sentence-end',
      isSentenceEnd: true,
      hasExtraPeriodComma: true,
    };
  }

  // Decimal or currency ending in a digit (e.g., 3.14159, $1,250.00, 99.9%) is not a sentence end
  if (/[.!?…]+$/.test(unwrapped)) {
    return {
      punctuationType: 'sentence-end',
      isSentenceEnd: true,
      hasExtraPeriodComma: false,
    };
  }

  if (unwrapped.endsWith(',')) {
    return {
      punctuationType: 'comma',
      isSentenceEnd: false,
      hasExtraPeriodComma: false,
    };
  }

  if (unwrapped.endsWith(';') || unwrapped.endsWith(':')) {
    return {
      punctuationType: 'semicolon',
      isSentenceEnd: false,
      hasExtraPeriodComma: false,
    };
  }

  return {
    punctuationType: 'none',
    isSentenceEnd: false,
    hasExtraPeriodComma: false,
  };
}

function splitParagraphStrings(rawText: string): {
  paragraphs: string[];
  hasMultiParagraphBreak: boolean;
} {
  if (!rawText || typeof rawText !== 'string') {
    return { paragraphs: [], hasMultiParagraphBreak: false };
  }

  const normalized = rawText.replace(/\r\n?/g, '\n').trim();
  if (!normalized) {
    return { paragraphs: [], hasMultiParagraphBreak: false };
  }

  const hasBlankLineBreak = /\n\s*\n/.test(normalized);
  const rawParagraphs = normalized
    .split(/\n\s*\n+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  return {
    paragraphs: rawParagraphs,
    hasMultiParagraphBreak: hasBlankLineBreak || rawParagraphs.length > 1,
  };
}

/**
 * O(log n) binary-search helper to locate the next sentence or paragraph boundary index
 * strictly greater than `currentIndex`.
 */
export function findNextBoundaryIndex(
  boundaryIndices: number[],
  currentIndex: number
): number {
  if (!boundaryIndices || boundaryIndices.length === 0) {
    return Math.max(0, currentIndex);
  }

  let low = 0;
  let high = boundaryIndices.length - 1;
  let result = -1;

  while (low <= high) {
    const mid = (low + high) >>> 1;
    const candidate = boundaryIndices[mid];
    if (candidate > currentIndex) {
      result = candidate;
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }

  return result !== -1 ? result : boundaryIndices[boundaryIndices.length - 1];
}

/**
 * O(log n) binary-search helper to locate the previous sentence or paragraph boundary index
 * strictly less than `currentIndex`.
 */
export function findPrevBoundaryIndex(
  boundaryIndices: number[],
  currentIndex: number
): number {
  if (!boundaryIndices || boundaryIndices.length === 0) {
    return 0;
  }

  let low = 0;
  let high = boundaryIndices.length - 1;
  let result = -1;

  while (low <= high) {
    const mid = (low + high) >>> 1;
    const candidate = boundaryIndices[mid];
    if (candidate < currentIndex) {
      result = candidate;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return result !== -1 ? result : boundaryIndices[0];
}

/**
 * Synchronously tokenizes raw text into a full `TokenizedPayload` with pre-computed ORP,
 * Bionic prefixes/suffixes, cognitive delay multipliers, and sentence/paragraph boundary maps.
 */
export function tokenizeText(
  rawText: string,
  documentId = 'default-doc'
): TokenizedPayload {
  const { paragraphs, hasMultiParagraphBreak } = splitParagraphStrings(rawText);

  const tokens: RSVPToken[] = [];
  const sentenceStartIndices: number[] = [];
  const paragraphStartIndices: number[] = [];

  let globalIndex = 0;
  let sentenceIndex = 0;

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
    const paragraphText = paragraphs[pIdx];
    const whitespaceWords = paragraphText.split(/\s+/).filter((w) => w.length > 0);
    if (whitespaceWords.length === 0) {
      continue;
    }

    const pieces: RawSplitPiece[] = [];
    for (let w = 0; w < whitespaceWords.length; w++) {
      const expanded = splitCompoundToken(whitespaceWords[w]);
      for (let e = 0; e < expanded.length; e++) {
        pieces.push(expanded[e]);
      }
    }

    if (pieces.length === 0) {
      continue;
    }

    let nextIsSentenceStart = true;

    for (let i = 0; i < pieces.length; i++) {
      const piece = pieces[i];
      const isParagraphStart = i === 0;
      const isParagraphEnd = i === pieces.length - 1;
      const isSentenceStart = nextIsSentenceStart;

      const {
        cleanWord,
        cleanLength,
        leftPrefix,
        orpChar,
        rightSuffix,
        orpIndex,
        bionicPrefix,
        bionicSuffix,
      } = computeTokenOrpAndBionic(piece.raw);

      const isNumeric = /\d/.test(cleanWord) && !isUrlOrEmail(piece.raw);
      const hasAsterisk = piece.raw.includes('*');

      const classified = classifyLexicalPunctuation(
        piece.raw,
        piece.isCompoundContinuation
      );
      let { punctuationType, isSentenceEnd } = classified;
      const { hasExtraPeriodComma } = classified;

      if (isParagraphEnd) {
        isSentenceEnd = true;
        if (hasMultiParagraphBreak) {
          punctuationType = 'paragraph-break';
        }
      }

      const delayMultiplier = computeDelayMultiplier(
        cleanLength,
        punctuationType,
        isNumeric,
        hasAsterisk,
        hasExtraPeriodComma
      );

      const currentSentenceIndex = sentenceIndex;

      if (isParagraphStart) {
        paragraphStartIndices.push(globalIndex);
      }
      if (isSentenceStart) {
        sentenceStartIndices.push(globalIndex);
      }

      tokens.push({
        index: globalIndex,
        raw: piece.raw,
        cleanWord,
        cleanLength,
        leftPrefix,
        orpChar,
        rightSuffix,
        orpIndex,
        bionicPrefix,
        bionicSuffix,
        punctuationType,
        isNumeric,
        delayMultiplier,
        hasAsterisk,
        hasExtraPeriodComma,
        isSentenceStart,
        isSentenceEnd,
        isParagraphStart,
        isParagraphEnd,
        sentenceIndex: currentSentenceIndex,
        paragraphIndex: pIdx,
      });

      globalIndex++;

      if (isSentenceEnd) {
        sentenceIndex++;
        nextIsSentenceStart = true;
      } else {
        nextIsSentenceStart = false;
      }
    }
  }

  return {
    documentId,
    tokens,
    sentenceStartIndices,
    paragraphStartIndices,
    totalWords: tokens.length,
  };
}

/**
 * Synchronously tokenizes an `IngestedDocument` into a `TokenizedPayload`.
 */
export function tokenizeDocument(doc: IngestedDocument): TokenizedPayload {
  return tokenizeText(doc.rawText, doc.id);
}

/**
 * Asynchronously tokenizes an `IngestedDocument` in non-blocking chunks (default 1,000 tokens per slice),
 * firing `onFirstChunkReady` as soon as the first chunk is ready so playback can begin immediately
 * on large 150,000-word books without freezing the UI thread.
 */
export async function tokenizeDocumentAsync(
  doc: IngestedDocument,
  options?: AsyncTokenizeOptions
): Promise<TokenizedPayload> {
  const chunkSize = Math.max(100, options?.chunkSize ?? 1000);
  const { paragraphs, hasMultiParagraphBreak } = splitParagraphStrings(doc.rawText);

  const tokens: RSVPToken[] = [];
  const sentenceStartIndices: number[] = [];
  const paragraphStartIndices: number[] = [];

  // Pre-expand paragraphs into flat pieces with paragraph metadata so chunked yielding is exact
  interface ParagraphPieces {
    paragraphIndex: number;
    pieces: RawSplitPiece[];
  }

  const paragraphList: ParagraphPieces[] = [];
  let totalPieceCount = 0;

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
    const whitespaceWords = paragraphs[pIdx].split(/\s+/).filter((w) => w.length > 0);
    if (whitespaceWords.length === 0) continue;

    const pieces: RawSplitPiece[] = [];
    for (let w = 0; w < whitespaceWords.length; w++) {
      const expanded = splitCompoundToken(whitespaceWords[w]);
      for (let e = 0; e < expanded.length; e++) {
        pieces.push(expanded[e]);
      }
    }

    if (pieces.length > 0) {
      paragraphList.push({ paragraphIndex: pIdx, pieces });
      totalPieceCount += pieces.length;
    }
  }

  let globalIndex = 0;
  let sentenceIndex = 0;
  let tokensSinceYield = 0;
  let firstChunkFired = false;

  const fireFirstChunkIfNeeded = () => {
    if (!firstChunkFired && options?.onFirstChunkReady) {
      firstChunkFired = true;
      options.onFirstChunkReady({
        documentId: doc.id,
        tokens: tokens.slice(),
        sentenceStartIndices: sentenceStartIndices.slice(),
        paragraphStartIndices: paragraphStartIndices.slice(),
        totalWords: tokens.length,
      });
    }
  };

  for (let p = 0; p < paragraphList.length; p++) {
    const { paragraphIndex, pieces } = paragraphList[p];
    let nextIsSentenceStart = true;

    for (let i = 0; i < pieces.length; i++) {
      const piece = pieces[i];
      const isParagraphStart = i === 0;
      const isParagraphEnd = i === pieces.length - 1;
      const isSentenceStart = nextIsSentenceStart;

      const {
        cleanWord,
        cleanLength,
        leftPrefix,
        orpChar,
        rightSuffix,
        orpIndex,
        bionicPrefix,
        bionicSuffix,
      } = computeTokenOrpAndBionic(piece.raw);

      const isNumeric = /\d/.test(cleanWord) && !isUrlOrEmail(piece.raw);
      const hasAsterisk = piece.raw.includes('*');

      const classified = classifyLexicalPunctuation(
        piece.raw,
        piece.isCompoundContinuation
      );
      let { punctuationType, isSentenceEnd } = classified;
      const { hasExtraPeriodComma } = classified;

      if (isParagraphEnd) {
        isSentenceEnd = true;
        if (hasMultiParagraphBreak) {
          punctuationType = 'paragraph-break';
        }
      }

      const delayMultiplier = computeDelayMultiplier(
        cleanLength,
        punctuationType,
        isNumeric,
        hasAsterisk,
        hasExtraPeriodComma
      );

      if (isParagraphStart) {
        paragraphStartIndices.push(globalIndex);
      }
      if (isSentenceStart) {
        sentenceStartIndices.push(globalIndex);
      }

      tokens.push({
        index: globalIndex,
        raw: piece.raw,
        cleanWord,
        cleanLength,
        leftPrefix,
        orpChar,
        rightSuffix,
        orpIndex,
        bionicPrefix,
        bionicSuffix,
        punctuationType,
        isNumeric,
        delayMultiplier,
        hasAsterisk,
        hasExtraPeriodComma,
        isSentenceStart,
        isSentenceEnd,
        isParagraphStart,
        isParagraphEnd,
        sentenceIndex,
        paragraphIndex,
      });

      globalIndex++;
      tokensSinceYield++;

      if (isSentenceEnd) {
        sentenceIndex++;
        nextIsSentenceStart = true;
      } else {
        nextIsSentenceStart = false;
      }

      if (tokensSinceYield >= chunkSize) {
        tokensSinceYield = 0;
        fireFirstChunkIfNeeded();
        if (options?.onProgress && totalPieceCount > 0) {
          options.onProgress(Math.min(99, Math.round((globalIndex / totalPieceCount) * 100)));
        }
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
    }
  }

  fireFirstChunkIfNeeded();
  options?.onProgress?.(100);

  return {
    documentId: doc.id,
    tokens,
    sentenceStartIndices,
    paragraphStartIndices,
    totalWords: tokens.length,
  };
}
