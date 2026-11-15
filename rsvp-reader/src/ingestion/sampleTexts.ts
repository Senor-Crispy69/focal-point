import { IngestedDocument } from '../types/rsvp';
import { countWords, extractChaptersFromText, sanitizeRawText } from './textSanitizer';

const SAMPLE_1_RAW = `Chapter 1: The Mechanics of Ocular Fixation

When you read a traditional page of printed prose, your eyes do not glide smoothly across each line. Instead, the human visual system moves in rapid, ballistic jumps known as saccades, separated by brief pauses called fixations. Research originally pioneered by Dr. Keith Rayner in the U.S.A. demonstrated that approximately 85% to 90% of reading time is spent during fixations, while the remaining 10% to 15% is consumed by saccadic eye movements and backward regressions. On average, a traditional reader makes 3.14 to 4.5 fixations per line and regresses backward nearly 14% of the time to re-verify word alignment.

Rapid Serial Visual Presentation—commonly abbreviated as RSVP—eliminates inter-word saccades altogether by streaming words sequentially at a single, stationary coordinate on the screen. By holding the gaze steady at one fixed spatial point, cognitive energy normally spent on oculomotor targeting is redirected entirely toward lexical decoding and semantic comprehension.

Chapter 2: The Optimal Recognition Point (ORP)

Not every letter inside a word carries equal visual weight during lexical recognition. Psycholinguistic studies (e.g., O'Regan and Jacobs, 1992) identified an asymmetric focal landing zone located slightly left of a word's geometric center—typically around 30% to 35% from the initial character. This anchor is known as the Optimal Recognition Point, or ORP.

When a state-of-the-art RSVP engine locks the ORP character onto a high-precision vertical reticle and highlights it with a distinct focal color, the fovea immediately captures the word's orthographic root in a single 50-millisecond glimpse. Instead of scanning left-to-right across a 12-letter word like "neuroscience," your photoreceptor array processes the entire glyph group simultaneously. Even complex numerical strings like $1,250.00 or mathematical ratios such as 3.14159 register cleanly when anchored properly.

Chapter 3: Punctuation Cadence and Cognitive Breathing

Unmodulated speed is the enemy of deep comprehension. If every word flashes for an identical duration—say, 100 milliseconds at 600 WPM—clause boundaries blur together and working memory saturates within thirty seconds. High-performance RSVP engines solve this bottleneck through adaptive micro-pauses.

By extending display durations by 1.6x at commas and semicolons, 2.4x at sentence endings, and 3.0x at paragraph transitions, the visual cadence mirrors natural spoken prosody. Long, information-dense words exceeding 8 characters receive proportional dwell-time extensions (i.e., +10% per extra letter), giving the prefrontal cortex just enough breathing room to consolidate complex ideas without breaking visual lock.

Whether you are reviewing clinical literature, legal briefs, or classic fiction, calibrating your ORP reticle and punctuation multipliers transforms digital reading from a fatiguing ocular marathon into a calm, high-bandwidth stream of comprehension.`;

const SAMPLE_2_RAW = `Chapter 1: Quieting the Inner Monologue

Most adults read at the exact speed they speak—roughly 200 to 250 words per minute—because of a deeply ingrained habit called subvocalization. When you subvocalize, your larynx and auditory cortex silently pronounce each syllable in real time. While vocalizing aids early childhood literacy, it creates an artificial ceiling for experienced readers; your visual cortex can decode symbolic text at 600 to 900 WPM, whereas human speech rarely exceeds 250 WPM.

Transitioning into high-velocity reading requires decoupling visual recognition from phonological pronunciation. As Dr. Elena Vance, Ph.D., observed in her U.S.A. cognitive ergonomics laboratory, crossing the 400 WPM threshold acts as a natural neurological switch. At speeds above 425 WPM, the articulatory loop simply cannot keep pace—forcing the brain to shift from hearing words to seeing conceptual imagery directly.

Chapter 2: Progressive Ramp-Up and Neural Entrainment

Jumping cold into a 650 WPM stream feels jarring, much like sprinting without a warm-up. A well-engineered reading protocol uses progressive cold-start acceleration—ramping from 60% of target velocity up to 100% across the first 6 words whenever playback resumes. This gentle 1.2-second curve allows attentional networks to synchronize with the visual rhythm before peak velocity arrives.

Furthermore, combining RSVP with Bionic lexical anchoring—where the leading 40% of each word's root letters are rendered in bold weight—provides an instant morphological scaffold. Your brain completes the remaining 60% of the word via top-down predictive processing, reducing cognitive fatigue over 15-minute study sessions by up to 28.5%.

Chapter 3: Strategic Chunking and Comprehension Stability

Every text demands its own pacing strategy. A dense technical specification filled with equations like 3.14 or financial figures such as $1,250.00 benefits from a deliberate 275 WPM deep-study cadence with 1.4x punctuation pauses. Conversely, narrative fiction or daily industry briefings flow effortlessly at 500 to 650 WPM—especially when using self-directed multi-word chunking (e.g., flashing 2 or 3 short words together up to 16 characters).

True reading mastery is measured not by raw peak velocity alone, but by your Comprehension Stability Score—the ratio of forward progression to backward rewinds. When your stability remains above 92% at 500 WPM, you have achieved genuine cognitive flow: effortless, distraction-free absorption at more than double the traditional baseline. Consistent daily practice of just 15 minutes builds permanent neural pathways for rapid visual synthesis.`;

