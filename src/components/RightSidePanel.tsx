import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Crosshair,
  Diamond,
  Edit2,
  ExternalLink,
  Eye,
  EyeOff,
  FolderKanban,
  GitCommitHorizontal,
  History,
  Info,
  Lock,
  MessageSquare,
  RefreshCw,
  Rocket,
  RotateCcw,
  Tag,
  Trash2,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import {
  ComputedGanttItem,
  Developer,
  FocusEntity,
  GanttItem,
  GanttProject,
  PlanCommit,
  PlanHistoryEntry,
  ProjectAlertLevel,
  ProjectPlatform,
  Release,
  TaskColor,
  TaskType,
  WorkCalendarConfig,
} from '../types/gantt';
import {
  calculateDurationFromDates,
  calculateEndDateFromDuration,
  collectAllTags,
  extractTicketCode,
  resolveEntityTicketCode,
  formatCreatedAtDisplay,
  formatDateDisplay,
  getTeamColor,
  GroupedEntityHistorySummary,
  groupHistoryChangesByHierarchy,
  groupItemsByProject,
  groupItemsByReleaseAndProject,
  HistoryEntityChange,
  normalizePlatform,
  PotentialDuplicateAlert,
  resolveElementUrl,
  wouldCreateCycle,
} from '../utils/ganttEngine';
import { getReleaseDateSpan } from '../utils/releaseEngine';
import {
  type AutoDetectedTagItem,
  extractAutoDetectedTagsFromHtml,
  extractAutoDetectedTagsFromText,
  formatDeveloperSystemTag,
  mergeTagsPreservingCase,
  resolveProjectDeveloperTags,
} from '../utils/tagEngine';
import { CommitHistorySidebar } from './CommitHistorySidebar';
import { StatusCommentsSection } from './StatusCommentsPanel';
import {
  LinkedNoteBridge,
  LinkedNoteSeguimientoEditor,
} from './notes/LinkedNoteSeguimientoEditor';
import { extractPlainTextFromNoteHtml, resolveLinkedNoteForEntity, statusCommentsToNoteHtml } from '../utils/notesEngine';
import { TagInput } from './TagInput';
import { DeveloperMultiSelect } from './DeveloperMultiSelect';

export type RightSidebarTab = 'details' | 'changes' | 'commits' | 'warnings';
export type WarningsSubTab = 'conflicts' | 'duplicates';

export interface FocusedWarningTarget {
  subTab: WarningsSubTab;
  entityId: string;
  nonce?: number;
}

export interface ConflictItemSummary {
  id: string;
  name: string;
  type: TaskType;
  projectId?: string;
  projectName?: string;
  startDate: string;
  conflictMessage?: string;
}

interface RightSidePanelProps {
  activeTab: RightSidebarTab;
  onChangeTab: (tab: RightSidebarTab) => void;
  onClose: () => void;
  // Selection / Details props
  selectedEntity: FocusEntity | null;
  onSelectEntity: (entity: FocusEntity | null) => void;
  items: ComputedGanttItem[];
  projects: GanttProject[];
  releases: Release[];
  workCalendar?: WorkCalendarConfig;
  onEditTask: (item: ComputedGanttItem) => void;
  onUpdateItem: (item: GanttItem, cascade: boolean) => void;
  onDeleteTask: (itemId: string) => void;
  onUpdateProject: (project: GanttProject) => void;
  onUpdateRelease?: (release: Release) => void;
  onDeleteProject?: (projectId: string) => void;
  onToggleProjectLock: (project: GanttProject) => void;
  isFocusMode: boolean;
  focusEntity: FocusEntity | null;
  onSetFocusEntity: (entity: FocusEntity | null) => void;
  onExitFocusMode: () => void;
  hiddenReleaseIds: string[];
  onToggleHideRelease: (releaseId: string) => void;
  onOpenReleasesModal: (releaseId?: string) => void;
  // Commits props
  commits: PlanCommit[];
  pendingChanges: HistoryEntityChange[];
  activeBaselineCommitId: string | null;
  onToggleBaselineCommit: (commitId: string | null) => void;
  comparedCommitIds?: string[];
  onToggleCompareCommit?: (commitId: string) => void;
  onClearCompareCommits?: () => void;
  onCreateCommit: (message: string) => void;
  onRestoreCommit: (commit: PlanCommit) => void;
  // Conflicts props
  conflictItems: ConflictItemSummary[];
  onNavigateToConflictItem: (item: ConflictItemSummary) => void;
  onResolveAllConflicts: () => void;
  // Potential duplicates props
  duplicateAlerts?: PotentialDuplicateAlert[];
  onDismissDuplicate?: (pairKey: string) => void;
  onDismissAllDuplicates?: () => void;
  onRescanDuplicates?: () => void;
  onNavigateToDuplicateEntity?: (kind: 'project' | 'task', id: string, projectId?: string) => void;
  // Warnings sub-tab & focused target props
  activeWarningsSubTab?: WarningsSubTab;
  onChangeWarningsSubTab?: (subTab: WarningsSubTab) => void;
  focusedWarningTarget?: FocusedWarningTarget | null;
  // Step-by-step history props (for Cambios tab)
  history?: PlanHistoryEntry[];
  currentHistoryIndex?: number;
  onRestoreHistorySnapshot?: (entry: PlanHistoryEntry, index: number) => void;
  linkedNoteBridge?: LinkedNoteBridge;
  /** Hides the duplicated Seguimiento editor in the Inspector when Detalle (ProjectDetailView) is already open */
  hideDuplicateSeguimientoEditor?: boolean;
  /** Hides the Detalles tab completely when Detalle (ProjectDetailView) is active, keeping Cambios, Commits & Warnings */
  hideDetailsTab?: boolean;
  /** Hides the Warnings/Conflictos tab when Detalle (ProjectDetailView) is active */
  hideWarningsTab?: boolean;
  developers?: Developer[];
  onCreateDeveloper?: (input: { name: string; role?: string; team?: string; email?: string }) => Developer | null;
}

export const RIGHT_PANEL_DEFAULT_WIDTH = 384;
export const RIGHT_PANEL_MIN_WIDTH = 280;
export const RIGHT_PANEL_MAX_WIDTH = 820;
const RIGHT_PANEL_WIDTH_STORAGE_KEY = 'gantt_right_panel_width_v1';

export function clampRightPanelWidth(width: number, viewportWidth?: number): number {
  const dynamicMax =
    typeof viewportWidth === 'number' && Number.isFinite(viewportWidth) && viewportWidth > 0
      ? Math.max(RIGHT_PANEL_MIN_WIDTH, Math.min(RIGHT_PANEL_MAX_WIDTH, Math.floor(viewportWidth * 0.65)))
      : RIGHT_PANEL_MAX_WIDTH;
  if (!Number.isFinite(width)) return RIGHT_PANEL_DEFAULT_WIDTH;
  return Math.max(RIGHT_PANEL_MIN_WIDTH, Math.min(dynamicMax, Math.round(width)));
}

const COLOR_SWATCHES: { value: TaskColor; bg: string }[] = [
  { value: 'indigo', bg: 'bg-indigo-500' },
  { value: 'blue', bg: 'bg-blue-500' },
  { value: 'cyan', bg: 'bg-cyan-500' },
  { value: 'sky', bg: 'bg-sky-500' },
  { value: 'teal', bg: 'bg-teal-500' },
  { value: 'emerald', bg: 'bg-emerald-500' },
  { value: 'lime', bg: 'bg-lime-500' },
  { value: 'amber', bg: 'bg-amber-500' },
  { value: 'orange', bg: 'bg-orange-500' },
  { value: 'rose', bg: 'bg-rose-500' },
  { value: 'pink', bg: 'bg-pink-500' },
  { value: 'violet', bg: 'bg-violet-500' },
  { value: 'slate', bg: 'bg-slate-500' },
];

