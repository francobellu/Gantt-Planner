import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bold,
  Code,
  Italic,
  List,
  ListOrdered,
  MessageSquare,
  Send,
  Strikethrough,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  ComputedGanttItem,
  GanttItem,
  GanttProject,
  ProjectAlertLevel,
  StatusComment,
} from '../types/gantt';
import {
  addStatusCommentToItem,
  addStatusCommentToProject,
  collectProjectRollupComments,
  deleteStatusCommentFromEntity,
  ProjectRollupComment,
} from '../utils/ganttEngine';

type StatusFormatAction = 'bold' | 'italic' | 'strike' | 'code' | 'ul' | 'ol';

/**
 * Serializes a contentEditable DOM subtree into the Markdown subset supported by
 * `FormattedStatusText` (**bold**, *italic*, ~~strike~~, `code`, `- ` lists, `1. ` lists).
 */
export function serializeRichEditorDomToMarkdown(root: HTMLElement): string {
  const serializeInline = (node: Node): string => {
    if (node.nodeType === 3) {
      return (node.textContent || '').replace(/\u00A0/g, ' ');
    }
    if (node.nodeType !== 1) return '';
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (tag === 'br') return '\n';
    const inner = Array.from(el.childNodes).map(serializeInline).join('');
    if (!inner) return '';
    if (tag === 'strong' || tag === 'b') return `**${inner}**`;
    if (tag === 'em' || tag === 'i') return `*${inner}*`;
    if (tag === 'del' || tag === 's' || tag === 'strike') return `~~${inner}~~`;
    if (tag === 'code') return `\`${inner}\``;
    return inner;
  };

  const lines: string[] = [];
  const pushInlineLines = (raw: string) => {
    const cleaned = raw.replace(/\n+$/, '');
    if (cleaned.includes('\n')) {
      lines.push(...cleaned.split('\n'));
    } else {
      lines.push(cleaned);
    }
  };

  const walkBlock = (node: Node) => {
    if (node.nodeType === 3) {
      const txt = (node.textContent || '').replace(/\u00A0/g, ' ');
      if (txt) pushInlineLines(txt);
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (tag === 'ul') {
      for (const child of Array.from(el.children)) {
        if (child.tagName.toLowerCase() === 'li') {
          const liText = Array.from(child.childNodes).map(serializeInline).join('').trim();
          lines.push(`- ${liText}`);
        }
      }
      return;
    }

    if (tag === 'ol') {
      let idx = 1;
      for (const child of Array.from(el.children)) {
        if (child.tagName.toLowerCase() === 'li') {
          const liText = Array.from(child.childNodes).map(serializeInline).join('').trim();
          lines.push(`${idx++}. ${liText}`);
        }
      }
      return;
    }

    if (tag === 'div' || tag === 'p') {
      const hasBlockKids = Array.from(el.children).some((c) => {
        const t = c.tagName.toLowerCase();
        return t === 'ul' || t === 'ol' || t === 'div' || t === 'p';
      });
      if (hasBlockKids) {
        Array.from(el.childNodes).forEach(walkBlock);
      } else {
        const inlineText = Array.from(el.childNodes).map(serializeInline).join('');
        pushInlineLines(inlineText);
      }
      return;
    }

    if (tag === 'br') {
      lines.push('');
      return;
    }

    pushInlineLines(serializeInline(el));
  };

  Array.from(root.childNodes).forEach(walkBlock);
  return lines.join('\n').replace(/\n+$/, '');
}

function renderInlineFormattedText(line: string, keyPrefix: string): React.ReactNode[] {
  const tokenRe = /(\*\*[^*\n]+?\*\*|\*[^*\n]+?\*|~~[^~\n]+?~~|`[^`\n]+?`)/g;
  const nodes: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let tokenIdx = 0;
  while ((match = tokenRe.exec(line)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(line.slice(lastIdx, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${tokenIdx++}`;
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={key} className="font-semibold text-[#0C0C09] dark:text-white">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      nodes.push(
        <del key={key} className="line-through opacity-75">
          {token.slice(2, -2)}
        </del>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key}
          className="px-1 py-0.2 rounded bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 font-mono text-[10.5px]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={key} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else {
      nodes.push(token);
    }
    lastIdx = match.index + token.length;
  }
  if (lastIdx < line.length) {
    nodes.push(line.slice(lastIdx));
  }
  return nodes.length > 0 ? nodes : [line];
}

