import {
  AssessmentEngineOptions,
  AssessmentQuestion,
  AssessmentRequest,
  CognitiveAssessmentPayload,
  CognitiveTier,
  OptionKey,
  QuestionFeedbackEvaluation,
} from './assessmentTypes';
import {
  OptionDraft,
  finalizeQuestionOptions,
  pickForeignPassageTerms,
  pickForeignSentence,
} from './distractorEngine';
import {
  AnalyzedSentence,
  AuthorIntentTone,
  DocumentAnalysis,
  analyzeDocument,
  buildVerbatimExcerpt,
} from './textAnalyzer';
import { PlannedQuestionSlot, planAssessment } from './tierPlanner';

const INTENT_TONE_DESCRIPTIONS: Record<
  AuthorIntentTone,
  { correct: string; contrast: string; overgen: string }
> = {
  empirical_explanatory: {
    correct:
      'An evidence-driven explanatory tone focused on clarifying mechanisms, observed metrics, and functional relationships',
    contrast:
      'A purely anecdotal narrative tone intended to entertain readers without presenting concrete mechanisms or findings',
    overgen:
      'An uncompromising polemical tone that insists every competing viewpoint is entirely invalid under all conditions',
  },
  instructional_procedural: {
    correct:
      'A structured instructional tone aimed at guiding readers through deliberate practices, parameters, and execution steps',
    contrast:
      'A detached historical retrospective tone that avoids offering actionable steps or practical guidance for the reader',
    overgen:
      'A rigid dogmatic tone demanding that readers apply a single fixed rule universally without any contextual adjustment',
  },
  cautionary_analytical: {
    correct:
      'An analytical and cautionary tone weighing practical benefits against explicit constraints, thresholds, and trade-offs',
    contrast:
      'An uncritical promotional tone celebrating effortless outcomes while ignoring every operational constraint or limit',
    overgen:
      'An alarmist tone claiming that any attempt to apply the method inevitably fails across every conceivable scenario',
  },
  persuasive_argumentative: {
    correct:
      'A purposeful persuasive tone advocating a central thesis by connecting key claims to concrete supporting rationale',
    contrast:
      'A passive cataloguing tone that lists disconnected facts without advancing any cohesive argument or central point',
    overgen:
      'An absolutist tone asserting that the proposed approach completely replaces every alternative in every domain forever',
  },
  narrative_descriptive: {
    correct:
      'A descriptive narrative tone illustrating concrete events and observations to anchor the passage in vivid context',
    contrast:
      'A strictly mathematical specification tone composed solely of formal equations without descriptive or contextual framing',
    overgen:
      'A universal philosophical manifesto claiming that every individual experience follows one identical rigid script',
  },
};

function cleanSnippetPhrase(text: string, maxLen = 88): string {
  const cleaned = text
    .replace(/\s+/g, ' ')
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
    .replace(/[.!?]+$/, '')
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  const slice = cleaned.slice(0, maxLen);
  const lastSpace = slice.lastIndexOf(' ');
  return (lastSpace > maxLen * 0.6 ? slice.slice(0, lastSpace) : slice)
    .replace(/[,;:\-–—\s]+$/, '')
    .trim();
}

function getPrimarySubject(sentence: AnalyzedSentence): string {
  if (sentence.metricsAndEntities.length > 0) {
    const nonNumeric = sentence.metricsAndEntities.find((m) => /[A-Za-z]{3,}/.test(m));
    if (nonNumeric) return nonNumeric;
  }
  if (sentence.keyPhrases.length > 0) {
    return sentence.keyPhrases[0];
  }
  if (sentence.contentTerms.length >= 2) {
    return `${sentence.contentTerms[0]} and ${sentence.contentTerms[1]}`;
  }
  return sentence.contentTerms[0] ?? 'this section';
}

