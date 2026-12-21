import {
  FontFamily,
  HeadingAsteriskPlacement,
  ReadingPreset,
  ReticleStyle,
  RSVPSettings,
  ThemeId,
} from '../types/rsvp';

export const DEFAULT_RSVP_SETTINGS: RSVPSettings = {
  defaultWPM: 350,
  wpmStepSize: 25,
  rampUpEnabled: true,
  rampUpWords: 6,
  punctuationDelayMultiplier: 1.0,
  longWordDelayEnabled: true,
  fontFamily: 'Inter',
  fontSizePx: 48,
  fontWeight: 500,
  orpHighlightEnabled: true,
  orpAccentColor: '#FF3B30',
  reticleGuideStyle: 'crosshair',
  bionicModeEnabled: false,
  chunkSize: 1,
  activeTheme: 'oled-dark',
  autoHideControls: true,
  showProgressBar: true,
  showTelemetryHUD: true,
  dailyGoalWords: 5000,
  dailyGoalMinutes: 15,
  useConversionSymbols: true,
  asteriskSlowdownEnabled: true,
  asteriskDelayMultiplier: 2.0,
  commaSlowdownEnabled: true,
  commaDelayMultiplier: 1.6,
  autoConvertOnIngest: false,
  longSentenceWordThreshold: 18,
  headingAsteriskPlacement: 'prefix',
  centerVerticalLineEnabled: false,
  centerHorizontalLineEnabled: false,
  focalBoundingBoxEnabled: false,
  peripheralVignetteEnabled: false,
  ghostContextWordsEnabled: false,
  rhythmPulseEnabled: false,
  guideOpacity: 0.45,
  autoPromptQuizOnFinish: true,
  quizQuestionCount: 4,
};

export const READING_PRESETS: ReadingPreset[] = [
  {
    id: 'speed-skim',
    name: 'Speed Skim (600 WPM)',
    description:
      'High-velocity scanning with shortened punctuation pauses and crisp crosshair focus.',
    settings: {
      defaultWPM: 600,
      chunkSize: 1,
      punctuationDelayMultiplier: 0.7,
      reticleGuideStyle: 'crosshair',
      orpHighlightEnabled: true,
      bionicModeEnabled: false,
    },
  },
  {
    id: 'deep-study',
    name: 'Deep Study / Technical (275 WPM)',
    description:
      'Deliberate pacing with Bionic lexical anchors and extended clause pauses for dense material.',
    settings: {
      defaultWPM: 275,
      chunkSize: 1,
      punctuationDelayMultiplier: 1.4,
      longWordDelayEnabled: true,
      bionicModeEnabled: true,
      reticleGuideStyle: 'crosshair',
    },
  },
  {
    id: 'relaxed-fiction',
    name: 'Relaxed Fiction (400 WPM)',
    description:
      'Warm Sepia palette with subtle tick guides and natural narrative cadence.',
    settings: {
      defaultWPM: 400,
      chunkSize: 1,
      punctuationDelayMultiplier: 1.1,
      activeTheme: 'sepia',
      autoHideControls: true,
      reticleGuideStyle: 'ticks',
    },
  },
];

const VALID_FONT_FAMILIES: readonly FontFamily[] = [
  'Inter',
  'JetBrains Mono',
  'Atkinson Hyperlegible',
  'OpenDyslexic',
];

const VALID_FONT_WEIGHTS: readonly (400 | 500 | 600)[] = [400, 500, 600];

export const RETICLE_STYLE_OPTIONS: readonly {
  id: ReticleStyle;
  label: string;
  description: string;
}[] = [
  { id: 'crosshair', label: 'Crosshair', description: 'Top/bottom notches + wide horizontal rails' },
  { id: 'ticks', label: 'Ticks', description: 'Clean vertical ORP pivot ticks' },
  { id: 'minimal-dot', label: 'Minimal Dot', description: 'Subtle top & bottom focus beacons' },
  { id: 'brackets', label: 'Brackets', description: 'Focus brackets [ ] framing the ORP zone' },
  { id: 'tunnel', label: 'Aperture Tunnel', description: 'Concentric elliptical foveal rings' },
  { id: 'laser-line', label: 'Laser Axis', description: 'Full-height vertical beam through the ORP pivot' },
  { id: 'horizon', label: 'Horizon Rails', description: 'Tight upper/lower runway guides with center notches' },
  { id: 'corner-frame', label: 'Corner Viewfinder', description: 'Four L-shaped optical corners with ORP pips' },
  { id: 'none', label: 'None', description: 'Distraction-free clear stage' },
];

