import { stripConversionSymbols } from '../conversions/textConverter';

export interface CausalRelation {
  cause: string;
  effect: string;
  connector: string;
}

export interface CaveatBoundary {
  qualifier: string;
  clause: string;
}

export interface SequenceMarker {
  cue: string;
  clause: string;
}

export type AuthorIntentTone =
  | 'empirical_explanatory'
  | 'instructional_procedural'
  | 'cautionary_analytical'
  | 'persuasive_argumentative'
  | 'narrative_descriptive';

export interface AnalyzedSentence {
  sentenceIndex: number;
  paragraphIndex: number;
  startOffset: number;
  endOffset: number;
  verbatim: string;
  words: string[];
  contentTerms: string[];
  keyPhrases: string[];
  metricsAndEntities: string[];
  thesisScore: number;
  causalRelation: CausalRelation | null;
  caveatOrBoundary: CaveatBoundary | null;
  sequenceMarker: SequenceMarker | null;
  positionRatio: number;
  isHeading: boolean;
}

export interface AnalyzedParagraph {
  paragraphIndex: number;
  startOffset: number;
  endOffset: number;
  text: string;
  heading: string | null;
  sentenceIndices: number[];
}

export interface DocumentAnalysis {
  cleanText: string;
  wordCount: number;
  distinctWordCount: number;
  paragraphs: AnalyzedParagraph[];
  sentences: AnalyzedSentence[];
  headings: string[];
  termFrequencies: Map<string, number>;
  termIdf: Map<string, number>;
  globalEntities: string[];
  globalMetrics: string[];
  globalKeyPhrases: string[];
  dominantIntentTone: AuthorIntentTone;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'have', 'were', 'been',
  'being', 'will', 'would', 'could', 'should', 'there', 'their', 'about', 'which',
  'when', 'where', 'while', 'what', 'into', 'over', 'under', 'after', 'before',
  'between', 'through', 'during', 'above', 'below', 'than', 'then', 'them', 'they',
  'these', 'those', 'such', 'some', 'more', 'most', 'very', 'also', 'only', 'just',
  'each', 'other', 'does', 'doing', 'done', 'made', 'make', 'many', 'much', 'even',
  'still', 'both', 'here', 'your', 'yours', 'ours', 'ourselves', 'himself', 'herself',
  'itself', 'themselves', 'because', 'while', 'until', 'against', 'within', 'without',
  'across', 'toward', 'towards', 'around', 'every', 'either', 'neither', 'often',
  'never', 'always', 'however', 'therefore', 'although', 'though', 'since', 'unless',
  'rather', 'instead', 'actually', 'simply', 'really', 'quite', 'already', 'almost',
  'enough', 'perhaps', 'might', 'must', 'shall', 'cannot', 'cant', 'dont', 'doesnt',
  'didnt', 'wont', 'isnt', 'arent', 'wasnt', 'werent', 'hasnt', 'havent', 'hadnt',
  'into', 'onto', 'upon', 'from', 'they', 'them', 'well', 'back', 'down', 'away',
]);

const ABBREVIATIONS = new Set([
  'dr.', 'mr.', 'mrs.', 'ms.', 'prof.', 'sr.', 'jr.', 'st.', 'vs.', 'etc.',
  'e.g.', 'i.e.', 'fig.', 'no.', 'inc.', 'ltd.', 'corp.', 'co.', 'dept.',
  'u.s.', 'u.s.a.', 'u.k.', 'e.u.', 'ph.d.', 'm.d.', 'b.a.', 'm.a.',
  'jan.', 'feb.', 'mar.', 'apr.', 'jun.', 'jul.', 'aug.', 'sep.', 'sept.',
  'oct.', 'nov.', 'dec.', 'approx.', 'est.', 'vol.', 'pp.', 'ed.',
]);

const THESIS_VERBS = [
  'demonstrates', 'demonstrate', 'argues', 'argue', 'reveals', 'reveal',
  'establishes', 'establish', 'requires', 'require', 'enables', 'enable',
  'transforms', 'transform', 'solves', 'solve', 'proves', 'prove',
  'explains', 'explain', 'drives', 'drive', 'indicates', 'indicate',
  'highlights', 'highlight', 'ensures', 'ensure', 'strengthens', 'strengthen',
  'depends', 'depend', 'relies', 'rely', 'determines', 'determine',
  'eliminates', 'eliminate', 'accelerates', 'accelerate', 'stabilizes', 'stabilize',
  'shows', 'show', 'suggests', 'suggest', 'confirms', 'confirm', 'reduces', 'reduce',
  'increases', 'increase', 'improves', 'improve', 'prevents', 'prevent',
];

