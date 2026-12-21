import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  BookOpen,
  Brain,
  CheckCircle2,
  Copy,
  Minus,
  Plus,
  Quote,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import {
  IngestedDocument,
  RetentionQuizAnswer,
  RetentionQuizResult,
  RSVPSettings,
} from '../types/rsvp';
import { THEME_PALETTES } from '../components/ThemeProvider';
import {
  CognitiveTier,
  MAX_ASSESSMENT_QUESTIONS,
  MIN_ASSESSMENT_QUESTIONS,
  OPTION_KEYS,
  OptionKey,
  getCognitiveBatteryMode,
  suggestQuestionCountForWords,
} from './assessmentTypes';
import {
  evaluateQuestionResponse,
  generateCognitiveAssessmentFromAnalysis,
} from './cognitiveAssessmentEngine';
import { analyzeDocument } from './textAnalyzer';
import { clampQuestionCount, estimateSupportedQuestionCount } from './tierPlanner';
import {
  loadQuestionCountForDocument,
  saveQuestionCountForDocument,
} from './questionCountMemory';

export interface RetentionQuizModalProps {
  isOpen: boolean;
  onClose: () => void;
  document: IngestedDocument | null;
  settings: RSVPSettings;
  readingWPM: number;
  effectiveWPM: number;
  sessionId?: string;
  onCompleteQuiz: (result: RetentionQuizResult) => void;
  onUpdateSettings?: (partial: Partial<RSVPSettings>) => void;
  onViewAnalytics?: () => void;
}

const TIER_META: Record<
  CognitiveTier,
  { label: string; color: string; bg: string }
> = {
  surface_recall: {
    label: 'Surface Recall',
    color: '#38BDF8',
    bg: 'rgba(56, 189, 248, 0.14)',
  },
  core_concept: {
    label: 'Core Concept',
    color: '#A78BFA',
    bg: 'rgba(167, 139, 250, 0.14)',
  },
  inference: {
    label: 'Inference & Causality',
    color: '#F59E0B',
    bg: 'rgba(245, 158, 11, 0.14)',
  },
  anti_skim: {
    label: 'Anti-Skim Check',
    color: '#F43F5E',
    bg: 'rgba(244, 63, 94, 0.14)',
  },
  sequential_flow: {
    label: 'Sequential Flow',
    color: '#10B981',
    bg: 'rgba(16, 185, 129, 0.14)',
  },
};

