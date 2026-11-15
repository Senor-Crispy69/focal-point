import {
  AnalyticsSummary,
  PlaybackState,
  ReadingProgress,
  ReadingSessionLog,
  RetentionQuizResult,
  RSVPSettings,
} from '../types/rsvp';

export interface SessionTracker {
  readonly sessionId: string;
  readonly documentId: string;
  readonly documentTitle?: string;
  readonly startTime: number;
  setPlaybackState: (state: PlaybackState, nowMs?: number) => void;
  onStateChange: (state: PlaybackState, nowMs?: number) => void;
  startPlaying: (nowMs?: number) => void;
  pausePlaying: (nowMs?: number) => void;
  addActiveDuration: (deltaMs: number) => void;
  recordWordAdvance: (count: number, currentTargetWpm: number, deltaMs?: number) => void;
  recordSeek: (fromIndex: number, toIndex: number) => void;
  getSnapshot: (nowMs?: number) => ReadingSessionLog;
  finalizeSession: (nowMs?: number) => ReadingSessionLog | null;
}

export function calculateEffectiveWPM(wordsRead: number, activeDurationMs: number): number {
  if (wordsRead <= 0 || activeDurationMs <= 0) {
    return 0;
  }
  const minutes = activeDurationMs / 60000;
  return Math.round(wordsRead / minutes);
}

export function calculateComprehensionStabilityScore(
  forwardWords: number,
  rewoundWords: number
): number {
  const safeForward = Math.max(0, forwardWords);
  const safeRewound = Math.max(0, rewoundWords);
  return Math.round(
    Math.max(0, Math.min(100, (safeForward / Math.max(1, safeForward + safeRewound)) * 100))
  );
}

export function calculateHoursSavedVsBaseline(
  totalWordsRead: number,
  totalActiveDurationMs: number,
  baselineWpm = 250
): number {
  if (totalWordsRead <= 0) {
    return 0;
  }
  const safeBaseline = Math.max(1, baselineWpm);
  return (totalWordsRead / safeBaseline - totalActiveDurationMs / 60000) / 60;
}

