import React from 'react';
import {
  ArrowUpRight,
  Calendar,
  ChevronDown,
  ChevronUp,
  FilePlus2,
} from 'lucide-react';
import type {
  SearchPositiveTerm,
  UniversalSearchDocument,
  UniversalSearchResult,
} from '../../utils/universalSearchEngine';
import { findTextMatchesForTerms } from '../../utils/universalSearchEngine';

function renderHighlightedInline(
  text: string,
  positiveTerms: readonly SearchPositiveTerm[],
  keyPrefix: string
): React.ReactNode {
  if (!text || positiveTerms.length === 0) return text;
  const ranges = findTextMatchesForTerms(text, positiveTerms);
  if (ranges.length === 0) return text;
  const out: React.ReactNode[] = [];
  let cursor = 0;
  ranges.forEach((r, i) => {
    if (r.start > cursor) {
      out.push(
        <React.Fragment key={`${keyPrefix}-t-${i}`}>{text.slice(cursor, r.start)}</React.Fragment>
      );
    }
    out.push(
      <mark
        key={`${keyPrefix}-m-${i}`}
        className="bg-amber-200/85 dark:bg-amber-500/35 text-inherit rounded-[2px] px-0.5"
      >
        {text.slice(r.start, r.end)}
      </mark>
    );
    cursor = r.end;
  });
  if (cursor < text.length) {
    out.push(<React.Fragment key={`${keyPrefix}-end`}>{text.slice(cursor)}</React.Fragment>);
  }
  return out;
}

export interface SearchContextBannerProps {
  result: UniversalSearchResult | null;
  positiveTerms: readonly SearchPositiveTerm[];
  activeMatchIdx: number;
  matchCount: number;
  onChangeActiveMatchIdx: (nextIdx: number) => void;
  onCreateLinkedNoteForDoc?: (doc: UniversalSearchDocument) => void;
  onNavigateToEntity?: (doc: UniversalSearchDocument) => void;
  onOpenCalendar?: () => void;
}

