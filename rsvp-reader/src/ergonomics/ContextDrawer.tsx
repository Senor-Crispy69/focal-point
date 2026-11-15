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
        <span className="opacity-85">{suffix}</span>
      </>
    );
  };

  return (
    <aside
      aria-label="Surrounding Context Drawer"
      data-testid="context-drawer"
      className="w-full max-w-3xl mx-auto rounded-2xl border border-zinc-800/80 bg-zinc-900/95 text-zinc-100 shadow-2xl backdrop-blur-md overflow-hidden transition-all"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-zinc-800/80 bg-zinc-950/50">
        <div className="flex items-center gap-2.5 min-w-0">
          <BookOpen className="w-4 h-4 shrink-0 text-amber-400" />
          <div className="truncate">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold tracking-tight text-zinc-100">
                Surrounding Context
              </span>
              {currentChapterTitle && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300 truncate max-w-[200px]">
                  {currentChapterTitle}
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-400">
              {tokens.length > 0 ? (
                <>
                  Showing words{' '}
                  <span className="font-mono text-zinc-200">{contextWindow.startIndex + 1}</span>
                  {' – '}
                  <span className="font-mono text-zinc-200">{contextWindow.endIndex + 1}</span> of{' '}
                  <span className="font-mono text-zinc-200">{tokens.length}</span>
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
            <span className="hidden sm:inline-flex items-center gap-1 text-xs font-mono px-2.5 py-1 rounded-md bg-zinc-800/90 text-zinc-300">
              <Crosshair className="w-3.5 h-3.5 text-red-400" />
              Word #{contextWindow.activeIndex + 1}
            </span>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close context drawer"
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Surrounding Text Body */}
      <div className="max-h-72 overflow-y-auto px-5 py-4 space-y-3.5 text-base leading-relaxed select-none">
        {paragraphGroups.length === 0 ? (
          <p className="text-sm text-zinc-500 italic text-center py-6">
            Load or select a document to inspect surrounding context words.
          </p>
        ) : (
          paragraphGroups.map((group, groupIdx) => {
            const firstTokenIndex = group[0]?.index ?? groupIdx;
            return (
              <p
                key={`context-para-${firstTokenIndex}`}
                data-paragraph-index={group[0]?.paragraphIndex ?? groupIdx}
                className="text-zinc-300 leading-7 tracking-wide"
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
                        className={`inline rounded px-1 py-0.5 mx-0.5 text-left transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-red-500/20 text-white font-semibold border'
                            : 'hover:bg-zinc-800/90 hover:text-white text-zinc-300'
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
      <div className="flex items-center justify-between px-5 py-2.5 border-t border-zinc-800/70 bg-zinc-950/40 text-xs text-zinc-400">
        <span>Click any word to jump directly to that position</span>
        {isBionic && (
          <span className="font-medium text-amber-400/90">Bionic Fixation Active</span>
        )}
      </div>
    </aside>
  );
};

export default ContextDrawer;
