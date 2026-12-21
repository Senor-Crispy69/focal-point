import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FORBIDDEN_OPTION_REGEX,
  MAX_OPTION_LENGTH_RATIO,
  OPTION_KEYS,
  RetentionQuizModal,
  analyzeDocument,
  evaluateQuestionResponse,
  generateCognitiveAssessment,
  generateCognitiveAssessmentJSON,
  getCognitiveBatteryMode,
  normalizeAssessmentText,
  pickForeignPassageTerms,
  pickForeignSentence,
  validateAssessmentPayload,
} from '../quiz';
import {
  loadQuestionCountForDocument,
  saveQuestionCountForDocument,
} from '../quiz/questionCountMemory';
import { suggestQuestionCountForWords } from '../quiz/assessmentTypes';
import {
  DEFAULT_RSVP_SETTINGS,
  SettingsModal,
  validateAndClampSettings,
} from '../settings';
import { loadSettings, saveSettings } from '../storage';
import { createDocumentFromPaste } from '../ingestion';
import { RetentionQuizResult } from '../types/rsvp';

const MEDIUM_PASSAGE = [
  '# Neural Adaptation in High-Speed Visual Reading',
  '',
  'Dr. Elena Vance measured foveal recognition across 120 participants at the U.S. Vision Lab in 2024, recording a baseline accuracy of 91.5% at 450 WPM.',
  'Rapid Serial Visual Presentation accelerates reading because fixing every word on the Optimal Recognition Point eliminates horizontal saccades across the page.',
  'First, the retina locks onto the red focal anchor within 38 milliseconds, allowing the visual cortex to decode lexical identity without extra eye-muscle travel.',
  'Next, the working memory buffer integrates sequential clauses into coherent mental propositions before the following phrase replaces the foveal slot.',
  'However, comprehension drops sharply above 750 WPM unless punctuation pauses and long-word delay multipliers give the brain adequate consolidation intervals.',
  '',
  '# Calibration and Active Retrieval',
  '',
  'Engineers allocated $1,250.00 per workstation for high-refresh OLED monitors so that motion blur could not degrade letter recognition during 600 WPM drills.',
  'Furthermore, researchers observed that immediate post-reading quizzes strengthened long-term retention by 28% compared with passive rereading sessions.',
  'Although speed plateaus after three weeks of practice, readers who review verbatim text snippets right after each question sustain superior factual recall.',
  'Finally, analysts caution that technical documents containing dense equations require lower speeds because abstract symbols cannot rely on predictive context alone.',
].join('\n');

