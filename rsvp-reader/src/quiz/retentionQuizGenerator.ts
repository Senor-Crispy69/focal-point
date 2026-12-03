import {
  IngestedDocument,
  RetentionQuestion,
  RetentionQuestionType,
} from '../types/rsvp';
import {
  CognitiveTier,
  OPTION_KEYS,
} from './assessmentTypes';
import { generateCognitiveAssessment } from './cognitiveAssessmentEngine';

function mapTierToLegacyType(tier: CognitiveTier): RetentionQuestionType {
  switch (tier) {
    case 'surface_recall':
      return 'fact-recall';
    case 'core_concept':
      return 'key-concept';
    case 'inference':
    case 'anti_skim':
    case 'sequential_flow':
      return 'structure-synthesis';
  }
}

/**
 * Backward-compatible adapter over `generateCognitiveAssessment`.
 * Preserves the legacy `RetentionQuestion[]` shape for existing callers and tests.
 */
export function generateRetentionQuiz(
  doc: IngestedDocument,
  questionCount = 4,
  attemptSeed = 0
): RetentionQuestion[] {
  const payload = generateCognitiveAssessment(
    {
      text: doc.rawText,
      target_question_count: questionCount,
    },
    {
      seed: attemptSeed,
      enforceDensityGate: false,
    }
  );

  return payload.questions.map((q) => {
    const options = OPTION_KEYS.map((key) => q.options[key]);
    const correctIndex = Math.max(0, OPTION_KEYS.indexOf(q.correct_key));

    return {
      id: `q-${q.id}-${q.tier}`,
      type: mapTierToLegacyType(q.tier),
      prompt: q.prompt,
      contextExcerpt: q.source_excerpt,
      options,
      correctIndex,
      explanation: q.explanation,
    };
  });
}
