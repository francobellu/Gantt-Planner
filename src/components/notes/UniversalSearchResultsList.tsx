import React, { useEffect, useRef } from 'react';
import {
  Calendar,
  FileText,
  FolderKanban,
  Plus,
  Rocket,
  Search,
  X,
} from 'lucide-react';
import type {
  ParsedBooleanQuery,
  SearchPositiveTerm,
  UniversalSearchCategory,
  UniversalSearchResult,
  UniversalSearchSource,
} from '../../utils/universalSearchEngine';
import { findTextMatchesForTerms } from '../../utils/universalSearchEngine';

const SOURCE_META: Record<
  UniversalSearchSource,
  { label: string; cls: string; icon: React.ReactNode }
> = {
  release: {
    label: 'REL',
    cls: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
    icon: <Rocket className="w-3 h-3 shrink-0 text-emerald-600 dark:text-emerald-400" />,
  },
  project: {
    label: 'PROY',
    cls: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800',
    icon: <FolderKanban className="w-3 h-3 shrink-0 text-indigo-600 dark:text-indigo-400" />,
  },
  task: {
    label: 'TAREA',
    cls: 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800',
    icon: <span className="text-[11px] leading-none shrink-0">✅</span>,
  },
  milestone: {
    label: 'HITO',
    cls: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800',
    icon: <span className="text-[11px] leading-none shrink-0 text-amber-600">◆</span>,
  },
  note: {
    label: 'NOTA',
    cls: 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700',
    icon: <FileText className="w-3 h-3 shrink-0 text-[#6B6B66] dark:text-zinc-400" />,
  },
  calendar: {
    label: 'CAL',
    cls: 'bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800',
    icon: <Calendar className="w-3 h-3 shrink-0 text-violet-600 dark:text-violet-400" />,
  },
};

function renderHighlightedTitle(
  text: string,
  positiveTerms: readonly SearchPositiveTerm[]
): React.ReactNode {
  if (!positiveTerms.length) return text;
  const ranges = findTextMatchesForTerms(text, positiveTerms);
  if (!ranges.length) return text;
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  ranges.forEach((r, idx) => {
    if (r.start > cursor) {
      parts.push(<React.Fragment key={`t-${idx}`}>{text.slice(cursor, r.start)}</React.Fragment>);
    }
    parts.push(
      <mark
        key={`m-${idx}`}
        className="bg-amber-200/90 dark:bg-amber-500/35 text-inherit rounded-[2px] px-0.5"
      >
        {text.slice(r.start, r.end)}
      </mark>
    );
    cursor = r.end;
  });
  if (cursor < text.length) {
    parts.push(<React.Fragment key="t-end">{text.slice(cursor)}</React.Fragment>);
  }
  return parts;
}

export interface UniversalSearchResultsListProps {
  query: string;
  onChangeQuery: (q: string) => void;
  parsed: ParsedBooleanQuery;
  category: UniversalSearchCategory;
  onChangeCategory: (cat: UniversalSearchCategory) => void;
  countsByCategory: Record<UniversalSearchCategory, number>;
  results: UniversalSearchResult[];
  totalOccurrences: number;
  selectedId: string | null;
  onSelectResult: (docId: string) => void;
  onCreateNoteFromQuery: (title: string) => void;
  onCloseUniversalSearch: () => void;
  searchInputRef: React.RefObject<HTMLInputElement>;
  width: number;
}