export const VALID_RETICLE_STYLES: readonly ReticleStyle[] = RETICLE_STYLE_OPTIONS.map(
  (option) => option.id
);

export const READING_EFFICIENCY_TOOLS: readonly {
  key:
    | 'centerVerticalLineEnabled'
    | 'centerHorizontalLineEnabled'
    | 'focalBoundingBoxEnabled'
    | 'peripheralVignetteEnabled'
    | 'ghostContextWordsEnabled'
    | 'rhythmPulseEnabled';
  shortLabel: string;
  label: string;
  description: string;
}[] = [
  {
    key: 'centerVerticalLineEnabled',
    shortLabel: 'V-Axis',
    label: 'Vertical Centralization Line',
    description: 'Continuous full-height axis locked to the 50% ORP pivot',
  },
  {
    key: 'centerHorizontalLineEnabled',
    shortLabel: 'H-Line',
    label: 'Horizontal Baseline Line',
    description: 'Full-width eye-level stabilization line across the stage',
  },
  {
    key: 'focalBoundingBoxEnabled',
    shortLabel: 'Letterbox',
    label: 'Focal Letterbox Frame',
    description: 'Parallel horizontal focus rails that prevent vertical eye drift',
  },
  {
    key: 'peripheralVignetteEnabled',
    shortLabel: 'Vignette',
    label: 'Peripheral Focus Vignette',
    description: 'Soft edge dimming to eliminate peripheral visual distractions',
  },
  {
    key: 'ghostContextWordsEnabled',
    shortLabel: 'Ghost ±1',
    label: 'Ghost Word Preview',
    description: 'Low-opacity previous & next word hints for lexical anticipation',
  },
  {
    key: 'rhythmPulseEnabled',
    shortLabel: 'Cadence',
    label: 'Cadence Rhythm Pulse',
    description: 'Visual pacing indicator for punctuation and symbol slowdowns',
  },
];

const VALID_THEMES: readonly ThemeId[] = [
  'oled-dark',
  'soft-dark',
  'sepia',
  'high-contrast-light',
];

const VALID_ASTERISK_PLACEMENTS: readonly HeadingAsteriskPlacement[] = [
  'prefix',
  'suffix',
  'both',
];

export const ORP_ACCENT_SWATCHES: readonly { label: string; color: string }[] = [
  { label: 'Crimson Pulse', color: '#FF3B30' },
  { label: 'Amber Beacon', color: '#F59E0B' },
  { label: 'Scarlet Ink', color: '#DC2626' },
  { label: 'Electric Cyan', color: '#06B6D4' },
  { label: 'Emerald Laser', color: '#10B981' },
  { label: 'Violet Focus', color: '#8B5CF6' },
];

export const THEME_METADATA: readonly {
  id: ThemeId;
  name: string;
  description: string;
  bgHex: string;
  textHex: string;
  defaultOrpHex: string;
}[] = [
  {
    id: 'oled-dark',
    name: 'OLED Dark',
    description: 'True #000000 black for zero halo and maximum contrast',
    bgHex: '#000000',
    textHex: '#FFFFFF',
    defaultOrpHex: '#FF3B30',
  },
  {
    id: 'soft-dark',
    name: 'Soft Dark',
    description: 'Low-glare charcoal slate with warm amber focal highlight',
    bgHex: '#121212',
    textHex: '#FFFFFF',
    defaultOrpHex: '#FBBF24',
  },
  {
    id: 'sepia',
    name: 'Sepia',
    description: 'Warm archival paper tone for extended literary sessions',
    bgHex: '#F4ECD8',
    textHex: '#18110B',
    defaultOrpHex: '#991B1B',
  },
  {
    id: 'high-contrast-light',
    name: 'High-Contrast Light',
    description: 'Daylight studio white with deep ink typography',
    bgHex: '#FFFFFF',
    textHex: '#000000',
    defaultOrpHex: '#991B1B',
  },
];

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || Number.isNaN(value) || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

