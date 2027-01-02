import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Copy, Flame, Globe, MessageSquare } from 'lucide-react';
import {
  ComputedGanttItem,
  DEFAULT_TICKET_TYPE_RULES,
  GanttItem,
  GanttProject,
  ProjectAlertLevel,
  ProjectPlatform,
  Release,
  TicketTypeRule,
} from '../types/gantt';
import {
  calculateDurationFromDates,
  calculateEndDateFromDuration,
  collectProjectRollupComments,
  extractTicketCode,
  resolveEntityTicketCode,
  formatDateDisplay,
  getItemEffectiveColor,
  getLatestStatusComment,
  getUnifiedStatusNote,
  normalizePlatform,
  resolveElementTicketType,
} from '../utils/ganttEngine';
import { checkTaskReleaseCompliance } from '../utils/releaseEngine';
import { getProjectAccent } from '../utils/themeTokens';
import { AlertLevelBadge, CommentsCountBadge } from './TableRowPrimitives';
import { AndroidIcon, AppleIosIcon } from './PlatformIcons';
import {
  copyFormattedStatusText,
  EntityCommentsDrawerTarget,
  formatCommentShortDate,
  FormattedStatusText,
} from './StatusCommentsPanel';
import { TextWithDateChips } from './DateChipBadge';
import { UnifiedColumnKey } from './UnifiedTableColumns';
import type { FreeNote } from '../types/notes';
import {
  extractPlainTextFromNoteHtml,
  noteHtmlToMarkdown,
  noteHtmlToTeamsFriendlyHtml,
  resolveLinkedNoteForEntity,
} from '../utils/notesEngine';
import { NoteHtmlPreview } from './notes/LinkedNoteSeguimientoEditor';
import {
  findTextMatchesForTerms,
  type SearchPositiveTerm,
} from '../utils/universalSearchEngine';
import { buildCenteredSnippetAroundRange } from '../utils/planSearchHighlights';
import { SearchHighlightText } from './PlanSearchMatchOverlay';

const TICKET_TYPE_COLOR_CLASSES: Record<string, string> = {
  indigo: 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300',
  violet: 'bg-violet-50 dark:bg-violet-950/60 border-violet-300 dark:border-violet-700 text-violet-700 dark:text-violet-300',
  emerald: 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300',
  teal: 'bg-teal-50 dark:bg-teal-950/60 border-teal-300 dark:border-teal-700 text-teal-700 dark:text-teal-300',
  amber: 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300',
  sky: 'bg-sky-50 dark:bg-sky-950/60 border-sky-300 dark:border-sky-700 text-sky-700 dark:text-sky-300',
  rose: 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300',
  cyan: 'bg-cyan-50 dark:bg-cyan-950/60 border-cyan-300 dark:border-cyan-700 text-cyan-800 dark:text-cyan-200',
};