export const FormattedStatusText: React.FC<{
  text: string;
  compact?: boolean;
  className?: string;
}> = ({ text, compact = false, className = '' }) => {
  if (compact) {
    return (
      <div className={`text-[11.5px] text-[#0C0C09] dark:text-zinc-200 leading-snug truncate ${className}`}>
        {renderInlineFormattedText(text.replace(/\r?\n+/g, ' · '), 'inline')}
      </div>
    );
  }
  const lines = text.split(/\r?\n/);
  return (
    <div className={`text-xs text-[#0C0C09] dark:text-zinc-100 leading-relaxed space-y-0.5 ${className}`}>
      {lines.map((line, idx) => {
        const ulMatch = line.match(/^\s*[-•*]\s+(.*)$/);
        if (ulMatch) {
          return (
            <div key={idx} className="flex items-start gap-1.5 pl-1">
              <span className="text-indigo-500 dark:text-indigo-400 font-bold select-none">•</span>
              <span className="flex-1 break-words">{renderInlineFormattedText(ulMatch[1], `ul-${idx}`)}</span>
            </div>
          );
        }
        const olMatch = line.match(/^\s*(\d+)\.\s+(.*)$/);
        if (olMatch) {
          return (
            <div key={idx} className="flex items-start gap-1.5 pl-1">
              <span className="font-mono text-[11px] font-bold text-indigo-600 dark:text-indigo-400 select-none">
                {`${olMatch[1]}.`}
              </span>
              <span className="flex-1 break-words">{renderInlineFormattedText(olMatch[2], `ol-${idx}`)}</span>
            </div>
          );
        }
        return (
          <div key={idx} className="whitespace-pre-wrap break-words min-h-[1em]">
            {line ? renderInlineFormattedText(line, `p-${idx}`) : '\u00A0'}
          </div>
        );
      })}
    </div>
  );
};

const ALERT_SHORT_LABELS: Record<ProjectAlertLevel, string> = {
  0: 'Normal',
  1: 'N1',
  2: 'N2',
  3: 'N3',
};

const ALERT_FULL_LABELS: Record<ProjectAlertLevel, string> = {
  0: 'Normal',
  1: 'N1 Baja',
  2: 'N2 Media',
  3: 'N3 Alta',
};

export function formatCommentDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    const datePart = d.toLocaleDateString('es-ES', {
      day: '2-digit',
      month: 'short',
      year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
    });
    const timePart = d.toLocaleTimeString('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
    });
    return `${datePart} · ${timePart}`;
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

export function formatCommentShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  try {
    return d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });
  } catch {
    return iso.slice(0, 10);
  }
}

function getAlertChipClasses(level: ProjectAlertLevel, active: boolean): string {
  if (!active) {
    return 'border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[#6B6B66] dark:text-zinc-400 hover:border-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-200';
  }
  if (level === 1) {
    return 'border-amber-400 bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300';
  }
  if (level === 2) {
    return 'border-orange-400 bg-orange-100 dark:bg-orange-950/60 text-orange-900 dark:text-orange-300';
  }
  if (level === 3) {
    return 'border-rose-500 bg-rose-100 dark:bg-rose-950/60 text-rose-900 dark:text-rose-300';
  }
  return 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300';
}

export interface StatusCommentsSectionProps {
  entityType: 'project' | 'item';
  project?: GanttProject;
  item?: ComputedGanttItem;
  projectItems?: ComputedGanttItem[];
  projectIndex?: number;
  defaultScope?: 'all' | 'own';
  onUpdateProject?: (project: GanttProject) => void;
  onUpdateItem?: (item: GanttItem, cascade: boolean) => void;
  compact?: boolean;
  autoFocus?: boolean;
}

