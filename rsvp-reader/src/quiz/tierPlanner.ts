import {
  AssessmentEngineOptions,
  CORE_BATTERY_MAX_QUESTIONS,
  CognitiveBatteryMode,
  CognitiveTier,
  DEFAULT_DENSITY_WORDS_PER_QUESTION,
  MAX_ASSESSMENT_QUESTIONS,
  MIN_ASSESSMENT_QUESTIONS,
  getCognitiveBatteryMode,
} from './assessmentTypes';
import { DocumentAnalysis } from './textAnalyzer';

export type SlotFocusHint =
  | 'default'
  | 'author_intent_tone'
  | 'chronological_sequence'
  | 'section_mastery';

export interface PlannedQuestionSlot {
  slotIndex: number;
  tier: CognitiveTier;
  sectionIndex: number;
  sectionStartSentence: number;
  sectionEndSentence: number;
  focusHint: SlotFocusHint;
}

export interface AssessmentPlan {
  requestedQuestions: number;
  feasibleQuestions: number;
  densityCap: number;
  batteryMode: CognitiveBatteryMode;
  targetRetentionFocus: string;
  slots: PlannedQuestionSlot[];
}

export function clampQuestionCount(value: number): number {
  if (!Number.isFinite(value)) return MIN_ASSESSMENT_QUESTIONS;
  return Math.max(
    MIN_ASSESSMENT_QUESTIONS,
    Math.min(MAX_ASSESSMENT_QUESTIONS, Math.round(value))
  );
}

const CORE_BATTERY_TIERS: readonly CognitiveTier[] = [
  'surface_recall',
  'core_concept',
  'inference',
  'anti_skim',
];

function buildCoreBatterySlots(
  count: number,
  totalSentences: number
): PlannedQuestionSlot[] {
  const slots: PlannedQuestionSlot[] = [];
  for (let i = 0; i < count; i++) {
    slots.push({
      slotIndex: i,
      tier: CORE_BATTERY_TIERS[i % CORE_BATTERY_TIERS.length],
      sectionIndex: i,
      sectionStartSentence: 0,
      sectionEndSentence: Math.max(0, totalSentences - 1),
      focusHint: 'default',
    });
  }
  return slots;
}

function buildDeepRetentionSlots(
  count: number,
  totalSentences: number
): PlannedQuestionSlot[] {
  if (count <= 0) return [];
  if (count <= 4) {
    return buildCoreBatterySlots(count, totalSentences);
  }

  // Reserve 4 core tiers + 1 sequential_flow + remaining distributed evenly across core tiers
  const tiers: CognitiveTier[] = [
    'surface_recall',
    'core_concept',
    'inference',
    'anti_skim',
    'sequential_flow',
  ];

  const extraPool: CognitiveTier[] = [
    'core_concept',
    'inference',
    'surface_recall',
    'anti_skim',
    'sequential_flow',
    'core_concept',
    'inference',
  ];

  let extraIdx = 0;
  while (tiers.length < count) {
    tiers.push(extraPool[extraIdx % extraPool.length]);
    extraIdx++;
  }

  // Mark one core_concept slot (second core_concept if present, else first) for explicit author intent / tone check
  const intentSlotIdx =
    tiers.lastIndexOf('core_concept') !== -1
      ? tiers.lastIndexOf('core_concept')
      : Math.min(1, count - 1);

  return tiers.slice(0, count).map((tier, idx) => {
    const startSent = Math.floor((idx * totalSentences) / count);
    const endSent = Math.max(
      startSent,
      Math.floor(((idx + 1) * totalSentences) / count) - 1
    );
    return {
      slotIndex: idx,
      tier,
      sectionIndex: idx,
      sectionStartSentence: Math.min(startSent, Math.max(0, totalSentences - 1)),
      sectionEndSentence: Math.min(endSent, Math.max(0, totalSentences - 1)),
      focusHint:
        idx === intentSlotIdx
          ? 'author_intent_tone'
          : tier === 'sequential_flow'
          ? 'chronological_sequence'
          : 'default',
    };
  });
}

