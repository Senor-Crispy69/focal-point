import { stripConversionSymbols } from '../conversions/textConverter';
import {
  IngestedDocument,
  RetentionQuestion,
  RetentionQuestionType,
} from '../types/rsvp';

const STOPWORDS = new Set([
  'about', 'above', 'after', 'again', 'against', 'almost', 'alone', 'along',
  'already', 'always', 'among', 'another', 'around', 'because', 'before',
  'being', 'below', 'between', 'beyond', 'could', 'doing', 'during',
  'either', 'enough', 'every', 'first', 'found', 'further', 'having',
  'hence', 'however', 'including', 'instead', 'into', 'itself', 'large',
  'later', 'least', 'little', 'making', 'might', 'moreover', 'mostly',
  'never', 'often', 'other', 'others', 'outside', 'rather', 'really',
  'several', 'should', 'since', 'small', 'something', 'sometimes', 'still',
  'such', 'taking', 'their', 'there', 'these', 'thing', 'things', 'think',
  'those', 'though', 'three', 'through', 'toward', 'under', 'until', 'using',
  'very', 'where', 'whereas', 'whether', 'which', 'while', 'within', 'without',
  'would', 'years', 'yourself', 'across', 'allow', 'allows',
]);

const FALLBACK_CONCEPT_WORDS = [
  'comprehension',
  'velocity',
  'precision',
  'cognitive',
  'structure',
  'attention',
  'alignment',
  'framework',
  'retention',
  'principle',
  'threshold',
  'mechanism',
  'calibration',
  'sequence',
  'baseline',
  'insight',
];

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function deterministicHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function shuffleWithSeed<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  let seed = deterministicHash(seedStr);
  for (let i = arr.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function extractReadableSentences(cleanText: string): string[] {
  const normalized = cleanText
    .replace(/\r\n/g, '\n')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalized) return [];

  // Temporarily guard common abbreviations so sentence splitting stays clean
  const guarded = normalized
    .replace(/\b(Dr|Mr|Mrs|Ms|Prof|Sr|Jr|vs|etc|e\.g|i\.e)\./gi, '$1__DOT__')
    .replace(/(\d)\.(\d)/g, '$1__DOT__$2');

  const rawSentences = guarded
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.replace(/__DOT__/g, '.').trim())
    .filter((s) => s.length >= 24 && s.split(/\s+/).length >= 5);

  if (rawSentences.length > 0) {
    return rawSentences;
  }

  // Fallback: chunk plain paragraphs/clauses if no punctuation ends exist
  const words = normalized.split(/\s+/).filter(Boolean);
  if (words.length < 4) return [normalized];
  const chunks: string[] = [];
  for (let i = 0; i < words.length; i += 14) {
    const slice = words.slice(i, i + 14).join(' ');
    if (slice.split(/\s+/).length >= 4) {
      chunks.push(slice);
    }
  }
  return chunks;
}

function matchCase(candidate: string, template: string): string {
  if (!candidate || !template) return candidate;
  const first = template[0];
  if (first >= 'A' && first <= 'Z') {
    return candidate[0].toUpperCase() + candidate.slice(1).toLowerCase();
  }
  return candidate.toLowerCase();
}