export const SearchContextBanner: React.FC<SearchContextBannerProps> = ({
  result,
  positiveTerms,
  activeMatchIdx,
  matchCount,
  onChangeActiveMatchIdx,
  onCreateLinkedNoteForDoc,
  onNavigateToEntity,
  onOpenCalendar,
}) => {
  if (!result && positiveTerms.length === 0) return null;

  const doc = result?.doc ?? null;
  const clampedActive =
    matchCount > 0 ? Math.max(0, Math.min(activeMatchIdx, matchCount - 1)) : 0;

  const goNext = () => {
    if (matchCount <= 0) return;
    onChangeActiveMatchIdx((clampedActive + 1) % matchCount);
  };
  const goPrev = () => {
    if (matchCount <= 0) return;
    onChangeActiveMatchIdx((clampedActive - 1 + matchCount) % matchCount);
  };

  const canNavigateToCronograma = Boolean(
    doc &&
      (doc.source === 'release' ||
        doc.source === 'project' ||
        doc.source === 'task' ||
        doc.source === 'milestone' ||
        doc.source === 'calendar')
  );

  return (
    <div
      data-testid="universal-search-detail-pane"
      className="shrink-0 border-b border-[#E6E6E0] dark:border-[#2C2C2A] bg-[#FAFAF8] dark:bg-[#1E1E1D] px-4 py-2 space-y-2"
    >
      {/* Row 1: Occurrence Navigator + Quick Entity Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div
          data-testid="universal-search-occurrence-nav"
          className="flex items-center gap-1.5 min-w-0"
        >
          {matchCount > 0 ? (
            <>
              <span
                data-testid="universal-search-occurrence-counter"
                className="px-2 py-0.5 rounded-[5px] bg-amber-100 dark:bg-amber-950/70 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 font-mono font-semibold text-[11px]"
              >
                {clampedActive + 1} / {matchCount}
              </span>
              <button
                type="button"
                data-testid="universal-search-prev-match-btn"
                onClick={goPrev}
                className="p-1 rounded-[5px] border border-[#D8D8D2] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer transition"
                title="Ocurrencia anterior (Shift+F3 o ⌘⇧G)"
                aria-label="Ocurrencia anterior"
              >
                <ChevronUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                data-testid="universal-search-next-match-btn"
                onClick={goNext}
                className="p-1 rounded-[5px] border border-[#D8D8D2] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer transition"
                title="Siguiente ocurrencia (F3 o ⌘G)"
                aria-label="Siguiente ocurrencia"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              <span className="hidden md:inline text-[10.5px] text-[#8A8A84] dark:text-zinc-500 ml-1">
                F3 / ⌘G siguiente · Shift+F3 anterior
              </span>
            </>
          ) : positiveTerms.length > 0 ? (
            (() => {
              const titleHasMatch =
                Boolean(doc?.title) &&
                findTextMatchesForTerms(doc!.title, positiveTerms).length > 0;
              const codeHasMatch =
                Boolean(doc?.code) &&
                findTextMatchesForTerms(doc!.code!, positiveTerms).length > 0;
              const metaHasMatch = Boolean(
                doc?.metadataFields.some(
                  (m) => findTextMatchesForTerms(m.value, positiveTerms).length > 0
                )
              );
              const snippetText = result
                ? `${result.snippetBefore}${result.snippetMatch}${result.snippetAfter}`.trim()
                : '';
              const snippetHasMatch =
                Boolean(snippetText) &&
                findTextMatchesForTerms(snippetText, positiveTerms).length > 0;

              if (titleHasMatch && doc) {
                return (
                  <span
                    data-testid="universal-search-match-source"
                    className="inline-flex items-center flex-wrap gap-1.5 text-[11px] text-amber-800 dark:text-amber-300 font-medium min-w-0"
                  >
                    <span className="shrink-0">Coincidencia en nombre:</span>
                    <span className="px-1.5 py-0.5 rounded-[4px] bg-white dark:bg-zinc-900 border border-amber-300/80 dark:border-amber-800 text-[#191918] dark:text-zinc-100 font-semibold break-words">
                      {renderHighlightedInline(doc.title, positiveTerms, 'banner-title')}
                    </span>
                  </span>
                );
              }
              if (metaHasMatch || codeHasMatch) {
                return (
                  <span
                    data-testid="universal-search-match-source"
                    className="text-[11px] text-amber-700 dark:text-amber-300/90 font-medium"
                  >
                    Coincidencia en metadatos (resaltada abajo)
                  </span>
                );
              }
              if (snippetHasMatch) {
                return (
                  <span
                    data-testid="universal-search-match-source"
                    className="inline-flex items-center flex-wrap gap-1.5 text-[11px] text-amber-800 dark:text-amber-300 font-medium min-w-0"
                  >
                    <span className="shrink-0">Coincidencia en descripción:</span>
                    <span className="px-1.5 py-0.5 rounded-[4px] bg-white dark:bg-zinc-900 border border-amber-300/80 dark:border-amber-800 text-[#191918] dark:text-zinc-100 break-words">
                      {renderHighlightedInline(snippetText, positiveTerms, 'banner-desc')}
                    </span>
                  </span>
                );
              }
              return (
                <span
                  data-testid="universal-search-match-source"
                  className="text-[11px] text-amber-700 dark:text-amber-300/90 font-medium"
                >
                  Coincidencia en título o metadatos
                </span>
              );
            })()
          ) : (
            <span className="text-[11px] text-[#8A8A84] dark:text-zinc-400 truncate">
              {doc?.subtitle || 'Edición en vivo'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {doc && !doc.linkedNoteId && doc.category === 'planning' && onCreateLinkedNoteForDoc && (
            <button
              type="button"
              data-testid="universal-search-create-linked-note-btn"
              onClick={() => onCreateLinkedNoteForDoc(doc)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer transition"
              title="Crear y abrir nota de seguimiento para este elemento"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Crear seguimiento</span>
            </button>
          )}

          {doc && canNavigateToCronograma && onNavigateToEntity && (
            <button
              type="button"
              data-testid="universal-search-goto-gantt-btn"
              onClick={() => onNavigateToEntity(doc)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] border border-[#D8D8D2] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 text-[#191918] dark:text-zinc-100 font-medium cursor-pointer transition"
              title="Abrir elemento en el Cronograma (⌘Enter)"
            >
              <span>Ir al Cronograma</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}

          {doc?.source === 'calendar' && onOpenCalendar && (
            <button
              type="button"
              data-testid="universal-search-goto-calendar-btn"
              onClick={onOpenCalendar}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] border border-violet-300 dark:border-violet-800 bg-violet-50 dark:bg-violet-950/40 hover:bg-violet-100 dark:hover:bg-violet-900/50 text-violet-700 dark:text-violet-300 font-medium cursor-pointer transition"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Calendario</span>
            </button>
          )}
        </div>
      </div>

      {/* Row 2: Compact Metadata Strip (for Planning / Calendar items) */}
      {doc && doc.source !== 'note' && doc.metadataFields.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {doc.code && (
            <span className="inline-flex items-center px-1.5 py-0.5 rounded-[4px] bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 font-mono text-[10.5px] font-bold">
              {renderHighlightedInline(doc.code, positiveTerms, 'code')}
            </span>
          )}
          {doc.metadataFields.map((m, idx) => (
            <span
              key={`${m.label}-${idx}`}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] bg-white dark:bg-zinc-900 border border-[#E6E6E0] dark:border-zinc-800 text-[10.5px]"
            >
              <span className="font-semibold text-[#6B6B66] dark:text-zinc-400">{m.label}:</span>
              <span className="text-[#191918] dark:text-zinc-200">
                {renderHighlightedInline(m.value, positiveTerms, `meta-${idx}`)}
              </span>
            </span>
          ))}
        </div>
      )}

      {/* Row 3: Calendar Event Context Card (above the editable source note) */}
      {doc?.source === 'calendar' && doc.calendarEntry && (
        <div
          data-testid="universal-search-calendar-context-card"
          className="rounded-[6px] border border-violet-200 dark:border-violet-800/70 bg-violet-50/70 dark:bg-violet-950/25 px-3 py-2 text-xs space-y-1"
        >
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-violet-900 dark:text-violet-200">
            <Calendar className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
            <span>Evento de Calendario</span>
            <span className="font-mono px-1.5 py-0.2 rounded bg-white/80 dark:bg-violet-900/50 border border-violet-200 dark:border-violet-700">
              {doc.calendarEntry.isoDate}
            </span>
            {doc.calendarEntry.qgCode && (
              <span className="font-mono px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200">
                ◆ {doc.calendarEntry.qgCode}
              </span>
            )}
            {doc.calendarEntry.releaseCode && (
              <span className="font-mono px-1.5 py-0.2 rounded bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200">
                🚀 {doc.calendarEntry.releaseCode}
              </span>
            )}
          </div>
          {doc.calendarEntry.contextText && (
            <p className="text-[11.5px] text-[#37352F] dark:text-zinc-200 leading-snug">
              {renderHighlightedInline(doc.calendarEntry.contextText, positiveTerms, 'cal-ctx')}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
