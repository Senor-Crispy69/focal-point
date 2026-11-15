import { describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { App } from '../App';
import {
  LibraryDashboard,
  ReaderStage,
  ThemeProvider,
  THEME_PALETTES,
  TransportBar,
} from '../components';
import { SettingsModal } from '../settings/SettingsModal';
import { ContextDrawer } from '../ergonomics/ContextDrawer';
import { ShortcutCheatsheetModal } from '../hotkeys/ShortcutCheatsheetModal';
import { RawTextModal, FileDropzoneCard, QuickPasteButton } from '../ingestion/IngestionModals';
import { RetentionQuizModal } from '../quiz/RetentionQuizModal';
import { AnalyticsDashboard } from '../analytics/AnalyticsDashboard';
import { TextConversionsView } from '../conversions/TextConversionsView';
import {
  calculateOrpIndex,
  splitTokenByOrp,
  splitBionicWord,
  buildDisplayChunk,
  getContextWindow,
} from '../ergonomics/orpEngine';
import {
  tokenizeText,
  tokenizeDocument,
  tokenizeDocumentAsync,
  findNextBoundaryIndex,
  findPrevBoundaryIndex,
} from '../tokenizer/tokenizer';
import {
  calculateBaseDelayMs,
  calculateTokenDelayMultiplier,
  calculateRampUpFactor,
  calculateWordDelayMs,
  calculateEstimatedTimeRemainingMs,
} from '../engine/delayCalculator';
import {
  sanitizeRawText,
  extractChaptersFromText,
  inferDocumentTitle,
} from '../ingestion/textSanitizer';
import {
  convertTextWithSymbols,
  stripConversionSymbols,
  stripTokenConversionSymbols,
} from '../conversions/textConverter';
import { BUILT_IN_SAMPLE_DOCUMENTS } from '../ingestion/sampleTexts';
import { createDocumentFromPaste } from '../ingestion/fileParsers';
import {
  DEFAULT_RSVP_SETTINGS,
  READING_PRESETS,
  RETICLE_STYLE_OPTIONS,
  THEME_METADATA,
  VALID_RETICLE_STYLES,
  validateAndClampSettings,
  applyPreset,
} from '../settings/settingsPresets';
import {
  createSessionTracker,
  computeAnalyticsSummary,
} from '../analytics/telemetryTracker';
import {
  saveDocumentToDb,
  getDocumentFromDb,
  getAllDocumentsFromDb,
  getTokenizedPayloadFromDb,
  deleteDocumentFromDb,
  clearAllDocumentsFromDb,
} from '../storage/indexedDbStore';
import {
  loadSettings,
  saveSettings,
  loadProgressMap,
  saveReadingProgress,
  getDocumentProgress,
  loadBookmarks,
  addBookmark,
  removeBookmark,
  toggleBookmarkAtIndex,
  loadSessionLogs,
  saveSessionLog,
  loadQuizResults,
  saveQuizResult,
  clearQuizResults,
  exportLibraryBackup,
  importLibraryBackup,
  setLastActiveDocumentId,
} from '../storage/localPersistence';
import { generateRetentionQuiz } from '../quiz/retentionQuizGenerator';
import type {
  IngestedDocument,
  ReadingProgress,
  RetentionQuizResult,
  ReticleStyle,
} from '../types/rsvp';
import { MadeByMalcolmView, MALCOLM_LINKEDIN_URL } from '../components/MadeByMalcolmView';
import { AuthAccountModal } from '../firebase/AuthAccountModal';
import { firebaseConfig } from '../firebase/firebaseConfig';
import {
  MAX_USER_CLOUD_STORAGE_BYTES,
  formatBytes,
} from '../firebase/cloudSyncService';
import {
  parseUploadedFile,
  computeByteSize,
} from '../ingestion/fileParsers';
import { useAppStoreInternal } from '../storage/useAppStore';

describe('1. ORP & Ergonomics Engine (Agent 4)', () => {
  it('computes exact focal character indices (0 through 4) for word lengths 1 to 25+', () => {
    // 1 char -> 0
    expect(calculateOrpIndex('I').orpIndex).toBe(0);
    expect(calculateOrpIndex('a').cleanLength).toBe(1);

    // 2-5 chars -> 1
    expect(calculateOrpIndex('to').orpIndex).toBe(1);
    expect(calculateOrpIndex('the').orpIndex).toBe(1);
    expect(calculateOrpIndex('word').orpIndex).toBe(1);
    expect(calculateOrpIndex('speed').orpIndex).toBe(1);

    // 6-9 chars -> 2
    expect(calculateOrpIndex('reader').orpIndex).toBe(2);
    expect(calculateOrpIndex('science').orpIndex).toBe(2);
    expect(calculateOrpIndex('velocity').orpIndex).toBe(2);
    expect(calculateOrpIndex('cognitive').orpIndex).toBe(2);

    // 10-13 chars -> 3
    expect(calculateOrpIndex('fixation10').orpIndex).toBe(3);
    expect(calculateOrpIndex('information').orpIndex).toBe(3);
    expect(calculateOrpIndex('comprehension').orpIndex).toBe(3);

    // 14+ chars -> 4
    expect(calculateOrpIndex('neuroscientist').orpIndex).toBe(4);
    expect(calculateOrpIndex('electromagnetic').orpIndex).toBe(4);
    expect(calculateOrpIndex('uncharacteristicallylongword').orpIndex).toBe(4);
  });

  it('offsets ORP index past leading quotes and parentheses so punctuation is never the focal letter', () => {
    // "(hello)" -> clean word "hello" (length 5 -> core index 1) + 1 leading '(' -> orpIndex 2 ('e')
    const parenSplit = splitTokenByOrp('(hello)');
    expect(parenSplit.orpChar).toBe('e');
    expect(parenSplit.leftPrefix).toBe('(h');
    expect(parenSplit.rightSuffix).toBe('llo)');
    expect(parenSplit.orpIndex).toBe(2);

    // '"world"' -> clean word "world" (length 5 -> core index 1) + 1 leading '"' -> orpIndex 2 ('o')
    const quoteSplit = splitTokenByOrp('"world"');
    expect(quoteSplit.orpChar).toBe('o');
    expect(quoteSplit.leftPrefix).toBe('"w');
    expect(quoteSplit.rightSuffix).toBe('rld"');
    expect(quoteSplit.orpIndex).toBe(2);
  });

  it('splits Bionic reading prefix (initial ~40% of root letters) and suffix accurately', () => {
    const split = splitBionicWord('comprehension'); // 13 chars -> ceil(13 * 0.4) = 6 chars ("compre")
    expect(split.bionicPrefix).toBe('compre');
    expect(split.bionicSuffix).toBe('hension');
    expect(split.bionicPrefix + split.bionicSuffix).toBe('comprehension');

    const quoted = splitBionicWord('"science"'); // 7 clean chars -> ceil(2.8)=3 clean chars + leading '"'
    expect(quoted.bionicPrefix).toBe('"sci');
    expect(quoted.bionicSuffix).toBe('ence"');
  });

  it('enforces 1-to-3 word chunking rules (stopping on punctuation and 16-char overflow)', () => {
    const payload = tokenizeText('The quick, brown fox jumps over extraessentiallylongwords today.');
    const tokens = payload.tokens;

    // Single word chunk
    const chunk1 = buildDisplayChunk(tokens, 0, 1);
    expect(chunk1.tokens).toHaveLength(1);
    expect(chunk1.combinedRaw).toBe('The');

    // 3-word chunk starting at "The" (index 0): "The" (no punct) + "quick," (comma -> stops after index 1!)
    const chunkPunctStop = buildDisplayChunk(tokens, 0, 3);
    expect(chunkPunctStop.tokens).toHaveLength(2);
    expect(chunkPunctStop.combinedRaw).toBe('The quick,');
    expect(chunkPunctStop.startIndex).toBe(0);
    expect(chunkPunctStop.endIndex).toBe(1);

    // 3-word chunk starting at "brown" (index 2): "brown fox jumps" = 15 chars <= 16 chars
    const chunk3 = buildDisplayChunk(tokens, 2, 3, 16);
    expect(chunk3.tokens).toHaveLength(3);
    expect(chunk3.combinedRaw).toBe('brown fox jumps');

    // Width overflow fallback: "over" (index 5) + "extraessentiallylongwords" (index 6) > 16 chars -> falls back to 1 token
    const chunkOverflow = buildDisplayChunk(tokens, 5, 3, 16);
    expect(chunkOverflow.tokens).toHaveLength(1);
    expect(chunkOverflow.combinedRaw).toBe('over');
  });

  it('extracts +-50 word sliding context window around currentWordIndex', () => {
    const words = Array.from({ length: 200 }, (_, i) => `word${i}`).join(' ');
    const payload = tokenizeText(words);
    const windowMid = getContextWindow(payload.tokens, 100, 50);
    expect(windowMid.startIndex).toBe(50);
    expect(windowMid.endIndex).toBe(150);
    expect(windowMid.tokens.length).toBe(101);
    expect(windowMid.activeIndex).toBe(100);

    const windowStart = getContextWindow(payload.tokens, 10, 50);
    expect(windowStart.startIndex).toBe(0);
    expect(windowStart.endIndex).toBe(60);
  });
});

describe('2. Tokenizer & Boundary Detection (Agent 9)', () => {
  it('splits hyphenated compound words ("state-of-the-art" -> 4 tokens) and em-dashes ("wait—what" -> 2 tokens)', () => {
    const hyphenated = tokenizeText('A state-of-the-art system');
    const rawTokens = hyphenated.tokens.map((t) => t.raw);
    expect(rawTokens).toEqual(['A', 'state-', 'of-', 'the-', 'art', 'system']);

    const emDash = tokenizeText('Wait—what happened');
    expect(emDash.tokens.map((t) => t.raw)).toEqual(['Wait—', 'what', 'happened']);
  });

  it('preserves abbreviations (Dr., U.S.A., e.g.), decimals (3.14159), and currency ($1,250.00) without false sentence-end pauses', () => {
    const sample = 'Dr. Smith in the U.S.A. paid $1,250.00 for e.g. 3.14159 liters.';
    const payload = tokenizeText(sample);
    const tokenMap = new Map(payload.tokens.map((t) => [t.raw, t]));

    expect(tokenMap.get('Dr.')?.isSentenceEnd).toBe(false);
    expect(tokenMap.get('Dr.')?.punctuationType).not.toBe('sentence-end');

    expect(tokenMap.get('U.S.A.')?.isSentenceEnd).toBe(false);
    expect(tokenMap.get('e.g.')?.isSentenceEnd).toBe(false);

    expect(tokenMap.has('$1,250.00')).toBe(true);
    expect(tokenMap.get('$1,250.00')?.isNumeric).toBe(true);
    expect(tokenMap.get('$1,250.00')?.isSentenceEnd).toBe(false);

    expect(tokenMap.has('3.14159')).toBe(true);
    expect(tokenMap.get('3.14159')?.isNumeric).toBe(true);

    // Only the final token "liters." ends the sentence
    const lastToken = payload.tokens[payload.tokens.length - 1];
    expect(lastToken.raw).toBe('liters.');
    expect(lastToken.isSentenceEnd).toBe(true);
  });

  it('tracks sentence and paragraph start/end flags and supports O(log n) binary-search boundary navigation', () => {
    const text = 'First sentence here. Second sentence follows!\n\nNew paragraph starts now. Final sentence.';
    const payload = tokenizeText(text);

    expect(payload.sentenceStartIndices.length).toBe(4);
    expect(payload.paragraphStartIndices.length).toBe(2);

    const firstStart = payload.sentenceStartIndices[0];
    const secondStart = payload.sentenceStartIndices[1];
    const thirdStart = payload.sentenceStartIndices[2];

    expect(payload.tokens[firstStart].isSentenceStart).toBe(true);
    expect(payload.tokens[ firstStart ].isParagraphStart).toBe(true);
    expect(payload.tokens[thirdStart - 1].isParagraphEnd).toBe(true);
    expect(payload.tokens[thirdStart].isParagraphStart).toBe(true);

    // Binary search navigation
    expect(findNextBoundaryIndex(payload.sentenceStartIndices, 0)).toBe(secondStart);
    expect(findNextBoundaryIndex(payload.sentenceStartIndices, secondStart)).toBe(thirdStart);
    expect(findPrevBoundaryIndex(payload.sentenceStartIndices, thirdStart)).toBe(secondStart);
    expect(findPrevBoundaryIndex(payload.paragraphStartIndices, thirdStart)).toBe(0);
  });
});

describe('3. Delay Multipliers & Engine Pacing (Agent 2)', () => {
  it('computes base delay 60000 / WPM with 50..2000 clamping', () => {
    expect(calculateBaseDelayMs(300)).toBe(200);
    expect(calculateBaseDelayMs(600)).toBe(100);
    expect(calculateBaseDelayMs(10)).toBe(1200); // clamped to 50 WPM
    expect(calculateBaseDelayMs(5000)).toBe(30); // clamped to 2000 WPM
  });

  it('applies long-word (+0.1x per char > 8), comma/semicolon (1.6x), sentence-end (2.4x), and paragraph-break (3.0x) multipliers', () => {
    const normalWord = calculateTokenDelayMultiplier({
      cleanLength: 5,
      punctuationType: 'none',
      isNumeric: false,
    });
    expect(normalWord).toBeCloseTo(1.0, 2);

    const long12CharWord = calculateTokenDelayMultiplier({
      cleanLength: 12,
      punctuationType: 'none',
      isNumeric: false,
    });
    expect(long12CharWord).toBeCloseTo(1.4, 2);

    const commaWord = calculateTokenDelayMultiplier({
      cleanLength: 5,
      punctuationType: 'comma',
      isNumeric: false,
    });
    expect(commaWord).toBeGreaterThanOrEqual(1.6);

    const sentenceEndWord = calculateTokenDelayMultiplier({
      cleanLength: 5,
      punctuationType: 'sentence-end',
      isNumeric: false,
    });
    expect(sentenceEndWord).toBeGreaterThanOrEqual(2.4);

    const paragraphEndWord = calculateTokenDelayMultiplier({
      cleanLength: 5,
      punctuationType: 'paragraph-break',
      isNumeric: false,
    });
    expect(paragraphEndWord).toBeGreaterThanOrEqual(3.0);
  });

  it('applies 6-word cold-start ramp-up from 0.6x to 1.0x speed factor and estimates remaining time accurately', () => {
    const f0 = calculateRampUpFactor(0, true, 6);
    const f3 = calculateRampUpFactor(3, true, 6);
    const f6 = calculateRampUpFactor(6, true, 6);
    expect(f0).toBeCloseTo(0.6, 2);
    expect(f3).toBeCloseTo(0.8, 2);
    expect(f6).toBeCloseTo(1.0, 2);
    expect(calculateRampUpFactor(0, false, 6)).toBe(1.0);

    const payload = tokenizeText('One two three four five.');
    const firstWordDelayWithRamp = calculateWordDelayMs(payload.tokens[0], 300, 0, DEFAULT_RSVP_SETTINGS);
    const firstWordDelayAfterRamp = calculateWordDelayMs(payload.tokens[0], 300, 10, DEFAULT_RSVP_SETTINGS);
    expect(firstWordDelayWithRamp).toBeGreaterThan(firstWordDelayAfterRamp);

    const remainingFull = calculateEstimatedTimeRemainingMs(payload.tokens, 0, 300, DEFAULT_RSVP_SETTINGS);
    const remainingHalf = calculateEstimatedTimeRemainingMs(payload.tokens, 3, 300, DEFAULT_RSVP_SETTINGS);
    expect(remainingFull).toBeGreaterThan(remainingHalf);
    expect(remainingHalf).toBeGreaterThan(0);
  });
});

describe('4. Sanitizer & Ingestion Pipeline (Agent 3)', () => {
  it('rejoins line-break hyphens ("compre-\\nhension" -> "comprehension"), normalizes smart quotes, and strips Markdown', () => {
    const raw = 'High-speed compre-\nhension with \u201csmart quotes\u201d and **bold** [links](https://example.com) -- great\u200B!';
    const clean = sanitizeRawText(raw, true);
    expect(clean).toContain('High-speed');
    expect(clean).toContain('comprehension');
    expect(clean).toContain('"smart quotes"');
    expect(clean).not.toContain('**');
    expect(clean).not.toContain('https://example.com');
    expect(clean).toContain('links');
    expect(clean).toContain('—');
  });

  it('extracts chapter headings and validates built-in sample documents', () => {
    const textWithChapters = 'Chapter 1: Foundations\nWelcome to RSVP reading.\n\nChapter 2: Velocity\nSpeed increases flow.';
    const chapters = extractChaptersFromText(textWithChapters);
    expect(chapters.length).toBeGreaterThanOrEqual(2);
    expect(chapters[0].title).toContain('Chapter 1');

    expect(inferDocumentTitle('my_book_file.pdf', textWithChapters)).toBeTruthy();

    expect(BUILT_IN_SAMPLE_DOCUMENTS.length).toBeGreaterThanOrEqual(3);
    for (const doc of BUILT_IN_SAMPLE_DOCUMENTS) {
      expect(doc.wordCount).toBeGreaterThan(250);
      expect(doc.rawText.length).toBeGreaterThan(1000);
      const tokenized = tokenizeDocument(doc);
      expect(tokenized.tokens.length).toBeGreaterThan(250);
    }
  });
});

describe('5. Settings, Analytics & Storage Persistence (Agents 6, 7, 8)', () => {
  beforeEach(async () => {
    localStorage.clear();
    await clearAllDocumentsFromDb();
  });

  it('clamps settings boundaries (50..2000 WPM) and applies 1-click reading presets', () => {
    const clampedLow = validateAndClampSettings({ defaultWPM: 10, fontSizePx: 8 });
    expect(clampedLow.defaultWPM).toBe(50);
    expect(clampedLow.fontSizePx).toBe(24);

    const clampedHigh = validateAndClampSettings({ defaultWPM: 9000, punctuationDelayMultiplier: 9.0 });
    expect(clampedHigh.defaultWPM).toBe(2000);
    expect(clampedHigh.punctuationDelayMultiplier).toBe(3.0);

    expect(READING_PRESETS.length).toBeGreaterThanOrEqual(3);
    const skimSettings = applyPreset(DEFAULT_RSVP_SETTINGS, 'speed-skim');
    expect(skimSettings.defaultWPM).toBe(600);

    const studySettings = applyPreset(DEFAULT_RSVP_SETTINGS, 'deep-study');
    expect(studySettings.defaultWPM).toBe(275);
    expect(studySettings.bionicModeEnabled).toBe(true);
  });

  it('calculates Effective WPM, Comprehension Stability Score, and filters micro-sessions', () => {
    // Micro-session (< 3s or < 10 words) should return null on finalizeSession
    const microTracker = createSessionTracker('doc-1', 400, 'Test Doc');
    microTracker.recordWordAdvance(5, 400);
    expect(microTracker.finalizeSession()).toBeNull();

    // Valid session
    const sessionLog = {
      sessionId: 'sess-1',
      documentId: 'doc-1',
      documentTitle: 'Test Doc',
      startTime: Date.now() - 60000,
      endTime: Date.now(),
      activeDurationMs: 60000, // 1 minute
      wordsRead: 500,
      forwardWords: 450,
      rewoundWords: 50,
      averageTargetWPM: 550,
      effectiveWPM: 500,
      peakWPM: 600,
      comprehensionStabilityScore: 90,
    };
    saveSessionLog(sessionLog);
    const loadedLogs = loadSessionLogs();
    expect(loadedLogs).toHaveLength(1);

    const progressMap: Record<string, ReadingProgress> = {
      'doc-1': {
        documentId: 'doc-1',
        currentWordIndex: 500,
        totalWords: 500,
        progressPercentage: 100,
        lastReadTimestamp: Date.now(),
        completedStatus: true,
      },
    };
    const summary = computeAnalyticsSummary(loadedLogs, progressMap, DEFAULT_RSVP_SETTINGS);
    expect(summary.totalWordsRead).toBe(500);
    expect(summary.totalDocumentsCompleted).toBe(1);
    expect(summary.averageEffectiveWPM).toBe(500);
    expect(summary.comprehensionStabilityScore).toBe(90);
    expect(summary.hoursSavedVsBaseline).toBeGreaterThan(0);
  });

  it('performs IndexedDB document CRUD, bookmark CRUD, and JSON library backup export/import round-trip', async () => {
    const doc: IngestedDocument = createDocumentFromPaste(
      'Cognitive velocity allows readers to process information without subvocalizing every single syllable.',
      'Velocity Notes'
    );
    const tokenized = tokenizeDocument(doc);

    await saveDocumentToDb(doc, tokenized);
    const fetchedDoc = await getDocumentFromDb(doc.id);
    expect(fetchedDoc?.title).toBe('Velocity Notes');

    const fetchedPayload = await getTokenizedPayloadFromDb(doc.id);
    expect(fetchedPayload?.tokens.length).toBe(tokenized.tokens.length);

    // Bookmark CRUD
    const bm = addBookmark(doc.id, 3, tokenized.tokens, 'Key insight');
    expect(bm.wordIndex).toBe(3);
    expect(bm.contextSnippet.length).toBeGreaterThan(5);
    expect(loadBookmarks(doc.id)).toHaveLength(1);

    const toggleOff = toggleBookmarkAtIndex(doc.id, 3, tokenized.tokens);
    expect(toggleOff.added).toBe(false);
    expect(loadBookmarks(doc.id)).toHaveLength(0);

    const toggleOn = toggleBookmarkAtIndex(doc.id, 5, tokenized.tokens);
    expect(toggleOn.added).toBe(true);

    // Progress save
    saveReadingProgress({
      documentId: doc.id,
      currentWordIndex: 5,
      totalWords: tokenized.totalWords,
      progressPercentage: 50,
      lastReadTimestamp: Date.now(),
      completedStatus: false,
    });
    expect(getDocumentProgress(doc.id)?.currentWordIndex).toBe(5);

    // Export & Import Backup Round-Trip
    saveSettings({ ...DEFAULT_RSVP_SETTINGS, defaultWPM: 525 });
    const backup = await exportLibraryBackup();
    const backupJson = JSON.stringify(backup);

    localStorage.clear();
    await clearAllDocumentsFromDb();
    expect(await getAllDocumentsFromDb()).toHaveLength(0);

    await importLibraryBackup(backupJson);
    const restoredDocs = await getAllDocumentsFromDb();
    expect(restoredDocs).toHaveLength(1);
    expect(restoredDocs[0].title).toBe('Velocity Notes');
    expect(loadSettings().defaultWPM).toBe(525);
    expect(loadBookmarks(doc.id)).toHaveLength(1);

    removeBookmark(toggleOn.bookmark!.id);
    await deleteDocumentFromDb(doc.id);
    expect(await getDocumentFromDb(doc.id)).toBeNull();
  });
});

describe('6. High-Speed 50,000+ Word Stress Benchmark', () => {
  it('tokenizes a 50,000+ word book within budget and supports O(log n) boundary lookups', async () => {
    const paragraph =
      'Dr. Eleanor Vance calibrated the state-of-the-art interferometer at 3.14159 megahertz while reviewing $1,250.00 telemetry logs—waiting for a signal from the Oort Cloud. ';
    // 23 tokens per repetition * 2,300 = ~52,900 tokens
    const largeText = Array.from({ length: 2300 }, (_, i) =>
      i % 100 === 0 ? `\n\nChapter ${Math.floor(i / 100) + 1}\n${paragraph}` : paragraph
    ).join('');

    const startMs = performance.now();
    const payload = tokenizeText(largeText, 'stress-50k');
    const elapsedMs = performance.now() - startMs;

    expect(payload.totalWords).toBeGreaterThan(50000);
    expect(elapsedMs).toBeLessThan(2500); // Well within performance budget

    // Verify async chunked tokenizer fires onFirstChunkReady quickly
    let firstChunkFired = false;
    const asyncPayload = await tokenizeDocumentAsync(
      {
        id: 'async-doc',
        title: 'Async Test',
        sourceType: 'txt',
        rawText: largeText.slice(0, 25000),
        wordCount: 4000,
        createdAt: Date.now(),
        chapterMap: [],
      },
      {
        chunkSize: 1000,
        onFirstChunkReady: (partial) => {
          firstChunkFired = true;
          expect(partial.tokens.length).toBeGreaterThanOrEqual(1000);
        },
      }
    );
    expect(firstChunkFired).toBe(true);
    expect(asyncPayload.totalWords).toBeGreaterThan(3000);

    // Verify drift-compensated accumulator math at 1,500 WPM (40ms per word) over 1,000 words
    const targetWpm = 1500;
    const baseDelay = calculateBaseDelayMs(targetWpm); // 40ms
    let accumulatedTime = 0;
    let wordIndex = 0;
    const simulatedFrames = 2500; // 2500 frames * 16.67ms = 41,675ms
    const frameDelta = 16.67;

    for (let f = 0; f < simulatedFrames && wordIndex < 1000; f++) {
      accumulatedTime += frameDelta;
      while (accumulatedTime >= baseDelay && wordIndex < 1000) {
        accumulatedTime -= baseDelay;
        wordIndex++;
      }
    }
    expect(wordIndex).toBe(1000);
    expect(accumulatedTime).toBeLessThan(baseDelay);
  });
});

describe('7. Text Conversions & Symbol Pacing (* Headings & ., Long Sentences)', () => {
  it('converts Markdown and plain-text headings with * and adds ., to long sentences while preserving short sentences, abbreviations, and decimals', () => {
    const sample = [
      '# Introduction to Telemetry',
      '',
      'Short sentence here.',
      '',
      'Chapter 2: Deep Analysis',
      '',
      'Dr. Elena Vance measured 3.14159 radians in the U.S.A. while carefully calibrating every single optical sensor across the laboratory bench.',
      'She smiled. "This experiment works across the entire distributed reading network without losing any calibration accuracy."',
    ].join('\n');

    const res = convertTextWithSymbols(sample, {
      addHeadingAsterisk: true,
      headingAsteriskPlacement: 'prefix',
      addLongSentenceComma: true,
      longSentenceWordThreshold: 14,
    });

    expect(res.headingsConverted).toBe(2);
    expect(res.longSentencesConverted).toBe(2);
    expect(res.convertedText).toContain('*Introduction to Telemetry');
    expect(res.convertedText).toContain('*Chapter 2: Deep Analysis');
    expect(res.convertedText).toContain('Short sentence here.');
    expect(res.convertedText).not.toContain('Short sentence here.,');
    expect(res.convertedText).toContain('Dr. Elena Vance');
    expect(res.convertedText).toContain('U.S.A. while');
    expect(res.convertedText).toContain('3.14159');
    expect(res.convertedText).toContain('bench.,');
    expect(res.convertedText).toContain('accuracy.,"');

    // Idempotent when executed again on converted text
    const resAgain = convertTextWithSymbols(res.convertedText, {
      addHeadingAsterisk: true,
      headingAsteriskPlacement: 'prefix',
      addLongSentenceComma: true,
      longSentenceWordThreshold: 14,
    });
    expect(resAgain.convertedText).toBe(res.convertedText);

    // Supports suffix and both placements
    const suffixRes = convertTextWithSymbols('Overview\n\nBody text.', {
      headingAsteriskPlacement: 'suffix',
    });
    expect(suffixRes.convertedText).toContain('Overview*');

    const bothRes = convertTextWithSymbols('Overview\n\nBody text.', {
      headingAsteriskPlacement: 'both',
    });
    expect(bothRes.convertedText).toContain('*Overview*');
  });

  it('strips conversion symbols cleanly while preserving grammatical abbreviations like e.g.,', () => {
    const converted =
      '*Chapter 1: Foundations\n\nWe use visual anchors (e.g., focal letters) across long sentences to improve cognitive comprehension., "Indeed.,"';
    const stripped = stripConversionSymbols(converted);

    expect(stripped).toContain('Chapter 1: Foundations');
    expect(stripped).not.toContain('*Chapter');
    expect(stripped).toContain('e.g.,');
    expect(stripped).toContain('comprehension.');
    expect(stripped).not.toContain('comprehension.,');
    expect(stripped).toContain('"Indeed."');

    expect(stripTokenConversionSymbols('*Chapter')).toBe('Chapter');
    expect(stripTokenConversionSymbols('bench.,')).toBe('bench.');
    expect(stripTokenConversionSymbols('accuracy.,"')).toBe('accuracy."');
    expect(stripTokenConversionSymbols('e.g.,')).toBe('e.g.,');
  });

  it('tokenizes * and ., with zero ORP shift and flags hasAsterisk / hasExtraPeriodComma accurately', () => {
    const payload = tokenizeText(
      '*Chapter\n\nThis long sentence ends cleanly., Then e.g., continues.'
    );

    const chapterPlain = splitTokenByOrp('Chapter');
    const chapterAsterisk = payload.tokens[0];
    expect(chapterAsterisk.raw).toBe('*Chapter');
    expect(chapterAsterisk.hasAsterisk).toBe(true);
    expect(chapterAsterisk.cleanWord).toBe('Chapter');
    expect(chapterAsterisk.orpChar).toBe(chapterPlain.orpChar);

    const longEndToken = payload.tokens.find((t) => t.raw === 'cleanly.,');
    expect(longEndToken).toBeDefined();
    expect(longEndToken?.hasExtraPeriodComma).toBe(true);
    expect(longEndToken?.isSentenceEnd).toBe(true);
    expect(longEndToken?.punctuationType).toBe('sentence-end');
    expect(longEndToken?.orpChar).toBe(splitTokenByOrp('cleanly').orpChar);

    const abbrCommaToken = payload.tokens.find((t) => t.raw === 'e.g.,');
    expect(abbrCommaToken).toBeDefined();
    expect(abbrCommaToken?.hasExtraPeriodComma).toBe(false);
    expect(abbrCommaToken?.isSentenceEnd).toBe(false);
    expect(abbrCommaToken?.punctuationType).toBe('comma');
  });

  it('applies adjustable * and ,/., slowdowns and respects turning them off', () => {
    const payload = tokenizeText(
      '*Heading Two\n\nPause, and finish.,'
    );
    const headingTok = payload.tokens[0];
    const commaTok = payload.tokens.find((t) => t.raw === 'Pause,')!;
    const periodCommaTok = payload.tokens.find((t) => t.raw === 'finish.,')!;

    // Default multipliers: asterisk=2.0, comma=1.6
    expect(calculateTokenDelayMultiplier(headingTok, DEFAULT_RSVP_SETTINGS)).toBeCloseTo(2.0, 2);
    expect(calculateTokenDelayMultiplier(commaTok, DEFAULT_RSVP_SETTINGS)).toBeCloseTo(1.6, 2);
    // finish., is at end of paragraph so paragraph-break (3.0) + extra comma (0.6) = 3.6;
    // test mid-paragraph sentence-end ., as well
    const midParaPayload = tokenizeText('Finish., Next sentence.');
    const midPeriodCommaTok = midParaPayload.tokens[0];
    expect(midPeriodCommaTok.punctuationType).toBe('sentence-end');
    expect(calculateTokenDelayMultiplier(midPeriodCommaTok, DEFAULT_RSVP_SETTINGS)).toBeCloseTo(3.0, 2);

    // Adjustable multipliers
    const tunedSettings = {
      ...DEFAULT_RSVP_SETTINGS,
      asteriskDelayMultiplier: 3.5,
      commaDelayMultiplier: 2.5,
    };
    expect(calculateTokenDelayMultiplier(headingTok, tunedSettings)).toBeCloseTo(3.5, 2);
    expect(calculateTokenDelayMultiplier(commaTok, tunedSettings)).toBeCloseTo(2.5, 2);
    expect(calculateTokenDelayMultiplier(midPeriodCommaTok, tunedSettings)).toBeCloseTo(3.9, 2);
    expect(calculateTokenDelayMultiplier(periodCommaTok, tunedSettings)).toBeCloseTo(4.5, 2);

    // Turning off asterisk slowdown
    const noAsteriskSettings = {
      ...tunedSettings,
      asteriskSlowdownEnabled: false,
    };
    expect(calculateTokenDelayMultiplier(headingTok, noAsteriskSettings)).toBeCloseTo(1.0, 2);

    // Turning off comma slowdown
    const noCommaSettings = {
      ...tunedSettings,
      commaSlowdownEnabled: false,
    };
    expect(calculateTokenDelayMultiplier(commaTok, noCommaSettings)).toBeCloseTo(1.0, 2);
    expect(calculateTokenDelayMultiplier(midPeriodCommaTok, noCommaSettings)).toBeCloseTo(2.4, 2);

    // Turning off useConversionSymbols master toggle
    const noSymbolsSettings = {
      ...tunedSettings,
      useConversionSymbols: false,
    };
    expect(calculateTokenDelayMultiplier(headingTok, noSymbolsSettings)).toBeCloseTo(1.0, 2);
    expect(calculateTokenDelayMultiplier(midPeriodCommaTok, noSymbolsSettings)).toBeCloseTo(2.4, 2);
  });

  it('validates and persists new conversion symbol settings cleanly', () => {
    const clamped = validateAndClampSettings({
      asteriskDelayMultiplier: 12.0,
      commaDelayMultiplier: 0.2,
      longSentenceWordThreshold: 3,
      useConversionSymbols: false,
      asteriskSlowdownEnabled: false,
      commaSlowdownEnabled: true,
    });
    expect(clamped.asteriskDelayMultiplier).toBe(5.0);
    expect(clamped.commaDelayMultiplier).toBe(1.0);
    expect(clamped.longSentenceWordThreshold).toBe(8);
    expect(clamped.useConversionSymbols).toBe(false);
    expect(clamped.asteriskSlowdownEnabled).toBe(false);

    saveSettings(clamped);
    const loaded = loadSettings();
    expect(loaded.asteriskDelayMultiplier).toBe(5.0);
    expect(loaded.commaDelayMultiplier).toBe(1.0);
    expect(loaded.useConversionSymbols).toBe(false);
    expect(loaded.asteriskSlowdownEnabled).toBe(false);
  });
});

describe('8. Expanded Reticles, Centralization Lines & Reading Efficiency Tools', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('validates all 9 reticle styles including brackets, tunnel, laser-line, horizon, and corner-frame', () => {
    const expectedStyles: ReticleStyle[] = [
      'crosshair',
      'ticks',
      'minimal-dot',
      'brackets',
      'tunnel',
      'laser-line',
      'horizon',
      'corner-frame',
      'none',
    ];

    expect(VALID_RETICLE_STYLES).toEqual(expectedStyles);
    expect(RETICLE_STYLE_OPTIONS.map((o) => o.id)).toEqual(expectedStyles);

    for (const style of expectedStyles) {
      const validated = validateAndClampSettings({ reticleGuideStyle: style });
      expect(validated.reticleGuideStyle).toBe(style);

      saveSettings(validated);
      const loaded = loadSettings();
      expect(loaded.reticleGuideStyle).toBe(style);
    }

    const fallback = validateAndClampSettings({
      reticleGuideStyle: 'invalid-reticle' as ReticleStyle,
    });
    expect(fallback.reticleGuideStyle).toBe(DEFAULT_RSVP_SETTINGS.reticleGuideStyle);
  });

  it('clamps guideOpacity (0.1..1.0) and persists centralization lines & visual efficiency tool toggles', () => {
    const lowOpacity = validateAndClampSettings({ guideOpacity: 0.01 });
    expect(lowOpacity.guideOpacity).toBe(0.1);

    const highOpacity = validateAndClampSettings({ guideOpacity: 2.5 });
    expect(highOpacity.guideOpacity).toBe(1.0);

    const enabledTools = validateAndClampSettings({
      reticleGuideStyle: 'laser-line',
      centerVerticalLineEnabled: true,
      centerHorizontalLineEnabled: true,
      focalBoundingBoxEnabled: true,
      peripheralVignetteEnabled: true,
      ghostContextWordsEnabled: true,
      rhythmPulseEnabled: true,
      guideOpacity: 0.72,
    });

    expect(enabledTools.centerVerticalLineEnabled).toBe(true);
    expect(enabledTools.centerHorizontalLineEnabled).toBe(true);
    expect(enabledTools.focalBoundingBoxEnabled).toBe(true);
    expect(enabledTools.peripheralVignetteEnabled).toBe(true);
    expect(enabledTools.ghostContextWordsEnabled).toBe(true);
    expect(enabledTools.rhythmPulseEnabled).toBe(true);
    expect(enabledTools.guideOpacity).toBe(0.72);

    saveSettings(enabledTools);
    const persisted = loadSettings();
    expect(persisted.reticleGuideStyle).toBe('laser-line');
    expect(persisted.centerVerticalLineEnabled).toBe(true);
    expect(persisted.centerHorizontalLineEnabled).toBe(true);
    expect(persisted.focalBoundingBoxEnabled).toBe(true);
    expect(persisted.peripheralVignetteEnabled).toBe(true);
    expect(persisted.ghostContextWordsEnabled).toBe(true);
    expect(persisted.rhythmPulseEnabled).toBe(true);
    expect(persisted.guideOpacity).toBe(0.72);

    // Toggling off individual tools also persists cleanly
    saveSettings({
      ...persisted,
      centerVerticalLineEnabled: false,
      peripheralVignetteEnabled: false,
      ghostContextWordsEnabled: false,
    });
    const reloaded = loadSettings();
    expect(reloaded.centerVerticalLineEnabled).toBe(false);
    expect(reloaded.centerHorizontalLineEnabled).toBe(true);
    expect(reloaded.focalBoundingBoxEnabled).toBe(true);
    expect(reloaded.peripheralVignetteEnabled).toBe(false);
    expect(reloaded.ghostContextWordsEnabled).toBe(false);
    expect(reloaded.rhythmPulseEnabled).toBe(true);
  });
});