function scoreSentenceForSlot(
  sentence: AnalyzedSentence,
  slot: PlannedQuestionSlot
): number {
  let score = 0;

  // Prefer sentences inside the planned section window
  if (
    sentence.sentenceIndex >= slot.sectionStartSentence &&
    sentence.sentenceIndex <= slot.sectionEndSentence
  ) {
    score += 20;
  }

  // Prefer substantive sentences
  if (sentence.words.length >= 8 && sentence.words.length <= 42) {
    score += 3;
  }

  switch (slot.tier) {
    case 'surface_recall':
      score += sentence.metricsAndEntities.length * 4;
      if (/\d/.test(sentence.verbatim)) score += 6;
      break;
    case 'core_concept':
      score += sentence.thesisScore * 2;
      if (slot.focusHint === 'author_intent_tone') {
        if (sentence.positionRatio <= 0.3 || sentence.positionRatio >= 0.7) {
          score += 4;
        }
      }
      break;
    case 'inference':
      if (sentence.causalRelation) score += 12;
      score += sentence.thesisScore;
      break;
    case 'anti_skim':
      if (sentence.caveatOrBoundary) score += 10;
      // Strongly weight late-passage sentences for anti-skim verification
      if (sentence.positionRatio >= 0.6) score += 8;
      if (sentence.positionRatio >= 0.75) score += 4;
      break;
    case 'sequential_flow':
      if (sentence.sequenceMarker) score += 11;
      if (sentence.sentenceIndex > 0) score += 3;
      break;
  }

  return score;
}

function normalizeSentenceTextKey(sentence: AnalyzedSentence): string {
  return sentence.verbatim.trim().toLowerCase();
}

function selectSentenceForSlot(
  analysis: DocumentAnalysis,
  slot: PlannedQuestionSlot,
  usedSentences: Set<number>,
  usedSentenceTexts: Set<string>,
  usedExcerptSentenceIndices: Set<number>,
  seed: number,
  allowReuseFallback: boolean
): AnalyzedSentence | null {
  const available = analysis.sentences.filter(
    (s) =>
      !usedSentences.has(s.sentenceIndex) &&
      !usedExcerptSentenceIndices.has(s.sentenceIndex) &&
      !usedSentenceTexts.has(normalizeSentenceTextKey(s))
  );

  // If all unique unclaimed sentences were exhausted:
  // - Under Density Gate, stop generating rather than duplicating sentences/excerpts.
  // - Only allow fallback reuse when enforceDensityGate=false (legacy adapter on tiny fixtures).
  const pool =
    available.length > 0
      ? available
      : allowReuseFallback
      ? analysis.sentences
      : [];
  if (pool.length === 0) return null;

  // In Exhaustive Mastery Deck or section-windowed slots, strictly prefer unused sentences inside the window first
  const inWindow = pool.filter(
    (s) =>
      s.sentenceIndex >= slot.sectionStartSentence &&
      s.sentenceIndex <= slot.sectionEndSentence
  );
  const candidates = inWindow.length > 0 ? inWindow : pool;

  const ranked = [...candidates].sort((a, b) => {
    const diff = scoreSentenceForSlot(b, slot) - scoreSentenceForSlot(a, slot);
    if (Math.abs(diff) > 0.001) return diff;
    // Deterministic tie-breaker influenced by seed
    return ((a.sentenceIndex + seed) % 17) - ((b.sentenceIndex + seed) % 17);
  });

  return ranked[0];
}

function buildSurfaceRecallQuestion(
  analysis: DocumentAnalysis,
  sentence: AnalyzedSentence,
  foreignTerms: string[],
  foreignSentence: AnalyzedSentence | null
): { prompt: string; draft: OptionDraft; explanation: string } {
  const subject = getPrimarySubject(sentence);
  const targetDetail =
    sentence.metricsAndEntities[0] ??
    sentence.keyPhrases[0] ??
    cleanSnippetPhrase(sentence.verbatim, 64);
  const sentenceSummary = cleanSnippetPhrase(sentence.verbatim, 86);
  const foreignDetail = foreignTerms[0] ?? 'a secondary measurement from another section';
  const foreignSubject = foreignSentence
    ? getPrimarySubject(foreignSentence)
    : foreignTerms[1] ?? 'a different factor in the passage';

  const hasNumericMetric = sentence.metricsAndEntities.some((m) => /\d/.test(m));

  const prompt = hasNumericMetric
    ? `According to the passage, which specific figure or detail is directly associated with ${subject}?`
    : `Which specific detail does the passage explicitly report regarding ${subject}?`;

  const draft: OptionDraft = {
    correct: `The passage specifies that ${sentenceSummary}`,
    falseAssociation: `The passage links ${subject} directly to ${foreignDetail} instead of the stated detail about ${foreignSubject}`,
    overGeneralization: `The passage asserts that ${targetDetail} applies universally across every context without exception`,
    contrastReversal: `The passage states that ${subject} completely eliminates any role for ${foreignDetail} throughout the process`,
  };

  const explanation = `The source excerpt explicitly records "${cleanSnippetPhrase(sentence.verbatim, 92)}", whereas the false-association trap mispairs "${foreignDetail}" from elsewhere and the over-generalization inflates the detail beyond its stated scope.`;

  return { prompt, draft, explanation };
}