function buildLongExhaustivePassage(): string {
  const sections = [
    [
      '# 1. Orbital Telescope Architecture',
      'The Helios Array deploys 18 hexagonal beryllium mirrors spanning 6.5 meters in diameter to capture faint infrared light from primordial galaxies.',
      'Engineers polish each optical segment to a tolerance of 14 nanometers because even microscopic surface distortion scatters distant starlight.',
      'First, launch actuators unfold the secondary tripod before the primary wings lock into their calibrated parabolic curvature.',
      'However, imaging cannot begin until passive sunshields cool the cryogenic instruments below 40 Kelvin in deep space.',
    ],
    [
      '# 2. Thermal Shielding Mechanics',
      'Five kapton membrane layers reflect 99.8% of incoming solar radiation away from the cold observatory core throughout its orbital lifecycle.',
      'Vacuum gaps between adjacent membranes suppress conductive heat transfer, forcing stray thermal energy to radiate sideways into darkness.',
      'During commissioning, telemetry monitors track 64 temperature diodes across the boom because uneven expansion would misalign the focal plane.',
      'Although the sun-facing barrier endures 383 Kelvin continuously, the instrument bay remains stable only when attitude thrusters hold pitch within 5 degrees.',
    ],
    [
      '# 3. Spectrometer Calibration Protocols',
      'Dr. Marcus Chen led the 2025 calibration campaign using reference stars catalogued at $2,400.00 per computing hour on the Pasadena cluster.',
      'The near-infrared spectrometer divides incoming photons across 2,048 spectral channels so astrophysicists can identify atmospheric methane and carbon dioxide.',
      'Next, pipeline software subtracts dark-current bias frames prior to normalizing pixel sensitivity across the mercury-cadmium-telluride detector.',
      'Unless cosmic-ray hits are flagged within 12 seconds of readout, spurious charge spikes masquerade as narrow emission lines in exoplanet spectra.',
    ],
    [
      '# 4. Exoplanet Atmospheric Spectroscopy',
      'Transit spectroscopy reveals molecular composition because starlight filtering through a planet limb absorbs characteristic wavelengths during each eclipse.',
      'On planet Kepler-412b, analysts detected water vapor signatures at 1.4 microns alongside sodium absorption doublets in the upper stratosphere.',
      'Subsequently, radiative-transfer models compare synthetic transmission curves against observed flux ratios to constrain cloud-deck altitude.',
      'Still, thick photochemical hazes frequently mute deep-atmosphere signals, meaning observers rarely determine surface pressure from a single transit alone.',
    ],
    [
      '# 5. Deep-Space Communications Pipeline',
      'The Ka-band transponder transmits 28 megabits per second across 1.5 million kilometers to parabolic receivers operated by the Deep Space Network.',
      'Reed-Solomon error correction encodes redundant parity blocks so ground stations recover intact science frames despite solar-wind interference.',
      'Before scheduling downlink windows, flight controllers compress raw FITS cubes losslessly to conserve onboard solid-state flash capacity.',
      'Whenever geomagnetic storms elevate background noise above 9 decibels, automated ground scripts throttle modulation rates rather than dropping packets.',
    ],
    [
      '# 6. Autonomous Fault Management',
      'Onboard flight computers evaluate 310 health predicates every 250 milliseconds to isolate gyroscope drift or reaction-wheel friction early.',
      'If a star tracker loses attitude lock, safe-mode firmware slews the solar arrays toward the Sun because uninterrupted power prevents battery freezing.',
      'Then, diagnostic telemetry replays circular memory buffers so engineers on Earth can reconstruct the exact fault sequence without guessing.',
      'Crucially, autonomous recovery scripts never fire main hydrazine thrusters without ground-signed cryptographic authorization from mission operations.',
    ],
    [
      '# 7. Gravitational Lensing Surveys',
      'Massive galaxy clusters bend background light via spacetime curvature, magnifying embryonic star-forming knots by factors exceeding 20x.',
      'Astronomers combine multi-band exposures spanning 48 hours because longer integration times push sensitivity past apparent magnitude 30.5.',
      'Afterward, Bayesian lens-inversion algorithms reconstruct unlensed source morphology by mapping multiple mirrored arcs back to a single origin.',
      'Despite extraordinary magnification, systematic uncertainties in cluster dark-matter halos limit luminosity estimates unless independent redshift spectra confirm distance.',
    ],
    [
      '# 8. Archival Science and Open Data',
      'All calibrated observations enter the public Mikulski Archive after a 12-month proprietary window, enabling global teams to replicate discoveries.',
      'Standardized metadata headers record instrument temperature, exposure cadence, and pointing jitter so secondary researchers audit every systematic trend.',
      'Finally, community workshops publish open-source notebooks demonstrating reproducible reduction workflows for graduate students and citizen scientists alike.',
      'Yet archival breakthroughs depend on disciplined documentation, because undocumented filter anomalies quickly invalidate cross-epoch photometric comparisons.',
    ],
    [
      '# 9. Cryogenic Propulsion and Stationkeeping',
      'Bipropellant thrusters consume 14 kilograms of monomethylhydrazine annually to counteract solar radiation torque near the second Lagrange halo orbit.',
      'Titanium diaphragm tanks separate pressurized helium ullage from liquid oxidizer so microgravity sloshing cannot introduce propellant bubbles during burns.',
      'Prior to executing delta-v maneuvers, guidance analysts simulate trajectory perturbations across six-week horizons using Doppler ranging observables.',
      'However, fuel reserves strictly cap mission longevity to 20 years unless robotic servicing craft someday replenish depleted orbital reservoirs.',
    ],
    [
      '# 10. Coronagraphic Starlight Suppression',
      'Internal occulting masks block 99.9999% of host-star glare so faint rocky exoplanets emerge cleanly beside brilliant neighboring suns.',
      'Deformable piezo-ceramic mirrors flex across 1,024 micro-actuators because sub-nanometer wavefront ripples otherwise flood dark-hole search zones with speckles.',
      'Once closed-loop wavefront sensing converges, observers rotate the telescope roll angle by 30 degrees to separate genuine planets from optical artifacts.',
      'Still, zodiacal dust belts surrounding mature planetary systems generate diffuse background glow that obscures terrestrial worlds below 1.2 Earth radii.',
    ],
    [
      '# 11. Neuromorphic Onboard Event Classification',
      'Radiation-hardened FPGA coprocessors scan raw detector quadrants within 80 milliseconds to flag transient supernovae, gamma-ray afterglows, and fast comets.',
      'Spiking neural filters prioritize high-contrast flux excursions because narrow downlink allocations prevent transmitting uncompressed engineering frames continuously.',
      'Subsequently, priority alerts trigger automated target-of-opportunity interrupts across partner radio interferometers located in Chile and Western Australia.',
      'Only when three independent anomaly thresholds agree does autonomous scheduling preempt preapproved deep-field integration blocks.',
    ],
    [
      '# 12. Interdisciplinary Bio-Signature Verification',
      'Astrobiologists evaluate simultaneous oxygen, ozone, and methane disequilibria because abiotic photochemistry alone rarely sustains conflicting redox pairs indefinitely.',
      'Laboratory gas-cell chambers simulate volcanic outgassing at 450 atmospheres to rule out geochemical false positives mimicking photosynthetic metabolism.',
      'Next, independent statistical panels audit retrieval posteriors across competing opacity linelists before certifying any tentative biosphere claim publicly.',
      'Ultimately, extraordinary biological interpretations require multi-instrument corroboration across ultraviolet, visible, and thermal-infrared wavelengths rather than isolated narrowband dips.',
    ],
    [
      '# 13. Lunar Farside Radio Interferometry',
      'Shielded from terrestrial television chatter by 3,474 kilometers of lunar regolith, dipole antennas listen for 21-centimeter hydrogen whispers predating the earliest stars.',
      'Autonomous rovers unroll Kapton ribbon dipoles across crater floors because conductive lunar basalt otherwise distorts low-frequency impedance matching below 30 megahertz.',
      'During two-week lunar nights, radioisotope heater units keep gallium-arsenide amplifiers above minus 40 Celsius while batteries power local correlator chips.',
      'Even in radio-quiet craters, sporadic solar type-III bursts overwhelm cosmological foreground removal unless real-time kurtosis filters excise impulsive interference.',
    ],
    [
      '# 14. Submillimeter Interferometric Imaging',
      'High-altitude dishes perched at 5,050 meters on the Chajnantor plateau synchronize atomic hydrogen masers to synthesize an Earth-sized virtual aperture.',
      'Superconducting niobium-titanium junctions cooled to 4 Kelvin mix faint millimeter photons down to intermediate frequencies without adding thermal receiver noise.',
      'Next, water-vapor radiometers measure precipitable atmospheric moisture every second so correlator software compensates phase delays caused by drifting Andean clouds.',
      'Nevertheless, baseline gaps in southern-hemisphere array geometry restrict image fidelity whenever compact black-hole rings evolve faster than a single sidereal rotation.',
    ],
  ];

  return sections.map((s) => s.join('\n')).join('\n\n');
}

const LONG_PASSAGE = buildLongExhaustivePassage();

const SHORT_75_WORD_PASSAGE = [
  'The municipal solar microgrid installed 42 lithium-iron batteries across three neighborhood substations in March 2025.',
  'Engineers designed the storage bank because afternoon cloud fronts previously caused sharp voltage sags along coastal feeders.',
  'However, automated islanding activates only when grid frequency drifts below 59.5 hertz for longer than four consecutive seconds.',
  'Residents saved roughly $180 annually once time-of-use dispatch shifted peak evening demand onto stored midday sunshine.',
].join(' ');