export const RetentionQuizModal: React.FC<RetentionQuizModalProps> = ({
  isOpen,
  onClose,
  document,
  settings,
  readingWPM,
  effectiveWPM,
  sessionId,
  onCompleteQuiz,
  onViewAnalytics,
}) => {
  const palette =
    THEME_PALETTES[settings.activeTheme] ?? THEME_PALETTES['oled-dark'];
  const orpColor = settings.orpAccentColor || palette.orpAccent;

  const [attemptSeed, setAttemptSeed] = useState(0);

  // Analyze the reading once; the slider regenerates questions from this analysis.
  const analysis = useMemo(
    () => (isOpen && document ? analyzeDocument(document.rawText) : null),
    [isOpen, document?.id, document?.rawText]
  );
  const supportedCount = useMemo(
    () => (analysis ? estimateSupportedQuestionCount(analysis) : 0),
    [analysis]
  );
  // Length-based default: ~1 question per 100 words, never more than the reading supports.
  const suggestedCount = useMemo(() => {
    const byLength = suggestQuestionCountForWords(analysis?.wordCount ?? 0);
    return clampQuestionCount(
      supportedCount >= MIN_ASSESSMENT_QUESTIONS
        ? Math.min(byLength, supportedCount)
        : byLength
    );
  }, [analysis, supportedCount]);
  // A count the reader picked for this reading earlier (remembered per reading).
  const rememberedCount = useMemo(
    () => (isOpen && document ? loadQuestionCountForDocument(document.id) : null),
    [isOpen, document?.id]
  );
  const [pickedCount, setPickedCount] = useState<{
    docId: string;
    count: number;
  } | null>(null);
  const targetCount =
    document && pickedCount?.docId === document.id
      ? pickedCount.count
      : rememberedCount ?? suggestedCount;
  const assessmentKey = `${document?.id ?? ''}:${targetCount}:${attemptSeed}`;
  const activeQuizId = useMemo(() => {
    if (!isOpen || !document) return '';
    return `quiz_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }, [isOpen, document?.id, targetCount, attemptSeed]);

  const [selectionState, setSelectionState] = useState<{
    key: string;
    quizId: string;
    selections: Record<number, OptionKey>;
  }>({ key: assessmentKey, quizId: activeQuizId, selections: {} });

  const selectedByQuestion = useMemo(
    () =>
      selectionState.key === assessmentKey &&
      selectionState.quizId === activeQuizId
        ? selectionState.selections
        : {},
    [selectionState, assessmentKey, activeQuizId]
  );

  const [keyTakeaway, setKeyTakeaway] = useState('');
  const [loggedQuizId, setLoggedQuizId] = useState<string | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);
  const quizStartMsRef = useRef<number>(Date.now());

  const assessment = useMemo(() => {
    if (!isOpen || !document || !analysis) return null;
    return generateCognitiveAssessmentFromAnalysis(analysis, targetCount, {
      seed: attemptSeed,
    });
  }, [isOpen, document, analysis, targetCount, attemptSeed]);

  const questions = assessment?.questions ?? [];
  const metadata = assessment?.assessment_metadata ?? null;

  // While dragging, the slider shows a draft count; questions regenerate when the
  // thumb is released (native `change`) or after a short pause, so long readings
  // don't rebuild up to 200 questions on every pixel of the drag.
  const [draftCount, setDraftCount] = useState<{
    docId: string;
    count: number;
  } | null>(null);
  const displayCount =
    document && draftCount?.docId === document.id ? draftCount.count : targetCount;
  const batteryMode = getCognitiveBatteryMode(displayCount);
  const sliderRef = useRef<HTMLInputElement | null>(null);
  const commitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commitRef = useRef<(n: number) => void>(() => {});

  // Reset auxiliary modal state cleanly whenever modal opens or assessment instance changes
  useEffect(() => {
    if (!isOpen || !document) return;
    setSelectionState({ key: assessmentKey, quizId: activeQuizId, selections: {} });
    setKeyTakeaway('');
    setLoggedQuizId(null);
    setCopiedJson(false);
    quizStartMsRef.current = Date.now();
  }, [isOpen, document?.id, assessmentKey, activeQuizId]);

  const answeredCount = useMemo(
    () =>
      questions.filter((q) => selectedByQuestion[q.id] !== undefined).length,
    [questions, selectedByQuestion]
  );

  const allAnswered =
    questions.length > 0 && answeredCount === questions.length;

  const correctCount = useMemo(() => {
    return questions.reduce((acc, q) => {
      const sel = selectedByQuestion[q.id];
      return acc + (sel === q.correct_key ? 1 : 0);
    }, 0);
  }, [questions, selectedByQuestion]);

  const scorePercentage = useMemo(() => {
    if (questions.length === 0) return 0;
    return Math.round((correctCount / questions.length) * 100);
  }, [correctCount, questions.length]);

  const buildQuizResult = (
    takeawayOverride?: string
  ): RetentionQuizResult | null => {
    if (!document || questions.length === 0) return null;
    const answers: RetentionQuizAnswer[] = questions.map((q) => {
      const selectedKey: OptionKey = selectedByQuestion[q.id] ?? 'A';
      const selectedOptionIndex = Math.max(0, OPTION_KEYS.indexOf(selectedKey));
      const correctOptionIndex = Math.max(
        0,
        OPTION_KEYS.indexOf(q.correct_key)
      );
      return {
        questionId: String(q.id),
        prompt: q.prompt,
        selectedOptionIndex,
        correctOptionIndex,
        selectedAnswer: q.options[selectedKey] ?? '',
        correctAnswer: q.options[q.correct_key] ?? '',
        isCorrect: selectedKey === q.correct_key,
      };
    });

    const trimmedTakeaway = (takeawayOverride ?? keyTakeaway).trim();
    return {
      quizId:
        activeQuizId ||
        `quiz_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      documentId: document.id,
      documentTitle: document.title,
      sessionId,
      timestamp: Date.now(),
      readingWPM: Math.round(readingWPM || settings.defaultWPM),
      effectiveWPM: Math.round(
        effectiveWPM || readingWPM || settings.defaultWPM
      ),
      totalQuestions: questions.length,
      correctAnswers: correctCount,
      scorePercentage,
      durationMs: Math.max(1000, Date.now() - quizStartMsRef.current),
      keyTakeaway: trimmedTakeaway.length > 0 ? trimmedTakeaway : undefined,
      answers,
    };
  };

  // Automatically log quiz results to Analytics as soon as all questions are answered
  useEffect(() => {
    if (
      !isOpen ||
      !activeQuizId ||
      !allAnswered ||
      loggedQuizId === activeQuizId
    ) {
      return;
    }
    const result = buildQuizResult();
    if (result) {
      setLoggedQuizId(activeQuizId);
      onCompleteQuiz(result);
    }
  }, [isOpen, activeQuizId, allAnswered, loggedQuizId]);

  const handleSelectOption = (questionId: number, optionKey: OptionKey) => {
    if (!activeQuizId || selectedByQuestion[questionId] !== undefined) return;
    setSelectionState((prev) => {
      const base =
        prev.key === assessmentKey && prev.quizId === activeQuizId
          ? prev.selections
          : {};
      if (base[questionId] !== undefined) return prev;
      return {
        key: assessmentKey,
        quizId: activeQuizId,
        selections: {
          ...base,
          [questionId]: optionKey,
        },
      };
    });
  };

  const handleSliderChange = (nextCount: number) => {
    if (!document) return;
    const clamped = clampQuestionCount(nextCount);
    if (clamped === targetCount) return;
    const nextKey = `${document.id}:${clamped}:${attemptSeed}`;
    setPickedCount({ docId: document.id, count: clamped });
    setSelectionState({ key: nextKey, quizId: '', selections: {} });
    setLoggedQuizId(null);
    saveQuestionCountForDocument(document.id, clamped);
  };

  const commitCount = (nextCount: number) => {
    if (commitTimerRef.current) {
      clearTimeout(commitTimerRef.current);
      commitTimerRef.current = null;
    }
    setDraftCount(null);
    handleSliderChange(nextCount);
  };
  commitRef.current = commitCount;

  const handleSliderDrag = (nextCount: number) => {
    if (!document) return;
    setDraftCount({ docId: document.id, count: clampQuestionCount(nextCount) });
    if (commitTimerRef.current) clearTimeout(commitTimerRef.current);
    commitTimerRef.current = setTimeout(() => {
      commitTimerRef.current = null;
      commitRef.current(nextCount);
    }, 350);
  };

  // Native `change` fires when the thumb is released (and per key press).
  useEffect(() => {
    const el = sliderRef.current;
    if (!el) return;
    const onNativeChange = () => commitRef.current(Number(el.value));
    el.addEventListener('change', onNativeChange);
    return () => el.removeEventListener('change', onNativeChange);
  }, [isOpen, document?.id]);

  useEffect(
    () => () => {
      if (commitTimerRef.current) clearTimeout(commitTimerRef.current);
    },
    []
  );

  const handleNewQuestions = () => {
    const nextSeed = attemptSeed + 1;
    const nextKey = `${document?.id ?? ''}:${targetCount}:${nextSeed}`;
    setAttemptSeed(nextSeed);
    setSelectionState({ key: nextKey, quizId: '', selections: {} });
    setLoggedQuizId(null);
  };

  const handleCopyJson = () => {
    if (!assessment) return;
    const json = JSON.stringify(assessment, null, 2);
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(json).catch(() => {});
    }
    setCopiedJson(true);
    setTimeout(() => setCopiedJson(false), 1800);
  };

  const handleTakeawayBlurOrSave = () => {
    if (!allAnswered || !loggedQuizId) return;
    const updated = buildQuizResult(keyTakeaway);
    if (updated) {
      onCompleteQuiz(updated);
    }
  };

  if (!isOpen || !document) return null;

  const baseEffectiveWpm = Math.round(
    effectiveWPM || readingWPM || settings.defaultWPM
  );
  const retentionVerifiedWpm = Math.round(
    (baseEffectiveWpm * scorePercentage) / 100
  );

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-end bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Post-Reading Cognitive Assessment"
      data-testid="retention-quiz-modal"
    >
      <div
        className="w-full max-w-3xl mx-auto max-h-[90dvh] flex flex-col rounded-t-3xl border-t border-x border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]"
        style={{
          color: palette.textPrimary,
        }}
      >
        {/* Mandatory iOS Drag Handle Pill */}
        <div className="w-10 h-1 bg-neutral-600 rounded-full mx-auto my-2" />

        {/* Sheet Header */}
        <div className="flex items-center justify-between px-6 py-3.5 border-b border-neutral-800/60 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-2xl border border-neutral-800/60 flex items-center justify-center shrink-0"
              style={{ backgroundColor: `${orpColor}20`, color: orpColor }}
            >
              <Brain className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold tracking-tight truncate">
                Cognitive Comprehension Assessment
              </h2>
              <p
                className="text-xs truncate"
                style={{ color: palette.textMuted }}
              >
                {document.title} • {answeredCount}/{questions.length} answered
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close retention quiz"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full bg-neutral-800/70 hover:bg-neutral-700/80 border border-neutral-800/60 transition-all opacity-80 hover:opacity-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Questions Body */}
        <div
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y px-6 py-5 space-y-5"
          data-scrollable="true"
          onTouchStart={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
        >
          {/* Assessment Config Slider & Metadata Strip */}
          <div
            className="rounded-2xl border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 p-4 space-y-3"
            data-testid="assessment-metadata-panel"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="modal-quiz-question-slider"
                className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5"
                style={{ color: palette.textMuted }}
              >
                <SlidersHorizontal
                  className="w-3.5 h-3.5"
                  style={{ color: orpColor }}
                />
                Review Questions ({MIN_ASSESSMENT_QUESTIONS}–{MAX_ASSESSMENT_QUESTIONS})
              </label>
              <div className="flex items-center gap-2">
                <span
                  data-testid="modal-battery-mode-badge"
                  className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full"
                  style={{ backgroundColor: `${orpColor}1F`, color: orpColor }}
                >
                  {batteryMode}
                </span>
                <span className="text-xs font-mono font-bold">
                  {displayCount} Qs
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => commitCount(displayCount - 1)}
                disabled={displayCount <= MIN_ASSESSMENT_QUESTIONS}
                aria-label="One fewer question"
                data-testid="modal-quiz-count-decrement"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-neutral-800/60 bg-neutral-950/60 hover:bg-neutral-800/70 transition-colors disabled:opacity-40"
              >
                <Minus className="w-4 h-4" />
              </button>
              <input
                id="modal-quiz-question-slider"
                data-testid="modal-quiz-question-slider"
                type="range"
                min={MIN_ASSESSMENT_QUESTIONS}
                max={MAX_ASSESSMENT_QUESTIONS}
                step={1}
                aria-label="Number of review questions"
                ref={sliderRef}
                value={displayCount}
                onChange={(e) => handleSliderDrag(Number(e.target.value))}
                className="flex-1 min-w-0 min-h-[44px] cursor-pointer"
                style={{ accentColor: orpColor }}
              />
              <button
                type="button"
                onClick={() => commitCount(displayCount + 1)}
                disabled={displayCount >= MAX_ASSESSMENT_QUESTIONS}
                aria-label="One more question"
                data-testid="modal-quiz-count-increment"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-neutral-800/60 bg-neutral-950/60 hover:bg-neutral-800/70 transition-colors disabled:opacity-40"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            <div
              className="flex flex-wrap items-center justify-between gap-2 text-[11px]"
              style={{ color: palette.textMuted }}
              data-testid="modal-quiz-count-hint"
            >
              <span>
                Suggested for this reading:{' '}
                <strong className="text-neutral-200" data-testid="modal-suggested-count">
                  {suggestedCount}
                </strong>
                {' • '}Supports up to{' '}
                <strong className="text-neutral-200" data-testid="modal-supported-count">
                  {supportedCount}
                </strong>
              </span>
              {displayCount !== suggestedCount && (
                <button
                  type="button"
                  onClick={() => commitCount(suggestedCount)}
                  data-testid="modal-use-suggested-count"
                  className="min-h-[44px] inline-flex items-center rounded-xl border border-neutral-800/60 bg-neutral-950/60 hover:bg-neutral-800/70 px-3 py-1.5 font-medium transition-colors"
                  style={{ color: orpColor }}
                >
                  Use suggested ({suggestedCount})
                </button>
              )}
            </div>

            {metadata && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1 border-t border-neutral-800/60">
                <div
                  className="flex flex-wrap items-center gap-x-3 gap-y-1"
                  style={{ color: palette.textMuted }}
                >
                  <span>
                    Words: <strong className="text-neutral-200">{metadata.word_count}</strong>
                  </span>
                  <span>
                    Generated:{' '}
                    <strong className="text-neutral-200">
                      {metadata.generated_questions}/{metadata.requested_questions}
                    </strong>
                  </span>
                  <span className="hidden sm:inline">•</span>
                  <span className="line-clamp-1">
                    {metadata.target_retention_focus}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyJson}
                  data-testid="copy-assessment-json-btn"
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-800/60 bg-neutral-950/60 hover:bg-neutral-800/70 px-3 py-1.5 text-[11px] font-medium transition-colors"
                >
                  <Copy className="w-3 h-3" />
                  {copiedJson ? 'Copied JSON' : 'Copy JSON'}
                </button>
              </div>
            )}
          </div>

          {/* Density Gate Fallback Notice */}
          {metadata?.fallback_applied && (
            <div
              className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 flex items-start gap-2.5 text-xs leading-relaxed"
              role="status"
              data-testid="density-gate-fallback-banner"
            >
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-amber-300">
                  Density Gate Applied ({metadata.generated_questions} of{' '}
                  {metadata.requested_questions} questions generated)
                </div>
                <p className="text-amber-200/80 mt-0.5">
                  This passage ({metadata.word_count} words) can support up to{' '}
                  {metadata.generated_questions} non-redundant questions without
                  repeating concepts. Load a longer passage or lower the slider
                  for an exact match.
                </p>
              </div>
            </div>
          )}

          {questions.length === 0 ? (
            <div className="text-center py-8 text-sm opacity-75 rounded-2xl border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 p-6">
              This document is too short to generate retention questions. Load a
              longer passage to test comprehension recall.
            </div>
          ) : (
            <>
              {/* Completion Score & Auto-Logged Analytics Banner */}
              {allAnswered && (
                <div
                  className="rounded-2xl border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 p-4 space-y-3"
                  style={{
                    borderColor:
                      scorePercentage >= 75 ? '#10B981' : orpColor,
                    backgroundColor:
                      scorePercentage >= 75
                        ? 'rgba(16, 185, 129, 0.1)'
                        : `${orpColor}14`,
                  }}
                  data-testid="quiz-completion-summary"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <Award
                        className="w-5 h-5 shrink-0"
                        style={{
                          color:
                            scorePercentage >= 75 ? '#10B981' : orpColor,
                        }}
                      />
                      <div>
                        <div className="text-sm font-bold">
                          Retention Score: {scorePercentage}% ({correctCount}/
                          {questions.length} correct)
                        </div>
                        <div
                          className="text-xs"
                          style={{ color: palette.textMuted }}
                        >
                          Automatically logged to your Reading Analytics
                          dashboard
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-xs font-mono">
                      <span className="px-3 py-1.5 rounded-xl border border-neutral-800/60 bg-neutral-900/80">
                        Verified Speed:{' '}
                        <strong>{retentionVerifiedWpm} WPM</strong>
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Question Cards */}
              {questions.map((q, qIdx) => {
                const chosenKey = selectedByQuestion[q.id];
                const isAnswered = chosenKey !== undefined;
                const feedback = isAnswered
                  ? evaluateQuestionResponse(q, chosenKey)
                  : null;
                const tierInfo = TIER_META[q.tier];

                return (
                  <div
                    key={q.id}
                    className="rounded-2xl border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 p-4 sm:p-5 space-y-3.5"
                    data-testid={`quiz-question-${qIdx}`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span
                        data-testid={`quiz-q${qIdx}-tier`}
                        className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full"
                        style={{
                          backgroundColor: tierInfo.bg,
                          color: tierInfo.color,
                        }}
                      >
                        Q{q.id} • {tierInfo.label}
                      </span>
                      {feedback && (
                        <span
                          data-testid={`quiz-q${qIdx}-status`}
                          className={`inline-flex items-center gap-1 text-xs font-semibold ${
                            feedback.isCorrect
                              ? 'text-emerald-400'
                              : 'text-amber-400'
                          }`}
                        >
                          {feedback.isCorrect ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" /> Correct
                            </>
                          ) : (
                            <>
                              <XCircle className="w-3.5 h-3.5" /> Incorrect
                            </>
                          )}
                        </span>
                      )}
                    </div>

                    <p className="text-sm font-medium whitespace-pre-line leading-relaxed">
                      {q.prompt}
                    </p>

                    <div className="grid grid-cols-1 gap-2.5">
                      {OPTION_KEYS.map((key, optIdx) => {
                        const optText = q.options[key];
                        const isSelected = chosenKey === key;
                        const isCorrectOpt = key === q.correct_key;

                        let borderColor: string | undefined;
                        let bg: string | undefined;
                        if (isAnswered) {
                          if (isCorrectOpt) {
                            borderColor = '#10B981';
                            bg = 'rgba(16, 185, 129, 0.14)';
                          } else if (isSelected && !isCorrectOpt) {
                            borderColor = '#EF4444';
                            bg = 'rgba(239, 68, 68, 0.14)';
                          }
                        }

                        return (
                          <button
                            key={key}
                            type="button"
                            disabled={isAnswered}
                            data-testid={`quiz-q${qIdx}-opt${optIdx}`}
                            data-option-key={key}
                            onClick={() => handleSelectOption(q.id, key)}
                            className="min-h-[44px] min-w-[44px] w-full text-left rounded-2xl border border-neutral-800/60 bg-neutral-950/50 px-3.5 py-3 text-xs sm:text-sm font-medium transition-all flex items-start justify-between gap-3 disabled:cursor-default hover:bg-neutral-800/70 active:scale-[0.99]"
                            style={{ borderColor, backgroundColor: bg }}
                          >
                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                              <span
                                className="w-6 h-6 rounded-lg border border-neutral-700/80 bg-neutral-900/90 text-[11px] font-bold font-mono inline-flex items-center justify-center shrink-0 mt-0.5"
                                style={
                                  isAnswered && isCorrectOpt
                                    ? {
                                        borderColor: '#10B981',
                                        color: '#10B981',
                                      }
                                    : isAnswered && isSelected
                                    ? {
                                        borderColor: '#EF4444',
                                        color: '#EF4444',
                                      }
                                    : { color: orpColor }
                                }
                              >
                                {key}
                              </span>
                              <span className="whitespace-normal break-words leading-snug">
                                {optText}
                              </span>
                            </div>
                            {isAnswered && isCorrectOpt && (
                              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-1" />
                            )}
                            {isAnswered && isSelected && !isCorrectOpt && (
                              <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-1" />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* 3-Part Immediate Active-Retrieval Micro-Feedback Card */}
                    {feedback && (
                      <div
                        className="rounded-2xl p-3.5 text-xs leading-relaxed border border-neutral-800/60 bg-neutral-950/70 space-y-2.5"
                        data-testid={`quiz-q${qIdx}-feedback`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`font-bold uppercase tracking-wider text-[11px] ${
                              feedback.isCorrect
                                ? 'text-emerald-400'
                                : 'text-amber-400'
                            }`}
                          >
                            Status: {feedback.status}
                          </span>
                          <span
                            className="font-mono text-[11px]"
                            style={{ color: palette.textMuted }}
                          >
                            Correct Answer: {feedback.correctKey}
                          </span>
                        </div>

                        <div className="rounded-xl border border-neutral-800/60 bg-neutral-900/80 px-3 py-2 space-y-1">
                          <div
                            className="text-[10px] font-semibold uppercase tracking-wider flex items-center gap-1.5"
                            style={{ color: palette.textMuted }}
                          >
                            <Quote
                              className="w-3 h-3"
                              style={{ color: orpColor }}
                            />
                            Verbatim Text Snippet
                          </div>
                          <blockquote
                            data-testid={`quiz-q${qIdx}-excerpt`}
                            className="italic text-neutral-200 leading-relaxed"
                          >
                            &ldquo;{feedback.verbatimSnippet}&rdquo;
                          </blockquote>
                        </div>

                        <div
                          className="flex items-start gap-2"
                          style={{ color: palette.textMuted }}
                        >
                          <BookOpen
                            className="w-3.5 h-3.5 mt-0.5 shrink-0"
                            style={{ color: orpColor }}
                          />
                          <div data-testid={`quiz-q${qIdx}-takeaway`}>
                            <span className="font-semibold text-neutral-200">
                              Cognitive Takeaway:{' '}
                            </span>
                            <span>{feedback.cognitiveTakeaway}</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Active Recall Takeaway Note */}
              <div className="rounded-2xl border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 p-4 space-y-2.5">
                <label
                  htmlFor="quiz-key-takeaway"
                  className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5"
                  style={{ color: palette.textMuted }}
                >
                  <Sparkles
                    className="w-3.5 h-3.5"
                    style={{ color: orpColor }}
                  />
                  One-Sentence Key Takeaway (Optional — saved to Analytics log)
                </label>
                <div className="flex gap-2">
                  <input
                    id="quiz-key-takeaway"
                    type="text"
                    value={keyTakeaway}
                    onChange={(e) => setKeyTakeaway(e.target.value)}
                    onBlur={handleTakeawayBlurOrSave}
                    placeholder="Summarize the main idea in your own words to lock it into memory..."
                    className="min-h-[44px] flex-1 rounded-2xl border border-neutral-800/60 bg-neutral-950/60 px-3.5 py-2.5 text-xs sm:text-sm focus:outline-none"
                  />
                  {allAnswered && keyTakeaway.trim().length > 0 && (
                    <button
                      type="button"
                      onClick={handleTakeawayBlurOrSave}
                      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-4 py-2.5 rounded-2xl text-xs font-semibold text-white shrink-0 transition-transform active:scale-95"
                      style={{ backgroundColor: orpColor }}
                    >
                      Save Note
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 shrink-0">
          <button
            type="button"
            onClick={handleNewQuestions}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-2 rounded-2xl border border-neutral-800/60 bg-neutral-800/60 hover:bg-neutral-800 px-4 py-2.5 text-xs sm:text-sm font-medium transition-all active:scale-95"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            New Questions
          </button>

          <div className="flex items-center gap-2.5">
            {onViewAnalytics && (
              <button
                type="button"
                data-testid="quiz-view-analytics-btn"
                onClick={() => {
                  if (allAnswered && keyTakeaway.trim().length > 0) {
                    handleTakeawayBlurOrSave();
                  }
                  onClose();
                  onViewAnalytics();
                }}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-2 rounded-2xl border border-neutral-800/60 px-4 py-2.5 text-xs sm:text-sm font-semibold transition-all active:scale-95"
                style={{
                  borderColor: orpColor,
                  backgroundColor: `${orpColor}18`,
                  color: palette.textPrimary,
                }}
              >
                <BarChart3
                  className="w-3.5 h-3.5"
                  style={{ color: orpColor }}
                />
                View in Analytics
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (allAnswered && keyTakeaway.trim().length > 0) {
                  handleTakeawayBlurOrSave();
                }
                onClose();
              }}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-2xl px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-lg transition-transform active:scale-95"
              style={{ backgroundColor: orpColor }}
            >
              {allAnswered ? 'Done' : 'Skip for Now'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default RetentionQuizModal;
