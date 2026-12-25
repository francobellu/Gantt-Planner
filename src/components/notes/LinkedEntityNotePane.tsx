import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import {
  Check,
  Copy,
  FileText,
  FolderKanban,
  GanttChart,
  Rocket,
  Table2,
} from 'lucide-react';
import type {
  FreeNote,
  FreeNoteLinkedEntityType,
  FreeNoteMentionCandidate,
  FreeNoteMentionEntityType,
  FreeNotesHierarchyData,
} from '../../types/notes';
import {
  buildLinkedNoteLookupMap,
  noteHtmlToMarkdown,
  resolveLinkedNoteForEntity,
} from '../../utils/notesEngine';
import { parseBooleanSearchQuery } from '../../utils/universalSearchEngine';
import { NotionLiteEditor } from '../NotionLiteEditor';
import { SubElementNotesSection } from './LinkedNoteSeguimientoEditor';

export interface LinkedEntityNoteTarget {
  type: FreeNoteLinkedEntityType;
  id: string;
  name?: string;
}

export interface LinkedEntityNotePaneProps {
  selectedEntity: LinkedEntityNoteTarget | null;
  notes: FreeNote[];
  planHierarchy: FreeNotesHierarchyData;
  mentionCandidates: FreeNoteMentionCandidate[];
  liveEntityIds: Set<string>;
  searchQuery?: string;
  onUpdateNote: (id: string, patch: Partial<FreeNote>) => void;
  onEnsureLinkedNote: (target: {
    entityType: FreeNoteLinkedEntityType;
    entityId: string;
    title: string;
    code?: string;
  }) => FreeNote;
  onClickMention: (mention: {
    id: string;
    entityType: FreeNoteMentionEntityType;
    label: string;
  }) => void;
  onSelectEntity?: (target: { type: FreeNoteLinkedEntityType; id: string; name: string }) => void;
  onSwitchViewFormat?: (format: 'gantt' | 'table') => void;
}