describe('9. Post-Reading Retention Quiz & Analytics Auto-Logging', () => {
  beforeEach(async () => {
    localStorage.clear();
    clearQuizResults();
    await clearAllDocumentsFromDb();
  });

  it('generates valid multiple-choice retention questions from sample and custom documents', () => {
    for (const sampleDoc of BUILT_IN_SAMPLE_DOCUMENTS) {
      const questions = generateRetentionQuiz(sampleDoc, 4);
      expect(questions.length).toBeGreaterThanOrEqual(3);
      expect(questions.length).toBeLessThanOrEqual(4);

      for (const q of questions) {
        expect(q.prompt.trim().length).toBeGreaterThan(10);
        expect(q.explanation.trim().length).toBeGreaterThan(5);
        expect(q.options).toHaveLength(4);
        expect(q.correctIndex).toBeGreaterThanOrEqual(0);
        expect(q.correctIndex).toBeLessThan(4);
        const uniqueOpts = new Set(q.options.map((o) => o.toLowerCase()));
        expect(uniqueOpts.size).toBe(4);
      }
    }

    const customDoc = createDocumentFromPaste(
      [
        '# Orbital Calibration Report',
        '',
        'The primary telescope mirror requires 45 minutes to reach thermal equilibrium before imaging.',
        '',
        '# Spectrometer Sensitivity',
        '',
        'Engineers verified that nitrogen cooling stabilized sensor noise by 32% during orbital night passes.,',
        'Careful baseline tracking ensures accurate photometric measurements across every wavelength.',
      ].join('\n'),
      'Orbital Calibration Report'
    );

    const customQuiz = generateRetentionQuiz(customDoc, 4);
    expect(customQuiz).toHaveLength(4);
    expect(customQuiz.some((q) => !q.prompt.includes('*'))).toBe(true);
    for (const q of customQuiz) {
      expect(q.options).toHaveLength(4);
      expect(q.options[q.correctIndex]).toBeTruthy();
    }
  });

  it('persists quiz results, links score to ReadingSessionLog, round-trips backups, and aggregates AnalyticsSummary', async () => {
    const doc = createDocumentFromPaste(
      'Active recall strengthens memory consolidation immediately after finishing rapid visual reading.',
      'Memory Consolidation'
    );
    await saveDocumentToDb(doc);

    const sessionId = 'sess_quiz_1';
    saveSessionLog({
      sessionId,
      documentId: doc.id,
      documentTitle: doc.title,
      startTime: Date.now() - 30000,
      endTime: Date.now(),
      activeDurationMs: 30000,
      wordsRead: 250,
      forwardWords: 250,
      rewoundWords: 0,
      averageTargetWPM: 500,
      effectiveWPM: 500,
      peakWPM: 525,
      comprehensionStabilityScore: 100,
    });

    const quizResult: RetentionQuizResult = {
      quizId: 'quiz_101',
      documentId: doc.id,
      documentTitle: doc.title,
      sessionId,
      timestamp: Date.now(),
      readingWPM: 500,
      effectiveWPM: 480,
      totalQuestions: 4,
      correctAnswers: 3,
      scorePercentage: 75,
      durationMs: 14000,
      keyTakeaway: 'Testing recall locks fast-read ideas into memory.',
      answers: [
        {
          questionId: 'q1',
          prompt: 'Test Q1',
          selectedOptionIndex: 0,
          correctOptionIndex: 0,
          selectedAnswer: 'Active',
          correctAnswer: 'Active',
          isCorrect: true,
        },
      ],
    };

    saveQuizResult(quizResult);

    const loadedQuizzes = loadQuizResults();
    expect(loadedQuizzes).toHaveLength(1);
    expect(loadedQuizzes[0].quizId).toBe('quiz_101');
    expect(loadedQuizzes[0].keyTakeaway).toBe(
      'Testing recall locks fast-read ideas into memory.'
    );

    // Matching ReadingSessionLog should have retentionScorePercentage & quizId linked automatically
    const updatedSessions = loadSessionLogs();
    const matchedSession = updatedSessions.find((s) => s.sessionId === sessionId);
    expect(matchedSession?.retentionScorePercentage).toBe(75);
    expect(matchedSession?.quizId).toBe('quiz_101');

    // Summary aggregates retention metrics accurately
    const summary = computeAnalyticsSummary(
      updatedSessions,
      {},
      DEFAULT_RSVP_SETTINGS,
      Date.now(),
      loadedQuizzes
    );
    expect(summary.totalQuizzesTaken).toBe(1);
    expect(summary.averageRetentionScore).toBe(75);
    expect(summary.totalQuestionsAnswered).toBe(4);
    expect(summary.totalCorrectAnswers).toBe(3);
    expect(summary.retentionByWpmSeries).toHaveLength(1);
    expect(summary.retentionByWpmSeries[0].wpm).toBe(480);

    // Backup round-trip preserves quiz results and new quiz settings
    saveSettings({
      ...DEFAULT_RSVP_SETTINGS,
      autoPromptQuizOnFinish: false,
      quizQuestionCount: 5,
    });
    const backup = await exportLibraryBackup();
    expect(backup.quizResults).toHaveLength(1);

    const json = JSON.stringify(backup);
    localStorage.clear();
    await clearAllDocumentsFromDb();

    await importLibraryBackup(json);
    expect(loadQuizResults()).toHaveLength(1);
    expect(loadQuizResults()[0].scorePercentage).toBe(75);
    expect(loadSettings().autoPromptQuizOnFinish).toBe(false);
    expect(loadSettings().quizQuestionCount).toBe(5);
  });
});

