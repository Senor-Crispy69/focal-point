import { OPTION_KEYS, OptionKey } from './assessmentTypes';
import { AnalyzedSentence, DocumentAnalysis } from './textAnalyzer';

export const FORBIDDEN_OPTION_REGEX =
  /\b(all|none|both|neither)\s+of\s+the\s+above\b/i;

export const MAX_OPTION_LENGTH_RATIO = 1.65;
const TARGET_LENGTH_RATIO = 1.5;

export interface OptionDraft {
  correct: string;
  falseAssociation: string;
  overGeneralization: string;
  contrastReversal: string;
}

export interface BalancedOptionsResult {
  options: Record<OptionKey, string>;
  correctKey: OptionKey;
  trapLabel: string;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function cleanClause(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/^[,;:\-–—\s]+/, '')
    .replace(/[\s]+$/g, '')
    .trim();
}

function capitalizeFirst(text: string): string {
  const trimmed = cleanClause(text);
  if (!trimmed) return trimmed;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

function ensureTerminalPeriod(text: string): string {
  const trimmed = cleanClause(text);
  if (!trimmed) return trimmed;
  if (/[.!?]$/.test(trimmed)) return trimmed;
  return `${trimmed}.`;
}

function stripTerminalPunctuation(text: string): string {
  return cleanClause(text).replace(/[.!?]+$/, '').trim();
}

function trimToLengthAtWordBoundary(text: string, maxLen: number): string {
  const clean = stripTerminalPunctuation(text);
  if (clean.length <= maxLen - 1) {
    return ensureTerminalPeriod(clean);
  }
  const budget = Math.max(24, maxLen - 1);
  let cut = clean.slice(0, budget);
  const lastSpace = cut.lastIndexOf(' ');
  if (lastSpace > budget * 0.65) {
    cut = cut.slice(0, lastSpace);
  }
  cut = cut.replace(/[,;:\-–—\s]+$/, '').trim();
  return ensureTerminalPeriod(cut);
}

const NEUTRAL_QUALIFIERS = [
  ' as specifically described in the passage',
  ' within the exact scope presented by the text',
  ' according to the mechanism outlined by the author',
  ' under the specific conditions noted in the reading',
  ' based directly on the details stated in the passage',
  ' in relation to the framework discussed by the author',
];

function positiveModulo(seed: number, length: number): number {
  const safeSeed = Number.isFinite(seed) ? Math.trunc(seed) : 0;
  return ((safeSeed % length) + length) % length;
}

function padToMinLength(
  text: string,
  minLen: number,
  seedOffset: number
): string {
  let current = stripTerminalPunctuation(text);
  let idx = seedOffset;
  let guard = 0;
  while (current.length + 1 < minLen && guard < 4) {
    const suffix =
      NEUTRAL_QUALIFIERS[positiveModulo(idx, NEUTRAL_QUALIFIERS.length)];
    if (!current.toLowerCase().includes(suffix.trim().slice(0, 14))) {
      current = `${current}${suffix}`;
    } else {
      current = `${current} as detailed within this section`;
    }
    idx++;
    guard++;
  }
  return ensureTerminalPeriod(current);
}

/**
 * Picks real terms, entities, or metrics from a *different* sentence of the document
 * to build genuine false-association distractors grounded in passage vocabulary.
 */
export function pickForeignPassageTerms(
  analysis: DocumentAnalysis,
  excludeSentenceIndex: number,
  count = 3,
  seed = 0
): string[] {
  const targetSentence = analysis.sentences[excludeSentenceIndex];
  const targetLower = new Set(
    (targetSentence?.contentTerms ?? []).map((t) => t.toLowerCase())
  );
  const targetMetricsLower = new Set(
    (targetSentence?.metricsAndEntities ?? []).map((m) => m.toLowerCase())
  );

  const candidates: string[] = [];

  for (const s of analysis.sentences) {
    if (s.sentenceIndex === excludeSentenceIndex) continue;
    for (const item of s.metricsAndEntities) {
      const low = item.toLowerCase();
      if (!targetMetricsLower.has(low) && !targetLower.has(low) && item.length >= 2) {
        candidates.push(item);
      }
    }
    for (const kp of s.keyPhrases) {
      if (kp.length < 5) continue;
      const tokens = kp.toLowerCase().split(/\s+/).filter(Boolean);
      const allTokensInTarget =
        tokens.length > 0 && tokens.every((tok) => targetLower.has(tok));
      if (!allTokensInTarget) {
        candidates.push(kp);
      }
    }
  }

  // Deduplicate preserving order
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const c of candidates) {
    const k = c.toLowerCase();
    if (!seen.has(k)) {
      seen.add(k);
      unique.push(c);
    }
  }

  if (unique.length === 0) {
    return ['adjacent procedural factors', 'secondary contextual parameters', 'unrelated baseline metrics'].slice(0, count);
  }

  const start = positiveModulo(seed, unique.length);
  const result: string[] = [];
  for (let i = 0; i < Math.min(count, unique.length); i++) {
    result.push(unique[(start + i) % unique.length]);
  }
  return result;
}

