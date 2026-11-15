import React, { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BookOpen,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Flame,
  Gauge,
  Play,
  ShieldCheck,
  Target,
  TrendingUp,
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
      className="w-full max-w-6xl mx-auto px-4 py-6 space-y-6"
      data-testid="analytics-dashboard"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-current/10 pb-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight flex items-center gap-2.5">
            <Activity className="w-6 h-6 text-red-500" />
            <span>Reading Analytics &amp; Performance Telemetry</span>
          </h2>
          <p className="text-sm opacity-70 mt-0.5">
            Real-time effective reading velocity, comprehension stability, and daily habit tracking
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs font-medium px-3 py-1.5 rounded-full bg-current/5 border border-current/10 self-start sm:self-auto">
          <Clock className="w-3.5 h-3.5 opacity-75" />
          <span>Total Active Time: {formatDurationShort(summary.totalActiveDurationMs)}</span>
        </div>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Effective WPM vs Target WPM */}
        <div className="rounded-xl border border-current/10 bg-current/[0.03] p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider opacity-60">
              Effective Velocity
            </span>
            <Gauge className="w-4 h-4 text-red-500" />
          </div>
          <div className="my-3">
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-extrabold tabular-nums">
                {summary.averageEffectiveWPM}
              </span>
              <span className="text-xs font-semibold uppercase opacity-70">Effective WPM</span>
            </div>
            <p className="text-xs opacity-65 mt-1">
              Target avg: <strong className="font-semibold">{summary.averageTargetWPM} WPM</strong>{' '}
              &bull; Peak: <strong className="font-semibold">{summary.peakWPM} WPM</strong>
            </p>
          </div>
          <div className="text-[11px] opacity-60 border-t border-current/10 pt-2 flex items-center justify-between">
            <span>Accounts for punctuation pauses</span>
            <Zap className="w-3.5 h-3.5 text-amber-400" />
          </div>
        </div>

        {/* Card 2: Comprehension Stability Score */}
        <div className="rounded-xl border border-current/10 bg-current/[0.03] p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider opacity-60">
              Comprehension Stability
            </span>
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="my-3">
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-extrabold tabular-nums">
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
            <div className="w-full h-1.5 rounded-full bg-current/10 overflow-hidden mt-2">
              <div
                className="h-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${summary.comprehensionStabilityScore}%` }}
              />
            </div>
          </div>
          <div className="text-[11px] opacity-60 border-t border-current/10 pt-2">
            Forward vs. rewound word ratio
          </div>
        </div>

        {/* Card 3: Current & Longest Daily Streak */}
        <div className="rounded-xl border border-current/10 bg-current/[0.03] p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider opacity-60">
              Reading Streak
            </span>
            <Flame className="w-4 h-4 text-orange-500" />
          </div>
          <div className="my-3">
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-extrabold tabular-nums">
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
          <div className="text-[11px] opacity-60 border-t border-current/10 pt-2 flex items-center justify-between">
            <span>Docs completed: {summary.totalDocumentsCompleted}</span>
            <Award className="w-3.5 h-3.5 text-orange-400" />
          </div>
        </div>

        {/* Card 4: Total Words Read & Hours Saved vs 250 WPM */}
        <div className="rounded-xl border border-current/10 bg-current/[0.03] p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider opacity-60">
              Volume &amp; Time Saved
            </span>
            <TrendingUp className="w-4 h-4 text-sky-500" />
          </div>
          <div className="my-3">
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-extrabold tabular-nums">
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
          <div className="text-[11px] opacity-60 border-t border-current/10 pt-2">
            Compared to traditional 250 WPM reading
          </div>
        </div>
      </div>

      {/* Knowledge Retention Summary Strip */}
      <div
        className="rounded-xl border border-current/10 bg-current/[0.03] p-5"
        data-testid="analytics-retention-kpi"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Brain className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="text-base font-bold">Post-Reading Knowledge Retention</h3>
              <p className="text-xs opacity-65">
                Automatically logged recall scores after finishing documents
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-emerald-500/15 text-emerald-400 self-start sm:self-auto">
            {summary.totalQuizzesTaken} {summary.totalQuizzesTaken === 1 ? 'Quiz' : 'Quizzes'} Logged
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-lg border border-current/10 bg-current/[0.02] p-3">
            <div className="text-[11px] uppercase opacity-60 font-semibold">Avg Retention Score</div>
            <div className="text-2xl font-extrabold tabular-nums mt-1 text-emerald-400">
              {summary.totalQuizzesTaken > 0 ? `${summary.averageRetentionScore}%` : '—'}
            </div>
          </div>
          <div className="rounded-lg border border-current/10 bg-current/[0.02] p-3">
            <div className="text-[11px] uppercase opacity-60 font-semibold">Correct Recall</div>
            <div className="text-2xl font-extrabold tabular-nums mt-1">
              {summary.totalQuestionsAnswered > 0
                ? `${summary.totalCorrectAnswers}/${summary.totalQuestionsAnswered}`
                : '0/0'}
            </div>
          </div>
          <div className="rounded-lg border border-current/10 bg-current/[0.02] p-3">
            <div className="text-[11px] uppercase opacity-60 font-semibold">Retention-Verified Speed</div>
            <div className="text-2xl font-extrabold tabular-nums mt-1 text-sky-400">
              {summary.totalQuizzesTaken > 0 ? `${retentionVerifiedAverageWPM} WPM` : '—'}
            </div>
          </div>
          <div className="rounded-lg border border-current/10 bg-current/[0.02] p-3">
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
      <div className="rounded-xl border border-current/10 bg-current/[0.03] p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Target className="w-5 h-5 text-red-500" />
            <h3 className="text-base font-bold">Daily Reading Goal Progress</h3>
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-red-500/15 text-red-400">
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
            <div className="w-full h-2.5 rounded-full bg-current/10 overflow-hidden">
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
            <div className="w-full h-2.5 rounded-full bg-current/10 overflow-hidden">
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
        <div className="rounded-xl border border-current/10 bg-current/[0.03] p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold">Daily Words Read</h3>
              <p className="text-xs opacity-65">
                Words completed per day vs. {settings.dailyGoalWords.toLocaleString()}w goal
              </p>
            </div>
            <div className="flex items-center gap-1 bg-current/5 p-1 rounded-lg border border-current/10 text-xs">
              <button
                type="button"
                onClick={() => setChartDaysRange(7)}
                className={`px-2.5 py-1 rounded-md font-medium transition ${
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
                className={`px-2.5 py-1 rounded-md font-medium transition ${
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
              <div className="absolute top-1 right-2 px-3 py-1.5 rounded-lg bg-black/85 text-white text-xs shadow-lg pointer-events-none">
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
        <div className="rounded-xl border border-current/10 bg-current/[0.03] p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold">WPM Speed Progression</h3>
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
              <div className="w-full h-full flex flex-col items-center justify-center text-center opacity-60 text-sm border border-dashed border-current/15 rounded-lg p-4">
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
                  <div className="absolute top-1 right-2 px-3 py-1.5 rounded-lg bg-black/85 text-white text-xs shadow-lg pointer-events-none">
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

      {/* Per-Document Completion Breakdown Table */}
      <div className="rounded-xl border border-current/10 bg-current/[0.03] p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-red-500" />
            <div>
              <h3 className="text-base font-bold">Per-Document Completion Breakdown</h3>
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
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-current/10 text-xs uppercase opacity-60">
                  <th className="py-2.5 pr-4">Document</th>
                  <th className="py-2.5 px-4">Words</th>
                  <th className="py-2.5 px-4">Progress</th>
                  <th className="py-2.5 px-4">Est. Remaining</th>
                  <th className="py-2.5 pl-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-current/10">
                {documentRows.map((row) => (
                  <tr key={row.id} className="hover:bg-current/[0.02] transition">
                    <td className="py-3 pr-4 font-medium">
                      <div className="flex items-center gap-2">
                        {row.completed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                        ) : (
                          <BookOpen className="w-4 h-4 opacity-50 shrink-0" />
                        )}
                        <span className="truncate max-w-xs">{row.title}</span>
                        <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-current/10 opacity-70">
                          {row.sourceType}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs opacity-80">
                      {row.currentWordIndex.toLocaleString()} / {row.totalWords.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 w-48">
                      <div className="flex items-center gap-2">
                        <div className="w-full h-2 rounded-full bg-current/10 overflow-hidden">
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
                          className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-md bg-red-500/15 text-red-400 hover:bg-red-500 hover:text-white transition"
                        >
                          <Play className="w-3 h-3" />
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
      <div className="rounded-xl border border-current/10 bg-current/[0.03] p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-base font-bold">Recent Reading Sessions</h3>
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
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-current/10 text-xs uppercase opacity-60">
                  <th className="py-2.5 pr-4">Document / Session</th>
                  <th className="py-2.5 px-4">Words Read</th>
                  <th className="py-2.5 px-4">Active Time</th>
                  <th className="py-2.5 px-4">Effective / Target WPM</th>
                  <th className="py-2.5 px-4 text-right">Retention</th>
                  <th className="py-2.5 pl-4 text-right">Stability Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-current/10">
                {recentSessions.map((session) => (
                  <tr key={session.sessionId} className="hover:bg-current/[0.02] transition">
                    <td className="py-2.5 pr-4">
                      <div className="font-medium truncate max-w-xs">
                        {session.documentTitle || `Document ${session.documentId}`}
                      </div>
                      <div className="text-xs opacity-55">
                        {new Date(session.startTime).toLocaleString()}
                      </div>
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
        className="rounded-xl border border-current/10 bg-current/[0.03] p-5"
        data-testid="analytics-retention-section"
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Brain className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="text-base font-bold">Retention Quiz &amp; Recall History</h3>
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
                  className="rounded-lg border border-current/10 bg-current/[0.02] p-3.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm truncate">
                        {quiz.documentTitle}
                      </div>
                      <div className="text-xs opacity-60 mt-0.5">
                        {new Date(quiz.timestamp).toLocaleString()} &bull; {quiz.readingWPM} WPM ({quiz.effectiveWPM} eff.) &bull; {formatDurationShort(quiz.durationMs)} quiz time
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-mono font-bold ${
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
                        className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded border border-current/15 opacity-75 hover:opacity-100"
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
                    <div className="mt-2 text-xs px-3 py-2 rounded bg-current/[0.03] border border-current/10">
                      <span className="font-semibold opacity-75">Key Takeaway: </span>
                      <span className="italic opacity-90">&ldquo;{quiz.keyTakeaway}&rdquo;</span>
                    </div>
                  )}

                  {isExpanded && quiz.answers.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-current/10 space-y-2">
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
  );
};

export default AnalyticsDashboard;