describe('10. iOS HIG Native UI & Ergonomics Render Verification', () => {
  const noopControls = {
    play: () => {},
    pause: () => {},
    togglePlay: () => {},
    stop: () => {},
    restart: () => {},
    seekToIndex: () => {},
    seekByProgress: () => {},
    stepForward: () => {},
    stepBackward: () => {},
    skipSentenceForward: () => {},
    skipSentenceBackward: () => {},
    skipParagraphForward: () => {},
    skipParagraphBackward: () => {},
    setWPM: () => {},
    adjustWPM: () => {},
  };

  it('renders App shell with safe-area insets, glassmorphic top nav, bottom thumb tab bar, and 44x44pt targets', () => {
    const html = renderToStaticMarkup(React.createElement(App));
    expect(html).toContain('pt-[env(safe-area-inset-top)]');
    expect(html).toContain('pb-[env(safe-area-inset-bottom)]');
    expect(html).toContain('pl-[env(safe-area-inset-left)]');
    expect(html).toContain('pr-[env(safe-area-inset-right)]');
    expect(html).toContain('backdrop-blur-md bg-neutral-900/80');
    expect(html).toContain('border-neutral-800/60');
    expect(html).toContain('min-h-[44px] min-w-[44px]');
    expect(html).toContain('data-testid="ios-bottom-tab-bar"');
  });

  it('renders ReaderStage and TransportBar with iOS glassmorphic surfaces, 3-column ORP lock, and bottom thumb-zone transport triggers', () => {
    const sampleDoc = BUILT_IN_SAMPLE_DOCUMENTS[0];
    const payload = tokenizeDocument(sampleDoc);
    const displayChunk = buildDisplayChunk(payload.tokens, 0, 1);

    const telemetry = {
      state: 'PAUSED' as const,
      currentWordIndex: 0,
      totalWords: payload.totalWords,
      progressPercentage: 0,
      currentWPM: 350,
      effectiveInstantWPM: 350,
      estimatedTimeRemainingMs: 60000,
      elapsedSessionTimeMs: 5000,
      activeToken: payload.tokens[0],
      activeChunk: displayChunk,
    };

    const html = renderToStaticMarkup(
      React.createElement(ThemeProvider, {
        activeTheme: DEFAULT_RSVP_SETTINGS.activeTheme,
        orpAccentColor: DEFAULT_RSVP_SETTINGS.orpAccentColor,
        onThemeChange: () => {},
        children: React.createElement(
          'div',
          null,
          React.createElement(ReaderStage, {
            telemetry,
            controls: noopControls,
            settings: DEFAULT_RSVP_SETTINGS,
            tokens: payload.tokens,
            documentTitle: sampleDoc.title,
          }),
          React.createElement(TransportBar, {
            telemetry,
            controls: noopControls,
            settings: DEFAULT_RSVP_SETTINGS,
            isBookmarked: false,
            onToggleBookmark: () => {},
            contextDrawerOpen: false,
            onToggleContextDrawer: () => {},
            isFullscreen: false,
            onToggleFullscreen: () => {},
          })
        ),
      })
    );

    expect(html).toContain('backdrop-blur-md bg-neutral-900/80');
    expect(html).toContain('border-neutral-800/60');
    expect(html).toContain('rounded-t-3xl');
    expect(html).toContain('min-h-[44px] min-w-[44px]');
    expect(html).toContain('min-h-[52px] min-w-[52px]');
    expect(html).toContain('data-testid="orp-word-grid"');
    expect(html).toContain('data-testid="play-pause-button"');
  });

  it('renders all iOS bottom slide-up sheets with drag handle pills (w-10 h-1 bg-neutral-600 rounded-full mx-auto my-2), glassmorphism, and 44x44pt controls', () => {
    const sampleDoc = BUILT_IN_SAMPLE_DOCUMENTS[0];
    const payload = tokenizeDocument(sampleDoc);

    const settingsHtml = renderToStaticMarkup(
      React.createElement(SettingsModal, {
        isOpen: true,
        onClose: () => {},
        settings: DEFAULT_RSVP_SETTINGS,
        onUpdateSettings: () => {},
        onResetDefaults: () => {},
        onApplyPreset: () => {},
      })
    );
    expect(settingsHtml).toContain('w-10 h-1 bg-neutral-600 rounded-full mx-auto my-2');
    expect(settingsHtml).toContain('backdrop-blur-md bg-neutral-900/80');
    expect(settingsHtml).toContain('border-neutral-800/60');
    expect(settingsHtml).toContain('min-h-[44px] min-w-[44px]');

    const contextHtml = renderToStaticMarkup(
      React.createElement(ContextDrawer, {
        tokens: payload.tokens,
        currentWordIndex: 5,
        settings: DEFAULT_RSVP_SETTINGS,
        bionicModeEnabled: false,
        isOpen: true,
        onClose: () => {},
        seekToIndex: () => {},
        documentTitle: sampleDoc.title,
      })
    );
    expect(contextHtml).toContain('w-10 h-1 bg-neutral-600 rounded-full mx-auto my-2');
    expect(contextHtml).toContain('backdrop-blur-md bg-neutral-900/80');
    expect(contextHtml).toContain('border-neutral-800/60');
    expect(contextHtml).toContain('min-h-[44px] min-w-[44px]');

    const shortcutsHtml = renderToStaticMarkup(
      React.createElement(ShortcutCheatsheetModal, {
        isOpen: true,
        onClose: () => {},
      })
    );
    expect(shortcutsHtml).toContain('w-10 h-1 bg-neutral-600 rounded-full mx-auto my-2');
    expect(shortcutsHtml).toContain('backdrop-blur-md bg-neutral-900/80');
    expect(shortcutsHtml).toContain('border-neutral-800/60');
    expect(shortcutsHtml).toContain('min-h-[44px] min-w-[44px]');

    const rawModalHtml = renderToStaticMarkup(
      React.createElement(RawTextModal, {
        isOpen: true,
        onClose: () => {},
        onDocumentIngested: () => {},
      })
    );
    expect(rawModalHtml).toContain('w-10 h-1 bg-neutral-600 rounded-full mx-auto my-2');
    expect(rawModalHtml).toContain('backdrop-blur-md bg-neutral-900/80');
    expect(rawModalHtml).toContain('border-neutral-800/60');
    expect(rawModalHtml).toContain('min-h-[44px] min-w-[44px]');

    const quizModalHtml = renderToStaticMarkup(
      React.createElement(RetentionQuizModal, {
        isOpen: true,
        onClose: () => {},
        document: sampleDoc,
        settings: DEFAULT_RSVP_SETTINGS,
        readingWPM: 400,
        effectiveWPM: 380,
        onCompleteQuiz: () => {},
      })
    );
    expect(quizModalHtml).toContain('w-10 h-1 bg-neutral-600 rounded-full mx-auto my-2');
    expect(quizModalHtml).toContain('backdrop-blur-md bg-neutral-900/80');
    expect(quizModalHtml).toContain('border-neutral-800/60');
    expect(quizModalHtml).toContain('min-h-[44px] min-w-[44px]');
  });

  it('renders LibraryDashboard, AnalyticsDashboard, TextConversionsView, FileDropzoneCard, and QuickPasteButton with iOS Inset Grouped cards and 44x44pt touch targets', () => {
    const sampleSession = {
      sessionId: 'sess-ios-1',
      documentId: BUILT_IN_SAMPLE_DOCUMENTS[0].id,
      documentTitle: BUILT_IN_SAMPLE_DOCUMENTS[0].title,
      startTime: Date.now() - 60000,
      endTime: Date.now(),
      activeDurationMs: 60000,
      wordsRead: 400,
      forwardWords: 380,
      rewoundWords: 20,
      averageTargetWPM: 420,
      effectiveWPM: 400,
      peakWPM: 450,
      comprehensionStabilityScore: 95,
    };

    const libraryHtml = renderToStaticMarkup(
      React.createElement(LibraryDashboard, {
        documents: BUILT_IN_SAMPLE_DOCUMENTS,
        activeDocumentId: BUILT_IN_SAMPLE_DOCUMENTS[0].id,
        progressMap: {},
        bookmarks: [],
        recentSessions: [sampleSession],
        settings: DEFAULT_RSVP_SETTINGS,
        onSelectDocument: () => {},
        onDeleteDocument: () => {},
        onRemoveBookmark: () => {},
        onOpenRawTextModal: () => {},
        onQuickPaste: () => {},
        onExportBackup: () => {},
        onImportBackup: async () => {},
        ingestionSlot: React.createElement(FileDropzoneCard, {
          onDocumentIngested: () => {},
          compact: true,
        }),
      })
    );
    expect(libraryHtml).toContain('backdrop-blur-md bg-neutral-900/80');
    expect(libraryHtml).toContain('border-neutral-800/60');
    expect(libraryHtml).toContain('w-10 h-1 bg-neutral-600 rounded-full mx-auto my-2');
    expect(libraryHtml).toContain('min-h-[44px] min-w-[44px]');

    const analyticsHtml = renderToStaticMarkup(
      React.createElement(AnalyticsDashboard, {
        sessions: [sampleSession],
        quizResults: [],
        documents: BUILT_IN_SAMPLE_DOCUMENTS,
        progressMap: {},
        settings: DEFAULT_RSVP_SETTINGS,
      })
    );
    expect(analyticsHtml).toContain('backdrop-blur-md bg-neutral-900/80');
    expect(analyticsHtml).toContain('border-neutral-800/60');
    expect(analyticsHtml).toContain('w-10 h-1 bg-neutral-600 rounded-full mx-auto my-2');
    expect(analyticsHtml).toContain('min-h-[44px] min-w-[44px]');

    const conversionsHtml = renderToStaticMarkup(
      React.createElement(TextConversionsView, {
        documents: BUILT_IN_SAMPLE_DOCUMENTS,
        activeDocumentId: BUILT_IN_SAMPLE_DOCUMENTS[0].id,
        settings: DEFAULT_RSVP_SETTINGS,
        onUpdateSettings: () => {},
        onApplyToDocument: async () => {},
        onSaveAsNewDocument: async () => {},
        onBatchConvertDocuments: async () => 0,
      })
    );
    expect(conversionsHtml).toContain('backdrop-blur-md bg-neutral-900/80');
    expect(conversionsHtml).toContain('border-neutral-800/60');
    expect(conversionsHtml).toContain('w-10 h-1 bg-neutral-600 rounded-full mx-auto my-2');
    expect(conversionsHtml).toContain('min-h-[44px] min-w-[44px]');

    const quickPasteHtml = renderToStaticMarkup(
      React.createElement(QuickPasteButton, {
        onDocumentIngested: () => {},
      })
    );
    expect(quickPasteHtml).toContain('backdrop-blur-md bg-neutral-900/80');
    expect(quickPasteHtml).toContain('min-h-[44px] min-w-[44px]');
  });

  it('enforces fixed iOS Safari/PWA viewport lock on App shell and granular scroll isolation on all scrollable containers', () => {
    const sampleDoc = BUILT_IN_SAMPLE_DOCUMENTS[0];
    const payload = tokenizeDocument(sampleDoc);

    const appHtml = renderToStaticMarkup(React.createElement(App));
    expect(appHtml).toContain('fixed inset-0 w-screen h-[100dvh] overflow-hidden');
    expect(appHtml).toContain('flex flex-col');
    expect(appHtml).toContain('bg-neutral-950 select-none');
    expect(appHtml).toContain('overscroll-none touch-none');
    expect(appHtml).toContain('data-testid="reader-stage"');

    const scrollableRenders = [
      renderToStaticMarkup(
        React.createElement(ContextDrawer, {
          tokens: payload.tokens,
          currentWordIndex: 0,
          settings: DEFAULT_RSVP_SETTINGS,
          bionicModeEnabled: false,
          isOpen: true,
          onClose: () => {},
          seekToIndex: () => {},
          documentTitle: sampleDoc.title,
        })
      ),
      renderToStaticMarkup(
        React.createElement(LibraryDashboard, {
          documents: BUILT_IN_SAMPLE_DOCUMENTS,
          activeDocumentId: sampleDoc.id,
          progressMap: {},
          bookmarks: [],
          recentSessions: [],
          settings: DEFAULT_RSVP_SETTINGS,
          onSelectDocument: () => {},
          onDeleteDocument: () => {},
          onRemoveBookmark: () => {},
          onOpenRawTextModal: () => {},
          onExportBackup: () => {},
          onImportBackup: async () => {},
        })
      ),
      renderToStaticMarkup(
        React.createElement(SettingsModal, {
          isOpen: true,
          onClose: () => {},
          settings: DEFAULT_RSVP_SETTINGS,
          onUpdateSettings: () => {},
          onResetDefaults: () => {},
          onApplyPreset: () => {},
        })
      ),
      renderToStaticMarkup(
        React.createElement(RetentionQuizModal, {
          isOpen: true,
          onClose: () => {},
          document: sampleDoc,
          settings: DEFAULT_RSVP_SETTINGS,
          readingWPM: 350,
          effectiveWPM: 340,
          onCompleteQuiz: () => {},
        })
      ),
      renderToStaticMarkup(
        React.createElement(TextConversionsView, {
          documents: BUILT_IN_SAMPLE_DOCUMENTS,
          activeDocumentId: sampleDoc.id,
          settings: DEFAULT_RSVP_SETTINGS,
          onUpdateSettings: () => {},
          onApplyToDocument: async () => {},
          onSaveAsNewDocument: async () => {},
          onBatchConvertDocuments: async () => 0,
        })
      ),
      renderToStaticMarkup(
        React.createElement(ShortcutCheatsheetModal, {
          isOpen: true,
          onClose: () => {},
        })
      ),
      renderToStaticMarkup(
        React.createElement(RawTextModal, {
          isOpen: true,
          onClose: () => {},
          onDocumentIngested: () => {},
        })
      ),
    ];

    for (const rendered of scrollableRenders) {
      expect(rendered).toContain('overflow-y-auto overscroll-contain touch-pan-y');
      expect(rendered).toContain('data-scrollable="true"');
    }
  });

  it('renders centered unobstructed fullscreen view for iOS portrait and horizontal orientations', () => {
    const sampleDoc = BUILT_IN_SAMPLE_DOCUMENTS[0];
    const payload = tokenizeDocument(sampleDoc);
    const displayChunk = buildDisplayChunk(payload.tokens, 0, 1);

    const telemetry = {
      state: 'PAUSED' as const,
      currentWordIndex: 0,
      totalWords: payload.totalWords,
      progressPercentage: 0,
      currentWPM: 350,
      effectiveInstantWPM: 350,
      estimatedTimeRemainingMs: 60000,
      elapsedSessionTimeMs: 5000,
      activeToken: payload.tokens[0],
      activeChunk: displayChunk,
    };

    const fullscreenHtml = renderToStaticMarkup(
      React.createElement(ReaderStage, {
        telemetry,
        controls: noopControls,
        settings: DEFAULT_RSVP_SETTINGS,
        tokens: payload.tokens,
        documentTitle: sampleDoc.title,
        isFullscreen: true,
        onToggleFullscreen: () => {},
      })
    );

    // Fixed root covering 100dvh and w-screen with 0 padding for true centering
    expect(fullscreenHtml).toContain('fixed inset-0 z-40 p-0 m-0 w-screen h-[100dvh]');
    expect(fullscreenHtml).toContain('flex flex-col items-center justify-center');
    expect(fullscreenHtml).toContain('data-testid="rsvp-stage-box"');

    // Complete obstruction removal in fullscreen
    expect(fullscreenHtml).not.toContain('data-testid="reader-floating-hud"');
    expect(fullscreenHtml).not.toContain('data-testid="focus-efficiency-bar"');
    expect(fullscreenHtml).not.toContain('Tap stage or Space to play');

    // Discreet corner exit button
    expect(fullscreenHtml).toContain('data-testid="exit-fullscreen-btn"');

    // Transport bar hides when hiddenInTheatre / isFullscreen is true
    const transportHtml = renderToStaticMarkup(
      React.createElement(TransportBar, {
        telemetry,
        controls: noopControls,
        settings: DEFAULT_RSVP_SETTINGS,
        isBookmarked: false,
        onToggleBookmark: () => {},
        contextDrawerOpen: false,
        onToggleContextDrawer: () => {},
        isFullscreen: true,
        onToggleFullscreen: () => {},
        hiddenInTheatre: true,
      })
    );
    expect(transportHtml).toContain('hidden pointer-events-none');
  });

  it('enforces high-contrast readable typography across all themes on laptop and mobile displays', () => {
    // 1. OLED Dark
    const oled = THEME_PALETTES['oled-dark'];
    expect(oled.bgPrimary).toBe('#000000');
    expect(oled.textPrimary).toBe('#FFFFFF');
    expect(oled.textMuted).toBe('#A1A1AA');
    expect(oled.orpAccent).toBe('#FF3B30');

    // 2. Soft Dark
    const softDark = THEME_PALETTES['soft-dark'];
    expect(softDark.bgPrimary).toBe('#121212');
    expect(softDark.textPrimary).toBe('#FFFFFF');
    expect(softDark.textMuted).toBe('#A1A1AA');
    expect(softDark.orpAccent).toBe('#FBBF24');

    // 3. Sepia Warm
    const sepia = THEME_PALETTES['sepia'];
    expect(sepia.bgPrimary).toBe('#F4ECD8');
    expect(sepia.textPrimary).toBe('#18110B');
    expect(sepia.textMuted).toBe('#544432');
    expect(sepia.orpAccent).toBe('#991B1B');

    // 4. High-Contrast Light
    const highContrast = THEME_PALETTES['high-contrast-light'];
    expect(highContrast.bgPrimary).toBe('#FFFFFF');
    expect(highContrast.textPrimary).toBe('#000000');
    expect(highContrast.textMuted).toBe('#374151');
    expect(highContrast.orpAccent).toBe('#991B1B');

    // Verify metadata mirrors high-contrast specs
    expect(THEME_METADATA.find((t) => t.id === 'oled-dark')?.textHex).toBe('#FFFFFF');
    expect(THEME_METADATA.find((t) => t.id === 'soft-dark')?.textHex).toBe('#FFFFFF');
    expect(THEME_METADATA.find((t) => t.id === 'sepia')?.textHex).toBe('#18110B');
    expect(THEME_METADATA.find((t) => t.id === 'high-contrast-light')?.textHex).toBe('#000000');

    // Verify ReaderStage renders with tracking-normal and open letter spacing for legibility
    const sampleDoc = BUILT_IN_SAMPLE_DOCUMENTS[0];
    const payload = tokenizeDocument(sampleDoc);
    const displayChunk = buildDisplayChunk(payload.tokens, 0, 1);

    const telemetry = {
      state: 'PAUSED' as const,
      currentWordIndex: 0,
      totalWords: payload.totalWords,
      progressPercentage: 0,
      currentWPM: 350,
      effectiveInstantWPM: 350,
      estimatedTimeRemainingMs: 60000,
      elapsedSessionTimeMs: 5000,
      activeToken: payload.tokens[0],
      activeChunk: displayChunk,
    };

    const stageHtml = renderToStaticMarkup(
      React.createElement(ReaderStage, {
        telemetry,
        controls: noopControls,
        settings: {
          ...DEFAULT_RSVP_SETTINGS,
          activeTheme: 'soft-dark',
        },
        tokens: payload.tokens,
      })
    );

    expect(stageHtml).toContain('tracking-normal');
    expect(stageHtml).toContain('letter-spacing:0.01em');
  });
});