/**
 * Picks a distinct sentence from another part of the passage for false-association pairing.
 */
export function pickForeignSentence(
  analysis: DocumentAnalysis,
  excludeSentenceIndex: number,
  seed = 0
): AnalyzedSentence | null {
  const others = analysis.sentences.filter(
    (s) => s.sentenceIndex !== excludeSentenceIndex && s.words.length >= 5
  );
  if (others.length === 0) return null;
  // Prefer a sentence from a different paragraph when available
  const targetPara = analysis.sentences[excludeSentenceIndex]?.paragraphIndex;
  const diffPara = others.filter((s) => s.paragraphIndex !== targetPara);
  const pool = diffPara.length > 0 ? diffPara : others;
  return pool[positiveModulo(seed, pool.length)];
}

function sanitizeForbiddenText(text: string, fallback: string): string {
  if (!text || FORBIDDEN_OPTION_REGEX.test(text)) {
    return fallback;
  }
  return text;
}

function ensureFourUnique(
  items: [string, string, string, string],
  foreignTerms: string[]
): [string, string, string, string] {
  const out = [...items] as [string, string, string, string];
  const seen = new Set<string>();
  seen.add(out[0].toLowerCase());

  const fallbackTemplates = [
    `It attributes this outcome solely to ${foreignTerms[0] ?? 'secondary factors'} without supporting evidence.`,
    `It claims the mechanism applies universally across every scenario without any boundary limits.`,
    `It reverses the sequence described by the author and misassigns ${foreignTerms[1] ?? 'key parameters'}.`,
  ];

  for (let i = 1; i < 4; i++) {
    let candidate = out[i];
    if (!candidate || FORBIDDEN_OPTION_REGEX.test(candidate) || seen.has(candidate.toLowerCase())) {
      candidate = fallbackTemplates[(i - 1) % fallbackTemplates.length];
    }
    let attempt = 1;
    while (seen.has(candidate.toLowerCase())) {
      candidate = ensureTerminalPeriod(
        `${stripTerminalPunctuation(candidate)} (variant ${attempt})`
      );
      attempt++;
    }
    seen.add(candidate.toLowerCase());
    out[i] = candidate;
  }
  return out;
}

/**
 * Balances character lengths across all 4 options so `maxLen / minLen <= 1.65`
 * (targeting <= 1.50) without distorting truthfulness or introducing throwaway options.
 */
