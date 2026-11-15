import React, { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BookOpen,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Flame,
  Gauge,
  Play,
  ShieldCheck,
  Target,
  TrendingUp,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  AnalyticsSummary,
  IngestedDocument,
  ReadingProgress,
  ReadingSessionLog,
  RetentionQuizResult,
  RSVPSettings,
} from '../types/rsvp';
import { computeAnalyticsSummary } from './telemetryTracker';
import { DEFAULT_RSVP_SETTINGS } from '../settings/settingsPresets';

export interface AnalyticsDashboardProps {
  sessions?: ReadingSessionLog[];
  quizResults?: RetentionQuizResult[];
  documents?: IngestedDocument[];
  progressMap?: Record<string, ReadingProgress>;
  settings?: RSVPSettings;
  summary?: AnalyticsSummary;
  onSelectDocument?: (documentId: string) => void;
  onResumeDocument?: (documentId: string) => void;
  onClose?: () => void;
}

const FALLBACK_SETTINGS: RSVPSettings = DEFAULT_RSVP_SETTINGS;

function formatDurationShort(durationMs: number): string {
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    return '0m 0s';
  }
  const totalSeconds = Math.round(durationMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }
  return `${seconds}s`;
}

function formatEstimatedMinutes(remainingWords: number, wpm: number): string {
  if (remainingWords <= 0) {
    return 'Completed';
  }
  const safeWpm = Math.max(50, wpm || 300);
  const totalSeconds = Math.ceil((remainingWords / safeWpm) * 60);
  if (totalSeconds < 60) {
    return `${totalSeconds}s left`;
  }
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return `${hrs}h ${remMins}m left`;
  }
  return secs > 0 ? `${mins}m ${secs}s left` : `${mins}m left`;
}