const CAUSAL_PATTERNS: Array<{ regex: RegExp; connector: string; order: 'effect-cause' | 'cause-effect' }> = [
  { regex: /\b(because|since|due to|as a result of|owing to)\b/i, connector: 'because', order: 'effect-cause' },
  { regex: /\b(therefore|thus|consequently|hence|as a result|so that)\b/i, connector: 'therefore', order: 'cause-effect' },
  { regex: /\b(leads to|results in|causes|triggers|drives|enables|allows|prevents|forces|forcing|ensures|producing|reducing|increasing)\b/i, connector: 'leads to', order: 'cause-effect' },
  { regex: /\b(by\s+[a-z]{4,}ing)\b/i, connector: 'by', order: 'effect-cause' },
];

const CAVEAT_MARKERS = [
  'only when', 'only if', 'not always', 'rather than', 'at least', 'at most',
  'limited to', 'except when', 'even though', 'however', 'although', 'despite',
  'unless', 'without', 'cannot', 'rarely', 'except', 'only', 'above', 'below',
  'exceeding', 'roughly', 'approximately', 'primarily', 'whereas', 'while',
  'yet', 'still', 'caveat', 'constraint', 'boundary', 'threshold', 'never',
  'must not', 'fails when', 'breaks down',
];

const SEQUENCE_MARKERS = [
  'first', 'initially', 'to begin', 'before', 'prior to', 'second', 'next',
  'then', 'afterward', 'afterwards', 'subsequently', 'followed by', 'after',
  'during', 'meanwhile', 'once', 'finally', 'eventually', 'lastly', 'ultimately',
  'third', 'step', 'phase', 'stage',
];

const WORD_TOKEN_REGEX = /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g;
const METRIC_REGEX = /(?:[$€£¥]\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:million|billion|thousand|k|m|b))?|\b\d[\d,]*(?:\.\d+)?(?:\s?(?:%|percent|ms|milliseconds?|seconds?|minutes?|hours?|days?|weeks?|months?|years?|wpm|km|miles?|meters?|kg|mb|gb|tb|hz|khz|mhz|ghz|degrees?|°[cf]?|x))?\b)/gi;

