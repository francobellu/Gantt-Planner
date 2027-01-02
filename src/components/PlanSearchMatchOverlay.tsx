import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, Search, X } from 'lucide-react';
import type { SearchPositiveTerm } from '../utils/universalSearchEngine';
import {
  splitHighlightedSegments,
  type EntitySearchMatchSummary,
  type PlanSearchMatchField,
} from '../utils/planSearchHighlights';

export const SearchHighlightText: React.FC<{
  text: string;
  terms?: readonly SearchPositiveTerm[];
  markClassName?: string;
}> = ({
  text,
  terms,
  markClassName = 'bg-amber-200/90 dark:bg-amber-500/40 text-inherit rounded-[2px] px-0.5 font-semibold ring-1 ring-amber-400/60 dark:ring-amber-400/50',
}) => {
  if (!text) return null;
  if (!terms || terms.length === 0) return <>{text}</>;
  const segments = splitHighlightedSegments(text, terms);
  if (segments.length === 1 && !segments[0].highlight) return <>{text}</>;
  return (
    <>
      {segments.map((seg, i) =>
        seg.highlight ? (
          <mark key={i} data-search-highlight="true" className={markClassName}>
            {seg.text}
          </mark>
        ) : (
          <React.Fragment key={i}>{seg.text}</React.Fragment>
        )
      )}
    </>
  );
};

export interface RowSearchMatchBadgeProps {
  entityLabel: string;
  summary: EntitySearchMatchSummary;
  terms: readonly SearchPositiveTerm[];
  /** Columns currently visible in the table; used to decide compact count vs hybrid hidden-field chip */
  visibleColKeys: Set<string>;
  /** True when Seguimiento column is not rendered inline (e.g. Dividida/Gantt mode or hidden column) */
  isSeguimientoHidden: boolean;
  /** Light-on-dark surface (e.g. black Release header row) */
  invertOnDark?: boolean;
  testId?: string;
  onJumpToOccurrence: (matchIndexInNote: number) => void;
}

const SHORT_FIELD_LABEL: Record<PlanSearchMatchField, string> = {
  name: 'Nom.',
  displayId: 'Cód.',
  assignee: 'Eq.',
  description: 'Desc.',
  statusComments: 'Seg.',
  tags: 'Tag',
};

/**
 * Hybrid Option 1 occurrence indicator:
 * - Shows a compact count badge (`2`) when matched fields are already visible inline in the table.
 * - Shows a compact context chip (`Seg.: pasarela ×2`) when a match lives in a hidden column
 *   (e.g. Seguimiento in Dividida/Gantt mode).
 * - Hovering or clicking opens a portaled popover listing every highlighted occurrence snippet;
 *   clicking any snippet jumps directly into Detalle centered on that occurrence (with F3 / ⌘G).
 */
