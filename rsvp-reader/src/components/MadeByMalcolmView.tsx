import React from 'react';
import {
  X,
  ExternalLink,
  Sparkles,
  Zap,
  Eye,
  Brain,
  ShieldCheck,
  GraduationCap,
  Layers,
  Heart,
  Award,
} from 'lucide-react';

interface MadeByMalcolmViewProps {
  isOpen: boolean;
  onClose: () => void;
}

export const MALCOLM_LINKEDIN_URL =
  'https://www.linkedin.com/in/malcolm-baldwin-jr-247296261?utm_source=share_via&utm_content=profile&utm_medium=member_ios';

export const MadeByMalcolmView: React.FC<MadeByMalcolmViewProps> = ({
  isOpen,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/80 backdrop-blur-md animate-fade-in overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-stone-900/95 border border-stone-800 rounded-3xl p-6 sm:p-9 shadow-2xl relative text-stone-100 backdrop-blur-2xl my-8 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Glow ambient background accents */}
        <div className="absolute -top-32 -right-32 w-72 h-72 bg-red-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-32 -left-32 w-72 h-72 bg-blue-500/15 rounded-full blur-3xl pointer-events-none" />

        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-5 right-5 p-2 rounded-full text-stone-400 hover:text-stone-100 hover:bg-stone-800/80 transition-colors cursor-pointer"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header Hero */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 mb-6">
          <div className="w-16 h-16 rounded-3xl bg-gradient-to-br from-red-500 to-amber-600 p-0.5 shadow-lg shadow-red-950/50 flex-shrink-0">
            <div className="w-full h-full bg-stone-950 rounded-[22px] flex items-center justify-center text-red-400">
              <GraduationCap className="w-8 h-8 text-amber-400" />
            </div>
          </div>

          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-red-500/15 text-red-400 border border-red-500/30 mb-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Creator & Lead Engineer</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Malcolm Baldwin
            </h2>
            <p className="text-sm text-stone-400 flex items-center gap-1.5 mt-0.5">
              <span>Student at Conestoga High School</span>
              <span className="text-stone-600">•</span>
              <span className="text-stone-300">Berwyn, PA</span>
            </p>
          </div>
        </div>

        {/* Malcolm's Mission Statement */}
        <div className="p-4 sm:p-5 rounded-2xl bg-stone-950/60 border border-stone-800/80 text-stone-300 text-sm leading-relaxed mb-6 space-y-2.5">
          <p>
            <strong className="text-white">FocalPoint RSVP</strong> was designed
            and engineered from the ground up by Malcolm Baldwin to explore how
            advanced optical pacing and psycholinguistic cognitive models can
            transform human reading efficiency.
          </p>
          <p className="text-xs text-stone-400 leading-normal">
            Traditional page reading forces human eyes into ballistic jumps
            (saccades) that waste up to 90% of reading time on mechanical ocular
            re-centering. By streaming words directly through a stabilized Optimal
            Recognition Point (ORP) reticle with adaptive punctuation pauses,
            readers can achieve speeds from 300 to 1,000+ words per minute while
            preserving deep semantic comprehension and recall.
          </p>
        </div>

        {/* Fancy Graphic Showcase Card for LinkedIn */}
        <div className="relative mb-6 rounded-3xl p-5 sm:p-6 bg-gradient-to-br from-[#0A66C2]/20 via-stone-950/90 to-[#0077B5]/15 border border-[#0A66C2]/40 shadow-xl shadow-[#0A66C2]/10 overflow-hidden group hover:border-[#0A66C2]/70 transition-all duration-300">
          {/* Ambient graphic glow effects */}
          <div className="absolute -right-10 -top-10 w-44 h-44 bg-[#0A66C2]/25 rounded-full blur-2xl pointer-events-none group-hover:bg-[#0A66C2]/40 transition-all duration-500" />
          <div className="absolute left-1/4 -bottom-10 w-36 h-36 bg-sky-500/10 rounded-full blur-2xl pointer-events-none" />

          {/* Background subtle constellation network grid SVG */}
          <svg
            className="absolute inset-0 w-full h-full opacity-15 pointer-events-none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <pattern id="network-pattern-malcolm" width="28" height="28" patternUnits="userSpaceOnUse">
                <circle cx="2" cy="2" r="1" fill="#38bdf8" />
                <path d="M 2 2 L 28 28 M 28 2 L 2 28" stroke="#0284c7" strokeWidth="0.5" strokeOpacity="0.3" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#network-pattern-malcolm)" />
          </svg>

          <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
            <div className="flex items-center gap-4">
              {/* Fancy 3D Layered LinkedIn Emblem Graphic with Ambient Glow */}
              <div className="relative shrink-0">
                <div className="absolute -inset-1 rounded-2xl bg-gradient-to-tr from-[#0A66C2] to-[#38BDF8] opacity-80 blur-sm group-hover:opacity-100 transition-opacity" />
                <div className="relative w-14 h-14 rounded-2xl bg-gradient-to-br from-[#0A66C2] via-[#0077B5] to-[#004182] p-3 shadow-xl flex items-center justify-center border border-white/30 group-hover:scale-105 transition-transform duration-300">
                  <svg className="w-8 h-8 fill-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.5)]" viewBox="0 0 24 24">
                    <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.46 8.76c-.95 0-1.72.77-1.72 1.72s.77 1.72 1.72 1.72 1.72-.77 1.72-1.72-.77-1.72-1.72-1.72M7.86 18.5V10.13H5.07V18.5h2.79Z" />
                  </svg>
                </div>
              </div>

              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="text-base font-bold text-white tracking-tight">
                    Malcolm Baldwin Jr.
                  </h4>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#0A66C2]/30 text-sky-300 border border-[#0A66C2]/50 shadow-sm">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Student at Conestoga High School
                  </span>
                </div>
                <p className="text-xs text-stone-300 mt-1 flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>RSVP Reading Research & Software Architecture</span>
                </p>
                <p className="text-[11px] text-stone-400 mt-0.5">
                  Connect on LinkedIn for collaborative reading research and inquiries.
                </p>
              </div>
            </div>

            {/* Fancy Animated Shimmer LinkedIn Graphic Button */}
            <a
              href={MALCOLM_LINKEDIN_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="relative w-full md:w-auto inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-2xl bg-gradient-to-r from-[#0A66C2] via-[#0077B5] to-[#0A66C2] text-white font-bold text-xs shadow-lg shadow-[#0A66C2]/30 hover:shadow-[#0A66C2]/60 hover:brightness-110 active:scale-[0.97] transition-all overflow-hidden cursor-pointer group/btn shrink-0 border border-white/20"
            >
              {/* Shimmer sweep reflection highlight */}
              <div className="absolute inset-0 -translate-x-full group-hover/btn:translate-x-full bg-gradient-to-r from-transparent via-white/30 to-transparent transition-transform duration-1000 ease-in-out pointer-events-none" />

              <svg className="w-4 h-4 fill-white shrink-0 group-hover/btn:scale-110 transition-transform" viewBox="0 0 24 24">
                <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.46 8.76c-.95 0-1.72.77-1.72 1.72s.77 1.72 1.72 1.72 1.72-.77 1.72-1.72-.77-1.72-1.72-1.72M7.86 18.5V10.13H5.07V18.5h2.79Z" />
              </svg>
              <span>Connect on LinkedIn</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-90 group-hover/btn:translate-x-0.5 group-hover/btn:-translate-y-0.5 transition-transform" />
            </a>
          </div>
        </div>

        {/* Architecture & Engineering Highlights */}
        <h3 className="text-xs font-semibold tracking-wider uppercase text-stone-400 mb-3 flex items-center gap-2">
          <Layers className="w-4 h-4 text-amber-400" />
          <span>Core Engineering Principles</span>
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
          <div className="p-3.5 rounded-2xl bg-stone-950/40 border border-stone-800/70">
            <div className="flex items-center gap-2 text-stone-200 font-semibold text-xs mb-1">
              <Eye className="w-4 h-4 text-red-400 shrink-0" />
              <span>ORP Saccade Elimination</span>
            </div>
            <p className="text-[11px] text-stone-400 leading-relaxed">
              Dynamically computes the Optimal Recognition Point (30–35% into each
              word) and pins it to the focal reticle, eliminating ocular repositioning.
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-stone-950/40 border border-stone-800/70">
            <div className="flex items-center gap-2 text-stone-200 font-semibold text-xs mb-1">
              <Brain className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Cognitive Lingering Pauses</span>
            </div>
            <p className="text-[11px] text-stone-400 leading-relaxed">
              Multi-tiered delay engine extends pauses at commas, sentence ends,
              and numeric data so the brain assimilates complex ideas without falling behind.
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-stone-950/40 border border-stone-800/70">
            <div className="flex items-center gap-2 text-stone-200 font-semibold text-xs mb-1">
              <Zap className="w-4 h-4 text-blue-400 shrink-0" />
              <span>High-Frequency Drift-Free Engine</span>
            </div>
            <p className="text-[11px] text-stone-400 leading-relaxed">
              Self-correcting `performance.now()` scheduler prevents timer lag and
              frame skipping, delivering rock-solid pacing from 150 to 1,500 WPM.
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-stone-950/40 border border-stone-800/70">
            <div className="flex items-center gap-2 text-stone-200 font-semibold text-xs mb-1">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Secure Cloud Firestore Sync</span>
            </div>
            <p className="text-[11px] text-stone-400 leading-relaxed">
              Google-authenticated private cloud backend with automatic document
              chunking, cross-device bookmarking, and session analytics.
            </p>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="pt-4 border-t border-stone-800/80 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-stone-400">
          <div className="flex items-center gap-1.5">
            <span>Engineered with</span>
            <Heart className="w-3.5 h-3.5 text-red-500 fill-red-500" />
            <span>by Malcolm Baldwin</span>
          </div>

          <div className="text-[11px] text-stone-500">
            FocalPoint RSVP Engine • Production Release
          </div>
        </div>
      </div>
    </div>
  );
};
