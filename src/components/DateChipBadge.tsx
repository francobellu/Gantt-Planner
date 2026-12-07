import React, { useContext } from 'react';
import { Calendar, Diamond, Hash, Rocket } from 'lucide-react';
import { Release, TaskColor } from '../types/gantt';
import {
  resolveQualityGateMilestoneForRelease,
  resolveReleaseMatch,
  tokenizeRichInlineText,
} from '../utils/dateDetector';

export interface RichChipNavigationContextValue {
  onOpenDateInCalendar?: (isoDate: string) => void;
  onSelectHashtag?: (tag: string) => void;
  releases?: Release[];
}

export const DateChipNavigationContext = React.createContext<
  ((isoDate: string) => void) | undefined
>(undefined);

export const RichChipNavigationContext = React.createContext<RichChipNavigationContextValue>(
  {}
);

const QG_COLOR_CLASS_MAP: Partial<Record<TaskColor, string>> = {
  cyan: 'bg-cyan-50 dark:bg-cyan-950/50 border-cyan-300/80 dark:border-cyan-700/80 text-cyan-800 dark:text-cyan-200 hover:bg-cyan-100 dark:hover:bg-cyan-900/60',
  violet: 'bg-violet-50 dark:bg-violet-950/50 border-violet-300/80 dark:border-violet-700/80 text-violet-800 dark:text-violet-200 hover:bg-violet-100 dark:hover:bg-violet-900/60',
  slate: 'bg-slate-100 dark:bg-zinc-800 border-slate-300 dark:border-zinc-700 text-slate-800 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-zinc-700',
  indigo: 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300/80 dark:border-indigo-700/80 text-indigo-800 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900/60',
  pink: 'bg-pink-50 dark:bg-pink-950/50 border-pink-300/80 dark:border-pink-700/80 text-pink-800 dark:text-pink-200 hover:bg-pink-100 dark:hover:bg-pink-900/60',
  sky: 'bg-sky-50 dark:bg-sky-950/50 border-sky-300/80 dark:border-sky-700/80 text-sky-800 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-900/60',
  emerald: 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300/80 dark:border-emerald-700/80 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/60',
  lime: 'bg-lime-50 dark:bg-lime-950/50 border-lime-300/80 dark:border-lime-700/80 text-lime-800 dark:text-lime-200 hover:bg-lime-100 dark:hover:bg-lime-900/60',
  amber: 'bg-amber-50 dark:bg-amber-950/50 border-amber-300/80 dark:border-amber-700/80 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/60',
};

export const DateChipBadge: React.FC<{
  rawText: string;
  isoDate: string;
  onOpenDate?: (isoDate: string) => void;
}> = ({ rawText, isoDate, onOpenDate }) => {
  const legacyCtxOpen = useContext(DateChipNavigationContext);
  const richCtx = useContext(RichChipNavigationContext);
  const handleOpen = onOpenDate ?? richCtx.onOpenDateInCalendar ?? legacyCtxOpen;

  return (
    <button
      type="button"
      data-testid="detected-date-chip"
      data-detected-date={isoDate}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (!handleOpen) return;
        e.stopPropagation();
        handleOpen(isoDate);
      }}
      title={`Fecha detectada: ${isoDate} · Clic para ver en Calendario`}
      className="inline-flex items-center gap-1 px-1.5 py-0 rounded-[4px] bg-sky-50 dark:bg-sky-950/50 border border-sky-300/80 dark:border-sky-700/80 text-sky-800 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-900/60 hover:border-sky-400 text-[11px] font-medium leading-snug align-baseline cursor-pointer transition mx-0.5 select-text"
    >
      <Calendar className="w-2.5 h-2.5 shrink-0 text-sky-600 dark:text-sky-400" />
      <span>{rawText}</span>
    </button>
  );
};

export const QualityGateChipBadge: React.FC<{
  rawText: string;
  canonicalCode: string;
  label: string;
  color: TaskColor;
  resolvedDate?: string;
  releaseCode?: string;
  onOpenDate?: (isoDate: string) => void;
}> = ({
  rawText,
  canonicalCode,
  label,
  color,
  resolvedDate,
  releaseCode,
  onOpenDate,
}) => {
  const legacyCtxOpen = useContext(DateChipNavigationContext);
  const richCtx = useContext(RichChipNavigationContext);
  const handleOpen = onOpenDate ?? richCtx.onOpenDateInCalendar ?? legacyCtxOpen;
  const colorCls =
    QG_COLOR_CLASS_MAP[color] ||
    'bg-amber-50 dark:bg-amber-950/50 border-amber-300/80 dark:border-amber-700/80 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/60';
  const shortDate =
    resolvedDate && /^\d{4}-\d{2}-\d{2}$/.test(resolvedDate)
      ? `${resolvedDate.slice(8, 10)}/${resolvedDate.slice(5, 7)}`
      : null;

  return (
    <button
      type="button"
      data-testid="detected-qg-chip"
      data-qg-code={canonicalCode}
      data-qg-date={resolvedDate || ''}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (!handleOpen || !resolvedDate) return;
        e.stopPropagation();
        handleOpen(resolvedDate);
      }}
      title={
        resolvedDate
          ? `${label} (${releaseCode || 'Release'}: ${resolvedDate}) · Clic para ver en Calendario`
          : `${label} (sin fecha en la Release asignada)`
      }
      className={`inline-flex items-center gap-1 px-1.5 py-0 rounded-[4px] border text-[11px] font-semibold leading-snug align-baseline transition mx-0.5 select-text ${colorCls} ${
        resolvedDate && handleOpen ? 'cursor-pointer' : 'cursor-default'
      }`}
    >
      <Diamond className="w-2.5 h-2.5 shrink-0 fill-current opacity-85" />
      <span>{rawText}</span>
      {shortDate && (
        <span data-status-marker="true" className="font-mono text-[10px] opacity-75 select-none">
          {shortDate}
        </span>
      )}
    </button>
  );
};

