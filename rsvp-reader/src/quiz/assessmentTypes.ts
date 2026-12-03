export type CognitiveTier =
  | 'surface_recall'
  | 'core_concept'
  | 'inference'
  | 'anti_skim'
  | 'sequential_flow';

export type OptionKey = 'A' | 'B' | 'C' | 'D';

export const OPTION_KEYS: readonly OptionKey[] = ['A', 'B', 'C', 'D'] as const;

export const COGNITIVE_TIERS: readonly CognitiveTier[] = [
  'surface_recall',
  'core_concept',
  'inference',
  'anti_skim',
  'sequential_flow',
] as const;

export const MIN_ASSESSMENT_QUESTIONS = 4;
export const MAX_ASSESSMENT_QUESTIONS = 30;
export const DEFAULT_DENSITY_WORDS_PER_QUESTION = 25;

export type CognitiveBatteryMode =
  | 'Core Battery'
  | 'Deep Retention Drill'
  | 'Exhaustive Mastery Deck';

export interface AssessmentRequest {
  text: string;
  target_question_count: number;
}

export interface AssessmentMetadata {
  word_count: number;
  requested_questions: number;
  generated_questions: number;
  fallback_applied: boolean;
  target_retention_focus: string;
}

export interface AssessmentQuestion {
  id: number;
  tier: CognitiveTier;
  prompt: string;
  options: Record<OptionKey, string>;
  correct_key: OptionKey;
  source_excerpt: string;
  explanation: string;
}

export interface CognitiveAssessmentPayload {
  assessment_metadata: AssessmentMetadata;
  questions: AssessmentQuestion[];
}

export interface QuestionFeedbackEvaluation {
  questionId: number;
  status: 'Correct' | 'Incorrect';
  isCorrect: boolean;
  selectedKey: OptionKey;
  correctKey: OptionKey;
  verbatimSnippet: string;
  cognitiveTakeaway: string;
}

export interface AssessmentEngineOptions {
  seed?: number;
  densityWordsPerQuestion?: number;
  enforceDensityGate?: boolean;
}

export interface AssessmentValidationResult {
  valid: boolean;
  errors: string[];
}

export interface AssessmentEngineProvider {
  name: string;
  generate: (
    request: AssessmentRequest,
    options?: AssessmentEngineOptions
  ) => CognitiveAssessmentPayload | Promise<CognitiveAssessmentPayload>;
}

export function getCognitiveBatteryMode(questionCount: number): CognitiveBatteryMode {
  const clamped = Math.max(
    MIN_ASSESSMENT_QUESTIONS,
    Math.min(MAX_ASSESSMENT_QUESTIONS, Math.round(questionCount || MIN_ASSESSMENT_QUESTIONS))
  );
  if (clamped === MIN_ASSESSMENT_QUESTIONS) {
    return 'Core Battery';
  }
  if (clamped <= 12) {
    return 'Deep Retention Drill';
  }
  return 'Exhaustive Mastery Deck';
}
