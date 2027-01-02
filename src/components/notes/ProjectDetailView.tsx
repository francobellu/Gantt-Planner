import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Diamond,
  ExternalLink,
  FileText,
  FolderKanban,
  Lock,
  Plus,
  Rocket,
  SlidersHorizontal,
  Tag,
  Trash2,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import {
  PROJECT_COLORS,
  type ComputedGanttItem,
  type Developer,
  type GanttProject,
  type ProjectAlertLevel,
  type ProjectPlatform,
  type Release,
  type TaskType,
} from '../../types/gantt';
import type {
  FreeNote,
  FreeNoteLinkedEntityType,
  FreeNoteMentionCandidate,
  FreeNoteMentionEntityType,
} from '../../types/notes';
import {
  buildLinkedNoteLookupMap,
  extractPlainTextFromNoteHtml,
  resolveLinkedNoteForEntity,
} from '../../utils/notesEngine';
import { resolveElementUrl, resolveEntityTicketCode } from '../../utils/ganttEngine';
import {
  type AutoDetectedTagItem,
  collectUnifiedTagCatalog,
  extractAutoDetectedTagsFromHtml,
  extractAutoDetectedTagsFromText,
  getEffectiveNoteTags,
  resolveProjectDeveloperTags,
} from '../../utils/tagEngine';
import type { SearchPositiveTerm } from '../../utils/universalSearchEngine';
import { DeveloperMultiSelect } from '../DeveloperMultiSelect';
import { getDeveloperInitials } from '../../hooks/useDevelopers';
import { AndroidIcon, AppleIosIcon } from '../PlatformIcons';
import { ALERT_LEVEL_CONFIG } from '../../utils/themeTokens';
import { NotionLiteEditor } from '../NotionLiteEditor';
import { SearchHighlightText } from '../PlanSearchMatchOverlay';
import { SearchContextBanner } from './SearchContextBanner';

export interface ProjectDetailViewProps {
  selectedEntity: { type: FreeNoteLinkedEntityType; id: string; name?: string } | null;
  releases: Release[];
  projects: GanttProject[];
  items: ComputedGanttItem[];
  notes: FreeNote[];
  developers: Developer[];
  mentionCandidates: FreeNoteMentionCandidate[];
  liveEntityIds: Set<string>;
  onUpdateProject: (proj: GanttProject) => void;
  onUpdateItems: (nextItems: ComputedGanttItem[]) => void;
  onCreateDeveloper?: (input: { name: string; role?: string; team?: string; email?: string }) => Developer | null;
  onCreateTaskInProject?: (projectId: string) => void;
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
  onOpenNoteInNotesPage?: (noteId: string) => void;
  onDeleteProject?: (projectId: string) => void;
  onToggleProjectLock?: (proj: GanttProject) => void;
  onDeleteTask?: (taskId: string) => void;
  /** Active search terms from Planificación to highlight and jump via F3 / ⌘G inside Detalle */
  searchHighlightTerms?: readonly SearchPositiveTerm[];
  initialSearchMatchIdx?: number;
  searchScrollSeq?: number;
}

function normalizeTagKey(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/^#+/, '')
    .toLowerCase();
}

export const DETAIL_SECTIONS_STORAGE_KEY = 'ganttflow_detail_sections_v1';

export type DetailSectionKey =
  | 'properties'
  | 'developers'
  | 'subtasks'
  | 'mainNote'
  | 'subtaskNotes'
  | 'taggedNotes';

export const DEFAULT_DETAIL_SECTIONS_EXPANDED: Record<DetailSectionKey, boolean> = {
  properties: false,
  developers: true,
  subtasks: true,
  mainNote: true,
  subtaskNotes: false,
  taggedNotes: false,
};

function loadDetailSectionsState(): Record<DetailSectionKey, boolean> {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_DETAIL_SECTIONS_EXPANDED };
  }
  try {
    const raw = window.localStorage.getItem(DETAIL_SECTIONS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_DETAIL_SECTIONS_EXPANDED };
    const parsed = JSON.parse(raw) as Partial<Record<DetailSectionKey, unknown>>;
    return {
      properties:
        typeof parsed.properties === 'boolean'
          ? parsed.properties
          : DEFAULT_DETAIL_SECTIONS_EXPANDED.properties,
      developers:
        typeof parsed.developers === 'boolean'
          ? parsed.developers
          : DEFAULT_DETAIL_SECTIONS_EXPANDED.developers,
      subtasks:
        typeof parsed.subtasks === 'boolean'
          ? parsed.subtasks
          : DEFAULT_DETAIL_SECTIONS_EXPANDED.subtasks,
      mainNote:
        typeof parsed.mainNote === 'boolean'
          ? parsed.mainNote
          : DEFAULT_DETAIL_SECTIONS_EXPANDED.mainNote,
      subtaskNotes:
        typeof parsed.subtaskNotes === 'boolean'
          ? parsed.subtaskNotes
          : DEFAULT_DETAIL_SECTIONS_EXPANDED.subtaskNotes,
      taggedNotes:
        typeof parsed.taggedNotes === 'boolean'
          ? parsed.taggedNotes
          : DEFAULT_DETAIL_SECTIONS_EXPANDED.taggedNotes,
    };
  } catch {
    return { ...DEFAULT_DETAIL_SECTIONS_EXPANDED };
  }
}

