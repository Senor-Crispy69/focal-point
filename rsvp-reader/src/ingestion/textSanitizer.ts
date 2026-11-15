import { ChapterBoundary } from '../types/rsvp';

const HTML_ENTITIES: Record<string, string> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&mdash;': '—',
  '&#8212;': '—',
  '&#x2014;': '—',
  '&ndash;': '–',
  '&#8211;': '–',
  '&#x2013;': '–',
  '&hellip;': '...',
  '&#8230;': '...',
  '&ldquo;': '"',
  '&rdquo;': '"',
  '&#8220;': '"',
  '&#8221;': '"',
  '&lsquo;': "'",
  '&rsquo;': "'",
  '&#8216;': "'",
  '&#8217;': "'",
  '&copy;': '(c)',
  '&reg;': '(r)',
  '&trade;': '(tm)',
};

const COMPOUND_PREFIXES = new Set([
  'self',
  'state',
  'well',
  'high',
  'low',
  'non',
  'pre',
  'post',
  'co',
  're',
  'anti',
  'multi',
  'inter',
  'intra',
  'cross',
  'over',
  'under',
  'full',
  'part',
  'long',
  'short',
  'real',
  'user',
  'open',
  'free',
  'all',
  'half',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'first',
  'second',
  'third',
  'single',
  'double',
  'triple',
  'quasi',
  'semi',
  'ultra',
  'hyper',
  'super',
  'sub',
  'mid',
  'neo',
  'pseudo',
  'vice',
  'ex',
  'e',
]);

/**
 * Decodes common named and numeric HTML entities in a string.
 */
export function decodeHtmlEntities(input: string): string {
  if (!input) return '';
  let result = input.replace(
    /&(?:nbsp|amp|lt|gt|quot|apos|mdash|ndash|hellip|ldquo|rdquo|lsquo|rsquo|copy|reg|trade|#39|#8212|#8211|#8230|#8220|#8221|#8216|#8217|#x2014|#x2013);/gi,
    (match) => {
      const lower = match.toLowerCase();
      return HTML_ENTITIES[lower] ?? match;
    }
  );

  // Decode generic decimal entities &#1234;
  result = result.replace(/&#(\d+);/g, (_match, dec) => {
    const code = parseInt(dec, 10);
    if (code === 8212) return '—';
    if (code === 8211) return '–';
    if (code === 8220 || code === 8221) return '"';
    if (code === 8216 || code === 8217) return "'";
    if (code === 160) return ' ';
    return code >= 32 && code <= 126 ? String.fromCharCode(code) : '';
  });

  // Decode generic hex entities &#x1F600;
  result = result.replace(/&#x([0-9a-f]+);/gi, (_match, hex) => {
    const code = parseInt(hex, 16);
    if (code === 0x2014) return '—';
    if (code === 0x2013) return '–';
    if (code === 0x201c || code === 0x201d) return '"';
    if (code === 0x2018 || code === 0x2019) return "'";
    if (code === 0xa0) return ' ';
    return code >= 32 && code <= 126 ? String.fromCharCode(code) : '';
  });

  return result;
}

/**
 * Strips Markdown formatting while preserving paragraph breaks and readable prose.
 */