export const StatusCommentsSection: React.FC<StatusCommentsSectionProps> = ({
  entityType,
  project,
  item,
  projectItems = [],
  projectIndex,
  defaultScope = 'own',
  onUpdateProject,
  onUpdateItem,
  compact = false,
  autoFocus = false,
}) => {
  const isItem = entityType === 'item' && Boolean(item);
  const currentAlert: ProjectAlertLevel = isItem
    ? ((item?.alertLevel ?? 0) as ProjectAlertLevel)
    : ((project?.alertLevel ?? 0) as ProjectAlertLevel);
  const currentProgress: number = isItem ? item?.progress ?? 0 : 0;

  const [text, setText] = useState('');
  const [draftAlert, setDraftAlert] = useState<ProjectAlertLevel>(currentAlert);
  const [draftProgress, setDraftProgress] = useState<number>(currentProgress);
  const [scope, setScope] = useState<'all' | 'own'>(defaultScope);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const editorRef = useRef<HTMLDivElement | null>(null);

  const entityId = isItem ? item?.id : project?.id;

  useEffect(() => {
    setDraftAlert(currentAlert);
    setDraftProgress(currentProgress);
    setConfirmDeleteId(null);
    setText('');
    if (editorRef.current) {
      editorRef.current.innerHTML = '';
    }
  }, [entityId, currentAlert, currentProgress]);

  useEffect(() => {
    setScope(defaultScope);
  }, [entityId, defaultScope]);

  useEffect(() => {
    if (autoFocus && editorRef.current) {
      editorRef.current.focus();
    }
  }, [autoFocus, entityId]);

  const ownComments: StatusComment[] = useMemo(() => {
    const raw = isItem ? item?.statusComments : project?.statusComments;
    return Array.isArray(raw) ? raw : [];
  }, [isItem, item?.statusComments, project?.statusComments]);

  const rollupComments: ProjectRollupComment[] = useMemo(() => {
    if (isItem || !project) return [];
    return collectProjectRollupComments(project, projectItems, projectIndex);
  }, [isItem, project, projectItems, projectIndex]);

  const hasSubtaskComments = !isItem && rollupComments.length > ownComments.length;

  const displayedComments: ProjectRollupComment[] = useMemo(() => {
    if (!isItem && hasSubtaskComments && scope === 'all') {
      return rollupComments;
    }
    return ownComments.map((c) => ({
      ...c,
      ownerType: isItem ? 'item' : 'project',
      ownerId: entityId || '',
    }));
  }, [isItem, hasSubtaskComments, scope, rollupComments, ownComments, entityId]);

  const alertChanged = draftAlert !== currentAlert;
  const progressChanged = isItem && draftProgress !== currentProgress;
  const canPublish = text.trim().length > 0;

  const handlePublish = () => {
    const trimmed = text.trim();
    if (!trimmed) return;

    if (isItem && item && onUpdateItem) {
      const updated = addStatusCommentToItem(item, {
        text: trimmed,
        nextAlertLevel: alertChanged ? draftAlert : undefined,
        nextProgress: progressChanged ? draftProgress : undefined,
      });
      onUpdateItem(updated, false);
      setText('');
      if (editorRef.current) editorRef.current.innerHTML = '';
      return;
    }

    if (!isItem && project && onUpdateProject) {
      const updated = addStatusCommentToProject(project, {
        text: trimmed,
        nextAlertLevel: alertChanged ? draftAlert : undefined,
      });
      onUpdateProject(updated);
      setText('');
      if (editorRef.current) editorRef.current.innerHTML = '';
    }
  };

  const syncEditorToMarkdown = () => {
    const el = editorRef.current;
    if (!el) return;
    setText(serializeRichEditorDomToMarkdown(el));
  };

  const applyEditorFormat = (action: StatusFormatAction) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();

    if (action === 'code') {
      const sel = typeof window !== 'undefined' ? window.getSelection() : null;
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        if (el.contains(range.commonAncestorContainer)) {
          const ancestorEl =
            range.commonAncestorContainer.nodeType === 1
              ? (range.commonAncestorContainer as HTMLElement)
              : range.commonAncestorContainer.parentElement;
          const existingCode = ancestorEl?.closest('code');
          if (existingCode && el.contains(existingCode)) {
            const txtNode = document.createTextNode(existingCode.textContent || '');
            existingCode.replaceWith(txtNode);
            const nextRange = document.createRange();
            nextRange.selectNodeContents(txtNode);
            sel.removeAllRanges();
            sel.addRange(nextRange);
          } else {
            const codeEl = document.createElement('code');
            codeEl.className =
              'px-1 py-0.2 rounded bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 font-mono text-[10.5px]';
            const selectedText = range.toString() || 'código';
            codeEl.textContent = selectedText;
            range.deleteContents();
            range.insertNode(codeEl);
            const nextRange = document.createRange();
            nextRange.setStartAfter(codeEl);
            nextRange.collapse(true);
            sel.removeAllRanges();
            sel.addRange(nextRange);
          }
        }
      }
      syncEditorToMarkdown();
      return;
    }

    const cmdMap: Record<Exclude<StatusFormatAction, 'code'>, string> = {
      bold: 'bold',
      italic: 'italic',
      strike: 'strikeThrough',
      ul: 'insertUnorderedList',
      ol: 'insertOrderedList',
    };
    if (typeof document !== 'undefined' && typeof document.execCommand === 'function') {
      document.execCommand(cmdMap[action], false);
    }
    syncEditorToMarkdown();
  };

  const handleDelete = (comment: ProjectRollupComment) => {
    if (comment.ownerType === 'project' && project && onUpdateProject) {
      onUpdateProject(deleteStatusCommentFromEntity(project, comment.id));
    } else if (comment.ownerType === 'item' && onUpdateItem) {
      const targetItem =
        isItem && item && item.id === comment.ownerId
          ? item
          : projectItems.find((it) => it.id === comment.ownerId);
      if (targetItem) {
        onUpdateItem(deleteStatusCommentFromEntity(targetItem, comment.id), false);
      }
    }
    setConfirmDeleteId(null);
  };

  return (
    <div
      data-testid={`status-comments-section-${entityType}-${entityId || 'none'}`}
      className="flex flex-col gap-2.5"
    >
      {/* Scope switch when project has subtask comments */}
      {hasSubtaskComments && (
        <div
          data-testid="status-comments-scope-tabs"
          className="flex items-center gap-1 p-1 rounded-[4px] bg-[#F4F4F1] dark:bg-zinc-800/80 border border-[#E2E2DC] dark:border-zinc-700"
        >
          <button
            type="button"
            data-testid="status-comments-scope-all"
            onClick={() => setScope('all')}
            className={`flex-1 px-2 py-1 rounded-[3px] text-[11px] font-semibold transition cursor-pointer ${
              scope === 'all'
                ? 'bg-white dark:bg-zinc-900 text-indigo-700 dark:text-indigo-300 shadow-xs border border-indigo-200 dark:border-indigo-800'
                : 'text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-200'
            }`}
          >
            {`Todo (${rollupComments.length})`}
          </button>
          <button
            type="button"
            data-testid="status-comments-scope-own"
            onClick={() => setScope('own')}
            className={`flex-1 px-2 py-1 rounded-[3px] text-[11px] font-semibold transition cursor-pointer ${
              scope === 'own'
                ? 'bg-white dark:bg-zinc-900 text-indigo-700 dark:text-indigo-300 shadow-xs border border-indigo-200 dark:border-indigo-800'
                : 'text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-200'
            }`}
          >
            {`Solo proyecto (${ownComments.length})`}
          </button>
        </div>
      )}

      {/* Composer */}
      <div className="rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-[#FCFCFA] dark:bg-zinc-900/60 p-2.5 space-y-2">
        {/* Basic Text Formatting Toolbar */}
        <div
          data-testid="status-comment-format-toolbar"
          className="flex items-center gap-0.5 flex-wrap pb-1 border-b border-[#E2E2DC]/80 dark:border-zinc-800"
        >
          {(
            [
              { action: 'bold', icon: Bold, title: 'Negrita (⌘/Ctrl + B)' },
              { action: 'italic', icon: Italic, title: 'Cursiva (⌘/Ctrl + I)' },
              { action: 'strike', icon: Strikethrough, title: 'Tachado' },
              { action: 'code', icon: Code, title: 'Código en línea' },
              { action: 'ul', icon: List, title: 'Lista con viñetas' },
              { action: 'ol', icon: ListOrdered, title: 'Lista numerada' },
            ] as const
          ).map(({ action, icon: Icon, title }) => (
            <button
              key={action}
              type="button"
              data-testid={`status-format-${action}-btn`}
              title={title}
              aria-label={title}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyEditorFormat(action)}
              className="p-1 rounded-[3px] text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer"
            >
              <Icon className="w-3.5 h-3.5" />
            </button>
          ))}
        </div>

        <div className="relative">
          {text.length === 0 && (
            <div className="pointer-events-none absolute left-2.5 top-1.5 text-xs text-[#9A9A94] select-none">
              Escribe una actualización de seguimiento... (⌘/Ctrl + Enter)
            </div>
          )}
          <div
            ref={editorRef}
            role="textbox"
            aria-multiline="true"
            aria-label="Actualización de seguimiento"
            data-testid="status-comment-input"
            contentEditable={true}
            suppressContentEditableWarning={true}
            onInput={syncEditorToMarkdown}
            onPaste={(e) => {
              e.preventDefault();
              const plain = e.clipboardData?.getData('text/plain') || '';
              if (typeof document !== 'undefined' && typeof document.execCommand === 'function') {
                document.execCommand('insertText', false, plain);
              }
              syncEditorToMarkdown();
            }}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                handlePublish();
              } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
                e.preventDefault();
                applyEditorFormat('bold');
              } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i') {
                e.preventDefault();
                applyEditorFormat('italic');
              }
            }}
            className={`w-full px-2.5 py-1.5 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-[#0C0C09] dark:text-zinc-100 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/30 overflow-y-auto break-words [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_code]:px-1 [&_code]:rounded [&_code]:bg-zinc-100 dark:[&_code]:bg-zinc-800 [&_code]:border [&_code]:border-zinc-200 dark:[&_code]:border-zinc-700 [&_code]:font-mono [&_code]:text-[10.5px] [&_s]:line-through [&_del]:line-through ${
              compact ? 'min-h-[44px] max-h-[140px]' : 'min-h-[64px] max-h-[200px]'
            }`}
          />
        </div>

        {/* Optional Alert Level selector */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400">
            Alerta
          </span>
          <div className="flex items-center gap-1 flex-wrap">
            {([0, 1, 2, 3] as ProjectAlertLevel[]).map((lvl) => (
              <button
                key={lvl}
                type="button"
                data-testid={`status-comment-alert-chip-${lvl}`}
                onClick={() => setDraftAlert(lvl)}
                className={`px-2 py-0.5 rounded-[3px] border text-[10px] font-mono font-bold transition cursor-pointer ${getAlertChipClasses(
                  lvl,
                  draftAlert === lvl
                )}`}
              >
                {ALERT_SHORT_LABELS[lvl]}
              </button>
            ))}
          </div>
        </div>

        {/* Optional Progress selector (items only) */}
        {isItem && (
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400">
              Progreso
            </span>
            <div className="flex items-center gap-1 flex-wrap">
              {[0, 25, 50, 75, 100].map((p) => (
                <button
                  key={p}
                  type="button"
                  data-testid={`status-comment-progress-chip-${p}`}
                  onClick={() => setDraftProgress(p)}
                  className={`px-1.5 py-0.5 rounded-[3px] border text-[10px] font-mono font-bold transition cursor-pointer ${
                    draftProgress === p
                      ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                      : 'border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[#6B6B66] dark:text-zinc-400 hover:border-zinc-400'
                  }`}
                >
                  {`${p}%`}
                </button>
              ))}
              <input
                type="number"
                data-testid="status-comment-progress-input"
                min={0}
                max={100}
                step={5}
                value={draftProgress}
                onChange={(e) =>
                  setDraftProgress(Math.min(100, Math.max(0, Number(e.target.value) || 0)))
                }
                className="w-12 px-1.5 py-0.5 rounded-[3px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono text-[10px] text-[#0C0C09] dark:text-zinc-100"
              />
            </div>
          </div>
        )}

        {/* Atomic delta preview */}
        {(alertChanged || progressChanged) && (
          <div
            data-testid="status-comment-delta-preview"
            className="flex items-center gap-1.5 flex-wrap px-2 py-1 rounded-[3px] bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-[10px] text-indigo-800 dark:text-indigo-300"
          >
            <Zap className="w-3 h-3 shrink-0" />
            <span>Al publicar se actualizará:</span>
            {alertChanged && (
              <span className="font-mono font-bold">
                {`Alerta ${ALERT_SHORT_LABELS[currentAlert]} → ${ALERT_SHORT_LABELS[draftAlert]}`}
              </span>
            )}
            {progressChanged && (
              <span className="font-mono font-bold">
                {`Progreso ${currentProgress}% → ${draftProgress}%`}
              </span>
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="text-[10px] text-[#6B6B66] dark:text-zinc-400">
            ⌘/Ctrl + Enter
          </span>
          <button
            type="button"
            data-testid="status-comment-publish-btn"
            disabled={!canPublish}
            onClick={handlePublish}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] bg-[#0C0C09] dark:bg-indigo-600 text-white text-[11px] font-semibold hover:bg-zinc-800 dark:hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
          >
            <Send className="w-3 h-3" />
            <span>Publicar</span>
          </button>
        </div>
      </div>

      {/* Chronological Timeline */}
      {displayedComments.length === 0 ? (
        <div
          data-testid="status-comments-empty"
          className="text-center py-5 px-3 rounded-[4px] border border-dashed border-[#E2E2DC] dark:border-zinc-700 text-[11px] text-[#6B6B66] dark:text-zinc-400"
        >
          Sin comentarios de seguimiento todavía.
        </div>
      ) : (
        <div data-testid="status-comments-list" className="space-y-2">
          {displayedComments.map((c, idx) => {
            const isConfirming = confirmDeleteId === c.id;
            return (
              <div
                key={`${c.ownerId}-${c.id}`}
                data-testid={`status-comment-card-${c.id}`}
                className={`rounded-[4px] border border-[#E2E2DC] dark:border-zinc-800 bg-white dark:bg-zinc-900 p-2.5 space-y-1.5 ${
                  idx === 0 ? 'border-l-2 border-l-indigo-500' : ''
                }`}
              >
                {c.sourceCode && (
                  <div
                    data-testid={`status-comment-origin-${c.id}`}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-[10px] font-mono font-bold text-indigo-700 dark:text-indigo-300 max-w-full"
                  >
                    <span className="truncate">
                      {`↳ ${c.sourceCode}${c.sourceName ? ` · ${c.sourceName}` : ''}`}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] text-[#6B6B66] dark:text-zinc-400">
                    {formatCommentDateTime(c.createdAt)}
                    {idx === 0 ? ' · Último' : ''}
                  </span>
                  {isConfirming ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        data-testid={`status-comment-confirm-delete-${c.id}`}
                        onClick={() => handleDelete(c)}
                        className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
                      >
                        Eliminar
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-1.5 py-0.5 rounded text-[10px] text-[#6B6B66] hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid={`status-comment-delete-${c.id}`}
                      onClick={() => setConfirmDeleteId(c.id)}
                      className="p-0.5 rounded text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
                      title="Eliminar comentario"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <FormattedStatusText text={c.text} />

                {(c.alertLevelAfter !== undefined || c.progressAfter !== undefined) && (
                  <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                    {c.alertLevelAfter !== undefined && (
                      <span className="px-1.5 py-0.5 rounded-[3px] bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-800 text-orange-800 dark:text-orange-300 font-mono text-[10px] font-bold">
                        {`Alerta ${ALERT_SHORT_LABELS[(c.alertLevelBefore ?? 0) as ProjectAlertLevel]} → ${ALERT_SHORT_LABELS[c.alertLevelAfter]}`}
                      </span>
                    )}
                    {c.progressAfter !== undefined && (
                      <span className="px-1.5 py-0.5 rounded-[3px] bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 font-mono text-[10px] font-bold">
                        {`Progreso ${c.progressBefore ?? 0}% → ${c.progressAfter}%`}
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export interface StatusCommentsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  entityType: 'project' | 'item';
  code?: string;
  project?: GanttProject;
  item?: ComputedGanttItem;
  projectItems?: ComputedGanttItem[];
  projectIndex?: number;
  projectProgress?: number;
  defaultScope?: 'all' | 'own';
  onUpdateProject?: (project: GanttProject) => void;
  onUpdateItem?: (item: GanttItem, cascade: boolean) => void;
}

export const StatusCommentsDrawer: React.FC<StatusCommentsDrawerProps> = ({
  isOpen,
  onClose,
  entityType,
  code,
  project,
  item,
  projectItems = [],
  projectIndex,
  projectProgress,
  defaultScope = 'own',
  onUpdateProject,
  onUpdateItem,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;
  const isItem = entityType === 'item' && Boolean(item);
  const title = isItem ? item?.name || '' : project?.name || '';
  const levelLabel = isItem
    ? item?.type === 'milestone'
      ? 'HITO'
      : 'TAREA'
    : 'PROYECTO';
  const alertLevel = (isItem ? item?.alertLevel ?? 0 : project?.alertLevel ?? 0) as ProjectAlertLevel;
  const progress = isItem ? item?.progress ?? 0 : projectProgress ?? 0;

  return (
    <div
      data-testid="status-comments-drawer-overlay"
      className="fixed inset-0 z-50 flex justify-end bg-black/25 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        data-testid="status-comments-drawer"
        className="w-full max-w-md h-full bg-white dark:bg-zinc-950 border-l border-[#E2E2DC] dark:border-zinc-800 shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 bg-[#F4F4F1] dark:bg-zinc-900 border-b border-[#E2E2DC] dark:border-zinc-800 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 font-mono text-[10px] font-bold">
                <MessageSquare className="w-3 h-3" />
                <span>Seguimiento</span>
              </span>
              <span className="px-1.5 py-0.5 rounded-[3px] bg-[#E4E4DE] dark:bg-zinc-800 text-[#0C0C09] dark:text-zinc-200 font-mono text-[10px] font-bold">
                {levelLabel}
              </span>
              {code && (
                <span className="font-mono text-[10px] font-bold text-[#6B6B66] dark:text-zinc-400">
                  {`#${code}`}
                </span>
              )}
              <span
                className={`px-1.5 py-0.5 rounded-[3px] border font-mono text-[10px] font-bold ${getAlertChipClasses(
                  alertLevel,
                  alertLevel > 0
                )}`}
              >
                {ALERT_FULL_LABELS[alertLevel]}
              </span>
              <span className="font-mono text-[10px] font-bold text-[#6B6B66] dark:text-zinc-400">
                {`${progress}%`}
              </span>
            </div>
            <h2 className="mt-1.5 text-sm font-bold text-[#0C0C09] dark:text-zinc-100 leading-snug break-words">
              {title}
            </h2>
          </div>
          <button
            type="button"
            data-testid="status-comments-drawer-close"
            onClick={onClose}
            className="p-1.5 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[#6B6B66] hover:text-[#0C0C09] dark:hover:text-zinc-100 cursor-pointer shrink-0"
            title="Cerrar (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          <StatusCommentsSection
            entityType={entityType}
            project={project}
            item={item}
            projectItems={projectItems}
            projectIndex={projectIndex}
            defaultScope={defaultScope}
            onUpdateProject={onUpdateProject}
            onUpdateItem={onUpdateItem}
            autoFocus
          />
        </div>
      </aside>
    </div>
  );
};

export interface EntityCommentsDrawerTarget {
  entityType: 'project' | 'item';
  id: string;
  code?: string;
  defaultScope?: 'own' | 'all';
}

interface EntityCommentsDrawerProps {
  target: EntityCommentsDrawerTarget | null;
  projects: GanttProject[];
  items: ComputedGanttItem[];
  defaultProjectScope?: 'own' | 'all';
  onClose: () => void;
  onUpdateProject?: (project: GanttProject) => void;
  onUpdateItem?: (item: GanttItem, autoCascade: boolean) => void;
}

/**
 * Shared EntityCommentsDrawer wrapper that resolves project/item target + progress
 * identically for both Cronograma (GanttWorkspace) and Planificación (ReportsView).
 */
export const EntityCommentsDrawer: React.FC<EntityCommentsDrawerProps> = ({
  target,
  projects,
  items,
  defaultProjectScope = 'all',
  onClose,
  onUpdateProject,
  onUpdateItem,
}) => {
  if (!target) return null;

  if (target.entityType === 'project') {
    const targetProj = projects.find((p) => p.id === target.id);
    if (!targetProj) return null;
    const projItems = items.filter((it) => it.projectId === targetProj.id);
    const avgProg =
      projItems.length > 0
        ? Math.round(projItems.reduce((acc, it) => acc + (it.progress || 0), 0) / projItems.length)
        : 0;
    return (
      <StatusCommentsDrawer
        isOpen={true}
        onClose={onClose}
        entityType="project"
        code={target.code}
        project={targetProj}
        projectItems={projItems}
        projectIndex={targetProj.projectIndex}
        projectProgress={avgProg}
        defaultScope={target.defaultScope || defaultProjectScope}
        onUpdateProject={onUpdateProject}
        onUpdateItem={onUpdateItem}
      />
    );
  }

  const targetItem = items.find((it) => it.id === target.id);
  if (!targetItem) return null;
  return (
    <StatusCommentsDrawer
      isOpen={true}
      onClose={onClose}
      entityType="item"
      code={target.code}
      item={targetItem}
      onUpdateItem={onUpdateItem}
    />
  );
};