export const LinkedEntityNotePane: React.FC<LinkedEntityNotePaneProps> = ({
  selectedEntity,
  notes,
  planHierarchy,
  mentionCandidates,
  liveEntityIds,
  searchQuery = '',
  onUpdateNote,
  onEnsureLinkedNote,
  onClickMention,
  onSelectEntity,
  onSwitchViewFormat,
}) => {
  const editorRef = useRef<Editor | null>(null);
  const [copied, setCopied] = useState(false);

  const noteLookup = useMemo(() => buildLinkedNoteLookupMap(notes), [notes]);

  const resolvedMeta = useMemo(() => {
    if (!selectedEntity) return null;
    if (selectedEntity.type === 'release') {
      const rel = planHierarchy.releases.find((r) => r.id === selectedEntity.id);
      if (!rel) return null;
      return {
        entityType: 'release' as const,
        entityId: rel.id,
        title: rel.name || rel.code,
        code: rel.code,
        linkedNoteId: rel.linkedNoteId,
        breadcrumb: [rel.code],
        assignee: undefined,
      };
    }
    if (selectedEntity.type === 'project') {
      const proj = planHierarchy.projects.find((p) => p.id === selectedEntity.id);
      if (!proj) return null;
      const rel = proj.releaseId
        ? planHierarchy.releases.find((r) => r.id === proj.releaseId)
        : undefined;
      const code = proj.projectIndex ? `P${proj.projectIndex}` : undefined;
      return {
        entityType: 'project' as const,
        entityId: proj.id,
        title: proj.name,
        code,
        linkedNoteId: proj.linkedNoteId,
        breadcrumb: rel ? [rel.code, proj.name] : [proj.name],
        assignee: undefined,
      };
    }
    const item = planHierarchy.items.find((it) => it.id === selectedEntity.id);
    if (!item) return null;
    const proj = planHierarchy.projects.find((p) => p.id === item.projectId);
    const rel = proj?.releaseId
      ? planHierarchy.releases.find((r) => r.id === proj.releaseId)
      : undefined;
    const crumb: string[] = [];
    if (rel) crumb.push(rel.code);
    if (proj) crumb.push(proj.name);
    crumb.push(item.displayId || item.name);
    return {
      entityType: 'task' as const,
      entityId: item.id,
      title: item.name,
      code: item.displayId,
      linkedNoteId: item.linkedNoteId,
      breadcrumb: crumb,
      assignee: item.assignee,
    };
  }, [selectedEntity, planHierarchy]);

  const activeNote = useMemo(() => {
    if (!resolvedMeta) return undefined;
    return resolveLinkedNoteForEntity(
      noteLookup,
      resolvedMeta.entityType,
      resolvedMeta.entityId,
      resolvedMeta.linkedNoteId
    );
  }, [noteLookup, resolvedMeta]);

  useEffect(() => {
    if (!resolvedMeta || activeNote) return;
    onEnsureLinkedNote({
      entityType: resolvedMeta.entityType,
      entityId: resolvedMeta.entityId,
      title: resolvedMeta.title,
      code: resolvedMeta.code,
    });
  }, [resolvedMeta, activeNote, onEnsureLinkedNote]);

  const positiveTerms = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return parseBooleanSearchQuery(searchQuery).positiveTerms;
  }, [searchQuery]);

  const handleCopyMarkdown = async () => {
    if (!activeNote || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      const md = noteHtmlToMarkdown(activeNote.title, activeNote.contentHtml);
      await navigator.clipboard.writeText(md);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleOpenSubNote = (noteId: string) => {
    const targetNote = notes.find((n) => n.id === noteId);
    if (targetNote?.linkedEntity && onSelectEntity) {
      onSelectEntity({
        type: targetNote.linkedEntity.entityType,
        id: targetNote.linkedEntity.entityId,
        name: targetNote.title,
      });
    }
  };

  if (!selectedEntity || !resolvedMeta) {
    return (
      <div
        data-testid="workspace-notes-pane-empty"
        className="flex-1 min-w-0 flex flex-col items-center justify-center p-8 text-center bg-[#F7F7F5] dark:bg-[#191919] text-[#6B6B66] dark:text-zinc-400"
      >
        <div className="w-11 h-11 rounded-xl bg-white dark:bg-zinc-900 border border-[#E2E2DC] dark:border-zinc-800 flex items-center justify-center mb-3 shadow-xs">
          <FileText className="w-5 h-5 text-indigo-500" />
        </div>
        <p className="text-sm font-semibold text-[#0C0C09] dark:text-zinc-100">
          Notas asociadas a la planificación
        </p>
        <p className="text-xs mt-1 max-w-sm">
          Selecciona cualquier Release, Proyecto o Tarea en el panel izquierdo para ver o editar su
          nota sin salir de tu búsqueda ni perder el contexto.
        </p>
      </div>
    );
  }

  return (
    <div
      data-testid="workspace-notes-pane"
      data-entity-type={resolvedMeta.entityType}
      data-entity-id={resolvedMeta.entityId}
      className="flex-1 min-w-0 flex flex-col bg-white dark:bg-[#191919] text-[#0C0C09] dark:text-zinc-100 overflow-hidden"
    >
      {/* Compact Context Bar: Breadcrumb + 1-click view switchers */}
      <div className="h-10 px-4 border-b border-[#E2E2DC] dark:border-zinc-800 bg-[#F7F7F5] dark:bg-[#1F1F1E] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0 text-[11px] font-mono text-[#6B6B66] dark:text-zinc-400 overflow-hidden">
          {resolvedMeta.entityType === 'release' ? (
            <Rocket className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          ) : resolvedMeta.entityType === 'project' ? (
            <FolderKanban className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
          ) : (
            <FileText className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
          )}
          {resolvedMeta.breadcrumb.map((part, idx) => (
            <React.Fragment key={`${part}-${idx}`}>
              {idx > 0 && <span className="opacity-50 shrink-0">›</span>}
              <span
                className={
                  idx === resolvedMeta.breadcrumb.length - 1
                    ? 'text-[#0C0C09] dark:text-zinc-100 font-semibold truncate'
                    : 'truncate max-w-[180px]'
                }
              >
                {part}
              </span>
            </React.Fragment>
          ))}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onSwitchViewFormat && (
            <>
              <button
                type="button"
                data-testid="workspace-notes-jump-table"
                onClick={() => onSwitchViewFormat('table')}
                className="h-6 px-2 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:border-[#0C0C09] dark:hover:border-zinc-500 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition"
                title="Ver en Tabla completa"
              >
                <Table2 className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                <span>Tabla</span>
              </button>
              <button
                type="button"
                data-testid="workspace-notes-jump-gantt"
                onClick={() => onSwitchViewFormat('gantt')}
                className="h-6 px-2 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:border-[#0C0C09] dark:hover:border-zinc-500 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition"
                title="Ver en Diagrama Gantt"
              >
                <GanttChart className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                <span>Gantt</span>
              </button>
            </>
          )}
          {activeNote && (
            <button
              type="button"
              onClick={handleCopyMarkdown}
              className="h-6 px-2 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:border-[#0C0C09] dark:hover:border-zinc-500 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition"
              title="Copiar nota en Markdown"
            >
              {copied ? (
                <Check className="w-3 h-3 text-emerald-600" />
              ) : (
                <Copy className="w-3 h-3 text-[#6B6B66] dark:text-zinc-400" />
              )}
              <span>{copied ? 'Copiado' : 'MD'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Note Editor + Sub-element Notes */}
      <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5">
        <div className="max-w-3xl mx-auto">
          <div className="mb-3 pb-2 border-b border-[#EFEFEB] dark:border-zinc-800/80">
            <h2
              data-testid="workspace-notes-pane-title"
              className="font-display text-2xl font-bold tracking-tight text-[#0C0C09] dark:text-zinc-50"
            >
              {resolvedMeta.title}
            </h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#6B6B66] dark:text-zinc-400">
              {resolvedMeta.code && (
                <span className="px-1.5 py-0.5 rounded bg-[#F4F4F1] dark:bg-zinc-800 border border-[#E2E2DC] dark:border-zinc-700 text-[#0C0C09] dark:text-zinc-200 font-semibold">
                  {resolvedMeta.code}
                </span>
              )}
              {resolvedMeta.assignee && (
                <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300">
                  {resolvedMeta.assignee}
                </span>
              )}
            </div>
          </div>

          {activeNote ? (
            <>
              <NotionLiteEditor
                key={activeNote.id}
                contentHtml={activeNote.contentHtml}
                onChangeHtml={(nextHtml) =>
                  onUpdateNote(activeNote.id, { contentHtml: nextHtml })
                }
                mentionCandidates={mentionCandidates}
                liveEntityIds={liveEntityIds}
                onClickMention={onClickMention}
                editorRef={editorRef}
                searchHighlightTerms={positiveTerms}
                compactHeight
              />

              <div className="mt-4">
                <SubElementNotesSection
                  entityType={resolvedMeta.entityType}
                  entityId={resolvedMeta.entityId}
                  notes={notes}
                  hierarchy={planHierarchy}
                  onOpenNote={handleOpenSubNote}
                />
              </div>
            </>
          ) : (
            <div className="py-6 text-center">
              <button
                type="button"
                data-testid="workspace-notes-create-linked-btn"
                onClick={() =>
                  onEnsureLinkedNote({
                    entityType: resolvedMeta.entityType,
                    entityId: resolvedMeta.entityId,
                    title: resolvedMeta.title,
                    code: resolvedMeta.code,
                  })
                }
                className="px-3 py-1.5 rounded-[5px] bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer transition"
              >
                Crear nota para este elemento
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