export const HashtagChipBadge: React.FC<{
  tag: string;
  rawText?: string;
  onSelectTag?: (tag: string) => void;
}> = ({ tag, rawText, onSelectTag }) => {
  const richCtx = useContext(RichChipNavigationContext);
  const handleSelect = onSelectTag ?? richCtx.onSelectHashtag;

  return (
    <button
      type="button"
      data-testid="inline-hashtag-chip"
      data-hashtag={tag}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (!handleSelect) return;
        e.stopPropagation();
        handleSelect(tag);
      }}
      title={`Etiqueta #${tag}${handleSelect ? ' · Clic para filtrar en Calendario' : ''}`}
      className={`inline-flex items-center gap-0.5 px-1.5 py-0 rounded-[4px] bg-violet-50 dark:bg-violet-950/50 border border-violet-300/80 dark:border-violet-700/80 text-violet-800 dark:text-violet-200 hover:bg-violet-100 dark:hover:bg-violet-900/60 text-[11px] font-semibold leading-snug align-baseline transition mx-0.5 select-text ${
        handleSelect ? 'cursor-pointer' : 'cursor-default'
      }`}
    >
      <Hash className="w-2.5 h-2.5 shrink-0 opacity-75" />
      <span>{rawText ? rawText.slice(1) : tag}</span>
    </button>
  );
};

export const ReleaseChipBadge: React.FC<{
  rawText: string;
  canonicalCode: string;
  resolvedRelease?: Release;
  onOpenDate?: (isoDate: string) => void;
}> = ({ rawText, canonicalCode, resolvedRelease, onOpenDate }) => {
  const legacyCtxOpen = useContext(DateChipNavigationContext);
  const richCtx = useContext(RichChipNavigationContext);
  const handleOpen = onOpenDate ?? richCtx.onOpenDateInCalendar ?? legacyCtxOpen;
  const targetDate =
    resolvedRelease?.startDate || resolvedRelease?.milestones?.[0]?.date || undefined;

  return (
    <button
      type="button"
      data-testid="detected-release-chip"
      data-release-token={canonicalCode}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (!handleOpen || !targetDate) return;
        e.stopPropagation();
        handleOpen(targetDate);
      }}
      title={
        resolvedRelease
          ? `Release ${resolvedRelease.code} · ${resolvedRelease.name}${targetDate ? ' · Clic para ver en Calendario' : ''}`
          : `Release ${canonicalCode}`
      }
      className={`inline-flex items-center gap-1 px-1.5 py-0 rounded-[4px] bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300/80 dark:border-emerald-700/80 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-[11px] font-semibold leading-snug align-baseline transition mx-0.5 select-text ${
        handleOpen && targetDate ? 'cursor-pointer' : 'cursor-default'
      }`}
    >
      <Rocket className="w-2.5 h-2.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
      <span>{rawText}</span>
    </button>
  );
};

export const TextWithDateChips: React.FC<{
  text: string;
  releaseId?: string;
  onOpenDate?: (isoDate: string) => void;
  onSelectHashtag?: (tag: string) => void;
}> = ({ text, releaseId, onOpenDate, onSelectHashtag }) => {
  const richCtx = useContext(RichChipNavigationContext);
  const tokens = tokenizeRichInlineText(text);
  if (tokens.length === 0) {
    return <>{text}</>;
  }

  const releaseObj =
    releaseId && Array.isArray(richCtx.releases)
      ? richCtx.releases.find((r) => r.id === releaseId)
      : undefined;

  const parts: React.ReactNode[] = [];
  let cursor = 0;
  tokens.forEach((tok, idx) => {
    const start = tok.match.startIndex;
    const end = tok.match.endIndex;
    if (start > cursor) {
      parts.push(text.slice(cursor, start));
    }
    if (tok.kind === 'release') {
      const resolvedRel = resolveReleaseMatch(tok.match, richCtx.releases);
      parts.push(
        <ReleaseChipBadge
          key={`rel-${idx}-${start}`}
          rawText={tok.match.rawText}
          canonicalCode={tok.match.canonicalCode}
          resolvedRelease={resolvedRel}
          onOpenDate={onOpenDate}
        />
      );
    } else if (tok.kind === 'date') {
      parts.push(
        <DateChipBadge
          key={`dt-${idx}-${start}`}
          rawText={tok.match.rawText}
          isoDate={tok.match.isoDate}
          onOpenDate={onOpenDate}
        />
      );
    } else if (tok.kind === 'qg') {
      const ms = resolveQualityGateMilestoneForRelease(
        tok.match.definitionId,
        releaseObj
      );
      parts.push(
        <QualityGateChipBadge
          key={`qg-${idx}-${start}`}
          rawText={tok.match.rawText}
          canonicalCode={tok.match.canonicalCode}
          label={ms?.name || tok.match.label}
          color={ms?.color || tok.match.color}
          resolvedDate={ms?.date}
          releaseCode={releaseObj?.code}
          onOpenDate={onOpenDate}
        />
      );
    } else {
      parts.push(
        <HashtagChipBadge
          key={`ht-${idx}-${start}`}
          tag={tok.match.tag}
          rawText={tok.match.rawText}
          onSelectTag={onSelectHashtag}
        />
      );
    }
    cursor = end;
  });
  if (cursor < text.length) {
    parts.push(text.slice(cursor));
  }

  return <>{parts}</>;
};