function buildCoreConceptQuestion(
  analysis: DocumentAnalysis,
  sentence: AnalyzedSentence,
  slot: PlannedQuestionSlot,
  foreignTerms: string[],
  foreignSentence: AnalyzedSentence | null
): { prompt: string; draft: OptionDraft; explanation: string } {
  const subject = getPrimarySubject(sentence);
  const summary = cleanSnippetPhrase(sentence.verbatim, 88);
  const foreignTopic = foreignTerms[0] ?? 'an unrelated secondary detail';
  const foreignSummary = foreignSentence
    ? cleanSnippetPhrase(foreignSentence.verbatim, 64)
    : foreignTopic;

  if (slot.focusHint === 'author_intent_tone') {
    const toneSpec = INTENT_TONE_DESCRIPTIONS[analysis.dominantIntentTone];
    const prompt =
      'Which statement best characterizes the author’s primary intent and overall tone in this passage?';

    const draft: OptionDraft = {
      correct: `${toneSpec.correct} (illustrated by "${subject}")`,
      falseAssociation: `A narrow focus limited exclusively to ${foreignTopic}, treating the rest of the passage as irrelevant background`,
      overGeneralization: toneSpec.overgen,
      contrastReversal: toneSpec.contrast,
    };

    const explanation = `The author's framing around ${subject} reflects ${toneSpec.correct.toLowerCase()}, while the false-association trap narrows the passage to "${foreignTopic}" and the over-generalization exaggerates the tone into an absolute stance.`;

    return { prompt, draft, explanation };
  }

  const prompt = `Which statement best captures the core concept or central claim presented about ${subject}?`;

  const draft: OptionDraft = {
    correct: `The author argues that ${summary}`,
    falseAssociation: `The author treats ${foreignTopic} as the sole explanation for ${subject} rather than the claim stated`,
    overGeneralization: `The author concludes that ${subject} permanently guarantees identical results in every possible setting`,
    contrastReversal: `The author contends that ${subject} undermines the primary point because ${foreignSummary}`,
  };

  const explanation = `This option accurately synthesizes the passage's central claim regarding ${subject}, while the false-association distractor substitutes "${foreignTopic}" and the over-generalization stretches the argument into an absolute guarantee.`;

  return { prompt, draft, explanation };
}

function buildInferenceQuestion(
  _analysis: DocumentAnalysis,
  sentence: AnalyzedSentence,
  foreignTerms: string[],
  foreignSentence: AnalyzedSentence | null
): { prompt: string; draft: OptionDraft; explanation: string } {
  const subject = getPrimarySubject(sentence);
  const foreignDetail = foreignTerms[0] ?? 'a separate mechanism from another paragraph';
  const foreignSecond = foreignTerms[1] ?? 'unrelated baseline conditions';

  if (sentence.causalRelation) {
    const { cause, effect } = sentence.causalRelation;
    const cleanCause = cleanSnippetPhrase(cause, 68);
    const cleanEffect = cleanSnippetPhrase(effect, 68);

    const prompt = `Based on the passage, why or how does "${cleanEffect}" occur?`;

    const draft: OptionDraft = {
      correct: `It occurs because ${cleanCause}`,
      falseAssociation: `It occurs primarily due to ${foreignDetail} interacting with ${foreignSecond}`,
      overGeneralization: `It occurs automatically in every environment regardless of whether ${cleanCause}`,
      contrastReversal: `It actually prevents ${cleanCause} from taking place during the process`,
    };

    const explanation = `The passage directly connects "${cleanCause}" to "${cleanEffect}", whereas the false-association trap pulls in "${foreignDetail}" and the over-generalization ignores the stated causal condition.`;

    return { prompt, draft, explanation };
  }

  const summary = cleanSnippetPhrase(sentence.verbatim, 84);
  const foreignRef = foreignSentence
    ? getPrimarySubject(foreignSentence)
    : foreignDetail;

  const prompt = `What logical implication follows directly from the passage’s explanation of ${subject}?`;

  const draft: OptionDraft = {
    correct: `Understanding ${subject} depends on recognizing that ${summary}`,
    falseAssociation: `The outcome around ${subject} is driven exclusively by ${foreignRef} rather than the described mechanism`,
    overGeneralization: `Once ${subject} is present, all other constraints mentioned in the text become completely irrelevant`,
    contrastReversal: `The passage implies that ${subject} has the opposite effect of what the author describes`,
  };

  const explanation = `The excerpt supports this causal inference about ${subject}, whereas the false-association trap misattributes it to "${foreignRef}" and the over-generalization removes all real constraints from the text.`;

  return { prompt, draft, explanation };
}

