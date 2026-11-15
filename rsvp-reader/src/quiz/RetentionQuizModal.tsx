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
      className="fixed inset-0 z-50 flex flex-col justify-end bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Post-Reading Retention Quiz"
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
          {questions.length === 0 ? (
            <div className="text-center py-8 text-sm opacity-75 rounded-2xl border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 p-6">
              This document is too short to generate retention questions. Load a longer
              passage to test comprehension recall.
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
                      <span className="px-3 py-1.5 rounded-xl border border-neutral-800/60 bg-neutral-900/80">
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
                    className="rounded-2xl border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 p-4 sm:p-5 space-y-3.5"
                    data-testid={`quiz-question-${qIdx}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full"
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

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {q.options.map((opt, optIdx) => {
                        const isSelected = chosen === optIdx;
                        const isCorrectOpt = optIdx === q.correctIndex;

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
                            key={optIdx}
                            type="button"
                            disabled={isAnswered}
                            data-testid={`quiz-q${qIdx}-opt${optIdx}`}
                            onClick={() => handleSelectOption(q.id, optIdx)}
                            className="min-h-[44px] min-w-[44px] text-left rounded-2xl border border-neutral-800/60 bg-neutral-950/50 px-3.5 py-2.5 text-xs sm:text-sm font-medium transition-all flex items-center justify-between gap-2 disabled:cursor-default hover:bg-neutral-800/70 active:scale-[0.99]"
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
                        className="rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed border border-neutral-800/60 bg-neutral-950/60 flex items-start gap-2"
                        style={{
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
              <div className="rounded-2xl border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 p-4 space-y-2.5">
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
            onClick={() => setAttemptSeed((s) => s + 1)}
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
