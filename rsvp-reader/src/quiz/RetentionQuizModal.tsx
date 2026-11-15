import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Brain,
  CheckCircle2,
  RefreshCw,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import {
  IngestedDocument,
  RetentionQuestion,
  RetentionQuizAnswer,
  RetentionQuizResult,
  RSVPSettings,
} from '../types/rsvp';
import { THEME_PALETTES } from '../components/ThemeProvider';
import { generateRetentionQuiz } from './retentionQuizGenerator';

export interface RetentionQuizModalProps {
  isOpen: boolean;
  onClose: () => void;
  document: IngestedDocument | null;
  settings: RSVPSettings;
  readingWPM: number;
  effectiveWPM: number;
  sessionId?: string;
  onCompleteQuiz: (result: RetentionQuizResult) => void;
  onViewAnalytics?: () => void;
}

const QUESTION_TYPE_LABELS: Record<RetentionQuestion['type'], string> = {
  'key-concept': 'Key Concept Recall',
  'fact-recall': 'Detail & Figure Recall',
  'structure-synthesis': 'Passage & Synthesis',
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
  const palette = THEME_PALETTES[settings.activeTheme] ?? THEME_PALETTES['oled-dark'];
  const orpColor = settings.orpAccentColor || palette.orpAccent;

  const [attemptSeed, setAttemptSeed] = useState(0);
  const [selectedByQuestion, setSelectedByQuestion] = useState<Record<string, number>>({});
  const [keyTakeaway, setKeyTakeaway] = useState('');
  const [loggedQuizId, setLoggedQuizId] = useState<string | null>(null);
  const quizStartMsRef = useRef<number>(Date.now());
  const activeQuizIdRef = useRef<string>('');

  const questions = useMemo(() => {
    if (!isOpen || !document) return [];
    return generateRetentionQuiz(
      document,
      settings.quizQuestionCount || 4,
      attemptSeed
    );
  }, [isOpen, document, settings.quizQuestionCount, attemptSeed]);

  // Reset state cleanly whenever modal opens for a document or retries
  useEffect(() => {
    if (!isOpen || !document) return;
    setSelectedByQuestion({});
    setKeyTakeaway('');
    setLoggedQuizId(null);
    quizStartMsRef.current = Date.now();
    activeQuizIdRef.current = `quiz_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }, [isOpen, document?.id, attemptSeed]);

  const answeredCount = useMemo(
    () => questions.filter((q) => selectedByQuestion[q.id] !== undefined).length,
    [questions, selectedByQuestion]
  );

  const allAnswered = questions.length > 0 && answeredCount === questions.length;

  const correctCount = useMemo(() => {
    return questions.reduce((acc, q) => {
      const sel = selectedByQuestion[q.id];
      return acc + (sel === q.correctIndex ? 1 : 0);
    }, 0);
  }, [questions, selectedByQuestion]);

  const scorePercentage = useMemo(() => {
    if (questions.length === 0) return 0;
    return Math.round((correctCount / questions.length) * 100);
  }, [correctCount, questions.length]);

  const buildQuizResult = (takeawayOverride?: string): RetentionQuizResult | null => {
    if (!document || questions.length === 0) return null;
    const answers: RetentionQuizAnswer[] = questions.map((q) => {
      const selIdx = selectedByQuestion[q.id] ?? 0;
      return {
        questionId: q.id,
        prompt: q.prompt,
        selectedOptionIndex: selIdx,
        correctOptionIndex: q.correctIndex,
        selectedAnswer: q.options[selIdx] ?? '',
        correctAnswer: q.options[q.correctIndex] ?? '',
        isCorrect: selIdx === q.correctIndex,
      };
    });

    const trimmedTakeaway = (takeawayOverride ?? keyTakeaway).trim();
    return {
      quizId:
        activeQuizIdRef.current ||
        `quiz_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      documentId: document.id,
      documentTitle: document.title,
      sessionId,
      timestamp: Date.now(),
      readingWPM: Math.round(readingWPM || settings.defaultWPM),
      effectiveWPM: Math.round(effectiveWPM || readingWPM || settings.defaultWPM),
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
    if (!isOpen || !allAnswered || loggedQuizId === activeQuizIdRef.current) {
      return;
    }
    const result = buildQuizResult();
    if (result) {
      setLoggedQuizId(result.quizId);
      onCompleteQuiz(result);
    }
  }, [isOpen, allAnswered, loggedQuizId]);

  const handleSelectOption = (questionId: string, optionIdx: number) => {
    if (selectedByQuestion[questionId] !== undefined) return;
    setSelectedByQuestion((prev) => ({
      ...prev,
      [questionId]: optionIdx,
    }));
  };

  const handleTakeawayBlurOrSave = () => {
    if (!allAnswered || !loggedQuizId) return;
    const updated = buildQuizResult(keyTakeaway);
    if (updated) {
      onCompleteQuiz(updated);
    }
  };

  if (!isOpen || !document) return null;

  const baseEffectiveWpm = Math.round(effectiveWPM || readingWPM || settings.defaultWPM);
  const retentionVerifiedWpm = Math.round((baseEffectiveWpm * scorePercentage) / 100);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Post-Reading Retention Quiz"
      data-testid="retention-quiz-modal"
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden"
        style={{
          backgroundColor: palette.bgSurface,
          borderColor: palette.borderColor,
          color: palette.textPrimary,
        }}
      >
        {/* Modal Header */}
        <div
          className="flex items-center justify-between px-6 py-4 border-b shrink-0"
          style={{ borderColor: palette.borderColor, backgroundColor: palette.bgElevated }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: `${orpColor}20`, color: orpColor }}
            >
              <Brain className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold tracking-tight truncate">
                Post-Reading Retention Check
              </h2>
              <p className="text-xs truncate" style={{ color: palette.textMuted }}>
                {document.title} • {answeredCount}/{questions.length} answered
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close retention quiz"
            className="p-1.5 rounded-lg transition-opacity opacity-70 hover:opacity-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Questions Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {questions.length === 0 ? (
            <div className="text-center py-8 text-sm opacity-75">
              This document is too short to generate retention questions. Load a longer
              passage to test comprehension recall.
            </div>
          ) : (
            <>
              {/* Completion Score & Auto-Logged Analytics Banner */}
              {allAnswered && (
                <div
                  className="rounded-xl border p-4 space-y-3"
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
                          color: scorePercentage >= 75 ? '#10B981' : orpColor,
                        }}
                      />
                      <div>
                        <div className="text-sm font-bold">
                          Retention Score: {scorePercentage}% ({correctCount}/
                          {questions.length} correct)
                        </div>
                        <div className="text-xs" style={{ color: palette.textMuted }}>
                          Automatically logged to your Reading Analytics dashboard
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-xs font-mono">
                      <span
                        className="px-2.5 py-1 rounded-md border"
                        style={{
                          borderColor: palette.borderColor,
                          backgroundColor: palette.bgElevated,
                        }}
                      >
                        Verified Speed: <strong>{retentionVerifiedWpm} WPM</strong>
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Question Cards */}
              {questions.map((q, qIdx) => {
                const chosen = selectedByQuestion[q.id];
                const isAnswered = chosen !== undefined;
                const isRight = chosen === q.correctIndex;

                return (
                  <div
                    key={q.id}
                    className="rounded-xl border p-4 space-y-3"
                    style={{
                      borderColor: palette.borderColor,
                      backgroundColor: palette.bgElevated,
                    }}
                    data-testid={`quiz-question-${qIdx}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded"
                        style={{
                          backgroundColor: `${orpColor}1A`,
                          color: orpColor,
                        }}
                      >
                        Q{qIdx + 1} • {QUESTION_TYPE_LABELS[q.type]}
                      </span>
                      {isAnswered && (
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-semibold ${
                            isRight ? 'text-emerald-400' : 'text-amber-400'
                          }`}
                        >
                          {isRight ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" /> Retained
                            </>
                          ) : (
                            <>
                              <XCircle className="w-3.5 h-3.5" /> Review
                            </>
                          )}
                        </span>
                      )}
                    </div>

                    <p className="text-sm font-medium whitespace-pre-line leading-relaxed">
                      {q.prompt}
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt, optIdx) => {
                        const isSelected = chosen === optIdx;
                        const isCorrectOpt = optIdx === q.correctIndex;

                        let borderColor = palette.borderColor;
                        let bg = 'transparent';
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
                            key={optIdx}
                            type="button"
                            disabled={isAnswered}
                            data-testid={`quiz-q${qIdx}-opt${optIdx}`}
                            onClick={() => handleSelectOption(q.id, optIdx)}
                            className="text-left rounded-lg border px-3 py-2.5 text-xs sm:text-sm font-medium transition-colors flex items-center justify-between gap-2 disabled:cursor-default hover:border-current/40"
                            style={{ borderColor, backgroundColor: bg }}
                          >
                            <span className="truncate">{opt}</span>
                            {isAnswered && isCorrectOpt && (
                              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                            )}
                            {isAnswered && isSelected && !isCorrectOpt && (
                              <XCircle className="w-4 h-4 text-red-400 shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {isAnswered && (
                      <div
                        className="rounded-lg px-3 py-2 text-xs leading-relaxed border flex items-start gap-2"
                        style={{
                          borderColor: palette.borderColor,
                          backgroundColor: palette.bgSurface,
                          color: palette.textMuted,
                        }}
                      >
                        <BookOpen className="w-3.5 h-3.5 mt-0.5 shrink-0" style={{ color: orpColor }} />
                        <span>{q.explanation}</span>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Active Recall Takeaway Note */}
              <div
                className="rounded-xl border p-4 space-y-2"
                style={{
                  borderColor: palette.borderColor,
                  backgroundColor: palette.bgElevated,
                }}
              >
                <label
                  htmlFor="quiz-key-takeaway"
                  className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5"
                  style={{ color: palette.textMuted }}
                >
                  <Sparkles className="w-3.5 h-3.5" style={{ color: orpColor }} />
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
                    className="flex-1 rounded-lg border px-3 py-2 text-xs sm:text-sm bg-transparent focus:outline-none"
                    style={{ borderColor: palette.borderColor }}
                  />
                  {allAnswered && keyTakeaway.trim().length > 0 && (
                    <button
                      type="button"
                      onClick={handleTakeawayBlurOrSave}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white shrink-0"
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
        <div
          className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t shrink-0"
          style={{ borderColor: palette.borderColor, backgroundColor: palette.bgElevated }}
        >
          <button
            type="button"
            onClick={() => setAttemptSeed((s) => s + 1)}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-opacity opacity-80 hover:opacity-100"
            style={{ borderColor: palette.borderColor }}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            New Questions
          </button>

          <div className="flex items-center gap-2">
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
                className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors"
                style={{
                  borderColor: orpColor,
                  backgroundColor: `${orpColor}18`,
                  color: palette.textPrimary,
                }}
              >
                <BarChart3 className="w-3.5 h-3.5" style={{ color: orpColor }} />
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
              className="rounded-lg px-4 py-2 text-xs font-semibold text-white"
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

