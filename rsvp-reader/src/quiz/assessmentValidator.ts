import {
  AssessmentValidationResult,
  COGNITIVE_TIERS,
  CognitiveAssessmentPayload,
  CognitiveTier,
  MAX_ASSESSMENT_QUESTIONS,
  MIN_ASSESSMENT_QUESTIONS,
  OPTION_KEYS,
  OptionKey,
} from './assessmentTypes';
import {
  FORBIDDEN_OPTION_REGEX,
  MAX_OPTION_LENGTH_RATIO,
} from './distractorEngine';
import { normalizeAssessmentText } from './textAnalyzer';

const VALID_TIER_SET = new Set<string>(COGNITIVE_TIERS);
const VALID_KEY_SET = new Set<string>(OPTION_KEYS);

export function validateAssessmentPayload(
  payload: unknown,
  sourceText?: string
): AssessmentValidationResult {
  const errors: string[] = [];

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { valid: false, errors: ['Payload must be a JSON object.'] };
  }

  const obj = payload as Partial<CognitiveAssessmentPayload>;

  // 1. Validate assessment_metadata
  if (
    !obj.assessment_metadata ||
    typeof obj.assessment_metadata !== 'object' ||
    Array.isArray(obj.assessment_metadata)
  ) {
    errors.push('Missing or invalid assessment_metadata object.');
  } else {
    const meta = obj.assessment_metadata;

    if (!Number.isInteger(meta.word_count) || meta.word_count < 0) {
      errors.push('assessment_metadata.word_count must be a non-negative integer.');
    }
    if (
      !Number.isInteger(meta.requested_questions) ||
      meta.requested_questions < MIN_ASSESSMENT_QUESTIONS ||
      meta.requested_questions > MAX_ASSESSMENT_QUESTIONS
    ) {
      errors.push(
        `assessment_metadata.requested_questions must be an integer in [${MIN_ASSESSMENT_QUESTIONS}, ${MAX_ASSESSMENT_QUESTIONS}].`
      );
    }
    if (!Number.isInteger(meta.generated_questions) || meta.generated_questions < 0) {
      errors.push('assessment_metadata.generated_questions must be a non-negative integer.');
    }
    if (
      Number.isInteger(meta.generated_questions) &&
      Number.isInteger(meta.requested_questions) &&
      meta.generated_questions > meta.requested_questions
    ) {
      errors.push('assessment_metadata.generated_questions cannot exceed requested_questions.');
    }
    if (typeof meta.fallback_applied !== 'boolean') {
      errors.push('assessment_metadata.fallback_applied must be a boolean.');
    } else if (
      Number.isInteger(meta.generated_questions) &&
      Number.isInteger(meta.requested_questions)
    ) {
      const expectedFallback = meta.generated_questions < meta.requested_questions;
      if (meta.fallback_applied !== expectedFallback) {
        errors.push(
          `assessment_metadata.fallback_applied (${meta.fallback_applied}) must equal (generated_questions < requested_questions) (${expectedFallback}).`
        );
      }
    }
    if (
      typeof meta.target_retention_focus !== 'string' ||
      meta.target_retention_focus.trim().length === 0
    ) {
      errors.push('assessment_metadata.target_retention_focus must be a non-empty string.');
    }
  }

  // 2. Validate questions array
  if (!Array.isArray(obj.questions)) {
    errors.push('questions must be an array.');
    return { valid: false, errors };
  }

  if (
    obj.assessment_metadata &&
    Number.isInteger(obj.assessment_metadata.generated_questions) &&
    obj.assessment_metadata.generated_questions !== obj.questions.length
  ) {
    errors.push(
      `assessment_metadata.generated_questions (${obj.assessment_metadata.generated_questions}) must match questions.length (${obj.questions.length}).`
    );
  }

  const normalizedSource =
    typeof sourceText === 'string' ? normalizeAssessmentText(sourceText) : null;

  obj.questions.forEach((q, idx) => {
    const prefix = `questions[${idx}]`;
    if (!q || typeof q !== 'object' || Array.isArray(q)) {
      errors.push(`${prefix} must be an object.`);
      return;
    }

    if (q.id !== idx + 1) {
      errors.push(`${prefix}.id must be sequential 1-based integer (expected ${idx + 1}, got ${q.id}).`);
    }

    if (typeof q.tier !== 'string' || !VALID_TIER_SET.has(q.tier as CognitiveTier)) {
      errors.push(`${prefix}.tier "${String(q.tier)}" is not a valid CognitiveTier.`);
    }

    if (typeof q.prompt !== 'string' || q.prompt.trim().length < 8) {
      errors.push(`${prefix}.prompt must be a non-empty question string.`);
    }

    if (!q.options || typeof q.options !== 'object' || Array.isArray(q.options)) {
      errors.push(`${prefix}.options must be an object with keys A, B, C, D.`);
    } else {
      const keys = Object.keys(q.options);
      if (
        keys.length !== 4 ||
        !OPTION_KEYS.every((k) => Object.prototype.hasOwnProperty.call(q.options, k))
      ) {
        errors.push(`${prefix}.options must have exact keys A, B, C, D.`);
      } else {
        const optionTexts = OPTION_KEYS.map((k) => q.options[k]);
        const uniqueLower = new Set<string>();
        const lengths: number[] = [];

        OPTION_KEYS.forEach((k, optIdx) => {
          const val = optionTexts[optIdx];
          if (typeof val !== 'string' || val.trim().length === 0) {
            errors.push(`${prefix}.options.${k} must be a non-empty string.`);
          } else {
            uniqueLower.add(val.trim().toLowerCase());
            lengths.push(val.trim().length);
            if (FORBIDDEN_OPTION_REGEX.test(val)) {
              errors.push(`${prefix}.options.${k} contains forbidden throwaway phrasing: "${val}".`);
            }
          }
        });

        if (uniqueLower.size !== 4) {
          errors.push(`${prefix}.options must contain 4 distinct choices.`);
        }

        if (lengths.length === 4) {
          const minLen = Math.min(...lengths);
          const maxLen = Math.max(...lengths);
          if (minLen > 0 && maxLen / minLen > MAX_OPTION_LENGTH_RATIO) {
            errors.push(
              `${prefix}.options character lengths are unbalanced (ratio ${(maxLen / minLen).toFixed(2)} > ${MAX_OPTION_LENGTH_RATIO}).`
            );
          }
        }
      }
    }

    if (typeof q.correct_key !== 'string' || !VALID_KEY_SET.has(q.correct_key as OptionKey)) {
      errors.push(`${prefix}.correct_key must be one of A, B, C, D.`);
    }

    if (typeof q.source_excerpt !== 'string' || q.source_excerpt.trim().length === 0) {
      errors.push(`${prefix}.source_excerpt must be a non-empty verbatim string.`);
    } else {
      const isVerifiedVerbatim =
        normalizedSource !== null && normalizedSource.includes(q.source_excerpt);
      if (
        (q.source_excerpt.endsWith('…') || q.source_excerpt.endsWith('...')) &&
        !isVerifiedVerbatim
      ) {
        errors.push(`${prefix}.source_excerpt must not be truncated with ellipsis.`);
      }
      if (normalizedSource !== null && !isVerifiedVerbatim) {
        errors.push(
          `${prefix}.source_excerpt is not an exact verbatim substring of the normalized source text.`
        );
      }
    }

    if (typeof q.explanation !== 'string' || q.explanation.trim().length < 10) {
      errors.push(`${prefix}.explanation must be a non-empty cognitive takeaway.`);
    }
  });

  return {
    valid: errors.length === 0,
    errors,
  };
}