export function stripMarkdownSyntax(input: string): string {
  let text = input;

  // Remove fenced code blocks Markers (```lang ... ```) while keeping inner text or stripping fence lines
  text = text.replace(/^```[^\n]*\n([\s\S]*?)^```[ \t]*$/gm, '$1');
  text = text.replace(/```[^\n]*\n?/g, '');

  // Remove horizontal rules (---, ***, ___ on their own lines)
  text = text.replace(/^[ \t]*(?:[-*_][ \t]*){3,}$/gm, '');

  // Images: ![alt](url) -> alt
  text = text.replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1');

  // Links: [text](url) -> text
  text = text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');

  // Reference-style links: [text][ref] -> text
  text = text.replace(/\[([^\]]+)\]\[[^\]]*\]/g, '$1');

  // Strip heading markers (#, ##, ..., ######) at line start
  text = text.replace(/^[ \t]*#{1,6}[ \t]+/gm, '');

  // Strip blockquote markers (> ) at line start
  text = text.replace(/^[ \t]*>[ \t]?/gm, '');

  // Strip unordered list bullets (- , * , + ) at line start
  text = text.replace(/^[ \t]*[-*+][ \t]+/gm, '');

  // Bold + Italic (***text*** or ___text___)
  text = text.replace(/(\*{3}|_{3})([^\n*_]+?)\1/g, '$2');

  // Bold (**text** or __text__)
  text = text.replace(/(\*{2}|_{2})([^\n*_]+?)\1/g, '$2');

  // Italic (*text* or _text_) — careful not to strip underscores inside words/identifiers
  text = text.replace(/\*([^\s*][^*]*?)\*/g, '$1');
  text = text.replace(/(^|[\s(])_([^\s_][^_]*?)_(?=$|[\s.,!?;:)])/gm, '$1$2');

  // Strikethrough (~~text~~)
  text = text.replace(/~~([^~]+?)~~/g, '$1');

  // Inline code (`code`)
  text = text.replace(/`([^`\n]+)`/g, '$1');

  return text;
}

/**
 * Sanitizes raw text for RSVP reading:
 * - Strips BOM, zero-width characters, and non-printable control characters
 * - Decodes HTML entities
 * - Optionally strips Markdown formatting
 * - Rejoins hyphenated line-break words ("compre-\nhension" -> "comprehension") while preserving compound words
 * - Normalizes smart quotes and "--" to em-dash "—"
 * - Normalizes whitespace and paragraph breaks
 */
export function sanitizeRawText(raw: string, isMarkdown = false): string {
  if (!raw || typeof raw !== 'string') return '';

  let text = raw;

  // 1. Strip BOM and zero-width spaces (\u200B-\u200D, \uFEFF, \u00AD soft hyphen)
  text = text.replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '');

  // 2. Normalize CRLF and CR to LF
  text = text.replace(/\r\n?/g, '\n');

  // 3. Strip non-printable ASCII control characters (except \t and \n)
  // eslint-disable-next-line no-control-regex
  text = text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');

  // 4. Decode HTML entities (including &#8212; before dash normalization)
  text = decodeHtmlEntities(text);

  // 5. If Markdown mode, strip Markdown syntax before dash conversion so "---" rules aren't turned into em-dashes
  if (isMarkdown) {
    text = stripMarkdownSyntax(text);
  }

  // 6. Rejoin hyphenated line-break artifacts across single newlines:
  // e.g. "compre-\nhension" -> "comprehension", whereas "self-\ndirected" -> "self-directed"
  text = text.replace(/([A-Za-z]{2,})-[ \t]*\n[ \t]*([a-z]{2,})/g, (_match, left: string, right: string) => {
    if (COMPOUND_PREFIXES.has(left.toLowerCase())) {
      return `${left}-${right}`;
    }
    return `${left}${right}`;
  });

  // 7. Normalize smart quotes to straight quotes
  text = text
    .replace(/[\u201C\u201D\u201E\u201F\u00AB\u00BB]/g, '"')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'");

  // 8. Normalize double/triple hyphens ("--" or "---") to em-dash "—"
  text = text.replace(/---?/g, '—');

  // 9. Collapse horizontal whitespace (tabs, multiple spaces) on each line
  text = text
    .split('\n')
    .map((line) => line.replace(/[ \t\u00A0]+/g, ' ').trim())
    .join('\n');

  // 10. Collapse 3+ consecutive newlines into standard double-newline paragraph breaks
  text = text.replace(/\n{3,}/g, '\n\n');

  return text.trim();
}

/**
 * Counts the number of words in a text string.
 */
export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

const CHAPTER_LINE_REGEX =
  /^(?:(?:#{1,3}\s+)(.+)|((?:Chapter|Part|Section|Book|Volume|Act|Scene)\s+(?:[0-9]+|[IVXLCDM]+|[A-Za-z]+)(?:\s*[:.—–-]\s*.*)?)|((?:Prologue|Epilogue|Introduction|Preface|Foreword|Afterword|Appendix)(?:\s*[:.—–-]\s*.*)?)|([IVXLCDM]{1,7}\.\s+[A-Z].{2,80}))$/i;

/**
 * Detects chapter/section headings and maps their word index offsets.
 */
export function extractChaptersFromText(text: string): ChapterBoundary[] {
  if (!text || typeof text !== 'string') return [];

  const normalized = text.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const chapters: ChapterBoundary[] = [];

  let cumulativeWords = 0;
  let cumulativeChars = 0;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmedLine = rawLine.trim();

    const candidate = trimmedLine.replace(/^\*+/, '').replace(/\*+$/, '').trim();
    if (candidate.length > 0 && candidate.length <= 100) {
      const match = CHAPTER_LINE_REGEX.exec(candidate);
      if (match) {
        const cleanTitle = candidate.replace(/^#{1,6}\s+/, '').trim();
        chapters.push({
          title: cleanTitle,
          startWordIndex: cumulativeWords,
          charOffset: cumulativeChars,
        });
      }
    }

    if (trimmedLine.length > 0) {
      const lineWords = trimmedLine.split(/\s+/).filter(Boolean).length;
      cumulativeWords += lineWords;
    }

    cumulativeChars += rawLine.length + 1;
  }

  return chapters;
}

/**
 * Infers a clean document title from an optional filename/hint or the opening lines of text.
 */
export function inferDocumentTitle(filenameOrHint: string | undefined, text: string): string {
  if (filenameOrHint && filenameOrHint.trim().length > 0) {
    const strippedExt = filenameOrHint
      .trim()
      .replace(/\.(txt|md|markdown|pdf|epub)$/i, '')
      .replace(/[_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (strippedExt.length > 0) {
      return strippedExt;
    }
  }

  if (text && text.trim().length > 0) {
    const lines = text
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (lines.length > 0) {
      const firstLine = lines[0].replace(/^#{1,6}\s+/, '').trim();
      if (firstLine.length > 0 && firstLine.length <= 80) {
        return firstLine;
      }
      const words = firstLine.split(/\s+/).slice(0, 7).join(' ');
      return words.length < firstLine.length ? `${words}...` : words;
    }
  }

  return 'Untitled Document';
}