function buildNumericDistractors(rawToken: string, seed: string): string[] {
  const match = rawToken.match(/^([^\d]*)(\d[\d,]*(?:\.\d+)?)([^\d]*)$/);
  if (!match) return [];
  const [, prefix, numStr, suffix] = match;
  const hasDecimal = numStr.includes('.');
  const cleanNum = Number(numStr.replace(/,/g, ''));
  if (!Number.isFinite(cleanNum)) return [];

  const offsets = cleanNum >= 100
    ? [-0.35, -0.18, 0.22, 0.45, 0.65, -0.5]
    : cleanNum >= 10
      ? [-0.4, -0.2, 0.25, 0.5, 0.8, -0.6]
      : [-2, -1, 1, 2, 3, 4];

  const out = new Set<string>();
  const hashOffset = deterministicHash(seed) % offsets.length;
  for (let k = 0; k < offsets.length && out.size < 3; k++) {
    const delta = offsets[(k + hashOffset) % offsets.length];
    let candidateVal =
      Math.abs(delta) < 1 && cleanNum >= 10
        ? cleanNum * (1 + delta)
        : cleanNum + delta;
    if (candidateVal < 0) candidateVal = Math.abs(candidateVal) + 2;
    const formatted = hasDecimal
      ? candidateVal.toFixed(numStr.split('.')[1]?.length || 1)
      : Math.round(candidateVal).toLocaleString();
    const full = `${prefix}${formatted}${suffix}`;
    if (full !== rawToken && candidateVal > 0) {
      out.add(full);
    }
  }
  return Array.from(out).slice(0, 3);
}