export function balanceOptionLengths(
  rawOptions: [string, string, string, string],
  seed: number
): [string, string, string, string] {
  const normalized = rawOptions.map((opt) =>
    ensureTerminalPeriod(capitalizeFirst(opt))
  ) as [string, string, string, string];

  const correctLen = normalized[0].length;
  // Target band centered on the correct option, capped to keep UI cards crisp & readable
  const targetAnchor = Math.max(52, Math.min(132, correctLen));
  const maxAllowed = Math.max(72, Math.round(targetAnchor * 1.18));
  const minAllowed = Math.max(48, Math.ceil(maxAllowed / TARGET_LENGTH_RATIO));

  const balanced = normalized.map((opt, idx) => {
    let text = opt;
    if (text.length > maxAllowed) {
      text = trimToLengthAtWordBoundary(text, maxAllowed);
    }
    if (text.length < minAllowed) {
      text = padToMinLength(text, minAllowed, seed + idx * 3);
      if (text.length > maxAllowed) {
        text = trimToLengthAtWordBoundary(text, maxAllowed);
      }
    }
    return text;
  }) as [string, string, string, string];

  // Final ratio verification pass
  const lengths = balanced.map((o) => o.length);
  const maxLen = Math.max(...lengths);
  const minLen = Math.min(...lengths);
  if (minLen > 0 && maxLen / minLen > MAX_OPTION_LENGTH_RATIO) {
    const tightMin = Math.ceil(maxLen / TARGET_LENGTH_RATIO);
    for (let i = 0; i < 4; i++) {
      if (balanced[i].length < tightMin) {
        balanced[i] = padToMinLength(balanced[i], tightMin, seed + i + 7);
      }
    }
    // If padding pushed any option slightly over ratio, trim longest to fit
    const newMin = Math.min(...balanced.map((o) => o.length));
    const cap = Math.floor(newMin * TARGET_LENGTH_RATIO);
    for (let i = 0; i < 4; i++) {
      if (balanced[i].length > cap) {
        balanced[i] = trimToLengthAtWordBoundary(balanced[i], cap);
      }
    }
  }

  return balanced;
}

/**
 * Sanitizes, deduplicates, length-balances, and deterministically shuffles the 4 options
 * across keys A, B, C, D.
 */
export function finalizeQuestionOptions(
  draft: OptionDraft,
  foreignTerms: string[],
  seedKey: string
): BalancedOptionsResult {
  const seed = hashSeed(seedKey);

  const rawTuple: [string, string, string, string] = [
    sanitizeForbiddenText(
      draft.correct,
      'It directly matches the specific relationship stated in the passage.'
    ),
    sanitizeForbiddenText(
      draft.falseAssociation,
      `It misattributes the stated point to ${foreignTerms[0] ?? 'an unrelated passage detail'}.`
    ),
    sanitizeForbiddenText(
      draft.overGeneralization,
      'It exaggerates the limited point into an absolute rule that applies universally.'
    ),
    sanitizeForbiddenText(
      draft.contrastReversal,
      `It reverses the author's stated relationship using ${foreignTerms[1] ?? 'a contrasting detail'}.`
    ),
  ];

  const uniqueRaw = ensureFourUnique(rawTuple, foreignTerms);
  const balanced = balanceOptionLengths(uniqueRaw, seed);
  let finalUnique = ensureFourUnique(balanced, foreignTerms);
  const mutatedAfterBalance = finalUnique.some(
    (opt, idx) => opt !== balanced[idx]
  );
  if (mutatedAfterBalance) {
    finalUnique = balanceOptionLengths(finalUnique, seed + 17);
  }

  // Deterministic Fisher-Yates shuffle on indices [0, 1, 2, 3] where 0 is the correct option
  const indices = [0, 1, 2, 3];
  let rng = seed || 1;
  for (let i = indices.length - 1; i > 0; i--) {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    const j = rng % (i + 1);
    const tmp = indices[i];
    indices[i] = indices[j];
    indices[j] = tmp;
  }

  const options = {} as Record<OptionKey, string>;
  let correctKey: OptionKey = 'A';

  OPTION_KEYS.forEach((key, pos) => {
    const origIdx = indices[pos];
    options[key] = finalUnique[origIdx];
    if (origIdx === 0) {
      correctKey = key;
    }
  });

  return {
    options,
    correctKey,
    trapLabel:
      'the false-association trap mispairs unrelated passage details while the over-generalization trap inflates the claim beyond the text',
  };
}
