import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, ExternalLink, FileText, Layers } from 'lucide-react';
import type {
  FreeNote,
  FreeNoteLinkedEntityType,
  FreeNoteMentionCandidate,
  FreeNoteMentionEntityType,
  FreeNotesHierarchyData,
} from '../../types/notes';
import {
  collectSubElementNotes,
  extractPlainTextFromNoteHtml,
  parseHtmlToAst,
  resolveLinkedNoteForEntity,
  type SubElementNoteEntry,
} from '../../utils/notesEngine';
import { TextWithDateChips } from '../DateChipBadge';
import type { NotionLiteEditorProps } from '../NotionLiteEditor';

export interface LinkedNoteBridge {
  notes: FreeNote[];
  notesMap: Map<string, FreeNote>;
  planHierarchy?: FreeNotesHierarchyData;
  mentionCandidates: FreeNoteMentionCandidate[];
  liveEntityIds: Set<string>;
  EditorComponent: React.ComponentType<NotionLiteEditorProps>;
  onEnsureLinkedNote: (params: {
    entityType: FreeNoteLinkedEntityType;
    entityId: string;
    title: string;
    code?: string;
    icon?: string;
    linkedNoteId?: string;
    initialHtml?: string;
  }) => FreeNote;
  onUpdateNote: (id: string, patch: Partial<FreeNote>) => void;
  onOpenNoteInNotesPage: (noteId: string) => void;
  onClickMention: (mention: {
    id: string;
    entityType: FreeNoteMentionEntityType;
    label: string;
  }) => void;
}

type AstNode = ReturnType<typeof parseHtmlToAst>;