const SAMPLE_3_RAW = `Chapter 1: The Anomaly at 42.8 Astronomical Units

At 03:14 UTC aboard the deep-space listening post Kepler-V, Dr. Aris Thorne stared at the telemetry waterfall cascading across his OLED console. For fourteen months, the state-of-the-art interferometry array—positioned 42.8 astronomical units beyond Neptune's orbit—had recorded nothing but cosmic microwave background hiss and the occasional micro-meteoroid impact. Tonight, however, channel 7 pulsed with a razor-sharp, narrowband hydrogen-line carrier wave.

"Computer, run a cross-correlation against known U.S.A. and European deep-space transponder registries," Thorne murmured, setting his mug down beside the holographic reticle. Within 1.8 seconds, the diagnostic readout flashed amber: ZERO CATALOG MATCHES—ORIGIN BEARING: OORT CLOUD SECTOR 9.

Chapter 2: Prime Harmonics in the Dark

The signal was neither random thermal noise nor a pulsar glitch. Every 3.14 seconds, the carrier wave modulated its phase in a sequence of ascending prime numbers—2, 3, 5, 7, 11, 13, 17, 19, 23—followed by a dense packet of quaternary telemetry compressed at 99.9% Shannon efficiency. Somebody—or something—had parked a high-powered beacon in the frozen cometary halo outside the heliosphere and aimed a tight-beam laser directly at the inner solar system.

Thorne summoned Commander Mara Lin from the habitat ring. She floated into the control deck still fastening her flight jacket, eyes narrowing as she inspected the spectral waterfall. "Is it a legacy Voyager relay reflection?" she asked.

"Impossible," Thorne replied, tapping the harmonic matrix. "Voyager 1 operates at 22.4 watts on S-band and X-band frequencies. This transmitter is outputting $1,250.00 worth of weaponized terawatt laser energy every microsecond—roughly 1,250.00 megawatts of coherent optical power—and its Doppler drift proves it is decelerating at 4.2 gravities."

Chapter 3: First Contact Protocol

For three tense minutes, the only sound inside Kepler-V was the low hum of the life-support scrubbers. When the quaternary packet finished decoding in buffer memory, it resolved into a three-dimensional coordinate lattice—a self-referential star map centered on Sol, accompanied by a repeating 64-bit linguistic primer (e.g., atomic mass ratios for hydrogen, carbon, and oxygen).

Mara reached for the encrypted quantum uplink to Geneva. "Log the timestamp, Dr. Thorne, and lock the high-gain dish onto their vector," she said quietly, her voice steady despite the 140-beat-per-minute pulse racing in her throat. "For ten thousand years humanity has wondered whether the cosmos was silent. In 3.14 seconds, we start reading their first chapter—and nothing in human history will ever be the same."`;

function buildSampleDoc(id: string, title: string, rawContent: string, createdAtOffsetMs: number): IngestedDocument {
  const sanitized = sanitizeRawText(rawContent, false);
  const chapters = extractChaptersFromText(sanitized);
  const wordCount = countWords(sanitized);

  return {
    id,
    title,
    sourceType: 'sample',
    rawText: sanitized,
    wordCount,
    createdAt: 1700000000000 + createdAtOffsetMs,
    chapterMap: chapters,
  };
}

export const BUILT_IN_SAMPLE_DOCUMENTS: IngestedDocument[] = [
  buildSampleDoc(
    'sample-science-rsvp',
    'The Science of RSVP & Visual Fixation',
    SAMPLE_1_RAW,
    1000
  ),
  buildSampleDoc(
    'sample-cognitive-flow',
    'Cognitive Flow & High-Velocity Reading',
    SAMPLE_2_RAW,
    2000
  ),
  buildSampleDoc(
    'sample-oort-cloud',
    'Signal Beyond the Oort Cloud (Sci-Fi Short)',
    SAMPLE_3_RAW,
    3000
  ),
];

export function getSampleDocumentById(id: string): IngestedDocument | undefined {
  return BUILT_IN_SAMPLE_DOCUMENTS.find((doc) => doc.id === id);
}