const TEAM_COLOR_BADGE_MAP: Record<string, { container: string; dot: string }> = {
  cyan: { container: 'bg-cyan-50 dark:bg-cyan-950/60 border-cyan-400/80 dark:border-cyan-700 text-cyan-800 dark:text-cyan-200', dot: 'bg-[#0891B2] dark:bg-[#06B6D4]' },
  teal: { container: 'bg-teal-50 dark:bg-teal-950/60 border-teal-400/80 dark:border-teal-700 text-teal-800 dark:text-teal-200', dot: 'bg-[#0D9488] dark:bg-[#14B8A6]' },
  sky: { container: 'bg-sky-50 dark:bg-sky-950/60 border-sky-400/80 dark:border-sky-700 text-sky-800 dark:text-sky-200', dot: 'bg-[#0284C7] dark:bg-[#38BDF8]' },
  violet: { container: 'bg-violet-50 dark:bg-violet-950/60 border-violet-400/80 dark:border-violet-700 text-violet-800 dark:text-violet-200', dot: 'bg-[#7C3AED] dark:bg-[#A78BFA]' },
  purple: { container: 'bg-purple-50 dark:bg-purple-950/60 border-purple-400/80 dark:border-purple-700 text-purple-800 dark:text-purple-200', dot: 'bg-[#9333EA] dark:bg-[#C084FC]' },
  fuchsia: { container: 'bg-fuchsia-50 dark:bg-fuchsia-950/60 border-fuchsia-400/80 dark:border-fuchsia-700 text-fuchsia-800 dark:text-fuchsia-200', dot: 'bg-[#C026D3] dark:bg-[#E879F9]' },
  emerald: { container: 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-400/80 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200', dot: 'bg-[#059669] dark:bg-[#34D399]' },
  amber: { container: 'bg-amber-50 dark:bg-amber-950/60 border-amber-400/80 dark:border-amber-700 text-amber-800 dark:text-amber-200', dot: 'bg-[#D97706] dark:bg-[#FBBF24]' },
  rose: { container: 'bg-rose-50 dark:bg-rose-950/60 border-rose-400/80 dark:border-rose-700 text-rose-800 dark:text-rose-200', dot: 'bg-[#E11D48] dark:bg-[#FB7185]' },
  orange: { container: 'bg-orange-50 dark:bg-orange-950/60 border-orange-400/80 dark:border-orange-700 text-orange-800 dark:text-orange-200', dot: 'bg-[#EA580C] dark:bg-[#FB923C]' },
  lime: { container: 'bg-lime-50 dark:bg-lime-950/60 border-lime-400/80 dark:border-lime-700 text-lime-800 dark:text-lime-200', dot: 'bg-[#65A30D] dark:bg-[#A3E635]' },
  pink: { container: 'bg-pink-50 dark:bg-pink-950/60 border-pink-400/80 dark:border-pink-700 text-pink-800 dark:text-pink-200', dot: 'bg-[#DB2777] dark:bg-[#F472B6]' },
  slate: { container: 'bg-slate-100 dark:bg-zinc-800 border-slate-300 dark:border-zinc-700 text-slate-800 dark:text-zinc-200', dot: 'bg-[#475569] dark:bg-[#94A3B8]' },
  indigo: { container: 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-400/80 dark:border-indigo-700 text-indigo-800 dark:text-indigo-200', dot: 'bg-[#4F46E5] dark:bg-[#818CF8]' },
};

const PLATFORM_OPTIONS: Array<{ value: ProjectPlatform; label: string }> = [
  { value: 'iOS/Android', label: 'iOS / Android' },
  { value: 'iOS', label: 'iOS' },
  { value: 'Android', label: 'Android' },
];

const PlatformIconsDisplay: React.FC<{ platform: ProjectPlatform }> = ({ platform }) => (
  <span className="inline-flex items-center gap-1">
    {(platform === 'iOS' || platform === 'iOS/Android') && (
      <AppleIosIcon className="w-3.5 h-3.5 text-[#0C0C09] dark:text-zinc-100 shrink-0" />
    )}
    {(platform === 'Android' || platform === 'iOS/Android') && (
      <AndroidIcon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
    )}
  </span>
);

const PlatformIconSelector: React.FC<{
  value: ProjectPlatform;
  testId: string;
  onChange?: (next: ProjectPlatform) => void;
}> = ({ value, testId, onChange }) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="relative inline-flex items-center">
      <button
        type="button"
        draggable={false}
        data-testid={testId}
        data-platform={value}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        title={`${value} (clic para cambiar)`}
        aria-label={`Plataforma: ${value}`}
        aria-expanded={open}
        className="inline-flex items-center justify-center gap-1 px-2 py-1 rounded-[4px] border border-transparent hover:border-[#D4D4CE] dark:hover:border-zinc-700 hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer"
      >
        <PlatformIconsDisplay platform={value} />
      </button>
      {open && (
        <div
          data-testid="platform-mini-selector"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="absolute left-0 top-full mt-1 z-40 p-1 rounded-[6px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg flex items-center gap-1"
        >
          {PLATFORM_OPTIONS.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                data-testid={`${testId}-opt-${opt.value}`}
                title={opt.label}
                aria-label={opt.label}
                onClick={() => {
                  onChange?.(opt.value);
                  setOpen(false);
                }}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-[4px] border transition cursor-pointer ${
                  active
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60'
                    : 'border-transparent hover:bg-black/5 dark:hover:bg-white/10'
                }`}
              >
                <PlatformIconsDisplay platform={opt.value} />
                {active && <Check className="w-2.5 h-2.5 text-indigo-600 dark:text-indigo-400 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

const InlineTeamBadgeCell: React.FC<{
  assignee: string;
  colorKey: string;
  onCommit: (next: string) => void;
}> = ({ assignee, colorKey, onCommit }) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(assignee);

  useEffect(() => {
    setDraft(assignee);
  }, [assignee]);

  const commit = () => {
    const trimmed = draft.trim();
    if (trimmed !== assignee.trim()) onCommit(trimmed);
    setEditing(false);
  };

  if (editing) {
    return (
      <input
        type="text"
        autoFocus
        value={draft}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          } else if (e.key === 'Escape') {
            setDraft(assignee);
            setEditing(false);
          }
        }}
        className="w-full px-1.5 py-0.5 text-[11px] font-mono bg-white dark:bg-zinc-900 border border-indigo-500 rounded-[2px] outline-none"
      />
    );
  }

  const style = TEAM_COLOR_BADGE_MAP[colorKey] || TEAM_COLOR_BADGE_MAP.indigo;
  return (
    <button
      type="button"
      data-assignee-badge={assignee || 'Sin asignar'}
      onClick={(e) => {
        e.stopPropagation();
        setEditing(true);
      }}
      title={assignee ? `Equipo / Responsable: ${assignee} (clic para editar)` : 'Sin asignar (clic para asignar)'}
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[2px] text-[10px] font-mono font-medium truncate max-w-full border cursor-text transition hover:brightness-95 ${
        assignee
          ? style.container
          : 'bg-[#F4F4F1] dark:bg-zinc-800 text-[#0C0C09]/60 dark:text-zinc-400 border-[#E2E2DC] dark:border-zinc-700'
      }`}
    >
      {assignee && <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.dot}`} />}
      <span className="truncate">{assignee || '—'}</span>
    </button>
  );
};

export const InlineClickTextCell: React.FC<{
  value: string;
  placeholder?: string;
  className?: string;
  multiline?: boolean;
  releaseId?: string;
  testId?: string;
  onCommit: (next: string) => void;
}> = ({ value, placeholder = '—', className = '', multiline = false, releaseId, testId, onCommit }) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const commit = () => {
    const trimmed = draft.trim();
    if (trimmed !== value.trim()) {
      onCommit(trimmed);
    }
    setEditing(false);
  };

  if (editing) {
    if (multiline) {
      return (
        <textarea
          autoFocus
          rows={Math.min(5, Math.max(2, draft.split('\n').length))}
          value={draft}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey || !e.shiftKey)) {
              e.preventDefault();
              commit();
            } else if (e.key === 'Escape') {
              setDraft(value);
              setEditing(false);
            }
          }}
          className={`w-full px-1.5 py-0.5 text-xs bg-white dark:bg-zinc-900 border border-indigo-500 rounded-[2px] outline-none resize-y ${className}`}
        />
      );
    }
    return (
      <input
        type="text"
        autoFocus
        value={draft}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          } else if (e.key === 'Escape') {
            setDraft(value);
            setEditing(false);
          }
        }}
        className={`w-full px-1.5 py-0.5 text-xs bg-white dark:bg-zinc-900 border border-indigo-500 rounded-[2px] outline-none ${className}`}
      />
    );
  }

  return (
    <div
      role="textbox"
      tabIndex={0}
      data-testid={testId}
      onClick={(e) => {
        e.stopPropagation();
        setEditing(true);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setEditing(true);
        }
      }}
      title={value || placeholder}
      className={`w-full px-1.5 py-0.5 rounded-[2px] border border-transparent hover:border-slate-300 dark:hover:border-zinc-700 cursor-text ${
        multiline ? 'whitespace-pre-wrap break-words leading-snug' : 'truncate'
      } ${className}`}
    >
      {value ? (
        <TextWithDateChips text={value} releaseId={releaseId} />
      ) : (
        <span className="opacity-45 font-normal">{placeholder}</span>
      )}
    </div>
  );
};

export interface StatusCommentsInlineEntry {
  text: string;
  createdAt: string;
  updatedAt?: string;
  progressBefore?: number;
  progressAfter?: number;
  alertLevelBefore?: ProjectAlertLevel;
  alertLevelAfter?: ProjectAlertLevel;
  sourceCode?: string;
  sourceName?: string;
}

export const StatusCommentsInlineCell: React.FC<{
  latest: StatusCommentsInlineEntry | undefined;
  noteHtml?: string;
  invertOnDark?: boolean;
  count: number;
  compact: boolean;
  releaseId?: string;
  openTestId?: string;
  countTestId?: string;
  rollupOriginTestId?: string;
  searchHighlightTerms?: readonly SearchPositiveTerm[];
  onOpen: () => void;
}> = ({
  latest,
  noteHtml,
  invertOnDark = false,
  count,
  compact,
  releaseId,
  openTestId,
  countTestId,
  rollupOriginTestId,
  searchHighlightTerms,
  onOpen,
}) => {
  const [copiedCell, setCopiedCell] = useState(false);

      if (!latest && !noteHtml) {
        return (
          <button
            type="button"
            data-testid={openTestId}
            onClick={(e) => {
              e.stopPropagation();
              onOpen();
            }}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] border border-dashed text-[11px] transition cursor-pointer ${
              invertOnDark
                ? 'border-white/30 dark:border-zinc-500 text-white/80 dark:text-zinc-700 hover:border-white hover:text-white dark:hover:text-black'
                : 'border-[#E2E2DC] dark:border-zinc-700 text-[#6B6B66] dark:text-zinc-400 hover:text-indigo-700 dark:hover:text-indigo-300 hover:border-indigo-300 dark:hover:border-indigo-700 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/30'
            }`}
          >
            <MessageSquare className="w-3 h-3 shrink-0" />
            <span>+ Seguimiento</span>
          </button>
        );
      }

  const handleCopyCell = async (e: React.MouseEvent) => {
    e.stopPropagation();
    let ok = false;
    if (noteHtml) {
      try {
        const html = noteHtmlToTeamsFriendlyHtml('', noteHtml);
        const plain = noteHtmlToMarkdown('', noteHtml);
        if (
          typeof navigator !== 'undefined' &&
          navigator.clipboard &&
          typeof ClipboardItem !== 'undefined' &&
          typeof navigator.clipboard.write === 'function'
        ) {
          await navigator.clipboard.write([
            new ClipboardItem({
              'text/html': new Blob([html], { type: 'text/html' }),
              'text/plain': new Blob([plain], { type: 'text/plain' }),
            }),
          ]);
          ok = true;
        } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(plain);
          ok = true;
        }
      } catch {
        ok = false;
      }
    } else if (latest) {
      ok = await copyFormattedStatusText(latest.text);
    }
    if (ok) {
      setCopiedCell(true);
      setTimeout(() => setCopiedCell(false), 1500);
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      data-testid={openTestId}
      onMouseDown={(e) => {
        // Prevent parent row drag-and-drop so the user can select formatted text directly
        e.stopPropagation();
      }}
      onClick={(e) => {
        e.stopPropagation();
        const selected = typeof window !== 'undefined' ? window.getSelection()?.toString() : '';
        if (selected && selected.trim().length > 0) return;
        onOpen();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          onOpen();
        }
      }}
      className={`group/statuscell w-full text-left flex ${
        compact ? 'items-center' : 'items-start'
      } justify-between gap-2 px-1.5 py-1 rounded-[4px] border border-transparent hover:border-indigo-200 dark:hover:border-indigo-800 hover:bg-indigo-50/70 dark:hover:bg-indigo-950/30 transition cursor-pointer min-w-0`}
      title="Clic para abrir seguimiento · Selecciona texto para copiar con formato"
    >
      <div className="min-w-0 flex-1 space-y-0.5 select-text cursor-text">
        {!compact && latest?.sourceCode && (
          <div
            data-testid={rollupOriginTestId}
            className="inline-flex items-center px-1 py-0 rounded-[2px] bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-[9px] font-mono font-bold text-indigo-700 dark:text-indigo-300 max-w-full truncate select-none"
          >
            {`↳ ${latest.sourceCode}${latest.sourceName ? ` · ${latest.sourceName}` : ''}`}
          </div>
        )}
        {(() => {
          const searchPlain = latest?.text || '';
          const matchRanges =
            searchHighlightTerms && searchHighlightTerms.length > 0 && searchPlain
              ? findTextMatchesForTerms(searchPlain, searchHighlightTerms)
              : [];
          if (matchRanges.length > 0) {
            const first = matchRanges[0];
            const snippet = buildCenteredSnippetAroundRange(
              searchPlain,
              first.start,
              first.end,
              compact ? 48 : 85
            );
            return (
              <div
                data-testid={openTestId ? `${openTestId}-search-snippet` : undefined}
                className={`text-[11.5px] leading-snug ${
                  compact ? 'truncate' : 'line-clamp-2 break-words'
                } ${
                  invertOnDark
                    ? 'text-white/95 dark:text-zinc-900'
                    : 'text-[#191918] dark:text-zinc-200'
                }`}
              >
                <SearchHighlightText
                  text={snippet}
                  terms={searchHighlightTerms}
                  markClassName={
                    invertOnDark
                      ? 'bg-amber-300 text-[#0C0C09] rounded-[2px] px-0.5 font-bold'
                      : 'bg-amber-200/95 dark:bg-amber-500/40 text-inherit rounded-[2px] px-0.5 font-semibold ring-1 ring-amber-400/60'
                  }
                />
                {matchRanges.length > 1 && (
                  <span
                    className={`ml-1.5 inline-flex items-center px-1 py-0 rounded-full font-mono text-[9px] font-bold align-middle ${
                      invertOnDark
                        ? 'bg-amber-300 text-[#0C0C09]'
                        : 'bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700'
                    }`}
                    title={`${matchRanges.length} coincidencias en esta nota de seguimiento`}
                  >
                    1/{matchRanges.length}
                  </span>
                )}
              </div>
            );
          }
          if (noteHtml) {
            return (
              <NoteHtmlPreview
                html={noteHtml}
                compact={compact}
                releaseId={releaseId}
                invertOnDark={invertOnDark}
              />
            );
          }
          if (latest) {
            return <FormattedStatusText text={latest.text} compact={compact} releaseId={releaseId} />;
          }
          return null;
        })()}
        {!compact && latest && (
          <div
            className={`flex items-center gap-1.5 flex-wrap font-mono text-[9.5px] select-none ${
              invertOnDark
                ? 'text-white/70 dark:text-zinc-600'
                : 'text-[#6B6B66] dark:text-zinc-400'
            }`}
          >
            <span>{`Editado ${formatCommentShortDate(latest.updatedAt || latest.createdAt)}`}</span>
            {latest.progressAfter !== undefined && (
              <span className="px-1 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-bold">
                {`${latest.progressBefore ?? 0}%→${latest.progressAfter}%`}
              </span>
            )}
            {latest.alertLevelAfter !== undefined && (
              <span className="px-1 rounded bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 font-bold">
                {`N${latest.alertLevelBefore ?? 0}→N${latest.alertLevelAfter}`}
              </span>
            )}
          </div>
        )}
      </div>
      <div className="flex items-center gap-1 shrink-0 select-none">
        <button
          type="button"
          data-testid={openTestId ? `${openTestId}-copy-btn` : undefined}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={handleCopyCell}
          title={copiedCell ? 'Copiado con formato' : 'Copiar seguimiento con formato'}
          aria-label="Copiar seguimiento con formato"
          className={`p-1 rounded-[3px] border transition cursor-pointer ${
            copiedCell
              ? 'opacity-100 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
              : 'opacity-0 group-hover/statuscell:opacity-100 focus:opacity-100 bg-white/90 dark:bg-zinc-900 border-[#E2E2DC] dark:border-zinc-700 text-[#6B6B66] dark:text-zinc-400 hover:text-indigo-700 dark:hover:text-indigo-300 hover:border-indigo-300 dark:hover:border-indigo-700'
          }`}
        >
          {copiedCell ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
        </button>
        <CommentsCountBadge count={count} testId={countTestId} />
      </div>
    </div>
  );
};

const UpdatedFlagCell: React.FC<{
  checked: boolean;
  testId: string;
  label: string;
  onToggle?: () => void;
}> = ({ checked, testId, label, onToggle }) => (
  <button
    type="button"
    draggable={false}
    data-testid={testId}
    data-updated-flag={checked ? 'true' : 'false'}
    onMouseDown={(e) => e.stopPropagation()}
    onClick={(e) => {
      e.stopPropagation();
      onToggle?.();
    }}
    title={checked ? `${label}: Actualizado (clic para desmarcar)` : `${label}: Pendiente (clic para marcar como actualizado)`}
    aria-pressed={checked}
    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] border font-mono text-[10px] font-bold transition cursor-pointer ${
      checked
        ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
        : 'bg-white/70 dark:bg-zinc-900 border-[#E2E2DC] dark:border-zinc-700 text-[#6B6B66] dark:text-zinc-400 hover:border-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300'
    }`}
  >
    <CheckCircle2 className={`w-3 h-3 shrink-0 ${checked ? 'opacity-100' : 'opacity-40'}`} />
    <span>{checked ? 'Sí' : 'No'}</span>
  </button>
);

interface SharedCellContext {
  colKey: UnifiedColumnKey;
  width: number;
  isFixedRowHeight: boolean;
  releases: Release[];
  releaseById: Map<string, Release>;
  itemById: Map<string, ComputedGanttItem>;
  autoCascade: boolean;
  onUpdateProject?: (project: GanttProject) => void;
  onUpdateItem?: (item: GanttItem, autoCascade: boolean) => void;
  onOpenCommentsDrawer: (target: EntityCommentsDrawerTarget) => void;
  linkedNotesMap?: Map<string, FreeNote>;
  ticketTypeRules?: readonly TicketTypeRule[];
  searchHighlightTerms?: readonly SearchPositiveTerm[];
}

export function renderUnifiedReleaseCell(
  ctx: SharedCellContext & {
    release: Release;
    startDate: string;
    endDate: string;
    duration: number;
  }
): React.ReactNode {
  const { colKey, width, release, startDate, endDate, duration } = ctx;
  const baseCls =
    'shrink-0 px-2.5 flex items-center border-r border-white/15 dark:border-zinc-300 min-w-0';

  if (colKey === 'displayId' || colKey === 'releaseCode') {
    return (
      <div
        key={colKey}
        data-unified-col-cell={colKey}
        style={{ width }}
        className={`${baseCls} font-mono text-[10.5px] font-bold truncate`}
      >
        <SearchHighlightText
          text={release.code}
          terms={ctx.searchHighlightTerms}
          markClassName="bg-amber-300 text-[#0C0C09] rounded-[2px] px-0.5 font-bold"
        />
      </div>
    );
  }
  if (colKey === 'type') {
    return (
      <div
        key={colKey}
        data-unified-col-cell={colKey}
        style={{ width }}
        className={`${baseCls} font-mono text-[9.5px] uppercase opacity-80`}
      >
        RELEASE
      </div>
    );
  }
  if (colKey === 'dates') {
    return (
      <div
        key={colKey}
        data-unified-col-cell={colKey}
        data-release-dates-cell={release.id}
        style={{ width }}
        className={`${baseCls} justify-center font-mono text-[10px] opacity-85 truncate`}
      >
        {startDate && endDate
          ? `${formatDateDisplay(startDate, 'dd/MM')} → ${formatDateDisplay(endDate, 'dd/MM')}`
          : '—'}
      </div>
    );
  }
  if (colKey === 'startDate' || colKey === 'endDate') {
    const val = colKey === 'startDate' ? startDate : endDate;
    return (
      <div
        key={colKey}
        data-unified-col-cell={colKey}
        style={{ width }}
        className={`${baseCls} font-mono text-[10.5px] opacity-85`}
      >
        {val ? formatDateDisplay(val, 'dd/MM/yy') : '—'}
      </div>
    );
  }
  if (colKey === 'duration') {
    return (
      <div
        key={colKey}
        data-unified-col-cell={colKey}
        data-release-duration-cell={release.id}
        style={{ width }}
        className={`${baseCls} justify-end font-mono text-[10.5px] opacity-85`}
      >
        {duration > 0 ? (
          <span
            data-release-duration-badge={release.id}
            className="px-1.5 py-0.5 rounded bg-white/20 dark:bg-black/15 font-mono text-[10px] font-bold"
          >
            {`${duration}d`}
          </span>
        ) : (
          '—'
        )}
      </div>
    );
  }

  if (colKey === 'statusComments') {
    const relNote = resolveLinkedNoteForEntity(
      ctx.linkedNotesMap,
      'release',
      release.id,
      release.linkedNoteId
    );
    const relPlain = relNote ? extractPlainTextFromNoteHtml(relNote.contentHtml) : '';
    const latest =
      relNote && relPlain
        ? {
            id: relNote.id,
            text: relPlain,
            createdAt: relNote.createdAt,
            updatedAt: relNote.updatedAt,
          }
        : undefined;
    return (
      <div
        key={colKey}
        data-unified-col-cell={colKey}
        data-testid={`unified-comments-rel-${release.id}`}
        style={{ width }}
        className={`shrink-0 px-2.5 flex ${
          ctx.isFixedRowHeight ? 'items-center overflow-hidden' : 'items-start py-1.5'
        } border-r border-white/15 dark:border-zinc-300 min-w-0`}
      >
        <StatusCommentsInlineCell
          latest={latest}
          noteHtml={relPlain ? relNote?.contentHtml : undefined}
          invertOnDark={true}
          count={latest ? 1 : 0}
          compact={ctx.isFixedRowHeight}
          releaseId={release.id}
          openTestId={`unified-open-comments-rel-${release.id}`}
          countTestId={`unified-comments-count-rel-${release.id}`}
          searchHighlightTerms={ctx.searchHighlightTerms}
          onOpen={() =>
            ctx.onOpenCommentsDrawer({
              entityType: 'release',
              id: release.id,
              code: release.code,
            })
          }
        />
      </div>
    );
  }

  return (
    <div
      key={colKey}
      data-unified-col-cell={colKey}
      style={{ width }}
      className={`${baseCls} text-[10px] opacity-40`}
    >
      —
    </div>
  );
}

export function renderUnifiedProjectCell(
  ctx: SharedCellContext & {
    project: GanttProject;
    projectIndex: number;
    projectItems: ComputedGanttItem[];
    startDate: string;
    endDate: string;
    duration: number;
    progress: number;
    isProjectRollupMode: boolean;
  }
): React.ReactNode {
  const {
    colKey,
    width,
    isFixedRowHeight,
    releases,
    project,
    projectIndex,
    projectItems,
    startDate,
    endDate,
    duration,
    progress,
    isProjectRollupMode,
    onUpdateProject,
    onOpenCommentsDrawer,
  } = ctx;

  const accent = getProjectAccent(project.color);
  const projAlert = (project.alertLevel ?? 0) as ProjectAlertLevel;
  const alignCls = isFixedRowHeight ? 'items-center overflow-hidden' : 'items-start py-1.5';
  const borderCls = 'border-r border-[#E2E2DC] dark:border-zinc-800';

  const projectDisplayCode = resolveEntityTicketCode(project) || `P${projectIndex}`;

  switch (colKey) {
    case 'displayId':
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-2 flex items-center justify-center font-mono text-[10.5px] font-bold text-[#0C0C09] dark:text-zinc-200 ${borderCls}`}
        >
          <SearchHighlightText text={projectDisplayCode} terms={ctx.searchHighlightTerms} />
        </div>
      );

    case 'releaseCode':
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-1.5 flex items-center ${borderCls}`}
          onClick={(e) => e.stopPropagation()}
        >
          <select
            value={project.releaseId || ''}
            onChange={(e) =>
              onUpdateProject?.({ ...project, releaseId: e.target.value || undefined })
            }
            className="w-full text-[11px] font-mono bg-transparent text-[#0C0C09] dark:text-zinc-200 border border-transparent hover:border-slate-300 dark:hover:border-zinc-700 rounded px-1 py-0.5 cursor-pointer"
          >
            <option value="">—</option>
            {releases.map((r) => (
              <option key={r.id} value={r.id}>
                {r.code}
              </option>
            ))}
          </select>
        </div>
      );

    case 'projectName':
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-2.5 flex ${alignCls} text-xs font-bold text-[#0C0C09] dark:text-zinc-100 ${borderCls} min-w-0`}
        >
          <span className={isFixedRowHeight ? 'truncate' : 'whitespace-normal break-words'}>
            <SearchHighlightText text={project.name} terms={ctx.searchHighlightTerms} />
          </span>
        </div>
      );

    case 'platform':
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-1.5 flex items-center justify-center ${borderCls}`}
          onClick={(e) => e.stopPropagation()}
        >
          <PlatformIconSelector
            value={normalizePlatform(project.platform) || 'iOS/Android'}
            testId={`project-platform-btn-${project.id}`}
            onChange={(nextPlatform) => onUpdateProject?.({ ...project, platform: nextPlatform })}
          />
        </div>
      );

    case 'team': {
      const uniqueTeams = Array.from(
        new Set(projectItems.map((it) => (it.assignee || '').trim()).filter(Boolean))
      );
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-2.5 flex ${alignCls} font-mono text-[10.5px] text-[#6B6B66] dark:text-zinc-400 ${borderCls} min-w-0`}
          title={uniqueTeams.join(', ') || '—'}
        >
          <span className={isFixedRowHeight ? 'truncate' : 'whitespace-normal break-words'}>
            {uniqueTeams.length > 0 ? (
              <SearchHighlightText text={uniqueTeams.join(', ')} terms={ctx.searchHighlightTerms} />
            ) : (
              '—'
            )}
          </span>
        </div>
      );
    }

    case 'alertLevel':
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-2 flex items-center ${borderCls}`}
        >
          <AlertLevelBadge
            level={projAlert}
            testId={`unified-alert-proj-${project.id}`}
            titleHint="clic para cambiar nivel"
            onClick={(e) => {
              e.stopPropagation();
              const next = ((projAlert + 1) % 4) as ProjectAlertLevel;
              onUpdateProject?.({ ...project, alertLevel: next });
            }}
          />
        </div>
      );

    case 'type':
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-2 flex items-center ${borderCls}`}
        >
          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-zinc-800 text-[9.5px] font-mono font-bold text-[#0C0C09] dark:text-zinc-300 uppercase">
            Proyecto
          </span>
        </div>
      );

    case 'ticketType': {
      const rules = ctx.ticketTypeRules ?? DEFAULT_TICKET_TYPE_RULES;
      const effectiveType = resolveElementTicketType(project.name, project.ticketType, rules);
      const matchedRule = rules.find((r) => r.label === effectiveType);
      const colorCls =
        TICKET_TYPE_COLOR_CLASSES[matchedRule?.color || 'indigo'] ||
        TICKET_TYPE_COLOR_CLASSES.indigo;
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          data-testid={`unified-ticket-type-proj-${project.id}`}
          onClick={(e) => e.stopPropagation()}
          style={{ width }}
          className={`shrink-0 px-1.5 flex items-center justify-center ${borderCls}`}
        >
          <select
            aria-label={`Tipo de ticket para ${project.name}`}
            value={effectiveType || ''}
            onChange={(e) => {
              const nextVal = e.target.value || undefined;
              onUpdateProject?.({ ...project, ticketType: nextVal });
            }}
            className={`px-1.5 py-0.5 rounded-[3px] border font-mono text-[10px] font-bold tracking-tight cursor-pointer focus:outline-none focus:ring-1 focus:ring-indigo-500 ${
              effectiveType
                ? colorCls
                : 'bg-transparent border-transparent text-[#6B6B66]/60 dark:text-zinc-500 hover:border-[#D4D4CD] dark:hover:border-zinc-700'
            }`}
          >
            <option value="">—</option>
            {rules.map((r) => (
              <option key={r.id} value={r.label}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
      );
    }

    case 'dates':
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-2 flex items-center justify-center font-mono text-[10.5px] text-[#6B6B66] dark:text-zinc-400 ${borderCls} truncate`}
        >
          {projectItems.length > 0 && startDate && endDate
            ? `${formatDateDisplay(startDate, 'dd/MM/yy')} → ${formatDateDisplay(endDate, 'dd/MM/yy')}`
            : '—'}
        </div>
      );

    case 'startDate':
    case 'endDate': {
      const val = colKey === 'startDate' ? startDate : endDate;
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-2.5 flex items-center font-mono text-[11px] text-[#6B6B66] dark:text-zinc-400 ${borderCls}`}
        >
          {projectItems.length > 0 && val ? formatDateDisplay(val, 'dd/MM/yy') : '—'}
        </div>
      );
    }

    case 'duration':
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-2 flex items-center justify-end font-mono text-[11px] text-[#6B6B66] dark:text-zinc-400 ${borderCls}`}
        >
          {projectItems.length > 0 ? `${duration}d` : '—'}
        </div>
      );

    case 'progress':
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-2.5 flex items-center gap-1.5 ${borderCls}`}
        >
          <div className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-zinc-800 overflow-hidden">
            <div className={`h-full ${accent.badgeBg}`} style={{ width: `${progress}%` }} />
          </div>
          <span className="font-mono text-[10px] font-semibold text-[#6B6B66] dark:text-zinc-400">
            {`${progress}%`}
          </span>
        </div>
      );

    case 'tags': {
      const projTags = project.tags || [];
      const shownTags = isFixedRowHeight ? projTags.slice(0, 2) : projTags;
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-2 flex ${alignCls} gap-1 flex-wrap ${borderCls}`}
        >
          {shownTags.length === 0 ? (
            <span className="text-[11px] opacity-40">—</span>
          ) : (
            shownTags.map((t) => (
              <span
                key={t}
                className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-mono text-[9.5px] truncate max-w-[140px]"
              >
                {t}
              </span>
            ))
          )}
        </div>
      );
    }

    case 'updated':
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-2 flex items-center justify-center ${borderCls}`}
        >
          <UpdatedFlagCell
            checked={Boolean(project.updated)}
            testId={`project-updated-flag-${project.id}`}
            label={project.name || 'Proyecto'}
            onToggle={
              onUpdateProject
                ? () => onUpdateProject({ ...project, updated: !project.updated })
                : undefined
            }
          />
        </div>
      );

    case 'statusComments': {
      const linkedProjNote = resolveLinkedNoteForEntity(
        ctx.linkedNotesMap,
        'project',
        project.id,
        project.linkedNoteId
      );
      const linkedProjPlain = linkedProjNote
        ? extractPlainTextFromNoteHtml(linkedProjNote.contentHtml)
        : '';
      const ownUnified = !linkedProjPlain
        ? getUnifiedStatusNote(project.statusComments)
        : { text: '' };
      const legacyProjDesc = !linkedProjPlain ? (project.description || '').trim() : '';
      const rollupComments = isProjectRollupMode
        ? collectProjectRollupComments(project, projectItems, projectIndex)
        : [];
      const firstOwn = getLatestStatusComment(project.statusComments);
      // Always prioritize the project's own linked Note or legacy Seguimiento note even when collapsed;
      // only fall back to a subtask rollup note (or unmigrated legacy description) when the project itself has no note.
      let rollupLinkedHtml: string | undefined;
      let rollupLinkedEntry: StatusCommentsInlineEntry | undefined;
      if (!linkedProjPlain && !ownUnified.text && isProjectRollupMode) {
        for (const subIt of projectItems) {
          const subNote = resolveLinkedNoteForEntity(
            ctx.linkedNotesMap,
            'task',
            subIt.id,
            subIt.linkedNoteId
          );
          const subPlain = subNote ? extractPlainTextFromNoteHtml(subNote.contentHtml) : '';
          if (subNote && subPlain) {
            rollupLinkedHtml = subNote.contentHtml;
            rollupLinkedEntry = {
              text: subPlain,
              createdAt: subNote.createdAt,
              updatedAt: subNote.updatedAt,
              sourceCode:
                resolveEntityTicketCode(subIt) ||
                subIt.displayId ||
                `P${projectIndex}-T${subIt.taskIndex || subIt.wbs}`,
              sourceName: subIt.name,
            };
            break;
          }
        }
      }
      const latest = linkedProjNote && linkedProjPlain
        ? {
            id: linkedProjNote.id,
            text: linkedProjPlain,
            createdAt: linkedProjNote.createdAt,
            updatedAt: linkedProjNote.updatedAt,
            sourceCode: undefined as string | undefined,
            sourceName: undefined as string | undefined,
          }
        : ownUnified.text
        ? {
            ...(firstOwn || {
              id: ownUnified.id || 'note',
              text: ownUnified.text,
              createdAt: ownUnified.createdAt || new Date().toISOString(),
            }),
            text: [ownUnified.text, legacyProjDesc].filter(Boolean).join('\n\n'),
            updatedAt: ownUnified.updatedAt,
            sourceCode: undefined as string | undefined,
            sourceName: undefined as string | undefined,
          }
        : rollupLinkedEntry
        ? rollupLinkedEntry
        : isProjectRollupMode && rollupComments[0]
        ? rollupComments[0]
        : legacyProjDesc
        ? {
            id: `legacy-desc-${project.id}`,
            text: legacyProjDesc,
            createdAt: new Date().toISOString(),
            updatedAt: undefined as string | undefined,
            sourceCode: undefined as string | undefined,
            sourceName: undefined as string | undefined,
          }
        : undefined;
      const noteHtmlToRender =
        linkedProjPlain && linkedProjNote
          ? linkedProjNote.contentHtml
          : rollupLinkedHtml;
      const subtaskNoteCount = isProjectRollupMode
        ? projectItems.filter((subIt) => {
            const subNote = resolveLinkedNoteForEntity(
              ctx.linkedNotesMap,
              'task',
              subIt.id,
              subIt.linkedNoteId
            );
            return Boolean(
              (subNote && extractPlainTextFromNoteHtml(subNote.contentHtml)) ||
                (subIt.statusComments && subIt.statusComments.length > 0)
            );
          }).length
        : 0;
      const count = (linkedProjPlain || ownUnified.text ? 1 : 0) + subtaskNoteCount;
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          data-testid={`unified-comments-proj-${project.id}`}
          style={{ width }}
          className={`shrink-0 px-2 flex ${alignCls} ${borderCls} min-w-0`}
        >
          <StatusCommentsInlineCell
            latest={latest}
            noteHtml={noteHtmlToRender}
            count={count}
            compact={isFixedRowHeight}
            releaseId={project.releaseId}
            openTestId={`unified-open-comments-proj-${project.id}`}
            countTestId={`unified-comments-count-proj-${project.id}`}
            rollupOriginTestId={`unified-rollup-origin-proj-${project.id}`}
            searchHighlightTerms={ctx.searchHighlightTerms}
            onOpen={() =>
              onOpenCommentsDrawer({
                entityType: 'project',
                id: project.id,
                code: projectDisplayCode,
                defaultScope: isProjectRollupMode ? 'all' : 'own',
              })
            }
          />
        </div>
      );
    }

    default:
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-2.5 flex items-center text-[11px] text-[#6B6B66]/50 dark:text-zinc-500 ${borderCls}`}
        >
          —
        </div>
      );
  }
}