function parseSafeInlineStyle(styleStr?: string): React.CSSProperties | undefined {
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

function renderInlineAstNodes(
  nodes: AstNode[],
  releaseId: string | undefined,
  keyPrefix: string
): React.ReactNode {
  return nodes.map((node, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (node.kind === 'text') {
      return <TextWithDateChips key={key} text={node.text} releaseId={releaseId} />;
    }
    if (node.tag === 'br') return <br key={key} />;
    if (node.tag === 'label' || node.tag === 'input') return null;

    if (node.tag === 'span' && node.attrs['data-type'] === 'gantt-mention') {
      const code = (node.attrs['data-code'] || '').trim();
      const label = (node.attrs['data-label'] || '').trim();
      return (
        <span
          key={key}
          className="inline-flex items-center px-1 py-0 mx-0.5 rounded-[3px] bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-700 text-indigo-700 dark:text-indigo-200 font-semibold text-[10px]"
        >
          {code ? `@${code} · ${label}` : `@${label}`}
        </span>
      );
    }

    const children = renderInlineAstNodes(node.children, releaseId, key);
    const style = parseSafeInlineStyle(node.attrs.style);
    switch (node.tag) {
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
          <u key={key} style={style} className="underline">
            {children}
          </u>
        );
      case 's':
      case 'del':
      case 'strike':
        return (
          <s key={key} style={style} className="line-through opacity-70">
            {children}
          </s>
        );
      case 'code':
        return (
          <code
            key={key}
            className="px-1 py-0 rounded bg-[#E8E8E2] dark:bg-zinc-800 font-mono text-[10px]"
          >
            {children}
          </code>
        );
      case 'mark': {
        const bg = node.attrs['data-color'];
        return (
          <mark
            key={key}
            style={bg ? { backgroundColor: bg } : style}
            className="px-0.5 rounded-[2px] text-inherit"
          >
            {children}
          </mark>
        );
      }
      case 'a':
        return (
          <span key={key} className="underline text-indigo-600 dark:text-indigo-400">
            {children}
          </span>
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

function renderBlockAstNodes(
  nodes: AstNode[],
  releaseId: string | undefined,
  keyPrefix: string
): React.ReactNode {
  return nodes.map((node, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (node.kind === 'text') {
      if (!node.text.trim()) return null;
      return (
        <div key={key} className="leading-snug break-words">
          <TextWithDateChips text={node.text} releaseId={releaseId} />
        </div>
      );
    }

    const indent = Math.max(0, Math.min(6, parseInt(node.attrs['data-indent'] || '0', 10) || 0));
    const indentStyle: React.CSSProperties | undefined =
      indent > 0 ? { paddingLeft: `${indent * 12}px` } : undefined;

    switch (node.tag) {
      case 'h1':
        return (
          <div key={key} style={indentStyle} className="font-bold text-[12.5px] leading-snug break-words">
            {renderInlineAstNodes(node.children, releaseId, key)}
          </div>
        );
      case 'h2':
        return (
          <div key={key} style={indentStyle} className="font-bold text-[11.5px] leading-snug break-words">
            {renderInlineAstNodes(node.children, releaseId, key)}
          </div>
        );
      case 'h3':
      case 'h4':
        return (
          <div key={key} style={indentStyle} className="font-semibold text-[11px] leading-snug break-words">
            {renderInlineAstNodes(node.children, releaseId, key)}
          </div>
        );
      case 'p': {
        const hasContent = node.children.some(
          (c) => (c.kind === 'text' && c.text.trim().length > 0) || c.kind === 'element'
        );
        if (!hasContent) return null;
        return (
          <div key={key} style={indentStyle} className="leading-snug break-words">
            {renderInlineAstNodes(node.children, releaseId, key)}
          </div>
        );
      }
      case 'ul':
      case 'ol': {
        const isTask = node.attrs['data-type'] === 'tasklist';
        const isOrdered = node.tag === 'ol';
        let num = 1;
        return (
          <div key={key} style={indentStyle} className="space-y-0.5 pl-1">
            {node.children.map((li, liIdx) => {
              if (li.kind !== 'element' || li.tag !== 'li') return null;
              const itemTask =
                isTask || li.attrs['data-type'] === 'taskitem' || 'data-checked' in li.attrs;
              const checked = li.attrs['data-checked'] === 'true';
              const marker = itemTask ? (checked ? '☑' : '☐') : isOrdered ? `${num++}.` : '•';
              return (
                <div key={`${key}-li-${liIdx}`} className="flex items-start gap-1.5 leading-snug">
                  <span className="font-mono text-[10px] font-bold text-indigo-500 shrink-0 select-none">
                    {marker}
                  </span>
                  <div className={`min-w-0 flex-1 ${checked ? 'line-through opacity-65' : ''}`}>
                    {renderBlockAstNodes(li.children, releaseId, `${key}-li-${liIdx}`)}
                  </div>
                </div>
              );
            })}
          </div>
        );
      }
      case 'blockquote':
        return (
          <div
            key={key}
            style={indentStyle}
            className="border-l-2 border-indigo-400 pl-2 opacity-85 italic"
          >
            {renderBlockAstNodes(node.children, releaseId, key)}
          </div>
        );
      case 'details':
        return (
          <div key={key} className="pl-1 border-l border-[#D8D8D2] dark:border-zinc-700 space-y-0.5">
            {renderBlockAstNodes(node.children, releaseId, key)}
          </div>
        );
      case 'summary':
        return (
          <div key={key} className="font-semibold leading-snug">
            ▾ {renderInlineAstNodes(node.children, releaseId, key)}
          </div>
        );
      case 'div':
        if (node.attrs['data-type'] === 'callout') {
          const emoji = node.attrs['data-emoji'] || '💡';
          return (
            <div
              key={key}
              className="px-1.5 py-0.5 rounded-[3px] bg-indigo-50/80 dark:bg-indigo-950/40 border-l-2 border-indigo-500 flex items-start gap-1"
            >
              <span className="shrink-0">{emoji}</span>
              <div className="min-w-0 flex-1">
                {renderBlockAstNodes(node.children, releaseId, key)}
              </div>
            </div>
          );
        }
        return (
          <React.Fragment key={key}>
            {renderBlockAstNodes(node.children, releaseId, key)}
          </React.Fragment>
        );
      case 'table':
        return (
          <div key={key} className="text-[10px] font-mono opacity-75 italic">
            [Tabla en nota]
          </div>
        );
      default:
        return (
          <React.Fragment key={key}>
            {renderBlockAstNodes(node.children, releaseId, key)}
          </React.Fragment>
        );
    }
  });
}

export const NoteHtmlPreview: React.FC<{
  html: string;
  compact?: boolean;
  releaseId?: string;
  invertOnDark?: boolean;
}> = ({ html, compact = false, releaseId, invertOnDark = false }) => {
  const plain = useMemo(() => extractPlainTextFromNoteHtml(html), [html]);
  const ast = useMemo(() => (compact ? null : parseHtmlToAst(html || '')), [html, compact]);

  if (!plain) return null;

  if (compact) {
    return (
      <div
        data-testid="linked-note-preview"
        className={`text-[11px] truncate ${
          invertOnDark
            ? 'text-white/95 dark:text-[#0C0C09]'
            : 'text-[#0C0C09] dark:text-zinc-100'
        }`}
      >
        <TextWithDateChips text={plain.replace(/\s+/g, ' ')} releaseId={releaseId} />
      </div>
    );
  }

  return (
    <div
      data-testid="linked-note-preview"
      className={`text-[11px] space-y-0.5 ${
        invertOnDark
          ? 'text-white/95 dark:text-[#0C0C09]'
          : 'text-[#0C0C09] dark:text-zinc-100'
      }`}
    >
      {ast && renderBlockAstNodes(ast.children, releaseId, 'np')}
    </div>
  );
};

export interface SubElementNotesSectionProps {
  entityType: FreeNoteLinkedEntityType;
  entityId: string;
  notes: readonly FreeNote[] | Map<string, FreeNote>;
  hierarchy?: FreeNotesHierarchyData;
  onOpenNote: (noteId: string) => void;
  compact?: boolean;
}

export const SubElementNotesSection: React.FC<SubElementNotesSectionProps> = ({
  entityType,
  entityId,
  notes,
  hierarchy,
  onOpenNote,
  compact = false,
}) => {
  const [expanded, setExpanded] = useState(true);
  const { entries, totalNotesCount } = useMemo(
    () =>
      collectSubElementNotes({
        entityType,
        entityId,
        notes,
        hierarchy,
      }),
    [entityType, entityId, notes, hierarchy]
  );

  if (entries.length === 0) return null;

  const renderEntry = (entry: SubElementNoteEntry, depth: number): React.ReactNode => (
    <div
      key={`${entry.entityType}-${entry.entityId}`}
      data-testid={`subelement-note-card-${entry.entityId}`}
      className={
        depth > 0
          ? 'ml-3 pl-2.5 border-l-2 border-[#E2E2DC] dark:border-zinc-800 space-y-1.5'
          : 'space-y-1.5'
      }
    >
      <div
        className={`rounded-[6px] border border-[#E6E6E0] dark:border-zinc-800 bg-[#FAF9F6] dark:bg-zinc-900/60 ${
          compact ? 'px-2.5 py-2' : 'px-3.5 py-2.5'
        } space-y-1.5`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {entry.entityType === 'project' ? (
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: entry.color || '#6366F1' }}
              />
            ) : (
              <span className="text-[11px] leading-none shrink-0">
                {entry.isMilestone ? '◆' : '✅'}
              </span>
            )}
            {entry.code && (
              <span className="px-1.5 py-0.2 rounded-[3px] text-[9.5px] font-mono font-bold uppercase tracking-tight bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/70 shrink-0">
                {entry.code}
              </span>
            )}
            {entry.note ? (
              <button
                type="button"
                data-testid={`subelement-note-open-${entry.note.id}`}
                onClick={() => onOpenNote(entry.note!.id)}
                className="text-left text-xs font-semibold text-[#0C0C09] dark:text-zinc-100 hover:text-indigo-600 dark:hover:text-indigo-400 hover:underline truncate cursor-pointer"
                title="Abrir nota del subelemento"
              >
                {entry.title}
              </button>
            ) : (
              <span className="text-xs font-semibold text-[#55544E] dark:text-zinc-300 truncate">
                {entry.title}
              </span>
            )}
          </div>
          {entry.note && (
            <button
              type="button"
              onClick={() => onOpenNote(entry.note!.id)}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] text-[10px] font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 shrink-0 cursor-pointer transition"
              title="Abrir esta nota"
            >
              <span>Abrir</span>
              <ExternalLink className="w-2.5 h-2.5" />
            </button>
          )}
        </div>

        {entry.note && (
          <div className={compact ? 'text-[11px]' : 'text-[12px]'}>
            <NoteHtmlPreview html={entry.note.contentHtml} />
          </div>
        )}
      </div>

      {entry.children.length > 0 && (
        <div className="space-y-1.5">
          {entry.children.map((child) => renderEntry(child, depth + 1))}
        </div>
      )}
    </div>
  );

  return (
    <div
      data-testid="linked-subelement-notes-section"
      className={
        compact
          ? 'mt-3 pt-3 border-t border-[#E6E6E0] dark:border-zinc-800 space-y-2'
          : 'mt-8 pt-5 border-t border-[#E6E6E0] dark:border-zinc-800 space-y-3'
      }
    >
      <button
        type="button"
        data-testid="linked-subelement-notes-toggle"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between gap-2 text-left group cursor-pointer"
      >
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#55544E] dark:text-zinc-300 group-hover:text-[#0C0C09] dark:group-hover:text-white transition">
          {expanded ? (
            <ChevronDown className="w-3.5 h-3.5 text-indigo-500" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-indigo-500" />
          )}
          <Layers className="w-3.5 h-3.5 text-indigo-500" />
          <span>
            Notas de subelementos{' '}
            <span className="font-mono text-[11px] opacity-75">({totalNotesCount})</span>
          </span>
        </span>
        <span className="text-[10px] text-[#8A8A84] dark:text-zinc-500">
          {entityType === 'release' ? 'Proyectos y tareas' : 'Tareas / Hitos'}
        </span>
      </button>

      {expanded && (
        <div className="space-y-2">{entries.map((entry) => renderEntry(entry, 0))}</div>
      )}
    </div>
  );
};

export interface LinkedNoteSeguimientoEditorProps {
  entityType: FreeNoteLinkedEntityType;
  entityId: string;
  entityTitle: string;
  entityCode?: string;
  entityIcon?: string;
  linkedNoteId?: string;
  legacyInitialHtml?: string;
  bridge: LinkedNoteBridge;
  onAttachLinkedNoteId?: (noteId: string) => void;
  compact?: boolean;
}

export const LinkedNoteSeguimientoEditor: React.FC<LinkedNoteSeguimientoEditorProps> = ({
  entityType,
  entityId,
  entityTitle,
  entityCode,
  entityIcon,
  linkedNoteId,
  legacyInitialHtml,
  bridge,
  onAttachLinkedNoteId,
  compact = true,
}) => {
  const existingNote = resolveLinkedNoteForEntity(
    bridge.notesMap,
    entityType,
    entityId,
    linkedNoteId
  );

  const resolvedHtml = existingNote?.contentHtml ?? legacyInitialHtml ?? '<p></p>';

  const handleOpenInNotes = () => {
    const note =
      existingNote ??
      bridge.onEnsureLinkedNote({
        entityType,
        entityId,
        title: entityTitle,
        code: entityCode,
        icon: entityIcon,
        linkedNoteId,
        initialHtml: legacyInitialHtml,
      });
    if (onAttachLinkedNoteId && linkedNoteId !== note.id) {
      onAttachLinkedNoteId(note.id);
    }
    bridge.onOpenNoteInNotesPage(note.id);
  };

  const handleChangeHtml = (nextHtml: string) => {
    if (existingNote) {
      bridge.onUpdateNote(existingNote.id, { contentHtml: nextHtml });
      if (onAttachLinkedNoteId && linkedNoteId !== existingNote.id) {
        onAttachLinkedNoteId(existingNote.id);
      }
      return;
    }
    // Create the linked note lazily on first real edit so empty elements don't clutter Notas Libres
    const plain = extractPlainTextFromNoteHtml(nextHtml);
    if (!plain && !nextHtml.includes('<table') && !nextHtml.includes('<details')) {
      return;
    }
    const created = bridge.onEnsureLinkedNote({
      entityType,
      entityId,
      title: entityCode && !entityTitle.includes(entityCode) ? `${entityCode} · ${entityTitle}` : entityTitle,
      code: entityCode,
      icon: entityIcon,
      linkedNoteId,
      initialHtml: nextHtml,
    });
    bridge.onUpdateNote(created.id, { contentHtml: nextHtml });
    if (onAttachLinkedNoteId) {
      onAttachLinkedNoteId(created.id);
    }
  };

  return (
    <div data-testid="linked-note-seguimiento-editor" className="space-y-2">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="inline-flex items-center gap-1.5 text-[#6B6B66] dark:text-zinc-400 min-w-0 truncate">
          <FileText className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
          <span className="truncate">
            {existingNote
              ? 'Sincronizado con su página en Notas Libres'
              : 'Escribe para crear y vincular su página en Notas'}
          </span>
        </span>
        <button
          type="button"
          data-testid="seguimiento-open-in-notes-btn"
          onClick={handleOpenInNotes}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 font-semibold shrink-0 cursor-pointer transition"
          title="Abrir esta página a pantalla completa en Notas Libres"
        >
          <span>Abrir en Notas</span>
          <ExternalLink className="w-3 h-3" />
        </button>
      </div>

      <div className="rounded-[6px] border border-[#E2E2DC] dark:border-zinc-800 bg-white dark:bg-[#191919] p-2">
        <bridge.EditorComponent
          key={`${entityType}-${entityId}-${existingNote?.id ?? 'new'}`}
          contentHtml={resolvedHtml}
          onChangeHtml={handleChangeHtml}
          mentionCandidates={bridge.mentionCandidates}
          liveEntityIds={bridge.liveEntityIds}
          onClickMention={bridge.onClickMention}
          compact={compact}
        />
      </div>

      <SubElementNotesSection
        entityType={entityType}
        entityId={entityId}
        notes={bridge.notesMap}
        hierarchy={bridge.planHierarchy}
        onOpenNote={bridge.onOpenNoteInNotesPage}
        compact={true}
      />
    </div>
  );
};