function formatShortDayLabel(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3) return dateStr;
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export const AnalyticsDashboard: React.FC<AnalyticsDashboardProps> = ({
  sessions = [],
  quizResults = [],
  documents = [],
  progressMap = {},
  settings = FALLBACK_SETTINGS,
  summary: externalSummary,
  onSelectDocument,
  onResumeDocument,
}) => {
  const [chartDaysRange, setChartDaysRange] = useState<7 | 14>(14);
  const [hoveredBarIndex, setHoveredBarIndex] = useState<number | null>(null);
  const [hoveredLineIndex, setHoveredLineIndex] = useState<number | null>(null);
  const [expandedQuizId, setExpandedQuizId] = useState<string | null>(null);
  const [inspectedSession, setInspectedSession] = useState<ReadingSessionLog | null>(null);
  const [telemetrySheetTab, setTelemetrySheetTab] = useState<'sessions' | 'documents' | 'quizzes'>(
    'sessions'
  );

  const summary = useMemo(() => {
    if (externalSummary) {
      return externalSummary;
    }
    return computeAnalyticsSummary(
      sessions,
      progressMap,
      settings,
      undefined,
      quizResults
    );
  }, [externalSummary, sessions, progressMap, settings, quizResults]);

  const visibleDailySeries = useMemo(() => {
    const series = summary.dailySeries || [];
    if (chartDaysRange === 7) {
      return series.slice(-7);
    }
    return series.slice(-14);
  }, [summary.dailySeries, chartDaysRange]);

  const maxDailyWords = useMemo(() => {
    const maxVal = Math.max(
      settings.dailyGoalWords || 1000,
      ...visibleDailySeries.map((d) => d.wordsRead)
    );
    return Math.max(500, maxVal);
  }, [visibleDailySeries, settings.dailyGoalWords]);

  const wpmSeries = useMemo(() => {
    return (summary.wpmProgressionSeries || []).slice(-20);
  }, [summary.wpmProgressionSeries]);

  const documentRows = useMemo(() => {
    const effectiveSpeed =
      summary.averageEffectiveWPM > 0
        ? summary.averageEffectiveWPM
        : settings.defaultWPM || 350;

    if (documents.length > 0) {
      return documents.map((doc) => {
        const prog = progressMap[doc.id];
        const totalWords = prog?.totalWords || doc.wordCount || 0;
        const currentWordIndex = prog?.currentWordIndex || 0;
        const completed =
          prog?.completedStatus || (totalWords > 0 && currentWordIndex >= totalWords - 1);
        const pct = completed
          ? 100
          : prog?.progressPercentage !== undefined
            ? Math.min(100, Math.max(0, Math.round(prog.progressPercentage)))
            : totalWords > 0
              ? Math.min(100, Math.round((currentWordIndex / totalWords) * 100))
              : 0;
        const remainingWords = completed ? 0 : Math.max(0, totalWords - currentWordIndex);

        return {
          id: doc.id,
          title: doc.title,
          sourceType: doc.sourceType,
          currentWordIndex: completed ? totalWords : currentWordIndex,
          totalWords,
          progressPercentage: pct,
          completed,
          remainingWords,
          etaLabel: formatEstimatedMinutes(remainingWords, effectiveSpeed),
          lastReadTimestamp: prog?.lastReadTimestamp || doc.lastReadTimestamp || doc.createdAt,
        };
      });
    }

    // Fallback to progressMap entries if documents array is empty
    return Object.values(progressMap).map((prog) => {
      const remainingWords = prog.completedStatus
        ? 0
        : Math.max(0, prog.totalWords - prog.currentWordIndex);
      return {
        id: prog.documentId,
        title: `Document (${prog.documentId.slice(0, 8)})`,
        sourceType: 'txt' as const,
        currentWordIndex: prog.currentWordIndex,
        totalWords: prog.totalWords,
        progressPercentage: Math.round(prog.progressPercentage),
        completed: prog.completedStatus,
        remainingWords,
        etaLabel: formatEstimatedMinutes(remainingWords, effectiveSpeed),
        lastReadTimestamp: prog.lastReadTimestamp,
      };
    });
  }, [documents, progressMap, summary.averageEffectiveWPM, settings.defaultWPM]);

  const recentSessions = useMemo(() => {
    return [...sessions].sort((a, b) => b.startTime - a.startTime).slice(0, 15);
  }, [sessions]);

  const sortedQuizResults = useMemo(() => {
    return [...quizResults].sort((a, b) => b.timestamp - a.timestamp);
  }, [quizResults]);

  const retentionVerifiedAverageWPM = useMemo(() => {
    if (sortedQuizResults.length === 0 || summary.averageEffectiveWPM <= 0) {
      if (sortedQuizResults.length > 0) {
        const avgEff =
          sortedQuizResults.reduce((sum, q) => sum + (q.effectiveWPM || q.readingWPM || 0), 0) /
          sortedQuizResults.length;
        return Math.round((avgEff * summary.averageRetentionScore) / 100);
      }
      return 0;
    }
    return Math.round(
      (summary.averageEffectiveWPM * summary.averageRetentionScore) / 100
    );
  }, [sortedQuizResults, summary.averageEffectiveWPM, summary.averageRetentionScore]);

  const wordGoalPct = Math.min(
    100,
    Math.round((summary.todayWordsRead / Math.max(1, settings.dailyGoalWords)) * 100)
  );
  const minuteGoalPct = Math.min(
    100,
    Math.round((summary.todayActiveMinutes / Math.max(1, settings.dailyGoalMinutes)) * 100)
  );

  const handleOpenDoc = (docId: string) => {
    if (onSelectDocument) {
      onSelectDocument(docId);
    } else if (onResumeDocument) {
      onResumeDocument(docId);
    }
  };

  return (
    <div
      className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6 pb-[calc(env(safe-area-inset-bottom)+5rem)]"
      data-testid="analytics-dashboard"
    >
      {/* iOS Header Card */}
      <div className="backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-lg">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-widest text-red-400 block mb-1">
            iOS Health &amp; Velocity Telemetry
          </span>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight flex items-center gap-2.5">
            <Activity className="w-6 h-6 text-red-500 shrink-0" />
            <span>Reading Analytics &amp; Performance Telemetry</span>
          </h2>
          <p className="text-xs sm:text-sm opacity-70 mt-1">
            Real-time effective reading velocity, comprehension stability, and daily habit tracking
          </p>
        </div>
        <div className="inline-flex items-center gap-2 text-xs font-semibold px-3.5 py-2 rounded-full backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 self-start sm:self-auto">
          <Clock className="w-4 h-4 text-red-400" />
          <span>Total Active Time: {formatDurationShort(summary.totalActiveDurationMs)}</span>
        </div>
      </div>

      {/* Top KPI Cards (iOS Inset Grouped Style) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Effective WPM vs Target WPM */}
        <div className="rounded-3xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 p-5 flex flex-col justify-between shadow-lg">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider opacity-60">
              Effective Velocity
            </span>
            <Gauge className="w-4 h-4 text-red-500" />
          </div>
          <div className="my-3">
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-extrabold tracking-tight tabular-nums">
                {summary.averageEffectiveWPM}
              </span>
              <span className="text-xs font-semibold uppercase opacity-70">Effective WPM</span>
            </div>
            <p className="text-xs opacity-65 mt-1">
              Target avg: <strong className="font-semibold">{summary.averageTargetWPM} WPM</strong>{' '}
              &bull; Peak: <strong className="font-semibold">{summary.peakWPM} WPM</strong>
            </p>
          </div>
          <div className="text-[11px] opacity-60 border-t border-neutral-800/60 pt-2.5 flex items-center justify-between">
            <span>Accounts for punctuation pauses</span>
            <Zap className="w-3.5 h-3.5 text-amber-400" />
          </div>
        </div>

        {/* Card 2: Comprehension Stability Score */}
        <div className="rounded-3xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 p-5 flex flex-col justify-between shadow-lg">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider opacity-60">
              Comprehension Stability
            </span>
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="my-3">
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-extrabold tracking-tight tabular-nums">
                {summary.comprehensionStabilityScore}%
              </span>
              <span className="text-xs font-medium opacity-70">
                {summary.comprehensionStabilityScore >= 90
                  ? 'Optimal Lock'
                  : summary.comprehensionStabilityScore >= 75
                    ? 'Steady Flow'
                    : 'High Rewind'}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-neutral-800/80 overflow-hidden mt-2.5">
              <div
                className="h-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${summary.comprehensionStabilityScore}%` }}
              />
            </div>
          </div>
          <div className="text-[11px] opacity-60 border-t border-neutral-800/60 pt-2.5">
            Forward vs. rewound word ratio
          </div>
        </div>

        {/* Card 3: Current & Longest Daily Streak */}
        <div className="rounded-3xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 p-5 flex flex-col justify-between shadow-lg">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider opacity-60">
              Reading Streak
            </span>
            <Flame className="w-4 h-4 text-orange-500" />
          </div>
          <div className="my-3">
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-extrabold tracking-tight tabular-nums">
                {summary.currentStreakDays}
              </span>
              <span className="text-xs font-semibold uppercase opacity-70">
                {summary.currentStreakDays === 1 ? 'Day' : 'Days'}
              </span>
            </div>
            <p className="text-xs opacity-65 mt-1">
              Longest historical streak:{' '}
              <strong className="font-semibold">{summary.longestStreakDays} days</strong>
            </p>
          </div>
          <div className="text-[11px] opacity-60 border-t border-neutral-800/60 pt-2.5 flex items-center justify-between">
            <span>Docs completed: {summary.totalDocumentsCompleted}</span>
            <Award className="w-3.5 h-3.5 text-orange-400" />
          </div>
        </div>

        {/* Card 4: Total Words Read & Hours Saved vs 250 WPM */}
        <div className="rounded-3xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 p-5 flex flex-col justify-between shadow-lg">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider opacity-60">
              Volume &amp; Time Saved
            </span>
            <TrendingUp className="w-4 h-4 text-sky-500" />
          </div>
          <div className="my-3">
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-extrabold tracking-tight tabular-nums">
                {summary.totalWordsRead.toLocaleString()}
              </span>
              <span className="text-xs font-semibold uppercase opacity-70">Words</span>
            </div>
            <p className="text-xs opacity-65 mt-1">
              Saved vs 250 WPM:{' '}
              <strong className="font-semibold text-sky-400">
                {Math.max(0, summary.hoursSavedVsBaseline).toFixed(2)} hrs
              </strong>
            </p>
          </div>
          <div className="text-[11px] opacity-60 border-t border-neutral-800/60 pt-2.5">
            Compared to traditional 250 WPM reading
          </div>
        </div>
      </div>

      {/* Knowledge Retention Summary Strip */}
      <div
        className="rounded-3xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 p-5 shadow-lg"
        data-testid="analytics-retention-kpi"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <div className="flex items-center gap-2.5">
            <Brain className="w-5 h-5 text-emerald-400 shrink-0" />
            <div>
              <h3 className="text-base font-bold tracking-tight">Post-Reading Knowledge Retention</h3>
              <p className="text-xs opacity-65">
                Automatically logged recall scores after finishing documents
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold px-3 py-1.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-neutral-800/60 self-start sm:self-auto">
            {summary.totalQuizzesTaken} {summary.totalQuizzesTaken === 1 ? 'Quiz' : 'Quizzes'} Logged
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 p-3.5">
            <div className="text-[11px] uppercase opacity-60 font-semibold">Avg Retention Score</div>
            <div className="text-2xl font-extrabold tracking-tight tabular-nums mt-1 text-emerald-400">
              {summary.totalQuizzesTaken > 0 ? `${summary.averageRetentionScore}%` : '—'}
            </div>
          </div>
          <div className="rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 p-3.5">
            <div className="text-[11px] uppercase opacity-60 font-semibold">Correct Recall</div>
            <div className="text-2xl font-extrabold tracking-tight tabular-nums mt-1">
              {summary.totalQuestionsAnswered > 0
                ? `${summary.totalCorrectAnswers}/${summary.totalQuestionsAnswered}`
                : '0/0'}
            </div>
          </div>
          <div className="rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 p-3.5">
            <div className="text-[11px] uppercase opacity-60 font-semibold">Retention-Verified Speed</div>
            <div className="text-2xl font-extrabold tracking-tight tabular-nums mt-1 text-sky-400">
              {summary.totalQuizzesTaken > 0 ? `${retentionVerifiedAverageWPM} WPM` : '—'}
            </div>
          </div>
          <div className="rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 p-3.5">
            <div className="text-[11px] uppercase opacity-60 font-semibold">Latest Check</div>
            <div className="text-sm font-bold truncate mt-2">
              {sortedQuizResults.length > 0
                ? `${sortedQuizResults[0].scorePercentage}% • ${sortedQuizResults[0].documentTitle}`
                : 'Complete a reading'}
            </div>
          </div>
        </div>
      </div>

      {/* Daily Goal Progress Bar Section */}
      <div className="rounded-3xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 p-5 shadow-lg">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Target className="w-5 h-5 text-red-500" />
            <h3 className="text-base font-bold tracking-tight">Daily Reading Goal Progress</h3>
          </div>
          <span className="text-xs font-semibold px-3 py-1 rounded-full bg-red-500/15 text-red-400 border border-neutral-800/60">
            {summary.dailyGoalCompletionPercentage}% Daily Target Reached
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Words Goal */}
          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="opacity-75 font-medium">Daily Words Target</span>
              <span className="font-mono font-semibold">
                {summary.todayWordsRead.toLocaleString()} /{' '}
                {(settings.dailyGoalWords || 5000).toLocaleString()} words ({wordGoalPct}%)
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-neutral-800/80 overflow-hidden">
              <div
                className="h-full bg-red-500 rounded-full transition-all duration-300"
                style={{ width: `${wordGoalPct}%` }}
              />
            </div>
          </div>

          {/* Active Minutes Goal */}
          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="opacity-75 font-medium">Daily Active Minutes Target</span>
              <span className="font-mono font-semibold">
                {summary.todayActiveMinutes} / {settings.dailyGoalMinutes || 15} mins (
                {minuteGoalPct}%)
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-neutral-800/80 overflow-hidden">
              <div
                className="h-full bg-amber-500 rounded-full transition-all duration-300"
                style={{ width: `${minuteGoalPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Interactive SVG Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Chart 1: Daily Words Read Bar Chart */}
        <div className="rounded-3xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 p-5 flex flex-col justify-between shadow-lg">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base font-bold tracking-tight">Daily Words Read</h3>
              <p className="text-xs opacity-65">
                Words completed per day vs. {settings.dailyGoalWords.toLocaleString()}w goal
              </p>
            </div>
            <div className="flex items-center gap-1 bg-neutral-950/60 p-1 rounded-2xl border border-neutral-800/60 text-xs">
              <button
                type="button"
                onClick={() => setChartDaysRange(7)}
                className={`min-h-[44px] min-w-[44px] px-3 py-1.5 rounded-xl font-semibold transition ${
                  chartDaysRange === 7
                    ? 'bg-red-500 text-white'
                    : 'opacity-70 hover:opacity-100'
                }`}
              >
                7D
              </button>
              <button
                type="button"
                onClick={() => setChartDaysRange(14)}
                className={`min-h-[44px] min-w-[44px] px-3 py-1.5 rounded-xl font-semibold transition ${
                  chartDaysRange === 14
                    ? 'bg-red-500 text-white'
                    : 'opacity-70 hover:opacity-100'
                }`}
              >
                14D
              </button>
            </div>
          </div>

          {/* Pure SVG Bar Chart */}
          <div className="relative w-full h-56">
            <svg
              viewBox="0 0 560 200"
              className="w-full h-full overflow-visible"
              role="img"
              aria-label="Daily Words Read Bar Chart"
            >
              {/* Horizontal Grid Lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                const y = 165 - ratio * 140;
                const val = Math.round(maxDailyWords * ratio);
                return (
                  <g key={idx}>
                    <line
                      x1={42}
                      y1={y}
                      x2={550}
                      y2={y}
                      stroke="currentColor"
                      strokeOpacity={0.1}
                      strokeDasharray={ratio === 0 ? undefined : '3 3'}
                    />
                    <text
                      x={36}
                      y={y + 4}
                      textAnchor="end"
                      fontSize="10"
                      fill="currentColor"
                      opacity={0.55}
                    >
                      {val >= 1000 ? `${(val / 1000).toFixed(1)}k` : val}
                    </text>
                  </g>
                );
              })}

              {/* Goal Reference Line */}
              {settings.dailyGoalWords > 0 && settings.dailyGoalWords <= maxDailyWords && (
                <line
                  x1={42}
                  y1={165 - (settings.dailyGoalWords / maxDailyWords) * 140}
                  x2={550}
                  y2={165 - (settings.dailyGoalWords / maxDailyWords) * 140}
                  stroke="#EF4444"
                  strokeOpacity={0.45}
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                />
              )}

              {/* Bars */}
              {visibleDailySeries.map((day, idx) => {
                const count = Math.max(1, visibleDailySeries.length);
                const plotWidth = 500;
                const slotWidth = plotWidth / count;
                const barWidth = Math.min(28, Math.max(10, slotWidth * 0.62));
                const x = 46 + idx * slotWidth + (slotWidth - barWidth) / 2;
                const rawBarHeight = (day.wordsRead / maxDailyWords) * 140;
                const barHeight = day.wordsRead > 0 ? Math.max(4, rawBarHeight) : 2;
                const y = 165 - barHeight;
                const isHovered = hoveredBarIndex === idx;

                return (
                  <g
                    key={day.date}
                    onMouseEnter={() => setHoveredBarIndex(idx)}
                    onMouseLeave={() => setHoveredBarIndex(null)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={x}
                      y={y}
                      width={barWidth}
                      height={barHeight}
                      rx={4}
                      fill={
                        day.wordsRead >= settings.dailyGoalWords
                          ? '#10B981'
                          : day.wordsRead > 0
                            ? '#EF4444'
                            : 'currentColor'
                      }
                      fillOpacity={day.wordsRead > 0 ? (isHovered ? 1 : 0.85) : 0.15}
                    />
                    {(count <= 7 || idx % 2 === 0 || idx === count - 1) && (
                      <text
                        x={x + barWidth / 2}
                        y={184}
                        textAnchor="middle"
                        fontSize="9.5"
                        fill="currentColor"
                        opacity={isHovered ? 1 : 0.6}
                      >
                        {formatShortDayLabel(day.date)}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>

            {/* Hover Summary Pill */}
            {hoveredBarIndex !== null && visibleDailySeries[hoveredBarIndex] && (
              <div className="absolute top-1 right-2 px-3 py-1.5 rounded-2xl backdrop-blur-md bg-neutral-900/90 border border-neutral-800/60 text-white text-xs shadow-lg pointer-events-none">
                <span className="font-semibold">
                  {formatShortDayLabel(visibleDailySeries[hoveredBarIndex].date)}:
                </span>{' '}
                {visibleDailySeries[hoveredBarIndex].wordsRead.toLocaleString()} words &bull;{' '}
                {visibleDailySeries[hoveredBarIndex].effectiveWPM} WPM &bull;{' '}
                {visibleDailySeries[hoveredBarIndex].activeMinutes}m
              </div>
            )}
          </div>
        </div>

        {/* Chart 2: WPM Speed Progression Line Chart */}
        <div className="rounded-3xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 p-5 flex flex-col justify-between shadow-lg">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold tracking-tight">WPM Speed Progression</h3>
              <p className="text-xs opacity-65">
                Target WPM vs. Real Effective WPM across sessions
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block" />
                Effective WPM
              </span>
              <span className="flex items-center gap-1.5 opacity-75">
                <span className="w-2.5 h-2.5 rounded-full bg-sky-400 inline-block" />
                Target WPM
              </span>
            </div>
          </div>

          <div className="relative w-full h-56">
            {wpmSeries.length === 0 ? (
              <div className="w-full h-full flex flex-col items-center justify-center text-center opacity-60 text-sm border border-dashed border-neutral-800/60 rounded-2xl p-4">
                <Gauge className="w-7 h-7 mb-2 opacity-50" />
                <p>Complete a reading session (at least 10 words &amp; 3s) to chart velocity progression.</p>
              </div>
            ) : (
              <>
                <svg
                  viewBox="0 0 560 200"
                  className="w-full h-full overflow-visible"
                  role="img"
                  aria-label="WPM Speed Progression Line Chart"
                >
                  {(() => {
                    const maxWpm = Math.max(
                      500,
                      ...wpmSeries.map((pt) => Math.max(pt.targetWPM, pt.effectiveWPM))
                    );
                    const minWpm = 0;
                    const range = Math.max(100, maxWpm - minWpm);

                    const getX = (index: number) => {
                      if (wpmSeries.length === 1) return 295;
                      return 50 + (index / (wpmSeries.length - 1)) * 490;
                    };

                    const getY = (wpm: number) => {
                      return 165 - ((wpm - minWpm) / range) * 140;
                    };

                    const targetPoints = wpmSeries
                      .map((pt, i) => `${getX(i)},${getY(pt.targetWPM)}`)
                      .join(' ');
                    const effectivePoints = wpmSeries
                      .map((pt, i) => `${getX(i)},${getY(pt.effectiveWPM)}`)
                      .join(' ');

                    return (
                      <>
                        {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                          const y = 165 - ratio * 140;
                          const val = Math.round(minWpm + range * ratio);
                          return (
                            <g key={idx}>
                              <line
                                x1={42}
                                y1={y}
                                x2={550}
                                y2={y}
                                stroke="currentColor"
                                strokeOpacity={0.1}
                                strokeDasharray={ratio === 0 ? undefined : '3 3'}
                              />
                              <text
                                x={36}
                                y={y + 4}
                                textAnchor="end"
                                fontSize="10"
                                fill="currentColor"
                                opacity={0.55}
                              >
                                {val}
                              </text>
                            </g>
                          );
                        })}

                        {wpmSeries.length > 1 && (
                          <>
                            <polyline
                              fill="none"
                              stroke="#38BDF8"
                              strokeWidth="2"
                              strokeDasharray="4 3"
                              points={targetPoints}
                            />
                            <polyline
                              fill="none"
                              stroke="#EF4444"
                              strokeWidth="2.5"
                              points={effectivePoints}
                            />
                          </>
                        )}

                        {wpmSeries.map((pt, i) => {
                          const cx = getX(i);
                          const cyEff = getY(pt.effectiveWPM);
                          const cyTgt = getY(pt.targetWPM);
                          return (
                            <g
                              key={`${pt.timestamp}_${i}`}
                              onMouseEnter={() => setHoveredLineIndex(i)}
                              onMouseLeave={() => setHoveredLineIndex(null)}
                              className="cursor-pointer"
                            >
                              <circle cx={cx} cy={cyTgt} r={3.5} fill="#38BDF8" />
                              <circle cx={cx} cy={cyEff} r={4.5} fill="#EF4444" />
                              <text
                                x={cx}
                                y={184}
                                textAnchor="middle"
                                fontSize="9.5"
                                fill="currentColor"
                                opacity={0.6}
                              >
                                #{i + 1}
                              </text>
                            </g>
                          );
                        })}
                      </>
                    );
                  })()}
                </svg>

                {hoveredLineIndex !== null && wpmSeries[hoveredLineIndex] && (
                  <div className="absolute top-1 right-2 px-3 py-1.5 rounded-2xl backdrop-blur-md bg-neutral-900/90 border border-neutral-800/60 text-white text-xs shadow-lg pointer-events-none">
                    <span className="font-semibold">{wpmSeries[hoveredLineIndex].label}:</span>{' '}
                    Effective {wpmSeries[hoveredLineIndex].effectiveWPM} WPM vs Target{' '}
                    {wpmSeries[hoveredLineIndex].targetWPM} WPM
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Native iOS Convertible Telemetry Bottom Sheet / Inspector Drawer */}
      <div
        className="backdrop-blur-md bg-neutral-900/80 rounded-t-3xl rounded-b-3xl border-t border border-neutral-800/60 p-5 space-y-5 shadow-xl"
        data-testid="analytics-telemetry-sheet"
      >
        {/* Mandatory iOS Drag Handle Pill */}
        <div className="w-10 h-1 bg-neutral-600 rounded-full mx-auto my-2" />

        {/* Segmented Sheet Selector for Mobile Ergonomics */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-800/60 pb-3">
          <div>
            <h3 className="text-base font-bold tracking-tight">Detailed Telemetry Inspector</h3>
            <p className="text-xs opacity-65">
              Inspect per-document progress, session logs, and retention checks
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-2xl bg-neutral-950/60 border border-neutral-800/60 text-xs">
            <button
              type="button"
              onClick={() => setTelemetrySheetTab('sessions')}
              className={`min-h-[44px] min-w-[44px] px-3 py-1.5 rounded-xl font-semibold transition ${
                telemetrySheetTab === 'sessions'
                  ? 'bg-red-500 text-white'
                  : 'opacity-70 hover:opacity-100'
              }`}
            >
              Sessions ({sessions.length})
            </button>
            <button
              type="button"
              onClick={() => setTelemetrySheetTab('documents')}
              className={`min-h-[44px] min-w-[44px] px-3 py-1.5 rounded-xl font-semibold transition ${
                telemetrySheetTab === 'documents'
                  ? 'bg-red-500 text-white'
                  : 'opacity-70 hover:opacity-100'
              }`}
            >
              Docs ({documentRows.length})
            </button>
            <button
              type="button"
              onClick={() => setTelemetrySheetTab('quizzes')}
              className={`min-h-[44px] min-w-[44px] px-3 py-1.5 rounded-xl font-semibold transition ${
                telemetrySheetTab === 'quizzes'
                  ? 'bg-red-500 text-white'
                  : 'opacity-70 hover:opacity-100'
              }`}
            >
              Quizzes ({sortedQuizResults.length})
            </button>
          </div>
        </div>

        {/* Per-Document Completion Breakdown Table */}
        <div className="rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-red-500" />
              <div>
                <h3 className="text-base font-bold tracking-tight">Per-Document Completion Breakdown</h3>
                <p className="text-xs opacity-65">
                  Progress percentage and estimated time remaining at your current Effective WPM
                </p>
              </div>
            </div>
          </div>

          {documentRows.length === 0 ? (
            <p className="text-sm opacity-60 py-4 text-center">
              No documents in library yet. Upload or select a text to track per-document progress.
            </p>
          ) : (
            <div className="overflow-x-auto overscroll-contain touch-pan-x touch-pan-y">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-neutral-800/60 text-xs uppercase opacity-60">
                    <th className="py-2.5 pr-4">Document</th>
                    <th className="py-2.5 px-4">Words</th>
                    <th className="py-2.5 px-4">Progress</th>
                    <th className="py-2.5 px-4">Est. Remaining</th>
                    <th className="py-2.5 pl-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-800/60">
                  {documentRows.map((row) => (
                    <tr key={row.id} className="hover:bg-white/[0.02] transition">
                      <td className="py-3 pr-4 font-medium">
                        <div className="flex items-center gap-2">
                          {row.completed ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                          ) : (
                            <BookOpen className="w-4 h-4 opacity-50 shrink-0" />
                          )}
                          <span className="truncate max-w-xs">{row.title}</span>
                          <span className="text-[10px] uppercase px-2 py-0.5 rounded-full border border-neutral-800/60 bg-neutral-800/60 opacity-80">
                            {row.sourceType}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs opacity-80">
                        {row.currentWordIndex.toLocaleString()} / {row.totalWords.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 w-48">
                        <div className="flex items-center gap-2">
                          <div className="w-full h-2 rounded-full bg-neutral-800/80 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                row.completed ? 'bg-emerald-500' : 'bg-red-500'
                              }`}
                              style={{ width: `${row.progressPercentage}%` }}
                            />
                          </div>
                          <span className="text-xs font-mono w-10 text-right">
                            {row.progressPercentage}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs opacity-80 font-mono">{row.etaLabel}</td>
                      <td className="py-3 pl-4 text-right">
                        {(onSelectDocument || onResumeDocument) && (
                          <button
                            type="button"
                            onClick={() => handleOpenDoc(row.id)}
                            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-2xl bg-red-500/15 text-red-400 border border-neutral-800/60 hover:bg-red-500 hover:text-white transition"
                          >
                            <Play className="w-3.5 h-3.5" />
                            <span>{row.completed ? 'Review' : 'Resume'}</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Recent Reading Sessions Log */}
        <div className="rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold tracking-tight">Recent Reading Sessions</h3>
              <p className="text-xs opacity-65">
                Verified active reading sessions (accidental micro-sessions &lt;3s or &lt;10 words filtered out)
              </p>
            </div>
            <span className="text-xs opacity-60 font-mono">{sessions.length} total sessions</span>
          </div>

          {recentSessions.length === 0 ? (
            <p className="text-sm opacity-60 py-4 text-center">
              No completed reading sessions recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto overscroll-contain touch-pan-x touch-pan-y">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-neutral-800/60 text-xs uppercase opacity-60">
                    <th className="py-2.5 pr-4">Document / Session</th>
                    <th className="py-2.5 px-4">Words Read</th>
                    <th className="py-2.5 px-4">Active Time</th>
                    <th className="py-2.5 px-4">Effective / Target WPM</th>
                    <th className="py-2.5 px-4 text-right">Retention</th>
                    <th className="py-2.5 pl-4 text-right">Stability Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-800/60">
                  {recentSessions.map((session) => (
                    <tr key={session.sessionId} className="hover:bg-white/[0.02] transition">
                      <td className="py-2.5 pr-4">
                        <button
                          type="button"
                          onClick={() => setInspectedSession(session)}
                          className="min-h-[44px] min-w-[44px] text-left inline-flex items-center gap-2 group"
                        >
                          <div>
                            <div className="font-medium truncate max-w-xs group-hover:text-red-400 transition-colors">
                              {session.documentTitle || `Document ${session.documentId}`}
                            </div>
                            <div className="text-xs opacity-55">
                              {new Date(session.startTime).toLocaleString()}
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 opacity-40 group-hover:opacity-100 shrink-0" />
                        </button>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs">
                        {session.wordsRead.toLocaleString()} words
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs">
                        {formatDurationShort(session.activeDurationMs)}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs">
                        <span className="font-bold text-red-400">{session.effectiveWPM} WPM</span>{' '}
                        <span className="opacity-60">/ {session.averageTargetWPM} target</span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold">
                        {session.retentionScorePercentage !== undefined ? (
                          <span
                            className={`px-2 py-0.5 rounded-full ${
                              session.retentionScorePercentage >= 75
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : session.retentionScorePercentage >= 50
                                  ? 'bg-amber-500/15 text-amber-400'
                                  : 'bg-red-500/15 text-red-400'
                            }`}
                          >
                            {session.retentionScorePercentage}%
                          </span>
                        ) : (
                          <span className="opacity-40">—</span>
                        )}
                      </td>
                      <td className="py-2.5 pl-4 text-right font-mono text-xs font-semibold">
                        <span
                          className={`px-2 py-0.5 rounded-full ${
                            session.comprehensionStabilityScore >= 90
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : session.comprehensionStabilityScore >= 75
                                ? 'bg-amber-500/15 text-amber-400'
                                : 'bg-red-500/15 text-red-400'
                          }`}
                        >
                          {session.comprehensionStabilityScore}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Post-Reading Retention Quiz Log */}
        <div
          className="rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 p-5"
          data-testid="analytics-retention-section"
        >
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Brain className="w-5 h-5 text-emerald-400" />
              <div>
                <h3 className="text-base font-bold tracking-tight">Retention Quiz &amp; Recall History</h3>
                <p className="text-xs opacity-65">
                  Every completed retention check and takeaway note logged automatically
                </p>
              </div>
            </div>
            <span className="text-xs opacity-60 font-mono">
              {sortedQuizResults.length} logged
            </span>
          </div>

          {sortedQuizResults.length === 0 ? (
            <p className="text-sm opacity-60 py-4 text-center">
              No retention quizzes completed yet. Finish a reading or click Quiz on the stage to log recall analytics.
            </p>
          ) : (
            <div className="space-y-3">
              {sortedQuizResults.slice(0, 20).map((quiz) => {
                const isExpanded = expandedQuizId === quiz.quizId;
                return (
                  <div
                    key={quiz.quizId}
                    className="rounded-2xl backdrop-blur-md bg-neutral-900/80 border border-neutral-800/60 p-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-sm tracking-tight truncate">
                          {quiz.documentTitle}
                        </div>
                        <div className="text-xs opacity-60 mt-0.5">
                          {new Date(quiz.timestamp).toLocaleString()} &bull; {quiz.readingWPM} WPM ({quiz.effectiveWPM} eff.) &bull; {formatDurationShort(quiz.durationMs)} quiz time
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-mono font-bold ${
                            quiz.scorePercentage >= 75
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : quiz.scorePercentage >= 50
                                ? 'bg-amber-500/15 text-amber-400'
                                : 'bg-red-500/15 text-red-400'
                          }`}
                        >
                          {quiz.scorePercentage}% ({quiz.correctAnswers}/{quiz.totalQuestions})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedQuizId(isExpanded ? null : quiz.quizId)
                          }
                          className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 text-xs px-3 py-2 rounded-2xl border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 opacity-85 hover:opacity-100 transition"
                        >
                          <span>{isExpanded ? 'Hide Q&A' : 'Review Q&A'}</span>
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {quiz.keyTakeaway && (
                      <div className="mt-2.5 text-xs px-3.5 py-2.5 rounded-xl bg-neutral-950/50 border border-neutral-800/60">
                        <span className="font-semibold opacity-75">Key Takeaway: </span>
                        <span className="italic opacity-90">&ldquo;{quiz.keyTakeaway}&rdquo;</span>
                      </div>
                    )}

                    {isExpanded && quiz.answers.length > 0 && (
                      <div className="mt-3 pt-3 border-t border-neutral-800/60 space-y-2">
                        {quiz.answers.map((ans, idx) => (
                          <div
                            key={`${quiz.quizId}_${ans.questionId}_${idx}`}
                            className="text-xs flex items-start gap-2"
                          >
                            {ans.isCorrect ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                            ) : (
                              <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                            )}
                            <div className="min-w-0">
                              <div className="font-medium opacity-90">{ans.prompt}</div>
                              <div className="opacity-70 mt-0.5">
                                Your answer: <strong>{ans.selectedAnswer}</strong>
                                {!ans.isCorrect && (
                                  <>
                                    {' '}&bull; Correct: <strong className="text-emerald-400">{ans.correctAnswer}</strong>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Native iOS Modal Slide-Up Sheet when inspecting an individual session */}
      {inspectedSession && (
        <div
          className="fixed inset-0 z-50 flex flex-col justify-end bg-black/60 backdrop-blur-sm"
          onClick={() => setInspectedSession(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Session Telemetry Inspector Sheet"
        >
          <div
            className="w-full max-w-lg mx-auto backdrop-blur-md bg-neutral-900/80 rounded-t-3xl border-t border-neutral-800/60 p-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-neutral-600 rounded-full mx-auto my-2" />
            <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3">
              <div>
                <span className="text-[11px] uppercase tracking-wider font-semibold text-red-400">
                  Telemetry Detail Sheet
                </span>
                <h3 className="text-base font-bold tracking-tight">
                  {inspectedSession.documentTitle || `Document ${inspectedSession.documentId}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectedSession(null)}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full border border-neutral-800/60 bg-neutral-800/60"
                aria-label="Close session inspector"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-2xl border border-neutral-800/60 bg-neutral-950/60">
                <div className="opacity-60">Effective WPM</div>
                <div className="text-lg font-bold font-mono mt-0.5 text-red-400">
                  {inspectedSession.effectiveWPM} WPM
                </div>
              </div>
              <div className="p-3.5 rounded-2xl border border-neutral-800/60 bg-neutral-950/60">
                <div className="opacity-60">Target / Peak WPM</div>
                <div className="text-lg font-bold font-mono mt-0.5">
                  {inspectedSession.averageTargetWPM} / {inspectedSession.peakWPM}
                </div>
              </div>
              <div className="p-3.5 rounded-2xl border border-neutral-800/60 bg-neutral-950/60">
                <div className="opacity-60">Forward / Rewound</div>
                <div className="text-base font-bold font-mono mt-0.5">
                  {inspectedSession.forwardWords} / {inspectedSession.rewoundWords}w
                </div>
              </div>
              <div className="p-3.5 rounded-2xl border border-neutral-800/60 bg-neutral-950/60">
                <div className="opacity-60">Comprehension Lock</div>
                <div className="text-base font-bold font-mono mt-0.5 text-emerald-400">
                  {inspectedSession.comprehensionStabilityScore}%
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AnalyticsDashboard;
