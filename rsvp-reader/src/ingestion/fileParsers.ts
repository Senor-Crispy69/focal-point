import JSZip from 'jszip';
import { ChapterBoundary, DocumentSourceType, IngestedDocument } from '../types/rsvp';
import {
  countWords,
  decodeHtmlEntities,
  extractChaptersFromText,
  inferDocumentTitle,
  sanitizeRawText,
} from './textSanitizer';

export class IngestionError extends Error {
  public readonly code:
    | 'EMPTY_CONTENT'
    | 'UNSUPPORTED_FORMAT'
    | 'PASSWORD_PROTECTED'
    | 'IMAGE_ONLY_PDF'
    | 'CORRUPTED_FILE';

  constructor(
    message: string,
    code:
      | 'EMPTY_CONTENT'
      | 'UNSUPPORTED_FORMAT'
      | 'PASSWORD_PROTECTED'
      | 'IMAGE_ONLY_PDF'
      | 'CORRUPTED_FILE' = 'CORRUPTED_FILE'
  ) {
    super(message);
    this.name = 'IngestionError';
    this.code = code;
  }
}

export function computeByteSize(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return text.length;
}

function generateDocumentId(prefix = 'doc'): string {
  const randomPart = Math.random().toString(36).substring(2, 10);
  return `${prefix}-${Date.now()}-${randomPart}`;
}

async function readFileAsText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return await file.text();
  }
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new IngestionError('Failed to read text file.', 'CORRUPTED_FILE'));
    reader.readAsText(file);
  });
}

async function readFileAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') {
    return await file.arrayBuffer();
  }
  return await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new IngestionError('Failed to read file binary buffer.', 'CORRUPTED_FILE'));
      }
    };
    reader.onerror = () => reject(new IngestionError('Failed to read binary file.', 'CORRUPTED_FILE'));
    reader.readAsArrayBuffer(file);
  });
}

/**
 * Strips HTML/XHTML tags while preserving paragraph boundaries and headings.
 */