describe('Cognitive Assessment & Reading Comprehension Engine (F1–F10)', () => {
  beforeEach(() => {
    localStorage.clear();
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('1. Text & Discourse Analyzer', () => {
    it('segments sentences accurately while protecting abbreviations, decimals, currencies, and stripping RSVP symbols', () => {
      const withRsvpSymbols = [
        '*Clinical Note*',
        '',
        'Dr. A. Smith reported a 3.14% gain at $1,250.00 per unit., Engineers verified the U.S. benchmark in 2025.',
      ].join('\n');
      const analysis = analyzeDocument(withRsvpSymbols);

      expect(analysis.cleanText).not.toContain('*');
      expect(analysis.cleanText).not.toContain('.,');
      expect(analysis.sentences.length).toBeGreaterThanOrEqual(2);
      const proseSentences = analysis.sentences.filter((s) => s.verbatim.includes('Dr. A. Smith') || s.verbatim.includes('U.S.'));
      expect(proseSentences).toHaveLength(2);
      expect(proseSentences[0].verbatim).toContain('Dr. A. Smith');
      expect(proseSentences[0].verbatim).toContain('3.14%');
      expect(proseSentences[0].verbatim).toContain('$1,250.00');
      expect(proseSentences[1].verbatim).toContain('U.S.');
      expect(analysis.wordCount).toBeGreaterThanOrEqual(18);
      expect(analysis.distinctWordCount).toBeGreaterThanOrEqual(16);

      // Verbatim substring guarantee
      for (const s of analysis.sentences) {
        expect(analysis.cleanText.includes(s.verbatim)).toBe(true);
      }
    });

    it('extracts genuine NLP signals (metrics/entities, causal links, caveats, sequence markers)', () => {
      const analysis = analyzeDocument(MEDIUM_PASSAGE);
      expect(analysis.sentences.some((s) => s.metricsAndEntities.length > 0)).toBe(true);
      expect(analysis.sentences.some((s) => s.causalRelation !== null)).toBe(true);
      expect(analysis.sentences.some((s) => s.caveatOrBoundary !== null)).toBe(true);
      expect(analysis.sentences.some((s) => s.sequenceMarker !== null)).toBe(true);
    });
  });

  describe('2. Volume Bounds & Density Gate', () => {
    it('handles empty and whitespace-only text cleanly with fallback_applied: true', () => {
      const payload = generateCognitiveAssessment({
        text: '   \n\n  ',
        target_question_count: 4,
      });
      expect(payload.assessment_metadata.word_count).toBe(0);
      expect(payload.assessment_metadata.requested_questions).toBe(4);
      expect(payload.assessment_metadata.generated_questions).toBe(0);
      expect(payload.assessment_metadata.fallback_applied).toBe(true);
      expect(payload.questions).toHaveLength(0);
      expect(validateAssessmentPayload(payload, '').valid).toBe(true);
    });

    it('enforces Density Gate on a single short sentence (<25 distinct words)', () => {
      const single =
        'The telescope mirror cools to 40 Kelvin before infrared imaging begins.';
      const payload = generateCognitiveAssessment({
        text: single,
        target_question_count: 4,
      });

      expect(payload.assessment_metadata.requested_questions).toBe(4);
      expect(payload.assessment_metadata.generated_questions).toBe(1);
      expect(payload.assessment_metadata.fallback_applied).toBe(true);
      expect(payload.questions).toHaveLength(1);
      expect(validateAssessmentPayload(payload, single).valid).toBe(true);
    });

    it('enforces Density Gate (~25 distinct words/question) on a short ~75-word text requesting 10 questions', () => {
      const payload = generateCognitiveAssessment({
        text: SHORT_75_WORD_PASSAGE,
        target_question_count: 10,
      });

      expect(payload.assessment_metadata.requested_questions).toBe(10);
      expect(payload.assessment_metadata.generated_questions).toBeGreaterThanOrEqual(1);
      expect(payload.assessment_metadata.generated_questions).toBeLessThanOrEqual(3);
      expect(payload.assessment_metadata.fallback_applied).toBe(true);
      expect(validateAssessmentPayload(payload, SHORT_75_WORD_PASSAGE).valid).toBe(true);
    });

    it('clamps out-of-range target_question_count inputs (-5, 0, 1, NaN, 201, 999) to [2, 200]', () => {
      const req = (n: number) =>
        generateCognitiveAssessment({ text: LONG_PASSAGE, target_question_count: n })
          .assessment_metadata.requested_questions;
      expect(req(-5)).toBe(2);
      expect(req(0)).toBe(2);
      expect(req(1)).toBe(2);
      expect(req(NaN)).toBe(2);
      expect(req(3)).toBe(3);
      expect(req(201)).toBe(200);
      expect(req(999)).toBe(200);
    });

    it('N = 2 uses the Core Battery mix (surface_recall + core_concept)', () => {
      const payload = generateCognitiveAssessment({
        text: MEDIUM_PASSAGE,
        target_question_count: 2,
      });
      expect(payload.questions.map((q) => q.tier)).toEqual([
        'surface_recall',
        'core_concept',
      ]);
      expect(validateAssessmentPayload(payload, MEDIUM_PASSAGE).valid).toBe(true);
    });

    it('suggests ~1 question per 100 words, bounded to [2, 200]', () => {
      expect(suggestQuestionCountForWords(0)).toBe(2);
      expect(suggestQuestionCountForWords(75)).toBe(2);
      expect(suggestQuestionCountForWords(300)).toBe(3);
      expect(suggestQuestionCountForWords(1500)).toBe(15);
      expect(suggestQuestionCountForWords(20000)).toBe(200);
      expect(suggestQuestionCountForWords(90000)).toBe(200);
    });
  });

  describe('3. Adaptive Cognitive Tiering (N=4, N=5..12, N=13..30)', () => {
    it('N = 4 (Core Battery): generates exactly 1 surface_recall, 1 core_concept, 1 inference, and 1 anti_skim', () => {
      const payload = generateCognitiveAssessment({
        text: MEDIUM_PASSAGE,
        target_question_count: 4,
      });

      expect(payload.assessment_metadata.generated_questions).toBe(4);
      expect(payload.assessment_metadata.fallback_applied).toBe(false);
      expect(payload.questions.map((q) => q.tier)).toEqual([
        'surface_recall',
        'core_concept',
        'inference',
        'anti_skim',
      ]);
      expect(validateAssessmentPayload(payload, MEDIUM_PASSAGE).valid).toBe(true);
    });

    it('5 <= N <= 12 (Deep Retention Drill): distributes across core tiers + sequential_flow + author intent/tone check', () => {
      for (const n of [5, 8, 12]) {
        const payload = generateCognitiveAssessment({
          text: LONG_PASSAGE,
          target_question_count: n,
        });

        expect(payload.assessment_metadata.generated_questions).toBe(n);
        expect(payload.assessment_metadata.fallback_applied).toBe(false);

        const tiers = new Set(payload.questions.map((q) => q.tier));
        expect(tiers.has('surface_recall')).toBe(true);
        expect(tiers.has('core_concept')).toBe(true);
        expect(tiers.has('inference')).toBe(true);
        expect(tiers.has('anti_skim')).toBe(true);
        expect(tiers.has('sequential_flow')).toBe(true);

        const hasIntentTonePrompt = payload.questions.some((q) =>
          /intent|tone/i.test(q.prompt)
        );
        expect(hasIntentTonePrompt).toBe(true);
        expect(validateAssessmentPayload(payload, LONG_PASSAGE).valid).toBe(true);
      }
    });

    it('13 <= N <= 30 (Exhaustive Mastery Deck): zero overlapping questions and ~40% factual / ~60% conceptual-inferential balance', () => {
      for (const n of [13, 20, 30]) {
        const payload = generateCognitiveAssessment({
          text: LONG_PASSAGE,
          target_question_count: n,
        });

        expect(payload.assessment_metadata.generated_questions).toBe(n);
        expect(payload.assessment_metadata.fallback_applied).toBe(false);
        expect(validateAssessmentPayload(payload, LONG_PASSAGE).valid).toBe(true);

        // Zero duplicate excerpts or prompts
        const uniqueExcerpts = new Set(payload.questions.map((q) => q.source_excerpt));
        expect(uniqueExcerpts.size).toBe(n);

        // ~40% factual recall (surface_recall + sequential_flow) vs ~60% conceptual/inferential (core_concept + inference + anti_skim)
        const factualCount = payload.questions.filter(
          (q) => q.tier === 'surface_recall' || q.tier === 'sequential_flow'
        ).length;
        const factualRatio = factualCount / n;
        expect(factualRatio).toBeGreaterThanOrEqual(0.32);
        expect(factualRatio).toBeLessThanOrEqual(0.48);
      }
    });
  });

  describe('4. Distractor Engineering, Verbatim Grounding & JSON Schema Validator', () => {
    it('bans All/None of the above, balances option lengths, distributes correct_key across A-D, and enforces verbatim excerpts', () => {
      const jsonStr = generateCognitiveAssessmentJSON(
        { text: LONG_PASSAGE, target_question_count: 20 },
        { seed: 7 }
      );
      const parsed = JSON.parse(jsonStr);
      const validation = validateAssessmentPayload(parsed, LONG_PASSAGE);
      expect(validation.errors).toEqual([]);
      expect(validation.valid).toBe(true);

      const normalizedSource = normalizeAssessmentText(LONG_PASSAGE);
      const keyHistogram = new Set<string>();

      for (const q of parsed.questions) {
        keyHistogram.add(q.correct_key);

        // Exact verbatim substring, no ellipsis truncation
        expect(q.source_excerpt.endsWith('…')).toBe(false);
        expect(normalizedSource.includes(q.source_excerpt)).toBe(true);

        // 4 unique options, no forbidden phrases, balanced lengths
        const vals = OPTION_KEYS.map((k) => q.options[k]);
        expect(new Set(vals.map((v: string) => v.toLowerCase())).size).toBe(4);
        for (const v of vals) {
          expect(FORBIDDEN_OPTION_REGEX.test(v)).toBe(false);
        }
        const lens = vals.map((v: string) => v.length);
        expect(Math.max(...lens) / Math.min(...lens)).toBeLessThanOrEqual(
          MAX_OPTION_LENGTH_RATIO
        );

        // Active retrieval feedback evaluation
        const rightEval = evaluateQuestionResponse(q, q.correct_key);
        expect(rightEval.status).toBe('Correct');
        expect(rightEval.isCorrect).toBe(true);
        expect(rightEval.verbatimSnippet).toBe(q.source_excerpt);
        expect(rightEval.cognitiveTakeaway).toBe(q.explanation);

        const wrongKey = OPTION_KEYS.find((k) => k !== q.correct_key)!;
        const wrongEval = evaluateQuestionResponse(q, wrongKey);
        expect(wrongEval.status).toBe('Incorrect');
        expect(wrongEval.isCorrect).toBe(false);
      }

      // Correct keys should distribute across at least 3 of the 4 option slots on a 20-question deck
      expect(keyHistogram.size).toBeGreaterThanOrEqual(3);
    });

    it('rejects invalid payloads in validateAssessmentPayload', () => {
      const validPayload = generateCognitiveAssessment({
        text: MEDIUM_PASSAGE,
        target_question_count: 4,
      });

      const tampered = JSON.parse(JSON.stringify(validPayload));
      tampered.questions[0].options.A = 'All of the above';
      tampered.questions[0].source_excerpt = 'Fabricated excerpt not in text…';
      tampered.assessment_metadata.fallback_applied = true;

      const result = validateAssessmentPayload(tampered, MEDIUM_PASSAGE);
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.includes('forbidden'))).toBe(true);
      expect(result.errors.some((e) => e.includes('ellipsis'))).toBe(true);
      expect(result.errors.some((e) => e.includes('fallback_applied'))).toBe(true);
    });
  });

  describe('5. Settings Bounds (2..200) & React Modal UI Integration', () => {
    it('clamps quizQuestionCount to [2, 200] in settingsPresets and localPersistence', () => {
      expect(
        validateAndClampSettings({ quizQuestionCount: 1 }).quizQuestionCount
      ).toBe(2);
      expect(
        validateAndClampSettings({ quizQuestionCount: 18 }).quizQuestionCount
      ).toBe(18);
      expect(
        validateAndClampSettings({ quizQuestionCount: 450 }).quizQuestionCount
      ).toBe(200);

      saveSettings({ ...DEFAULT_RSVP_SETTINGS, quizQuestionCount: 124 });
      expect(loadSettings().quizQuestionCount).toBe(124);

      saveSettings({ ...DEFAULT_RSVP_SETTINGS, quizQuestionCount: 1 });
      expect(loadSettings().quizQuestionCount).toBe(2);

      saveSettings({ ...DEFAULT_RSVP_SETTINGS, quizQuestionCount: 999 });
      expect(loadSettings().quizQuestionCount).toBe(200);

      expect(getCognitiveBatteryMode(2)).toBe('Core Battery');
      expect(getCognitiveBatteryMode(4)).toBe('Core Battery');
      expect(getCognitiveBatteryMode(9)).toBe('Deep Retention Drill');
      expect(getCognitiveBatteryMode(22)).toBe('Exhaustive Mastery Deck');
    });

    it('explains the per-reading 2..200 question slider in SettingsModal', () => {
      const html = renderToStaticMarkup(
        React.createElement(SettingsModal, {
          isOpen: true,
          onClose: () => {},
          settings: { ...DEFAULT_RSVP_SETTINGS, quizQuestionCount: 18 },
          onUpdateSettings: () => {},
          onResetDefaults: () => {},
          onApplyPreset: () => {},
        })
      );

      expect(html).toContain('data-testid="setting-quiz-question-count-note"');
      expect(html).toContain('Pick 2–200 questions');
      expect(html).not.toContain('data-testid="setting-quiz-question-count-slider"');
    });

    it('renders Density Gate fallback banner, A/B/C/D wrapped options, 3-part micro-feedback, iOS HIG classes, and emits 13-field RetentionQuizResult', () => {
      const shortDoc = createDocumentFromPaste(
        SHORT_75_WORD_PASSAGE,
        'Coastal Solar Microgrid'
      );
      const completedResults: RetentionQuizResult[] = [];
      const settingsUpdates: Array<Record<string, unknown>> = [];

      // Reader previously picked 10 questions for this reading
      saveQuestionCountForDocument(shortDoc.id, 10);

      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);

      act(() => {
        root.render(
          React.createElement(RetentionQuizModal, {
            isOpen: true,
            onClose: () => {},
            document: shortDoc,
            settings: { ...DEFAULT_RSVP_SETTINGS, quizQuestionCount: 10 },
            readingWPM: 420,
            effectiveWPM: 400,
            sessionId: 'sess_integration_1',
            onCompleteQuiz: (res) => completedResults.push(res),
            onUpdateSettings: (partial) => settingsUpdates.push(partial),
          })
        );
      });

      const html = container.innerHTML;
      // Mandatory iOS HIG glassmorphism classes preserved
      expect(html).toContain('w-10 h-1 bg-neutral-600 rounded-full mx-auto my-2');
      expect(html).toContain('backdrop-blur-md bg-neutral-900/80');
      expect(html).toContain('border-neutral-800/60');
      expect(html).toContain('min-h-[44px] min-w-[44px]');
      expect(html).toContain('data-scrollable="true"');

      // Density Gate fallback banner visible (requested 10 on ~75-word doc)
      expect(
        container.querySelector('[data-testid="density-gate-fallback-banner"]')
      ).not.toBeNull();

      // Inline 2-200 slider present, at the remembered pick
      const slider = container.querySelector(
        '[data-testid="modal-quiz-question-slider"]'
      ) as HTMLInputElement | null;
      expect(slider).not.toBeNull();
      expect(slider?.min).toBe('2');
      expect(slider?.max).toBe('200');
      expect(slider?.value).toBe('10');

      // Click option A on every generated question and verify immediate 3-part Active Retrieval feedback
      const questionCards = container.querySelectorAll('[data-testid^="quiz-question-"]');
      expect(questionCards.length).toBeGreaterThanOrEqual(1);
      expect(questionCards.length).toBeLessThanOrEqual(3);

      for (let i = 0; i < questionCards.length; i++) {
        const optBtn = container.querySelector(
          `[data-testid="quiz-q${i}-opt0"]`
        ) as HTMLButtonElement | null;
        expect(optBtn).not.toBeNull();
        expect(optBtn?.getAttribute('data-option-key')).toBe('A');

        act(() => {
          optBtn?.click();
        });

        const feedbackBox = container.querySelector(
          `[data-testid="quiz-q${i}-feedback"]`
        );
        expect(feedbackBox).not.toBeNull();
        expect(feedbackBox?.textContent).toMatch(/Status:\s*(Correct|Incorrect)/);
        expect(
          container.querySelector(`[data-testid="quiz-q${i}-excerpt"]`)?.textContent
        ).toBeTruthy();
        expect(
          container.querySelector(`[data-testid="quiz-q${i}-takeaway"]`)?.textContent
        ).toContain('Cognitive Takeaway:');
      }

      // Auto-logged 13-field Firestore-compatible RetentionQuizResult
      expect(completedResults).toHaveLength(1);
      const logged = completedResults[0];
      expect(logged.documentId).toBe(shortDoc.id);
      expect(logged.totalQuestions).toBe(questionCards.length);
      expect(logged.answers).toHaveLength(questionCards.length);

      const allowedFirestoreFields = new Set([
        'quizId',
        'documentId',
        'documentTitle',
        'sessionId',
        'timestamp',
        'readingWPM',
        'effectiveWPM',
        'totalQuestions',
        'correctAnswers',
        'scorePercentage',
        'durationMs',
        'keyTakeaway',
        'answers',
      ]);
      for (const key of Object.keys(logged)) {
        expect(allowedFirestoreFields.has(key)).toBe(true);
      }

      act(() => {
        root.unmount();
      });
      container.remove();
    });
  });

  describe('6. Iteration 2 Regression Tests (Modal Race, Deduplication, Ellipsis, Spans, Seeds, Units)', () => {
    function setNativeInputValue(input: HTMLInputElement, value: string): void {
      const nativeSetter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value'
      )?.set;
      nativeSetter?.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }

    it('remembers the inline slider pick for that reading and restores it on reopen', () => {
      const doc = createDocumentFromPaste(
        buildLongExhaustivePassage(),
        'Orbital Telescope Architecture'
      );
      const settingsUpdates: Array<Record<string, unknown>> = [];

      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);

      act(() => {
        root.render(
          React.createElement(RetentionQuizModal, {
            isOpen: true,
            onClose: () => {},
            document: doc,
            settings: { ...DEFAULT_RSVP_SETTINGS, quizQuestionCount: 6 },
            readingWPM: 450,
            effectiveWPM: 430,
            onCompleteQuiz: () => {},
            onUpdateSettings: (partial) => settingsUpdates.push(partial),
          })
        );
      });

      const slider = container.querySelector(
        '[data-testid="modal-quiz-question-slider"]'
      ) as HTMLInputElement | null;
      expect(slider).not.toBeNull();

      act(() => {
        setNativeInputValue(slider!, '14');
      });

      expect(loadQuestionCountForDocument(doc.id)).toBe(14);
      expect(
        container.querySelector('[data-testid="modal-battery-mode-badge"]')
          ?.textContent
      ).toBe('Exhaustive Mastery Deck');

      act(() => {
        root.unmount();
      });

      const root2 = createRoot(container);
      act(() => {
        root2.render(
          React.createElement(RetentionQuizModal, {
            isOpen: true,
            onClose: () => {},
            document: doc,
            settings: { ...DEFAULT_RSVP_SETTINGS, quizQuestionCount: 6 },
            readingWPM: 450,
            effectiveWPM: 430,
            onCompleteQuiz: () => {},
          })
        );
      });
      expect(
        (container.querySelector(
          '[data-testid="modal-quiz-question-slider"]'
        ) as HTMLInputElement).value
      ).toBe('14');

      act(() => {
        root2.unmount();
      });
      container.remove();
    });

    it('does NOT spuriously fire onCompleteQuiz on mid-quiz slider reduction (6 -> 4) and logs legitimate completion once', () => {
      const doc = createDocumentFromPaste(
        buildLongExhaustivePassage(),
        'Orbital Telescope Architecture'
      );
      const completedResults: RetentionQuizResult[] = [];
      const settingsUpdates: Array<Record<string, unknown>> = [];
      saveQuestionCountForDocument(doc.id, 6);

      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);

      act(() => {
        root.render(
          React.createElement(RetentionQuizModal, {
            isOpen: true,
            onClose: () => {},
            document: doc,
            settings: { ...DEFAULT_RSVP_SETTINGS, quizQuestionCount: 6 },
            readingWPM: 480,
            effectiveWPM: 460,
            sessionId: 'sess_slider_race',
            onCompleteQuiz: (res) => completedResults.push(res),
            onUpdateSettings: (partial) => settingsUpdates.push(partial),
          })
        );
      });

      // Answer 4 of 6 questions
      for (let i = 0; i < 4; i++) {
        const btn = container.querySelector(
          `[data-testid="quiz-q${i}-opt0"]`
        ) as HTMLButtonElement | null;
        expect(btn).not.toBeNull();
        act(() => {
          btn!.click();
        });
      }
      expect(completedResults).toHaveLength(0);
      expect(
        container.querySelectorAll('[data-testid$="-feedback"]').length
      ).toBe(4);

      // Lower slider from 6 -> 4 mid-quiz
      const slider = container.querySelector(
        '[data-testid="modal-quiz-question-slider"]'
      ) as HTMLInputElement | null;
      expect(slider).not.toBeNull();

      act(() => {
        setNativeInputValue(slider!, '4');
      });

      // Must NOT spuriously complete, and feedback must reset to 0
      expect(completedResults).toHaveLength(0);
      expect(
        container.querySelectorAll('[data-testid$="-feedback"]').length
      ).toBe(0);
      expect(loadQuestionCountForDocument(doc.id)).toBe(4);

      // Now answer all 4 new questions and verify legitimate completion logs once
      for (let i = 0; i < 4; i++) {
        const btn = container.querySelector(
          `[data-testid="quiz-q${i}-opt0"]`
        ) as HTMLButtonElement | null;
        expect(btn).not.toBeNull();
        act(() => {
          btn!.click();
        });
      }

      expect(completedResults).toHaveLength(1);
      expect(completedResults[0].totalQuestions).toBe(4);
      expect(completedResults[0].answers).toHaveLength(4);

      act(() => {
        root.unmount();
      });
      container.remove();
    });

    it('does NOT spuriously fire onCompleteQuiz when switching from a 6-Q document to a short 1-Q document mid-quiz', () => {
      const longDoc = createDocumentFromPaste(
        buildLongExhaustivePassage(),
        'Orbital Telescope Architecture'
      );
      const shortDoc = createDocumentFromPaste(
        'Quantum repeaters synchronize entangled photon pairs across fiber links.',
        'Tiny Quantum Note'
      );
      const completedResults: RetentionQuizResult[] = [];

      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);

      act(() => {
        root.render(
          React.createElement(RetentionQuizModal, {
            isOpen: true,
            onClose: () => {},
            document: longDoc,
            settings: { ...DEFAULT_RSVP_SETTINGS, quizQuestionCount: 6 },
            readingWPM: 450,
            effectiveWPM: 430,
            onCompleteQuiz: (res) => completedResults.push(res),
          })
        );
      });

      // Answer 2 of 6 questions on longDoc
      for (let i = 0; i < 2; i++) {
        const btn = container.querySelector(
          `[data-testid="quiz-q${i}-opt0"]`
        ) as HTMLButtonElement | null;
        expect(btn).not.toBeNull();
        act(() => {
          btn!.click();
        });
      }
      expect(completedResults).toHaveLength(0);

      // Switch document prop to short 1-Q doc while modal stays open
      act(() => {
        root.render(
          React.createElement(RetentionQuizModal, {
            isOpen: true,
            onClose: () => {},
            document: shortDoc,
            settings: { ...DEFAULT_RSVP_SETTINGS, quizQuestionCount: 6 },
            readingWPM: 450,
            effectiveWPM: 430,
            onCompleteQuiz: (res) => completedResults.push(res),
          })
        );
      });

      expect(completedResults).toHaveLength(0);
      expect(
        container.querySelectorAll('[data-testid$="-feedback"]').length
      ).toBe(0);

      act(() => {
        root.unmount();
      });
      container.remove();
    });

    it('deduplicates repeated identical sentences so Density Gate caps by unique sentences and all excerpts are unique', () => {
      const sentenceA =
        'Aerospace telemetry calibrated cryogenic thrusters during orbital insertion because propellant viscosity fluctuates sharply under deep-space thermal gradients across seventy-two consecutive burn maneuvers.';
      const sentenceB =
        'Autonomous navigation computers cross-checked star-tracker quaternions against gyroscopic drift baselines whenever solar flare interference temporarily degraded ground-station radio uplinks.';
      const repetitiveText = Array.from({ length: 10 }, () => `${sentenceA} ${sentenceB}`).join('\n\n');

      const payload = generateCognitiveAssessment({
        text: repetitiveText,
        target_question_count: 6,
      });

      expect(payload.assessment_metadata.generated_questions).toBeLessThanOrEqual(2);
      expect(payload.assessment_metadata.fallback_applied).toBe(true);
      const uniqueExcerpts = new Set(payload.questions.map((q) => q.source_excerpt));
      expect(uniqueExcerpts.size).toBe(payload.questions.length);
      expect(validateAssessmentPayload(payload, repetitiveText).valid).toBe(true);
    });

    it('accepts genuine verbatim source excerpts from passages whose sentences literally end in "..."', () => {
      const ellipsisPassage = [
        'Researchers at Zurich Institute measured a 42% increase in durable memory recall when spacing intervals expanded systematically across fourteen consecutive study cycles...',
        'Cognitive neuroscientists noted that rapid retrieval drills outperform passive highlighting because active reconstruction strengthens hippocampal indexing pathways...',
        'However, retention gains plateau once daily review density exceeds ninety minutes without adequate overnight consolidation phases...',
        'Finally, longitudinal trials confirmed that spaced micro-assessments sustained 88% factual accuracy six months after initial exposure...',
      ].join(' ');

      const json = generateCognitiveAssessmentJSON({
        text: ellipsisPassage,
        target_question_count: 4,
      });
      const parsed = JSON.parse(json);
      const validation = validateAssessmentPayload(parsed, ellipsisPassage);

      expect(validation.valid).toBe(true);
      expect(validation.errors).toEqual([]);
    });

    it('produces zero overlapping source_excerpt character spans in a tight 14-sentence Exhaustive Mastery Deck (N = 13)', () => {
      const tight14Sentences = [
        'Telemetry engineers deployed fourteen redundant optical gyroscopes aboard the polar surveyor spacecraft to stabilize tri-axial attitude control during severe geomagnetic storms, auroral substorms, and ionospheric scintillations across arctic latitudes.',
        'Cryogenic superfluid helium reservoirs chilled the superconducting bolometer detector arrays below 1.8 Kelvin because ambient thermal infrared photons severely obscure faint millimeter-wave cosmological background emissions and galactic dust polarization.',
        'Autonomous battery management controllers continuously balanced lithium-titanate electrochemical cells across twelve consecutive umbra eclipses to prevent unregulated bus voltage sag, cathode impedance growth, and electrolyte degradation beneath twenty-eight volts.',
        'Adaptive wide-field star trackers triangulated astrometric Hipparcos celestial reference catalogs every 250 milliseconds while digitally masking stray specular glints, zodiacal haze, and albedo reflections off sunlit photovoltaic wings.',
        'Deterministic fault-protection flight firmware promptly isolated degraded brushless reaction wheels before accumulated angular momentum saturation, bearing friction spikes, or rotor imbalance could destabilize fine-pointing coronagraph optics.',
        'Gimbaled high-gain Ka-band parabolic antennas downlinked losslessly compressed hyperspectral datacubes at 620 megabits per second during brief northern Svalbard horizon visibility passes under stringent link-margin budgets.',
        'Radiation-hardened field-programmable gate array co-processors scrubbed cosmic-ray single-event memory upsets relentlessly across triple-modular redundant synchronous logic registers, parity scrubbers, and watchdogs without interrupting science pipelines.',
        'Bimetallic passive louver shutters modulated external radiator thermal emissivity automatically whenever seasonal orbital beta-angle precession, eclipse duration, or attitude slews altered incident solar albedo heat loads.',
        'Propulsion trajectory specialists scheduled biweekly catalytic hydrazine trim maneuvers to counteract residual thermospheric aerodynamic drag, exospheric density surges, and nodal drift along the 540-kilometer sun-synchronous circular orbit.',
        'Radiometric calibration physicists cross-referenced internal blackbody cavity targets against full-disk lunar reflectance benchmarks to eliminate gradual photomultiplier sensitivity drift, dark-current bias, and gain nonlinearity over multiyear campaigns.',
        'Bayesian spectral unmixing algorithms cleanly separated high-altitude cirrus ice crystals from localized boreal permafrost methane plumes, wetland biogenic fluxes, and tundra aerosols across wide 180-kilometer nadir swath footprints.',
        'Geographically distributed archival ingest clusters replicated raw Reed-Solomon telemetry frames into cryptographically hashed immutable object storage, mirrored tape vaults, and metadata catalogs within ninety seconds of antenna lock.',
        'Operations mission planners strictly constrained simultaneous synthetic-aperture radar transmissions because peak traveling-wave-tube amplifier demand, waveguide dissipation, and pulsed-power transients exceeded auxiliary solar-array current budgets.',
        'Post-launch commissioning review boards certified ninety-nine percent continuous observational availability after completing thirty-six rigorous days of end-to-end orbital checkout verification, anomaly drills, and handover signoffs.',
      ].join(' ');

      const payload = generateCognitiveAssessment({
        text: tight14Sentences,
        target_question_count: 13,
      });
      const normalized = normalizeAssessmentText(tight14Sentences);

      expect(payload.assessment_metadata.generated_questions).toBe(13);
      expect(validateAssessmentPayload(payload, tight14Sentences).valid).toBe(true);

      const spans = payload.questions.map((q) => {
        const start = normalized.indexOf(q.source_excerpt);
        expect(start).toBeGreaterThanOrEqual(0);
        return { id: q.id, start, end: start + q.source_excerpt.length };
      });

      for (let i = 0; i < spans.length; i++) {
        for (let j = i + 1; j < spans.length; j++) {
          const overlaps =
            spans[i].start < spans[j].end && spans[j].start < spans[i].end;
          expect(overlaps).toBe(false);
        }
      }
    });

    it('handles negative seeds in pickForeignPassageTerms and pickForeignSentence without undefined values', () => {
      const analysis = analyzeDocument(MEDIUM_PASSAGE);
      const terms = pickForeignPassageTerms(analysis, 0, 3, -100);
      const foreignSent = pickForeignSentence(analysis, 0, -100);

      expect(terms.length).toBeGreaterThan(0);
      for (const term of terms) {
        expect(term).toBeDefined();
        expect(typeof term).toBe('string');
      }
      expect(foreignSent).toBeDefined();
      expect(foreignSent).not.toBeNull();
    });

    it('splits sentences cleanly after numeric unit suffixes like 12.5V., 3.2A., 40W., 25C.', () => {
      const unitText =
        'Voltage reached 12.5V. Current stabilized at 3.2A. Power remained 40W. Temperature stayed 25C.';
      const analysis = analyzeDocument(unitText);

      expect(analysis.sentences).toHaveLength(4);
      expect(analysis.sentences.map((s) => s.verbatim)).toEqual([
        'Voltage reached 12.5V.',
        'Current stabilized at 3.2A.',
        'Power remained 40W.',
        'Temperature stayed 25C.',
      ]);
    });
  });
  describe('7. Per-Reading 2..200 Question Slider', () => {
    function buildHugeSyntheticPassage(sentenceCount: number): string {
      const syllables = ['ka', 'lo', 'mi', 'ru', 'ten', 'vas', 'qui', 'dor', 'pel', 'zan', 'bri', 'sho', 'nex', 'tal', 'fur', 'gim'];
      let n = 0;
      const word = () => {
        const a = syllables[n % 16];
        const b = syllables[Math.floor(n / 16) % 16];
        const c = syllables[Math.floor(n / 256) % 16];
        const d = syllables[Math.floor(n / 4096) % 16];
        n++;
        return `${a}${b}${c}${d}`;
      };
      const sentences: string[] = [];
      for (let i = 0; i < sentenceCount; i++) {
        const words = Array.from({ length: 16 }, word);
        sentences.push(
          `The ${words.slice(0, 5).join(' ')} council measured ${i + 3} ${words.slice(5, 11).join(' ')} because ${words.slice(11).join(' ')} shifted.`
        );
      }
      return sentences.join(' ');
    }

    function renderModal(doc: ReturnType<typeof createDocumentFromPaste>) {
      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);
      act(() => {
        root.render(
          React.createElement(RetentionQuizModal, {
            isOpen: true,
            onClose: () => {},
            document: doc,
            settings: { ...DEFAULT_RSVP_SETTINGS },
            readingWPM: 450,
            effectiveWPM: 430,
            onCompleteQuiz: () => {},
          })
        );
      });
      const cleanup = () => {
        act(() => root.unmount());
        container.remove();
      };
      return { container, cleanup };
    }

    it('starts each reading at the length-based suggestion, capped by what the reading supports', () => {
      const doc = createDocumentFromPaste(buildLongExhaustivePassage(), 'Orbital Telescope Architecture');
      const analysis = analyzeDocument(doc.rawText);
      const { container, cleanup } = renderModal(doc);
      const slider = container.querySelector('[data-testid="modal-quiz-question-slider"]') as HTMLInputElement;
      const suggested = Number(container.querySelector('[data-testid="modal-suggested-count"]')?.textContent);
      const supported = Number(container.querySelector('[data-testid="modal-supported-count"]')?.textContent);
      expect(suggested).toBe(Math.max(2, Math.min(suggestQuestionCountForWords(analysis.wordCount), supported)));
      expect(slider.value).toBe(String(suggested));
      expect(container.querySelectorAll('[data-testid^="quiz-question-"]').length).toBe(Math.min(suggested, supported));
      cleanup();
    });

    it('generates 200 non-redundant questions from a long reading and steps with the +/- buttons', () => {
      const doc = createDocumentFromPaste(buildHugeSyntheticPassage(1000), 'Huge Synthetic Reading');
      const t0 = Date.now();
      const { container, cleanup } = renderModal(doc);
      expect(container.querySelector('[data-testid="modal-suggested-count"]')?.textContent).toBe('200');
      const slider = container.querySelector('[data-testid="modal-quiz-question-slider"]') as HTMLInputElement;
      expect(slider.value).toBe('200');
      expect(container.querySelectorAll('[data-testid^="quiz-question-"]').length).toBe(200);
      expect(container.querySelector('[data-testid="density-gate-fallback-banner"]')).toBeNull();
      expect(Date.now() - t0).toBeLessThan(8000);

      const dec = container.querySelector('[data-testid="modal-quiz-count-decrement"]') as HTMLButtonElement;
      act(() => dec.click());
      expect(slider.value).toBe('199');
      expect(container.querySelectorAll('[data-testid^="quiz-question-"]').length).toBe(199);
      expect(loadQuestionCountForDocument(doc.id)).toBe(199);

      const useSuggested = container.querySelector('[data-testid="modal-use-suggested-count"]') as HTMLButtonElement;
      expect(useSuggested).not.toBeNull();
      act(() => useSuggested.click());
      expect(slider.value).toBe('200');
      cleanup();
    });

    it('a short reading starts at 2 questions', () => {
      const doc = createDocumentFromPaste(SHORT_75_WORD_PASSAGE, 'Coastal Solar Microgrid');
      const { container, cleanup } = renderModal(doc);
      const slider = container.querySelector('[data-testid="modal-quiz-question-slider"]') as HTMLInputElement;
      expect(slider.value).toBe('2');
      expect(slider.min).toBe('2');
      expect(slider.max).toBe('200');
      cleanup();
    });
  });
});