export function normalizeAssessmentText(rawText: string): string {
  if (!rawText) return '';
  return stripConversionSymbols(rawText)
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function extractWords(text: string): string[] {
  return text.match(WORD_TOKEN_REGEX) ?? [];
}

function isSentenceBoundary(text: string, punctuationIndex: number): boolean {
  const ch = text[punctuationIndex];
  if (ch !== '.' && ch !== '!' && ch !== '?') return false;

  const nextChar = text[punctuationIndex + 1];
  const prevChar = punctuationIndex > 0 ? text[punctuationIndex - 1] : '';

  // Decimal numbers / version numbers like 3.14 or v2.0
  if (ch === '.' && /\d/.test(prevChar) && nextChar !== undefined && /\d/.test(nextChar)) {
    return false;
  }

  // Ellipsis ...
  if (ch === '.' && nextChar === '.') {
    return false;
  }

  // Must be followed by end-of-string, whitespace, or closing quote/paren + whitespace/end
  let lookahead = punctuationIndex + 1;
  while (lookahead < text.length && /["'”’)\]]/.test(text[lookahead])) {
    lookahead++;
  }
  if (lookahead < text.length && !/\s/.test(text[lookahead])) {
    return false;
  }

  if (ch === '.') {
    // Check abbreviation immediately preceding the period
    const prefixStart = Math.max(0, punctuationIndex - 14);
    const prefix = text.slice(prefixStart, punctuationIndex + 1);
    const tokenMatch = prefix.match(/(?:^|[\s(])([A-Za-z.]+)$/);
    if (tokenMatch) {
      const candidate = tokenMatch[1].toLowerCase();
      if (ABBREVIATIONS.has(candidate)) {
        return false;
      }
      // Single-letter initial like "A." followed by capitalized word
      if (/^[a-z]\.$/.test(candidate)) {
        const afterWs = text.slice(lookahead).trimStart();
        if (afterWs.length > 0 && /^[A-Z]/.test(afterWs)) {
          return false;
        }
      }
    }
  }

  return true;
}

interface RawSentenceSpan {
  startOffset: number;
  endOffset: number;
  verbatim: string;
  paragraphIndex: number;
  isHeading: boolean;
}

function segmentCleanText(cleanText: string): {
  paragraphs: AnalyzedParagraph[];
  rawSpans: RawSentenceSpan[];
  headings: string[];
} {
  const paragraphs: AnalyzedParagraph[] = [];
  const rawSpans: RawSentenceSpan[] = [];
  const headings: string[] = [];

  if (!cleanText) {
    return { paragraphs, rawSpans, headings };
  }

  // Locate paragraphs via double-newline boundaries, preserving exact offsets in cleanText
  const paraRegex = /\n{2,}/g;
  const paraRanges: Array<{ start: number; end: number }> = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = paraRegex.exec(cleanText)) !== null) {
    if (match.index > lastIdx) {
      paraRanges.push({ start: lastIdx, end: match.index });
    }
    lastIdx = match.index + match[0].length;
  }
  if (lastIdx < cleanText.length) {
    paraRanges.push({ start: lastIdx, end: cleanText.length });
  }

  let currentHeading: string | null = null;

  paraRanges.forEach((range, paraIdx) => {
    const paraText = cleanText.slice(range.start, range.end);
    const trimmedPara = paraText.trim();
    if (!trimmedPara) return;

    const leadingTrim = paraText.length - paraText.trimStart().length;
    const absParaStart = range.start + leadingTrim;
    const absParaEnd = absParaStart + trimmedPara.length;

    // Check if the entire paragraph is a markdown heading line
    const isMarkdownHeading = /^#{1,6}\s+.+$/.test(trimmedPara) && !trimmedPara.includes('\n');
    if (isMarkdownHeading) {
      const headingLabel = trimmedPara.replace(/^#{1,6}\s+/, '').trim();
      currentHeading = headingLabel;
      headings.push(headingLabel);
      paragraphs.push({
        paragraphIndex: paraIdx,
        startOffset: absParaStart,
        endOffset: absParaEnd,
        text: trimmedPara,
        heading: headingLabel,
        sentenceIndices: [],
      });
      return;
    }

    const sentenceIndices: number[] = [];

    // Split paragraph into lines first if it contains heading lines mixed with prose
    const lineParts: Array<{ start: number; end: number; text: string }> = [];
    let lineStart = absParaStart;
    for (let i = absParaStart; i <= absParaEnd; i++) {
      if (i === absParaEnd || cleanText[i] === '\n') {
        const rawLine = cleanText.slice(lineStart, i);
        const trimLine = rawLine.trim();
        if (trimLine) {
          const lead = rawLine.length - rawLine.trimStart().length;
          lineParts.push({
            start: lineStart + lead,
            end: lineStart + lead + trimLine.length,
            text: trimLine,
          });
        }
        lineStart = i + 1;
      }
    }

    // Group non-heading lines back into contiguous spans when they are prose
    for (const part of lineParts) {
      if (/^#{1,6}\s+.+$/.test(part.text)) {
        const headingLabel = part.text.replace(/^#{1,6}\s+/, '').trim();
        currentHeading = headingLabel;
        headings.push(headingLabel);
        continue;
      }

      // Segment sentence boundaries within this span using exact offsets in cleanText
      let segStart = part.start;
      for (let i = part.start; i < part.end; i++) {
        if (isSentenceBoundary(cleanText, i)) {
          let endPos = i + 1;
          while (endPos < part.end && /["'”’)\]]/.test(cleanText[endPos])) {
            endPos++;
          }
          const slice = cleanText.slice(segStart, endPos);
          const trimmed = slice.trim();
          if (trimmed.length > 0) {
            const lead = slice.length - slice.trimStart().length;
            const sStart = segStart + lead;
            const sEnd = sStart + trimmed.length;
            const spanIdx = rawSpans.length;
            rawSpans.push({
              startOffset: sStart,
              endOffset: sEnd,
              verbatim: cleanText.slice(sStart, sEnd),
              paragraphIndex: paraIdx,
              isHeading: false,
            });
            sentenceIndices.push(spanIdx);
          }
          segStart = endPos;
          while (segStart < part.end && /\s/.test(cleanText[segStart])) {
            segStart++;
          }
        }
      }

      if (segStart < part.end) {
        const slice = cleanText.slice(segStart, part.end);
        const trimmed = slice.trim();
        if (trimmed.length > 0) {
          const lead = slice.length - slice.trimStart().length;
          const sStart = segStart + lead;
          const sEnd = sStart + trimmed.length;
          const spanIdx = rawSpans.length;
          rawSpans.push({
            startOffset: sStart,
            endOffset: sEnd,
            verbatim: cleanText.slice(sStart, sEnd),
            paragraphIndex: paraIdx,
            isHeading: false,
          });
          sentenceIndices.push(spanIdx);
        }
      }
    }

    paragraphs.push({
      paragraphIndex: paraIdx,
      startOffset: absParaStart,
      endOffset: absParaEnd,
      text: trimmedPara,
      heading: currentHeading,
      sentenceIndices,
    });
  });

  return { paragraphs, rawSpans, headings };
}

function extractMetricsAndEntities(sentence: string): {
  metrics: string[];
  entities: string[];
  combined: string[];
} {
  const metrics = new Set<string>();
  const entities = new Set<string>();

  const metricMatches = sentence.match(METRIC_REGEX) ?? [];
  for (const m of metricMatches) {
    const clean = m.trim();
    if (clean.length > 0) {
      metrics.add(clean);
    }
  }

  // Capitalized proper noun phrases (skip sentence-initial single capitalized word unless multi-word)
  const words = sentence.split(/\s+/);
  let i = 0;
  while (i < words.length) {
    const cleanWord = words[i].replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9-]+$/g, '');
    const isProper = /^[A-Z][A-Za-z0-9-]{1,}$/.test(cleanWord) || /^[A-Z]{2,}$/.test(cleanWord);
    if (isProper) {
      const phraseParts = [cleanWord];
      let j = i + 1;
      while (j < words.length) {
        const nextClean = words[j].replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9-]+$/g, '');
        if (/^[A-Z][A-Za-z0-9-]{1,}$/.test(nextClean) || /^[A-Z]{2,}$/.test(nextClean)) {
          phraseParts.push(nextClean);
          j++;
        } else {
          break;
        }
      }
      const phrase = phraseParts.join(' ');
      const lowerPhrase = phrase.toLowerCase();
      // Keep multi-word phrases anywhere, or single proper nouns / acronyms after index 0
      if ((phraseParts.length >= 2 || i > 0 || /^[A-Z]{2,}$/.test(cleanWord)) && !STOP_WORDS.has(lowerPhrase)) {
        entities.add(phrase);
      }
      i = j;
    } else {
      i++;
    }
  }

  return {
    metrics: Array.from(metrics),
    entities: Array.from(entities),
    combined: Array.from(new Set([...metrics, ...entities])),
  };
}