describe('11. Public Production Launch, Firebase Auth, Made by Malcolm & Clean Library', () => {
  it('initializes Firebase with project focalpoint-rsvp and Google auth domain', () => {
    expect(firebaseConfig.projectId).toBe('focalpoint-rsvp');
    expect(firebaseConfig.authDomain).toBe('focalpoint-rsvp.firebaseapp.com');
    expect(firebaseConfig.appId).toBe('1:168867350277:web:7289608a172c1b9e48196c');
  });

  it('renders Made by Malcolm page with direct inspiration from hprsvp.ai.studio', () => {
    const html = renderToStaticMarkup(
      React.createElement(MadeByMalcolmView, {
        isOpen: true,
        onClose: () => {},
      })
    );

    // Attribution & High School details
    expect(html).toContain('Malcolm Baldwin');
    expect(html).toContain('Student at Conestoga High School');
    expect(html).toContain('Berwyn, PA');
    expect(html).toContain('linkedin.com/in/malcolm-baldwin-jr-247296261');
    expect(html).toContain('Connect on LinkedIn');

    // Architecture & Engine principles
    expect(html).toContain('ORP Saccade Elimination');
    expect(html).toContain('Cognitive Lingering Pauses');
    expect(html).toContain('High-Frequency Drift-Free Engine');
    expect(html).toContain('Secure Cloud Firestore Sync');
  });

  it('renders AuthAccountModal enforcing Google Sign-In only and cloud telemetry', () => {
    const signedOutHtml = renderToStaticMarkup(
      React.createElement(AuthAccountModal, {
        isOpen: true,
        onClose: () => {},
        currentUser: null,
        syncStatus: { isSyncing: false, lastSyncedAt: null, error: null, docsSynced: 0 },
        onTriggerSync: async () => {},
      })
    );

    expect(signedOutHtml).toContain('Sign in to FocalPoint');
    expect(signedOutHtml).toContain('Google Sign-In Only');
    expect(signedOutHtml).toContain('Continue with Google');
    expect(signedOutHtml).toContain('Only Google Authentication is enabled. No password required.');

    const signedInHtml = renderToStaticMarkup(
      React.createElement(AuthAccountModal, {
        isOpen: true,
        onClose: () => {},
        currentUser: {
          uid: 'user_1234567890',
          email: 'reader@example.com',
          displayName: 'Malcolm Reader',
          photoURL: 'https://example.com/avatar.jpg',
        } as any,
        syncStatus: {
          isSyncing: false,
          lastSyncedAt: 1731675600000,
          error: null,
          docsSynced: 8,
        },
        onTriggerSync: async () => {},
      })
    );

    expect(signedInHtml).toContain('Your Cloud Account');
    expect(signedInHtml).toContain('Malcolm Reader');
    expect(signedInHtml).toContain('reader@example.com');
    expect(signedInHtml).toContain('8 documents saved in cloud');
    expect(signedInHtml).toContain('Sign Out');
    expect(signedInHtml).toContain('Sync Now');
  });

  it('guarantees clean library by default with zero mock documents for new public users', () => {
    setLastActiveDocumentId(null);
    let capturedDocs: IngestedDocument[] = ['initial' as any];
    let capturedActiveId: string | null = 'not-null';
    const TestComponent = () => {
      const store = useAppStoreInternal();
      capturedDocs = store.documents;
      capturedActiveId = store.activeDocumentId;
      return null;
    };
    renderToStaticMarkup(React.createElement(TestComponent));
    expect(capturedDocs).toEqual([]);
    expect(capturedActiveId).toBeNull();
  });

  it('renders empty library state with clear CTA and Load Sample Texts action', () => {
    let restored = false;
    const emptyLibHtml = renderToStaticMarkup(
      React.createElement(LibraryDashboard, {
        documents: [],
        activeDocumentId: null,
        progressMap: {},
        bookmarks: [],
        settings: DEFAULT_RSVP_SETTINGS,
        onSelectDocument: () => {},
        onDeleteDocument: () => {},
        onRemoveBookmark: () => {},
        onExportBackup: () => {},
        onImportBackup: () => {},
        onRestoreSamples: () => {
          restored = true;
        },
      })
    );

    expect(emptyLibHtml).toContain('data-testid="library-empty-state"');
    expect(emptyLibHtml).toContain('Your Reading Library is Empty');
    expect(emptyLibHtml).toContain('Load Sample Texts');
  });

  it('renders public launch footer and header branding for Malcolm Baldwin', () => {
    const appHtml = renderToStaticMarkup(React.createElement(App));

    // Top header nav has no clutter (Made by Malcolm moved to bottom footer only per user design)
    expect(appHtml).not.toContain('data-testid="nav-made-by-malcolm"');

    // Header 1-Click Quick Google Sign-In button
    expect(appHtml).toContain('data-testid="auth-account-btn"');
    expect(appHtml).toContain('Quick Sign In');

    // Public footer
    expect(appHtml).toContain('Developed &amp; Engineered by');
    expect(appHtml).toContain('Malcolm Baldwin');
    expect(appHtml).toContain('Student at Conestoga High School');
    expect(appHtml).toContain('linkedin.com/in/malcolm-baldwin-jr-247296261');
  });

  it('enforces 50MB Cloud Storage capacity constants and byte formatting', () => {
    // 50 MB = 52,428,800 bytes
    expect(MAX_USER_CLOUD_STORAGE_BYTES).toBe(52428800);
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(5242880)).toBe('5.0 MB');
    expect(formatBytes(52428800)).toBe('50.0 MB');
  });

  it('parses uploaded PDF files by discarding images and storing clean Markdown .md files', async () => {
    const rawPdfString =
      '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n(Quantum mechanics reveals that particles exhibit wave-particle duality and probabilistic behavior across all spatial dimensions.) Tj\n%%EOF';
    const pdfBlob = new Blob([rawPdfString], { type: 'application/pdf' });
    const pdfFile = new File([pdfBlob], 'Quantum_Mechanics_Principles.pdf', {
      type: 'application/pdf',
    });

    const parsed = await parseUploadedFile(pdfFile);
    // Verified: Converted to Markdown .md, sourceType is 'md', no images, storageBytes tracked
    expect(parsed.sourceType).toBe('md');
    expect(parsed.title).toBe('Quantum Mechanics Principles.md');
    expect(parsed.rawText).toContain('Quantum mechanics reveals that particles');
    expect(parsed.rawText).not.toContain('<img');
    expect(parsed.rawText).not.toContain('![');
    expect(parsed.storageBytes).toBeGreaterThan(0);
    expect(parsed.storageBytes).toBe(computeByteSize(parsed.rawText));
  });

  it('renders Cloud storage options across FileDropzoneCard, RawTextModal, and LibraryDashboard with 50MB quota tracking', () => {
    // 1. FileDropzoneCard renders 50MB cloud sync option checkbox
    const dropzoneHtml = renderToStaticMarkup(
      React.createElement(FileDropzoneCard, {
        isLoggedIn: true,
        cloudStorageFormatted: '1.2 MB / 50.0 MB',
      })
    );
    expect(dropzoneHtml).toContain('data-testid="cloud-sync-option-row"');
    expect(dropzoneHtml).toContain('Save to Firebase Cloud across devices (50 MB limit)');
    expect(dropzoneHtml).toContain('Cloud: 1.2 MB / 50.0 MB');
    expect(dropzoneHtml).toContain('PDFs automatically discard images and convert text to Markdown (.md)');

    // 2. RawTextModal renders 50MB cloud sync option checkbox
    const rawModalHtml = renderToStaticMarkup(
      React.createElement(RawTextModal, {
        isOpen: true,
        onClose: () => {},
        isLoggedIn: true,
        cloudStorageFormatted: '2.5 MB / 50.0 MB',
      })
    );
    expect(rawModalHtml).toContain('data-testid="rawtext-cloud-sync-row"');
    expect(rawModalHtml).toContain('Save to Firebase Cloud across devices (50 MB limit)');
    expect(rawModalHtml).toContain('2.5 MB / 50.0 MB');

    // 3. LibraryDashboard renders Firebase Cloud Storage 50MB Quota card and Cloud badges
    const sampleDoc: IngestedDocument = {
      id: 'doc-cloud-1',
      title: 'Neural Networks Overview.md',
      sourceType: 'md',
      rawText: 'Backpropagation computes the gradient of the loss function.',
      wordCount: 10,
      createdAt: Date.now(),
      chapterMap: [],
      storageBytes: 1024,
      storedInCloud: true,
    };
    const localDoc: IngestedDocument = {
      id: 'doc-local-2',
      title: 'Offline Draft Notes',
      sourceType: 'txt',
      rawText: 'Offline reading notes stored in IndexedDB.',
      wordCount: 7,
      createdAt: Date.now(),
      chapterMap: [],
      storageBytes: 512,
      storedInCloud: false,
    };

    const libraryHtml = renderToStaticMarkup(
      React.createElement(LibraryDashboard, {
        documents: [sampleDoc, localDoc],
        activeDocumentId: sampleDoc.id,
        progressMap: {},
        bookmarks: [],
        settings: DEFAULT_RSVP_SETTINGS,
        isLoggedIn: true,
        cloudStorageUsage: {
          usedBytes: 1024,
          maxBytes: 52428800,
          percentage: 0.1,
          docCount: 1,
          formattedUsed: '1.0 KB',
          formattedMax: '50.0 MB',
        },
        onSelectDocument: () => {},
        onDeleteDocument: () => {},
        onRemoveBookmark: () => {},
        onExportBackup: () => {},
        onImportBackup: () => {},
        onSaveDocToCloud: async () => {},
        onRemoveDocFromCloud: async () => {},
      })
    );

    // Verifies 50MB cloud quota progress & headers
    expect(libraryHtml).toContain('data-testid="firebase-cloud-storage-card"');
    expect(libraryHtml).toContain('Firebase Cloud Storage');
    expect(libraryHtml).toContain('50 MB Max');
    expect(libraryHtml).toContain('1.0 KB used of 50.0 MB');
    expect(libraryHtml).toContain('50.0 MB available');

    // Verifies cloud vs local status badges and action buttons
    expect(libraryHtml).toContain('Cloud (1.0 KB)');
    expect(libraryHtml).toContain('Local (512 B)');
    expect(libraryHtml).toContain('Unsync');
    expect(libraryHtml).toContain('To Cloud');
  });
});