export const RightSidePanel: React.FC<RightSidePanelProps> = ({
  activeTab,
  onChangeTab,
  onClose,
  selectedEntity,
  onSelectEntity,
  items,
  projects,
  releases,
  workCalendar,
  onEditTask,
  onUpdateItem,
  onDeleteTask,
  onUpdateProject,
  onUpdateRelease,
  onDeleteProject,
  onToggleProjectLock,
  isFocusMode,
  focusEntity,
  onSetFocusEntity,
  onExitFocusMode,
  hiddenReleaseIds,
  onToggleHideRelease,
  onOpenReleasesModal,
  commits,
  pendingChanges,
  activeBaselineCommitId,
  onToggleBaselineCommit,
  comparedCommitIds,
  onToggleCompareCommit,
  onClearCompareCommits,
  onCreateCommit,
  onRestoreCommit,
  conflictItems,
  onNavigateToConflictItem,
  onResolveAllConflicts,
  duplicateAlerts = [],
  onDismissDuplicate,
  onDismissAllDuplicates,
  onRescanDuplicates,
  onNavigateToDuplicateEntity,
  activeWarningsSubTab,
  onChangeWarningsSubTab,
  focusedWarningTarget = null,
  history,
  currentHistoryIndex,
  onRestoreHistorySnapshot,
  linkedNoteBridge,
  hideDuplicateSeguimientoEditor = false,
  hideDetailsTab = false,
  hideWarningsTab = false,
  developers = [],
  onCreateDeveloper,
}) => {
  const [panelWidth, setPanelWidth] = useState<number>(() => {
    if (typeof window === 'undefined') return RIGHT_PANEL_DEFAULT_WIDTH;
    try {
      const saved = window.localStorage.getItem(RIGHT_PANEL_WIDTH_STORAGE_KEY);
      if (saved) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed)) {
          return clampRightPanelWidth(parsed, window.innerWidth);
        }
      }
    } catch {
      // Ignore storage access errors
    }
    return clampRightPanelWidth(RIGHT_PANEL_DEFAULT_WIDTH, window.innerWidth);
  });
  const [isResizingPanel, setIsResizingPanel] = useState(false);
  const resizeDragRef = useRef<{ startX: number; startWidth: number } | null>(null);
  const [internalWarningsSubTab, setInternalWarningsSubTab] = useState<WarningsSubTab>(() =>
    conflictItems.length === 0 && duplicateAlerts.length > 0 ? 'duplicates' : 'conflicts'
  );
  const effectiveWarningsSubTab: WarningsSubTab = activeWarningsSubTab ?? internalWarningsSubTab;
  const handleSelectWarningsSubTab = (subTab: WarningsSubTab) => {
    setInternalWarningsSubTab(subTab);
    onChangeWarningsSubTab?.(subTab);
  };
  const warningsPanelRef = useRef<HTMLDivElement | null>(null);

  const effectiveTab: RightSidebarTab =
    (hideDetailsTab && activeTab === 'details') || (hideWarningsTab && activeTab === 'warnings')
      ? 'changes'
      : activeTab;

  useEffect(() => {
    if (
      (hideDetailsTab && activeTab === 'details') ||
      (hideWarningsTab && activeTab === 'warnings')
    ) {
      onChangeTab('changes');
    }
  }, [hideDetailsTab, hideWarningsTab, activeTab, onChangeTab]);

  useEffect(() => {
    if (effectiveTab !== 'warnings' || !focusedWarningTarget || typeof window === 'undefined') return;
    if (focusedWarningTarget.subTab !== effectiveWarningsSubTab) return;
    const raf = window.requestAnimationFrame(() => {
      const container = warningsPanelRef.current;
      if (!container) return;
      const focusedEl = container.querySelector('[data-warning-focused="true"]') as HTMLElement | null;
      focusedEl?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeTab, effectiveWarningsSubTab, focusedWarningTarget]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(RIGHT_PANEL_WIDTH_STORAGE_KEY, String(panelWidth));
    } catch {
      // Ignore storage access errors
    }
  }, [panelWidth]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleWindowResize = () => {
      setPanelWidth((prev) => clampRightPanelWidth(prev, window.innerWidth));
    };
    window.addEventListener('resize', handleWindowResize);
    return () => window.removeEventListener('resize', handleWindowResize);
  }, []);

  const handleResizeStart = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      resizeDragRef.current = { startX: e.clientX, startWidth: panelWidth };
      setIsResizingPanel(true);

      const prevCursor = document.body.style.cursor;
      const prevUserSelect = document.body.style.userSelect;
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';

      const onMouseMove = (moveEvent: MouseEvent) => {
        if (!resizeDragRef.current) return;
        const deltaX = resizeDragRef.current.startX - moveEvent.clientX;
        const nextWidth = clampRightPanelWidth(
          resizeDragRef.current.startWidth + deltaX,
          window.innerWidth
        );
        setPanelWidth(nextWidth);
      };

      const onMouseUp = () => {
        resizeDragRef.current = null;
        setIsResizingPanel(false);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevUserSelect;
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    },
    [panelWidth]
  );

  const handleResizeReset = useCallback(() => {
    const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : undefined;
    setPanelWidth(clampRightPanelWidth(RIGHT_PANEL_DEFAULT_WIDTH, viewportWidth));
  }, []);

  const handleResizeKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 40 : 16;
    const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : undefined;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setPanelWidth((prev) => clampRightPanelWidth(prev + step, viewportWidth));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setPanelWidth((prev) => clampRightPanelWidth(prev - step, viewportWidth));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setPanelWidth(clampRightPanelWidth(RIGHT_PANEL_DEFAULT_WIDTH, viewportWidth));
    }
  }, []);

  const selectedTask =
    selectedEntity?.type === 'task'
      ? items.find((it) => it.id === selectedEntity.id) || null
      : null;

  const selectedProject =
    selectedEntity?.type === 'project'
      ? projects.find((p) => p.id === selectedEntity.id) || null
      : null;

  const selectedRelease =
    selectedEntity?.type === 'release'
      ? releases.find((r) => r.id === selectedEntity.id) || null
      : null;

  const projectGroup = selectedProject
    ? groupItemsByProject(items, projects).find((g) => g.project.id === selectedProject.id) || null
    : null;

  const releaseGroup = selectedRelease
    ? groupItemsByReleaseAndProject(items, projects, releases).find(
        (rg) => rg.release.id === selectedRelease.id
      ) || null
    : null;

  // Unified inline edit state for the selected task/milestone
  const [taskName, setTaskName] = useState(() => selectedTask?.name || '');
  const [taskType, setTaskType] = useState<TaskType>(() => selectedTask?.type || 'task');
  const [taskIsExternal, setTaskIsExternal] = useState(() => Boolean(selectedTask?.isExternal));
  const [taskProjectId, setTaskProjectId] = useState('');
  const [taskAssignee, setTaskAssignee] = useState('');
  const [taskColor, setTaskColor] = useState<TaskColor>('indigo');
  const [taskPlatform, setTaskPlatform] = useState<ProjectPlatform | ''>('');
  const [taskReleaseId, setTaskReleaseId] = useState('');
  const [taskAlertLevel, setTaskAlertLevel] = useState<ProjectAlertLevel>(
    () => selectedTask?.alertLevel ?? 0
  );
  const [taskStart, setTaskStart] = useState('');
  const [taskEnd, setTaskEnd] = useState('');
  const [taskDuration, setTaskDuration] = useState(1);
  const [taskProgress, setTaskProgress] = useState(0);
  const [taskDeps, setTaskDeps] = useState<string[]>([]);
  const [taskNotes, setTaskNotes] = useState('');
  const [autoCascade, setAutoCascade] = useState(false);
  const [projName, setProjName] = useState(() => selectedProject?.name || '');
  const [datesSectionExpanded, setDatesSectionExpanded] = useState(false);
  const [depsSectionExpanded, setDepsSectionExpanded] = useState(false);

  useEffect(() => {
    setDatesSectionExpanded(false);
    setDepsSectionExpanded(false);
  }, [selectedEntity?.id]);

  useEffect(() => {
    if (!selectedProject) return;
    setProjName(selectedProject.name);
  }, [selectedProject?.id, selectedProject?.name]);

  useEffect(() => {
    if (!selectedTask) return;
    setTaskName(selectedTask.name);
    setTaskType(selectedTask.type);
    const isExt = selectedTask.type === 'milestone' && Boolean(selectedTask.isExternal);
    setTaskIsExternal(isExt);
    setTaskProjectId(isExt ? '' : selectedTask.projectId || projects[0]?.id || '');
    setTaskAssignee(selectedTask.assignee || '');
    setTaskColor(selectedTask.color || 'indigo');
    setTaskPlatform(selectedTask.platform || '');
    setTaskReleaseId(isExt ? '' : selectedTask.releaseId || '');
    setTaskAlertLevel(selectedTask.alertLevel ?? 0);
    setTaskStart(selectedTask.startDate);
    setTaskEnd(selectedTask.endDate);
    setTaskDuration(selectedTask.type === 'milestone' ? 0 : Math.max(1, selectedTask.duration));
    setTaskProgress(selectedTask.progress ?? 0);
    setTaskDeps(selectedTask.dependencies || []);
    setTaskNotes(selectedTask.notes || '');
  }, [selectedTask, projects]);

  const allTags = useMemo(
    () =>
      mergeTagsPreservingCase(
        collectAllTags(projects, items, releases),
        developers.map((d) => formatDeveloperSystemTag(d.name))
      ),
    [projects, items, releases, developers]
  );

  const existingTeams = useMemo(() => {
    const map = new Map<string, { name: string; color: TaskColor }>();
    for (const it of items) {
      const raw = it.assignee?.trim();
      if (!raw) continue;
      const key = raw.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          name: raw,
          color: it.type === 'task' && it.color ? it.color : getTeamColor(raw),
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [items]);

  const [expandedSidebarChangeKeys, setExpandedSidebarChangeKeys] = useState<Set<string>>(
    () => new Set()
  );

  const toggleSidebarChangeKey = (key: string) => {
    setExpandedSidebarChangeKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const groupedHistory = useMemo(
    () =>
      groupHistoryChangesByHierarchy(history || [], releases, {
        currentItems: items,
        currentProjects: projects,
      }),
    [history, releases, items, projects]
  );

  const totalHistoryChangesCount = useMemo(
    () => groupedHistory.reduce((sum, rNode) => sum + rNode.totalEventsCount, 0),
    [groupedHistory]
  );

  const selectedEntityChanges = useMemo(() => {
    if (!selectedEntity) {
      return { count: totalHistoryChangesCount, taskSummary: null, projectNode: null, releaseNode: null };
    }
    if (selectedEntity.type === 'task') {
      for (const rNode of groupedHistory) {
        for (const pNode of rNode.projects) {
          const found = pNode.itemChanges.find((it) => it.id === selectedEntity.id);
          if (found) {
            return {
              count: found.events.length,
              taskSummary: found,
              projectNode: null,
              releaseNode: null,
            };
          }
        }
      }
      return { count: 0, taskSummary: null, projectNode: null, releaseNode: null };
    }
    if (selectedEntity.type === 'project') {
      for (const rNode of groupedHistory) {
        const found = rNode.projects.find((p) => p.projectId === selectedEntity.id);
        if (found) {
          return {
            count: found.totalEventsCount,
            taskSummary: null,
            projectNode: found,
            releaseNode: null,
          };
        }
      }
      return { count: 0, taskSummary: null, projectNode: null, releaseNode: null };
    }
    const foundRel = groupedHistory.find((r) => r.releaseId === selectedEntity.id) || null;
    return {
      count: foundRel ? foundRel.totalEventsCount : 0,
      taskSummary: null,
      projectNode: null,
      releaseNode: foundRel,
    };
  }, [selectedEntity, groupedHistory, totalHistoryChangesCount]);

  const renderSidebarEntityChangesCard = (
    entity: GroupedEntityHistorySummary,
    keyId: string,
    defaultExpanded = false
  ) => {
    const isToggled = expandedSidebarChangeKeys.has(keyId);
    const isExpanded = defaultExpanded ? !isToggled : isToggled;
    return (
      <div
        key={keyId}
        data-testid={`sidebar-changes-entity-${entity.id}`}
        className="rounded-[4px] border border-[#E2E2DC] dark:border-zinc-800 bg-[#FAFAF8] dark:bg-zinc-950/60 p-2.5 space-y-2"
      >
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={() =>
              onSelectEntity({
                type: entity.entityType === 'project' ? 'project' : 'task',
                id: entity.id,
                name: entity.name,
              })
            }
            title="Seleccionar en la tabla"
            className="min-w-0 text-left group/sel cursor-pointer"
          >
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className={`px-1.5 py-0.2 rounded-[2px] text-[9px] font-mono font-bold uppercase ${
                  entity.entityType === 'project'
                    ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : entity.isExternalMilestone
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    : entity.entityType === 'milestone'
                    ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                    : 'bg-zinc-200 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200'
                }`}
              >
                {entity.entityType === 'project'
                  ? 'Proyecto'
                  : entity.isExternalMilestone
                  ? 'Hito Ext.'
                  : entity.entityType === 'milestone'
                  ? 'Hito'
                  : 'Tarea'}
              </span>
              <span className="text-[11px] font-bold text-[#0C0C09] dark:text-zinc-100 truncate group-hover/sel:text-indigo-600 dark:group-hover/sel:text-indigo-400 group-hover/sel:underline">
                {entity.name}
              </span>
            </div>
            <div className="text-[10px] font-mono text-[#6B6B66] dark:text-zinc-400 mt-0.5">
              {entity.events.length} {entity.events.length === 1 ? 'cambio' : 'cambios'} · Último:{' '}
              {entity.lastFormattedDate}
            </div>
          </button>

          <button
            type="button"
            data-testid={`sidebar-changes-toggle-${entity.id}`}
            onClick={() => toggleSidebarChangeKey(keyId)}
            className="shrink-0 flex items-center gap-0.5 px-1.5 py-0.5 rounded-[3px] text-[10px] font-mono font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition cursor-pointer"
          >
            {isExpanded ? (
              <ChevronDown className="w-3 h-3" />
            ) : (
              <ChevronRight className="w-3 h-3" />
            )}
            <span>{isExpanded ? 'Ocultar' : 'Detalle'}</span>
          </button>
        </div>

        {/* Net summary */}
        {entity.netChanges.length > 0 ? (
          <div
            data-testid={`sidebar-changes-net-${entity.id}`}
            className="flex flex-wrap gap-1"
          >
            {entity.netChanges.map((chg, idx) => (
              <span
                key={`${chg.field}-${idx}`}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] text-[10px] font-mono bg-white dark:bg-zinc-900 border border-[#E2E2DC] dark:border-zinc-700"
              >
                <span className="text-[#6B6B66] dark:text-zinc-400">{chg.field}:</span>
                <span className="line-through text-rose-600/80 dark:text-rose-400/80">
                  {chg.before}
                </span>
                <span>→</span>
                <span className="font-bold text-emerald-700 dark:text-emerald-400">
                  {chg.after}
                </span>
              </span>
            ))}
          </div>
        ) : (
          <div className="text-[10px] font-mono text-[#6B6B66] dark:text-zinc-400 italic">
            Sin cambio neto (valores restaurados al inicial).
          </div>
        )}

        {/* Chronological steps */}
        {isExpanded && (
          <div
            data-testid={`sidebar-changes-events-${entity.id}`}
            className="pt-1.5 border-t border-[#E2E2DC] dark:border-zinc-800 space-y-1.5"
          >
            {entity.events.map((ev) => {
              const entryObj = history?.[ev.entryIndex];
              const isCurrent =
                typeof currentHistoryIndex === 'number' && ev.entryIndex === currentHistoryIndex;
              return (
                <div
                  key={`${ev.entryId}-${ev.entryIndex}`}
                  className="p-2 rounded-[3px] bg-white dark:bg-zinc-900 border border-[#E2E2DC]/80 dark:border-zinc-800 space-y-1 text-[10.5px]"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="px-1 py-0.2 rounded-[2px] bg-[#F4F4F1] dark:bg-zinc-800 font-mono text-[9.5px] font-bold text-[#0C0C09] dark:text-zinc-200">
                        {ev.actionLabel}
                      </span>
                      <span className="font-mono text-[9.5px] text-[#6B6B66] dark:text-zinc-400 truncate">
                        {ev.formattedDate}
                      </span>
                    </div>
                    {entryObj && onRestoreHistorySnapshot && !isCurrent && (
                      <button
                        type="button"
                        onClick={() => onRestoreHistorySnapshot(entryObj, ev.entryIndex)}
                        className="shrink-0 flex items-center gap-0.5 px-1.5 py-0.5 rounded-[2px] border border-[#E2E2DC] dark:border-zinc-700 text-[9.5px] font-mono text-[#0C0C09] dark:text-zinc-200 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 transition cursor-pointer"
                        title="Restaurar el plan a este punto"
                      >
                        <RotateCcw className="w-2.5 h-2.5" />
                        <span>Restaurar</span>
                      </button>
                    )}
                  </div>
                  <div className="flex flex-col gap-0.5">
                    {ev.changes.map((c, ci) => (
                      <div
                        key={`${c.field}-${ci}`}
                        className="font-mono text-[10px] text-[#0C0C09] dark:text-zinc-200"
                      >
                        <span className="text-[#6B6B66] dark:text-zinc-400">{c.field}:</span>{' '}
                        {c.before} → <strong>{c.after}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <aside
      data-testid="right-side-panel"
      aria-label="Panel lateral derecho"
      style={{ width: `${panelWidth}px` }}
      className="shrink-0 border-l border-[#0C0C09] dark:border-zinc-800 bg-white dark:bg-[#0C0C09] flex flex-col min-h-0 sticky top-12 h-[calc(100vh-3rem)] self-start overflow-hidden select-text z-40"
    >
      {/* Draggable left resize divider */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Redimensionar panel lateral derecho"
        aria-valuemin={RIGHT_PANEL_MIN_WIDTH}
        aria-valuemax={RIGHT_PANEL_MAX_WIDTH}
        aria-valuenow={panelWidth}
        tabIndex={0}
        data-testid="right-panel-resize-handle"
        onMouseDown={handleResizeStart}
        onDoubleClick={handleResizeReset}
        onKeyDown={handleResizeKeyDown}
        title="Arrastra para redimensionar el panel (doble clic para restablecer)"
        className={`group absolute left-0 top-0 bottom-0 w-2 cursor-col-resize z-50 flex items-center justify-start focus:outline-none ${
          isResizingPanel ? 'bg-indigo-500/20' : 'hover:bg-indigo-500/15'
        }`}
      >
        <div
          className={`w-[2px] h-full transition-colors ${
            isResizingPanel
              ? 'bg-indigo-600 dark:bg-indigo-400'
              : 'bg-transparent group-hover:bg-indigo-500 group-focus-visible:bg-indigo-500'
          }`}
        />
      </div>

      {/* Top Switcher Tabs: Detalles | Cambios (Del elemento / Commits) | Conflictos */}
      <div className="px-2.5 py-2 border-b border-[#E2E2DC] dark:border-zinc-800 flex items-center justify-between gap-2 bg-[#FAFAF8] dark:bg-zinc-950 shrink-0">
        <div className="flex items-center gap-1 flex-1 min-w-0">
          {!hideDetailsTab && (
          <button
            type="button"
            data-testid="sidebar-tab-details"
            title="Detalles (D)"
            aria-label="Detalles"
            onClick={() => onChangeTab('details')}
            className={`flex-1 flex items-center justify-center gap-1 px-2 py-1.5 rounded-[4px] text-xs font-semibold transition cursor-pointer ${
              effectiveTab === 'details'
                ? 'bg-[#0C0C09] text-white dark:bg-zinc-100 dark:text-[#0C0C09]'
                : 'text-[#6B6B66] dark:text-zinc-400 hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <Info className="w-4 h-4 shrink-0" />
          </button>
          )}

          <button
            type="button"
            data-testid="sidebar-tab-changes"
            title="Cambios"
            aria-label="Cambios"
            onClick={() => {
              if (effectiveTab !== 'changes' && effectiveTab !== 'commits') {
                onChangeTab('changes');
              }
            }}
            className={`flex-1 flex items-center justify-center gap-1 px-2 py-1.5 rounded-[4px] text-xs font-semibold transition cursor-pointer ${
              effectiveTab === 'changes' || effectiveTab === 'commits'
                ? 'bg-[#0C0C09] text-white dark:bg-zinc-100 dark:text-[#0C0C09]'
                : 'text-[#6B6B66] dark:text-zinc-400 hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <History className="w-4 h-4 shrink-0" />
            {pendingChanges.length > 0 ? (
              <span className="px-1 py-0.2 rounded-full bg-amber-500 text-black font-mono text-[9px] font-bold">
                {pendingChanges.length}
              </span>
            ) : selectedEntityChanges.count > 0 ? (
              <span className="px-1 py-0.2 rounded-full bg-indigo-500 text-white font-mono text-[9px] font-bold">
                {selectedEntityChanges.count}
              </span>
            ) : null}
          </button>

          {!hideWarningsTab && (() => {
            const totalWarnings = conflictItems.length + duplicateAlerts.length;
            const hasConflicts = conflictItems.length > 0;
            const hasDuplicates = duplicateAlerts.length > 0;
            return (
              <button
                type="button"
                data-testid="sidebar-tab-warnings"
                title="Warnings"
                aria-label="Warnings"
                onClick={() => onChangeTab('warnings')}
                className={`flex-1 flex items-center justify-center gap-1 px-2 py-1.5 rounded-[4px] text-xs font-semibold transition cursor-pointer ${
                  effectiveTab === 'warnings'
                    ? 'bg-[#0C0C09] text-white dark:bg-zinc-100 dark:text-[#0C0C09]'
                    : 'text-[#6B6B66] dark:text-zinc-400 hover:bg-black/5 dark:hover:bg-white/10'
                }`}
              >
                <AlertTriangle
                  className={`w-4 h-4 shrink-0 ${
                    effectiveTab !== 'warnings'
                      ? hasConflicts
                        ? 'text-rose-500'
                        : hasDuplicates
                          ? 'text-amber-500 dark:text-amber-400'
                          : ''
                      : ''
                  }`}
                />
                {totalWarnings > 0 && (
                  <span
                    className={`px-1 py-0.2 rounded-full text-white font-mono text-[9px] font-bold ${
                      hasConflicts ? 'bg-rose-600' : 'bg-amber-600'
                    }`}
                  >
                    {totalWarnings}
                  </span>
                )}
              </button>
            );
          })()}
        </div>

        <button
          type="button"
          data-testid="close-right-sidebar-btn"
          onClick={onClose}
          className="p-1 rounded-[4px] text-[#6B6B66] hover:text-[#0C0C09] dark:text-zinc-400 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer shrink-0"
          title="Cerrar panel lateral"
          aria-label="Cerrar panel lateral"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Sub-tabs inside Cambios: Del elemento | Commits */}
      {(effectiveTab === 'changes' || effectiveTab === 'commits') && (
        <div
          data-testid="sidebar-changes-subtabs"
          className="px-2.5 py-1.5 border-b border-[#E2E2DC] dark:border-zinc-800 bg-[#F4F4F1]/80 dark:bg-zinc-900/60 flex items-center gap-1 shrink-0"
        >
          <button
            type="button"
            data-testid="sidebar-changes-subtab-element"
            onClick={() => onChangeTab('changes')}
            className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1 rounded-[3px] text-[11px] font-semibold transition cursor-pointer ${
              effectiveTab === 'changes'
                ? 'bg-white dark:bg-zinc-800 text-[#0C0C09] dark:text-white border border-[#E2E2DC] dark:border-zinc-700 shadow-xs'
                : 'text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-200'
            }`}
          >
            <History className="w-3 h-3 shrink-0" />
            <span>{selectedEntity ? 'Del elemento' : 'Todos'}</span>
            {selectedEntityChanges.count > 0 && (
              <span className="px-1 py-0.2 rounded-full bg-indigo-500 text-white font-mono text-[9px] font-bold">
                {selectedEntityChanges.count}
              </span>
            )}
          </button>

          <button
            type="button"
            data-testid="sidebar-tab-commits"
            onClick={() => onChangeTab('commits')}
            className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1 rounded-[3px] text-[11px] font-semibold transition cursor-pointer ${
              effectiveTab === 'commits'
                ? 'bg-white dark:bg-zinc-800 text-[#0C0C09] dark:text-white border border-[#E2E2DC] dark:border-zinc-700 shadow-xs'
                : 'text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-200'
            }`}
          >
            <GitCommitHorizontal className="w-3 h-3 shrink-0" />
            <span>Commits</span>
            {pendingChanges.length > 0 && (
              <span className="px-1 py-0.2 rounded-full bg-amber-500 text-black font-mono text-[9px] font-bold">
                {pendingChanges.length}
              </span>
            )}
          </button>
        </div>
      )}

      {/* Sub-tabs inside Warnings: Conflictos de dependencias | Potenciales duplicados */}
      {effectiveTab === 'warnings' && (
        <div
          data-testid="sidebar-warnings-subtabs"
          className="px-2.5 py-1.5 border-b border-[#E2E2DC] dark:border-zinc-800 bg-[#F4F4F1]/80 dark:bg-zinc-900/60 flex items-center gap-1 shrink-0"
        >
          <button
            type="button"
            data-testid="sidebar-warnings-subtab-conflicts"
            onClick={() => handleSelectWarningsSubTab('conflicts')}
            className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1 rounded-[3px] text-[11px] font-semibold transition cursor-pointer ${
              effectiveWarningsSubTab === 'conflicts'
                ? 'bg-white dark:bg-zinc-800 text-[#0C0C09] dark:text-white border border-[#E2E2DC] dark:border-zinc-700 shadow-xs'
                : 'text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-200'
            }`}
          >
            <AlertTriangle
              className={`w-3 h-3 shrink-0 ${
                conflictItems.length > 0 ? 'text-rose-500' : ''
              }`}
            />
            <span>Conflictos</span>
            {conflictItems.length > 0 && (
              <span className="px-1 py-0.2 rounded-full bg-rose-600 text-white font-mono text-[9px] font-bold">
                {conflictItems.length}
              </span>
            )}
          </button>
          <button
            type="button"
            data-testid="sidebar-warnings-subtab-duplicates"
            onClick={() => handleSelectWarningsSubTab('duplicates')}
            className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1 rounded-[3px] text-[11px] font-semibold transition cursor-pointer ${
              effectiveWarningsSubTab === 'duplicates'
                ? 'bg-white dark:bg-zinc-800 text-[#0C0C09] dark:text-white border border-[#E2E2DC] dark:border-zinc-700 shadow-xs'
                : 'text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-200'
            }`}
          >
            <Copy
              className={`w-3 h-3 shrink-0 ${
                duplicateAlerts.length > 0 ? 'text-amber-500 dark:text-amber-400' : ''
              }`}
            />
            <span>Duplicados</span>
            {duplicateAlerts.length > 0 && (
              <span className="px-1 py-0.2 rounded-full bg-amber-600 text-white font-mono text-[9px] font-bold">
                {duplicateAlerts.length}
              </span>
            )}
          </button>
        </div>
      )}

      {/* Body */}
      {effectiveTab === 'warnings' ? (
        <div
          ref={warningsPanelRef}
          data-testid="warnings-panel"
          className="flex-1 overflow-y-auto p-3.5 text-xs flex flex-col gap-3"
        >
          {effectiveWarningsSubTab === 'conflicts' ? (
            conflictItems.length === 0 ? (
              <div
                data-testid="conflicts-empty-state"
                className="rounded-[4px] border border-dashed border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20 p-5 text-center text-xs text-emerald-700 dark:text-emerald-300 my-auto"
              >
                Sin conflictos de dependencias en el cronograma.
              </div>
            ) : (
              <div data-testid="conflict-warning-banner" className="flex flex-col gap-3">
                <div className="flex items-start gap-2 p-2.5 rounded-[4px] bg-rose-500/10 border border-rose-500/30 text-rose-800 dark:text-rose-200 text-[11px]">
                  <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                  <span>
                    Detectamos <strong>{conflictItems.length}</strong> tarea(s) cuya fecha inicial
                    es anterior a la fecha final de sus tareas predecesoras:
                  </span>
                </div>

                <button
                  type="button"
                  data-testid="auto-schedule-btn"
                  onClick={onResolveAllConflicts}
                  className="w-full px-3 py-2 rounded-[4px] bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition"
                >
                  <span>Reprogramar en cascada automáticamente</span>
                </button>

                <div
                  data-testid="conflict-items-list"
                  className="flex flex-col gap-2"
                >
                  {conflictItems.map((cItem) => {
                    const isFocused =
                      focusedWarningTarget?.subTab === 'conflicts' &&
                      focusedWarningTarget.entityId === cItem.id;
                    return (
                      <button
                        key={cItem.id}
                        type="button"
                        data-testid={`conflict-item-btn-${cItem.id}`}
                        data-warning-focused={isFocused ? 'true' : undefined}
                        onClick={() => onNavigateToConflictItem(cItem)}
                        className={`w-full text-left p-2.5 rounded-[4px] transition cursor-pointer flex flex-col gap-1 border ${
                          isFocused
                            ? 'bg-rose-500/15 border-rose-500 ring-2 ring-rose-500/70 text-rose-950 dark:text-white'
                            : 'bg-rose-500/5 hover:bg-rose-500/15 border-rose-500/30 text-rose-900 dark:text-rose-100'
                        }`}
                      >
                        <div className="text-[11px] font-semibold leading-snug">
                          {cItem.projectName && (
                            <span className="opacity-70 font-normal">{`${cItem.projectName} › `}</span>
                          )}
                          <span className="underline decoration-rose-500/60 underline-offset-2">
                            {cItem.name}
                          </span>
                        </div>
                        {cItem.conflictMessage && (
                          <div className="text-[10px] text-rose-700 dark:text-rose-300 leading-relaxed">
                            {cItem.conflictMessage}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )
          ) : duplicateAlerts.length === 0 ? (
            <div
              data-testid="duplicates-empty-state"
              className="rounded-[4px] border border-dashed border-[#D4D4CE] dark:border-zinc-700 bg-[#FAFAF8] dark:bg-zinc-900/40 p-5 text-center text-xs text-[#6B6B66] dark:text-zinc-400 my-auto space-y-3"
            >
              <p>Sin posibles duplicados pendientes.</p>
              {onRescanDuplicates && (
                <button
                  type="button"
                  data-testid="rescan-duplicates-btn"
                  onClick={onRescanDuplicates}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-950/70 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer transition"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Re-escanear</span>
                </button>
              )}
            </div>
          ) : (
            <div data-testid="duplicates-panel" className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2 p-2.5 rounded-[4px] bg-[#F4F4F1] dark:bg-zinc-800/70 border border-indigo-500/25 text-[#0C0C09] dark:text-zinc-200 text-[11px]">
                <div className="flex items-start gap-2 min-w-0">
                  <Copy className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                  <span>
                    Detectamos <strong>{duplicateAlerts.length}</strong> posible(s) duplicado(s).
                    Puedes descartarlos para no volver a verlos.
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {onRescanDuplicates && (
                    <button
                      type="button"
                      data-testid="rescan-duplicates-btn"
                      onClick={onRescanDuplicates}
                      title="Volver a escanear todo el plan y sustituir la lista actual"
                      className="px-2 py-1 rounded-[3px] border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-950/70 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 inline-flex items-center gap-1 cursor-pointer transition"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Re-escanear</span>
                    </button>
                  )}
                  {duplicateAlerts.length > 1 && onDismissAllDuplicates && (
                    <button
                      type="button"
                      data-testid="dismiss-all-duplicates-btn"
                      onClick={onDismissAllDuplicates}
                      className="px-2 py-1 rounded-[3px] border border-[#D4D4CE] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-black/5 dark:hover:bg-white/10 text-[10px] font-semibold shrink-0 cursor-pointer transition"
                    >
                      Descartar todos
                    </button>
                  )}
                </div>
              </div>

              <div data-testid="duplicate-alerts-list" className="flex flex-col gap-2">
                {duplicateAlerts.map((alert) => {
                  const isFocused =
                    focusedWarningTarget?.subTab === 'duplicates' &&
                    (alert.sourceId === focusedWarningTarget.entityId ||
                      alert.targetId === focusedWarningTarget.entityId);
                  const isEntityLocked = (entityId: string): boolean => {
                    if (alert.kind === 'project') {
                      return Boolean(projects.find((p) => p.id === entityId)?.locked);
                    }
                    const item = items.find((it) => it.id === entityId);
                    return Boolean(
                      item?.projectId && projects.find((p) => p.id === item.projectId)?.locked
                    );
                  };
                  const canDeletePair = alert.kind === 'task' || Boolean(onDeleteProject);
                  const pairSides = [
                    {
                      role: 'source' as const,
                      id: alert.sourceId,
                      name: alert.sourceName,
                      locked: isEntityLocked(alert.sourceId),
                    },
                    {
                      role: 'target' as const,
                      id: alert.targetId,
                      name: alert.targetName,
                      locked: isEntityLocked(alert.targetId),
                    },
                  ];
                  return (
                    <div
                      key={alert.pairKey}
                      data-testid={`duplicate-alert-card-${alert.pairKey}`}
                      data-warning-focused={isFocused ? 'true' : undefined}
                      className={`p-2.5 rounded-[4px] text-[#0C0C09] dark:text-zinc-100 flex flex-col gap-1.5 border transition ${
                        isFocused
                          ? 'bg-indigo-50/70 dark:bg-indigo-950/35 border-indigo-500 ring-2 ring-indigo-500/60'
                          : 'bg-[#FAFAF8] dark:bg-zinc-900/60 border-[#E2E2DC] dark:border-zinc-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="px-1.5 py-0.2 rounded bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-mono text-[9.5px] font-bold uppercase shrink-0">
                              {alert.kind === 'project' ? 'Proyecto' : 'Tarea'}
                            </span>
                            <button
                              type="button"
                              data-testid={`duplicate-source-btn-${alert.sourceId}`}
                              onClick={() =>
                                onNavigateToDuplicateEntity?.(
                                  alert.kind,
                                  alert.sourceId,
                                  alert.projectId
                                )
                              }
                              className="font-semibold text-left hover:underline underline-offset-2 cursor-pointer truncate max-w-full"
                              title={`Ir a ${alert.sourceName}`}
                            >
                              «{alert.sourceName}»
                            </button>
                            {alert.sourceSubtitle && (
                              <span className="px-1 py-0 rounded bg-black/5 dark:bg-white/10 font-mono text-[9.5px] text-[#6B6B66] dark:text-zinc-400">
                                {alert.sourceSubtitle}
                              </span>
                            )}
                          </div>

                          <div className="text-[11px] text-[#6B6B66] dark:text-zinc-400 flex items-center gap-1 flex-wrap">
                            <span>Posible duplicado de:</span>
                            <button
                              type="button"
                              data-testid={`duplicate-target-btn-${alert.targetId}`}
                              onClick={() =>
                                onNavigateToDuplicateEntity?.(
                                  alert.kind,
                                  alert.targetId,
                                  alert.projectId
                                )
                              }
                              className="font-semibold text-indigo-700 dark:text-indigo-300 hover:underline underline-offset-2 cursor-pointer"
                              title={`Ir a ${alert.targetName}`}
                            >
                              «{alert.targetName}»
                            </button>
                            {alert.targetSubtitle && (
                              <span className="px-1 py-0 rounded bg-black/5 dark:bg-white/10 font-mono text-[9.5px]">
                                {alert.targetSubtitle}
                              </span>
                            )}
                          </div>

                          <div className="text-[10px] font-mono text-[#6B6B66] dark:text-zinc-400">
                            {Math.round(alert.score * 100)}% · {alert.matchedWords.join(', ')}
                          </div>
                        </div>

                        {onDismissDuplicate && (
                          <button
                            type="button"
                            data-testid={`dismiss-duplicate-btn-${alert.pairKey}`}
                            onClick={() => onDismissDuplicate(alert.pairKey)}
                            title="Descartar y no volver a mostrar"
                            aria-label="Descartar aviso de duplicado"
                            className="px-2 py-1 rounded-[3px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-black/5 dark:hover:bg-white/10 text-[10px] font-medium text-[#6B6B66] dark:text-zinc-300 hover:text-[#0C0C09] dark:hover:text-white flex items-center gap-1 shrink-0 cursor-pointer transition"
                          >
                            <X className="w-3 h-3" />
                            <span>Descartar</span>
                          </button>
                        )}
                      </div>

                      {canDeletePair && (
                        <div className="grid grid-cols-2 gap-1.5 pt-1.5 border-t border-[#E2E2DC]/80 dark:border-zinc-700/70">
                          {pairSides.map((side) => (
                            <button
                              key={side.role}
                              type="button"
                              data-testid={`delete-duplicate-${side.role}-${alert.pairKey}`}
                              disabled={side.locked}
                              onClick={() =>
                                alert.kind === 'project'
                                  ? onDeleteProject?.(side.id)
                                  : onDeleteTask(side.id)
                              }
                              title={
                                side.locked
                                  ? `«${side.name}» está bloqueado`
                                  : `Eliminar «${side.name}»`
                              }
                              className="px-2 py-1 rounded-[3px] border border-rose-200 dark:border-rose-900/80 bg-white dark:bg-zinc-900 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-[10px] font-medium text-rose-600 dark:text-rose-400 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 min-w-0 cursor-pointer transition"
                            >
                              <Trash2 className="w-3 h-3 shrink-0" />
                              <span className="truncate">Borrar «{side.name}»</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : effectiveTab === 'changes' ? (
        <div
          data-testid="sidebar-changes-content"
          className="flex-1 overflow-y-auto p-3.5 text-xs flex flex-col gap-3"
        >
          {!selectedEntity ? (
            groupedHistory.length === 0 ? (
              <div
                data-testid="sidebar-changes-all-empty"
                className="my-auto text-center py-10 px-4 text-[#6B6B66] dark:text-zinc-400 space-y-2"
              >
                <History className="w-7 h-7 mx-auto opacity-35" />
                <p className="font-semibold text-[#0C0C09] dark:text-zinc-200">
                  Sin cambios registrados
                </p>
                <p className="text-[11px] leading-relaxed">
                  Todavía no constan modificaciones en el historial actual. Selecciona un elemento si quieres filtrar solo sus cambios.
                </p>
              </div>
            ) : (
              <div data-testid="sidebar-changes-all" className="space-y-3">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E2E2DC] dark:border-zinc-800">
                  <div className="min-w-0">
                    <span className="text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400 block">
                      Todos los cambios
                    </span>
                    <span className="text-[11px] text-[#6B6B66] dark:text-zinc-400 block">
                      Historial agrupado por release y proyecto
                    </span>
                  </div>
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 shrink-0">
                    {`${totalHistoryChangesCount} ${totalHistoryChangesCount === 1 ? 'cambio' : 'cambios'}`}
                  </span>
                </div>

                {groupedHistory.map((rNode) => (
                  <div
                    key={rNode.releaseId}
                    data-testid={`sidebar-changes-all-release-${rNode.releaseId}`}
                    className="space-y-2"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (rNode.releaseId !== '__unassigned__') {
                          onSelectEntity({ type: 'release', id: rNode.releaseId, name: rNode.releaseName });
                        }
                      }}
                      title={rNode.releaseId !== '__unassigned__' ? 'Seleccionar release en la tabla' : undefined}
                      className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded-[4px] bg-[#EFEFEB] dark:bg-zinc-900 border border-[#E2E2DC] dark:border-zinc-800 ${
                        rNode.releaseId !== '__unassigned__'
                          ? 'hover:border-indigo-300 dark:hover:border-indigo-700 cursor-pointer'
                          : 'cursor-default'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 text-[11px] font-bold text-[#0C0C09] dark:text-zinc-100 truncate">
                        <Rocket className="w-3 h-3 text-amber-500 shrink-0" />
                        <span className="truncate">
                          {rNode.releaseCode === rNode.releaseName
                            ? rNode.releaseName
                            : `${rNode.releaseCode} · ${rNode.releaseName}`}
                        </span>
                      </span>
                      <span className="font-mono text-[10px] font-bold text-indigo-700 dark:text-indigo-300 shrink-0">
                        {rNode.totalEventsCount}
                      </span>
                    </button>

                    {rNode.projects.map((pNode) => (
                      <div
                        key={pNode.projectId}
                        data-testid={`sidebar-changes-all-project-${pNode.projectId}`}
                        className="rounded-[4px] border border-[#E2E2DC] dark:border-zinc-800 overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            onSelectEntity({ type: 'project', id: pNode.projectId, name: pNode.projectName })
                          }
                          title="Seleccionar proyecto en la tabla"
                          className="w-full px-2.5 py-1.5 bg-[#F4F4F1] dark:bg-zinc-800/70 hover:bg-indigo-50/70 dark:hover:bg-indigo-950/30 border-b border-[#E2E2DC] dark:border-zinc-800 flex items-center justify-between gap-2 cursor-pointer transition text-left"
                        >
                          <span className="text-[11px] font-bold text-[#0C0C09] dark:text-zinc-100 truncate">
                            {pNode.projectName}
                          </span>
                          <span className="font-mono text-[10px] text-[#6B6B66] dark:text-zinc-400 shrink-0">
                            {pNode.totalEventsCount}
                          </span>
                        </button>
                        <div className="p-2 space-y-2">
                          {pNode.projectChanges &&
                            renderSidebarEntityChangesCard(
                              pNode.projectChanges,
                              `all-proj-own:${rNode.releaseId}:${pNode.projectId}`,
                              false
                            )}
                          {pNode.itemChanges.map((itemSummary) =>
                            renderSidebarEntityChangesCard(
                              itemSummary,
                              `all-proj-child:${rNode.releaseId}:${pNode.projectId}:${itemSummary.id}`,
                              false
                            )
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )
          ) : selectedEntityChanges.count === 0 ? (
            <div className="space-y-2">
              <div className="p-2.5 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-800 bg-[#FAFAF8] dark:bg-zinc-950/60">
                <span className="text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400">
                  {selectedEntity.type === 'release'
                    ? 'Release seleccionada'
                    : selectedEntity.type === 'project'
                    ? 'Proyecto seleccionado'
                    : 'Elemento seleccionado'}
                </span>
                <div className="text-xs font-bold text-[#0C0C09] dark:text-zinc-100 mt-0.5 truncate">
                  {selectedEntity.name}
                </div>
              </div>
              <div className="text-center py-8 px-4 text-[#6B6B66] dark:text-zinc-400 space-y-1.5">
                <History className="w-6 h-6 mx-auto opacity-35" />
                <p className="font-semibold text-[#0C0C09] dark:text-zinc-200">
                  Sin cambios registrados
                </p>
                <p className="text-[11px] leading-relaxed">
                  Todavía no constan modificaciones para este elemento en el historial actual.
                </p>
              </div>
            </div>
          ) : selectedEntity.type === 'task' && selectedEntityChanges.taskSummary ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E2E2DC] dark:border-zinc-800">
                <span className="text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400">
                  Cambios del elemento
                </span>
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                  {selectedEntityChanges.count}{' '}
                  {selectedEntityChanges.count === 1 ? 'cambio' : 'cambios'}
                </span>
              </div>
              {renderSidebarEntityChangesCard(
                selectedEntityChanges.taskSummary,
                `task:${selectedEntityChanges.taskSummary.id}`,
                true
              )}
            </div>
          ) : selectedEntity.type === 'project' && selectedEntityChanges.projectNode ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E2E2DC] dark:border-zinc-800">
                <div className="min-w-0">
                  <span className="text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400 block">
                    Cambios del proyecto y sus tareas
                  </span>
                  <span className="text-xs font-bold text-[#0C0C09] dark:text-zinc-100 truncate block">
                    {selectedEntityChanges.projectNode.projectName}
                  </span>
                </div>
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 shrink-0">
                  {selectedEntityChanges.projectNode.totalEventsCount}
                </span>
              </div>
              {selectedEntityChanges.projectNode.projectChanges &&
                renderSidebarEntityChangesCard(
                  selectedEntityChanges.projectNode.projectChanges,
                  `proj-own:${selectedEntityChanges.projectNode.projectId}`,
                  true
                )}
              {selectedEntityChanges.projectNode.itemChanges.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400">
                    Tareas e hitos modificados ({selectedEntityChanges.projectNode.itemChanges.length})
                  </div>
                  {selectedEntityChanges.projectNode.itemChanges.map((itemSummary) =>
                    renderSidebarEntityChangesCard(
                      itemSummary,
                      `proj-child:${selectedEntityChanges.projectNode!.projectId}:${itemSummary.id}`,
                      false
                    )
                  )}
                </div>
              )}
            </div>
          ) : selectedEntity.type === 'release' && selectedEntityChanges.releaseNode ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E2E2DC] dark:border-zinc-800">
                <div className="min-w-0">
                  <span className="text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400 block">
                    Cambios de la release
                  </span>
                  <span className="text-xs font-bold text-[#0C0C09] dark:text-zinc-100 truncate block">
                    {selectedEntityChanges.releaseNode.releaseCode} ·{' '}
                    {selectedEntityChanges.releaseNode.releaseName}
                  </span>
                </div>
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 shrink-0">
                  {selectedEntityChanges.releaseNode.totalEventsCount}
                </span>
              </div>
              {selectedEntityChanges.releaseNode.projects.map((pNode) => (
                <div
                  key={pNode.projectId}
                  data-testid={`sidebar-changes-release-project-${pNode.projectId}`}
                  className="rounded-[4px] border border-[#E2E2DC] dark:border-zinc-800 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() =>
                      onSelectEntity({ type: 'project', id: pNode.projectId, name: pNode.projectName })
                    }
                    title="Seleccionar proyecto en la tabla"
                    className="w-full px-2.5 py-1.5 bg-[#F4F4F1] dark:bg-zinc-800/70 hover:bg-indigo-50/70 dark:hover:bg-indigo-950/30 border-b border-[#E2E2DC] dark:border-zinc-800 flex items-center justify-between gap-2 cursor-pointer transition text-left"
                  >
                    <span className="text-[11px] font-bold text-[#0C0C09] dark:text-zinc-100 truncate">
                      {pNode.projectName}
                    </span>
                    <span className="font-mono text-[10px] text-[#6B6B66] dark:text-zinc-400 shrink-0">
                      {pNode.totalEventsCount}
                    </span>
                  </button>
                  <div className="p-2 space-y-2">
                    {pNode.projectChanges &&
                      renderSidebarEntityChangesCard(
                        pNode.projectChanges,
                        `rel-proj-own:${pNode.projectId}`,
                        false
                      )}
                    {pNode.itemChanges.map((itemSummary) =>
                      renderSidebarEntityChangesCard(
                        itemSummary,
                        `rel-proj-child:${pNode.projectId}:${itemSummary.id}`,
                        false
                      )
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : effectiveTab === 'commits' ? (
        <div className="flex-1 min-h-0 flex flex-col">
          <CommitHistorySidebar
            embedded
            commits={commits}
            pendingChanges={pendingChanges}
            activeBaselineCommitId={activeBaselineCommitId}
            onToggleBaselineCommit={onToggleBaselineCommit}
            comparedCommitIds={comparedCommitIds}
            onToggleCompareCommit={onToggleCompareCommit}
            onClearCompareCommits={onClearCompareCommits}
            releases={releases}
            onCreateCommit={onCreateCommit}
            onRestoreCommit={onRestoreCommit}
            onSelectEntity={onSelectEntity}
            onClose={onClose}
          />
        </div>
      ) : (
        <div
          data-testid="sidebar-details-content"
          className="flex-1 overflow-y-auto p-3.5 text-xs flex flex-col gap-3"
        >
          {!selectedTask && !selectedProject && !selectedRelease && (
            <div
              data-testid="sidebar-details-empty"
              className="rounded-[4px] border border-dashed border-[#E2E2DC] dark:border-zinc-800 p-5 text-center text-xs text-[#6B6B66] dark:text-zinc-400 my-auto"
            >
              <Info className="w-6 h-6 mx-auto mb-2 opacity-50" />
              Haz clic sobre una <strong>tarea</strong>, <strong>hito</strong>,{' '}
              <strong>proyecto</strong> o <strong>release</strong> en el cronograma para ver y editar sus detalles aquí.
            </div>
          )}

          {/* TASK / MILESTONE DETAILS + UNIFIED INLINE EDITOR */}
          {selectedTask && (() => {
            const itemProj = projects.find((p) => p.id === selectedTask.projectId);
            const effPlatform = normalizePlatform(selectedTask.platform || itemProj?.platform);
            const isTaskFocused =
              isFocusMode && focusEntity?.type === 'task' && focusEntity.id === selectedTask.id;
            const isLocked = Boolean(itemProj?.locked);

            const applyTaskUpdate = (patch: Partial<GanttItem>, cascade = false) => {
              onUpdateItem(
                {
                  ...selectedTask,
                  ...patch,
                },
                cascade
              );
            };

            return (
              <div
                data-testid={`sidebar-task-details-${selectedTask.id}`}
                className="flex flex-col gap-3"
              >
                <div className="flex items-start justify-between gap-2 pb-2 border-b border-[#E2E2DC] dark:border-zinc-800">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-[2px] bg-[#F4F4F1] dark:bg-zinc-800 text-[#0C0C09] dark:text-zinc-200 border border-[#E2E2DC] dark:border-zinc-700"
                        title="Identificador único y fijo de este elemento en el proyecto"
                      >
                        {resolveEntityTicketCode(selectedTask) ||
                          selectedTask.displayId ||
                          (itemProj?.projectIndex
                            ? `P${itemProj.projectIndex}-T${selectedTask.taskIndex || selectedTask.wbs}`
                            : `T${selectedTask.taskIndex || selectedTask.wbs}`)}
                      </span>
                      <span
                        className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400"
                        title={taskType === 'milestone' ? 'Hito: punto de control de duración 0 días' : 'Tarea planificada con fecha de inicio y fin'}
                      >
                        {taskType === 'milestone' ? 'Hito' : 'Tarea'}
                      </span>
                      {effPlatform && (
                        <span
                          className="text-[10px] font-semibold px-1.5 py-0.5 rounded-[2px] border border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                          title={`Plataforma efectiva (propia o heredada del proyecto): ${effPlatform}`}
                        >
                          {effPlatform}
                        </span>
                      )}
                      {(selectedTask.alertLevel ?? 0) > 0 && (() => {
                        const lvl = selectedTask.alertLevel ?? 0;
                        return (
                          <span
                            data-testid={`sidebar-task-alert-badge-${selectedTask.id}`}
                            title={`Nivel de alerta ${lvl} (${lvl === 1 ? 'Baja' : lvl === 2 ? 'Media' : 'Alta'})`}
                            className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-[2px] border ${
                              lvl === 1
                                ? 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                                : lvl === 2
                                ? 'bg-orange-50 text-orange-800 border-orange-300 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800'
                                : 'bg-rose-50 text-rose-800 border-rose-300 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
                            }`}
                          >
                            Nivel {lvl}
                          </span>
                        );
                      })()}
                      {isLocked && (
                        <span
                          className="px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 text-[9px] font-mono font-bold"
                          title="El proyecto padre está bloqueado para evitar cambios accidentales"
                        >
                          Bloqueado
                        </span>
                      )}
                    </div>
                    {selectedTask.createdAt && formatCreatedAtDisplay(selectedTask.createdAt) && (
                      <div
                        data-testid="sidebar-task-created-at"
                        className="mt-1 text-[10px] font-mono text-[#6B6B66] dark:text-zinc-400"
                        title={`Fecha de creación registrada: ${selectedTask.createdAt}`}
                      >
                        {taskType === 'milestone' ? 'Creado:' : 'Creada:'}{' '}
                        {formatCreatedAtDisplay(selectedTask.createdAt)}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    data-testid="sidebar-header-delete-task-btn"
                    disabled={isLocked}
                    onClick={() => onDeleteTask(selectedTask.id)}
                    title={
                      isLocked
                        ? 'Proyecto bloqueado: desbloquéalo para eliminar'
                        : `Eliminar ${taskType === 'milestone' ? 'hito' : 'tarea'}`
                    }
                    className="px-2 py-0.5 rounded-[3px] border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 disabled:opacity-40 disabled:cursor-not-allowed text-[11px] font-medium flex items-center gap-1 shrink-0 cursor-pointer transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Eliminar</span>
                  </button>
                </div>

                {selectedTask.hasConflict && (
                  <div
                    data-testid={`panel-conflict-alert-${selectedTask.id}`}
                    className="flex items-start gap-2 p-2 rounded-[4px] bg-rose-500/10 border border-rose-500/30 text-rose-800 dark:text-rose-200 text-[11px]"
                  >
                    <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold block">Conflicto de dependencia</span>
                      <span>
                        {selectedTask.conflictMessage ||
                          'La fecha inicial es anterior a la fecha final de sus tareas predecesoras.'}
                      </span>
                    </div>
                  </div>
                )}

                {/* Name */}
                <div>
                  <label className="block text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400 mb-1">
                    Nombre
                  </label>
                  <input
                    type="text"
                    data-testid={`sidebar-edit-name-${selectedTask.id}`}
                    value={taskName}
                    onChange={(e) => setTaskName(e.target.value)}
                    onBlur={() => {
                      const trimmed = taskName.trim() || selectedTask.name;
                      setTaskName(trimmed);
                      if (trimmed !== selectedTask.name) {
                        applyTaskUpdate(
                          {
                            name: trimmed,
                            url: resolveElementUrl({ name: trimmed, url: selectedTask.url }),
                          },
                          false
                        );
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        (e.currentTarget as HTMLInputElement).blur();
                      } else if (e.key === 'Escape') {
                        setTaskName(selectedTask.name);
                        (e.currentTarget as HTMLInputElement).blur();
                      }
                    }}
                    className="w-full px-2.5 py-1.5 rounded-[4px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-[#0C0C09] dark:text-zinc-100 outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                </div>

                {/* Auto-generated URL */}
                {(() => {
                  const effectiveUrl = resolveElementUrl({ name: taskName, url: selectedTask.url });
                  if (!effectiveUrl) return null;
                  return (
                    <div data-testid={`sidebar-task-url-box-${selectedTask.id}`}>
                      <label className="block text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400 mb-1">
                        URL
                      </label>
                      <a
                        href={effectiveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid={`sidebar-task-url-link-${selectedTask.id}`}
                        className="flex items-center justify-between gap-2 w-full px-2.5 py-1.5 rounded-[4px] border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/30 text-[11px] font-mono text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100/80 dark:hover:bg-indigo-950/60 hover:underline transition"
                        title={effectiveUrl}
                      >
                        <span className="truncate">{effectiveUrl}</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      </a>
                    </div>
                  );
                })()}

                {/* Legacy Notes textarea (replaced by unified Seguimiento/Notas editor when linkedNoteBridge is active) */}
                {!linkedNoteBridge && (
                <div data-testid={`sidebar-task-notes-box-${selectedTask.id}`}>
                  <label className="block text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400 mb-1">
                    Descripción / Notas
                  </label>
                  <textarea
                    rows={3}
                    value={taskNotes}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTaskNotes(val);
                      applyTaskUpdate({ notes: val || undefined }, false);
                    }}
                    onBlur={() => {
                      const trimmed = taskNotes.trim();
                      if (trimmed !== taskNotes) {
                        setTaskNotes(trimmed);
                        applyTaskUpdate({ notes: trimmed || undefined }, false);
                      }
                    }}
                    placeholder="Añade detalles, alcance o notas..."
                    className="w-full px-2.5 py-1.5 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs resize-y min-h-[68px]"
                  />
                </div>
                )}

                {/* Tags / Etiquetas */}
                {(() => {
                  const taskLinkedNote = linkedNoteBridge
                    ? resolveLinkedNoteForEntity(
                        linkedNoteBridge.notesMap,
                        'task',
                        selectedTask.id,
                        selectedTask.linkedNoteId
                      )
                    : undefined;
                  const seenDerived = new Set<string>(
                    [
                      ...(selectedTask.type !== 'milestone' ? ['tarea'] : []),
                      ...(selectedTask.tags || []),
                    ].map((t) => t.trim().replace(/^#+/, '').toLowerCase())
                  );
                  const taskDerivedTags: Array<{
                    tag: string;
                    origin: 'structured' | 'inline';
                    autoKind?: AutoDetectedTagItem['kind'];
                  }> = [];
                  const pushDerived = (
                    raw: string,
                    origin: 'structured' | 'inline',
                    autoKind?: AutoDetectedTagItem['kind']
                  ) => {
                    const clean = String(raw || '').trim().replace(/^#+/, '');
                    if (!clean) return;
                    const key = clean.toLowerCase();
                    if (seenDerived.has(key)) return;
                    seenDerived.add(key);
                    taskDerivedTags.push({ tag: clean, origin, autoKind });
                  };
                  for (const tok of extractAutoDetectedTagsFromText(selectedTask.notes)) {
                    pushDerived(tok.tag, 'inline', tok.kind);
                  }
                  if (taskLinkedNote) {
                    for (const t of taskLinkedNote.tags || []) pushDerived(t, 'structured');
                    for (const tok of extractAutoDetectedTagsFromHtml(taskLinkedNote.contentHtml)) {
                      pushDerived(tok.tag, 'inline', tok.kind);
                    }
                  }
                  return (
                <div data-testid={`sidebar-task-tags-box-${selectedTask.id}`}>
                  <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
                    <label className="flex items-center gap-1 text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400">
                      <Tag className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                      <span>Etiquetas</span>
                    </label>
                    {selectedTask.type !== 'milestone' && (
                      <span
                        data-testid={`sidebar-task-default-tag-${selectedTask.id}`}
                        className="px-1.5 py-0.5 rounded-[3px] bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/80 text-indigo-700 dark:text-indigo-300 font-mono text-[10px] font-semibold"
                        title="Etiqueta asignada por defecto a todas las tareas"
                      >
                        #tarea
                      </span>
                    )}
                  </div>
                  <TagInput
                    tags={selectedTask.tags || []}
                    allTags={allTags}
                    excludedTags={selectedTask.type !== 'milestone' ? ['tarea'] : []}
                    onChange={(nextTags) =>
                      onUpdateItem(
                        { ...selectedTask, tags: nextTags.length > 0 ? nextTags : undefined },
                        false
                      )
                    }
                    placeholder="#urgente, #requerimiento..."
                    testIdPrefix={`sidebar-task-tags-${selectedTask.id}`}
                  />
                  {taskDerivedTags.length > 0 && (
                    <div
                      data-testid={`sidebar-task-derived-tags-${selectedTask.id}`}
                      className="flex flex-wrap items-center gap-1 mt-1.5 font-mono text-[10px]"
                    >
                      {taskDerivedTags.map((item) => {
                        const isInline = item.origin === 'inline';
                        const prefix =
                          isInline && item.autoKind === 'release'
                            ? '🚀 '
                            : isInline && item.autoKind === 'qg'
                            ? '🚩 '
                            : isInline && item.autoKind === 'date'
                            ? '📅 '
                            : '#';
                        const cls = isInline
                          ? item.autoKind === 'release'
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300/80 dark:border-emerald-700/80 text-emerald-800 dark:text-emerald-200'
                            : item.autoKind === 'qg'
                            ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300/80 dark:border-amber-700/80 text-amber-800 dark:text-amber-200'
                            : item.autoKind === 'date'
                            ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-300/80 dark:border-sky-700/80 text-sky-800 dark:text-sky-200'
                            : 'bg-violet-50 dark:bg-violet-950/50 border-violet-300/80 dark:border-violet-700/80 text-violet-800 dark:text-violet-200'
                          : 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300';
                        return (
                          <span
                            key={`${item.origin}-${item.tag.toLowerCase()}`}
                            data-sidebar-derived-tag={item.tag}
                            data-sidebar-derived-origin={item.origin}
                            title={
                              isInline
                                ? `Etiqueta autodetectada (${item.autoKind || 'hashtag'}) en la nota de Seguimiento`
                                : 'Etiqueta de la nota de Seguimiento'
                            }
                            className={`inline-flex items-center px-1.5 py-0.5 rounded-[3px] border font-semibold ${cls}`}
                          >
                            {`${prefix}${item.tag}`}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
                  );
                })()}

                {/* Type & Project */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400 mb-1">
                      Tipo
                    </label>
                    <select
                      data-testid="sidebar-task-type-select"
                      value={taskType}
                      onChange={(e) => {
                        const nt = e.target.value as TaskType;
                        setTaskType(nt);
                        if (nt === 'milestone') {
                          setTaskDuration(0);
                          setTaskEnd(taskStart);
                          setTaskIsExternal(true);
                          setTaskProjectId('');
                          setTaskReleaseId('');
                          applyTaskUpdate(
                            {
                              type: 'milestone',
                              duration: 0,
                              endDate: taskStart,
                              isExternal: true,
                              projectId: undefined,
                              releaseId: undefined,
                            },
                            autoCascade
                          );
                        } else {
                          const nd = Math.max(1, taskDuration || 3);
                          const nextEnd = calculateEndDateFromDuration(taskStart, nd, 'task', workCalendar);
                          const nextProjId = taskProjectId || selectedTask.projectId || projects[0]?.id || '';
                          setTaskDuration(nd);
                          setTaskEnd(nextEnd);
                          setTaskIsExternal(false);
                          if (!taskProjectId && nextProjId) {
                            setTaskProjectId(nextProjId);
                          }
                          applyTaskUpdate(
                            {
                              type: 'task',
                              duration: nd,
                              endDate: nextEnd,
                              isExternal: false,
                              projectId: nextProjId || undefined,
                            },
                            autoCascade
                          );
                        }
                      }}
                      className="w-full px-2 py-1.5 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                    >
                      <option value="task">Tarea</option>
                      <option value="milestone">Hito</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400 mb-1">
                      Proyecto
                    </label>
                    <select
                      data-testid="sidebar-task-project-select"
                      value={taskType === 'milestone' && taskIsExternal ? '' : taskProjectId}
                      disabled={taskType === 'milestone' && taskIsExternal}
                      onChange={(e) => {
                        const nextProjId = e.target.value;
                        setTaskProjectId(nextProjId);
                        applyTaskUpdate({ projectId: nextProjId || undefined }, false);
                      }}
                      className="w-full px-2 py-1.5 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs disabled:opacity-55 disabled:cursor-not-allowed"
                    >
                      {taskType === 'milestone' && taskIsExternal ? (
                        <option value="">Sin proyecto (Externo)</option>
                      ) : (
                        projects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                </div>

                {/* External Milestone Toggle (only for milestones) */}
                {taskType === 'milestone' && (
                  <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer p-2 rounded-[4px] bg-amber-500/5 dark:bg-amber-500/10 border border-amber-500/25">
                    <input
                      type="checkbox"
                      data-testid="sidebar-milestone-is-external-checkbox"
                      checked={taskIsExternal}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setTaskIsExternal(checked);
                        if (checked) {
                          setTaskProjectId('');
                          setTaskReleaseId('');
                          applyTaskUpdate(
                            { isExternal: true, projectId: undefined, releaseId: undefined },
                            false
                          );
                        } else {
                          const nextProjId = taskProjectId || selectedTask.projectId || projects[0]?.id || '';
                          if (!taskProjectId && nextProjId) {
                            setTaskProjectId(nextProjId);
                          }
                          applyTaskUpdate(
                            { isExternal: false, projectId: nextProjId || undefined },
                            false
                          );
                        }
                      }}
                      className="mt-0.5 rounded border-amber-400 text-amber-600 focus:ring-0 cursor-pointer"
                    />
                    <div className="flex flex-col">
                      <span className="font-semibold text-[#0C0C09] dark:text-zinc-200 leading-tight">
                        Hito externo (sin proyecto ni release)
                      </span>
                      <span className="text-[10.5px] text-[#6B6B66] dark:text-zinc-400 mt-0.5 leading-snug">
                        Independiente de proyectos y no sujeto a los plazos de ninguna release.
                      </span>
                    </div>
                  </label>
                )}

                {/* Team & Color */}
                <div>
                  <label className="block text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400 mb-1">
                    Equipo / Responsable
                  </label>
                  <input
                    type="text"
                    list="sidebar-existing-teams"
                    value={taskAssignee}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTaskAssignee(val);
                      const match = existingTeams.find(
                        (t) => t.name.toLowerCase() === val.trim().toLowerCase()
                      );
                      let nextColor = taskColor;
                      if (match && taskType === 'task') {
                        nextColor = match.color;
                        setTaskColor(nextColor);
                      } else if (taskType === 'task') {
                        nextColor = getTeamColor(val);
                        setTaskColor(nextColor);
                      }
                      applyTaskUpdate(
                        {
                          assignee: val || undefined,
                          ...(taskType === 'task' ? { color: nextColor, customColor: false } : {}),
                        },
                        false
                      );
                    }}
                    onBlur={() => {
                      const trimmed = taskAssignee.trim();
                      if (trimmed !== taskAssignee) {
                        setTaskAssignee(trimmed);
                        applyTaskUpdate({ assignee: trimmed || undefined }, false);
                      }
                    }}
                    placeholder="Ej. Frontend, DIGI..."
                    className="w-full px-2.5 py-1.5 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                  />
                  <datalist id="sidebar-existing-teams">
                    {existingTeams.map((t) => (
                      <option key={t.name} value={t.name} />
                    ))}
                  </datalist>
                  <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                    {COLOR_SWATCHES.map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        onClick={() => {
                          setTaskColor(c.value);
                          applyTaskUpdate({ color: c.value, customColor: true }, false);
                        }}
                        className={`w-4 h-4 rounded-full ${c.bg} transition cursor-pointer ${
                          taskColor === c.value ? 'ring-2 ring-offset-1 ring-[#0C0C09] scale-110' : 'opacity-70 hover:opacity-100'
                        }`}
                        title={c.value}
                      />
                    ))}
                  </div>
                </div>

                {/* Platform, Release & Alert Level */}
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400 mb-1">
                      Plataforma
                    </label>
                    <select
                      value={taskPlatform}
                      onChange={(e) => {
                        const nextPlat = e.target.value as ProjectPlatform | '';
                        setTaskPlatform(nextPlat);
                        applyTaskUpdate({ platform: nextPlat || undefined }, false);
                      }}
                      className="w-full px-2 py-1.5 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                    >
                      <option value="">Heredar</option>
                      <option value="iOS/Android">iOS/Android</option>
                      <option value="iOS">iOS</option>
                      <option value="Android">Android</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400 mb-1">
                      Release
                    </label>
                    <select
                      value={taskType === 'milestone' && taskIsExternal ? '' : taskReleaseId}
                      disabled={taskType === 'milestone' && taskIsExternal}
                      onChange={(e) => {
                        const nextRelId = e.target.value;
                        setTaskReleaseId(nextRelId);
                        applyTaskUpdate({ releaseId: nextRelId || undefined }, false);
                      }}
                      className="w-full px-2 py-1.5 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs disabled:opacity-55 disabled:cursor-not-allowed"
                    >
                      <option value="">
                        {taskType === 'milestone' && taskIsExternal ? 'Sin release (Externo)' : 'Heredar'}
                      </option>
                      {releases.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.code}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400 mb-1">
                      Nivel Alerta
                    </label>
                    <select
                      data-testid="sidebar-task-alert-select"
                      value={taskAlertLevel}
                      disabled={isLocked}
                      onChange={(e) => {
                        const nextAlert = Number(e.target.value) as ProjectAlertLevel;
                        setTaskAlertLevel(nextAlert);
                        onUpdateItem({ ...selectedTask, alertLevel: nextAlert }, false);
                      }}
                      className="w-full px-2 py-1.5 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs disabled:opacity-50"
                    >
                      <option value={0}>0 — Normal</option>
                      <option value={1}>1 — Baja</option>
                      <option value={2}>2 — Media</option>
                      <option value={3}>3 — Alta</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400 mb-1">
                      Actualizado
                    </label>
                    <button
                      type="button"
                      data-testid="sidebar-task-updated-toggle"
                      data-updated-flag={selectedTask.updated ? 'true' : 'false'}
                      aria-pressed={Boolean(selectedTask.updated)}
                      onClick={() =>
                        onUpdateItem({ ...selectedTask, updated: !selectedTask.updated }, false)
                      }
                      className={`w-full inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-[4px] border text-xs font-mono font-bold transition cursor-pointer ${
                        selectedTask.updated
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                          : 'bg-white dark:bg-zinc-900 border-[#E2E2DC] dark:border-zinc-700 text-[#6B6B66] dark:text-zinc-400 hover:border-emerald-400'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      {selectedTask.updated ? 'Sí' : 'No'}
                    </button>
                  </div>
                </div>

                {/* Expandable: Fechas y progreso */}
                <div
                  data-testid="sidebar-task-dates-section"
                  className="rounded-[5px] border border-[#E2E2DC] dark:border-zinc-800 bg-[#FAFAF8] dark:bg-zinc-900/40 overflow-hidden"
                >
                  <button
                    type="button"
                    data-testid="sidebar-task-dates-toggle"
                    data-expanded={datesSectionExpanded ? 'true' : 'false'}
                    onClick={() => setDatesSectionExpanded((prev) => !prev)}
                    className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-[#EFEFEB] dark:hover:bg-zinc-800/70 transition cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase font-bold text-[#0C0C09] dark:text-zinc-200 shrink-0">
                      <ChevronRight
                        className={`w-3.5 h-3.5 text-[#6B6B66] transition-transform duration-[120ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          datesSectionExpanded ? 'rotate-90 text-indigo-600' : 'rotate-0'
                        }`}
                      />
                      <span>Fechas y progreso</span>
                    </span>
                    <span className="font-mono text-[10px] text-[#6B6B66] dark:text-zinc-400 truncate">
                      {`${taskStart.slice(5)} → ${(taskType === 'milestone' ? taskStart : taskEnd).slice(5)} · ${
                        taskType === 'milestone' ? 'Hito' : `${taskDuration}d`
                      } · ${taskProgress}%`}
                    </span>
                  </button>
                  <div
                    className={`grid transition-[grid-template-rows,opacity] duration-[120ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      datesSectionExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div className="p-2.5 space-y-2.5 border-t border-[#E2E2DC] dark:border-zinc-800 bg-white dark:bg-zinc-950/40">
                {/* Dates, Duration, Progress & Slack */}
                <div className="grid grid-cols-2 gap-2 p-2.5 rounded-[4px] bg-[#FAFAF8] dark:bg-zinc-900/40 border border-[#E2E2DC] dark:border-zinc-800 text-[11px]">
                  <div>
                    <span className="text-[#6B6B66] dark:text-zinc-400 block mb-0.5">Inicio:</span>
                    <input
                      type="date"
                      value={taskStart}
                      onChange={(e) => {
                        const ns = e.target.value;
                        if (!ns) return;
                        const ne =
                          taskType === 'milestone'
                            ? ns
                            : calculateEndDateFromDuration(ns, taskDuration, 'task', workCalendar);
                        setTaskStart(ns);
                        setTaskEnd(ne);
                        applyTaskUpdate({ startDate: ns, endDate: ne }, autoCascade);
                      }}
                      className="w-full px-1.5 py-1 rounded border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono text-[11px]"
                    />
                  </div>
                  <div>
                    <span className="text-[#6B6B66] dark:text-zinc-400 block mb-0.5">Fin:</span>
                    <input
                      type="date"
                      value={taskType === 'milestone' ? taskStart : taskEnd}
                      disabled={taskType === 'milestone'}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (!raw) return;
                        const ne = raw < taskStart ? taskStart : raw;
                        const nd = calculateDurationFromDates(taskStart, ne, 'task', workCalendar);
                        setTaskEnd(ne);
                        setTaskDuration(nd);
                        applyTaskUpdate({ endDate: ne, duration: nd }, autoCascade);
                      }}
                      className="w-full px-1.5 py-1 rounded border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono text-[11px] disabled:opacity-50"
                    />
                  </div>
                  <div>
                    <span className="text-[#6B6B66] dark:text-zinc-400 block mb-0.5">Duración (d):</span>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      disabled={taskType === 'milestone'}
                      value={taskType === 'milestone' ? 0 : taskDuration}
                      onChange={(e) => {
                        const nd = Math.max(1, Number(e.target.value) || 1);
                        const ne = calculateEndDateFromDuration(taskStart, nd, 'task', workCalendar);
                        setTaskDuration(nd);
                        setTaskEnd(ne);
                        applyTaskUpdate({ duration: nd, endDate: ne }, autoCascade);
                      }}
                      className="w-full px-1.5 py-1 rounded border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono text-[11px] disabled:opacity-50"
                    />
                  </div>
                  <div>
                    <span className="text-[#6B6B66] dark:text-zinc-400 block mb-0.5">Progreso (%):</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={5}
                      value={taskProgress}
                      onChange={(e) => {
                        const np = Math.min(100, Math.max(0, Number(e.target.value) || 0));
                        setTaskProgress(np);
                        applyTaskUpdate({ progress: np }, false);
                      }}
                      className="w-full px-1.5 py-1 rounded border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono text-[11px]"
                    />
                  </div>
                  <div
                    className="col-span-2 pt-1.5 border-t border-[#E2E2DC] dark:border-zinc-800 flex items-center justify-between"
                    title="Días de margen disponible antes de afectar la fecha de inicio de la tarea sucesora directa (si es 0d, está en ruta crítica)"
                  >
                    <span className="text-[#6B6B66] dark:text-zinc-400">Holgura Libre (FS):</span>
                    <span
                      data-testid={`panel-free-slack-${selectedTask.id}`}
                      className={`font-mono font-bold ${
                        selectedTask.freeSlack < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : selectedTask.freeSlack === 0
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {selectedTask.freeSlack > 0 ? `+${selectedTask.freeSlack}d` : `${selectedTask.freeSlack}d`}
                      {selectedTask.freeSlack === 0 && ' (Crítica)'}
                    </span>
                  </div>
                </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Expandable: Predecessor & Successor Tasks */}
                <div
                  data-testid="sidebar-task-deps-section"
                  className="rounded-[5px] border border-[#E2E2DC] dark:border-zinc-800 bg-[#FAFAF8] dark:bg-zinc-900/40 overflow-hidden text-[11px]"
                >
                  <button
                    type="button"
                    data-testid="sidebar-task-deps-toggle"
                    data-expanded={depsSectionExpanded ? 'true' : 'false'}
                    onClick={() => setDepsSectionExpanded((prev) => !prev)}
                    className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-[#EFEFEB] dark:hover:bg-zinc-800/70 transition cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase font-bold text-[#0C0C09] dark:text-zinc-200 shrink-0">
                      <ChevronRight
                        className={`w-3.5 h-3.5 text-[#6B6B66] transition-transform duration-[120ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          depsSectionExpanded ? 'rotate-90 text-indigo-600' : 'rotate-0'
                        }`}
                      />
                      <span>Predecesoras y siguientes</span>
                    </span>
                    <span className="font-mono text-[10px] text-[#6B6B66] dark:text-zinc-400 shrink-0">
                      {`${taskDeps.length} pred · ${selectedTask.successorIds?.length || 0} sig`}
                    </span>
                  </button>
                  <div
                    className={`grid transition-[grid-template-rows,opacity] duration-[120ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      depsSectionExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div className="flex flex-col gap-1.5 p-2.5 border-t border-[#E2E2DC] dark:border-zinc-800 bg-white dark:bg-zinc-950/40">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-[#6B6B66] dark:text-zinc-400 font-bold">
                    Predecesoras ({taskDeps.length})
                  </span>
                  <div className="max-h-24 overflow-y-auto space-y-1">
                    {items
                      .filter(
                        (cand) =>
                          cand.id !== selectedTask.id &&
                          !wouldCreateCycle(items, cand.id, selectedTask.id)
                      )
                      .map((cand) => {
                        const checked = taskDeps.includes(cand.id);
                        return (
                          <label key={cand.id} className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                const nextDeps = taskDeps.includes(cand.id)
                                  ? taskDeps.filter((id) => id !== cand.id)
                                  : [...taskDeps, cand.id];
                                setTaskDeps(nextDeps);
                                applyTaskUpdate({ dependencies: nextDeps }, autoCascade);
                              }}
                              className="rounded-[2px]"
                            />
                            <span className="truncate">
                              #{cand.wbsCode || cand.wbs} {cand.name}
                            </span>
                          </label>
                        );
                      })}
                  </div>

                  <span className="text-[10px] font-mono uppercase tracking-wider text-[#6B6B66] dark:text-zinc-400 font-bold pt-1.5 border-t border-[#E2E2DC] dark:border-zinc-800">
                    Tareas Siguientes ({selectedTask.successorIds?.length || 0})
                  </span>
                  {selectedTask.successorIds && selectedTask.successorIds.length > 0 ? (
                    <div className="flex flex-col gap-1">
                      {selectedTask.successorIds.map((succId) => {
                        const succ = items.find((i) => i.id === succId);
                        if (!succ) return null;
                        const isDriving = succId === selectedTask.drivingSuccessorId;
                        return (
                          <button
                            key={succId}
                            type="button"
                            data-testid={`panel-successor-item-${succId}`}
                            onClick={() =>
                              onSelectEntity({ type: 'task', id: succ.id, name: succ.name })
                            }
                            className={`flex items-center justify-between gap-2 px-2 py-1 rounded text-left border transition cursor-pointer ${
                              isDriving
                                ? 'bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200 font-semibold'
                                : 'bg-white dark:bg-zinc-950 border-[#E2E2DC] dark:border-zinc-800 hover:border-indigo-400'
                            }`}
                          >
                            <span className="truncate">
                              #{succ.wbsCode || succ.wbs} {succ.name}
                            </span>
                            {isDriving && (
                              <span className="text-[9px] font-mono px-1 rounded bg-amber-500/20 text-amber-800 dark:text-amber-300 shrink-0">
                                Límite
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <span className="text-[#6B6B66] dark:text-zinc-500 italic">
                      Sin tareas siguientes directas.
                    </span>
                  )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Status Comments / Seguimiento (hidden when Detalle already displays it full-width) */}
                {!hideDuplicateSeguimientoEditor && (
                <div
                  data-testid={`sidebar-task-comments-${selectedTask.id}`}
                  className="pt-2 border-t border-[#E2E2DC] dark:border-zinc-800 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400">
                      <MessageSquare className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                      <span>
                        {(() => {
                          const linked = linkedNoteBridge
                            ? resolveLinkedNoteForEntity(
                                linkedNoteBridge.notesMap,
                                'task',
                                selectedTask.id,
                                selectedTask.linkedNoteId
                              )
                            : undefined;
                          const hasNote = Boolean(
                            linked && extractPlainTextFromNoteHtml(linked.contentHtml)
                          );
                          const count = hasNote ? 1 : selectedTask.statusComments?.length ?? 0;
                          return `Seguimiento (${count})`;
                        })()}
                      </span>
                    </span>
                  </div>
                  {linkedNoteBridge ? (
                    <LinkedNoteSeguimientoEditor
                      entityType="task"
                      entityId={selectedTask.id}
                      entityTitle={selectedTask.name}
                      entityCode={resolveEntityTicketCode(selectedTask) || selectedTask.displayId}
                      entityIcon={selectedTask.type === 'milestone' ? '◆' : '✅'}
                      linkedNoteId={selectedTask.linkedNoteId}
                      legacyInitialHtml={
                        selectedTask.statusComments?.length
                          ? statusCommentsToNoteHtml(selectedTask.statusComments)
                          : undefined
                      }
                      bridge={linkedNoteBridge}
                      onAttachLinkedNoteId={(noteId) => {
                        onUpdateItem(
                          { ...selectedTask, linkedNoteId: noteId, statusComments: undefined },
                          false
                        );
                      }}
                      compact={true}
                    />
                  ) : (
                    <StatusCommentsSection
                      entityType="item"
                      item={selectedTask}
                      onUpdateItem={onUpdateItem}
                      compact
                    />
                  )}
                </div>
                )}

                <label className="flex items-center gap-1.5 text-[11px] text-[#6B6B66] dark:text-zinc-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoCascade}
                    onChange={(e) => setAutoCascade(e.target.checked)}
                    className="rounded-[2px]"
                  />
                  <span>Reprogramar sucesoras automáticamente al cambiar fechas</span>
                </label>

                <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-[#E2E2DC] dark:border-zinc-800 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      data-testid={`panel-toggle-task-visibility-${selectedTask.id}`}
                      onClick={() =>
                        onUpdateItem({ ...selectedTask, hidden: !selectedTask.hidden }, false)
                      }
                      className="px-2 py-1 rounded-[3px] border border-[#E2E2DC] dark:border-zinc-700 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                    >
                      {selectedTask.hidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      <span>{selectedTask.hidden ? 'Mostrar' : 'Ocultar'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (isTaskFocused) onExitFocusMode();
                        else onSetFocusEntity({ type: 'task', id: selectedTask.id, name: selectedTask.name });
                      }}
                      className={`px-2 py-1 rounded-[3px] border text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
                        isTaskFocused
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : 'border-[#E2E2DC] dark:border-zinc-700 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800'
                      }`}
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                      <span>{isTaskFocused ? 'Salir Enfoque' : 'Enfocar'}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    data-testid="sidebar-delete-task-btn"
                    disabled={isLocked}
                    onClick={() => onDeleteTask(selectedTask.id)}
                    className="p-1.5 rounded-[3px] border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    title={
                      isLocked
                        ? 'Proyecto bloqueado: desbloquéalo para eliminar'
                        : `Eliminar ${taskType === 'milestone' ? 'hito' : 'tarea'}`
                    }
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })()}

          {/* PROJECT DETAILS */}
          {selectedProject && (() => {
            const projRelease = releases.find((r) => r.id === selectedProject.releaseId);
            const projPlatform = normalizePlatform(selectedProject.platform);
            const projAlert = selectedProject.alertLevel ?? 0;
            const projItems = projectGroup?.items || items.filter((it) => it.projectId === selectedProject.id);
            const projTeams = Array.from(
              new Set(projItems.map((it) => it.assignee?.trim()).filter(Boolean))
            );
            const projCode = projectGroup?.projectIndex || selectedProject.projectIndex;
            const isProjLocked = Boolean(selectedProject.locked);

            return (
              <div data-testid={`sidebar-project-details-${selectedProject.id}`} className="flex flex-col gap-3">
                {/* Header Badges */}
                <div className="flex items-start justify-between gap-2 pb-2 border-b border-[#E2E2DC] dark:border-zinc-800">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {(resolveEntityTicketCode(selectedProject) || projCode) && (
                        <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-[2px] bg-[#F4F4F1] dark:bg-zinc-800 text-[#0C0C09] dark:text-zinc-200 border border-[#E2E2DC] dark:border-zinc-700">
                          {resolveEntityTicketCode(selectedProject) || `#P${projCode}`}
                        </span>
                      )}
                      <span className="text-[10px] font-mono uppercase tracking-wider font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1">
                        <FolderKanban className="w-3.5 h-3.5 shrink-0" />
                        <span>Proyecto</span>
                      </span>
                      {projPlatform && (
                        <span
                          className="text-[10px] font-semibold px-1.5 py-0.5 rounded-[2px] border border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                          title={`Plataforma del proyecto: ${projPlatform}`}
                        >
                          {projPlatform}
                        </span>
                      )}
                      {projAlert > 0 && (
                        <span
                          data-testid={`sidebar-project-alert-badge-${selectedProject.id}`}
                          title={`Nivel de alerta del proyecto: ${projAlert} (${projAlert === 1 ? 'Baja' : projAlert === 2 ? 'Media' : 'Alta'})`}
                          className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-[2px] border ${
                            projAlert === 1
                              ? 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                              : projAlert === 2
                              ? 'bg-orange-50 text-orange-800 border-orange-300 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800'
                              : 'bg-rose-50 text-rose-800 border-rose-300 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
                          }`}
                        >
                          {`Nivel ${projAlert}`}
                        </span>
                      )}
                      {projRelease && (
                        <span
                          className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-[2px] border border-indigo-500/20 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                          title={`Release oficial asignada al proyecto: ${projRelease.name}`}
                        >
                          {projRelease.code}
                        </span>
                      )}
                      {isProjLocked && (
                        <span
                          className="px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 text-[9px] font-mono font-bold"
                          title="Proyecto bloqueado contra ediciones y movimientos accidentales"
                        >
                          Bloqueado
                        </span>
                      )}
                    </div>
                    {selectedProject.createdAt && formatCreatedAtDisplay(selectedProject.createdAt) && (
                      <div
                        data-testid="sidebar-project-created-at"
                        className="mt-1 text-[10px] font-mono text-[#6B6B66] dark:text-zinc-400"
                        title={`Fecha de creación registrada: ${selectedProject.createdAt}`}
                      >
                        Creado: {formatCreatedAtDisplay(selectedProject.createdAt)}
                      </div>
                    )}
                  </div>
                  {onDeleteProject && (
                    <button
                      type="button"
                      data-testid="sidebar-header-delete-project-btn"
                      disabled={isProjLocked}
                      onClick={() => onDeleteProject(selectedProject.id)}
                      title={
                        isProjLocked
                          ? 'Proyecto bloqueado: desbloquéalo para eliminar'
                          : 'Eliminar proyecto'
                      }
                      className="px-2 py-0.5 rounded-[3px] border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 disabled:opacity-40 disabled:cursor-not-allowed text-[11px] font-medium flex items-center gap-1 shrink-0 cursor-pointer transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Eliminar</span>
                    </button>
                  )}
                </div>

                {/* Editable Project Name */}
                <div>
                  <label className="block text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400 mb-1">
                    Nombre del Proyecto
                  </label>
                  <input
                    type="text"
                    data-testid="sidebar-project-name-input"
                    value={projName}
                    readOnly={isProjLocked}
                    onChange={(e) => setProjName(e.target.value)}
                    onBlur={() => {
                      if (isProjLocked) return;
                      const trimmed = projName.trim() || selectedProject.name;
                      setProjName(trimmed);
                      if (trimmed !== selectedProject.name) {
                        onUpdateProject({
                          ...selectedProject,
                          name: trimmed,
                          url: resolveElementUrl({ name: trimmed, url: selectedProject.url }),
                        });
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        (e.currentTarget as HTMLInputElement).blur();
                      } else if (e.key === 'Escape') {
                        setProjName(selectedProject.name);
                        (e.currentTarget as HTMLInputElement).blur();
                      }
                    }}
                    className="w-full px-2.5 py-1.5 rounded-[4px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-[#0C0C09] dark:text-zinc-100"
                  />
                </div>

                {/* Auto-generated Project URL */}
                {(() => {
                  const effectiveProjUrl = resolveElementUrl({ name: projName, url: selectedProject.url });
                  if (!effectiveProjUrl) return null;
                  return (
                    <div data-testid={`sidebar-project-url-box-${selectedProject.id}`}>
                      <label className="block text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400 mb-1">
                        URL
                      </label>
                      <a
                        href={effectiveProjUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid={`sidebar-project-url-link-${selectedProject.id}`}
                        className="flex items-center justify-between gap-2 w-full px-2.5 py-1.5 rounded-[4px] border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/30 text-[11px] font-mono text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100/80 dark:hover:bg-indigo-950/60 hover:underline transition"
                        title={effectiveProjUrl}
                      >
                        <span className="truncate">{effectiveProjUrl}</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      </a>
                    </div>
                  );
                })()}

                {/* Legacy Project Description textarea (replaced by unified Seguimiento/Notas editor when linkedNoteBridge is active) */}
                {!linkedNoteBridge && (
                <div data-testid={`sidebar-project-notes-box-${selectedProject.id}`}>
                  <label className="block text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400 mb-1">
                    Descripción / Notas
                  </label>
                  <textarea
                    rows={3}
                    readOnly={isProjLocked}
                    value={selectedProject.description || ''}
                    onChange={(e) =>
                      onUpdateProject({ ...selectedProject, description: e.target.value })
                    }
                    placeholder="Descripción del proyecto..."
                    className="w-full px-2.5 py-1.5 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-[#FAFAF8] dark:bg-zinc-900 text-xs resize-y min-h-[68px]"
                  />
                </div>
                )}

                {/* Project Developers / Desarrolladores */}
                <div data-testid={`sidebar-project-developers-box-${selectedProject.id}`}>
                  <label className="flex items-center gap-1 text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400 mb-1">
                    <Users className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                    <span>{`Desarrolladores (${(selectedProject.developerIds || []).length})`}</span>
                  </label>
                  <DeveloperMultiSelect
                    developers={developers}
                    selectedIds={selectedProject.developerIds || []}
                    onChangeSelectedIds={(nextIds) =>
                      onUpdateProject({
                        ...selectedProject,
                        developerIds: nextIds.length > 0 ? nextIds : undefined,
                      })
                    }
                    onCreateDeveloper={onCreateDeveloper}
                    compact
                    testIdPrefix={`sidebar-proj-dev-select-${selectedProject.id}`}
                  />
                </div>

                {/* Project Tags / Etiquetas */}
                {(() => {
                  const projectDevSystemTags = resolveProjectDeveloperTags(
                    selectedProject.developerIds,
                    developers
                  );
                  const projectLinkedNote = linkedNoteBridge
                    ? resolveLinkedNoteForEntity(
                        linkedNoteBridge.notesMap,
                        'project',
                        selectedProject.id,
                        selectedProject.linkedNoteId
                      )
                    : undefined;
                  const seenProjDerived = new Set<string>(
                    ['proyecto', ...projectDevSystemTags, ...(selectedProject.tags || [])].map((t) =>
                      t.trim().replace(/^#+/, '').toLowerCase()
                    )
                  );
                  const projectDerivedTags: Array<{
                    tag: string;
                    origin: 'structured' | 'inline';
                    autoKind?: AutoDetectedTagItem['kind'];
                  }> = [];
                  const pushProjDerived = (
                    raw: string,
                    origin: 'structured' | 'inline',
                    autoKind?: AutoDetectedTagItem['kind']
                  ) => {
                    const clean = String(raw || '').trim().replace(/^#+/, '');
                    if (!clean) return;
                    const key = clean.toLowerCase();
                    if (seenProjDerived.has(key)) return;
                    seenProjDerived.add(key);
                    projectDerivedTags.push({ tag: clean, origin, autoKind });
                  };
                  for (const tok of extractAutoDetectedTagsFromText(selectedProject.description)) {
                    pushProjDerived(tok.tag, 'inline', tok.kind);
                  }
                  if (projectLinkedNote) {
                    for (const t of projectLinkedNote.tags || []) pushProjDerived(t, 'structured');
                    for (const tok of extractAutoDetectedTagsFromHtml(projectLinkedNote.contentHtml)) {
                      pushProjDerived(tok.tag, 'inline', tok.kind);
                    }
                  }
                  return (
                <div data-testid={`sidebar-project-tags-box-${selectedProject.id}`}>
                  <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
                    <label className="flex items-center gap-1 text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400">
                      <Tag className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                      <span>Etiquetas</span>
                    </label>
                    <div className="flex items-center gap-1 flex-wrap justify-end">
                      <span
                        data-testid={`sidebar-project-default-tag-${selectedProject.id}`}
                        className="px-1.5 py-0.5 rounded-[3px] bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/80 text-indigo-700 dark:text-indigo-300 font-mono text-[10px] font-semibold"
                        title="Etiqueta de sistema asignada por defecto a todos los proyectos"
                      >
                        #proyecto
                      </span>
                      {projectDevSystemTags.map((devTag) => (
                        <span
                          key={devTag.toLowerCase()}
                          data-testid={`sidebar-project-dev-tag-${devTag}`}
                          className="px-1.5 py-0.5 rounded-[3px] bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800/80 text-teal-700 dark:text-teal-300 font-mono text-[10px] font-semibold"
                          title="Etiqueta de sistema generada automáticamente desde los desarrolladores asignados"
                        >
                          #{devTag}
                        </span>
                      ))}
                    </div>
                  </div>
                  <TagInput
                    tags={selectedProject.tags || []}
                    allTags={allTags}
                    excludedTags={['proyecto', ...projectDevSystemTags]}
                    onChange={(nextTags) =>
                      onUpdateProject({
                        ...selectedProject,
                        tags: nextTags.length > 0 ? nextTags : undefined,
                      })
                    }
                    placeholder="#urgente, #requerimiento..."
                    testIdPrefix={`sidebar-project-tags-${selectedProject.id}`}
                  />
                  {projectDerivedTags.length > 0 && (
                    <div
                      data-testid={`sidebar-project-derived-tags-${selectedProject.id}`}
                      className="flex flex-wrap items-center gap-1 mt-1.5 font-mono text-[10px]"
                    >
                      {projectDerivedTags.map((item) => {
                        const isInline = item.origin === 'inline';
                        const prefix =
                          isInline && item.autoKind === 'release'
                            ? '🚀 '
                            : isInline && item.autoKind === 'qg'
                            ? '🚩 '
                            : isInline && item.autoKind === 'date'
                            ? '📅 '
                            : '#';
                        const cls = isInline
                          ? item.autoKind === 'release'
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300/80 dark:border-emerald-700/80 text-emerald-800 dark:text-emerald-200'
                            : item.autoKind === 'qg'
                            ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300/80 dark:border-amber-700/80 text-amber-800 dark:text-amber-200'
                            : item.autoKind === 'date'
                            ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-300/80 dark:border-sky-700/80 text-sky-800 dark:text-sky-200'
                            : 'bg-violet-50 dark:bg-violet-950/50 border-violet-300/80 dark:border-violet-700/80 text-violet-800 dark:text-violet-200'
                          : 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300';
                        return (
                          <span
                            key={`${item.origin}-${item.tag.toLowerCase()}`}
                            data-sidebar-derived-tag={item.tag}
                            data-sidebar-derived-origin={item.origin}
                            title={
                              isInline
                                ? `Etiqueta autodetectada (${item.autoKind || 'hashtag'}) en la nota de Seguimiento`
                                : 'Etiqueta de la nota de Seguimiento'
                            }
                            className={`inline-flex items-center px-1.5 py-0.5 rounded-[3px] border font-semibold ${cls}`}
                          >
                            {`${prefix}${item.tag}`}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
                  );
                })()}

                {/* Project Color Swatches */}
                <div>
                  <label className="block text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400 mb-1">
                    Color
                  </label>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {COLOR_SWATCHES.map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        disabled={isProjLocked}
                        data-testid={`sidebar-project-color-${c.value}`}
                        onClick={() => onUpdateProject({ ...selectedProject, color: c.value })}
                        className={`w-4 h-4 rounded-full ${c.bg} transition cursor-pointer disabled:opacity-50 ${
                          selectedProject.color === c.value
                            ? 'ring-2 ring-offset-1 ring-[#0C0C09] scale-110'
                            : 'opacity-70 hover:opacity-100'
                        }`}
                        title={c.value}
                      />
                    ))}
                  </div>
                </div>

                {/* Editable Platform, Release, Alert Level & Updated */}
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400 mb-1">
                      Plataforma
                    </label>
                    <select
                      data-testid="sidebar-project-platform-select"
                      value={selectedProject.platform || 'iOS/Android'}
                      disabled={isProjLocked}
                      onChange={(e) =>
                        onUpdateProject({
                          ...selectedProject,
                          platform: e.target.value as ProjectPlatform,
                        })
                      }
                      className="w-full px-2 py-1.5 rounded-[4px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs disabled:opacity-50"
                    >
                      <option value="iOS/Android">iOS/Android</option>
                      <option value="iOS">iOS</option>
                      <option value="Android">Android</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400 mb-1">
                      Release
                    </label>
                    <select
                      data-testid="sidebar-project-release-select"
                      value={selectedProject.releaseId || ''}
                      disabled={isProjLocked}
                      onChange={(e) =>
                        onUpdateProject({
                          ...selectedProject,
                          releaseId: e.target.value || undefined,
                        })
                      }
                      className="w-full px-2 py-1.5 rounded-[4px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs disabled:opacity-50"
                    >
                      <option value="">Sin release</option>
                      {releases.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.code}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400 mb-1">
                      Nivel Alerta
                    </label>
                    <select
                      data-testid="sidebar-project-alert-select"
                      value={projAlert}
                      disabled={isProjLocked}
                      onChange={(e) =>
                        onUpdateProject({
                          ...selectedProject,
                          alertLevel: Number(e.target.value) as ProjectAlertLevel,
                        })
                      }
                      className="w-full px-2 py-1.5 rounded-[4px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs disabled:opacity-50"
                    >
                      <option value={0}>0 — Normal</option>
                      <option value={1}>1 — Baja</option>
                      <option value={2}>2 — Media</option>
                      <option value={3}>3 — Alta</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400 mb-1">
                      Actualizado
                    </label>
                    <button
                      type="button"
                      data-testid="sidebar-project-updated-toggle"
                      data-updated-flag={selectedProject.updated ? 'true' : 'false'}
                      aria-pressed={Boolean(selectedProject.updated)}
                      onClick={() =>
                        onUpdateProject({ ...selectedProject, updated: !selectedProject.updated })
                      }
                      className={`w-full inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-[4px] border text-xs font-mono font-bold transition cursor-pointer ${
                        selectedProject.updated
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                          : 'bg-white dark:bg-zinc-900 border-[#0C0C09] dark:border-zinc-700 text-[#6B6B66] dark:text-zinc-400 hover:border-emerald-400'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      {selectedProject.updated ? 'Sí' : 'No'}
                    </button>
                  </div>
                </div>

                {/* Expandable: Fechas y configuración */}
                <div
                  data-testid="sidebar-project-dates-section"
                  className="rounded-[5px] border border-[#E2E2DC] dark:border-zinc-800 bg-[#FAFAF8] dark:bg-zinc-900/40 overflow-hidden"
                >
                  <button
                    type="button"
                    data-testid="sidebar-project-dates-toggle"
                    data-expanded={datesSectionExpanded ? 'true' : 'false'}
                    onClick={() => setDatesSectionExpanded((prev) => !prev)}
                    className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-[#EFEFEB] dark:hover:bg-zinc-800/70 transition cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase font-bold text-[#0C0C09] dark:text-zinc-200 shrink-0">
                      <ChevronRight
                        className={`w-3.5 h-3.5 text-[#6B6B66] transition-transform duration-[120ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          datesSectionExpanded ? 'rotate-90 text-indigo-600' : 'rotate-0'
                        }`}
                      />
                      <span>Fechas y configuración</span>
                    </span>
                    <span className="font-mono text-[10px] text-[#6B6B66] dark:text-zinc-400 truncate">
                      {projectGroup
                        ? `${projectGroup.duration}d · ${projectGroup.progress}% · ${projectGroup.tasksCount} tareas`
                        : projRelease?.code || 'Sin release'}
                    </span>
                  </button>
                  <div
                    className={`grid transition-[grid-template-rows,opacity] duration-[120ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      datesSectionExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div className="p-2.5 space-y-2.5 border-t border-[#E2E2DC] dark:border-zinc-800 bg-white dark:bg-zinc-950/40">
                {/* Dates, Duration, Progress, Counts & Teams */}
                {projectGroup && (
                  <div className="grid grid-cols-2 gap-2 p-2.5 rounded-[4px] bg-[#FAFAF8] dark:bg-zinc-900/40 border border-[#E2E2DC] dark:border-zinc-800 text-[11px]">
                    <div>
                      <span className="text-[#6B6B66] dark:text-zinc-400 block">Inicio:</span>
                      <span className="font-mono font-semibold">
                        {formatDateDisplay(projectGroup.startDate, 'dd MMM yyyy')}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#6B6B66] dark:text-zinc-400 block">Fin:</span>
                      <span className="font-mono font-semibold">
                        {formatDateDisplay(projectGroup.endDate, 'dd MMM yyyy')}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#6B6B66] dark:text-zinc-400 block">Duración:</span>
                      <span className="font-mono font-semibold">{projectGroup.duration}d</span>
                    </div>
                    <div>
                      <span className="text-[#6B6B66] dark:text-zinc-400 block">Avance:</span>
                      <span className="font-mono font-semibold">{projectGroup.progress}%</span>
                    </div>
                    <div>
                      <span className="text-[#6B6B66] dark:text-zinc-400 block">Tareas / Hitos:</span>
                      <span className="font-mono font-semibold">
                        {projectGroup.tasksCount} / {projectGroup.milestonesCount}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#6B6B66] dark:text-zinc-400 block">Equipos:</span>
                      <span className="font-semibold truncate block" title={projTeams.join(', ') || 'Sin asignar'}>
                        {projTeams.length > 0 ? projTeams.join(', ') : '—'}
                      </span>
                    </div>
                  </div>
                )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Project Status Comments / Seguimiento (hidden when Detalle already displays it full-width) */}
                {!hideDuplicateSeguimientoEditor && (
                <div
                  data-testid={`sidebar-project-comments-${selectedProject.id}`}
                  className="pt-2 border-t border-[#E2E2DC] dark:border-zinc-800 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400">
                      <MessageSquare className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                      <span>
                        {(() => {
                          const linked = linkedNoteBridge
                            ? resolveLinkedNoteForEntity(
                                linkedNoteBridge.notesMap,
                                'project',
                                selectedProject.id,
                                selectedProject.linkedNoteId
                              )
                            : undefined;
                          const hasNote = Boolean(
                            linked && extractPlainTextFromNoteHtml(linked.contentHtml)
                          );
                          const count = hasNote ? 1 : selectedProject.statusComments?.length ?? 0;
                          return `Seguimiento (${count})`;
                        })()}
                      </span>
                    </span>
                  </div>
                  {linkedNoteBridge ? (
                    <LinkedNoteSeguimientoEditor
                      entityType="project"
                      entityId={selectedProject.id}
                      entityTitle={selectedProject.name}
                      entityCode={resolveEntityTicketCode(selectedProject) || (projCode ? `P${projCode}` : undefined)}
                      entityIcon="📁"
                      linkedNoteId={selectedProject.linkedNoteId}
                      legacyInitialHtml={
                        selectedProject.statusComments?.length
                          ? statusCommentsToNoteHtml(selectedProject.statusComments)
                          : undefined
                      }
                      bridge={linkedNoteBridge}
                      onAttachLinkedNoteId={(noteId) => {
                        onUpdateProject({
                          ...selectedProject,
                          linkedNoteId: noteId,
                          statusComments: undefined,
                        });
                      }}
                      compact={true}
                    />
                  ) : (
                    <StatusCommentsSection
                      entityType="project"
                      project={selectedProject}
                      projectItems={projItems}
                      projectIndex={projCode}
                      defaultScope="all"
                      onUpdateProject={onUpdateProject}
                      onUpdateItem={onUpdateItem}
                      compact
                    />
                  )}
                </div>
                )}

                {/* Project Tasks & Milestones List */}
                <div
                  data-testid="sidebar-project-tasks-list"
                  className="p-2.5 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-800 bg-[#FAFAF8] dark:bg-zinc-900/30"
                >
                  <div className="text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400 mb-1.5">
                    Tareas e Hitos ({projItems.length})
                  </div>
                  {projItems.length > 0 ? (
                    <div className="flex flex-col gap-1 max-h-44 overflow-y-auto">
                      {projItems.map((it) => (
                        <button
                          key={it.id}
                          type="button"
                          data-testid={`sidebar-project-task-item-${it.id}`}
                          onClick={() => onSelectEntity({ type: 'task', id: it.id, name: it.name })}
                          className="w-full text-left px-2 py-1 rounded-[3px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 text-[11px] flex items-center justify-between gap-2 cursor-pointer transition"
                        >
                          <span className="truncate font-medium">
                            {`${resolveEntityTicketCode(it) || it.displayId || (projCode ? `P${projCode}-T${it.taskIndex || it.wbs}` : `T${it.taskIndex || it.wbs}`)} ${it.name}`}
                          </span>
                          <span className="font-mono text-[10px] text-[#6B6B66] dark:text-zinc-400 shrink-0">
                            {it.type === 'milestone' ? '◆' : `${it.duration}d · ${it.progress}%`}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[11px] text-[#6B6B66] dark:text-zinc-500">
                      Sin tareas ni hitos en este proyecto.
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E2E2DC] dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => onToggleProjectLock(selectedProject)}
                    className="px-2.5 py-1 rounded-[3px] border border-[#E2E2DC] dark:border-zinc-700 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                  >
                    {isProjLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                    <span>{isProjLocked ? 'Desbloquear' : 'Bloquear'}</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (isFocusMode && focusEntity?.type === 'project' && focusEntity.id === selectedProject.id) {
                          onExitFocusMode();
                        } else {
                          onSetFocusEntity({ type: 'project', id: selectedProject.id, name: selectedProject.name });
                        }
                      }}
                      className="px-2.5 py-1 rounded-[3px] bg-[#0C0C09] hover:bg-[#312C85] dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-[#0C0C09] font-semibold text-[11px] flex items-center gap-1 cursor-pointer"
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                      <span>
                        {isFocusMode && focusEntity?.type === 'project' && focusEntity.id === selectedProject.id
                          ? 'Salir Enfoque'
                          : 'Enfocar Proyecto'}
                      </span>
                    </button>
                    {onDeleteProject && (
                      <button
                        type="button"
                        data-testid="sidebar-delete-project-btn"
                        disabled={isProjLocked}
                        onClick={() => onDeleteProject(selectedProject.id)}
                        className="p-1.5 rounded-[3px] border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        title={
                          isProjLocked
                            ? 'Proyecto bloqueado: desbloquéalo para eliminar'
                            : 'Eliminar proyecto'
                        }
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* RELEASE DETAILS */}
          {selectedRelease && (() => {
            const span = getReleaseDateSpan(selectedRelease);
            const isHidden = hiddenReleaseIds.includes(selectedRelease.id);
            const isRelFocused =
              isFocusMode && focusEntity?.type === 'release' && focusEntity.id === selectedRelease.id;
            return (
              <div data-testid={`sidebar-release-details-${selectedRelease.id}`} className="flex flex-col gap-3">
                <div className="pb-2.5 border-b border-[#E2E2DC] dark:border-zinc-800">
                  <div className="flex items-center gap-1.5">
                    <Rocket className="w-4 h-4 text-amber-500 shrink-0" />
                    <span className="text-[10px] font-mono uppercase tracking-wider font-bold text-indigo-600 dark:text-indigo-400">
                      Release
                    </span>
                    {selectedRelease.month && (
                      <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-zinc-100 dark:bg-zinc-800">
                        {selectedRelease.month}
                      </span>
                    )}
                  </div>
                  <h3 className="font-bold text-sm text-[#0C0C09] dark:text-zinc-100 mt-1 break-words">
                    {selectedRelease.code} · {selectedRelease.name}
                  </h3>
                </div>

                <div className="grid grid-cols-2 gap-2 p-2.5 rounded-[4px] bg-[#FAFAF8] dark:bg-zinc-900/40 border border-[#E2E2DC] dark:border-zinc-800 text-[11px]">
                  <div>
                    <span className="text-[#6B6B66] dark:text-zinc-400 block">Inicio:</span>
                    <span className="font-mono font-semibold">
                      {formatDateDisplay(span.startDate, 'dd MMM yyyy')}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#6B6B66] dark:text-zinc-400 block">Fin:</span>
                    <span className="font-mono font-semibold">
                      {formatDateDisplay(span.endDate, 'dd MMM yyyy')}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#6B6B66] dark:text-zinc-400 block">Duración:</span>
                    <span className="font-mono font-semibold">{span.duration}d</span>
                  </div>
                  <div>
                    <span className="text-[#6B6B66] dark:text-zinc-400 block">Avance:</span>
                    <span className="font-mono font-semibold">{releaseGroup?.progress ?? 0}%</span>
                  </div>
                </div>

                {/* Release Tags / Etiquetas */}
                <div data-testid={`sidebar-release-tags-box-${selectedRelease.id}`}>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="flex items-center gap-1 text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400">
                      <Tag className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                      <span>Etiquetas</span>
                    </label>
                    <span
                      data-testid={`sidebar-release-default-tag-${selectedRelease.id}`}
                      className="px-1.5 py-0.5 rounded-[3px] bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/80 text-emerald-700 dark:text-emerald-300 font-mono text-[10px] font-semibold"
                      title="Etiqueta asignada por defecto a todas las releases"
                    >
                      #release
                    </span>
                  </div>
                  {onUpdateRelease ? (
                    <TagInput
                      tags={selectedRelease.tags || []}
                      allTags={allTags}
                      excludedTags={['release']}
                      onChange={(nextTags) =>
                        onUpdateRelease({
                          ...selectedRelease,
                          tags: nextTags.length > 0 ? nextTags : undefined,
                        })
                      }
                      placeholder="#urgente, #requerimiento..."
                      testIdPrefix={`sidebar-release-tags-${selectedRelease.id}`}
                    />
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-[4px] bg-[#F4F4F1]/60 dark:bg-zinc-900/50 border border-[#E2E2DC] dark:border-zinc-800">
                      {(selectedRelease.tags || []).map((t) => (
                        <span
                          key={t}
                          className="px-1.5 py-0.5 rounded-[3px] bg-white dark:bg-zinc-800 border border-[#E2E2DC] dark:border-zinc-700 text-[#0C0C09] dark:text-zinc-200 font-mono text-[10px]"
                        >
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Release Milestones */}
                <div className="flex flex-col gap-1.5 p-2.5 rounded-[4px] bg-[#F4F4F1]/50 dark:bg-zinc-900/40 border border-[#E2E2DC] dark:border-zinc-800 text-[11px]">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-[#6B6B66] dark:text-zinc-400 font-bold">
                    Hitos de Release ({selectedRelease.milestones?.length || 0})
                  </span>
                  {selectedRelease.milestones && selectedRelease.milestones.length > 0 ? (
                    <div className="space-y-1">
                      {selectedRelease.milestones.map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-white dark:bg-zinc-950 border border-[#E2E2DC] dark:border-zinc-800"
                        >
                          <span className="flex items-center gap-1.5 truncate font-semibold">
                            <Diamond className="w-3 h-3 text-amber-500 fill-current shrink-0" />
                            <span>{m.code}</span>
                            <span className="font-normal text-[#6B6B66] dark:text-zinc-400 truncate">
                              {m.name}
                            </span>
                          </span>
                          <span className="font-mono text-[10px] shrink-0">
                            {formatDateDisplay(m.date, 'dd MMM')}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <span className="italic text-[#6B6B66]">Sin hitos definidos.</span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-[#E2E2DC] dark:border-zinc-800 flex-wrap">
                  <button
                    type="button"
                    onClick={() => onToggleHideRelease(selectedRelease.id)}
                    className="px-2 py-1 rounded-[3px] border border-[#E2E2DC] dark:border-zinc-700 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                  >
                    {isHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{isHidden ? 'Mostrar' : 'Ocultar'}</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (isRelFocused) onExitFocusMode();
                        else onSetFocusEntity({ type: 'release', id: selectedRelease.id, name: selectedRelease.code });
                      }}
                      className="px-2 py-1 rounded-[3px] border border-[#E2E2DC] dark:border-zinc-700 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                      <span>{isRelFocused ? 'Salir Enfoque' : 'Enfocar'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenReleasesModal(selectedRelease.id)}
                      className="px-2.5 py-1 rounded-[3px] bg-[#0C0C09] hover:bg-[#312C85] dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-[#0C0C09] font-semibold text-[11px] flex items-center gap-1 cursor-pointer"
                    >
                      <Edit2 className="w-3 h-3" />
                      <span>Configurar</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}
    </aside>
  );
};