function buildAntiSkimQuestion(
  _analysis: DocumentAnalysis,
  sentence: AnalyzedSentence,
  foreignTerms: string[],
  _foreignSentence: AnalyzedSentence | null
): { prompt: string; draft: OptionDraft; explanation: string } {
  const subject = getPrimarySubject(sentence);
  const foreignDetail = foreignTerms[0] ?? 'an unrelated detail from earlier in the text';
  const summary = cleanSnippetPhrase(sentence.verbatim, 86);

  if (sentence.caveatOrBoundary) {
    const { qualifier, clause } = sentence.caveatOrBoundary;
    const cleanClause = cleanSnippetPhrase(clause, 74);

    const prompt = `Which specific boundary condition or caveat does the passage note regarding ${subject}?`;

    const draft: OptionDraft = {
      correct: `The passage qualifies this point by noting: ${cleanClause}`,
      falseAssociation: `The passage limits this solely to cases involving ${foreignDetail} instead of the stated caveat`,
      overGeneralization: `The passage states there are no boundaries or caveats and the effect holds universally without limit`,
      contrastReversal: `The passage insists the qualification "${qualifier}" never restricts how ${subject} behaves`,
    };

    const explanation = `Careful reading catches the qualifier "${qualifier}" in the excerpt ("${cleanClause}"), whereas the over-generalization erases the boundary condition and the false-association swaps in "${foreignDetail}".`;

    return { prompt, draft, explanation };
  }

  const prompt = `Which nuanced detail from this part of the passage would a skimmer most likely misread about ${subject}?`;

  const draft: OptionDraft = {
    correct: `The text specifically establishes that ${summary}`,
    falseAssociation: `The text instead assigns this exact behavior to ${foreignDetail} without mentioning ${subject}`,
    overGeneralization: `The text claims this pattern holds universally across every situation with zero exceptions`,
    contrastReversal: `The text warns readers to disregard ${subject} because it contradicts the rest of the passage`,
  };

  const explanation = `The verbatim passage explicitly specifies "${summary}", exposing both the false-association swap with "${foreignDetail}" and the over-generalization that strips away the passage's precision.`;

  return { prompt, draft, explanation };
}

