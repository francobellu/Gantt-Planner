import React, { useEffect, useMemo, useRef } from 'react';
import {
  ArrowUpRight,
  Calendar,
  ChevronDown,
  ChevronUp,
  Edit3,
  FilePlus2,
  Search,
} from 'lucide-react';
import type {
  SearchPositiveTerm,
  UniversalSearchDocument,
  UniversalSearchResult,
} from '../../utils/universalSearchEngine';
import { findTextMatchesForTerms } from '../../utils/universalSearchEngine';
import { parseHtmlToAst } from '../../utils/notesEngine';

type HtmlAstNode = ReturnType<typeof parseHtmlToAst>;

function parseSafeStyle(styleStr?: string): React.CSSProperties | undefined {
  if (!styleStr) return undefined;
  const style: React.CSSProperties = {};
  for (const part of styleStr.split(';')) {
    const idx = part.indexOf(':');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim().toLowerCase();
    const v = part.slice(idx + 1).trim();
    if (!v) continue;
    if (k === 'color') style.color = v;
    else if (k === 'background-color') style.backgroundColor = v;
  }
  return Object.keys(style).length > 0 ? style : undefined;
}

interface HighlightCounter {
  current: number;
}

function renderHighlightedTextSegments(
  text: string,
  positiveTerms: readonly SearchPositiveTerm[],
  counter: HighlightCounter,
  activeMatchIdx: number,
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
    const idx = counter.current++;
    const isActive = idx === activeMatchIdx;
    out.push(
      <mark
        key={`${keyPrefix}-m-${i}`}
        data-search-match-idx={idx}
        data-search-match-active={isActive ? 'true' : undefined}
        className={
          isActive
            ? 'bg-amber-400 dark:bg-amber-400 text-[#0C0C09] font-semibold rounded-[3px] px-0.5 ring-2 ring-amber-600/80 shadow-xs'
            : 'bg-amber-200/85 dark:bg-amber-500/35 text-inherit rounded-[2px] px-0.5'
        }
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

function renderHighlightedAstNodes(
  nodes: HtmlAstNode[],
  positiveTerms: readonly SearchPositiveTerm[],
  counter: HighlightCounter,
  activeMatchIdx: number,
  keyPrefix: string
): React.ReactNode {
  return nodes.map((node, i) => {
    const key = `${keyPrefix}-${i}`;
    if (node.kind === 'text') {
      return (
        <React.Fragment key={key}>
          {renderHighlightedTextSegments(node.text, positiveTerms, counter, activeMatchIdx, key)}
        </React.Fragment>
      );
    }
    if (node.tag === 'br') return <br key={key} />;
    if (node.tag === 'hr') return <hr key={key} className="my-3 border-[#E2E2DC] dark:border-zinc-800" />;
    if (node.tag === 'input' || node.tag === 'label') return null;

    if (node.tag === 'span' && node.attrs['data-type'] === 'gantt-mention') {
      const code = (node.attrs['data-code'] || '').trim();
      const label = (node.attrs['data-label'] || '').trim();
      const text = code ? `@${code} · ${label}` : `@${label}`;
      return (
        <span
          key={key}
          className="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded-[4px] bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-700 text-indigo-700 dark:text-indigo-200 font-semibold text-xs"
        >
          {renderHighlightedTextSegments(text, positiveTerms, counter, activeMatchIdx, key)}
        </span>
      );
    }

    const children = renderHighlightedAstNodes(
      node.children,
      positiveTerms,
      counter,
      activeMatchIdx,
      key
    );
    const style = parseSafeStyle(node.attrs.style);

    switch (node.tag) {
      case 'h1':
        return (
          <h1 key={key} style={style} className="text-xl font-bold mt-4 mb-1.5">
            {children}
          </h1>
        );
      case 'h2':
        return (
          <h2 key={key} style={style} className="text-lg font-bold mt-3.5 mb-1">
            {children}
          </h2>
        );
      case 'h3':
        return (
          <h3 key={key} style={style} className="text-base font-semibold mt-3 mb-1">
            {children}
          </h3>
        );
      case 'h4':
        return (
          <h4 key={key} style={style} className="text-sm font-semibold mt-2 mb-0.5">
            {children}
          </h4>
        );
      case 'p':
        return (
          <p key={key} style={style} className="my-1.5 leading-relaxed">
            {children}
          </p>
        );
      case 'ul':
        return (
          <ul key={key} className="list-disc pl-5 my-1.5 space-y-1">
            {children}
          </ul>
        );
      case 'ol':
        return (
          <ol key={key} className="list-decimal pl-5 my-1.5 space-y-1">
            {children}
          </ol>
        );
      case 'li':
        return (
          <li key={key} className="leading-relaxed">
            {children}
          </li>
        );
      case 'blockquote':
        return (
          <blockquote
            key={key}
            className="border-l-3 border-indigo-400 pl-3 my-2 italic text-[#55544E] dark:text-zinc-300"
          >
            {children}
          </blockquote>
        );
      case 'code':
        return (
          <code
            key={key}
            className="px-1 py-0.5 rounded bg-[#EFEFEA] dark:bg-zinc-800 font-mono text-[12px]"
          >
            {children}
          </code>
        );
      case 'pre':
        return (
          <pre
            key={key}
            className="p-3 my-2 rounded-[6px] bg-[#1E1E1D] text-[#ECECE9] overflow-x-auto font-mono text-xs"
          >
            {children}
          </pre>
        );
      case 'table':
        return (
          <div key={key} className="my-3 overflow-x-auto">
            <table className="w-full border-collapse border border-[#D4D4CD] dark:border-zinc-700 text-xs">
              {children}
            </table>
          </div>
        );
      case 'thead':
        return <thead key={key}>{children}</thead>;
      case 'tbody':
        return <tbody key={key}>{children}</tbody>;
      case 'tr':
        return <tr key={key}>{children}</tr>;
      case 'th': {
        const bg = node.attrs['data-bg-color'];
        return (
          <th
            key={key}
            style={{ ...style, ...(bg ? { backgroundColor: bg } : {}) }}
            className="border border-[#D4D4CD] dark:border-zinc-700 px-2.5 py-1.5 text-left font-semibold bg-[#F4F4EF] dark:bg-zinc-800"
          >
            {children}
          </th>
        );
      }
      case 'td': {
        const bg = node.attrs['data-bg-color'];
        return (
          <td
            key={key}
            style={{ ...style, ...(bg ? { backgroundColor: bg } : {}) }}
            className="border border-[#D4D4CD] dark:border-zinc-700 px-2.5 py-1.5 align-top"
          >
            {children}
          </td>
        );
      }
      case 'details':
        return (
          <details
            key={key}
            open
            className="my-2 pl-2 border-l-2 border-[#D8D8D2] dark:border-zinc-700"
          >
            {children}
          </details>
        );
      case 'summary':
        return (
          <summary key={key} className="font-semibold cursor-pointer">
            {children}
          </summary>
        );
      case 'strong':
      case 'b':
        return (
          <strong key={key} style={style} className="font-bold">
            {children}
          </strong>
        );
      case 'em':
      case 'i':
        return (
          <em key={key} style={style} className="italic">
            {children}
          </em>
        );
      case 'u':
        return (
          <u key={key} style={style}>
            {children}
          </u>
        );
      case 's':
      case 'del':
        return (
          <s key={key} style={style} className="opacity-70">
            {children}
          </s>
        );
      default:
        return (
          <span key={key} style={style}>
            {children}
          </span>
        );
    }
  });
}

export interface UniversalSearchDetailPaneProps {
  result: UniversalSearchResult | null;
  positiveTerms: readonly SearchPositiveTerm[];
  activeMatchIdx: number;
  onChangeActiveMatchIdx: (nextIdx: number) => void;
  onRenderedMatchCountChange?: (count: number) => void;
  onEditNoteHere: (noteId: string) => void;
  onCreateLinkedNoteForDoc: (doc: UniversalSearchDocument) => void;
  onNavigateToEntity: (doc: UniversalSearchDocument) => void;
  onOpenCalendar?: () => void;
}

export const UniversalSearchDetailPane: React.FC<UniversalSearchDetailPaneProps> = ({
  result,
  positiveTerms,
  activeMatchIdx,
  onChangeActiveMatchIdx,
  onRenderedMatchCountChange,
  onEditNoteHere,
  onCreateLinkedNoteForDoc,
  onNavigateToEntity,
  onOpenCalendar,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const parsedAst = useMemo(
    () => (result?.doc.previewHtml ? parseHtmlToAst(result.doc.previewHtml) : null),
    [result?.doc.previewHtml]
  );

  // Build highlighted React nodes + count exact rendered occurrences
  const renderedContent = useMemo(() => {
    if (!result) return null;
    const { doc } = result;
    const counter: HighlightCounter = { current: 0 };

    const titleNode = renderHighlightedTextSegments(
      doc.title,
      positiveTerms,
      counter,
      activeMatchIdx,
      'title'
    );

    const metaNodes = doc.metadataFields.map((f, idx) => ({
      label: f.label,
      valueNode: renderHighlightedTextSegments(
        f.value,
        positiveTerms,
        counter,
        activeMatchIdx,
        `meta-${idx}`
      ),
    }));

    const bodyNode = parsedAst ? (
      <div className="text-[14px] text-[#191918] dark:text-[#ECECE9]">
        {renderHighlightedAstNodes(parsedAst.children, positiveTerms, counter, activeMatchIdx, 'html')}
      </div>
    ) : doc.bodyPlainText ? (
      <div className="text-[14px] whitespace-pre-wrap leading-relaxed text-[#191918] dark:text-[#ECECE9]">
        {renderHighlightedTextSegments(
          doc.bodyPlainText,
          positiveTerms,
          counter,
          activeMatchIdx,
          'plain'
        )}
      </div>
    ) : (
      <p className="text-xs italic text-[#8A8A84] dark:text-zinc-500">
        Sin contenido de texto todavía.
      </p>
    );

    return {
      titleNode,
      metaNodes,
      bodyNode,
      totalRenderedMatches: counter.current,
    };
  }, [result, positiveTerms, activeMatchIdx, parsedAst]);

  const totalRendered = renderedContent?.totalRenderedMatches ?? 0;

  useEffect(() => {
    onRenderedMatchCountChange?.(totalRendered);
  }, [totalRendered, onRenderedMatchCountChange]);

  // Smoothly scroll the active highlighted occurrence into view
  useEffect(() => {
    if (!scrollContainerRef.current || totalRendered === 0) return;
    const clampedIdx = Math.max(0, Math.min(activeMatchIdx, totalRendered - 1));
    const el = scrollContainerRef.current.querySelector<HTMLElement>(
      `[data-search-match-idx="${clampedIdx}"]`
    );
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [result?.doc.id, activeMatchIdx, totalRendered]);

  if (!result || !renderedContent) {
    return (
      <div
        data-testid="universal-search-detail-empty"
        className="flex-1 flex flex-col items-center justify-center p-10 text-center text-[#6B6B66] dark:text-zinc-400 space-y-2"
      >
        <Search className="w-8 h-8 opacity-35" />
        <p className="text-sm font-medium">Selecciona un resultado para ver su vista previa</p>
        <p className="text-xs opacity-75">
          Usa <kbd className="px-1 py-0.5 rounded bg-black/[0.06] dark:bg-white/[0.08] font-mono">↑</kbd>{' '}
          <kbd className="px-1 py-0.5 rounded bg-black/[0.06] dark:bg-white/[0.08] font-mono">↓</kbd> para recorrer la lista y{' '}
          <kbd className="px-1 py-0.5 rounded bg-black/[0.06] dark:bg-white/[0.08] font-mono">F3</kbd> /{' '}
          <kbd className="px-1 py-0.5 rounded bg-black/[0.06] dark:bg-white/[0.08] font-mono">⌘G</kbd> para saltar entre ocurrencias.
        </p>
      </div>
    );
  }

  const { doc } = result;
  const clampedActive = totalRendered > 0 ? Math.max(0, Math.min(activeMatchIdx, totalRendered - 1)) : 0;

  const goNext = () => {
    if (totalRendered <= 0) return;
    onChangeActiveMatchIdx((clampedActive + 1) % totalRendered);
  };
  const goPrev = () => {
    if (totalRendered <= 0) return;
    onChangeActiveMatchIdx((clampedActive - 1 + totalRendered) % totalRendered);
  };

  const canNavigateToCronograma =
    doc.source === 'release' ||
    doc.source === 'project' ||
    doc.source === 'task' ||
    doc.source === 'milestone' ||
    doc.source === 'calendar';

  return (
    <div
      data-testid="universal-search-detail-pane"
      className="flex-1 min-w-0 h-full flex flex-col bg-[#F7F7F5] dark:bg-[#191919]"
    >
      {/* Sticky Occurrence Navigator + Direct Actions Bar */}
      <div className="px-5 py-2.5 border-b border-[#E6E6E0] dark:border-[#2C2C2A] bg-white/80 dark:bg-[#1F1F1E]/90 backdrop-blur-xs flex flex-wrap items-center justify-between gap-2 shrink-0">
        {/* Left: Occurrence Counter + Prev/Next */}
        <div
          data-testid="universal-search-occurrence-nav"
          className="flex items-center gap-1.5 text-xs"
        >
          {totalRendered > 0 ? (
            <>
              <span
                data-testid="universal-search-occurrence-counter"
                className="px-2 py-0.5 rounded-[5px] bg-amber-100 dark:bg-amber-950/70 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 font-mono font-semibold text-[11px]"
              >
                {clampedActive + 1} / {totalRendered}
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
          ) : (
            <span className="text-[11px] text-[#8A8A84] dark:text-zinc-500">
              {doc.subtitle || 'Vista previa'}
            </span>
          )}
        </div>

        {/* Right: Contextual Actions */}
        <div className="flex items-center gap-1.5 text-xs">
          {doc.linkedNoteId ? (
            <button
              type="button"
              data-testid="universal-search-edit-here-btn"
              onClick={() => onEditNoteHere(doc.linkedNoteId!)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[5px] bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer transition"
              title="Editar esta nota directamente aquí"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Editar nota aquí</span>
            </button>
          ) : doc.category === 'planning' ? (
            <button
              type="button"
              data-testid="universal-search-create-linked-note-btn"
              onClick={() => onCreateLinkedNoteForDoc(doc)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[5px] bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer transition"
              title="Crear y abrir nota de seguimiento para este elemento"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Crear seguimiento</span>
            </button>
          ) : null}

          {canNavigateToCronograma && (
            <button
              type="button"
              data-testid="universal-search-goto-gantt-btn"
              onClick={() => onNavigateToEntity(doc)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[5px] border border-[#D8D8D2] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 text-[#191918] dark:text-zinc-100 font-medium cursor-pointer transition"
              title="Abrir elemento en el Cronograma (⌘Enter)"
            >
              <span>Ir al Cronograma</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}

          {doc.source === 'calendar' && onOpenCalendar && (
            <button
              type="button"
              data-testid="universal-search-goto-calendar-btn"
              onClick={onOpenCalendar}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[5px] border border-violet-300 dark:border-violet-800 bg-violet-50 dark:bg-violet-950/40 hover:bg-violet-100 dark:hover:bg-violet-900/50 text-violet-700 dark:text-violet-300 font-medium cursor-pointer transition"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Calendario</span>
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Preview Body */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto px-7 py-6"
      >
        <div className="max-w-3xl mx-auto space-y-5">
          {/* Header Title & Code */}
          <div className="space-y-2">
            {doc.code && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-[4px] bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 font-mono text-xs font-bold">
                {doc.code}
              </span>
            )}
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#0C0C09] dark:text-zinc-50 break-words">
              {renderedContent.titleNode}
            </h1>
          </div>

          {/* Metadata Strip */}
          {renderedContent.metaNodes.length > 0 && (
            <div className="flex flex-wrap gap-2 pb-4 border-b border-[#E6E6E0] dark:border-zinc-800">
              {renderedContent.metaNodes.map((m, idx) => (
                <div
                  key={`${m.label}-${idx}`}
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded-[5px] bg-white dark:bg-zinc-900 border border-[#E6E6E0] dark:border-zinc-800 text-[11px]"
                >
                  <span className="font-semibold text-[#6B6B66] dark:text-zinc-400">
                    {m.label}:
                  </span>
                  <span className="text-[#191918] dark:text-zinc-200">{m.valueNode}</span>
                </div>
              ))}
            </div>
          )}

          {/* Rich Content Preview with AST Highlighted Occurrences */}
          <div className="rounded-[8px] border border-[#E6E6E0] dark:border-zinc-800 bg-white dark:bg-[#20201F] p-5 shadow-2xs">
            {renderedContent.bodyNode}
          </div>
        </div>
      </div>
    </div>
  );
};
