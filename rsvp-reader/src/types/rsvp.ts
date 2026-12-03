export type ThemeId = 'oled-dark' | 'soft-dark' | 'sepia' | 'high-contrast-light';
export type ReticleStyle =
  | 'crosshair'
  | 'ticks'
  | 'minimal-dot'
  | 'brackets'
  | 'tunnel'
  | 'laser-line'
  | 'horizon'
  | 'corner-frame'
  | 'none';
export type FontFamily = 'Inter' | 'JetBrains Mono' | 'Atkinson Hyperlegible' | 'OpenDyslexic';
export type PunctuationType = 'none' | 'comma' | 'semicolon' | 'sentence-end' | 'paragraph-break';
export type HeadingAsteriskPlacement = 'prefix' | 'suffix' | 'both';
export type PlaybackState = 'IDLE' | 'PLAYING' | 'PAUSED' | 'SCRUBBING' | 'FINISHED';
export type IngestionState = 'IDLE' | 'PARSING' | 'READY' | 'ERROR';
export type DocumentSourceType = 'pdf' | 'epub' | 'txt' | 'md' | 'paste' | 'sample';

export interface RSVPToken {
  index: number;
  raw: string;
  cleanWord: string;
  cleanLength: number;
  leftPrefix: string;
  orpChar: string;
  rightSuffix: string;
  orpIndex: number;
  bionicPrefix: string;
  bionicSuffix: string;
  punctuationType: PunctuationType;
  isNumeric: boolean;
  delayMultiplier: number;
  hasAsterisk?: boolean;
  hasExtraPeriodComma?: boolean;
  isSentenceStart: boolean;
  isSentenceEnd: boolean;
  isParagraphStart: boolean;
  isParagraphEnd: boolean;
  sentenceIndex: number;
  paragraphIndex: number;
}

export interface ChapterBoundary {
  title: string;
  startWordIndex: number;
  charOffset?: number;
}

export interface IngestedDocument {
  id: string;
  title: string;
  sourceType: DocumentSourceType;
  rawText: string;
  wordCount: number;
  createdAt: number;
  lastReadTimestamp?: number;
  chapterMap: ChapterBoundary[];
  storageBytes?: number;
  storedInCloud?: boolean;
}

export interface TokenizedPayload {
  documentId: string;
  tokens: RSVPToken[];
  sentenceStartIndices: number[];
  paragraphStartIndices: number[];
  totalWords: number;
}

export interface DisplayChunk {
  tokens: RSVPToken[];
  startIndex: number;
  endIndex: number;
  combinedRaw: string;
  leftPrefix: string;
  orpChar: string;
  rightSuffix: string;
  delayMultiplier: number;
}

export interface ReadingProgress {
  documentId: string;
  currentWordIndex: number;
  totalWords: number;
  progressPercentage: number;
  lastReadTimestamp: number;
  completedStatus: boolean;
}

export interface Bookmark {
  id: string;
  documentId: string;
  wordIndex: number;
  contextSnippet: string;
  note?: string;
  createdAt: number;
}

export interface RSVPSettings {
  defaultWPM: number;
  wpmStepSize: number;
  rampUpEnabled: boolean;
  rampUpWords: number;
  punctuationDelayMultiplier: number;
  longWordDelayEnabled: boolean;
  fontFamily: FontFamily;
  fontSizePx: number;
  fontWeight: 400 | 500 | 600;
  orpHighlightEnabled: boolean;
  orpAccentColor: string;
  reticleGuideStyle: ReticleStyle;
  bionicModeEnabled: boolean;
  chunkSize: 1 | 2 | 3;
  activeTheme: ThemeId;
  autoHideControls: boolean;
  showProgressBar: boolean;
  showTelemetryHUD: boolean;
  dailyGoalWords: number;
  dailyGoalMinutes: number;
  useConversionSymbols: boolean;
  asteriskSlowdownEnabled: boolean;
  asteriskDelayMultiplier: number;
  commaSlowdownEnabled: boolean;
  commaDelayMultiplier: number;
  autoConvertOnIngest: boolean;
  longSentenceWordThreshold: number;
  headingAsteriskPlacement: HeadingAsteriskPlacement;
  centerVerticalLineEnabled: boolean;
  centerHorizontalLineEnabled: boolean;
  focalBoundingBoxEnabled: boolean;
  peripheralVignetteEnabled: boolean;
  ghostContextWordsEnabled: boolean;
  rhythmPulseEnabled: boolean;
  guideOpacity: number;
  autoPromptQuizOnFinish: boolean;
  quizQuestionCount: number;
}