function buildSequentialFlowQuestion(
  analysis: DocumentAnalysis,
  sentence: AnalyzedSentence,
  foreignTerms: string[]
): { prompt: string; draft: OptionDraft; explanation: string } {
  const prevSentence =
    sentence.sentenceIndex > 0
      ? analysis.sentences[sentence.sentenceIndex - 1]
      : null;
  const nextSentence =
    sentence.sentenceIndex + 1 < analysis.sentences.length
      ? analysis.sentences[sentence.sentenceIndex + 1]
      : null;

  const subject = getPrimarySubject(sentence);
  const foreignDetail = foreignTerms[0] ?? 'a concept from a separate section';

  if (prevSentence && nextSentence) {
    const prevTopic = getPrimarySubject(prevSentence);
    const nextTopic = getPrimarySubject(nextSentence);
    const prompt = `In the chronological flow of the passage, what develops immediately after the discussion of ${prevTopic}?`;

    const draft: OptionDraft = {
      correct: `The passage transitions to explaining how ${cleanSnippetPhrase(sentence.verbatim, 72)}`,
      falseAssociation: `The passage immediately shifts to ${foreignDetail} before introducing ${subject}`,
      overGeneralization: `The passage skips every intermediate stage and declares ${nextTopic} happens simultaneously at all times`,
      contrastReversal: `The passage reverses order by presenting ${nextTopic} as the prerequisite that precedes ${prevTopic}`,
    };

    const explanation = `In sequence, the passage moves from ${prevTopic} directly to ${subject} before advancing to ${nextTopic}, whereas the false-association inserts "${foreignDetail}" out of order and the over-generalization collapses the sequence.`;

    return { prompt, draft, explanation };
  }

  const summary = cleanSnippetPhrase(sentence.verbatim, 80);
  const anchor = prevSentence
    ? getPrimarySubject(prevSentence)
    : nextSentence
    ? getPrimarySubject(nextSentence)
    : subject;

  const prompt = prevSentence
    ? `Following the passage's point on ${anchor}, what step or development comes next?`
    : `At this point in the sequence of the passage, what does the author establish before addressing ${anchor}?`;

  const draft: OptionDraft = {
    correct: `The author establishes that ${summary}`,
    falseAssociation: `The author instead introduces ${foreignDetail} as the immediate step linked to ${anchor}`,
    overGeneralization: `The author states that every stage occurs identically in any arbitrary order without sequence constraints`,
    contrastReversal: `The author concludes that ${subject} must be omitted before ${anchor} can be considered`,
  };

  const explanation = `The text places "${cleanSnippetPhrase(sentence.verbatim, 76)}" in this exact sequence position, while the false-association substitutes "${foreignDetail}" and the over-generalization claims order never matters.`;

  return { prompt, draft, explanation };
}

function synthesizeQuestionForSlot(
  analysis: DocumentAnalysis,
  slot: PlannedQuestionSlot,
  sentence: AnalyzedSentence,
  questionId: number,
  seed: number,
  usedSentences: Set<number>,
  usedExcerpts: Set<string>,
  usedExcerptSentenceIndices: Set<number>,
  allowNextExpansion: boolean
): AssessmentQuestion {
  const foreignTerms = pickForeignPassageTerms(
    analysis,
    sentence.sentenceIndex,
    3,
    seed + questionId * 7
  );
  const foreignSentence = pickForeignSentence(
    analysis,
    sentence.sentenceIndex,
    seed + questionId * 11
  );

  let built: { prompt: string; draft: OptionDraft; explanation: string };
  switch (slot.tier) {
    case 'surface_recall':
      built = buildSurfaceRecallQuestion(analysis, sentence, foreignTerms, foreignSentence);
      break;
    case 'core_concept':
      built = buildCoreConceptQuestion(analysis, sentence, slot, foreignTerms, foreignSentence);
      break;
    case 'inference':
      built = buildInferenceQuestion(analysis, sentence, foreignTerms, foreignSentence);
      break;
    case 'anti_skim':
      built = buildAntiSkimQuestion(analysis, sentence, foreignTerms, foreignSentence);
      break;
    case 'sequential_flow':
      built = buildSequentialFlowQuestion(analysis, sentence, foreignTerms);
      break;
  }

  const finalized = finalizeQuestionOptions(
    built.draft,
    foreignTerms,
    `${seed}:${questionId}:${slot.tier}:${sentence.sentenceIndex}:${built.prompt}`
  );

  usedExcerptSentenceIndices.add(sentence.sentenceIndex);

  const preferTwo =
    allowNextExpansion &&
    (slot.tier === 'sequential_flow' || slot.tier === 'inference');
  let sourceExcerpt = buildVerbatimExcerpt(analysis, sentence.sentenceIndex, false);

  if (preferTwo) {
    const nextIdx = sentence.sentenceIndex + 1;
    const nextSentence = analysis.sentences[nextIdx];
    const nextWithinSlotWindow = nextIdx <= slot.sectionEndSentence;
    const nextUnclaimed =
      !usedSentences.has(nextIdx) && !usedExcerptSentenceIndices.has(nextIdx);
    if (
      nextSentence &&
      nextSentence.paragraphIndex === sentence.paragraphIndex &&
      nextWithinSlotWindow &&
      nextUnclaimed
    ) {
      const combined = analysis.cleanText.slice(
        sentence.startOffset,
        nextSentence.endOffset
      );
      if (
        combined.length <= 420 &&
        analysis.cleanText.includes(combined) &&
        !usedExcerpts.has(combined)
      ) {
        sourceExcerpt = combined;
        usedExcerptSentenceIndices.add(nextIdx);
      }
    }
  }

  usedExcerpts.add(sourceExcerpt);

  return {
    id: questionId,
    tier: slot.tier as CognitiveTier,
    prompt: built.prompt,
    options: finalized.options,
    correct_key: finalized.correctKey,
    source_excerpt: sourceExcerpt,
    explanation: built.explanation,
  };
}