function extractKeyPhrases(sentence: string, contentTerms: string[]): string[] {
  const phrases = new Set<string>();
  const tokens = extractWords(sentence);

  for (let i = 0; i < tokens.length - 1; i++) {
    const w1 = tokens[i];
    const w2 = tokens[i + 1];
    const l1 = w1.toLowerCase();
    const l2 = w2.toLowerCase();
    if (l1.length >= 4 && l2.length >= 4 && !STOP_WORDS.has(l1) && !STOP_WORDS.has(l2)) {
      phrases.add(`${w1} ${w2}`);
    }
  }

  if (phrases.size === 0) {
    for (const term of contentTerms.slice(0, 3)) {
      phrases.add(term);
    }
  }

  return Array.from(phrases).slice(0, 5);
}

function extractCausalRelation(sentence: string): CausalRelation | null {
  for (const pattern of CAUSAL_PATTERNS) {
    const match = pattern.regex.exec(sentence);
    if (!match || match.index === undefined) continue;

    const left = sentence.slice(0, match.index).replace(/[,;:\s]+$/, '').trim();
    const right = sentence
      .slice(match.index + match[0].length)
      .replace(/^[,;:\s]+/, '')
      .replace(/[.!?]+$/, '')
      .trim();

    if (left.length < 12 || right.length < 12) continue;

    if (pattern.order === 'effect-cause') {
      return {
        cause: pattern.connector === 'by' ? `${match[0].trim()} ${right}` : right,
        effect: left,
        connector: match[0].trim().toLowerCase(),
      };
    }

    return {
      cause: left,
      effect: right,
      connector: match[0].trim().toLowerCase(),
    };
  }
  return null;
}