function clampChunkSize(value: unknown, fallback: 1 | 2 | 3): 1 | 2 | 3 {
  if (typeof value !== 'number' || Number.isNaN(value) || !Number.isFinite(value)) {
    return fallback;
  }
  const rounded = Math.round(value);
  if (rounded <= 1) return 1;
  if (rounded === 2) return 2;
  return 3;
}

export function validateAndClampSettings(
  partial: Partial<RSVPSettings>,
  base: RSVPSettings = DEFAULT_RSVP_SETTINGS
): RSVPSettings {
  const safeBase = base || DEFAULT_RSVP_SETTINGS;
  const merged = { ...safeBase, ...partial };

  const defaultWPM = Math.round(
    clampNumber(merged.defaultWPM, 50, 2000, safeBase.defaultWPM)
  );
  const wpmStepSize = Math.round(
    clampNumber(merged.wpmStepSize, 5, 250, safeBase.wpmStepSize)
  );
  const rampUpWords = Math.round(
    clampNumber(merged.rampUpWords, 1, 20, safeBase.rampUpWords)
  );
  const punctuationDelayMultiplier = Number(
    clampNumber(
      merged.punctuationDelayMultiplier,
      0.5,
      3.0,
      safeBase.punctuationDelayMultiplier
    ).toFixed(2)
  );
  const fontSizePx = Math.round(
    clampNumber(merged.fontSizePx, 24, 96, safeBase.fontSizePx)
  );
  const chunkSize = clampChunkSize(merged.chunkSize, safeBase.chunkSize);
  const dailyGoalWords = Math.round(
    clampNumber(merged.dailyGoalWords, 100, 100000, safeBase.dailyGoalWords)
  );
  const dailyGoalMinutes = Math.round(
    clampNumber(merged.dailyGoalMinutes, 1, 600, safeBase.dailyGoalMinutes)
  );

  const fontFamily: FontFamily = VALID_FONT_FAMILIES.includes(
    merged.fontFamily as FontFamily
  )
    ? (merged.fontFamily as FontFamily)
    : safeBase.fontFamily;

  const fontWeight: 400 | 500 | 600 = VALID_FONT_WEIGHTS.includes(
    merged.fontWeight as 400 | 500 | 600
  )
    ? (merged.fontWeight as 400 | 500 | 600)
    : safeBase.fontWeight;

  const reticleGuideStyle: ReticleStyle = VALID_RETICLE_STYLES.includes(
    merged.reticleGuideStyle as ReticleStyle
  )
    ? (merged.reticleGuideStyle as ReticleStyle)
    : safeBase.reticleGuideStyle;

  const activeTheme: ThemeId = VALID_THEMES.includes(merged.activeTheme as ThemeId)
    ? (merged.activeTheme as ThemeId)
    : safeBase.activeTheme;

  const orpAccentColor =
    typeof merged.orpAccentColor === 'string' &&
    merged.orpAccentColor.trim().length > 0
      ? merged.orpAccentColor.trim()
      : safeBase.orpAccentColor;

  const asteriskDelayMultiplier = Number(
    clampNumber(
      merged.asteriskDelayMultiplier,
      1.0,
      5.0,
      safeBase.asteriskDelayMultiplier
    ).toFixed(2)
  );
  const commaDelayMultiplier = Number(
    clampNumber(
      merged.commaDelayMultiplier,
      1.0,
      4.0,
      safeBase.commaDelayMultiplier
    ).toFixed(2)
  );
  const longSentenceWordThreshold = Math.round(
    clampNumber(
      merged.longSentenceWordThreshold,
      8,
      50,
      safeBase.longSentenceWordThreshold
    )
  );
  const headingAsteriskPlacement: HeadingAsteriskPlacement =
    VALID_ASTERISK_PLACEMENTS.includes(
      merged.headingAsteriskPlacement as HeadingAsteriskPlacement
    )
      ? (merged.headingAsteriskPlacement as HeadingAsteriskPlacement)
      : safeBase.headingAsteriskPlacement;

  const guideOpacity = Number(
    clampNumber(merged.guideOpacity, 0.1, 1.0, safeBase.guideOpacity).toFixed(2)
  );
  const quizQuestionCount = Math.round(
    clampNumber(merged.quizQuestionCount, 2, 200, safeBase.quizQuestionCount)
  );

  return {
    defaultWPM,
    wpmStepSize,
    rampUpEnabled:
      typeof merged.rampUpEnabled === 'boolean'
        ? merged.rampUpEnabled
        : safeBase.rampUpEnabled,
    rampUpWords,
    punctuationDelayMultiplier,
    longWordDelayEnabled:
      typeof merged.longWordDelayEnabled === 'boolean'
        ? merged.longWordDelayEnabled
        : safeBase.longWordDelayEnabled,
    fontFamily,
    fontSizePx,
    fontWeight,
    orpHighlightEnabled:
      typeof merged.orpHighlightEnabled === 'boolean'
        ? merged.orpHighlightEnabled
        : safeBase.orpHighlightEnabled,
    orpAccentColor,
    reticleGuideStyle,
    bionicModeEnabled:
      typeof merged.bionicModeEnabled === 'boolean'
        ? merged.bionicModeEnabled
        : safeBase.bionicModeEnabled,
    chunkSize,
    activeTheme,
    autoHideControls:
      typeof merged.autoHideControls === 'boolean'
        ? merged.autoHideControls
        : safeBase.autoHideControls,
    showProgressBar:
      typeof merged.showProgressBar === 'boolean'
        ? merged.showProgressBar
        : safeBase.showProgressBar,
    showTelemetryHUD:
      typeof merged.showTelemetryHUD === 'boolean'
        ? merged.showTelemetryHUD
        : safeBase.showTelemetryHUD,
    dailyGoalWords,
    dailyGoalMinutes,
    useConversionSymbols:
      typeof merged.useConversionSymbols === 'boolean'
        ? merged.useConversionSymbols
        : safeBase.useConversionSymbols,
    asteriskSlowdownEnabled:
      typeof merged.asteriskSlowdownEnabled === 'boolean'
        ? merged.asteriskSlowdownEnabled
        : safeBase.asteriskSlowdownEnabled,
    asteriskDelayMultiplier,
    commaSlowdownEnabled:
      typeof merged.commaSlowdownEnabled === 'boolean'
        ? merged.commaSlowdownEnabled
        : safeBase.commaSlowdownEnabled,
    commaDelayMultiplier,
    autoConvertOnIngest:
      typeof merged.autoConvertOnIngest === 'boolean'
        ? merged.autoConvertOnIngest
        : safeBase.autoConvertOnIngest,
    longSentenceWordThreshold,
    headingAsteriskPlacement,
    centerVerticalLineEnabled:
      typeof merged.centerVerticalLineEnabled === 'boolean'
        ? merged.centerVerticalLineEnabled
        : safeBase.centerVerticalLineEnabled,
    centerHorizontalLineEnabled:
      typeof merged.centerHorizontalLineEnabled === 'boolean'
        ? merged.centerHorizontalLineEnabled
        : safeBase.centerHorizontalLineEnabled,
    focalBoundingBoxEnabled:
      typeof merged.focalBoundingBoxEnabled === 'boolean'
        ? merged.focalBoundingBoxEnabled
        : safeBase.focalBoundingBoxEnabled,
    peripheralVignetteEnabled:
      typeof merged.peripheralVignetteEnabled === 'boolean'
        ? merged.peripheralVignetteEnabled
        : safeBase.peripheralVignetteEnabled,
    ghostContextWordsEnabled:
      typeof merged.ghostContextWordsEnabled === 'boolean'
        ? merged.ghostContextWordsEnabled
        : safeBase.ghostContextWordsEnabled,
    rhythmPulseEnabled:
      typeof merged.rhythmPulseEnabled === 'boolean'
        ? merged.rhythmPulseEnabled
        : safeBase.rhythmPulseEnabled,
    guideOpacity,
    autoPromptQuizOnFinish:
      typeof merged.autoPromptQuizOnFinish === 'boolean'
        ? merged.autoPromptQuizOnFinish
        : safeBase.autoPromptQuizOnFinish,
    quizQuestionCount,
  };
}

export function applyPreset(current: RSVPSettings, presetId: string): RSVPSettings {
  const preset = READING_PRESETS.find((p) => p.id === presetId);
  if (!preset) {
    return validateAndClampSettings({}, current);
  }
  return validateAndClampSettings(preset.settings, current);
}