export function createSessionTracker(
  documentId: string,
  initialWpm: number,
  documentTitle?: string
): SessionTracker {
  const sessionId = `session_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  const startTime = Date.now();

  let activeDurationMs = 0;
  let playbackState: PlaybackState = 'IDLE';
  let playSegmentStartMs: number | null = null;

  let wordsRead = 0;
  let forwardWords = 0;
  let rewoundWords = 0;

  const clampedInitialWpm = Math.max(50, Math.min(2000, initialWpm || 350));
  let peakWPM = clampedInitialWpm;
  let weightedTargetWpmSum = 0;
  let weightedTargetWpmCount = 0;
  let lastTargetWpm = clampedInitialWpm;

  const flushPlayingSegment = (nowMs: number) => {
    if (playbackState === 'PLAYING' && playSegmentStartMs !== null) {
      const elapsed = Math.max(0, nowMs - playSegmentStartMs);
      activeDurationMs += elapsed;
      playSegmentStartMs = nowMs;
    }
  };

  const setPlaybackState = (nextState: PlaybackState, nowMs: number = Date.now()): void => {
    if (playbackState === 'PLAYING' && playSegmentStartMs !== null) {
      const elapsed = Math.max(0, nowMs - playSegmentStartMs);
      activeDurationMs += elapsed;
      playSegmentStartMs = null;
    }

    if (nextState === 'PLAYING') {
      playSegmentStartMs = nowMs;
    } else {
      playSegmentStartMs = null;
    }

    playbackState = nextState;
  };

  const startPlaying = (nowMs: number = Date.now()): void => {
    setPlaybackState('PLAYING', nowMs);
  };

  const pausePlaying = (nowMs: number = Date.now()): void => {
    setPlaybackState('PAUSED', nowMs);
  };

  const addActiveDuration = (deltaMs: number): void => {
    if (Number.isFinite(deltaMs) && deltaMs > 0) {
      activeDurationMs += deltaMs;
    }
  };

  const recordWordAdvance = (
    count: number,
    currentTargetWpm: number,
    deltaMs?: number
  ): void => {
    const validCount = Math.max(0, Math.floor(count));
    const clampedWpm = Math.max(50, Math.min(2000, currentTargetWpm || lastTargetWpm));
    lastTargetWpm = clampedWpm;

    if (clampedWpm > peakWPM) {
      peakWPM = clampedWpm;
    }

    if (validCount > 0) {
      wordsRead += validCount;
      forwardWords += validCount;
      weightedTargetWpmSum += clampedWpm * validCount;
      weightedTargetWpmCount += validCount;
    } else {
      weightedTargetWpmSum += clampedWpm;
      weightedTargetWpmCount += 1;
    }

    if (deltaMs !== undefined && Number.isFinite(deltaMs) && deltaMs > 0) {
      activeDurationMs += deltaMs;
    }
  };

  const recordSeek = (fromIndex: number, toIndex: number): void => {
    if (Number.isFinite(fromIndex) && Number.isFinite(toIndex) && toIndex < fromIndex) {
      rewoundWords += Math.floor(fromIndex - toIndex);
    }
  };

  const getSnapshot = (nowMs: number = Date.now()): ReadingSessionLog => {
    const ongoingSegmentMs =
      playbackState === 'PLAYING' && playSegmentStartMs !== null
        ? Math.max(0, nowMs - playSegmentStartMs)
        : 0;
    const currentActiveDurationMs = Math.round(activeDurationMs + ongoingSegmentMs);

    const averageTargetWPM =
      weightedTargetWpmCount > 0
        ? Math.round(weightedTargetWpmSum / weightedTargetWpmCount)
        : lastTargetWpm;

    const effectiveWPM = calculateEffectiveWPM(wordsRead, currentActiveDurationMs);
    const comprehensionStabilityScore = calculateComprehensionStabilityScore(
      forwardWords,
      rewoundWords
    );

    return {
      sessionId,
      documentId,
      documentTitle,
      startTime,
      endTime: Math.max(startTime, nowMs),
      activeDurationMs: currentActiveDurationMs,
      wordsRead,
      forwardWords,
      rewoundWords,
      averageTargetWPM,
      effectiveWPM,
      peakWPM: Math.round(peakWPM),
      comprehensionStabilityScore,
    };
  };

  const finalizeSession = (nowMs: number = Date.now()): ReadingSessionLog | null => {
    flushPlayingSegment(nowMs);
    setPlaybackState('IDLE', nowMs);

    const snapshot = getSnapshot(nowMs);
    if (snapshot.activeDurationMs < 3000 || snapshot.wordsRead < 10) {
      return null;
    }
    return snapshot;
  };

  return {
    sessionId,
    documentId,
    documentTitle,
    startTime,
    setPlaybackState,
    onStateChange: setPlaybackState,
    startPlaying,
    pausePlaying,
    addActiveDuration,
    recordWordAdvance,
    recordSeek,
    getSnapshot,
    finalizeSession,
  };
}

function toLocalDateKey(timestamp: number): string {
  const d = new Date(timestamp);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseLocalDateKeyToDayNumber(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  return Math.floor(Date.UTC(y, (m || 1) - 1, d || 1) / 86400000);
}

function computeStreaks(
  activeDateKeys: string[],
  todayDateKey: string
): { currentStreakDays: number; longestStreakDays: number } {
  if (activeDateKeys.length === 0) {
    return { currentStreakDays: 0, longestStreakDays: 0 };
  }

  const uniqueDayNums = Array.from(
    new Set(activeDateKeys.map(parseLocalDateKeyToDayNumber))
  ).sort((a, b) => a - b);

  let longestStreak = 1;
  let runningStreak = 1;

  for (let i = 1; i < uniqueDayNums.length; i++) {
    if (uniqueDayNums[i] - uniqueDayNums[i - 1] === 1) {
      runningStreak += 1;
      if (runningStreak > longestStreak) {
        longestStreak = runningStreak;
      }
    } else {
      runningStreak = 1;
    }
  }

  const todayDayNum = parseLocalDateKeyToDayNumber(todayDateKey);
  const lastActiveDayNum = uniqueDayNums[uniqueDayNums.length - 1];

  if (todayDayNum - lastActiveDayNum > 1) {
    return { currentStreakDays: 0, longestStreakDays: longestStreak };
  }

  let currentStreak = 1;
  for (let i = uniqueDayNums.length - 1; i > 0; i--) {
    if (uniqueDayNums[i] - uniqueDayNums[i - 1] === 1) {
      currentStreak += 1;
    } else {
      break;
    }
  }

  return { currentStreakDays: currentStreak, longestStreakDays: longestStreak };
}

export function computeAnalyticsSummary(
  sessions: ReadingSessionLog[],
  progressMap: Record<string, ReadingProgress>,
  settings: RSVPSettings,
  referenceNowMs: number = Date.now(),
  quizResults: RetentionQuizResult[] = []
): AnalyticsSummary {
  const validSessions = Array.isArray(sessions) ? sessions : [];
  const sortedSessions = [...validSessions].sort((a, b) => a.startTime - b.startTime);

  const totalWordsRead = sortedSessions.reduce((sum, s) => sum + Math.max(0, s.wordsRead), 0);
  const totalActiveDurationMs = sortedSessions.reduce(
    (sum, s) => sum + Math.max(0, s.activeDurationMs),
    0
  );

  const totalDocumentsCompleted = Object.values(progressMap || {}).filter(
    (p) => p && (p.completedStatus === true || p.progressPercentage >= 100)
  ).length;

  const hoursSavedVsBaseline = calculateHoursSavedVsBaseline(
    totalWordsRead,
    totalActiveDurationMs,
    250
  );

  const averageEffectiveWPM =
    totalActiveDurationMs > 0
      ? calculateEffectiveWPM(totalWordsRead, totalActiveDurationMs)
      : sortedSessions.length > 0
        ? Math.round(
            sortedSessions.reduce((sum, s) => sum + s.effectiveWPM, 0) / sortedSessions.length
          )
        : 0;

  const averageTargetWPM =
    sortedSessions.length === 0
      ? 0
      : totalWordsRead > 0
        ? Math.round(
            sortedSessions.reduce((sum, s) => sum + s.averageTargetWPM * s.wordsRead, 0) /
              totalWordsRead
          )
        : Math.round(
            sortedSessions.reduce((sum, s) => sum + s.averageTargetWPM, 0) /
              sortedSessions.length
          );

  const peakWPM =
    sortedSessions.length > 0
      ? Math.max(0, ...sortedSessions.map((s) => Math.round(s.peakWPM || 0)))
      : 0;

  const totalForwardWords = sortedSessions.reduce(
    (sum, s) => sum + Math.max(0, s.forwardWords),
    0
  );
  const totalRewoundWords = sortedSessions.reduce(
    (sum, s) => sum + Math.max(0, s.rewoundWords),
    0
  );

  const comprehensionStabilityScore =
    totalForwardWords + totalRewoundWords > 0
      ? calculateComprehensionStabilityScore(totalForwardWords, totalRewoundWords)
      : sortedSessions.length > 0
        ? Math.round(
            sortedSessions.reduce((sum, s) => sum + s.comprehensionStabilityScore, 0) /
              sortedSessions.length
          )
        : 100;

  const todayKey = toLocalDateKey(referenceNowMs);
  const activeDateKeys = sortedSessions
    .filter((s) => s.wordsRead > 0)
    .map((s) => toLocalDateKey(s.startTime || s.endTime));

  const { currentStreakDays, longestStreakDays } = computeStreaks(activeDateKeys, todayKey);

  // Build daily aggregation map
  const dailyBucketMap = new Map<
    string,
    { wordsRead: number; activeDurationMs: number }
  >();

  for (const session of sortedSessions) {
    const key = toLocalDateKey(session.startTime || session.endTime);
    const existing = dailyBucketMap.get(key) || { wordsRead: 0, activeDurationMs: 0 };
    existing.wordsRead += Math.max(0, session.wordsRead);
    existing.activeDurationMs += Math.max(0, session.activeDurationMs);
    dailyBucketMap.set(key, existing);
  }

  const todayBucket = dailyBucketMap.get(todayKey) || { wordsRead: 0, activeDurationMs: 0 };
  const todayWordsRead = todayBucket.wordsRead;
  const todayActiveMinutes = Number((todayBucket.activeDurationMs / 60000).toFixed(1));

  const goalWords = Math.max(1, settings?.dailyGoalWords || 5000);
  const goalMinutes = Math.max(1, settings?.dailyGoalMinutes || 15);
  const wordsGoalPct = (todayWordsRead / goalWords) * 100;
  const minutesGoalPct = (todayActiveMinutes / goalMinutes) * 100;
  const dailyGoalCompletionPercentage = Math.min(
    100,
    Math.round(Math.max(wordsGoalPct, minutesGoalPct))
  );

  // 14-day daily series (chronological ending today)
  const dailySeries: {
    date: string;
    wordsRead: number;
    effectiveWPM: number;
    activeMinutes: number;
  }[] = [];

  const refDate = new Date(referenceNowMs);
  for (let offset = 13; offset >= 0; offset--) {
    const d = new Date(
      refDate.getFullYear(),
      refDate.getMonth(),
      refDate.getDate() - offset
    );
    const key = toLocalDateKey(d.getTime());
    const bucket = dailyBucketMap.get(key) || { wordsRead: 0, activeDurationMs: 0 };
    dailySeries.push({
      date: key,
      wordsRead: bucket.wordsRead,
      effectiveWPM: calculateEffectiveWPM(bucket.wordsRead, bucket.activeDurationMs),
      activeMinutes: Number((bucket.activeDurationMs / 60000).toFixed(1)),
    });
  }

  const wpmProgressionSeries = sortedSessions.map((s, idx) => {
    const shortDate = new Date(s.startTime).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });
    return {
      timestamp: s.startTime,
      label: s.documentTitle ? `${s.documentTitle} (#${idx + 1})` : `Session #${idx + 1} (${shortDate})`,
      targetWPM: Math.round(s.averageTargetWPM),
      effectiveWPM: Math.round(s.effectiveWPM),
    };
  });

  const validQuizzes = Array.isArray(quizResults) ? quizResults : [];
  const sortedQuizzes = [...validQuizzes].sort((a, b) => a.timestamp - b.timestamp);
  const totalQuizzesTaken = sortedQuizzes.length;
  const totalQuestionsAnswered = sortedQuizzes.reduce(
    (sum, q) => sum + Math.max(0, q.totalQuestions || 0),
    0
  );
  const totalCorrectAnswers = sortedQuizzes.reduce(
    (sum, q) => sum + Math.max(0, q.correctAnswers || 0),
    0
  );
  const averageRetentionScore =
    totalQuestionsAnswered > 0
      ? Math.round((totalCorrectAnswers / totalQuestionsAnswered) * 100)
      : totalQuizzesTaken > 0
        ? Math.round(
            sortedQuizzes.reduce((sum, q) => sum + (q.scorePercentage || 0), 0) /
              totalQuizzesTaken
          )
        : 0;
  const retentionByWpmSeries = sortedQuizzes.map((q, idx) => ({
    timestamp: q.timestamp,
    label: q.documentTitle ? `${q.documentTitle} (#${idx + 1})` : `Quiz #${idx + 1}`,
    wpm: Math.round(q.effectiveWPM || q.readingWPM || 0),
    scorePercentage: Math.round(q.scorePercentage || 0),
  }));

  return {
    totalWordsRead,
    totalActiveDurationMs,
    totalDocumentsCompleted,
    hoursSavedVsBaseline,
    averageEffectiveWPM,
    averageTargetWPM,
    peakWPM,
    comprehensionStabilityScore,
    currentStreakDays,
    longestStreakDays,
    todayWordsRead,
    todayActiveMinutes,
    dailyGoalCompletionPercentage,
    dailySeries,
    wpmProgressionSeries,
    totalQuizzesTaken,
    averageRetentionScore,
    totalQuestionsAnswered,
    totalCorrectAnswers,
    retentionByWpmSeries,
  };
}