export type RetentionQuestionType = 'key-concept' | 'fact-recall' | 'structure-synthesis';

export interface RetentionQuestion {
  id: string;
  type: RetentionQuestionType;
  prompt: string;
  contextExcerpt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface RetentionQuizAnswer {
  questionId: string;
  prompt: string;
  selectedOptionIndex: number;
  correctOptionIndex: number;
  selectedAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
}

export interface RetentionQuizResult {
  quizId: string;
  documentId: string;
  documentTitle: string;
  sessionId?: string;
  timestamp: number;
  readingWPM: number;
  effectiveWPM: number;
  totalQuestions: number;
  correctAnswers: number;
  scorePercentage: number;
  durationMs: number;
  keyTakeaway?: string;
  answers: RetentionQuizAnswer[];
}

export type {
  AssessmentMetadata,
  AssessmentQuestion,
  AssessmentRequest,
  AssessmentValidationResult,
  CognitiveAssessmentPayload,
  CognitiveBatteryMode,
  CognitiveTier,
  OptionKey,
  QuestionFeedbackEvaluation,
} from '../quiz/assessmentTypes';

export interface ReadingPreset {
  id: string;
  name: string;
  description: string;
  settings: Partial<RSVPSettings>;
}

export interface ReadingSessionLog {
  sessionId: string;
  documentId: string;
  documentTitle?: string;
  startTime: number;
  endTime: number;
  activeDurationMs: number;
  wordsRead: number;
  forwardWords: number;
  rewoundWords: number;
  averageTargetWPM: number;
  effectiveWPM: number;
  peakWPM: number;
  comprehensionStabilityScore: number;
  retentionScorePercentage?: number;
  quizId?: string;
}

export interface AnalyticsSummary {
  totalWordsRead: number;
  totalActiveDurationMs: number;
  totalDocumentsCompleted: number;
  hoursSavedVsBaseline: number;
  averageEffectiveWPM: number;
  averageTargetWPM: number;
  peakWPM: number;
  comprehensionStabilityScore: number;
  currentStreakDays: number;
  longestStreakDays: number;
  todayWordsRead: number;
  todayActiveMinutes: number;
  dailyGoalCompletionPercentage: number;
  dailySeries: { date: string; wordsRead: number; effectiveWPM: number; activeMinutes: number }[];
  wpmProgressionSeries: { timestamp: number; label: string; targetWPM: number; effectiveWPM: number }[];
  totalQuizzesTaken: number;
  averageRetentionScore: number;
  totalQuestionsAnswered: number;
  totalCorrectAnswers: number;
  retentionByWpmSeries: { timestamp: number; label: string; wpm: number; scorePercentage: number }[];
}

export interface LibraryBackupPayload {
  version: number;
  exportedAt: number;
  documents: IngestedDocument[];
  progressMap: Record<string, ReadingProgress>;
  bookmarks: Bookmark[];
  settings: RSVPSettings;
  sessions: ReadingSessionLog[];
  quizResults?: RetentionQuizResult[];
}

export interface PlaybackControls {
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  stop: () => void;
  restart: () => void;
  seekToIndex: (index: number) => void;
  seekByProgress: (percentage: number) => void;
  stepForward: (words?: number) => void;
  stepBackward: (words?: number) => void;
  skipSentenceForward: () => void;
  skipSentenceBackward: () => void;
  skipParagraphForward: () => void;
  skipParagraphBackward: () => void;
  setWPM: (wpm: number) => void;
  adjustWPM: (delta: number) => void;
}

export interface PlaybackTelemetry {
  state: PlaybackState;
  currentWordIndex: number;
  totalWords: number;
  currentWPM: number;
  effectiveInstantWPM: number;
  progressPercentage: number;
  estimatedTimeRemainingMs: number;
  activeToken: RSVPToken | null;
  activeChunk: DisplayChunk | null;
}