function extractVocabulary(cleanText: string): {
  conceptWords: string[];
  properEntities: string[];
} {
  const tokens = cleanText.match(/[A-Za-z][A-Za-z'-]{2,}/g) ?? [];
  const conceptSet = new Map<string, string>();
  const entitySet = new Set<string>();

  for (const tok of tokens) {
    const lower = tok.toLowerCase();
    if (tok.length >= 5 && !STOPWORDS.has(lower)) {
      if (!conceptSet.has(lower)) {
        conceptSet.set(lower, lower);
      }
    }
    if (
      tok.length >= 4 &&
      tok[0] >= 'A' &&
      tok[0] <= 'Z' &&
      tok.slice(1) !== tok.slice(1).toUpperCase() &&
      !STOPWORDS.has(lower)
    ) {
      entitySet.add(tok);
    }
  }

  return {
    conceptWords: Array.from(conceptSet.values()),
    properEntities: Array.from(entitySet),
  };
}

function pickConceptDistractors(
  targetWord: string,
  vocab: string[],
  seed: string
): string[] {
  const targetLower = targetWord.toLowerCase();
  const candidates = vocab.filter(
    (w) =>
      w.toLowerCase() !== targetLower &&
      !w.toLowerCase().includes(targetLower) &&
      !targetLower.includes(w.toLowerCase())
  );

  // Sort by closeness in length to targetWord, then shuffle slightly via seed
  const sorted = [...candidates].sort(
    (a, b) =>
      Math.abs(a.length - targetWord.length) -
      Math.abs(b.length - targetWord.length)
  );
  const topPool = shuffleWithSeed(sorted.slice(0, 12), seed);
  const chosen: string[] = [];

  for (const item of topPool) {
    if (chosen.length >= 3) break;
    const formatted = matchCase(item, targetWord);
    if (formatted.toLowerCase() !== targetLower && !chosen.includes(formatted)) {
      chosen.push(formatted);
    }
  }

  for (const fallback of shuffleWithSeed(FALLBACK_CONCEPT_WORDS, seed)) {
    if (chosen.length >= 3) break;
    const formatted = matchCase(fallback, targetWord);
    if (
      formatted.toLowerCase() !== targetLower &&
      !chosen.some((c) => c.toLowerCase() === formatted.toLowerCase())
    ) {
      chosen.push(formatted);
    }
  }

  return chosen.slice(0, 3);
}

function buildOptionsArray(
  correct: string,
  distractors: string[],
  seed: string
): { options: string[]; correctIndex: number } {
  const unique = [correct];
  for (const d of distractors) {
    if (d && !unique.some((u) => u.toLowerCase() === d.toLowerCase())) {
      unique.push(d);
    }
  }
  let idx = 0;
  while (unique.length < 4 && idx < FALLBACK_CONCEPT_WORDS.length) {
    const fb = matchCase(FALLBACK_CONCEPT_WORDS[idx++], correct);
    if (!unique.some((u) => u.toLowerCase() === fb.toLowerCase())) {
      unique.push(fb);
    }
  }

  const shuffled = shuffleWithSeed(unique.slice(0, 4), seed);
  const correctIndex = Math.max(
    0,
    shuffled.findIndex((o) => o === correct)
  );
  return { options: shuffled, correctIndex };
}

function truncateContext(sentence: string, maxChars = 190): string {
  if (sentence.length <= maxChars) return sentence;
  return `${sentence.slice(0, maxChars - 1).trimEnd()}…`;
}

function pickSectionLabel(index: number, total: number): string {
  if (total <= 1) return 'Passage';
  const ratio = index / Math.max(1, total - 1);
  if (ratio < 0.34) return 'Opening Section';
  if (ratio < 0.68) return 'Middle Section';
  return 'Closing Section';
}

/**
 * Generates grounded multiple-choice retention questions directly from a document's
 * text and chapter map so users verify recall immediately after finishing a read.
 */
export function generateRetentionQuiz(
  doc: IngestedDocument,
  questionCount = 4,
  attemptSeed = 0
): RetentionQuestion[] {
  const targetCount = Math.max(1, Math.min(8, Math.round(questionCount || 4)));
  const cleanText = stripConversionSymbols(doc.rawText || '').trim();
  if (!cleanText) return [];

  const sentences = extractReadableSentences(cleanText);
  const { conceptWords, properEntities } = extractVocabulary(cleanText);
  const questions: RetentionQuestion[] = [];
  const usedKeys = new Set<string>();

  // 1. Structural / Chapter Opening Question if chapterMap has >= 2 sections
  if (doc.chapterMap && doc.chapterMap.length >= 2 && questions.length < targetCount) {
    const targetChapterIdx =
      attemptSeed % 2 === 0 ? 0 : doc.chapterMap.length - 1;
    const targetChapter = doc.chapterMap[targetChapterIdx];
    const otherTitles = doc.chapterMap
      .filter((_, idx) => idx !== targetChapterIdx)
      .map((c) => c.title)
      .filter((t) => t && t !== targetChapter.title);

    const syntheticHeadings = [
      'Appendix: Methodological Notes',
      'Historical Calibration Overview',
      'Executive Summary & Metrics',
      'Experimental Control Findings',
    ];
    const distractors = [...otherTitles];
    for (const h of syntheticHeadings) {
      if (distractors.length >= 3) break;
      if (h !== targetChapter.title && !distractors.includes(h)) {
        distractors.push(h);
      }
    }

    const seed = `${doc.id}_chap_${attemptSeed}`;
    const { options, correctIndex } = buildOptionsArray(
      targetChapter.title,
      distractors.slice(0, 3),
      seed
    );

    const positionLabel = targetChapterIdx === 0 ? 'opened' : 'concluded';
    questions.push({
      id: `q_struct_${doc.id}_${attemptSeed}`,
      type: 'structure-synthesis' as RetentionQuestionType,
      prompt: `Which section ${positionLabel} "${doc.title}"?`,
      contextExcerpt: `Document outline across ${doc.chapterMap.length} sections.`,
      options,
      correctIndex,
      explanation: `"${targetChapter.title}" ${positionLabel} the structured sections of "${doc.title}".`,
    });
    usedKeys.add(`chapter:${targetChapter.title}`);
  }

  // 2. Prioritize balanced coverage across Opening, Middle, and Closing sentences
  const orderedIndices: number[] = [];
  if (sentences.length > 0) {
    const startIdx = attemptSeed % sentences.length;
    const step = Math.max(1, Math.floor(sentences.length / Math.max(1, targetCount)));
    for (let pass = 0; pass < sentences.length; pass++) {
      const idx = (startIdx + pass * step) % sentences.length;
      if (!orderedIndices.includes(idx)) orderedIndices.push(idx);
    }
    for (let i = 0; i < sentences.length; i++) {
      if (!orderedIndices.includes(i)) orderedIndices.push(i);
    }
  }

  // Try Fact/Numeric/Entity recall first where available
  for (const sIdx of orderedIndices) {
    if (questions.length >= Math.min(targetCount, 2 + (attemptSeed % 2))) break;
    const sentence = sentences[sIdx];
    const numMatch = sentence.match(/(?:^|\s)([$€£]?\d[\d,]*(?:\.\d+)?%?)(?=[\s.,;!?)]|$)/);
    if (numMatch && numMatch[1]) {
      const targetNum = numMatch[1];
      const dedupeKey = `fact:${sIdx}:${targetNum}`;
      if (usedKeys.has(dedupeKey)) continue;

      const distractors = buildNumericDistractors(
        targetNum,
        `${doc.id}_${sIdx}_${attemptSeed}`
      );
      if (distractors.length < 3) continue;

      const blanked = sentence.replace(
        new RegExp(`(?<=^|\\s)${escapeRegExp(targetNum)}(?=[\\s.,;!?)]|$)`),
        '_______'
      );
      if (!blanked.includes('_______')) continue;

      const { options, correctIndex } = buildOptionsArray(
        targetNum,
        distractors,
        `${doc.id}_num_${sIdx}_${attemptSeed}`
      );
      const section = pickSectionLabel(sIdx, sentences.length);

      questions.push({
        id: `q_fact_${doc.id}_${sIdx}_${attemptSeed}`,
        type: 'fact-recall',
        prompt: `${section}: Fill in the exact value from what you just read:\n"${truncateContext(blanked)}"`,
        contextExcerpt: truncateContext(sentence),
        options,
        correctIndex,
        explanation: `Source passage: "${truncateContext(sentence, 220)}"`,
      });
      usedKeys.add(dedupeKey);
    }
  }

  // 3. Fill remaining questions with Key Concept Cloze & Mid-sentence Entity Recall
  for (const sIdx of orderedIndices) {
    if (questions.length >= targetCount) break;
    const sentence = sentences[sIdx];

    // Candidate target words in this sentence (exclude very first word to vary targets)
    const rawWords = sentence.match(/\b[A-Za-z][A-Za-z'-]{4,16}\b/g) ?? [];
    const scoredWords = rawWords
      .filter((w) => !STOPWORDS.has(w.toLowerCase()))
      .filter((w) => !usedKeys.has(`word:${w.toLowerCase()}`))
      .sort((a, b) => b.length - a.length);

    if (scoredWords.length === 0) continue;

    const targetWord = scoredWords[attemptSeed % Math.min(2, scoredWords.length)];
    const blanked = sentence.replace(
      new RegExp(`\\b${escapeRegExp(targetWord)}\\b`),
      '_______'
    );
    if (!blanked.includes('_______')) continue;

    const isEntity =
      properEntities.includes(targetWord) && !sentence.startsWith(targetWord);
    const distractors = isEntity && properEntities.length >= 4
      ? shuffleWithSeed(
          properEntities.filter((e) => e.toLowerCase() !== targetWord.toLowerCase()),
          `${doc.id}_ent_${sIdx}_${attemptSeed}`
        ).slice(0, 3)
      : pickConceptDistractors(
          targetWord,
          conceptWords,
          `${doc.id}_cpt_${sIdx}_${attemptSeed}`
        );

    const { options, correctIndex } = buildOptionsArray(
      targetWord,
      distractors,
      `${doc.id}_q_${sIdx}_${attemptSeed}`
    );

    const section = pickSectionLabel(sIdx, sentences.length);
    const qType: RetentionQuestionType = isEntity
      ? 'fact-recall'
      : sIdx >= Math.floor(sentences.length * 0.66)
        ? 'structure-synthesis'
        : 'key-concept';

    questions.push({
      id: `q_cpt_${doc.id}_${sIdx}_${attemptSeed}`,
      type: qType,
      prompt: `${section}: Complete the key concept from the reading:\n"${truncateContext(blanked)}"`,
      contextExcerpt: truncateContext(sentence),
      options,
      correctIndex,
      explanation: `Source passage: "${truncateContext(sentence, 220)}"`,
    });
    usedKeys.add(`word:${targetWord.toLowerCase()}`);
  }

  return questions.slice(0, targetCount);
}

