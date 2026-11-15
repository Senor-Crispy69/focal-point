import { HeadingAsteriskPlacement } from '../types/rsvp';
import { isAbbreviationToken, splitCompoundToken } from '../tokenizer/tokenizer';

export interface TextConversionOptions {
  addHeadingAsterisk: boolean;
  headingAsteriskPlacement: HeadingAsteriskPlacement;
  addLongSentenceComma: boolean;
  longSentenceWordThreshold: number;
}

export interface TextConversionResult {
  convertedText: string;
  headingsConverted: number;
  longSentencesConverted: number;
  totalSentences: number;
  wordCount: number;
}

export const DEFAULT_TEXT_CONVERSION_OPTIONS: TextConversionOptions = {
  addHeadingAsterisk: true,
  headingAsteriskPlacement: 'prefix',
  addLongSentenceComma: true,
  longSentenceWordThreshold: 18,
};

const CLOSING_WRAPPER_REGEX = /["'“”‘’)\]}»`>]+$/;
const URL_OR_EMAIL_REGEX =
  /^(?:https?:\/\/\S+|www\.\S+|[^\s@]+@[^\s@]+\.[^\s@]+)$/i;

const STRUCTURAL_HEADING_REGEX =
  /^(?:(?:Chapter|Part|Section|Book|Volume|Act|Scene)\s+(?:[0-9]+|[IVXLCDM]+|[A-Za-z]+)(?:\s*[:.—–-]\s*.*)?|(?:Prologue|Epilogue|Introduction|Preface|Foreword|Afterword|Appendix|Overview|Summary|Conclusion)(?:\s*[:.—–-]\s*.*)?|[IVXLCDM]{1,7}\.\s+[A-Z].{1,80}|[0-9]+(?:\.[0-9]+)*\.?\s+[A-Z].{1,80})$/i;

function isUrlOrEmailToken(rawWord: string): boolean {
  const unwrapped = rawWord
    .replace(/^["'“”‘’(\[{<«¡¿`*]+/, '')
    .replace(/["'“”‘’)\]}.,!?;:>»`*]+$/, '');
  return URL_OR_EMAIL_REGEX.test(unwrapped);
}

function stripHeadingDecorators(line: string): {
  core: string;
  isMarkdownHeading: boolean;
  isBulletOrQuote: boolean;
} {
  const trimmed = line.trim();
  if (!trimmed) {
    return { core: '', isMarkdownHeading: false, isBulletOrQuote: false };
  }

  // Markdown headings: # Heading
  const mdMatch = /^#{1,6}\s+(.+)$/.exec(trimmed);
  if (mdMatch) {
    const inner = mdMatch[1].replace(/^\*+/, '').replace(/\*+$/, '').trim();
    return {
      core: inner,
      isMarkdownHeading: inner.length > 0,
      isBulletOrQuote: false,
    };
  }

  // Bullet list items (* item, - item, + item) or blockquotes (> quote)
  if (/^(?:[-*+]\s+|>\s?)/.test(trimmed)) {
    return { core: trimmed, isMarkdownHeading: false, isBulletOrQuote: true };
  }

  // Strip prefix/suffix conversion asterisks without touching internal ones
  const stripped = trimmed.replace(/^\*+/, '').replace(/\*+$/, '').trim();
  return {
    core: stripped,
    isMarkdownHeading: false,
    isBulletOrQuote: false,
  };
}

/**
 * Determines whether a single line represents a heading or section title.
 */
export function isHeadingLine(
  line: string,
  prevLineEmpty: boolean,
  nextLineEmptyOrProse: boolean
): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;

  const { core, isMarkdownHeading, isBulletOrQuote } = stripHeadingDecorators(trimmed);
  if (isMarkdownHeading) return true;
  if (isBulletOrQuote || !core) return false;

  // Reject horizontal rules or pure punctuation lines
  if (/^[-*_=\s]+$/.test(core)) return false;

  const words = core.split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 10 || core.length > 80) {
    return false;
  }

  const endsWithTerminalPunct = /[.!?,;:\u2026]$/.test(core);

  if (STRUCTURAL_HEADING_REGEX.test(core) && !endsWithTerminalPunct) {
    return true;
  }

  if (
    prevLineEmpty &&
    nextLineEmptyOrProse &&
    !endsWithTerminalPunct &&
    /^[\p{Lu}0-9]/u.test(core)
  ) {
    return true;
  }

  return false;
}

function formatHeadingWithAsterisk(
  line: string,
  placement: HeadingAsteriskPlacement
): string {
  const { core } = stripHeadingDecorators(line);
  if (!core) return line;
  switch (placement) {
    case 'suffix':
      return `${core}*`;
    case 'both':
      return `*${core}*`;
    case 'prefix':
    default:
      return `*${core}`;
  }
}

function countWordsInRawToken(rawToken: string): number {
  const stripped = rawToken.replace(/^["'“”‘’(\[{<«¡¿`*—–\-]+|["'“”‘’)\]}.,!?;:—–\-…>»`*]+$/g, '');
  if (!stripped) return 0;
  return Math.max(1, splitCompoundToken(rawToken).length);
}

function convertParagraphSentences(
  paragraphLines: string[],
  addLongSentenceComma: boolean,
  threshold: number
): {
  lines: string[];
  longSentencesConverted: number;
  totalSentences: number;
} {
  let sentenceWordCount = 0;
  let longSentencesConverted = 0;
  let totalSentences = 0;

  const outputLines: string[] = [];

  for (let lineIdx = 0; lineIdx < paragraphLines.length; lineIdx++) {
    const line = paragraphLines[lineIdx];
    const parts = line.split(/(\s+)/);

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (!part || /^\s+$/.test(part)) continue;

      sentenceWordCount += countWordsInRawToken(part);

      const closingMatch = part.match(CLOSING_WRAPPER_REGEX);
      const closingWrappers = closingMatch ? closingMatch[0] : '';
      const core = closingWrappers ? part.slice(0, -closingWrappers.length) : part;

      if (!core) continue;

      // Skip abbreviations, multi-period acronyms, and URLs/emails
      if (isAbbreviationToken(core) || isUrlOrEmailToken(part)) {
        continue;
      }

      // Already converted with ., (e.g. word., or word.,")
      if (/(?:^|[^.])\.,$/.test(core)) {
        totalSentences++;
        if (addLongSentenceComma && sentenceWordCount >= threshold) {
          longSentencesConverted++;
        }
        sentenceWordCount = 0;
        continue;
      }

      // Single period sentence end (exclude ellipsis .. / ...)
      if (core.endsWith('.') && !core.endsWith('..')) {
        totalSentences++;
        if (addLongSentenceComma && sentenceWordCount >= threshold) {
          parts[i] = `${core},${closingWrappers}`;
          longSentencesConverted++;
        }
        sentenceWordCount = 0;
        continue;
      }

      // Other sentence terminators (!, ?, ellipsis)
      if (/[!?…]+$/.test(core) || /\.\.\.$/.test(core)) {
        totalSentences++;
        sentenceWordCount = 0;
      }
    }

    outputLines.push(parts.join(''));
  }

  return {
    lines: outputLines,
    longSentencesConverted,
    totalSentences,
  };
}

/**
 * Converts text by adding an asterisk (`*`) to every detected heading and adding an
 * extra comma after the period (`.,`) for long sentences meeting the word threshold.
 * Idempotent when run multiple times on already-converted text.
 */
export function convertTextWithSymbols(
  rawText: string,
  options?: Partial<TextConversionOptions>
): TextConversionResult {
  if (!rawText || typeof rawText !== 'string') {
    return {
      convertedText: '',
      headingsConverted: 0,
      longSentencesConverted: 0,
      totalSentences: 0,
      wordCount: 0,
    };
  }

  const opts: TextConversionOptions = {
    addHeadingAsterisk:
      options?.addHeadingAsterisk ?? DEFAULT_TEXT_CONVERSION_OPTIONS.addHeadingAsterisk,
    headingAsteriskPlacement:
      options?.headingAsteriskPlacement ??
      DEFAULT_TEXT_CONVERSION_OPTIONS.headingAsteriskPlacement,
    addLongSentenceComma:
      options?.addLongSentenceComma ?? DEFAULT_TEXT_CONVERSION_OPTIONS.addLongSentenceComma,
    longSentenceWordThreshold: Math.max(
      1,
      Math.round(
        options?.longSentenceWordThreshold ??
          DEFAULT_TEXT_CONVERSION_OPTIONS.longSentenceWordThreshold
      )
    ),
  };

  const normalized = rawText.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const lineIsHeading: boolean[] = new Array(lines.length).fill(false);

  for (let i = 0; i < lines.length; i++) {
    const prevEmpty = i === 0 || lines[i - 1].trim() === '';
    const nextTrimmed = i === lines.length - 1 ? '' : lines[i + 1].trim();
    const nextEmptyOrProse = nextTrimmed === '' || !/^[a-z]/.test(nextTrimmed);
    lineIsHeading[i] = isHeadingLine(lines[i], prevEmpty, nextEmptyOrProse);
  }

  let headingsConverted = 0;
  let longSentencesConverted = 0;
  let totalSentences = 0;

  const resultLines: string[] = [];
  let paragraphBuffer: string[] = [];

  const flushParagraph = () => {
    if (paragraphBuffer.length === 0) return;
    const converted = convertParagraphSentences(
      paragraphBuffer,
      opts.addLongSentenceComma,
      opts.longSentenceWordThreshold
    );
    resultLines.push(...converted.lines);
    longSentencesConverted += converted.longSentencesConverted;
    totalSentences += converted.totalSentences;
    paragraphBuffer = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === '') {
      flushParagraph();
      resultLines.push('');
      continue;
    }

    if (lineIsHeading[i]) {
      flushParagraph();
      if (opts.addHeadingAsterisk) {
        resultLines.push(formatHeadingWithAsterisk(line, opts.headingAsteriskPlacement));
        headingsConverted++;
      } else {
        resultLines.push(line);
      }
      continue;
    }

    paragraphBuffer.push(line);
  }
  flushParagraph();

  const convertedText = resultLines.join('\n');
  const trimmed = convertedText.trim();
  const wordCount = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;

  return {
    convertedText,
    headingsConverted,
    longSentencesConverted,
    totalSentences,
    wordCount,
  };
}

/**
 * Strips conversion symbols (`*` on tokens and extra `,` after `.`) from a single token
 * while preserving legitimate abbreviations like `e.g.,` and `etc.,`.
 */
export function stripTokenConversionSymbols(rawToken: string): string {
  if (!rawToken) return '';
  let cleaned = rawToken.replace(/^\*+/, '').replace(/\*+$/, '');
  const closingMatch = cleaned.match(CLOSING_WRAPPER_REGEX);
  const closingWrappers = closingMatch ? closingMatch[0] : '';
  const core = closingWrappers ? cleaned.slice(0, -closingWrappers.length) : cleaned;

  if (
    core &&
    !isAbbreviationToken(core) &&
    !isUrlOrEmailToken(cleaned) &&
    /(?:^|[^.])\.,$/.test(core)
  ) {
    cleaned = `${core.slice(0, -1)}${closingWrappers}`;
  }

  return cleaned;
}

/**
 * Reverts conversion symbols (`*` headings and `.,` long-sentence endings) across full text.
 */
export function stripConversionSymbols(text: string): string {
  if (!text || typeof text !== 'string') return '';

  const normalized = text.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');

  const restoredLines = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return line;

    // Strip heading asterisks (without touching Markdown bullet lists `* item`)
    let working = line;
    if (!/^\s*[-*+]\s+/.test(working)) {
      working = working.replace(/^(\s*)\*+([^\s*])/, '$1$2').replace(/\*+(\s*)$/, '$1');
    }

    // Strip extra comma after period (`.,`) on non-abbreviation tokens
    const parts = working.split(/(\s+)/);
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (!part || /^\s+$/.test(part)) continue;

      const closingMatch = part.match(CLOSING_WRAPPER_REGEX);
      const closingWrappers = closingMatch ? closingMatch[0] : '';
      const core = closingWrappers ? part.slice(0, -closingWrappers.length) : part;

      if (
        core &&
        !isAbbreviationToken(core) &&
        !isUrlOrEmailToken(part) &&
        /(?:^|[^.])\.,$/.test(core)
      ) {
        parts[i] = `${core.slice(0, -1)}${closingWrappers}`;
      }
    }

    return parts.join('');
  });

  return restoredLines.join('\n');
}