export const ProjectDetailView: React.FC<ProjectDetailViewProps> = ({
  selectedEntity,
  releases,
  projects,
  items,
  notes,
  developers,
  mentionCandidates,
  liveEntityIds,
  onUpdateProject,
  onUpdateItems,
  onCreateDeveloper,
  onCreateTaskInProject,
  onUpdateNote,
  onEnsureLinkedNote,
  onClickMention,
  onSelectEntity,
  onOpenNoteInNotesPage,
  onDeleteProject,
  onToggleProjectLock,
  onDeleteTask,
  searchHighlightTerms = [],
  initialSearchMatchIdx = 0,
  searchScrollSeq = 0,
}) => {
  const noteLookup = useMemo(() => buildLinkedNoteLookupMap(notes), [notes]);
  const tagCatalog = useMemo(
    () =>
      collectUnifiedTagCatalog({
        releases,
        projects,
        items,
        notes,
        developers,
      }),
    [releases, projects, items, notes, developers]
  );
  const allCatalogTagNames = useMemo(() => tagCatalog.map((e) => e.tag), [tagCatalog]);
  const [addingTag, setAddingTag] = useState(false);
  const [tagDraft, setTagDraft] = useState('');
  const [openPropPopover, setOpenPropPopover] = useState<
    'color' | 'platform' | 'release' | 'alert' | null
  >(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const propBarRef = useRef<HTMLDivElement | null>(null);
  const [sectionsExpanded, setSectionsExpanded] = useState<Record<DetailSectionKey, boolean>>(() =>
    loadDetailSectionsState()
  );
  const toggleSection = (key: DetailSectionKey) => {
    setSectionsExpanded((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (typeof window !== 'undefined' && window.localStorage) {
        try {
          window.localStorage.setItem(DETAIL_SECTIONS_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore storage quota errors
        }
      }
      return next;
    });
  };
  const [activeMatchIdx, setActiveMatchIdx] = useState<number>(initialSearchMatchIdx);
  const [localScrollSeq, setLocalScrollSeq] = useState<number>(searchScrollSeq);
  const [renderedMatchCount, setRenderedMatchCount] = useState<number>(0);

  useEffect(() => {
    setActiveMatchIdx(initialSearchMatchIdx);
    if (searchScrollSeq > 0) {
      setLocalScrollSeq((n) => n + 1);
    }
  }, [initialSearchMatchIdx, searchScrollSeq, selectedEntity?.id]);

  useEffect(() => {
    if (searchHighlightTerms.length === 0 || renderedMatchCount <= 0) return;
    const handleKey = (e: KeyboardEvent) => {
      const isF3 = e.key === 'F3';
      const isCmdG = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'g';
      if (!isF3 && !isCmdG) return;
      e.preventDefault();
      const delta = e.shiftKey ? -1 : 1;
      setActiveMatchIdx((prev) => (prev + delta + renderedMatchCount) % renderedMatchCount);
      setLocalScrollSeq((n) => n + 1);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [searchHighlightTerms.length, renderedMatchCount]);
  const [hoveredSubtaskPopup, setHoveredSubtaskPopup] = useState<{
    task: ComputedGanttItem;
    code?: string;
    noteText: string;
    top: number;
    left: number;
    placement: 'below' | 'above';
  } | null>(null);

  useEffect(() => {
    setHoveredSubtaskPopup(null);
    setOpenPropPopover(null);
    setEditingTitle(false);
  }, [selectedEntity?.id, selectedEntity?.type]);

  useEffect(() => {
    if (!openPropPopover) return;
    const handleOutside = (e: MouseEvent) => {
      if (propBarRef.current && !propBarRef.current.contains(e.target as Node)) {
        setOpenPropPopover(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpenPropPopover(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc, true);
    };
  }, [openPropPopover]);

  const resolvedProject = useMemo(() => {
    if (!selectedEntity || selectedEntity.type !== 'project') return undefined;
    return projects.find((p) => p.id === selectedEntity.id);
  }, [selectedEntity, projects]);

  const resolvedRelease = useMemo(() => {
    if (!selectedEntity) return undefined;
    if (selectedEntity.type === 'release') {
      return releases.find((r) => r.id === selectedEntity.id);
    }
    if (resolvedProject?.releaseId) {
      return releases.find((r) => r.id === resolvedProject.releaseId);
    }
    return undefined;
  }, [selectedEntity, releases, resolvedProject]);

  const resolvedTask = useMemo(() => {
    if (!selectedEntity || selectedEntity.type !== 'task') return undefined;
    return items.find((it) => it.id === selectedEntity.id);
  }, [selectedEntity, items]);

  const taskParentProject = useMemo(() => {
    if (!resolvedTask?.projectId) return undefined;
    return projects.find((p) => p.id === resolvedTask.projectId);
  }, [resolvedTask, projects]);

  const taskParentRelease = useMemo(() => {
    const rid = resolvedTask?.releaseId || taskParentProject?.releaseId;
    return rid ? releases.find((r) => r.id === rid) : undefined;
  }, [resolvedTask, taskParentProject, releases]);

  const projectTasks = useMemo(() => {
    if (!resolvedProject) return [];
    return items.filter((it) => it.projectId === resolvedProject.id);
  }, [resolvedProject, items]);

  const releaseProjects = useMemo(() => {
    if (!selectedEntity || selectedEntity.type !== 'release' || !resolvedRelease) return [];
    return projects.filter((p) => p.releaseId === resolvedRelease.id);
  }, [selectedEntity, resolvedRelease, projects]);

  const activeMeta = useMemo(() => {
    if (!selectedEntity) return null;
    if (selectedEntity.type === 'project' && resolvedProject) {
      const code =
        resolveEntityTicketCode(resolvedProject) ||
        (resolvedProject.projectIndex ? `P${resolvedProject.projectIndex}` : undefined);
      return {
        entityType: 'project' as const,
        entityId: resolvedProject.id,
        title: resolvedProject.name,
        code,
        linkedNoteId: resolvedProject.linkedNoteId,
      };
    }
    if (selectedEntity.type === 'release' && resolvedRelease) {
      return {
        entityType: 'release' as const,
        entityId: resolvedRelease.id,
        title: resolvedRelease.name || resolvedRelease.code,
        code: resolvedRelease.code,
        linkedNoteId: resolvedRelease.linkedNoteId,
      };
    }
    if (selectedEntity.type === 'task' && resolvedTask) {
      const code = resolveEntityTicketCode(resolvedTask) || resolvedTask.displayId;
      return {
        entityType: 'task' as const,
        entityId: resolvedTask.id,
        title: resolvedTask.name,
        code,
        linkedNoteId: resolvedTask.linkedNoteId,
      };
    }
    return null;
  }, [selectedEntity, resolvedProject, resolvedRelease, resolvedTask]);

  const mainNote = useMemo(() => {
    if (!activeMeta) return undefined;
    return resolveLinkedNoteForEntity(
      noteLookup,
      activeMeta.entityType,
      activeMeta.entityId,
      activeMeta.linkedNoteId
    );
  }, [noteLookup, activeMeta]);

  useEffect(() => {
    if (!activeMeta || mainNote) return;
    onEnsureLinkedNote({
      entityType: activeMeta.entityType,
      entityId: activeMeta.entityId,
      title: activeMeta.title,
      code: activeMeta.code,
    });
  }, [activeMeta, mainNote, onEnsureLinkedNote]);

  // Subtask linked notes (for Project detail view)
  const subtaskNotes = useMemo(() => {
    if (!resolvedProject) return [];
    const list: Array<{ task: ComputedGanttItem; note: FreeNote; snippet: string; code: string }> = [];
    for (const task of projectTasks) {
      const n = resolveLinkedNoteForEntity(noteLookup, 'task', task.id, task.linkedNoteId);
      if (!n || n.id === mainNote?.id) continue;
      const snippet = extractPlainTextFromNoteHtml(n.contentHtml).trim();
      list.push({
        task,
        note: n,
        snippet,
        code: resolveEntityTicketCode(task) || task.displayId || task.name,
      });
    }
    list.sort((a, b) => {
      const endCmp = String(a.task.endDate || '').localeCompare(String(b.task.endDate || ''));
      if (endCmp !== 0) return endCmp;
      const startCmp = String(a.task.startDate || '').localeCompare(String(b.task.startDate || ''));
      if (startCmp !== 0) return startCmp;
      return a.task.name.localeCompare(b.task.name);
    });
    return list;
  }, [resolvedProject, projectTasks, noteLookup, mainNote]);

  // Unified tags strip for the selected entity (system, developers, structured, and auto-detected inline chips)
  const detailTags = useMemo(() => {
    if (!activeMeta) return [];
    const seen = new Set<string>();
    const out: Array<{
      tag: string;
      origin: 'system' | 'structured' | 'inline';
      autoKind?: AutoDetectedTagItem['kind'];
    }> = [];
    const push = (
      raw: string,
      origin: 'system' | 'structured' | 'inline',
      autoKind?: AutoDetectedTagItem['kind']
    ) => {
      const clean = String(raw || '').trim().replace(/^#+/, '');
      if (!clean) return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ tag: clean, origin, autoKind });
    };

    if (activeMeta.entityType === 'release' && resolvedRelease) {
      push('release', 'system');
      if (resolvedRelease.code) {
        push(resolvedRelease.code, 'system', 'release');
      }
      for (const t of resolvedRelease.tags || []) push(t, 'structured');
    } else if (activeMeta.entityType === 'project' && resolvedProject) {
      push('proyecto', 'system');
      if (resolvedRelease?.code) {
        push(resolvedRelease.code, 'system', 'release');
      }
      for (const dt of resolveProjectDeveloperTags(resolvedProject.developerIds, developers)) {
        push(dt, 'system');
      }
      for (const t of resolvedProject.tags || []) push(t, 'structured');
      for (const tok of extractAutoDetectedTagsFromText(resolvedProject.description)) {
        push(tok.tag, 'inline', tok.kind);
      }
    } else if (activeMeta.entityType === 'task' && resolvedTask) {
      push('tarea', 'system');
      if (taskParentRelease?.code) {
        push(taskParentRelease.code, 'system', 'release');
      }
      for (const t of resolvedTask.tags || []) push(t, 'structured');
      for (const tok of extractAutoDetectedTagsFromText(resolvedTask.notes)) {
        push(tok.tag, 'inline', tok.kind);
      }
    }

    if (mainNote) {
      for (const t of mainNote.tags || []) push(t, 'structured');
      for (const tok of extractAutoDetectedTagsFromHtml(mainNote.contentHtml)) {
        push(tok.tag, 'inline', tok.kind);
      }
    }

    const typeRank = (item: (typeof out)[number]): number => {
      if (item.autoKind === 'release') return 4;
      if (item.autoKind === 'qg') return 5;
      if (item.autoKind === 'date') return 6;
      if (item.origin === 'system') {
        const lower = item.tag.toLowerCase();
        if (lower === 'proyecto' || lower === 'tarea' || lower === 'release') return 0;
        return 1;
      }
      if (item.origin === 'structured') return 2;
      return 3; // inline hashtag
    };

    return out.sort((a, b) => {
      const ra = typeRank(a);
      const rb = typeRank(b);
      if (ra !== rb) return ra - rb;
      return a.tag.localeCompare(b.tag, 'es', { numeric: true, sensitivity: 'base' });
    });
  }, [
    activeMeta,
    resolvedRelease,
    resolvedProject,
    resolvedTask,
    taskParentRelease,
    developers,
    mainNote,
  ]);

  // Free notes whose tags match this entity's code (HDEV-.../TEMP-XXXXXX) or any custom tag
  const taggedFreeNotes = useMemo(() => {
    if (!activeMeta) return [];
    const matchKeys = new Set<string>();
    if (activeMeta.code) {
      matchKeys.add(normalizeTagKey(activeMeta.code));
    }
    if (resolvedProject) {
      if (resolvedProject.tempCode) matchKeys.add(normalizeTagKey(resolvedProject.tempCode));
      for (const t of resolvedProject.tags || []) {
        const k = normalizeTagKey(t);
        if (k && k !== 'proyecto') matchKeys.add(k);
      }
    } else if (resolvedTask) {
      if (resolvedTask.tempCode) matchKeys.add(normalizeTagKey(resolvedTask.tempCode));
      for (const t of resolvedTask.tags || []) {
        const k = normalizeTagKey(t);
        if (k && k !== 'tarea') matchKeys.add(k);
      }
    } else if (resolvedRelease) {
      matchKeys.add(normalizeTagKey(resolvedRelease.code));
      for (const t of resolvedRelease.tags || []) {
        const k = normalizeTagKey(t);
        if (k && k !== 'release') matchKeys.add(k);
      }
    }
    if (matchKeys.size === 0) return [];

    const excludeIds = new Set<string>();
    if (mainNote) excludeIds.add(mainNote.id);
    for (const sn of subtaskNotes) excludeIds.add(sn.note.id);

    return notes
      .filter((n) => {
        if (excludeIds.has(n.id)) return false;
        const effectiveTags = getEffectiveNoteTags(n);
        return effectiveTags.some((t) => matchKeys.has(normalizeTagKey(t)));
      })
      .map((note) => {
        const effectiveTags = getEffectiveNoteTags(note);
        return {
          note,
          snippet: extractPlainTextFromNoteHtml(note.contentHtml).trim(),
          matchedTags: effectiveTags.filter((t) => matchKeys.has(normalizeTagKey(t))),
        };
      });
  }, [activeMeta, resolvedProject, resolvedTask, resolvedRelease, mainNote, subtaskNotes, notes]);

  if (!selectedEntity || !activeMeta) {
    return (
      <div
        data-testid="project-detail-empty"
        className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-white dark:bg-[#141413] text-[#6B6B66] dark:text-zinc-400"
      >
        <FolderKanban className="w-10 h-10 mb-3 opacity-35 text-indigo-500" />
        <h3 className="text-sm font-semibold text-[#0C0C09] dark:text-zinc-100">
          Selecciona un proyecto, release o tarea
        </h3>
        <p className="text-xs mt-1 max-w-sm">
          Aquí verás sus desarrolladores asignados, subtareas, la nota principal de seguimiento y las notas relacionadas por etiqueta.
        </p>
      </div>
    );
  }

  const projectProgress =
    projectTasks.length > 0
      ? Math.round(projectTasks.reduce((sum, t) => sum + (t.progress || 0), 0) / projectTasks.length)
      : 0;

  const toggleTaskDone = (task: ComputedGanttItem) => {
    const nextProgress = (task.progress || 0) >= 100 ? 0 : 100;
    onUpdateItems(
      items.map((it) => (it.id === task.id ? { ...it, progress: nextProgress } : it))
    );
  };

  const jiraUrl =
    resolvedProject
      ? resolveElementUrl(resolvedProject)
      : resolvedTask
      ? resolveElementUrl(resolvedTask)
      : undefined;

  return (
    <div
      data-testid="project-detail-view"
      data-entity-type={activeMeta.entityType}
      data-entity-id={activeMeta.entityId}
      className="flex-1 min-h-0 flex flex-col overflow-hidden bg-white dark:bg-[#141413] text-[#0C0C09] dark:text-zinc-100"
    >
      {searchHighlightTerms.length > 0 && (
        <SearchContextBanner
          result={null}
          positiveTerms={searchHighlightTerms}
          activeMatchIdx={activeMatchIdx}
          matchCount={renderedMatchCount}
          onChangeActiveMatchIdx={(nextIdx) => {
            setActiveMatchIdx(nextIdx);
            setLocalScrollSeq((n) => n + 1);
          }}
        />
      )}
      <div className="flex-1 min-h-0 overflow-y-auto">
      <div className="max-w-4xl mx-auto px-5 sm:px-7 py-5 space-y-6">
        {/* Breadcrumb + quick view switch actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#6B6B66] dark:text-zinc-400">
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
            {activeMeta.entityType === 'release' && <Rocket className="w-3.5 h-3.5 text-emerald-500 shrink-0" />}
            {activeMeta.entityType === 'project' && <FolderKanban className="w-3.5 h-3.5 text-indigo-500 shrink-0" />}
            {activeMeta.entityType === 'task' && <FileText className="w-3.5 h-3.5 text-sky-500 shrink-0" />}
            {activeMeta.entityType === 'project' && resolvedRelease && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onSelectEntity?.({ type: 'release', id: resolvedRelease.id, name: resolvedRelease.name || resolvedRelease.code })
                  }
                  className="hover:underline cursor-pointer"
                >
                  {resolvedRelease.code}
                </button>
                <span>›</span>
              </>
            )}
            {activeMeta.entityType === 'task' && taskParentRelease && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onSelectEntity?.({ type: 'release', id: taskParentRelease.id, name: taskParentRelease.name || taskParentRelease.code })
                  }
                  className="hover:underline cursor-pointer"
                >
                  {taskParentRelease.code}
                </button>
                <span>›</span>
              </>
            )}
            {activeMeta.entityType === 'task' && taskParentProject && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onSelectEntity?.({ type: 'project', id: taskParentProject.id, name: taskParentProject.name })
                  }
                  className="hover:underline cursor-pointer truncate max-w-[220px]"
                >
                  {taskParentProject.name}
                </button>
                <span>›</span>
              </>
            )}
            <span className="text-[#0C0C09] dark:text-zinc-200 font-semibold truncate">
              {activeMeta.title}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {jiraUrl && (
              <a
                href={jiraUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2 py-1 rounded-[5px] border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 inline-flex items-center gap-1 text-[10.5px] font-sans font-medium"
              >
                <ExternalLink className="w-3 h-3" />
                <span>Jira</span>
              </a>
            )}
          </div>
        </div>

        {/* Title & Summary Badges */}
        <div className="space-y-2 pb-4 border-b border-[#EAEAE5] dark:border-zinc-800">
          {editingTitle && (resolvedProject || resolvedTask) ? (
            <input
              type="text"
              autoFocus
              data-testid="project-detail-title-input"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={() => {
                const next = titleDraft.trim();
                if (next && next !== activeMeta.title) {
                  if (resolvedProject) {
                    onUpdateProject({ ...resolvedProject, name: next });
                  } else if (resolvedTask) {
                    onUpdateItems(
                      items.map((it) => (it.id === resolvedTask.id ? { ...it, name: next } : it))
                    );
                  }
                }
                setEditingTitle(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  (e.target as HTMLInputElement).blur();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  e.nativeEvent.stopImmediatePropagation();
                  setTitleDraft(activeMeta.title);
                  setEditingTitle(false);
                }
              }}
              className="w-full font-display text-2xl font-bold tracking-tight text-[#0C0C09] dark:text-zinc-50 bg-transparent border-0 border-b border-indigo-400 dark:border-indigo-500 outline-none px-0 py-0"
            />
          ) : (
            <h2
              data-testid="project-detail-title"
              title={resolvedProject || resolvedTask ? 'Clic para editar el nombre' : undefined}
              onClick={
                resolvedProject || resolvedTask
                  ? () => {
                      setTitleDraft(activeMeta.title);
                      setEditingTitle(true);
                    }
                  : undefined
              }
              className={`font-display text-2xl font-bold tracking-tight text-[#0C0C09] dark:text-zinc-50 ${
                resolvedProject || resolvedTask
                  ? 'cursor-text rounded-[4px] px-1 -mx-1 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800/60 transition-colors'
                  : ''
              }`}
            >
              <SearchHighlightText text={activeMeta.title} terms={searchHighlightTerms} />
            </h2>
          )}
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
            {activeMeta.code && (
              <span
                data-testid="project-detail-code-badge"
                className="px-1.5 py-0.5 rounded bg-[#F4F4F1] dark:bg-zinc-800 border border-[#E2E2DC] dark:border-zinc-700 font-bold text-[#0C0C09] dark:text-zinc-100"
              >
                <SearchHighlightText text={activeMeta.code} terms={searchHighlightTerms} />
              </span>
            )}
            {resolvedProject?.platform && (
              <span className="px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300">
                {resolvedProject.platform}
              </span>
            )}
            {resolvedTask?.platform && (
              <span className="px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300">
                {resolvedTask.platform}
              </span>
            )}
            {resolvedProject && (
              <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-semibold">
                {`${projectProgress}% completado · ${projectTasks.length} ${projectTasks.length === 1 ? 'tarea' : 'tareas'}`}
              </span>
            )}
            {resolvedTask && (
              <span className="px-1.5 py-0.5 rounded bg-[#F4F4F1] dark:bg-zinc-800 text-[#6B6B66] dark:text-zinc-300">
                {`${resolvedTask.startDate} → ${resolvedTask.endDate} · ${resolvedTask.duration}d · ${resolvedTask.progress || 0}%`}
              </span>
            )}
          </div>
          {resolvedProject && projectTasks.length > 0 && (
            <div className="h-1.5 w-full max-w-sm rounded-full bg-[#EAEAE5] dark:bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-indigo-500 transition-all"
                style={{ width: `${projectProgress}%` }}
              />
            </div>
          )}
          {(detailTags.length > 0 || resolvedProject || resolvedTask) && (
            <div
              data-testid="project-detail-tags-section"
              className="flex flex-wrap items-center gap-1.5 pt-1 text-[10.5px] font-mono"
            >
              <Tag className="w-3 h-3 text-[#8A8A84] shrink-0" />
              {detailTags.map((item) => {
                const isInline = item.origin === 'inline';
                const isReleaseTag = item.autoKind === 'release';
                const prefix = isReleaseTag
                  ? '🚀 '
                  : isInline
                  ? item.autoKind === 'qg'
                    ? '◆ '
                    : item.autoKind === 'date'
                    ? '📅 '
                    : '#'
                  : '#';
                const cls = isReleaseTag
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300/80 dark:border-emerald-700/80 text-emerald-800 dark:text-emerald-200'
                  : item.origin === 'system'
                  ? 'bg-teal-50 dark:bg-teal-950/50 border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300'
                  : isInline
                  ? item.autoKind === 'qg'
                    ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300/80 dark:border-amber-700/80 text-amber-800 dark:text-amber-200'
                    : item.autoKind === 'date'
                    ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-300/80 dark:border-sky-700/80 text-sky-800 dark:text-sky-200'
                    : 'bg-violet-50 dark:bg-violet-950/50 border-violet-300/80 dark:border-violet-700/80 text-violet-800 dark:text-violet-200'
                  : 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300';
                const title =
                  item.origin === 'system'
                    ? isReleaseTag
                      ? 'Release asignada (etiqueta automática)'
                      : 'Etiqueta de sistema'
                    : isInline
                    ? `Etiqueta autodetectada (${item.autoKind || 'hashtag'}) en el texto`
                    : 'Etiqueta manual';
                const lowerKey = item.tag.toLowerCase();
                const isManualOnProject = Boolean(
                  item.origin === 'structured' &&
                    resolvedProject &&
                    (resolvedProject.tags || []).some((t) => normalizeTagKey(t) === lowerKey)
                );
                const isManualOnTask = Boolean(
                  item.origin === 'structured' &&
                    resolvedTask &&
                    (resolvedTask.tags || []).some((t) => normalizeTagKey(t) === lowerKey)
                );
                const canRemoveManual = isManualOnProject || isManualOnTask;
                return (
                  <span
                    key={`${item.origin}-${lowerKey}`}
                    data-detail-tag={item.tag}
                    data-detail-tag-origin={item.origin}
                    data-detail-tag-kind={item.autoKind || undefined}
                    title={title}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] border font-semibold ${cls}`}
                  >
                    <span>{`${prefix}${item.tag}`}</span>
                    {canRemoveManual && (
                      <button
                        type="button"
                        data-testid={`detail-tag-remove-${item.tag}`}
                        aria-label={`Quitar etiqueta ${item.tag}`}
                        onClick={() => {
                          if (isManualOnProject && resolvedProject) {
                            const nextTags = (resolvedProject.tags || []).filter(
                              (t) => normalizeTagKey(t) !== lowerKey
                            );
                            onUpdateProject({
                              ...resolvedProject,
                              tags: nextTags.length > 0 ? nextTags : undefined,
                            });
                          } else if (isManualOnTask && resolvedTask) {
                            const nextTags = (resolvedTask.tags || []).filter(
                              (t) => normalizeTagKey(t) !== lowerKey
                            );
                            onUpdateItems(
                              items.map((it) =>
                                it.id === resolvedTask.id
                                  ? { ...it, tags: nextTags.length > 0 ? nextTags : undefined }
                                  : it
                              )
                            );
                          }
                        }}
                        className="opacity-70 hover:opacity-100 hover:text-rose-600 cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </span>
                );
              })}

              {(resolvedProject || resolvedTask) &&
                (addingTag ? (
                  <>
                    <input
                      type="text"
                      list="detail-entity-tags-datalist"
                      data-testid="detail-tag-add-input"
                      value={tagDraft}
                      onChange={(e) => setTagDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const clean = tagDraft.trim().replace(/^#+/, '');
                          if (clean) {
                            const key = normalizeTagKey(clean);
                            if (resolvedProject) {
                              const prev = resolvedProject.tags || [];
                              if (!prev.some((t) => normalizeTagKey(t) === key)) {
                                onUpdateProject({ ...resolvedProject, tags: [...prev, clean] });
                              }
                            } else if (resolvedTask) {
                              const prev = resolvedTask.tags || [];
                              if (!prev.some((t) => normalizeTagKey(t) === key)) {
                                onUpdateItems(
                                  items.map((it) =>
                                    it.id === resolvedTask.id ? { ...it, tags: [...prev, clean] } : it
                                  )
                                );
                              }
                            }
                          }
                          setTagDraft('');
                          setAddingTag(false);
                        } else if (e.key === 'Escape') {
                          setTagDraft('');
                          setAddingTag(false);
                        }
                      }}
                      onBlur={() => {
                        const clean = tagDraft.trim().replace(/^#+/, '');
                        if (clean) {
                          const key = normalizeTagKey(clean);
                          if (resolvedProject) {
                            const prev = resolvedProject.tags || [];
                            if (!prev.some((t) => normalizeTagKey(t) === key)) {
                              onUpdateProject({ ...resolvedProject, tags: [...prev, clean] });
                            }
                          } else if (resolvedTask) {
                            const prev = resolvedTask.tags || [];
                            if (!prev.some((t) => normalizeTagKey(t) === key)) {
                              onUpdateItems(
                                items.map((it) =>
                                  it.id === resolvedTask.id ? { ...it, tags: [...prev, clean] } : it
                                )
                              );
                            }
                          }
                        }
                        setTagDraft('');
                        setAddingTag(false);
                      }}
                      placeholder="etiqueta"
                      autoFocus
                      className="w-24 px-1.5 py-0.5 text-[10px] font-mono rounded-[4px] border border-indigo-400 bg-white dark:bg-zinc-900 focus:outline-none"
                    />
                    <datalist id="detail-entity-tags-datalist">
                      {allCatalogTagNames.map((t) => (
                        <option key={t} value={t} />
                      ))}
                    </datalist>
                  </>
                ) : (
                  <button
                    type="button"
                    data-testid="detail-tag-add-btn"
                    onClick={() => setAddingTag(true)}
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[4px] text-[10px] text-[#8A8A84] hover:text-[#0C0C09] dark:hover:text-zinc-200 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <Plus className="w-2.5 h-2.5 shrink-0" />
                    <span>tag</span>
                  </button>
                ))}
            </div>
          )}
        </div>

        {/* COLLAPSIBLE PROPERTIES (migrated from Inspector Detalles tab) */}
        {(resolvedProject || resolvedTask || resolvedRelease) && (
          <section data-testid="project-detail-properties-section" className="space-y-2">
            <button
              type="button"
              data-testid="project-detail-properties-toggle"
              aria-expanded={sectionsExpanded.properties}
              onClick={() => toggleSection('properties')}
              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-[6px] border border-[#E2E2DC] dark:border-zinc-800 bg-[#FAFAF8] dark:bg-zinc-900/60 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800/70 transition cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-[#6B6B66] dark:text-zinc-300">
                <ChevronRight
                  className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                    sectionsExpanded.properties ? 'rotate-90' : ''
                  }`}
                />
                <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                <span>Propiedades</span>
              </span>
              {resolvedProject?.locked && (
                <span className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold text-amber-700 dark:text-amber-300">
                  <Lock className="w-3 h-3" /> Bloqueado
                </span>
              )}
            </button>

            {sectionsExpanded.properties && resolvedProject && (() => {
              const activeColorObj =
                PROJECT_COLORS.find((opt) => opt.value === resolvedProject.color) ||
                PROJECT_COLORS[0];
              const activeReleaseObj = releases.find((r) => r.id === resolvedProject.releaseId);
              const activeAlertCfg =
                ALERT_LEVEL_CONFIG[(resolvedProject.alertLevel ?? 0) as ProjectAlertLevel] ||
                ALERT_LEVEL_CONFIG[0];
              const platformOptions: Array<{
                value: ProjectPlatform | '';
                label: string;
                icons: React.ReactNode;
              }> = [
                {
                  value: 'iOS/Android',
                  label: 'iOS/Android',
                  icons: (
                    <span className="inline-flex items-center gap-0.5 shrink-0">
                      <AppleIosIcon className="w-3.5 h-3.5 text-[#0C0C09] dark:text-zinc-100" />
                      <AndroidIcon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    </span>
                  ),
                },
                {
                  value: 'iOS',
                  label: 'iOS',
                  icons: (
                    <AppleIosIcon className="w-3.5 h-3.5 text-[#0C0C09] dark:text-zinc-100 shrink-0" />
                  ),
                },
                {
                  value: 'Android',
                  label: 'Android',
                  icons: (
                    <AndroidIcon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ),
                },
                { value: '', label: 'Sin plat.', icons: null },
              ];
              const activePlatformOpt =
                platformOptions.find((o) => o.value === (resolvedProject.platform || '')) ||
                platformOptions[platformOptions.length - 1];

              return (
                <div
                  ref={propBarRef}
                  data-testid="project-detail-properties-body"
                  className="rounded-[8px] border border-[#E2E2DC] dark:border-zinc-800 bg-[#FAFAF8]/60 dark:bg-zinc-900/40 p-2.5 flex flex-wrap items-center gap-1.5 text-xs"
                >
                  {/* Color swatch popover */}
                  <div className="relative">
                    <button
                      type="button"
                      data-testid="detail-color-picker-btn"
                      title={`Color: ${resolvedProject.color || activeColorObj.value}`}
                      aria-label="Cambiar color del proyecto"
                      aria-expanded={openPropPopover === 'color'}
                      onClick={() =>
                        setOpenPropPopover((prev) => (prev === 'color' ? null : 'color'))
                      }
                      className="h-7 px-1.5 rounded-[5px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 inline-flex items-center gap-1 cursor-pointer transition"
                    >
                      <span className={`w-3.5 h-3.5 rounded-full ${activeColorObj.bg}`} />
                      <ChevronDown className="w-3 h-3 text-[#6B6B66] dark:text-zinc-400" />
                    </button>
                    {openPropPopover === 'color' && (
                      <div
                        data-testid="detail-color-picker-popover"
                        className="absolute left-0 top-full mt-1.5 z-50 p-2 rounded-[8px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg grid grid-cols-5 gap-1.5 w-[144px]"
                      >
                        {PROJECT_COLORS.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => {
                              onUpdateProject({ ...resolvedProject, color: opt.value });
                              setOpenPropPopover(null);
                            }}
                            className={`w-5 h-5 rounded-full ${opt.bg} cursor-pointer transition ${
                              resolvedProject.color === opt.value
                                ? 'ring-2 ring-offset-1 ring-[#0C0C09] dark:ring-white dark:ring-offset-zinc-900 scale-110'
                                : 'hover:scale-110 opacity-85 hover:opacity-100'
                            }`}
                            title={opt.value}
                            aria-label={`Color ${opt.value}`}
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Plataforma dropdown with existing icons */}
                  <div className="relative">
                    <button
                      type="button"
                      data-testid="detail-project-platform-select"
                      aria-label={`Plataforma: ${activePlatformOpt.label}`}
                      title={`Plataforma: ${activePlatformOpt.label}`}
                      aria-expanded={openPropPopover === 'platform'}
                      onClick={() =>
                        setOpenPropPopover((prev) => (prev === 'platform' ? null : 'platform'))
                      }
                      className="h-7 px-1.5 rounded-[5px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 inline-flex items-center gap-1 text-[11px] cursor-pointer transition"
                    >
                      {activePlatformOpt.icons || <span className="text-[#8E8E89]">—</span>}
                      <ChevronDown className="w-3 h-3 text-[#6B6B66] dark:text-zinc-400 shrink-0" />
                    </button>
                    {openPropPopover === 'platform' && (
                      <div
                        data-testid="detail-platform-popover"
                        className="absolute left-0 top-full mt-1.5 z-50 min-w-[140px] py-1 rounded-[8px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg"
                      >
                        {platformOptions.map((opt) => {
                          const isSelected = (resolvedProject.platform || '') === opt.value;
                          return (
                            <button
                              key={opt.value || 'none'}
                              type="button"
                              onClick={() => {
                                onUpdateProject({
                                  ...resolvedProject,
                                  platform: (opt.value || undefined) as ProjectPlatform | undefined,
                                });
                                setOpenPropPopover(null);
                              }}
                              className={`w-full px-2.5 py-1.5 text-left text-[11px] inline-flex items-center gap-2 cursor-pointer transition ${
                                isSelected
                                  ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-200 font-semibold'
                                  : 'text-[#0C0C09] dark:text-zinc-200 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800'
                              }`}
                            >
                              {opt.icons || <span className="w-3.5 h-3.5 shrink-0" />}
                              <span>{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Release dropdown with 🚀 tag icon */}
                  <div className="relative">
                    <button
                      type="button"
                      data-testid="detail-project-release-select"
                      aria-label="Release"
                      title="Release"
                      aria-expanded={openPropPopover === 'release'}
                      onClick={() =>
                        setOpenPropPopover((prev) => (prev === 'release' ? null : 'release'))
                      }
                      className="h-7 px-2 rounded-[5px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 inline-flex items-center gap-1 text-[11px] font-mono cursor-pointer transition max-w-[155px]"
                    >
                      {activeReleaseObj ? (
                        <span className="text-[11px] leading-none shrink-0" aria-hidden="true">
                          🚀
                        </span>
                      ) : null}
                      <span className="truncate">
                        {activeReleaseObj ? activeReleaseObj.code : 'Sin release'}
                      </span>
                      <ChevronDown className="w-3 h-3 text-[#6B6B66] dark:text-zinc-400 shrink-0" />
                    </button>
                    {openPropPopover === 'release' && (
                      <div
                        data-testid="detail-release-popover"
                        className="absolute left-0 top-full mt-1.5 z-50 min-w-[165px] max-h-56 overflow-y-auto py-1 rounded-[8px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateProject({ ...resolvedProject, releaseId: undefined });
                            setOpenPropPopover(null);
                          }}
                          className={`w-full px-2.5 py-1.5 text-left text-[11px] inline-flex items-center gap-1.5 cursor-pointer transition ${
                            !resolvedProject.releaseId
                              ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-200 font-semibold'
                              : 'text-[#6B6B66] dark:text-zinc-400 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800'
                          }`}
                        >
                          <span>Sin release</span>
                        </button>
                        {releases.map((r) => {
                          const isSelected = resolvedProject.releaseId === r.id;
                          return (
                            <button
                              key={r.id}
                              type="button"
                              onClick={() => {
                                onUpdateProject({ ...resolvedProject, releaseId: r.id });
                                setOpenPropPopover(null);
                              }}
                              className={`w-full px-2.5 py-1.5 text-left text-[11px] font-mono inline-flex items-center gap-1.5 cursor-pointer transition ${
                                isSelected
                                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 font-semibold'
                                  : 'text-[#0C0C09] dark:text-zinc-200 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800'
                              }`}
                            >
                              <span className="text-[11px] leading-none shrink-0" aria-hidden="true">
                                🚀
                              </span>
                              <span className="truncate">{r.code}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Nivel alerta dropdown with existing dot/color badges */}
                  <div className="relative">
                    <button
                      type="button"
                      data-testid="detail-project-alert-select"
                      aria-label="Nivel de alerta"
                      title={activeAlertCfg.title}
                      aria-expanded={openPropPopover === 'alert'}
                      onClick={() =>
                        setOpenPropPopover((prev) => (prev === 'alert' ? null : 'alert'))
                      }
                      className={`h-7 px-2 rounded-[5px] border inline-flex items-center gap-1.5 text-[11px] font-mono font-bold cursor-pointer transition ${activeAlertCfg.className}`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${activeAlertCfg.dotColor}`}
                      />
                      <span>{activeAlertCfg.label}</span>
                      <ChevronDown className="w-3 h-3 opacity-70 shrink-0" />
                    </button>
                    {openPropPopover === 'alert' && (
                      <div
                        data-testid="detail-alert-popover"
                        className="absolute left-0 top-full mt-1.5 z-50 min-w-[140px] py-1 rounded-[8px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg"
                      >
                        {([0, 1, 2, 3] as ProjectAlertLevel[]).map((lvl) => {
                          const cfg = ALERT_LEVEL_CONFIG[lvl];
                          const isSelected = (resolvedProject.alertLevel ?? 0) === lvl;
                          return (
                            <button
                              key={lvl}
                              type="button"
                              onClick={() => {
                                onUpdateProject({ ...resolvedProject, alertLevel: lvl });
                                setOpenPropPopover(null);
                              }}
                              className={`w-full px-2.5 py-1.5 text-left text-[11px] font-mono inline-flex items-center gap-2 cursor-pointer transition ${
                                isSelected
                                  ? 'bg-indigo-50 dark:bg-indigo-950/60 font-bold text-[#0C0C09] dark:text-zinc-100'
                                  : 'text-[#0C0C09] dark:text-zinc-200 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800'
                              }`}
                            >
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${cfg.dotColor}`}
                              />
                              <span>{cfg.title}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Actualizado */}
                  <button
                    type="button"
                    data-testid="detail-project-updated-toggle"
                    title={resolvedProject.updated ? 'Actualizado: Sí' : 'Actualizado: No'}
                    onClick={() =>
                      onUpdateProject({
                        ...resolvedProject,
                        updated: !resolvedProject.updated,
                      })
                    }
                    className={`h-7 px-2 rounded-[5px] border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition ${
                      resolvedProject.updated
                        ? 'border-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                        : 'border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[#6B6B66] dark:text-zinc-300 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{resolvedProject.updated ? 'Actualizado' : 'Sin act.'}</span>
                  </button>

                  {/* Actions right */}
                  <div className="ml-auto flex items-center gap-1">
                    {onToggleProjectLock && (
                      <button
                        type="button"
                        data-testid="detail-project-lock-btn"
                        title={resolvedProject.locked ? 'Desbloquear proyecto' : 'Bloquear proyecto'}
                        aria-label={
                          resolvedProject.locked ? 'Desbloquear proyecto' : 'Bloquear proyecto'
                        }
                        onClick={() => onToggleProjectLock(resolvedProject)}
                        className={`h-7 w-7 rounded-[5px] border inline-flex items-center justify-center cursor-pointer transition ${
                          resolvedProject.locked
                            ? 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                            : 'border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[#6B6B66] dark:text-zinc-300 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800'
                        }`}
                      >
                        {resolvedProject.locked ? (
                          <Unlock className="w-3.5 h-3.5" />
                        ) : (
                          <Lock className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                    {onDeleteProject && (
                      <button
                        type="button"
                        data-testid="detail-project-delete-btn"
                        title="Eliminar proyecto"
                        aria-label="Eliminar proyecto"
                        onClick={() => onDeleteProject(resolvedProject.id)}
                        className="h-7 w-7 rounded-[5px] border border-rose-200 dark:border-rose-800/80 bg-rose-50/70 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 inline-flex items-center justify-center cursor-pointer transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}

            {sectionsExpanded.properties && resolvedTask && (() => {
              const activeTaskColorObj =
                PROJECT_COLORS.find((opt) => opt.value === resolvedTask.color) ||
                PROJECT_COLORS[0];
              const activeTaskAlertCfg =
                ALERT_LEVEL_CONFIG[(resolvedTask.alertLevel ?? 0) as ProjectAlertLevel] ||
                ALERT_LEVEL_CONFIG[0];
              const taskPlatformOptions: Array<{
                value: ProjectPlatform | '';
                label: string;
                icons: React.ReactNode;
              }> = [
                {
                  value: 'iOS/Android',
                  label: 'iOS/Android',
                  icons: (
                    <span className="inline-flex items-center gap-0.5 shrink-0">
                      <AppleIosIcon className="w-3.5 h-3.5 text-[#0C0C09] dark:text-zinc-100" />
                      <AndroidIcon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    </span>
                  ),
                },
                {
                  value: 'iOS',
                  label: 'iOS',
                  icons: (
                    <AppleIosIcon className="w-3.5 h-3.5 text-[#0C0C09] dark:text-zinc-100 shrink-0" />
                  ),
                },
                {
                  value: 'Android',
                  label: 'Android',
                  icons: (
                    <AndroidIcon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ),
                },
                { value: '', label: 'Sin plat.', icons: null },
              ];
              const activeTaskPlatformOpt =
                taskPlatformOptions.find((o) => o.value === (resolvedTask.platform || '')) ||
                taskPlatformOptions[taskPlatformOptions.length - 1];

              return (
                <div
                  ref={propBarRef}
                  data-testid="project-detail-properties-body"
                  className="rounded-[8px] border border-[#E2E2DC] dark:border-zinc-800 bg-[#FAFAF8]/60 dark:bg-zinc-900/40 p-2.5 flex flex-wrap items-center gap-1.5 text-xs"
                >
                  {/* Color swatch popover */}
                  <div className="relative">
                    <button
                      type="button"
                      data-testid="detail-color-picker-btn"
                      title={`Color: ${resolvedTask.color || activeTaskColorObj.value}`}
                      aria-label="Cambiar color de la tarea"
                      aria-expanded={openPropPopover === 'color'}
                      onClick={() =>
                        setOpenPropPopover((prev) => (prev === 'color' ? null : 'color'))
                      }
                      className="h-7 px-1.5 rounded-[5px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 inline-flex items-center gap-1 cursor-pointer transition"
                    >
                      <span className={`w-3.5 h-3.5 rounded-full ${activeTaskColorObj.bg}`} />
                      <ChevronDown className="w-3 h-3 text-[#6B6B66] dark:text-zinc-400" />
                    </button>
                    {openPropPopover === 'color' && (
                      <div
                        data-testid="detail-color-picker-popover"
                        className="absolute left-0 top-full mt-1.5 z-50 p-2 rounded-[8px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg grid grid-cols-5 gap-1.5 w-[144px]"
                      >
                        {PROJECT_COLORS.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => {
                              onUpdateItems(
                                items.map((it) =>
                                  it.id === resolvedTask.id ? { ...it, color: opt.value } : it
                                )
                              );
                              setOpenPropPopover(null);
                            }}
                            className={`w-5 h-5 rounded-full ${opt.bg} cursor-pointer transition ${
                              resolvedTask.color === opt.value
                                ? 'ring-2 ring-offset-1 ring-[#0C0C09] dark:ring-white dark:ring-offset-zinc-900 scale-110'
                                : 'hover:scale-110 opacity-85 hover:opacity-100'
                            }`}
                            title={opt.value}
                            aria-label={`Color ${opt.value}`}
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Tipo */}
                  <select
                    aria-label="Tipo"
                    title="Tipo"
                    value={resolvedTask.type}
                    onChange={(e) =>
                      onUpdateItems(
                        items.map((it) =>
                          it.id === resolvedTask.id
                            ? { ...it, type: e.target.value as TaskType }
                            : it
                        )
                      )
                    }
                    className="h-7 px-2 rounded-[5px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[11px] cursor-pointer outline-none focus:border-indigo-400"
                  >
                    <option value="task">Tarea</option>
                    <option value="milestone">Hito</option>
                  </select>

                  {/* Plataforma dropdown with existing icons */}
                  <div className="relative">
                    <button
                      type="button"
                      data-testid="detail-task-platform-select"
                      aria-label={`Plataforma: ${activeTaskPlatformOpt.label}`}
                      title={`Plataforma: ${activeTaskPlatformOpt.label}`}
                      aria-expanded={openPropPopover === 'platform'}
                      onClick={() =>
                        setOpenPropPopover((prev) => (prev === 'platform' ? null : 'platform'))
                      }
                      className="h-7 px-1.5 rounded-[5px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 inline-flex items-center gap-1 text-[11px] cursor-pointer transition"
                    >
                      {activeTaskPlatformOpt.icons || <span className="text-[#8E8E89]">—</span>}
                      <ChevronDown className="w-3 h-3 text-[#6B6B66] dark:text-zinc-400 shrink-0" />
                    </button>
                    {openPropPopover === 'platform' && (
                      <div
                        data-testid="detail-platform-popover"
                        className="absolute left-0 top-full mt-1.5 z-50 min-w-[140px] py-1 rounded-[8px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg"
                      >
                        {taskPlatformOptions.map((opt) => {
                          const isSelected = (resolvedTask.platform || '') === opt.value;
                          return (
                            <button
                              key={opt.value || 'none'}
                              type="button"
                              onClick={() => {
                                onUpdateItems(
                                  items.map((it) =>
                                    it.id === resolvedTask.id
                                      ? {
                                          ...it,
                                          platform: (opt.value || undefined) as
                                            | ProjectPlatform
                                            | undefined,
                                        }
                                      : it
                                  )
                                );
                                setOpenPropPopover(null);
                              }}
                              className={`w-full px-2.5 py-1.5 text-left text-[11px] inline-flex items-center gap-2 cursor-pointer transition ${
                                isSelected
                                  ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-200 font-semibold'
                                  : 'text-[#0C0C09] dark:text-zinc-200 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800'
                              }`}
                            >
                              {opt.icons || <span className="w-3.5 h-3.5 shrink-0" />}
                              <span>{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Nivel alerta dropdown with existing dot/color badges */}
                  <div className="relative">
                    <button
                      type="button"
                      data-testid="detail-task-alert-select"
                      aria-label="Nivel de alerta"
                      title={activeTaskAlertCfg.title}
                      aria-expanded={openPropPopover === 'alert'}
                      onClick={() =>
                        setOpenPropPopover((prev) => (prev === 'alert' ? null : 'alert'))
                      }
                      className={`h-7 px-2 rounded-[5px] border inline-flex items-center gap-1.5 text-[11px] font-mono font-bold cursor-pointer transition ${activeTaskAlertCfg.className}`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${activeTaskAlertCfg.dotColor}`}
                      />
                      <span>{activeTaskAlertCfg.label}</span>
                      <ChevronDown className="w-3 h-3 opacity-70 shrink-0" />
                    </button>
                    {openPropPopover === 'alert' && (
                      <div
                        data-testid="detail-alert-popover"
                        className="absolute left-0 top-full mt-1.5 z-50 min-w-[140px] py-1 rounded-[8px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg"
                      >
                        {([0, 1, 2, 3] as ProjectAlertLevel[]).map((lvl) => {
                          const cfg = ALERT_LEVEL_CONFIG[lvl];
                          const isSelected = (resolvedTask.alertLevel ?? 0) === lvl;
                          return (
                            <button
                              key={lvl}
                              type="button"
                              onClick={() => {
                                onUpdateItems(
                                  items.map((it) =>
                                    it.id === resolvedTask.id ? { ...it, alertLevel: lvl } : it
                                  )
                                );
                                setOpenPropPopover(null);
                              }}
                              className={`w-full px-2.5 py-1.5 text-left text-[11px] font-mono inline-flex items-center gap-2 cursor-pointer transition ${
                                isSelected
                                  ? 'bg-indigo-50 dark:bg-indigo-950/60 font-bold text-[#0C0C09] dark:text-zinc-100'
                                  : 'text-[#0C0C09] dark:text-zinc-200 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800'
                              }`}
                            >
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${cfg.dotColor}`}
                              />
                              <span>{cfg.title}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Fechas & Progreso */}
                  <input
                    type="date"
                    aria-label="Fecha de inicio"
                    title="Inicio"
                    value={resolvedTask.startDate}
                    onChange={(e) =>
                      onUpdateItems(
                        items.map((it) =>
                          it.id === resolvedTask.id ? { ...it, startDate: e.target.value } : it
                        )
                      )
                    }
                    className="h-7 px-1.5 rounded-[5px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[11px] font-mono outline-none focus:border-indigo-400"
                  />
                  <span className="text-[10px] text-[#8E8E89]">→</span>
                  <input
                    type="date"
                    aria-label="Fecha de fin"
                    title="Fin"
                    value={resolvedTask.endDate}
                    onChange={(e) =>
                      onUpdateItems(
                        items.map((it) =>
                          it.id === resolvedTask.id ? { ...it, endDate: e.target.value } : it
                        )
                      )
                    }
                    className="h-7 px-1.5 rounded-[5px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[11px] font-mono outline-none focus:border-indigo-400"
                  />
                  <div className="inline-flex items-center h-7 rounded-[5px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 px-1.5">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      aria-label="Progreso"
                      title="Progreso (%)"
                      value={resolvedTask.progress || 0}
                      onChange={(e) => {
                        const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                        onUpdateItems(
                          items.map((it) =>
                            it.id === resolvedTask.id ? { ...it, progress: val } : it
                          )
                        );
                      }}
                      className="w-9 bg-transparent text-[11px] font-mono text-right outline-none"
                    />
                    <span className="text-[10px] font-mono text-[#8E8E89] ml-0.5">%</span>
                  </div>

                  {onDeleteTask && (
                    <button
                      type="button"
                      data-testid="detail-task-delete-btn"
                      title="Eliminar"
                      aria-label="Eliminar"
                      onClick={() => onDeleteTask(resolvedTask.id)}
                      className="ml-auto h-7 w-7 rounded-[5px] border border-rose-200 dark:border-rose-800/80 bg-rose-50/70 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 inline-flex items-center justify-center cursor-pointer transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })()}

            {sectionsExpanded.properties && resolvedRelease && !resolvedProject && !resolvedTask && (
              <div
                data-testid="project-detail-properties-body"
                className="rounded-[8px] border border-[#E2E2DC] dark:border-zinc-800 bg-[#FAFAF8]/60 dark:bg-zinc-900/40 p-3.5 space-y-2 text-xs font-mono text-[#6B6B66] dark:text-zinc-300"
              >
                <div>{`Código: ${resolvedRelease.code}`}</div>
                {resolvedRelease.name && <div>{`Nombre: ${resolvedRelease.name}`}</div>}
              </div>
            )}
          </section>
        )}

        {/* PROJECT: Desarrolladores asignados (collapsible) */}
        {resolvedProject && (() => {
          const validProjectDevs: Developer[] = [];
          const seenDevIds = new Set<string>();
          for (const id of resolvedProject.developerIds || []) {
            if (seenDevIds.has(id)) continue;
            const found = developers.find((d) => d.id === id);
            if (found) {
              seenDevIds.add(id);
              validProjectDevs.push(found);
            }
          }
          const validProjectDevIds = validProjectDevs.map((d) => d.id);
          return (
            <section data-testid="project-detail-developers-section" className="space-y-2">
              <button
                type="button"
                data-testid="project-detail-developers-toggle"
                aria-expanded={sectionsExpanded.developers}
                onClick={() => toggleSection('developers')}
                className="w-full flex flex-wrap items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-200 cursor-pointer"
              >
                <ChevronRight
                  className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                    sectionsExpanded.developers ? 'rotate-90' : ''
                  }`}
                />
                <Users className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                <span>{`Desarrolladores (${validProjectDevs.length})`}</span>
                {!sectionsExpanded.developers && validProjectDevs.length > 0 && (
                  <span
                    data-testid="project-detail-developers-collapsed-chips"
                    className="inline-flex flex-wrap items-center gap-1 ml-1 normal-case tracking-normal font-sans font-medium"
                  >
                    {validProjectDevs.map((dev) => (
                      <span
                        key={dev.id}
                        className="inline-flex items-center gap-1 rounded-full border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200 pl-0.5 pr-2 py-0.5 text-[10.5px]"
                      >
                        <span className="w-4 h-4 rounded-full bg-indigo-600 text-white text-[8.5px] font-bold inline-flex items-center justify-center shrink-0">
                          {getDeveloperInitials(dev.name)}
                        </span>
                        <span className="leading-none">{dev.name}</span>
                      </span>
                    ))}
                  </span>
                )}
              </button>
              {sectionsExpanded.developers && (
                <DeveloperMultiSelect
                  developers={developers}
                  selectedIds={validProjectDevIds}
                  onChangeSelectedIds={(nextIds) =>
                    onUpdateProject({
                      ...resolvedProject,
                      developerIds: nextIds.length > 0 ? nextIds : undefined,
                    })
                  }
                  onCreateDeveloper={onCreateDeveloper}
                  testIdPrefix="detail-dev-select"
                />
              )}
            </section>
          );
        })()}

        {/* TASK: Parent project developers (read-only context) */}
        {resolvedTask && taskParentProject && (taskParentProject.developerIds || []).length > 0 && (
          <section className="space-y-1.5">
            <h3 className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#6B6B66] dark:text-zinc-400 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span>Desarrolladores del proyecto</span>
            </h3>
            <DeveloperMultiSelect
              developers={developers}
              selectedIds={taskParentProject.developerIds || []}
              onChangeSelectedIds={() => {}}
              disabled
              compact
              testIdPrefix="detail-task-parent-devs"
            />
          </section>
        )}

        {/* PROJECT: Subtareas e hitos (collapsible) */}
        {resolvedProject && (
          <section data-testid="project-detail-subtasks-section" className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                data-testid="project-detail-subtasks-toggle"
                aria-expanded={sectionsExpanded.subtasks}
                onClick={() => toggleSection('subtasks')}
                className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-200 cursor-pointer"
              >
                <ChevronRight
                  className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                    sectionsExpanded.subtasks ? 'rotate-90' : ''
                  }`}
                />
                <span>{`Subtareas e hitos (${projectTasks.length})`}</span>
              </button>
              {onCreateTaskInProject && (
                <button
                  type="button"
                  data-testid="detail-add-task-btn"
                  onClick={() => onCreateTaskInProject(resolvedProject.id)}
                  className="px-2 py-1 rounded-[5px] border border-[#E2E2DC] dark:border-zinc-700 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Nueva tarea</span>
                </button>
              )}
            </div>

            {sectionsExpanded.subtasks && (projectTasks.length === 0 ? (
              <div className="p-4 rounded-[8px] border border-dashed border-[#E2E2DC] dark:border-zinc-800 text-xs text-[#6B6B66] dark:text-zinc-400">
                Este proyecto aún no tiene subtareas ni hitos.
              </div>
            ) : (
              <div className="rounded-[8px] border border-[#E2E2DC] dark:border-zinc-800 divide-y divide-[#EAEAE5] dark:divide-zinc-800 overflow-hidden">
                {projectTasks.map((task) => {
                  const isDone = (task.progress || 0) >= 100;
                  const taskCode = resolveEntityTicketCode(task) || task.displayId;
                  const linkedTaskNote = resolveLinkedNoteForEntity(
                    noteLookup,
                    'task',
                    task.id,
                    task.linkedNoteId
                  );
                  const notePreview = linkedTaskNote
                    ? extractPlainTextFromNoteHtml(linkedTaskNote.contentHtml).trim()
                    : '';
                  return (
                    <div
                      key={task.id}
                      data-testid={`detail-subtask-row-${task.id}`}
                      onMouseEnter={(e) => {
                        if (typeof window === 'undefined') return;
                        const rect = e.currentTarget.getBoundingClientRect();
                        const popupWidth = Math.min(360, window.innerWidth - 24);
                        const left = Math.max(12, Math.min(rect.left + 24, window.innerWidth - popupWidth - 12));
                        const spaceBelow = window.innerHeight - rect.bottom;
                        const placement: 'below' | 'above' = spaceBelow < 180 ? 'above' : 'below';
                        const top = placement === 'below' ? rect.bottom + 6 : Math.max(12, rect.top - 6);
                        setHoveredSubtaskPopup({
                          task,
                          code: taskCode,
                          noteText: notePreview,
                          top,
                          left,
                          placement,
                        });
                      }}
                      onMouseLeave={() => {
                        setHoveredSubtaskPopup((prev) => (prev?.task.id === task.id ? null : prev));
                      }}
                      className="flex items-center gap-2.5 px-3 py-2 bg-white dark:bg-zinc-900/50 hover:bg-[#FAFAF8] dark:hover:bg-zinc-800/60 transition"
                    >
                      <button
                        type="button"
                        data-testid={`detail-subtask-toggle-${task.id}`}
                        onClick={() => toggleTaskDone(task)}
                        className="shrink-0 text-[#8A8A84] hover:text-emerald-600 cursor-pointer"
                        title={isDone ? 'Marcar pendiente (0%)' : 'Marcar completada (100%)'}
                      >
                        {isDone ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Circle className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectEntity?.({ type: 'task', id: task.id, name: task.name })}
                        className="min-w-0 flex-1 flex items-center gap-2 text-left cursor-pointer"
                      >
                        {task.type === 'milestone' && (
                          <Diamond className="w-3 h-3 text-amber-500 fill-current shrink-0" />
                        )}
                        {taskCode && (
                          <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#F4F4F1] dark:bg-zinc-800 text-[#0C0C09] dark:text-zinc-200 shrink-0">
                            {taskCode}
                          </span>
                        )}
                        <span
                          className={`text-xs font-medium truncate ${
                            isDone ? 'line-through opacity-60' : ''
                          }`}
                        >
                          {task.name}
                        </span>
                      </button>
                      <div className="hidden sm:flex items-center gap-2 text-[10.5px] font-mono text-[#6B6B66] dark:text-zinc-400 shrink-0">
                        {task.assignee && (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300">
                            {task.assignee}
                          </span>
                        )}
                        <span>{`${task.duration}d`}</span>
                        <span>{`${task.progress || 0}%`}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </section>
        )}

        {/* RELEASE: Child projects summary */}
        {selectedEntity.type === 'release' && resolvedRelease && (
          <section className="space-y-2">
            <h3 className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#6B6B66] dark:text-zinc-400">
              {`Proyectos en esta Release (${releaseProjects.length})`}
            </h3>
            {releaseProjects.length === 0 ? (
              <div className="p-4 rounded-[8px] border border-dashed border-[#E2E2DC] dark:border-zinc-800 text-xs text-[#6B6B66] dark:text-zinc-400">
                No hay proyectos asignados a esta release.
              </div>
            ) : (
              <div className="rounded-[8px] border border-[#E2E2DC] dark:border-zinc-800 divide-y divide-[#EAEAE5] dark:divide-zinc-800 overflow-hidden">
                {releaseProjects.map((proj) => {
                  const pCode =
                    resolveEntityTicketCode(proj) || (proj.projectIndex ? `P${proj.projectIndex}` : undefined);
                  const devCount = (proj.developerIds || []).length;
                  return (
                    <button
                      key={proj.id}
                      type="button"
                      onClick={() => onSelectEntity?.({ type: 'project', id: proj.id, name: proj.name })}
                      className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left bg-white dark:bg-zinc-900/50 hover:bg-[#FAFAF8] dark:hover:bg-zinc-800/60 cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {pCode && (
                          <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#F4F4F1] dark:bg-zinc-800 shrink-0">
                            {pCode}
                          </span>
                        )}
                        <span className="text-xs font-medium truncate">{proj.name}</span>
                      </div>
                      <span className="text-[10.5px] font-mono text-[#6B6B66] dark:text-zinc-400 shrink-0">
                        {devCount > 0 ? `${devCount} dev${devCount > 1 ? 's' : ''}` : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* ASSOCIATED NOTES: 1) Main tracking note, 2) Subtask notes, 3) Tagged free notes */}
        <section data-testid="project-detail-notes-section" className="space-y-4">
          <h3 className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#6B6B66] dark:text-zinc-400 flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-indigo-500" />
            <span>Notas asociadas</span>
          </h3>

          {/* 1. Primary linked note (inline editable, collapsible) */}
          <div className="rounded-[10px] border border-[#E2E2DC] dark:border-zinc-800 bg-[#FAFAF8]/60 dark:bg-zinc-900/40 p-3.5">
            <button
              type="button"
              data-testid="project-detail-main-note-toggle"
              aria-expanded={sectionsExpanded.mainNote}
              onClick={() => toggleSection('mainNote')}
              className="w-full flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5 text-[10.5px] font-mono font-semibold text-indigo-700 dark:text-indigo-300 uppercase">
                <ChevronRight
                  className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                    sectionsExpanded.mainNote ? 'rotate-90' : ''
                  }`}
                />
                <span>Nota principal de seguimiento</span>
              </span>
            </button>
            {sectionsExpanded.mainNote && (
            <div className="mt-2">
            {mainNote ? (
              <NotionLiteEditor
                key={mainNote.id}
                contentHtml={mainNote.contentHtml}
                onChangeHtml={(nextHtml) => onUpdateNote(mainNote.id, { contentHtml: nextHtml })}
                mentionCandidates={mentionCandidates}
                liveEntityIds={liveEntityIds}
                onClickMention={onClickMention}
                searchHighlightTerms={searchHighlightTerms}
                activeSearchMatchIdx={activeMatchIdx}
                searchScrollSeq={localScrollSeq}
                onSearchMatchCountChange={setRenderedMatchCount}
                tagSuggestions={tagCatalog}
                compactHeight
              />
            ) : (
              <button
                type="button"
                onClick={() =>
                  onEnsureLinkedNote({
                    entityType: activeMeta.entityType,
                    entityId: activeMeta.entityId,
                    title: activeMeta.title,
                    code: activeMeta.code,
                  })
                }
                className="px-3 py-1.5 rounded-[5px] bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
              >
                Crear nota principal
              </button>
            )}
            </div>
            )}
          </div>

          {/* 2. Subtask notes (for Project view) — collapsible single column sorted by endDate ascending */}
          {resolvedProject && subtaskNotes.length > 0 && (
            <div data-testid="project-detail-subtask-notes" className="space-y-2">
              <button
                type="button"
                data-testid="project-detail-subtask-notes-toggle"
                aria-expanded={sectionsExpanded.subtaskNotes}
                onClick={() => toggleSection('subtaskNotes')}
                className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-[6px] border border-[#E2E2DC] dark:border-zinc-800 bg-[#FAFAF8] dark:bg-zinc-900/60 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800/70 transition cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5 text-[10.5px] font-mono font-semibold uppercase text-[#6B6B66] dark:text-zinc-300">
                  <ChevronRight
                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                      sectionsExpanded.subtaskNotes ? 'rotate-90' : ''
                    }`}
                  />
                  <span>{`Notas de subtareas (${subtaskNotes.length})`}</span>
                </span>
                <span className="text-[10px] font-mono text-[#8A8A84] dark:text-zinc-400">
                  Por fecha de fin ↑
                </span>
              </button>
              {sectionsExpanded.subtaskNotes && (
                <div className="flex flex-col gap-2">
                  {subtaskNotes.map(({ task, note, snippet, code }) => (
                    <button
                      key={note.id}
                      type="button"
                      data-testid={`detail-subtask-note-${note.id}`}
                      onClick={() =>
                        onSelectEntity
                          ? onSelectEntity({ type: 'task', id: task.id, name: task.name })
                          : onOpenNoteInNotesPage?.(note.id)
                      }
                      className="w-full p-2.5 rounded-[8px] border border-[#E2E2DC] dark:border-zinc-800 bg-white dark:bg-zinc-900/60 hover:border-indigo-300 dark:hover:border-indigo-700 text-left cursor-pointer transition space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-mono text-[9.5px] font-bold px-1 py-0.5 rounded bg-[#F4F4F1] dark:bg-zinc-800 shrink-0">
                            {code}
                          </span>
                          <span className="text-xs font-semibold truncate">{task.name}</span>
                        </div>
                        <span className="font-mono text-[10px] text-[#6B6B66] dark:text-zinc-400 shrink-0">
                          {`Fin: ${task.endDate}`}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#6B6B66] dark:text-zinc-400 line-clamp-2">
                        {snippet || 'Sin contenido todavía'}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 3. Free notes matching project/entity code or tags (collapsible) */}
          <div data-testid="project-detail-tagged-notes" className="space-y-2">
            <button
              type="button"
              data-testid="project-detail-tagged-notes-toggle"
              aria-expanded={sectionsExpanded.taggedNotes}
              onClick={() => toggleSection('taggedNotes')}
              className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-[6px] border border-[#E2E2DC] dark:border-zinc-800 bg-[#FAFAF8] dark:bg-zinc-900/60 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800/70 transition text-[10.5px] font-mono font-semibold uppercase text-[#6B6B66] dark:text-zinc-300 cursor-pointer"
            >
              <ChevronRight
                className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                  sectionsExpanded.taggedNotes ? 'rotate-90' : ''
                }`}
              />
              <Tag className="w-3 h-3 shrink-0" />
              <span>{`Notas libres por etiqueta (${taggedFreeNotes.length})`}</span>
            </button>
            {sectionsExpanded.taggedNotes && (taggedFreeNotes.length === 0 ? (
              <div className="p-3 rounded-[8px] border border-dashed border-[#E2E2DC] dark:border-zinc-800 text-[11px] text-[#6B6B66] dark:text-zinc-400">
                {activeMeta.code
                  ? `No hay notas libres con el tag #${activeMeta.code}. Añade ese tag a cualquier nota en Notas para vincularla aquí.`
                  : 'No hay notas libres etiquetadas con este elemento.'}
              </div>
            ) : (
              <div className="space-y-2">
                {taggedFreeNotes.map(({ note, snippet, matchedTags }) => (
                  <button
                    key={note.id}
                    type="button"
                    data-testid={`detail-tagged-note-${note.id}`}
                    onClick={() => onOpenNoteInNotesPage?.(note.id)}
                    className="w-full p-2.5 rounded-[8px] border border-[#E2E2DC] dark:border-zinc-800 bg-white dark:bg-zinc-900/60 hover:border-indigo-300 dark:hover:border-indigo-700 text-left cursor-pointer transition space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <span className="text-xs font-semibold truncate">
                        {note.title.trim() || 'Nota sin título'}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {matchedTags.slice(0, 2).map((t) => (
                          <span
                            key={t}
                            className="font-mono text-[9.5px] px-1 py-0.2 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800"
                          >
                            {`#${t}`}
                          </span>
                        ))}
                      </div>
                    </div>
                    <p className="text-[11px] text-[#6B6B66] dark:text-zinc-400 line-clamp-2">
                      {snippet || 'Sin contenido todavía'}
                    </p>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </section>
      </div>
      </div>

      {/* Hover popup showing the linked notes of a subtask / milestone */}
      {hoveredSubtaskPopup &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-testid="detail-subtask-note-popup"
            style={{
              position: 'fixed',
              top: `${hoveredSubtaskPopup.top}px`,
              left: `${hoveredSubtaskPopup.left}px`,
              transform:
                hoveredSubtaskPopup.placement === 'above' ? 'translateY(-100%)' : undefined,
              width: 'min(360px, calc(100vw - 24px))',
              zIndex: 90,
            }}
            className="pointer-events-none rounded-[9px] border border-[#0C0C09]/20 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xl p-3 space-y-1.5 text-[#0C0C09] dark:text-zinc-100"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              {hoveredSubtaskPopup.code && (
                <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#F4F4F1] dark:bg-zinc-800 border border-[#E2E2DC] dark:border-zinc-700 shrink-0">
                  {hoveredSubtaskPopup.code}
                </span>
              )}
              <span className="text-xs font-semibold truncate">
                {hoveredSubtaskPopup.task.name}
              </span>
            </div>
            <p className="text-[11.5px] leading-relaxed text-[#4A4A45] dark:text-zinc-300 whitespace-pre-wrap line-clamp-6">
              {hoveredSubtaskPopup.noteText || 'Sin notas registradas todavía para esta subtarea.'}
            </p>
            <div className="pt-1 border-t border-[#EAEAE5] dark:border-zinc-800 flex items-center justify-between gap-2 text-[10px] font-mono text-[#6B6B66] dark:text-zinc-400">
              <span>
                {`${hoveredSubtaskPopup.task.startDate} → ${hoveredSubtaskPopup.task.endDate} · ${hoveredSubtaskPopup.task.duration}d`}
              </span>
              <span className="text-indigo-600 dark:text-indigo-400">Clic para abrir</span>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