export const UniversalSearchResultsList: React.FC<UniversalSearchResultsListProps> = ({
  query,
  onChangeQuery,
  parsed,
  category,
  onChangeCategory,
  countsByCategory,
  results,
  totalOccurrences,
  selectedId,
  onSelectResult,
  onCreateNoteFromQuery,
  onCloseUniversalSearch,
  searchInputRef,
  width,
}) => {
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!selectedId || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>(
      `[data-search-doc-id="${CSS.escape(selectedId)}"]`
    );
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [selectedId]);

  const categories: Array<{ id: UniversalSearchCategory; label: string }> = [
    { id: 'all', label: 'Todos' },
    { id: 'planning', label: 'Planif.' },
    { id: 'notes', label: 'Notas' },
    { id: 'calendar', label: 'Calend.' },
  ];

  const trimmedQuery = query.trim();

  return (
    <aside
      data-testid="universal-search-left-pane"
      style={{ width: Math.max(300, width) }}
      className="h-full shrink-0 border-r border-[#E2E2DC] dark:border-[#2C2C2A] bg-[#F5F5F2] dark:bg-[#1E1E1D] flex flex-col select-none"
    >
      {/* Header + Close / Exit Universal Search */}
      <div className="px-3 pt-2.5 pb-1.5 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#191918] dark:text-[#F0F0ED]">
          <Search className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
          <span>Búsqueda Universal</span>
          <span className="px-1 py-0.2 rounded bg-black/[0.06] dark:bg-white/[0.08] font-mono text-[9.5px] text-[#6B6B66] dark:text-zinc-400">
            ⌘⇧F
          </span>
        </div>
        <button
          type="button"
          data-testid="universal-search-close-btn"
          onClick={onCloseUniversalSearch}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] text-[11px] text-[#6B6B66] dark:text-zinc-400 hover:bg-black/[0.06] dark:hover:bg-white/[0.08] hover:text-[#191918] dark:hover:text-white cursor-pointer transition"
          title="Volver al árbol de Notas (Esc)"
        >
          <span>Árbol</span>
          <X className="w-3 h-3" />
        </button>
      </div>

      {/* Universal Boolean Search Input */}
      <div className="px-2.5 pb-2 shrink-0 space-y-1.5">
        <div className="flex items-center gap-1.5 px-2.5 h-[34px] rounded-[7px] bg-white dark:bg-[#262625] border border-[#D4D4CD] dark:border-[#3A3A38] focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/20 transition">
          <Search className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
          <input
            ref={searchInputRef}
            type="text"
            data-testid="universal-search-input"
            value={query}
            onChange={(e) => onChangeQuery(e.target.value)}
            placeholder='Buscar… "frase exacta", AND, OR, -excluir'
            autoFocus
            className="flex-1 min-w-0 bg-transparent text-[13px] text-[#191918] dark:text-[#ECECE9] placeholder-[#9B9A97] dark:placeholder-[#7A7975] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              data-testid="universal-search-clear-btn"
              onClick={() => {
                onChangeQuery('');
                searchInputRef.current?.focus();
              }}
              className="p-0.5 text-[#8A8A84] hover:text-[#191918] dark:hover:text-white cursor-pointer"
              title="Limpiar búsqueda"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Active syntax hints / warning */}
        <div className="flex items-center justify-between gap-1 px-0.5 text-[10px] text-[#787774] dark:text-[#969590]">
          <div className="flex items-center gap-1 flex-wrap">
            {parsed.hasExactPhrase && (
              <span className="px-1 py-0 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-mono">
                "exacta"
              </span>
            )}
            {parsed.hasBooleanOperators && (
              <span className="px-1 py-0 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-mono">
                AND/OR
              </span>
            )}
            {parsed.hasNegation && (
              <span className="px-1 py-0 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-mono">
                NOT
              </span>
            )}
            {parsed.warning ? (
              <span className="text-amber-600 dark:text-amber-400 font-medium">
                ⚠ {parsed.warning}
              </span>
            ) : !trimmedQuery ? (
              <span>Todos los elementos · ↑↓ navegar · F3 ocurrencia</span>
            ) : null}
          </div>
          <span
            data-testid="universal-search-summary-count"
            className="font-mono shrink-0"
          >
            {results.length} {results.length === 1 ? 'elem.' : 'elems.'}
            {trimmedQuery && totalOccurrences > 0 ? ` · ${totalOccurrences} coinc.` : ''}
          </span>
        </div>

        {/* Category Filter Pills */}
        <div
          data-testid="universal-search-category-pills"
          className="grid grid-cols-4 gap-1 pt-0.5"
        >
          {categories.map((cat) => {
            const active = category === cat.id;
            const count = countsByCategory[cat.id];
            return (
              <button
                key={cat.id}
                type="button"
                data-testid={`universal-search-cat-${cat.id}`}
                onClick={() => onChangeCategory(cat.id)}
                className={`px-1.5 py-1 rounded-[5px] text-[10.5px] font-medium flex items-center justify-center gap-1 transition cursor-pointer ${
                  active
                    ? 'bg-[#191918] dark:bg-[#ECECE9] text-white dark:text-[#191918] font-semibold'
                    : 'bg-black/[0.045] dark:bg-white/[0.05] text-[#55544E] dark:text-[#A5A4A0] hover:bg-black/[0.08] dark:hover:bg-white/[0.09]'
                }`}
              >
                <span className="truncate">{cat.label}</span>
                <span className="font-mono text-[9.5px] opacity-75">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Results List */}
      <div
        ref={listRef}
        data-testid="universal-search-results-list"
        className="flex-1 overflow-y-auto px-2 pb-3 space-y-1"
      >
        {results.length === 0 ? (
          <div className="px-3 py-8 text-center space-y-3">
            <p className="text-xs text-[#6B6B66] dark:text-zinc-400">
              Sin resultados para <strong className="text-[#191918] dark:text-zinc-100">&ldquo;{trimmedQuery}&rdquo;</strong>
            </p>
            {trimmedQuery && (
              <button
                type="button"
                data-testid="universal-search-create-note-btn"
                onClick={() => onCreateNoteFromQuery(trimmedQuery.replace(/^"+|"+$/g, ''))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer transition shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Crear nota &ldquo;{trimmedQuery.slice(0, 28)}&rdquo;</span>
              </button>
            )}
          </div>
        ) : (
          results.map((res) => {
            const { doc } = res;
            const isSelected = selectedId === doc.id;
            const meta = SOURCE_META[doc.source];
            return (
              <button
                key={doc.id}
                type="button"
                data-search-doc-id={doc.id}
                data-testid={`universal-search-result-${doc.id}`}
                onClick={() => onSelectResult(doc.id)}
                className={`w-full text-left px-2.5 py-2 rounded-[7px] border transition cursor-pointer space-y-1 ${
                  isSelected
                    ? 'bg-white dark:bg-[#2A2A28] border-indigo-400 dark:border-indigo-600 shadow-xs'
                    : 'bg-transparent border-transparent hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  {meta.icon}
                  <span
                    className={`px-1 py-0 rounded-[3px] text-[9px] font-mono font-bold border shrink-0 ${meta.cls}`}
                  >
                    {meta.label}
                  </span>
                  {doc.code && (
                    <span className="font-mono text-[10px] font-semibold text-[#55544E] dark:text-zinc-300 shrink-0 max-w-[82px] truncate">
                      {doc.code}
                    </span>
                  )}
                  <span className="flex-1 min-w-0 text-[12.5px] font-semibold text-[#191918] dark:text-[#F0F0ED] truncate">
                    {renderHighlightedTitle(doc.title, parsed.positiveTerms)}
                  </span>
                  {res.matchCount > 0 && (
                    <span
                      data-testid={`universal-search-match-count-${doc.id}`}
                      className="px-1.5 py-0 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300/70 dark:border-amber-800 text-[9.5px] font-mono font-bold shrink-0"
                    >
                      {res.matchCount}
                    </span>
                  )}
                </div>

                {(res.snippetBefore || res.snippetMatch || res.snippetAfter) && (
                  <p className="text-[11px] leading-snug text-[#6B6B66] dark:text-[#989792] line-clamp-2 break-words">
                    {res.snippetBefore}
                    {res.snippetMatch && (
                      <mark className="bg-amber-200/95 dark:bg-amber-500/40 text-[#0C0C09] dark:text-white font-semibold rounded-[2px] px-0.5">
                        {res.snippetMatch}
                      </mark>
                    )}
                    {res.snippetAfter}
                  </p>
                )}
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
};