export const RowSearchMatchBadge: React.FC<RowSearchMatchBadgeProps> = ({
  entityLabel,
  summary,
  terms,
  visibleColKeys,
  isSeguimientoHidden,
  invertOnDark = false,
  testId,
  onJumpToOccurrence,
}) => {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const hoverCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hoverOpen, setHoverOpen] = useState(false);
  const [pinnedOpen, setPinnedOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  const isOpen = hoverOpen || pinnedOpen;

  const clearHoverTimer = () => {
    if (hoverCloseTimer.current) {
      clearTimeout(hoverCloseTimer.current);
      hoverCloseTimer.current = null;
    }
  };

  const scheduleHoverClose = () => {
    clearHoverTimer();
    hoverCloseTimer.current = setTimeout(() => {
      setHoverOpen(false);
    }, 150);
  };

  useEffect(() => {
    return () => clearHoverTimer();
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setPos(null);
      return;
    }
    const updatePos = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const popW = Math.min(360, window.innerWidth - 16);
      const popH = 260;
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - popW - 8));
      const spaceBelow = window.innerHeight - rect.bottom;
      const top =
        spaceBelow >= popH || spaceBelow >= rect.top
          ? Math.min(rect.bottom + 6, window.innerHeight - 100)
          : Math.max(8, rect.top - Math.min(popH, rect.top - 12));
      setPos({ top: Math.round(top), left: Math.round(left) });
    };
    updatePos();
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setPinnedOpen(false);
      setHoverOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPinnedOpen(false);
        setHoverOpen(false);
      }
    };
    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, true);
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isOpen]);

  if (summary.totalCount <= 0) return null;

  // Determine if the primary occurrence is inside a currently hidden column
  const hiddenOccurrence = summary.occurrences.find((occ) => {
    if (occ.field === 'statusComments') return isSeguimientoHidden;
    if (occ.field === 'description') return !visibleColKeys.has('description') || isSeguimientoHidden;
    if (occ.field === 'assignee') return !visibleColKeys.has('team') || isSeguimientoHidden;
    if (occ.field === 'tags') return true;
    return false;
  });

  const showContextChip = Boolean(hiddenOccurrence);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-testid={testId}
        data-search-match-badge="true"
        data-search-match-count={summary.totalCount}
        data-search-match-hidden={showContextChip ? 'true' : 'false'}
        onMouseDown={(e) => e.stopPropagation()}
        onMouseEnter={() => {
          clearHoverTimer();
          setHoverOpen(true);
        }}
        onMouseLeave={scheduleHoverClose}
        onClick={(e) => {
          e.stopPropagation();
          setPinnedOpen((prev) => !prev);
        }}
        title={`${summary.totalCount} coincidencia(s) en ${entityLabel} — clic para ver fragmentos o abrir Detalle`}
        className={`inline-flex items-center gap-1 rounded-[4px] border font-mono text-[9.5px] leading-tight shrink-0 cursor-pointer transition max-w-[155px] ${
          showContextChip ? 'px-1.5 py-0.5' : 'px-1.5 py-0.5 rounded-full'
        } ${
          invertOnDark
            ? 'bg-amber-300/95 text-[#0C0C09] border-amber-400 hover:bg-amber-200 dark:bg-amber-500/30 dark:text-amber-100 dark:border-amber-500/60'
            : 'bg-amber-100/95 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700 hover:bg-amber-200/80 dark:hover:bg-amber-900/70'
        }`}
      >
        {showContextChip && hiddenOccurrence ? (
          <>
            <span className="opacity-75 shrink-0">{SHORT_FIELD_LABEL[hiddenOccurrence.field]}:</span>
            <span className="font-bold truncate">{hiddenOccurrence.matchText}</span>
            {summary.totalCount > 1 && (
              <span className="opacity-80 shrink-0">×{summary.totalCount}</span>
            )}
          </>
        ) : (
          <>
            <Search className="w-2.5 h-2.5 shrink-0 opacity-75" />
            <span className="font-bold">{summary.totalCount}</span>
          </>
        )}
      </button>

      {isOpen &&
        pos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            data-testid="plan-search-occurrences-popover"
            style={{
              position: 'fixed',
              top: `${pos.top}px`,
              left: `${pos.left}px`,
              width: `${Math.min(360, window.innerWidth - 16)}px`,
              zIndex: 85,
            }}
            onMouseDown={(e) => e.stopPropagation()}
            onMouseEnter={clearHoverTimer}
            onMouseLeave={scheduleHoverClose}
            className="rounded-[9px] border border-[#D8D8D2] dark:border-zinc-700 bg-white dark:bg-[#1E1E1D] shadow-2xl text-xs overflow-hidden"
          >
            <div className="px-3 py-2 border-b border-[#EFEFEB] dark:border-zinc-800 bg-[#FAFAF8] dark:bg-zinc-900/80 flex items-center justify-between gap-2">
              <div className="min-w-0 flex items-center gap-1.5">
                <Search className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span className="font-semibold text-[11.5px] text-[#0C0C09] dark:text-zinc-100 truncate">
                  {entityLabel}
                </span>
                <span className="px-1.5 py-0 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200 font-mono text-[10px] font-bold shrink-0">
                  {summary.totalCount}
                </span>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setPinnedOpen(false);
                  setHoverOpen(false);
                }}
                className="p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/10 text-[#6B6B66] dark:text-zinc-400 cursor-pointer"
                aria-label="Cerrar coincidencias"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-2 max-h-60 overflow-y-auto space-y-1.5">
              {summary.occurrences.map((occ, idx) => (
                <button
                  key={`${occ.field}-${idx}`}
                  type="button"
                  data-testid={`plan-search-occurrence-item-${idx}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setPinnedOpen(false);
                    setHoverOpen(false);
                    onJumpToOccurrence(occ.matchIndexInNote ?? 0);
                  }}
                  className="w-full text-left p-2 rounded-[6px] border border-[#E6E6E0] dark:border-zinc-800 bg-[#FAFAF8]/70 dark:bg-zinc-900/50 hover:border-indigo-400 dark:hover:border-indigo-500 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/30 transition cursor-pointer group/occ space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-1.5 py-0 rounded-[3px] bg-white dark:bg-zinc-800 border border-[#DFDFDA] dark:border-zinc-700 font-mono text-[9.5px] font-semibold text-[#55544E] dark:text-zinc-300">
                      {occ.fieldLabel}
                      {occ.matchIndexInNote !== undefined ? ` #${occ.matchIndexInNote + 1}` : ''}
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-indigo-600 dark:text-indigo-400 opacity-80 group-hover/occ:opacity-100">
                      <span>Ir a Detalle</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </span>
                  </div>
                  <p className="text-[11.5px] leading-snug text-[#191918] dark:text-zinc-200 break-words">
                    <SearchHighlightText text={occ.snippet} terms={terms} />
                  </p>
                </button>
              ))}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