export function htmlToStructuredText(html: string): { title?: string; bodyText: string } {
  if (!html) return { bodyText: '' };

  // Extract heading/title before stripping
  const h1Match = /<h[12][^>]*>([\s\S]*?)<\/h[12]>/i.exec(html);
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const rawHeading = h1Match?.[1] ?? titleMatch?.[1];
  const extractedTitle = rawHeading
    ? decodeHtmlEntities(rawHeading.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()
    : undefined;

  let cleaned = html
    // Remove script, style, head, svg, nav, noscript blocks completely
    .replace(/<(script|style|head|svg|noscript|nav)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    // Remove HTML comments
    .replace(/<!--[\s\S]*?-->/g, '')
    // Replace <br> and <hr> with line breaks
    .replace(/<(?:br|hr)\b[^>]*\/?>/gi, '\n')
    // Ensure block-level closing tags emit double newlines for paragraph preservation
    .replace(/<\/(?:p|div|h[1-6]|li|blockquote|section|article|tr|header|footer)>/gi, '\n\n')
    // Strip all remaining tags
    .replace(/<[^>]+>/g, ' ');

  cleaned = sanitizeRawText(cleaned, false);

  return {
    title: extractedTitle && extractedTitle.length > 0 ? extractedTitle : undefined,
    bodyText: cleaned,
  };
}

/**
 * Strips standalone page numbers and repeating headers/footers across PDF pages.
 */
export function stripPdfHeadersAndPageNumbers(pages: string[]): string[] {
  if (pages.length === 0) return [];

  const pageLines = pages.map((page) =>
    page
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0)
  );

  // Count frequency of first and last lines across pages to identify running headers/footers
  const headerCounts = new Map<string, number>();
  const footerCounts = new Map<string, number>();

  if (pages.length >= 3) {
    for (const lines of pageLines) {
      if (lines.length > 1) {
        const first = lines[0];
        const last = lines[lines.length - 1];
        if (first.length <= 80) {
          headerCounts.set(first, (headerCounts.get(first) ?? 0) + 1);
        }
        if (last.length <= 80) {
          footerCounts.set(last, (footerCounts.get(last) ?? 0) + 1);
        }
      }
    }
  }

  const repeatThreshold = Math.max(2, Math.ceil(pages.length * 0.5));
  const standalonePageNumberRegex =
    /^(?:page\s+\d+(?:\s+of\s+\d+)?|\d+\s+of\s+\d+|[-–—]?\s*\d{1,5}\s*[-–—]?|\[\s*\d{1,5}\s*\])$/i;

  return pageLines.map((lines) => {
    const filtered = lines.filter((line, idx) => {
      if (standalonePageNumberRegex.test(line)) {
        return false;
      }
      if (pages.length >= 3 && idx === 0 && (headerCounts.get(line) ?? 0) >= repeatThreshold) {
        return false;
      }
      if (
        pages.length >= 3 &&
        idx === lines.length - 1 &&
        (footerCounts.get(line) ?? 0) >= repeatThreshold
      ) {
        return false;
      }
      return true;
    });
    return filtered.join('\n');
  });
}

/**
 * Creates an IngestedDocument directly from pasted or typed raw text.
 */
export function createDocumentFromPaste(
  rawText: string,
  customTitle?: string,
  sourceType: DocumentSourceType = 'paste'
): IngestedDocument {
  const isMarkdown = sourceType === 'md';
  const rawChapters = extractChaptersFromText(rawText);
  const sanitized = sanitizeRawText(rawText, isMarkdown);

  if (!sanitized || countWords(sanitized) === 0) {
    throw new IngestionError(
      'The provided text is empty or contains no readable words.',
      'EMPTY_CONTENT'
    );
  }

  const sanitizedChapters = extractChaptersFromText(sanitized);
  const chapterMap = sanitizedChapters.length > 0 ? sanitizedChapters : rawChapters;
  const title = inferDocumentTitle(customTitle, sanitized);
  const wordCount = countWords(sanitized);

  return {
    id: generateDocumentId(sourceType),
    title,
    sourceType,
    rawText: sanitized,
    wordCount,
    createdAt: Date.now(),
    chapterMap,
    storageBytes: computeByteSize(sanitized),
  };
}

/**
 * Parses a PDF file using pdfjs-dist with page-by-page progress reporting and fallback stream parsing.
 */
async function parsePdfFile(
  file: File,
  onProgress?: (percent: number, status: string) => void
): Promise<IngestedDocument> {
  onProgress?.(5, 'Reading PDF binary data...');
  const arrayBuffer = await readFileAsArrayBuffer(file);

  if (!arrayBuffer || arrayBuffer.byteLength < 8) {
    throw new IngestionError('Corrupted or empty PDF file.', 'CORRUPTED_FILE');
  }

  const headerBytes = new Uint8Array(arrayBuffer.slice(0, Math.min(1024, arrayBuffer.byteLength)));
  const headerStr = new TextDecoder('latin1').decode(headerBytes);
  if (!headerStr.includes('%PDF-')) {
    throw new IngestionError('Invalid PDF file: missing %PDF header signature.', 'CORRUPTED_FILE');
  }

  const fullLatin1 = new TextDecoder('latin1').decode(new Uint8Array(arrayBuffer));
  if (/\/Encrypt\b/.test(fullLatin1)) {
    throw new IngestionError(
      'This PDF is password-protected or encrypted. Please unlock it before uploading.',
      'PASSWORD_PROTECTED'
    );
  }

  const pageTexts: string[] = [];

  try {
    const pdfjsLib = await import('pdfjs-dist');
    if (pdfjsLib.GlobalWorkerOptions && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version || '4.0.379'}/pdf.worker.min.mjs`;
    }

    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(arrayBuffer),
      useSystemFonts: true,
      isEvalSupported: false,
      disableFontFace: true,
    });

    const pdfDoc = await loadingTask.promise;
    const numPages = pdfDoc.numPages;

    for (let pageNum = 1; pageNum <= numPages; pageNum++) {
      const progressPct = Math.min(90, Math.round((pageNum / Math.max(1, numPages)) * 85) + 5);
      onProgress?.(progressPct, `Extracting PDF page ${pageNum} of ${numPages}...`);

      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();

      const lines: string[] = [];
      let currentLine = '';
      let lastY: number | null = null;

      for (const item of textContent.items) {
        if ('str' in item) {
          const y = Array.isArray(item.transform) ? item.transform[5] : null;
          if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
            if (currentLine.trim()) {
              lines.push(currentLine.trim());
            }
            currentLine = item.str;
          } else {
            currentLine += (currentLine && !currentLine.endsWith(' ') && !item.str.startsWith(' ') ? ' ' : '') + item.str;
          }
          if (y !== null) {
            lastY = y;
          }
        }
      }
      if (currentLine.trim()) {
        lines.push(currentLine.trim());
      }

      pageTexts.push(lines.join('\n'));
    }
  } catch (err: unknown) {
    const errMessage = err instanceof Error ? err.message : String(err);
    const errName = err instanceof Error ? err.name : '';

    if (
      errName === 'PasswordException' ||
      /password|encrypted/i.test(errMessage)
    ) {
      throw new IngestionError(
        'This PDF is password-protected. Please unlock the PDF before uploading.',
        'PASSWORD_PROTECTED'
      );
    }

    // Fallback lightweight PDF text literal extractor for environments where WebWorker is unavailable
    const literalMatches = Array.from(fullLatin1.matchAll(/\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g));
    if (literalMatches.length > 0) {
      const extractedLiterals = literalMatches
        .map((m) =>
          m[1]
            .replace(/\\n/g, '\n')
            .replace(/\\r/g, '\r')
            .replace(/\\t/g, ' ')
            .replace(/\\\(/g, '(')
            .replace(/\\\)/g, ')')
            .replace(/\\\\/g, '\\')
        )
        .join(' ');
      pageTexts.push(extractedLiterals);
    } else {
      throw new IngestionError(
        `Failed to parse PDF document: ${errMessage}`,
        'CORRUPTED_FILE'
      );
    }
  }

  onProgress?.(92, 'Cleaning headers, footers, removing images, and formatting Markdown...');
  const cleanedPages = stripPdfHeadersAndPageNumbers(pageTexts);
  // Separate pages cleanly as Markdown and strip any image tags/references
  const combinedRaw = cleanedPages
    .filter((p) => p.trim().length > 0)
    .join('\n\n')
    .replace(/!\[.*?\]\(.*?\)/g, '')
    .replace(/<img\b[^>]*\/?>/gi, '');
  const sanitized = sanitizeRawText(combinedRaw, true);
  const wordCount = countWords(sanitized);

  if (!sanitized || wordCount === 0) {
    throw new IngestionError(
      'No readable text could be extracted from this PDF. It may be an image-only scan without OCR.',
      'IMAGE_ONLY_PDF'
    );
  }

  const chapterMap = extractChaptersFromText(sanitized);
  const baseTitle = inferDocumentTitle(file.name, sanitized);
  const mdTitle = baseTitle.toLowerCase().endsWith('.pdf')
    ? `${baseTitle.slice(0, -4)}.md`
    : baseTitle.toLowerCase().endsWith('.md')
      ? baseTitle
      : `${baseTitle}.md`;

  onProgress?.(100, 'PDF text extracted as Markdown');

  return {
    id: generateDocumentId('md'),
    title: mdTitle,
    sourceType: 'md',
    rawText: sanitized,
    wordCount,
    createdAt: Date.now(),
    chapterMap,
    storageBytes: computeByteSize(sanitized),
  };
}

/**
 * Resolves a relative path inside an EPUB archive against the base directory of the OPF file.
 */
function resolveEpubPath(baseDir: string, relativeHref: string): string {
  const cleanHref = decodeURIComponent(relativeHref.split('#')[0]);
  if (!baseDir) return cleanHref.replace(/^\/+/, '');
  const parts = `${baseDir}/${cleanHref}`.split('/');
  const resolved: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      resolved.pop();
    } else {
      resolved.push(part);
    }
  }
  return resolved.join('/');
}

/**
 * Parses an EPUB file using JSZip by inspecting META-INF/container.xml, OPF manifest/spine, and XHTML chapters.
 */
async function parseEpubFile(
  file: File,
  onProgress?: (percent: number, status: string) => void
): Promise<IngestedDocument> {
  onProgress?.(10, 'Unpacking EPUB archive...');
  const arrayBuffer = await readFileAsArrayBuffer(file);

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(arrayBuffer);
  } catch {
    throw new IngestionError(
      'Corrupted or invalid EPUB file: unable to read ZIP archive structure.',
      'CORRUPTED_FILE'
    );
  }

  onProgress?.(25, 'Locating EPUB package manifest...');
  let opfPath: string | null = null;

  const containerFile = zip.file('META-INF/container.xml');
  if (containerFile) {
    const containerXml = await containerFile.async('string');
    const fullPathMatch = /full-path=["']([^"']+)["']/i.exec(containerXml);
    if (fullPathMatch) {
      opfPath = fullPathMatch[1];
    }
  }

  if (!opfPath) {
    const opfEntry = Object.keys(zip.files).find((name) => /\.opf$/i.test(name));
    if (opfEntry) {
      opfPath = opfEntry;
    }
  }

  if (!opfPath || !zip.file(opfPath)) {
    throw new IngestionError(
      'Invalid EPUB structure: missing OPF package document.',
      'CORRUPTED_FILE'
    );
  }

  const opfContent = await zip.file(opfPath)!.async('string');
  const opfDir = opfPath.includes('/') ? opfPath.substring(0, opfPath.lastIndexOf('/')) : '';

  // Extract metadata title if present
  const dcTitleMatch = /<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i.exec(opfContent);
  const metadataTitle = dcTitleMatch
    ? decodeHtmlEntities(dcTitleMatch[1].replace(/<[^>]+>/g, '')).trim()
    : undefined;

  // Parse manifest items: id -> href
  const manifestMap = new Map<string, string>();
  const itemRegex = /<item\b([^>]+?)\/?>/gi;
  let itemMatch: RegExpExecArray | null;
  while ((itemMatch = itemRegex.exec(opfContent)) !== null) {
    const attrs = itemMatch[1];
    const idMatch = /\bid=["']([^"']+)["']/i.exec(attrs);
    const hrefMatch = /\bhref=["']([^"']+)["']/i.exec(attrs);
    if (idMatch && hrefMatch) {
      manifestMap.set(idMatch[1], hrefMatch[1]);
    }
  }

  // Parse spine itemrefs in reading order
  const spineHrefs: string[] = [];
  const itemrefRegex = /<itemref\b([^>]+?)\/?>/gi;
  let refMatch: RegExpExecArray | null;
  while ((refMatch = itemrefRegex.exec(opfContent)) !== null) {
    const idrefMatch = /\bidref=["']([^"']+)["']/i.exec(refMatch[1]);
    if (idrefMatch) {
      const href = manifestMap.get(idrefMatch[1]);
      if (href) {
        spineHrefs.push(resolveEpubPath(opfDir, href));
      }
    }
  }

  // Fallback if spine was empty: collect all xhtml/html files in manifest or zip
  if (spineHrefs.length === 0) {
    const fallbackFiles = Object.keys(zip.files)
      .filter((name) => /\.(?:xhtml|html|htm)$/i.test(name) && !/nav|toc/i.test(name))
      .sort();
    spineHrefs.push(...fallbackFiles);
  }

  if (spineHrefs.length === 0) {
    throw new IngestionError('No readable XHTML chapters found in EPUB archive.', 'EMPTY_CONTENT');
  }

  const chapterTexts: string[] = [];
  const chapters: ChapterBoundary[] = [];
  let cumulativeWords = 0;

  for (let i = 0; i < spineHrefs.length; i++) {
    const chapterPath = spineHrefs[i];
    const progressPct = Math.min(92, 30 + Math.round(((i + 1) / spineHrefs.length) * 60));
    onProgress?.(progressPct, `Parsing chapter ${i + 1} of ${spineHrefs.length}...`);

    const zipEntry =
      zip.file(chapterPath) ??
      zip.file(
        Object.keys(zip.files).find(
          (k) => k.toLowerCase() === chapterPath.toLowerCase()
        ) ?? ''
      );

    if (!zipEntry) continue;

    const rawHtml = await zipEntry.async('string');
    const { title: chapterTitle, bodyText } = htmlToStructuredText(rawHtml);
    const wordsInChapter = countWords(bodyText);

    if (wordsInChapter > 0) {
      chapters.push({
        title: chapterTitle || `Chapter ${chapters.length + 1}`,
        startWordIndex: cumulativeWords,
      });
      chapterTexts.push(bodyText);
      cumulativeWords += wordsInChapter;
    }
  }

  const combinedText = sanitizeRawText(chapterTexts.join('\n\n'), false);
  const totalWords = countWords(combinedText);

  if (!combinedText || totalWords === 0) {
    throw new IngestionError(
      'The EPUB archive contained no readable text content.',
      'EMPTY_CONTENT'
    );
  }

  onProgress?.(100, 'EPUB ready');

  return {
    id: generateDocumentId('epub'),
    title: metadataTitle || inferDocumentTitle(file.name, combinedText),
    sourceType: 'epub',
    rawText: combinedText,
    wordCount: totalWords,
    createdAt: Date.now(),
    chapterMap: chapters.length > 0 ? chapters : extractChaptersFromText(combinedText),
    storageBytes: computeByteSize(combinedText),
  };
}

/**
 * Parses an uploaded .txt, .md, .pdf, or .epub file into an IngestedDocument.
 */
export async function parseUploadedFile(
  file: File,
  onProgress?: (percent: number, status: string) => void
): Promise<IngestedDocument> {
  if (!file) {
    throw new IngestionError('No file provided.', 'EMPTY_CONTENT');
  }

  const fileName = file.name || 'document.txt';
  const ext = fileName.includes('.')
    ? fileName.substring(fileName.lastIndexOf('.') + 1).toLowerCase()
    : '';

  if (file.size === 0) {
    throw new IngestionError(`The file "${fileName}" is empty (0 bytes).`, 'EMPTY_CONTENT');
  }

  if (ext === 'pdf' || file.type === 'application/pdf') {
    return await parsePdfFile(file, onProgress);
  }

  if (ext === 'epub' || file.type === 'application/epub+zip') {
    return await parseEpubFile(file, onProgress);
  }

  if (
    ext === 'txt' ||
    ext === 'md' ||
    ext === 'markdown' ||
    file.type === 'text/plain' ||
    file.type === 'text/markdown'
  ) {
    const isMarkdown = ext === 'md' || ext === 'markdown' || file.type === 'text/markdown';
    const sourceType: DocumentSourceType = isMarkdown ? 'md' : 'txt';

    onProgress?.(25, `Reading ${isMarkdown ? 'Markdown' : 'text'} file...`);
    const rawContent = await readFileAsText(file);

    onProgress?.(70, 'Sanitizing text and detecting chapter boundaries...');
    const rawChapters = extractChaptersFromText(rawContent);
    const sanitized = sanitizeRawText(rawContent, isMarkdown);
    const wordCount = countWords(sanitized);

    if (!sanitized || wordCount === 0) {
      throw new IngestionError(
        `The file "${fileName}" contains no readable words.`,
        'EMPTY_CONTENT'
      );
    }

    const sanitizedChapters = extractChaptersFromText(sanitized);
    const chapterMap = sanitizedChapters.length > 0 ? sanitizedChapters : rawChapters;
    const title = inferDocumentTitle(fileName, rawContent);

    onProgress?.(100, 'Document ready');

    return {
      id: generateDocumentId(sourceType),
      title,
      sourceType,
      rawText: sanitized,
      wordCount,
      createdAt: Date.now(),
      chapterMap,
      storageBytes: computeByteSize(sanitized),
    };
  }

  throw new IngestionError(
    `Unsupported file format "${ext ? `.${ext}` : file.type || 'unknown'}". Please upload a .txt, .md, .pdf, or .epub file.`,
    'UNSUPPORTED_FORMAT'
  );
}