function extractCaveatBoundary(sentence: string): CaveatBoundary | null {
  const lower = sentence.toLowerCase();
  for (const marker of CAVEAT_MARKERS) {
    const idx = lower.indexOf(marker);
    if (idx === -1) continue;
    // Verify word boundary
    const beforeOk = idx === 0 || !/[a-z]/.test(lower[idx - 1]);
    const afterIdx = idx + marker.length;
    const afterOk = afterIdx >= lower.length || !/[a-z]/.test(lower[afterIdx]);
    if (!beforeOk || !afterOk) continue;

    const clause = sentence.slice(idx).replace(/[.!?]+$/, '').trim();
    if (clause.length >= 12) {
      return { qualifier: marker, clause };
    }
  }
  return null;
}

function extractSequenceMarker(sentence: string): SequenceMarker | null {
  const lower = sentence.toLowerCase();
  for (const cue of SEQUENCE_MARKERS) {
    const idx = lower.indexOf(cue);
    if (idx === -1) continue;
    const beforeOk = idx === 0 || !/[a-z]/.test(lower[idx - 1]);
    const afterIdx = idx + cue.length;
    const afterOk = afterIdx >= lower.length || !/[a-z]/.test(lower[afterIdx]);
    if (!beforeOk || !afterOk) continue;

    return {
      cue,
      clause: sentence.replace(/[.!?]+$/, '').trim(),
    };
  }
  return null;
}

function detectDominantIntentTone(cleanText: string): AuthorIntentTone {
  const lower = cleanText.toLowerCase();
  const scores: Record<AuthorIntentTone, number> = {
    empirical_explanatory: 0,
    instructional_procedural: 0,
    cautionary_analytical: 0,
    persuasive_argumentative: 0,
    narrative_descriptive: 0,
  };

  const countMatches = (words: string[]): number =>
    words.reduce((acc, w) => acc + (lower.includes(w) ? 1 : 0), 0);

  scores.empirical_explanatory +=
    countMatches(['research', 'study', 'data', 'measured', 'percent', 'mechanism', 'evidence', 'demonstrates', 'experiment', 'verified', 'observed']) * 2;
  scores.instructional_procedural +=
    countMatches(['step', 'first', 'should', 'configure', 'practice', 'train', 'method', 'technique', 'workflow', 'guide', 'protocol', 'ensure']) * 2;
  scores.cautionary_analytical +=
    countMatches(['however', 'risk', 'caveat', 'limit', 'warning', 'trade-off', 'tradeoff', 'fails', 'avoid', 'bottleneck', 'ceiling', 'constraint', 'unless']) * 2;
  scores.persuasive_argumentative +=
    countMatches(['must', 'essential', 'vital', 'argue', 'superior', 'outperforms', 'imperative', 'critical', 'transforms', 'breakthrough']) * 2;
  scores.narrative_descriptive +=
    countMatches(['walked', 'remembered', 'morning', 'evening', 'voice', 'story', 'journey', 'watched', 'felt', 'whispered']) * 2;

  let best: AuthorIntentTone = 'empirical_explanatory';
  let bestScore = -1;
  for (const [tone, score] of Object.entries(scores) as Array<[AuthorIntentTone, number]>) {
    if (score > bestScore) {
      bestScore = score;
      best = tone;
    }
  }
  return best;
}

