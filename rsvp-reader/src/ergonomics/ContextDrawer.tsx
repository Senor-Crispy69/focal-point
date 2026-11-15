import React, { useEffect, useMemo, useRef } from 'react';
import { BookOpen, Crosshair, X } from 'lucide-react';
import { RSVPSettings, RSVPToken } from '../types/rsvp';
import { stripTokenConversionSymbols } from '../conversions/textConverter';
import { getContextWindow, splitBionicWord } from './orpEngine';

export interface ContextDrawerProps {
  tokens: RSVPToken[];
  currentWordIndex: number;
  settings?: Partial<RSVPSettings>;
  bionicModeEnabled?: boolean;
  isOpen?: boolean;
  onClose?: () => void;
  seekToIndex?: (index: number) => void;
  onSeekToIndex?: (index: number) => void;
  onSelectWord?: (index: number) => void;
  radius?: number;
  documentTitle?: string;
  currentChapterTitle?: string;
}

export const ContextDrawer: React.FC<ContextDrawerProps> = ({
  tokens,
  currentWordIndex,
  settings,
  bionicModeEnabled,
  isOpen = true,
  onClose,
  seekToIndex,
  onSeekToIndex,
  onSelectWord,
  radius = 50,
  documentTitle,
  currentChapterTitle,
}) => {
  const activeWordRef = useRef<HTMLButtonElement | null>(null);

  const isBionic = bionicModeEnabled ?? settings?.bionicModeEnabled ?? false;
  const useSymbols = settings?.useConversionSymbols !== false;
  const accentColor = settings?.orpAccentColor ?? '#FF3B30';

  const contextWindow = useMemo(
    () => getContextWindow(tokens, currentWordIndex, radius),
    [tokens, currentWordIndex, radius]
  );

  // Group window tokens into paragraphs respecting paragraphIndex and isParagraphStart
  const paragraphGroups = useMemo(() => {
    const groups: RSVPToken[][] = [];
    let currentGroup: RSVPToken[] = [];

    for (let i = 0; i < contextWindow.tokens.length; i++) {
      const token = contextWindow.tokens[i];
      const prevToken = i > 0 ? contextWindow.tokens[i - 1] : null;
      const startsNewParagraph =
        i > 0 &&
        (token.isParagraphStart ||
          (prevToken !== null &&
            (prevToken.isParagraphEnd || token.paragraphIndex !== prevToken.paragraphIndex)));

      if (startsNewParagraph && currentGroup.length > 0) {
        groups.push(currentGroup);
        currentGroup = [token];
      } else {
        currentGroup.push(token);
      }
    }

    if (currentGroup.length > 0) {
      groups.push(currentGroup);
    }

    return groups;
  }, [contextWindow.tokens]);

  useEffect(() => {
    if (isOpen && activeWordRef.current && typeof activeWordRef.current.scrollIntoView === 'function') {
      activeWordRef.current.scrollIntoView({
        block: 'nearest',
        behavior: 'smooth',
      });
    }
  }, [isOpen, contextWindow.activeIndex]);

  if (!isOpen) {
    return null;
  }

  const handleWordClick = (wordIndex: number) => {
    seekToIndex?.(wordIndex);
    onSeekToIndex?.(wordIndex);
    onSelectWord?.(wordIndex);
  };

  const renderWordContent = (token: RSVPToken) => {
    const displayRaw = useSymbols
      ? token.raw
      : stripTokenConversionSymbols(token.raw);

    if (!isBionic) {
      return displayRaw;
    }

    const usePrecomputed =
      useSymbols &&
      token.bionicPrefix !== undefined &&
      token.bionicSuffix !== undefined &&
      token.bionicPrefix + token.bionicSuffix === token.raw;

    const prefix = usePrecomputed
      ? token.bionicPrefix
      : splitBionicWord(displayRaw).bionicPrefix;
    const suffix = usePrecomputed
      ? token.bionicSuffix
      : splitBionicWord(displayRaw).bionicSuffix;

    return (
      <>
        <strong className="font-bold opacity-100">{prefix}</strong>
        <span className="opacity-95">{suffix}</span>
      </>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-end items-center bg-black/60 backdrop-blur-sm sm:px-4 sm:pt-6"
      role="dialog"
      aria-modal="true"
      aria-label="Surrounding Context Drawer"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose?.();
        }
      }}
      onTouchMove={(e) => e.stopPropagation()}
    >
      <aside
        aria-label="Surrounding Context Drawer"
        data-testid="context-drawer"
        className="w-full max-w-3xl mx-auto rounded-t-3xl sm:rounded-3xl border-t border border-neutral-800/60 backdrop-blur-md bg-neutral-900/80 text-neutral-100 shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)] transition-all duration-300 ease-out"
        onClick={(e) => e.stopPropagation()}
      >
        {/* iOS Drag Handle Pill */}
        <div className="pt-1.5 pb-0.5 shrink-0">
          <div className="w-10 h-1 bg-neutral-600 rounded-full mx-auto my-2" />
        </div>

        {/* Sheet Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3 border-b border-neutral-800/60 bg-neutral-900/60">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
              <BookOpen className="w-4 h-4 shrink-0" />
            </div>
            <div className="truncate">
              <div className="flex items-center gap-2">
                <span className="text-sm sm:text-base font-semibold tracking-tight text-neutral-100">
                  Surrounding Context
                </span>
                {currentChapterTitle && (
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-neutral-800 border border-neutral-800/60 text-neutral-300 truncate max-w-[200px]">
                    {currentChapterTitle}
                  </span>
                )}
              </div>
              <p className="text-xs text-neutral-400">
                {tokens.length > 0 ? (
                  <>
                    Showing words{' '}
                    <span className="font-mono text-neutral-200">{contextWindow.startIndex + 1}</span>
                    {' – '}
                    <span className="font-mono text-neutral-200">{contextWindow.endIndex + 1}</span> of{' '}
                    <span className="font-mono text-neutral-200">{tokens.length}</span>
                    {documentTitle ? ` • ${documentTitle}` : ''}
                  </>
                ) : (
                  'No active document loaded'
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {tokens.length > 0 && (
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-mono px-3 py-1.5 rounded-xl bg-neutral-800/80 border border-neutral-800/60 text-neutral-300">
                <Crosshair className="w-3.5 h-3.5 text-red-400" />
                Word #{contextWindow.activeIndex + 1}
              </span>
            )}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close context drawer"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-full bg-neutral-800/80 border border-neutral-800/60 text-neutral-300 hover:text-white hover:bg-neutral-700 active:scale-95 transition-all"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* Surrounding Text Body */}
        <div
          className="max-h-[60dvh] sm:max-h-80 overflow-y-auto overscroll-contain touch-pan-y scroll-smooth px-5 py-4 space-y-3.5 text-base leading-relaxed select-text"
          data-scrollable="true"
          onTouchStart={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
        >
          {paragraphGroups.length === 0 ? (
            <p className="text-sm text-neutral-500 italic text-center py-6">
              Load or select a document to inspect surrounding context words.
            </p>
          ) : (
            paragraphGroups.map((group, groupIdx) => {
              const firstTokenIndex = group[0]?.index ?? groupIdx;
              return (
                <p
                  key={`context-para-${firstTokenIndex}`}
                  data-paragraph-index={group[0]?.paragraphIndex ?? groupIdx}
                  className="rounded-2xl border border-neutral-800/60 bg-neutral-950/50 p-3.5 text-neutral-300 leading-8 tracking-wide"
                >
                  {group.map((token) => {
                    const isActive = token.index === contextWindow.activeIndex;
                    return (
                      <React.Fragment key={token.index}>
                        <button
                          ref={isActive ? activeWordRef : null}
                          type="button"
                          onClick={() => handleWordClick(token.index)}
                          data-word-index={token.index}
                          data-active={isActive ? 'true' : 'false'}
                          aria-current={isActive ? 'true' : undefined}
                          title={`Jump to word #${token.index + 1}`}
                          style={
                            isActive
                              ? {
                                  borderColor: accentColor,
                                  boxShadow: `0 0 0 1px ${accentColor}`,
                                }
                              : undefined
                          }
                          className={`inline rounded-lg px-1.5 py-0.5 mx-0.5 text-left transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-red-500/20 text-white font-semibold border'
                              : 'hover:bg-neutral-800/90 hover:text-white text-neutral-300'
                          }`}
                        >
                          {renderWordContent(token)}
                        </button>{' '}
                      </React.Fragment>
                    );
                  })}
                </p>
              );
            })
          )}
        </div>

        {/* Footer Hint */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-neutral-800/60 bg-neutral-900/60 text-xs text-neutral-400">
          <span>Tap any word to jump directly to that position</span>
          <div className="flex items-center gap-3">
            {isBionic && (
              <span className="font-medium text-amber-400/90">Bionic Fixation Active</span>
            )}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-2xl border border-neutral-800/60 bg-neutral-800/80 px-4 py-1.5 text-xs font-semibold text-neutral-200 hover:bg-neutral-700 hover:text-white active:scale-95 transition-all"
              >
                Done
              </button>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
};

export default ContextDrawer;