export function renderUnifiedItemCell(
  ctx: SharedCellContext & {
    item: ComputedGanttItem;
    project: GanttProject;
    projectIndex: number;
    displayId: string;
  }
): React.ReactNode {
  const {
    colKey,
    width,
    isFixedRowHeight,
    releases,
    releaseById,
    itemById,
    autoCascade,
    item,
    project,
    displayId,
    onUpdateItem,
    onOpenCommentsDrawer,
  } = ctx;

  const alignCls = isFixedRowHeight ? 'items-center overflow-hidden' : 'items-start py-1.5';
  const borderCls = 'border-r border-[#E2E2DC] dark:border-zinc-800';
  const itemAlert = (item.alertLevel ?? 0) as ProjectAlertLevel;
  const effRelId = item.releaseId || project.releaseId;
  const effRel = effRelId ? releaseById.get(effRelId) : undefined;
  const violations = effRel ? checkTaskReleaseCompliance(item, project, effRel) : [];

  const itemDisplayCode = resolveEntityTicketCode(item) || displayId;

  switch (colKey) {
    case 'displayId':
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-2 flex items-center justify-center font-mono text-[10.5px] font-bold text-[#0C0C09] dark:text-zinc-200 ${borderCls}`}
        >
          <SearchHighlightText text={itemDisplayCode} terms={ctx.searchHighlightTerms} />
        </div>
      );

    case 'releaseCode':
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-1.5 flex items-center ${borderCls}`}
          onClick={(e) => e.stopPropagation()}
        >
          <select
            value={item.releaseId || project.releaseId || ''}
            onChange={(e) =>
              onUpdateItem?.({ ...item, releaseId: e.target.value || undefined }, false)
            }
            className="w-full text-[11px] font-mono bg-transparent text-[#0C0C09] dark:text-zinc-200 border border-transparent hover:border-slate-300 dark:hover:border-zinc-700 rounded px-1 py-0.5 cursor-pointer"
          >
            <option value="">—</option>
            {releases.map((r) => (
              <option key={r.id} value={r.id}>
                {r.code}
              </option>
            ))}
          </select>
        </div>
      );

    case 'projectName':
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-2.5 flex ${alignCls} text-[11.5px] text-[#6B6B66] dark:text-zinc-400 ${borderCls} min-w-0`}
        >
          <span className={isFixedRowHeight ? 'truncate' : 'whitespace-normal break-words'}>
            <SearchHighlightText text={project.name} terms={ctx.searchHighlightTerms} />
          </span>
        </div>
      );

    case 'platform':
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-1.5 flex items-center justify-center ${borderCls}`}
          onClick={(e) => e.stopPropagation()}
        >
          <PlatformIconSelector
            value={normalizePlatform(item.platform || project.platform) || 'iOS/Android'}
            testId={`task-platform-btn-${item.id}`}
            onChange={(nextPlatform) => onUpdateItem?.({ ...item, platform: nextPlatform }, false)}
          />
        </div>
      );

    case 'team': {
      const teamColor = getItemEffectiveColor(item);
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-1.5 flex items-center ${borderCls} min-w-0`}
        >
          <InlineTeamBadgeCell
            assignee={item.assignee || ''}
            colorKey={teamColor}
            onCommit={(next) => onUpdateItem?.({ ...item, assignee: next }, false)}
          />
        </div>
      );
    }

    case 'alertLevel':
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-2 flex items-center ${borderCls}`}
        >
          <AlertLevelBadge
            level={itemAlert}
            testId={`unified-alert-item-${item.id}`}
            titleHint="clic para cambiar nivel"
            onClick={(e) => {
              e.stopPropagation();
              const next = ((itemAlert + 1) % 4) as ProjectAlertLevel;
              onUpdateItem?.({ ...item, alertLevel: next }, false);
            }}
          />
        </div>
      );

    case 'type':
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-2 flex items-center ${borderCls}`}
        >
          <span
            className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono font-bold uppercase ${
              item.type === 'milestone'
                ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                : 'bg-slate-100 dark:bg-zinc-800 text-[#6B6B66] dark:text-zinc-300'
            }`}
          >
            {item.type === 'milestone' ? 'Hito' : 'Tarea'}
          </span>
        </div>
      );

    case 'ticketType': {
      const rules = ctx.ticketTypeRules ?? DEFAULT_TICKET_TYPE_RULES;
      const effectiveType = resolveElementTicketType(item.name, item.ticketType, rules);
      const matchedRule = rules.find((r) => r.label === effectiveType);
      const colorCls =
        TICKET_TYPE_COLOR_CLASSES[matchedRule?.color || 'indigo'] ||
        TICKET_TYPE_COLOR_CLASSES.indigo;
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          data-testid={`unified-ticket-type-item-${item.id}`}
          onClick={(e) => e.stopPropagation()}
          style={{ width }}
          className={`shrink-0 px-1.5 flex items-center justify-center ${borderCls}`}
        >
          <select
            aria-label={`Tipo de ticket para ${item.name}`}
            value={effectiveType || ''}
            onChange={(e) => {
              const nextVal = e.target.value || undefined;
              onUpdateItem?.({ ...item, ticketType: nextVal }, false);
            }}
            className={`px-1.5 py-0.5 rounded-[3px] border font-mono text-[10px] font-bold tracking-tight cursor-pointer focus:outline-none focus:ring-1 focus:ring-indigo-500 ${
              effectiveType
                ? colorCls
                : 'bg-transparent border-transparent text-[#6B6B66]/60 dark:text-zinc-500 hover:border-[#D4D4CD] dark:hover:border-zinc-700'
            }`}
          >
            <option value="">—</option>
            {rules.map((r) => (
              <option key={r.id} value={r.label}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
      );
    }

    case 'dates':
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-2 flex items-center justify-center font-mono text-[10.5px] text-[#0C0C09] dark:text-zinc-200 ${borderCls} truncate`}
        >
          {item.type === 'milestone'
            ? formatDateDisplay(item.startDate, 'dd/MM/yy')
            : `${formatDateDisplay(item.startDate, 'dd/MM/yy')} → ${formatDateDisplay(item.endDate, 'dd/MM/yy')}`}
        </div>
      );

    case 'startDate':
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-1.5 flex items-center ${borderCls}`}
          onClick={(e) => e.stopPropagation()}
        >
          <input
            type="date"
            value={item.startDate}
            onChange={(e) => {
              const nextStart = e.target.value;
              if (!nextStart) return;
              const nextEnd =
                item.type === 'milestone'
                  ? nextStart
                  : calculateEndDateFromDuration(nextStart, item.duration, 'task');
              onUpdateItem?.({ ...item, startDate: nextStart, endDate: nextEnd }, autoCascade);
            }}
            className="w-full text-[10.5px] font-mono bg-transparent text-[#0C0C09] dark:text-zinc-200 border border-transparent hover:border-slate-300 dark:hover:border-zinc-700 rounded px-1 py-0.5"
          />
        </div>
      );

    case 'endDate':
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-1.5 flex items-center ${borderCls}`}
          onClick={(e) => e.stopPropagation()}
        >
          <input
            type="date"
            value={item.endDate}
            disabled={item.type === 'milestone'}
            onChange={(e) => {
              const nextEnd = e.target.value;
              if (!nextEnd || nextEnd < item.startDate) return;
              const nextDur = calculateDurationFromDates(item.startDate, nextEnd, 'task');
              onUpdateItem?.({ ...item, endDate: nextEnd, duration: nextDur }, autoCascade);
            }}
            className="w-full text-[10.5px] font-mono bg-transparent text-[#0C0C09] dark:text-zinc-200 border border-transparent hover:border-slate-300 dark:hover:border-zinc-700 rounded px-1 py-0.5 disabled:opacity-50"
          />
        </div>
      );

    case 'duration':
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-2 flex items-center justify-end font-mono text-[11px] text-[#0C0C09] dark:text-zinc-200 ${borderCls}`}
          onClick={(e) => e.stopPropagation()}
        >
          {item.type === 'milestone' ? (
            <span className="opacity-70">◆ 0d</span>
          ) : (
            <input
              type="number"
              min={1}
              max={365}
              value={item.duration}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10);
                if (!Number.isFinite(val) || val < 1) return;
                const nextEnd = calculateEndDateFromDuration(item.startDate, val, 'task');
                onUpdateItem?.({ ...item, duration: val, endDate: nextEnd }, autoCascade);
              }}
              className="w-12 text-right text-[11px] font-mono bg-transparent border border-transparent hover:border-slate-300 dark:hover:border-zinc-700 rounded px-1 py-0.5"
            />
          )}
        </div>
      );

    case 'slack':
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-2 flex items-center justify-end font-mono text-[10.5px] ${borderCls}`}
        >
          {item.type === 'milestone' ? (
            <span className="text-[#6B6B66] dark:text-zinc-500">—</span>
          ) : (
            <span
              data-testid={`task-slack-badge-${item.id}`}
              title={
                item.hasSuccessors
                  ? `Holgura libre automática: ${item.freeSlack >= 0 ? `+${item.freeSlack}` : item.freeSlack}d`
                  : `Sin tareas siguientes directas · Holgura hasta fin proyecto: +${item.freeSlack}d`
              }
              className={`px-1.5 py-0.5 rounded-[2px] font-mono text-[10px] ${
                item.freeSlack < 0
                  ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 font-bold border border-rose-300 dark:border-rose-800'
                  : item.freeSlack === 0
                  ? item.isCritical
                    ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400 font-bold border border-rose-200 dark:border-rose-900/50'
                    : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400 font-medium border border-zinc-200 dark:border-zinc-700'
                  : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 font-semibold border border-emerald-200 dark:border-emerald-800/50'
              }`}
            >
              {`${item.freeSlack > 0 ? `+${item.freeSlack}d` : `${item.freeSlack}d`}${!item.hasSuccessors ? '*' : ''}`}
            </span>
          )}
        </div>
      );

    case 'progress':
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-2 flex items-center gap-1.5 ${borderCls}`}
          onClick={(e) => e.stopPropagation()}
        >
          <input
            type="range"
            min={0}
            max={100}
            step={10}
            value={item.progress || 0}
            onChange={(e) =>
              onUpdateItem?.({ ...item, progress: Number(e.target.value) }, false)
            }
            className="w-12 accent-indigo-600 cursor-pointer"
          />
          <span className="font-mono text-[10px] text-[#6B6B66] dark:text-zinc-400">
            {`${item.progress || 0}%`}
          </span>
        </div>
      );

    case 'dependency':
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-2 flex ${alignCls} gap-1 flex-wrap ${borderCls}`}
        >
          {item.dependencies.length === 0 ? (
            <span className="text-[11px] opacity-40">—</span>
          ) : isFixedRowHeight ? (
            <span
              className="text-[#0C0C09] dark:text-zinc-300 font-mono text-[10px] truncate block font-semibold"
              title={item.dependencies
                .map((depId) => {
                  const pred = itemById.get(depId);
                  const depType = item.dependencyTypes?.[depId] || 'FS';
                  return pred ? `#${pred.wbsCode || pred.wbs} · ${pred.name} (${depType})` : depId;
                })
                .join(', ')}
            >
              {item.dependencies
                .map((depId) => {
                  const pred = itemById.get(depId);
                  return pred ? `#${pred.wbsCode || pred.wbs}` : '';
                })
                .filter(Boolean)
                .join(',')}
            </span>
          ) : (
            item.dependencies.map((depId) => {
              const pred = itemById.get(depId);
              const depType = item.dependencyTypes?.[depId] || 'FS';
              const predCode = pred?.displayId || pred?.wbsCode || depId;
              return (
                <span
                  key={depId}
                  title={pred ? `${predCode} · ${pred.name} (${depType})` : depId}
                  className="px-1.5 py-0.5 rounded bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 font-mono text-[9.5px] font-semibold text-amber-950 dark:text-amber-200 truncate max-w-full"
                >
                  {`${predCode} · ${pred?.name || depId} (${depType})`}
                </span>
              );
            })
          )}
        </div>
      );

    case 'isCritical':
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-2 flex items-center justify-center ${borderCls}`}
        >
          {item.isCritical ? (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-mono text-[9.5px] font-bold">
              <Flame className="w-2.5 h-2.5" />
              <span>Sí</span>
            </span>
          ) : (
            <span className="text-[11px] opacity-40">—</span>
          )}
        </div>
      );

    case 'isExternal':
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-2 flex items-center justify-center ${borderCls}`}
        >
          {item.isExternal ? (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 font-mono text-[9.5px] font-bold">
              <Globe className="w-2.5 h-2.5" />
              <span>Ext.</span>
            </span>
          ) : (
            <span className="text-[11px] opacity-40">—</span>
          )}
        </div>
      );

    case 'updated':
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-2 flex items-center justify-center ${borderCls}`}
        >
          <UpdatedFlagCell
            checked={Boolean(item.updated)}
            testId={`task-updated-flag-${item.id}`}
            label={item.name || 'Tarea'}
            onToggle={
              onUpdateItem
                ? () => onUpdateItem({ ...item, updated: !item.updated }, autoCascade)
                : undefined
            }
          />
        </div>
      );

    case 'compliance':
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-2 flex ${alignCls} ${borderCls}`}
        >
          {!effRel ? (
            <span className="text-[11px] opacity-40">—</span>
          ) : violations.length > 0 ? (
            <span
              title={violations.map((v) => `${v.milestoneCode}: +${v.daysLate}d`).join('\n')}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 font-mono text-[9.5px] font-bold truncate max-w-full"
            >
              <AlertTriangle className="w-3 h-3 shrink-0" />
              <span className="truncate">{`${violations[0].milestoneCode} +${violations[0].daysLate}d`}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-mono text-[9.5px] font-semibold">
              <CheckCircle2 className="w-3 h-3 shrink-0" />
              <span>OK</span>
            </span>
          )}
        </div>
      );

    case 'tags': {
      const itemTags = item.tags || [];
      const shownTags = isFixedRowHeight ? itemTags.slice(0, 2) : itemTags;
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          style={{ width }}
          className={`shrink-0 px-2 flex ${alignCls} gap-1 flex-wrap ${borderCls}`}
        >
          {shownTags.length === 0 ? (
            <span className="text-[11px] opacity-40">—</span>
          ) : (
            shownTags.map((t) => (
              <span
                key={t}
                className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-mono text-[9.5px] truncate max-w-[140px]"
              >
                {t}
              </span>
            ))
          )}
        </div>
      );
    }

    case 'statusComments': {
      const linkedItemNote = resolveLinkedNoteForEntity(
        ctx.linkedNotesMap,
        'task',
        item.id,
        item.linkedNoteId
      );
      const linkedItemPlain = linkedItemNote
        ? extractPlainTextFromNoteHtml(linkedItemNote.contentHtml)
        : '';
      const unified = !linkedItemPlain ? getUnifiedStatusNote(item.statusComments) : { text: '' };
      const legacyItemNotes = !linkedItemPlain ? (item.notes || '').trim() : '';
      const combinedItemText = [unified.text, legacyItemNotes].filter(Boolean).join('\n\n');
      const firstLatest = getLatestStatusComment(item.statusComments);
      const latest =
        linkedItemNote && linkedItemPlain
          ? {
              id: linkedItemNote.id,
              text: linkedItemPlain,
              createdAt: linkedItemNote.createdAt,
              updatedAt: linkedItemNote.updatedAt,
            }
          : combinedItemText
          ? {
              ...(firstLatest || {
                id: unified.id || 'note',
                text: combinedItemText,
                createdAt: unified.createdAt || new Date().toISOString(),
              }),
              text: combinedItemText,
              updatedAt: unified.updatedAt,
            }
          : undefined;
      const count = linkedItemPlain || combinedItemText ? 1 : 0;
      return (
        <div
          key={colKey}
          data-unified-col-cell={colKey}
          data-testid={`unified-comments-item-${item.id}`}
          style={{ width }}
          className={`shrink-0 px-2 flex ${alignCls} ${borderCls} min-w-0`}
        >
          <StatusCommentsInlineCell
            latest={latest}
            noteHtml={linkedItemPlain && linkedItemNote ? linkedItemNote.contentHtml : undefined}
            count={count}
            compact={isFixedRowHeight}
            releaseId={effRelId}
            openTestId={`unified-open-comments-item-${item.id}`}
            countTestId={`unified-comments-count-item-${item.id}`}
            searchHighlightTerms={ctx.searchHighlightTerms}
            onOpen={() =>
              onOpenCommentsDrawer({
                entityType: 'item',
                id: item.id,
                code: itemDisplayCode,
              })
            }
          />
        </div>
      );
    }

    default:
      return null;
  }
}