export function analyzeDocument(rawText: string): DocumentAnalysis {
  const cleanText = normalizeAssessmentText(rawText);
  const allWords = extractWords(cleanText);
  const wordCount = allWords.length;
  const distinctSet = new Set(allWords.map((w) => w.toLowerCase()));
  const distinctWordCount = distinctSet.size;

  const { paragraphs, rawSpans, headings } = segmentCleanText(cleanText);

  const termFrequencies = new Map<string, number>();
  const sentenceDocFreq = new Map<string, number>();

  const perSentenceTerms: string[][] = rawSpans.map((span) => {
    const words = extractWords(span.verbatim);
    const content = words
      .map((w) => w.toLowerCase())
      .filter((w) => w.length >= 3 && !STOP_WORDS.has(w) && !/^\d+$/.test(w));

    const uniqueInSentence = new Set(content);
    for (const term of content) {
      termFrequencies.set(term, (termFrequencies.get(term) ?? 0) + 1);
    }
    for (const term of uniqueInSentence) {
      sentenceDocFreq.set(term, (sentenceDocFreq.get(term) ?? 0) + 1);
    }
    return content;
  });

  const totalSentences = Math.max(1, rawSpans.length);
  const termIdf = new Map<string, number>();
  for (const [term, df] of sentenceDocFreq.entries()) {
    termIdf.set(term, Math.log((totalSentences + 1) / (df + 1)) + 1);
  }

  const globalEntities = new Set<string>();
  const globalMetrics = new Set<string>();
  const globalKeyPhrases = new Set<string>();

  const sentences: AnalyzedSentence[] = rawSpans.map((span, idx) => {
    const words = extractWords(span.verbatim);
    const contentTerms = perSentenceTerms[idx];
    const { metrics, entities, combined } = extractMetricsAndEntities(span.verbatim);
    const keyPhrases = extractKeyPhrases(span.verbatim, contentTerms);

    metrics.forEach((m) => globalMetrics.add(m));
    entities.forEach((e) => globalEntities.add(e));
    keyPhrases.forEach((kp) => globalKeyPhrases.add(kp));

    // TF-IDF centrality score + thesis verb & positional bonus
    const tfidfSum = contentTerms.reduce((acc, term) => {
      const tf = termFrequencies.get(term) ?? 1;
      const idf = termIdf.get(term) ?? 1;
      return acc + Math.log1p(tf) * idf;
    }, 0);
    const normalizedTfidf = contentTerms.length > 0 ? tfidfSum / Math.sqrt(contentTerms.length) : 0;

    const lower = span.verbatim.toLowerCase();
    const hasThesisVerb = THESIS_VERBS.some((v) => lower.includes(v));
    const positionRatio = rawSpans.length <= 1 ? 0 : idx / (rawSpans.length - 1);
    const positionBonus = positionRatio <= 0.25 || positionRatio >= 0.8 ? 1.4 : 0;
    const lengthBonus = words.length >= 10 && words.length <= 36 ? 1.0 : 0;
    const thesisScore = normalizedTfidf + (hasThesisVerb ? 2.0 : 0) + positionBonus + lengthBonus;

    return {
      sentenceIndex: idx,
      paragraphIndex: span.paragraphIndex,
      startOffset: span.startOffset,
      endOffset: span.endOffset,
      verbatim: span.verbatim,
      words,
      contentTerms,
      keyPhrases,
      metricsAndEntities: combined,
      thesisScore,
      causalRelation: extractCausalRelation(span.verbatim),
      caveatOrBoundary: extractCaveatBoundary(span.verbatim),
      sequenceMarker: extractSequenceMarker(span.verbatim),
      positionRatio,
      isHeading: span.isHeading,
    };
  });

  return {
    cleanText,
    wordCount,
    distinctWordCount,
    paragraphs,
    sentences,
    headings,
    termFrequencies,
    termIdf,
    globalEntities: Array.from(globalEntities),
    globalMetrics: Array.from(globalMetrics),
    globalKeyPhrases: Array.from(globalKeyPhrases),
    dominantIntentTone: detectDominantIntentTone(cleanText),
  };
}

/**
 * Returns an exact 1- or 2-sentence verbatim excerpt from `analysis.cleanText`
 * centered around `sentenceIndex`. Guaranteed: `analysis.cleanText.includes(excerpt) === true`.
 */
export function buildVerbatimExcerpt(
  analysis: DocumentAnalysis,
  sentenceIndex: number,
  preferTwoSentences = false
): string {
  const s = analysis.sentences[sentenceIndex];
  if (!s) return analysis.cleanText;

  if (preferTwoSentences) {
    const next = analysis.sentences[sentenceIndex + 1];
    if (next && next.paragraphIndex === s.paragraphIndex) {
      const combined = analysis.cleanText.slice(s.startOffset, next.endOffset);
      if (combined.length <= 420 && analysis.cleanText.includes(combined)) {
        return combined;
      }
    }
    const prev = analysis.sentences[sentenceIndex - 1];
    if (prev && prev.paragraphIndex === s.paragraphIndex) {
      const combined = analysis.cleanText.slice(prev.startOffset, s.endOffset);
      if (combined.length <= 420 && analysis.cleanText.includes(combined)) {
        return combined;
      }
    }
  }

  return analysis.cleanText.slice(s.startOffset, s.endOffset);
}
