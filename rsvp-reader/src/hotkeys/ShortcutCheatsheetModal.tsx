import React, { useEffect } from 'react';
import {
  DEFAULT_SHORTCUT_DEFINITIONS,
  DEFAULT_GESTURE_DEFINITIONS,
  type ShortcutCategory,
  type ShortcutDefinition,
  type GestureDefinition,
} from './useHotkeys';

export interface ShortcutCheatsheetModalProps {
  /** Whether the modal is open. Defaults to true when rendered conditionally. */
  isOpen?: boolean;
  /** Alias for isOpen. */
  open?: boolean;
  /** Callback invoked when the user closes the modal. */
  onClose: () => void;
  /** Optional custom shortcut definitions list. */
  shortcuts?: ShortcutDefinition[];
  /** Optional custom touch/mouse gesture definitions list. */
  gestures?: GestureDefinition[];
}

const CATEGORY_METADATA: Record<
  ShortcutCategory,
  { title: string; subtitle: string; badgeColor: string }
> = {
  playback: {
    title: 'Playback Controls',
    subtitle: 'Start, pause, and reset your active RSVP reading stream',
    badgeColor: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  },
  navigation: {
    title: 'Word & Boundary Navigation',
    subtitle: 'Step through words, sentences, paragraphs, and bookmarks',
    badgeColor: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
  },
  speed: {
    title: 'Velocity & WPM Pacing',
    subtitle: 'Fine-tune reading speed in real time without losing focus',
    badgeColor: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  },
  view: {
    title: 'View & Interface',
    subtitle: 'Distraction-free theatre mode, context drawer, and overlays',
    badgeColor: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
  },
};

const CATEGORY_ORDER: ShortcutCategory[] = ['playback', 'navigation', 'speed', 'view'];

export const ShortcutCheatsheetModal: React.FC<ShortcutCheatsheetModalProps> = ({
  isOpen,
  open,
  onClose,
  shortcuts = DEFAULT_SHORTCUT_DEFINITIONS,
  gestures = DEFAULT_GESTURE_DEFINITIONS,
}) => {
  const visible = isOpen ?? open ?? true;

  useEffect(() => {
    if (!visible) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visible, onClose]);

  if (!visible) {
    return null;
  }

  const groupedShortcuts: Record<ShortcutCategory, ShortcutDefinition[]> = {
    playback: [],
    navigation: [],
    speed: [],
    view: [],
  };

  for (const item of shortcuts) {
    if (groupedShortcuts[item.category]) {
      groupedShortcuts[item.category].push(item);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcut-cheatsheet-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="relative w-full max-w-4xl rounded-2xl border border-zinc-800 bg-zinc-950 text-zinc-100 shadow-2xl overflow-hidden my-8"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800/80 px-6 py-4 bg-zinc-900/50">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-500/10 border border-red-500/30 text-red-400">
              <svg
                className="h-5 w-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="2" y="4" width="20" height="16" rx="2" />
                <path d="M6 8h.01M10 8h.01M14 8h.01M18 8h.01M8 12h.01M12 12h.01M16 12h.01M7 16h10" />
              </svg>
            </div>
            <div>
              <h2
                id="shortcut-cheatsheet-title"
                className="text-lg font-semibold tracking-tight text-zinc-100"
              >
                Keyboard Shortcuts &amp; Touch Gestures
              </h2>
              <p className="text-xs text-zinc-400">
                Precision controls for hands-on-keyboard speed reading (automatically disabled inside text inputs)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts modal"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700/80 bg-zinc-800/70 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-700 hover:text-white transition-colors"
          >
            <span>Close</span>
            <kbd className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400 border border-zinc-700">
              Esc
            </kbd>
          </button>
        </div>

        {/* Body */}
        <div className="max-h-[75vh] overflow-y-auto p-6 space-y-6">
          {/* 2x2 Grid of Keyboard Shortcut Categories */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {CATEGORY_ORDER.map((category) => {
              const meta = CATEGORY_METADATA[category];
              const items = groupedShortcuts[category];
              return (
                <section
                  key={category}
                  aria-label={meta.title}
                  className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 p-4 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <h3 className="text-sm font-semibold text-zinc-100">{meta.title}</h3>
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider ${meta.badgeColor}`}
                      >
                        {category}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 mb-3">{meta.subtitle}</p>

                    <ul className="divide-y divide-zinc-800/60">
                      {items.map((shortcut) => (
                        <li
                          key={shortcut.id}
                          className="py-2.5 first:pt-1 last:pb-0 flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-zinc-200">
                              {shortcut.label}
                            </div>
                            <div className="text-[11px] text-zinc-400 leading-snug mt-0.5">
                              {shortcut.description}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1 pt-0.5">
                            {shortcut.keys.map((keyLabel, idx) => (
                              <React.Fragment key={`${shortcut.id}-${keyLabel}-${idx}`}>
                                {idx > 0 && (
                                  <span className="text-[10px] text-zinc-500 font-medium">+</span>
                                )}
                                <kbd className="inline-flex min-w-[1.75rem] items-center justify-center rounded-md border border-zinc-700 bg-zinc-800/90 px-2 py-1 font-mono text-xs font-semibold text-zinc-100 shadow-inner">
                                  {keyLabel}
                                </kbd>
                              </React.Fragment>
                            ))}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                </section>
              );
            })}
          </div>

          {/* Touch & Mouse Scrubbing Gestures */}
          <section
            aria-label="Touch & Mouse Gestures"
            className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 p-4"
          >
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-sm font-semibold text-zinc-100">
                  Touch, Trackpad &amp; Mouse Wheel Gestures
                </h3>
                <p className="text-xs text-zinc-400">
                  Direct stage interactions for mobile, tablet, and trackpad scrubbing
                </p>
              </div>
              <span className="inline-flex items-center rounded-full border border-rose-500/30 bg-rose-500/15 px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-rose-300">
                Gestures
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {gestures.map((g) => (
                <div
                  key={g.id}
                  className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-3 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-xs font-semibold text-zinc-200">{g.label}</span>
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300 border border-zinc-700/70">
                        {g.gesture}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 leading-snug">{g.description}</p>
                  </div>
                  <div className="mt-2 pt-1.5 border-t border-zinc-800/60 flex items-center justify-between text-[10px] text-zinc-500">
                    <span>Active Zone:</span>
                    <span className="font-medium text-zinc-300">{g.zone}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 bg-zinc-900/50 px-6 py-3 text-xs text-zinc-400">
          <span>
            Tip: Hold <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] text-zinc-200 border border-zinc-700">←</kbd> or{' '}
            <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] text-zinc-200 border border-zinc-700">→</kbd> to smoothly accelerate scrubbing speed up to 10x.
          </span>
          <span>
            Press <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] text-zinc-200 border border-zinc-700">?</kbd> anytime to toggle
          </span>
        </div>
      </div>
    </div>
  );
};

export default ShortcutCheatsheetModal;