export function generateCognitiveAssessment(
  request: AssessmentRequest,
  options?: AssessmentEngineOptions
): CognitiveAssessmentPayload {
  const analysis = analyzeDocument(request.text ?? '');
  return generateCognitiveAssessmentFromAnalysis(
    analysis,
    request.target_question_count,
    options
  );
}

/**
 * Same as `generateCognitiveAssessment`, but reuses an already-computed
 * `DocumentAnalysis` so callers (e.g. the quiz slider) can regenerate at a new
 * question count without re-analyzing a long reading each time.
 */
export function generateCognitiveAssessmentFromAnalysis(
  analysis: DocumentAnalysis,
  targetQuestionCount: number,
  options?: AssessmentEngineOptions
): CognitiveAssessmentPayload {
  const seed = options?.seed ?? 0;
  const enforceDensityGate = options?.enforceDensityGate !== false;
  const plan = planAssessment(analysis, targetQuestionCount, options);

  const questions: AssessmentQuestion[] = [];
  const usedSentences = new Set<number>();
  const usedSentenceTexts = new Set<string>();
  const usedExcerpts = new Set<string>();
  const usedExcerptSentenceIndices = new Set<number>();

  for (let slotIdx = 0; slotIdx < plan.slots.length; slotIdx++) {
    const slot = plan.slots[slotIdx];
    const sentence = selectSentenceForSlot(
      analysis,
      slot,
      usedSentences,
      usedSentenceTexts,
      usedExcerptSentenceIndices,
      seed,
      !enforceDensityGate
    );
    if (!sentence) break;

    usedSentences.add(sentence.sentenceIndex);
    usedSentenceTexts.add(normalizeSentenceTextKey(sentence));

    const remainingSlotsAfterCurrent = plan.slots.length - 1 - slotIdx;
    const remainingUnclaimedUniqueCount = new Set(
      analysis.sentences
        .filter(
          (s) =>
            !usedSentences.has(s.sentenceIndex) &&
            !usedExcerptSentenceIndices.has(s.sentenceIndex) &&
            !usedSentenceTexts.has(normalizeSentenceTextKey(s))
        )
        .map((s) => normalizeSentenceTextKey(s))
    ).size;
    // Only allow claiming an extra adjacent sentence if it won't starve subsequent slots
    const allowNextExpansion =
      remainingUnclaimedUniqueCount - 1 >= remainingSlotsAfterCurrent;

    const q = synthesizeQuestionForSlot(
      analysis,
      slot,
      sentence,
      questions.length + 1,
      seed,
      usedSentences,
      usedExcerpts,
      usedExcerptSentenceIndices,
      allowNextExpansion
    );
    questions.push(q);
  }

  const generatedQuestions = questions.length;
  const fallbackApplied = generatedQuestions < plan.requestedQuestions;

  return {
    assessment_metadata: {
      word_count: analysis.wordCount,
      requested_questions: plan.requestedQuestions,
      generated_questions: generatedQuestions,
      fallback_applied: fallbackApplied,
      target_retention_focus: plan.targetRetentionFocus,
    },
    questions,
  };
}

export function generateCognitiveAssessmentJSON(
  request: AssessmentRequest,
  options?: AssessmentEngineOptions
): string {
  const payload = generateCognitiveAssessment(request, options);
  return JSON.stringify(payload, null, 2);
}

export function evaluateQuestionResponse(
  question: AssessmentQuestion,
  selectedKey: OptionKey
): QuestionFeedbackEvaluation {
  const isCorrect = selectedKey === question.correct_key;
  return {
    questionId: question.id,
    status: isCorrect ? 'Correct' : 'Incorrect',
    isCorrect,
    selectedKey,
    correctKey: question.correct_key,
    verbatimSnippet: question.source_excerpt,
    cognitiveTakeaway: question.explanation,
  };
}