function buildExhaustiveMasterySlots(
  count: number,
  totalSentences: number
): PlannedQuestionSlot[] {
  if (count <= 0) return [];

  // Target ~40% factual recall (surface_recall + sequential_flow) and ~60% conceptual/inferential (core_concept + inference + anti_skim)
  const factualTarget = Math.round(count * 0.4);
  const conceptualTarget = count - factualTarget;

  const sequentialCount = Math.max(1, Math.round(factualTarget * 0.3));
  const surfaceCount = Math.max(0, factualTarget - sequentialCount);

  const factualQueue: CognitiveTier[] = [];
  for (let i = 0; i < surfaceCount; i++) factualQueue.push('surface_recall');
  for (let i = 0; i < sequentialCount; i++) factualQueue.push('sequential_flow');

  const conceptualTiers: CognitiveTier[] = ['core_concept', 'inference', 'anti_skim'];
  const conceptualQueue: CognitiveTier[] = [];
  for (let i = 0; i < conceptualTarget; i++) {
    conceptualQueue.push(conceptualTiers[i % conceptualTiers.length]);
  }

  // Interleave factual (~40%) and conceptual (~60%) smoothly across sequential start-to-finish sections
  const orderedTiers: CognitiveTier[] = [];
  let fIdx = 0;
  let cIdx = 0;
  for (let i = 0; i < count; i++) {
    const desiredFactualSoFar = Math.round(((i + 1) * factualTarget) / count);
    if (fIdx < factualQueue.length && (fIdx < desiredFactualSoFar || cIdx >= conceptualQueue.length)) {
      orderedTiers.push(factualQueue[fIdx++]);
    } else if (cIdx < conceptualQueue.length) {
      orderedTiers.push(conceptualQueue[cIdx++]);
    } else if (fIdx < factualQueue.length) {
      orderedTiers.push(factualQueue[fIdx++]);
    }
  }

  // Partition sentences sequentially from start to finish into `count` non-overlapping thematic sections
  return orderedTiers.map((tier, idx) => {
    const startSent = Math.floor((idx * totalSentences) / count);
    const nextStart = Math.floor(((idx + 1) * totalSentences) / count);
    const endSent = Math.max(startSent, nextStart - 1);
    return {
      slotIndex: idx,
      tier,
      sectionIndex: idx,
      sectionStartSentence: Math.min(startSent, Math.max(0, totalSentences - 1)),
      sectionEndSentence: Math.min(endSent, Math.max(0, totalSentences - 1)),
      focusHint: tier === 'sequential_flow' ? 'chronological_sequence' : 'section_mastery',
    };
  });
}

export function planAssessment(
  analysis: DocumentAnalysis,
  requestedCount: number,
  options?: AssessmentEngineOptions
): AssessmentPlan {
  const requestedQuestions = clampQuestionCount(requestedCount);
  const batteryMode = getCognitiveBatteryMode(requestedQuestions);
  const densityThreshold = Math.max(
    15,
    Math.round(options?.densityWordsPerQuestion ?? DEFAULT_DENSITY_WORDS_PER_QUESTION)
  );
  const enforceDensityGate = options?.enforceDensityGate !== false;

  const sentenceCount = analysis.sentences.length;
  const uniqueSentenceCount = new Set(
    analysis.sentences.map((s) => s.verbatim.trim().toLowerCase())
  ).size;

  let densityCap: number;
  if (analysis.distinctWordCount === 0 || uniqueSentenceCount === 0) {
    densityCap = 0;
  } else if (!enforceDensityGate) {
    densityCap = requestedQuestions;
  } else {
    densityCap = Math.max(1, Math.floor(analysis.distinctWordCount / densityThreshold));
  }

  // Cap by unique non-redundant sentence capacity when enforcing density gate;
  // when legacy adapter disables density gate on tiny docs with headings, allow uniqueSentenceCount + headings.
  const nonRedundantCapacity = enforceDensityGate
    ? uniqueSentenceCount
    : Math.max(
        uniqueSentenceCount,
        Math.min(requestedQuestions, uniqueSentenceCount + analysis.headings.length)
      );

  const feasibleQuestions = Math.max(
    0,
    Math.min(requestedQuestions, densityCap, nonRedundantCapacity)
  );

  let slots: PlannedQuestionSlot[];
  let targetRetentionFocus: string;

  if (requestedQuestions <= CORE_BATTERY_MAX_QUESTIONS) {
    slots = buildCoreBatterySlots(feasibleQuestions, sentenceCount);
    targetRetentionFocus =
      'Core Battery — balanced surface recall, core thesis comprehension, causal inference, and anti-skim boundary verification';
  } else if (requestedQuestions <= 12) {
    slots = buildDeepRetentionSlots(feasibleQuestions, sentenceCount);
    targetRetentionFocus =
      'Deep Retention Drill — even 4-tier distribution with chronological sequence verification and author intent/tone checks';
  } else {
    slots = buildExhaustiveMasterySlots(feasibleQuestions, sentenceCount);
    targetRetentionFocus =
      'Exhaustive Mastery Deck — sequential start-to-finish thematic coverage balancing ~40% factual recall with ~60% conceptual synthesis and inference';
  }

  return {
    requestedQuestions,
    feasibleQuestions,
    densityCap,
    batteryMode,
    targetRetentionFocus,
    slots,
  };
}

/**
 * Most non-redundant questions this document can support under the Density Gate
 * (same caps `planAssessment` applies), bounded to [0, MAX_ASSESSMENT_QUESTIONS].
 */
export function estimateSupportedQuestionCount(
  analysis: DocumentAnalysis,
  options?: AssessmentEngineOptions
): number {
  return planAssessment(analysis, MAX_ASSESSMENT_QUESTIONS, options).feasibleQuestions;
}
