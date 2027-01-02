import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { addDays, differenceInCalendarDays } from 'date-fns';
import {
  AlertTriangle,
  BarChart3,
  BookmarkCheck,
  BookmarkPlus,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Diamond,
  Download,
  Eye,
  GanttChart,
  FileSpreadsheet,
  FileText,
  Flame,
  FolderKanban,
  Layers,
  Maximize2,
  Moon,
  PanelRight,
  Plus,
  Rows,
  Save,
  Search,
  Settings,
  Sliders,
  Sparkles,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import {
  ArrowVisibility,
  ComputedGanttItem,
  DEFAULT_TRUNCATE_CHAR_LIMIT,
  Developer,
  FocusEntity,
  FreeNotesViewStateSnapshot,
  GanttItem,
  GanttProject,
  GanttViewStateSnapshot,
  GroupingMode,
  HelpViewStateSnapshot,
  PROJECT_COLORS,
  ProjectAlertLevel,
  ProjectPlatform,
  ProjectTemplate,
  PlanCommit,
  PlanHistoryActionType,
  PlanHistoryEntry,
  PlanHistoryViewStateSnapshot,
  ReportsLayoutSnapshot,
  Release,
  ReleaseGuideVisibility,
  SavedScenario,
  TaskColor,
  TaskType,
  ANTI_DUPLICATE_STORAGE_KEY,
  AntiDuplicateConfig,
  DEFAULT_ANTI_DUPLICATE_CONFIG,
  TicketTypeRule,
  TRUNCATE_LIMIT_STORAGE_KEY,
  VIEW_STATE_SESSION_STORAGE_KEY,
  WORK_CALENDAR_STORAGE_KEY,
  WorkCalendarConfig,
  ZoomLevel,
} from './types/gantt';
import {
  autoScheduleConflicts,
  calculateDurationFromDates,
  cascadeDependencies,
  detectAllPotentialDuplicates,
  AUTO_COLOR_PALETTE,
  suggestProjectColor,
  suggestTaskColor,
  autoColorProjectsInRelease,
  autoColorTasksInProject,
  clampDayWidth,
  collectTimelineAnchorDates,
  computeFitToProjectScale,
  computeGanttMetrics,
  computeHistoryEntryDiff,
  computeTimelineBounds,
  createNewScenario,
  DEFAULT_DAY_WIDTH,
  describeItemStateChanges,
  describeProjectStateChanges,
  detectPlatformFromName,
  resolvePlatformOnRename,
  resolveElementTicketType,
  resolveDefaultEndDateForTicketType,
  detectProjectMergeConflicts,
  mergeProjectsIntoTarget,
  MergeProjectsOverrides,
  ProjectMergeConflicts,
  filterGroupsBySelectedProjects,
  formatDateDisplay,
  formatDateISO,
  formatFieldDiffsInline,
  getDayWidthForPreset,
  getDefaultSavedScenarios,
  getLockedProjectForItem,
  getProjectTemplates,
  calculateEndDateFromDuration,
  getRelatedFocusEntityIds,
  groupItemsByProject,
  isDemoProject,
  isDemoScenario,
  isReleaseAssociatedTask,
  loadTicketTypeRules,
  mergeImportedDevelopers,
  mergeImportedGanttData,
  saveTicketTypeRules,
  moveTaskItem,
  moveMultipleTaskItems,
  parseDateSafe,
  preserveActiveWorkspaceInScenarios,
  propagateProjectChangesToItems,
  reorderProject,
  moveProject,
  reorderTaskItem,
  resolveZoomPresetFromDayWidth,
  revertHistoryEntry,
  EXTERNAL_MILESTONES_GROUP_ID,
  sanitizeGanttItem,
  sanitizeProject,
  sanitizeScenario,
  switchWorkspaceToScenario,
  switchWorkspaceToTemplate,
  compareTwoCommits,
  toggleComparedCommitId,
  upsertScenarioInList,
  getItemEffectiveColor,
  syncPlanTempCodes,
} from './utils/ganttEngine';
import { GanttWorkspace } from './components/GanttWorkspace';
import {
  analyzeStagedImport,
  buildCleanGanttWorkspaceFromImport,
  parseStagedImportFile,
  type ImportMode,
  type ImportPreviewAnalysis,
} from './utils/importPreviewEngine';
import { ImportPreviewModal } from './components/ImportPreviewModal';
import type { UnifiedViewFormat } from './components/UnifiedTableColumns';
import { WorkspaceTabsBar } from './components/WorkspaceTabsBar';
import { resolveTabSearchQuery, useWorkspaceTabs } from './hooks/useWorkspaceTabs';
import { PlanHistoryPage } from './components/PlanHistoryPage';
import { HelpPage } from './components/HelpPage';
import { FreeNotesPage } from './components/FreeNotesPage';
import { UniversalSearchPage } from './components/UniversalSearchPage';
import { LinkedEntityNotePane } from './components/notes/LinkedEntityNotePane';
import { ProjectDetailView } from './components/notes/ProjectDetailView';
import { useDevelopers } from './hooks/useDevelopers';
import { NotionLiteEditor } from './components/NotionLiteEditor';
import { CalendarPage } from './components/CalendarPage';
import { RichChipNavigationContext } from './components/DateChipBadge';
import { extractCalendarEntriesFromPlan } from './utils/dateDetector';
import { useFreeNotes } from './hooks/useFreeNotes';
import {
  FREE_NOTES_HIERARCHY_SIZE_STORAGE_KEY,
  FREE_NOTES_HIERARCHY_STYLE_STORAGE_KEY,
  type FreeNote,
  type FreeNoteMentionEntityType,
  DEFAULT_NOTES_STRUCTURED_FILTERS,
  type FreeNotesHierarchyActions,
  type FreeNotesHierarchyDisplay,
  type FreeNotesHierarchyData,
  type FreeNotesHierarchySize,
  type FreeNotesHierarchyStyle,
  type FreeNoteTemplate,
  type NotesStructuredFilters,
} from './types/notes';
import {
  buildLinkedNoteLookupMap,
  buildMentionCandidates,
  loadFreeNoteTemplates,
  loadShowQuickNoteTemplates,
  migrateLegacyStatusCommentsToNotes,
  resolveLinkedNoteForEntity,
  saveFreeNoteTemplates,
  saveShowQuickNoteTemplates,
  syncLinkedNoteTitlesFromPlan,
} from './utils/notesEngine';
import {
  buildUniversalSearchIndex,
  type UniversalSearchDocument,
} from './utils/universalSearchEngine';
import type { LinkedNoteBridge } from './components/notes/LinkedNoteSeguimientoEditor';
import {
  cleanupLegacyStorageKeys,
  compactLocalStorageHistoryFallback,
  IDB_KEY_COMMIT_BASELINE,
  IDB_KEY_COMMITS,
  idbSet,
  isIndexedDbAvailable,
  migrateKeyFromLocalStorageToIdb,
} from './utils/indexedDbStorage';
import {
  applyImportedPreferences,
  BackupDataSources,
  buildBackupPayload,
  computeExportModuleSizes,
  ExportBackupOptions,
  loadExportBackupOptions,
  loadLastBackupAt,
  saveExportBackupOptions,
  saveLastBackupAt,
  serializeBackupPayload,
} from './utils/backupExportEngine';
import { ReleasesModal } from './components/ReleasesModal';
import {
  cleanTagLabel,
  formatDeveloperSystemTag,
  normalizeTagKey,
  transformInlineTagInHtml,
} from './utils/tagEngine';
import { SettingsCategory, SettingsModal } from './components/SettingsModal';
import { ContextualHelpModal } from './components/ContextualHelpModal';
import { ReleaseNotesModal } from './components/ReleaseNotesModal';
import { ProjectLockedAlertModal } from './components/ProjectLockedAlertModal';
import { MergeProjectModal } from './components/MergeProjectModal';
import {
  FocusedWarningTarget,
  RightSidePanel,
  RightSidebarTab,
  WarningsSubTab,
} from './components/RightSidePanel';
import { ProjectWizardModal, ProjectWizardPayload } from './components/ProjectWizardModal';
import {
  downloadFilteredExcelFile,
  downloadGanttExcelFile,
  FilteredExcelExportPayload,
} from './utils/excelExportEngine';
import { collectAvailableTeams } from './utils/tableFilterEngine';
import {
  checkTaskReleaseCompliance,
  DEFAULT_PREDEFINED_RELEASES,
  getReleaseDateSpan,
} from './utils/releaseEngine';

const STORAGE_KEY = 'ganttflow_pro_state_v2';
const LEGACY_STORAGE_KEY_V1 = 'ganttflow_pro_state_v1';
const SCENARIOS_STORAGE_KEY = 'ganttflow_pro_scenarios_v2';
const SELECTED_PROJECTS_STORAGE_KEY = 'ganttflow_selected_projects_v1';
const HISTORY_STORAGE_KEY = 'ganttflow_pro_history_v1';
const HISTORY_INDEX_STORAGE_KEY = 'ganttflow_pro_history_index_v1';
const RELEASES_STORAGE_KEY = 'ganttflow_pro_releases_v1';
const RELEASE_GUIDE_VISIBILITY_KEY = 'ganttflow_release_guide_visibility';
const GROUPING_MODE_KEY = 'ganttflow_grouping_mode';
const HIDDEN_RELEASES_STORAGE_KEY = 'ganttflow_hidden_releases';
const CLEAR_HISTORY_ON_COMMIT_STORAGE_KEY = 'ganttflow_clear_history_on_commit_v1';

interface InitialWorkspaceState {
  activeScenarioId: string;
  projectName: string;
  projects: GanttProject[];
  items: GanttItem[];
  savedScenarios: SavedScenario[];
}

const CLEAN_DEFAULT_PROJECT: GanttProject = {
  id: 'proj-1',
  name: 'Mi Proyecto',
  color: 'indigo',
  collapsed: false,
  isDemo: false,
  alertLevel: 0,
  releaseId: DEFAULT_PREDEFINED_RELEASES[0].id,
};

function loadInitialWorkspaceState(
  _templates?: ProjectTemplate[],
  defaultScenarios: SavedScenario[] = [],
  initialScenarioId?: string
): InitialWorkspaceState {
  if (initialScenarioId && defaultScenarios.length > 0) {
    const target =
      defaultScenarios.find((s) => s.id === initialScenarioId) || defaultScenarios[0];
    return {
      activeScenarioId: target.id,
      projectName: target.name,
      projects: target.projects.map((p) => ({
        ...p,
        releaseId: p.releaseId || DEFAULT_PREDEFINED_RELEASES[0].id,
      })),
      items: target.items,
      savedScenarios: defaultScenarios,
    };
  }

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      // 1. Primary single-workspace storage
      const rawWorkspace = window.localStorage.getItem(STORAGE_KEY);
      if (rawWorkspace) {
        const parsed = JSON.parse(rawWorkspace);
        const rawProjects: Partial<GanttProject>[] = Array.isArray(parsed.projects) ? parsed.projects : [];
        const rawItems: Partial<GanttItem>[] = Array.isArray(parsed.items) ? parsed.items : [];

        const cleanProjects = rawProjects.map((p, i) =>
          sanitizeProject(
            {
              ...p,
              releaseId: p.releaseId || undefined,
              isDemo: false,
            },
            i
          )
        );

        const cleanItems = rawItems
          .filter((it) => cleanProjects.some((p) => p.id === it.projectId))
          .map((it, i) => sanitizeGanttItem(it, i));

        // Auto-recover any projects/tasks that might have been dropped in a previous session but exist in plan history
        try {
          const rawHistory = window.localStorage.getItem(HISTORY_STORAGE_KEY);
          if (rawHistory) {
            const parsedHist = JSON.parse(rawHistory);
            if (Array.isArray(parsedHist) && parsedHist.length > 0) {
              for (let i = parsedHist.length - 1; i >= 0; i--) {
                const snap = parsedHist[i]?.snapshot;
                if (snap && Array.isArray(snap.projects) && snap.projects.length > 0) {
                  for (const p of snap.projects) {
                    if (p && p.id && !cleanProjects.some((cp) => cp.id === p.id)) {
                      cleanProjects.push(
                        sanitizeProject(
                          {
                            ...p,
                            releaseId: p.releaseId || undefined,
                            isDemo: false,
                          },
                          cleanProjects.length
                        )
                      );
                    }
                  }
                  if (Array.isArray(snap.items) && snap.items.length > 0) {
                    for (const it of snap.items) {
                      if (
                        it &&
                        it.id &&
                        !cleanItems.some((ci) => ci.id === it.id) &&
                        cleanProjects.some((cp) => cp.id === it.projectId)
                      ) {
                        cleanItems.push(sanitizeGanttItem(it, cleanItems.length));
                      }
                    }
                  }
                  break;
                }
              }
            }
          }
        } catch {}

        if (cleanProjects.length > 0) {
          const rawName = (parsed.projectName || '').trim();
          const cleanName = rawName && !rawName.toLowerCase().includes('saas') ? rawName : 'GanttFlow';
          return {
            activeScenarioId: 'scen-user',
            projectName: cleanName,
            projects: cleanProjects,
            items: cleanItems,
            savedScenarios: [],
          };
        }
      }

      // 2. Legacy scenarios storage fallback
      const savedScenariosRaw = window.localStorage.getItem(SCENARIOS_STORAGE_KEY);
      if (savedScenariosRaw) {
        const parsed = JSON.parse(savedScenariosRaw);
        if (Array.isArray(parsed.savedScenarios)) {
          for (const s of parsed.savedScenarios) {
            if (!s || s.isDemo) continue;
            const rawProjects: Partial<GanttProject>[] = Array.isArray(s.projects) ? s.projects : [];
            const rawItems: Partial<GanttItem>[] = Array.isArray(s.items) ? s.items : [];
            const cleanProjects = rawProjects.map((p, i) =>
              sanitizeProject(
                {
                  ...p,
                  releaseId: p.releaseId || undefined,
                  isDemo: false,
                },
                i
              )
            );
            const cleanItems = rawItems
              .filter((it) => cleanProjects.some((p) => p.id === it.projectId))
              .map((it, i) => sanitizeGanttItem(it, i));

            if (cleanProjects.length > 0) {
              const rawName = (s.name || '').trim();
              const cleanName = rawName && !rawName.toLowerCase().includes('saas') ? rawName : 'GanttFlow';
              return {
                activeScenarioId: 'scen-user',
                projectName: cleanName,
                projects: cleanProjects,
                items: cleanItems,
                savedScenarios: [],
              };
            }
          }
        }
      }
    }
  } catch {
    // ignore storage errors
  }

  // Clean fallback: zero demo projects
  return {
    activeScenarioId: 'scen-user',
    projectName: 'GanttFlow',
    projects: [CLEAN_DEFAULT_PROJECT],
    items: [],
    savedScenarios: [],
  };
}

interface PersistedPageViewStates {
  lastView?: 'gantt' | 'history' | 'help' | 'reports' | 'projects' | 'notes' | 'calendar' | 'search';
  gantt?: GanttViewStateSnapshot;
  history?: PlanHistoryViewStateSnapshot;
  help?: HelpViewStateSnapshot;
  notes?: FreeNotesViewStateSnapshot;
}

function loadPersistedPageViewStates(): PersistedPageViewStates {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const raw = window.sessionStorage.getItem(VIEW_STATE_SESSION_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return parsed as PersistedPageViewStates;
        }
      }
    }
  } catch {}
  return {};
}

function savePersistedPageViewStates(states: PersistedPageViewStates): void {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(VIEW_STATE_SESSION_STORAGE_KEY, JSON.stringify(states));
    }
  } catch {}
}

export function App({
  initialScenarioId,
  initialView,
  initialSelectedProjectIds,
  initialShowTable,
  initialProjectMenuOpen = false,
  initialSettingsOpen = false,
  initialReleasesModalOpen = false,
  initialGroupingMode = 'release',
  initialReleaseGuideVisibility = 'selected',
  initialProjects,
  initialItems,
  initialCommitsSidebarOpen = false,
  initialCommits,
  initialBaselineCommitId = null,
  initialWorkCalendar,
  initialRightSidebarTab = 'commits',
}: {
  initialScenarioId?: string;
  initialView?: 'gantt' | 'history' | 'projects' | 'reports' | 'help' | 'notes' | 'calendar' | 'search';
  initialSelectedProjectIds?: string[];
  initialShowTable?: boolean;
  initialProjectMenuOpen?: boolean;
  initialSettingsOpen?: boolean;
  initialReleasesModalOpen?: boolean;
  initialGroupingMode?: GroupingMode;
  initialReleaseGuideVisibility?: ReleaseGuideVisibility;
  initialProjects?: GanttProject[];
  initialItems?: GanttItem[];
  initialCommitsSidebarOpen?: boolean;
  initialCommits?: PlanCommit[];
  initialBaselineCommitId?: string | null;
  initialWorkCalendar?: WorkCalendarConfig;
  initialRightSidebarTab?: RightSidebarTab;
} = {}) {
  const templates = useMemo(() => getProjectTemplates(), []);
  const defaultScenarios = useMemo(() => getDefaultSavedScenarios(), []);

  const initialState = useMemo(
    () => loadInitialWorkspaceState(templates, defaultScenarios, initialScenarioId),
    [templates, defaultScenarios, initialScenarioId]
  );

  const pageViewStateRef = useRef<PersistedPageViewStates>(loadPersistedPageViewStates());

  const initialViewFormatResolved: UnifiedViewFormat = (() => {
    if (initialView === 'reports') return 'table';
    if (pageViewStateRef.current.gantt?.viewFormat) {
      return pageViewStateRef.current.gantt.viewFormat;
    }
    if (pageViewStateRef.current.lastView === 'reports') return 'table';
    return 'gantt';
  })();

  const initialShowTableResolved: boolean = (() => {
    if (initialShowTable !== undefined) {
      return initialShowTable;
    }
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const saved = window.localStorage.getItem('ganttflow_show_table');
        if (saved !== null) {
          return saved !== 'false';
        }
      }
    } catch {}
    return true;
  })();

  const workspaceTabs = useWorkspaceTabs({
    initialViewFormat: initialViewFormatResolved,
    initialShowTable: initialShowTableResolved,
    initialViewState: pageViewStateRef.current.gantt,
    initialNotesViewState: pageViewStateRef.current.notes,
    hasExplicitInitialOverride: Boolean(initialView || initialShowTable !== undefined),
  });

  const viewFormat: UnifiedViewFormat = workspaceTabs.activeTab.viewFormat;
  const showTable: boolean = workspaceTabs.activeTab.showTable;

  const setViewFormat = (next: UnifiedViewFormat) => {
    workspaceTabs.updateTabLayout(workspaceTabs.activeTab.id, { viewFormat: next });
  };

  const setShowTable = (next: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof next === 'function' ? next(workspaceTabs.activeTab.showTable) : next;
    workspaceTabs.updateTabLayout(workspaceTabs.activeTab.id, { showTable: resolved });
  };

  const [currentView, setCurrentView] = useState<'gantt' | 'history' | 'help' | 'notes' | 'calendar' | 'search'>(() => {
    if (initialView) {
      if (initialView === 'history' || initialView === 'help' || initialView === 'notes' || initialView === 'calendar' || initialView === 'search') return initialView;
      return 'gantt';
    }
    const raw = pageViewStateRef.current.lastView;
    if (raw === 'history' || raw === 'help' || raw === 'calendar' || raw === 'search') return raw;
    return workspaceTabs.activeTab.pageView === 'notes' ? 'notes' : 'gantt';
  });
  const [calendarFocusedDate, setCalendarFocusedDate] = useState<string | null>(null);
  const [calendarTagFilter, setCalendarTagFilter] = useState<string | null>(null);
  const currentViewRef = useRef(currentView);
  currentViewRef.current = currentView;
  const [universalSearchActive, setUniversalSearchActive] = useState(false);
  const [universalSearchFocusSeq, setUniversalSearchFocusSeq] = useState(0);
  const previousViewBeforeSearchRef = useRef<'gantt' | 'history' | 'help' | 'notes' | 'calendar' | 'search' | null>(null);
  const universalSearchActiveRef = useRef(universalSearchActive);
  universalSearchActiveRef.current = universalSearchActive;

  const openUniversalSearch = useCallback(() => {
    if (currentViewRef.current !== 'search') {
      previousViewBeforeSearchRef.current = currentViewRef.current;
    }
    setCurrentView('search');
    setUniversalSearchActive(true);
    setUniversalSearchFocusSeq((s) => s + 1);
  }, []);

  const closeUniversalSearch = useCallback((returnToPrevious = true) => {
    setUniversalSearchActive(false);
    if (
      returnToPrevious &&
      previousViewBeforeSearchRef.current &&
      previousViewBeforeSearchRef.current !== 'search'
    ) {
      setCurrentView(previousViewBeforeSearchRef.current);
    }
    previousViewBeforeSearchRef.current = null;
  }, []);

  const beforeViewFormatChangeRef = useRef<(() => void) | null>(null);
  const filteredExcelGetterRef = useRef<(() => FilteredExcelExportPayload) | null>(null);
  const [showExcelMenu, setShowExcelMenu] = useState<boolean>(false);
  const excelMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showExcelMenu) return;
    const onOutside = (e: MouseEvent) => {
      if (excelMenuRef.current && !excelMenuRef.current.contains(e.target as Node)) {
        setShowExcelMenu(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowExcelMenu(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [showExcelMenu]);

  const navigateToView = (
    nextView: 'gantt' | 'history' | 'help' | 'reports' | 'projects' | 'notes' | 'calendar' | 'search'
  ) => {
    if (nextView === 'reports') {
      beforeViewFormatChangeRef.current?.();
      workspaceTabs.updateTabLayout(workspaceTabs.activeTab.id, {
        pageView: 'gantt',
        viewFormat: 'table',
      });
      setCurrentView('gantt');
      return;
    }
    const normalized: 'gantt' | 'history' | 'help' | 'notes' | 'calendar' | 'search' =
      nextView === 'history' ||
      nextView === 'help' ||
      nextView === 'notes' ||
      nextView === 'calendar' ||
      nextView === 'search'
        ? nextView
        : 'gantt';
    if (normalized === 'notes' || normalized === 'gantt') {
      workspaceTabs.updateTabLayout(workspaceTabs.activeTab.id, { pageView: normalized });
    }
    if (normalized === 'notes') {
      const currentActiveId = activeNoteIdByTabId[workspaceTabs.activeTab.id] ?? freeNotes.activeNoteId;
      const currentActiveNote = currentActiveId
        ? freeNotes.notes.find((n) => n.id === currentActiveId)
        : undefined;
      if (!currentActiveNote || currentActiveNote.linkedEntity) {
        const firstFreeNote = freeNotes.notes.find((n) => !n.linkedEntity);
        if (firstFreeNote?.id) {
          handleSelectNoteForTab(firstFreeNote.id);
        }
      }
    }
    if (normalized === currentView) return;
    setCurrentView(normalized);
  };
  const navigateToViewRef = useRef(navigateToView);
  navigateToViewRef.current = navigateToView;

  const switchViewFormat = (next: UnifiedViewFormat) => {
    if (currentView !== 'gantt') {
      workspaceTabs.updateTabLayout(workspaceTabs.activeTab.id, {
        pageView: 'gantt',
        viewFormat: next,
      });
      setCurrentView('gantt');
      return;
    }
    if (next === viewFormat) return;
    beforeViewFormatChangeRef.current?.();
    setViewFormat(next);
  };

  const [layoutCycleDirection, setLayoutCycleDirection] = useState<'to-timeline' | 'to-table'>(
    'to-timeline'
  );
  const layoutCycleDirectionRef = useRef<'to-timeline' | 'to-table'>('to-timeline');
  layoutCycleDirectionRef.current = layoutCycleDirection;

  const cycleLayoutMode = () => {
    if (currentView !== 'gantt') {
      setCurrentView('gantt');
      return;
    }
    const canCycleNotes = Boolean(panelShortcutsRef.current.selectedEntity);
    // Ping-pong cycle:
    //   With selectedEntity:    Tabla → Dividida → Cronograma → Notas → Dividida → Tabla
    //   Without selectedEntity: Tabla → Dividida → Cronograma → Dividida → Tabla
    beforeViewFormatChangeRef.current?.();
    if (viewFormat === 'table') {
      // Tabla -> Dividida (próximo paso: Cronograma)
      layoutCycleDirectionRef.current = 'to-timeline';
      setLayoutCycleDirection('to-timeline');
      workspaceTabs.updateTabLayout(workspaceTabs.activeTab.id, { viewFormat: 'gantt', showTable: true });
    } else if (viewFormat === 'gantt' && showTable) {
      // Dividida -> Cronograma o Tabla según la dirección actual
      if (layoutCycleDirectionRef.current === 'to-timeline') {
        layoutCycleDirectionRef.current = 'to-table';
        setLayoutCycleDirection('to-table');
        workspaceTabs.updateTabLayout(workspaceTabs.activeTab.id, { viewFormat: 'gantt', showTable: false });
      } else {
        layoutCycleDirectionRef.current = 'to-timeline';
        setLayoutCycleDirection('to-timeline');
        workspaceTabs.updateTabLayout(workspaceTabs.activeTab.id, { viewFormat: 'table', showTable: true });
      }
    } else if (viewFormat === 'gantt' && !showTable) {
      // Cronograma -> Notas (si hay un elemento seleccionado) o Dividida (próximo paso: Tabla)
      layoutCycleDirectionRef.current = 'to-table';
      setLayoutCycleDirection('to-table');
      workspaceTabs.updateTabLayout(workspaceTabs.activeTab.id, {
        viewFormat: canCycleNotes ? 'notes' : 'gantt',
        showTable: true,
      });
    } else {
      // Notas -> Dividida (próximo paso: Tabla)
      layoutCycleDirectionRef.current = 'to-table';
      setLayoutCycleDirection('to-table');
      workspaceTabs.updateTabLayout(workspaceTabs.activeTab.id, { viewFormat: 'gantt', showTable: true });
    }
  };

  const togglePrimaryView = () => {
    cycleLayoutMode();
  };
  const togglePrimaryViewRef = useRef(togglePrimaryView);
  togglePrimaryViewRef.current = togglePrimaryView;
  const selectTabByIndexRef = useRef(workspaceTabs.selectTabByIndex);
  selectTabByIndexRef.current = workspaceTabs.selectTabByIndex;
  const selectRelativeTabRef = useRef(workspaceTabs.selectRelativeTab);
  selectRelativeTabRef.current = workspaceTabs.selectRelativeTab;

  const prevActiveTabIdRef = useRef(workspaceTabs.activeTabId);
  useEffect(() => {
    if (prevActiveTabIdRef.current === workspaceTabs.activeTabId) return;
    prevActiveTabIdRef.current = workspaceTabs.activeTabId;
    const active = workspaceTabs.activeTab;
    const targetPage = active.pageView === 'notes' ? 'notes' : 'gantt';
    setCurrentView(targetPage);
  }, [workspaceTabs.activeTabId, workspaceTabs.activeTab]);

  useEffect(() => {
    pageViewStateRef.current = {
      ...pageViewStateRef.current,
      lastView: currentView,
    };
    savePersistedPageViewStates(pageViewStateRef.current);
  }, [currentView]);

  const handlePersistGanttViewStateForTab = (tabId: string, snapshot: GanttViewStateSnapshot) => {
    workspaceTabs.updateTabViewState(tabId, snapshot);
    if (tabId === workspaceTabs.activeTab.id) {
      const prevNotes = pageViewStateRef.current.notes;
      const nextNotes: FreeNotesViewStateSnapshot | undefined =
        prevNotes && typeof snapshot.splitWidth === 'number'
          ? {
              ...prevNotes,
              sidebarWidth: snapshot.splitWidth,
            }
          : prevNotes;
      pageViewStateRef.current = {
        ...pageViewStateRef.current,
        gantt: snapshot,
        ...(nextNotes ? { notes: nextNotes } : {}),
      };
      savePersistedPageViewStates(pageViewStateRef.current);
    }
  };

  const handlePersistHistoryViewState = (snapshot: PlanHistoryViewStateSnapshot) => {
    pageViewStateRef.current = {
      ...pageViewStateRef.current,
      history: snapshot,
    };
    savePersistedPageViewStates(pageViewStateRef.current);
  };

  const handlePersistHelpViewState = (snapshot: HelpViewStateSnapshot) => {
    pageViewStateRef.current = {
      ...pageViewStateRef.current,
      help: snapshot,
    };
    savePersistedPageViewStates(pageViewStateRef.current);
  };

  const handlePersistFreeNotesViewStateForTab = (
    tabId: string,
    snapshot: FreeNotesViewStateSnapshot
  ) => {
    const sharedWidth =
      typeof snapshot.sidebarWidth === 'number' ? snapshot.sidebarWidth : undefined;
    workspaceTabs.updateTabNotesState(tabId, snapshot);
    if (tabId !== workspaceTabs.activeTab.id) return;
    pageViewStateRef.current = {
      ...pageViewStateRef.current,
      notes: {
        ...pageViewStateRef.current.notes,
        ...snapshot,
      },
      ...(sharedWidth !== undefined && pageViewStateRef.current.gantt
        ? {
            gantt: {
              ...pageViewStateRef.current.gantt,
              splitWidth: sharedWidth,
            },
          }
        : {}),
    };
    if (
      sharedWidth !== undefined &&
      workspaceTabs.activeTab.viewState.splitWidth !== sharedWidth
    ) {
      workspaceTabs.updateTabViewState(tabId, {
        ...workspaceTabs.activeTab.viewState,
        tableSearchQuery: workspaceTabs.activeTab.viewState.tableSearchQuery ?? '',
        splitWidth: sharedWidth,
      } as GanttViewStateSnapshot);
    }
    savePersistedPageViewStates(pageViewStateRef.current);
  };
  const [projectName, setProjectName] = useState<string>(
    () => initialState.projectName
  );
  const [projects, setProjects] = useState<GanttProject[]>(
    () => initialProjects || initialState.projects
  );
  const [items, setItems] = useState<GanttItem[]>(() => initialItems || initialState.items);

  // Commit-based Change History & Multi-function Right Sidebar (Detalles + Commits)
  const [showCommitsSidebar, setShowCommitsSidebar] = useState<boolean>(
    initialCommitsSidebarOpen
  );
  const [rightSidebarTab, setRightSidebarTab] = useState<RightSidebarTab>(initialRightSidebarTab);
  const [warningsSubTab, setWarningsSubTab] = useState<WarningsSubTab>('conflicts');
  const [focusedWarningTarget, setFocusedWarningTarget] = useState<FocusedWarningTarget | null>(null);

  useEffect(() => {
    if (!showCommitsSidebar || typeof document === 'undefined') return;
    const keepSelectors = [
      '[data-testid="right-side-panel"]',
      '[data-testid="toggle-commits-sidebar-btn"]',
      '[data-testid="header-conflicts-pill"]',
      '[data-testid="notes-unified-planning-header"]',
      '[data-task-row]',
      '[data-project-group]',
      '[data-timeline-task]',
      '[data-timeline-milestone]',
      '[data-project-summary-bar]',
      '[data-release-summary-bar]',
      '[data-report-row]',
      '[role="dialog"]',
    ].join(', ');
    const handleOutsideMouseDown = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (target?.closest(keepSelectors)) return;
      setShowCommitsSidebar(false);
    };
    document.addEventListener('mousedown', handleOutsideMouseDown);
    return () => document.removeEventListener('mousedown', handleOutsideMouseDown);
  }, [showCommitsSidebar]);
  const [comparedCommitIds, setComparedCommitIds] = useState<string[]>(() =>
    initialBaselineCommitId ? [initialBaselineCommitId] : []
  );
  const activeBaselineCommitId = comparedCommitIds[0] || null;
  const setActiveBaselineCommitId = (commitId: string | null) => {
    setComparedCommitIds(commitId ? [commitId] : []);
  };
  const handleToggleCompareCommit = (commitId: string) => {
    setComparedCommitIds((prev) => toggleComparedCommitId(prev, commitId, 2));
  };
  const handleClearCompareCommits = () => {
    setComparedCommitIds([]);
  };
  const [workCalendar, setWorkCalendar] = useState<WorkCalendarConfig>(() => {
    if (initialWorkCalendar) return initialWorkCalendar;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(WORK_CALENDAR_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed.workdaysOnly === 'boolean') {
            return {
              workdaysOnly: parsed.workdaysOnly,
              holidays: Array.isArray(parsed.holidays) ? parsed.holidays : [],
            };
          }
        }
      }
    } catch {}
    return { workdaysOnly: false, holidays: [] };
  });

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(WORK_CALENDAR_STORAGE_KEY, JSON.stringify(workCalendar));
      }
    } catch {}
  }, [workCalendar]);
  const [clearHistoryOnCommit, setClearHistoryOnCommit] = useState<boolean>(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(CLEAR_HISTORY_ON_COMMIT_STORAGE_KEY);
        if (raw === 'false') return false;
      }
    } catch {}
    return true;
  });

  const [exportBackupOptions, setExportBackupOptions] = useState<ExportBackupOptions>(() =>
    loadExportBackupOptions()
  );
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() => loadLastBackupAt());

  const handleChangeExportBackupOptions = (next: ExportBackupOptions) => {
    setExportBackupOptions(next);
    saveExportBackupOptions(next);
  };

  // One-time automatic cleanup of legacy redundant keys (scenarios v2 in IDB/LS, state v1 in LS)
  useEffect(() => {
    void cleanupLegacyStorageKeys();
  }, []);

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(
          CLEAR_HISTORY_ON_COMMIT_STORAGE_KEY,
          String(clearHistoryOnCommit)
        );
      }
    } catch {}
  }, [clearHistoryOnCommit]);

  const [commits, setCommits] = useState<PlanCommit[]>(() => {
    if (initialCommits) return initialCommits;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(IDB_KEY_COMMITS);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return parsed;
        }
      }
    } catch {}
    return [];
  });
  const [commitBaseline, setCommitBaseline] = useState<{
    items: GanttItem[];
    projects: GanttProject[];
  }>(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(IDB_KEY_COMMIT_BASELINE);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.items) && Array.isArray(parsed.projects)) {
            return parsed;
          }
        }
      }
    } catch {}
    return {
      items: (initialItems || initialState.items).map(sanitizeGanttItem),
      projects: (initialProjects || initialState.projects).map((p) => ({ ...p })),
    };
  });

  const commitsIdbReadyRef = useRef(!isIndexedDbAvailable());
  const commitsLenRef = useRef(commits.length);
  commitsLenRef.current = commits.length;
  const commitBaselineIdbReadyRef = useRef(!isIndexedDbAvailable());
  const commitBaselineDirtyRef = useRef(false);

  useEffect(() => {
    if (!isIndexedDbAvailable()) return;
    let cancelled = false;
    if (!initialCommits) {
      void migrateKeyFromLocalStorageToIdb<PlanCommit[]>(IDB_KEY_COMMITS, (raw) =>
        Array.isArray(raw) ? (raw as PlanCommit[]) : null
      ).then((res) => {
        if (cancelled) return;
        commitsIdbReadyRef.current = true;
        if (res.value && res.value.length > 0 && commitsLenRef.current === 0) {
          setCommits(res.value);
        }
      });
    } else {
      commitsIdbReadyRef.current = true;
    }

    void migrateKeyFromLocalStorageToIdb<{
      items: GanttItem[];
      projects: GanttProject[];
    }>(IDB_KEY_COMMIT_BASELINE, (raw) => {
      if (!raw || typeof raw !== 'object') return null;
      const obj = raw as { items?: unknown; projects?: unknown };
      if (!Array.isArray(obj.items) || !Array.isArray(obj.projects)) return null;
      return {
        items: (obj.items as GanttItem[]).map(sanitizeGanttItem),
        projects: (obj.projects as GanttProject[]).map((p) => ({ ...p })),
      };
    }).then((res) => {
      if (cancelled) return;
      commitBaselineIdbReadyRef.current = true;
      if (res.value && !commitBaselineDirtyRef.current) {
        setCommitBaseline(res.value);
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (isIndexedDbAvailable()) {
      if (!commitsIdbReadyRef.current && commits.length === 0) return;
      void idbSet(IDB_KEY_COMMITS, commits).then((ok) => {
        if (ok) {
          try {
            if (
              typeof window !== 'undefined' &&
              window.localStorage &&
              window.localStorage.getItem(IDB_KEY_COMMITS) !== null
            ) {
              window.localStorage.removeItem(IDB_KEY_COMMITS);
            }
          } catch {}
        }
      });
      return;
    }

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(IDB_KEY_COMMITS, JSON.stringify(commits));
      }
    } catch {}
  }, [commits]);

  useEffect(() => {
    if (isIndexedDbAvailable()) {
      if (!commitBaselineIdbReadyRef.current && !commitBaselineDirtyRef.current) return;
      void idbSet(IDB_KEY_COMMIT_BASELINE, commitBaseline).then((ok) => {
        if (ok) {
          try {
            if (
              typeof window !== 'undefined' &&
              window.localStorage &&
              window.localStorage.getItem(IDB_KEY_COMMIT_BASELINE) !== null
            ) {
              window.localStorage.removeItem(IDB_KEY_COMMIT_BASELINE);
            }
          } catch {}
        }
      });
      return;
    }

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(IDB_KEY_COMMIT_BASELINE, JSON.stringify(commitBaseline));
      }
    } catch {}
  }, [commitBaseline]);

  const [history, setHistory] = useState<PlanHistoryEntry[]>(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed;
          }
        }
      }
    } catch {}
    const now = new Date();
    return [
      {
        id: 'hist-init',
        timestamp: now.toISOString(),
        formattedDate: now.toLocaleString('es-ES', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        actionType: 'initial_state',
        actionLabel: 'Inicio',
        description: 'Estado inicial cargado',
        itemsCount: initialState.items.length,
        projectsCount: initialState.projects.length,
        snapshot: {
          items: initialState.items,
          projects: initialState.projects,
        },
      },
    ];
  });

  const [historyIndex, setHistoryIndex] = useState<number>(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(HISTORY_INDEX_STORAGE_KEY);
        if (raw !== null) {
          const idx = parseInt(raw, 10);
          if (!isNaN(idx) && idx >= 0) return idx;
        }
      }
    } catch {}
    return 0;
  });

  const historyIdbReadyRef = useRef(!isIndexedDbAvailable());
  const historyLenRef = useRef(history.length);
  historyLenRef.current = history.length;

  useEffect(() => {
    if (!isIndexedDbAvailable()) return;
    let cancelled = false;
    void migrateKeyFromLocalStorageToIdb<PlanHistoryEntry[]>(HISTORY_STORAGE_KEY).then(
      (res) => {
        if (cancelled) return;
        historyIdbReadyRef.current = true;
        if (
          res.value &&
          Array.isArray(res.value) &&
          res.value.length > 0 &&
          historyLenRef.current <= 1
        ) {
          setHistory(res.value);
          try {
            const rawIdx = window.localStorage?.getItem(HISTORY_INDEX_STORAGE_KEY);
            const parsedIdx = rawIdx !== null ? parseInt(rawIdx, 10) : NaN;
            setHistoryIndex(
              !Number.isNaN(parsedIdx) && parsedIdx >= 0
                ? Math.min(parsedIdx, res.value.length - 1)
                : res.value.length - 1
            );
          } catch {
            setHistoryIndex(res.value.length - 1);
          }
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const slice = history.slice(-80);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(
          HISTORY_INDEX_STORAGE_KEY,
          String(Math.min(historyIndex, slice.length - 1))
        );
      }
    } catch {}

    if (isIndexedDbAvailable()) {
      if (!historyIdbReadyRef.current && history.length <= 1) return;
      void idbSet(HISTORY_STORAGE_KEY, slice).then((ok) => {
        if (ok) {
          try {
            if (
              typeof window !== 'undefined' &&
              window.localStorage &&
              window.localStorage.getItem(HISTORY_STORAGE_KEY) !== null
            ) {
              window.localStorage.removeItem(HISTORY_STORAGE_KEY);
            }
          } catch {}
        }
      });
      return;
    }

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const compacted = compactLocalStorageHistoryFallback(slice, 512 * 1024);
        if (compacted) {
          window.localStorage.setItem(HISTORY_STORAGE_KEY, compacted);
        }
      }
    } catch {}
  }, [history, historyIndex]);

  const lastEditRef = useRef<{ id: string; time: number; type: string } | null>(null);
  const latestReportsLayoutRef = useRef<ReportsLayoutSnapshot | undefined>(undefined);

  const cloneReportsLayout = (
    layout?: ReportsLayoutSnapshot
  ): ReportsLayoutSnapshot | undefined => {
    if (!layout) return undefined;
    return {
      colOrderByTab: Object.fromEntries(
        Object.entries(layout.colOrderByTab || {}).map(([k, v]) => [k, [...v]])
      ),
      hiddenColsByTab: Object.fromEntries(
        Object.entries(layout.hiddenColsByTab || {}).map(([k, v]) => [k, { ...v }])
      ),
      colWidthsByTab: Object.fromEntries(
        Object.entries(layout.colWidthsByTab || {}).map(([k, v]) => [k, { ...v }])
      ),
      activePresetByTab: { ...(layout.activePresetByTab || {}) },
    };
  };

  const cloneReleases = (list?: Release[]): Release[] | undefined => {
    if (!list) return undefined;
    return list.map((r) => ({
      ...r,
      milestones: Array.isArray(r.milestones)
        ? r.milestones.map((m) => ({ ...m }))
        : [],
      projectIds: Array.isArray(r.projectIds) ? [...r.projectIds] : undefined,
    }));
  };

  const persistAndSyncReportsLayout = (layout: ReportsLayoutSnapshot) => {
    const cloned = cloneReportsLayout(layout);
    if (!cloned) return;
    latestReportsLayoutRef.current = cloned;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(
          'ganttflow_reports_col_order_v1',
          JSON.stringify(cloned.colOrderByTab)
        );
        window.localStorage.setItem(
          'ganttflow_reports_hidden_cols_v1',
          JSON.stringify(cloned.hiddenColsByTab)
        );
        window.localStorage.setItem(
          'ganttflow_reports_col_widths_v1',
          JSON.stringify(cloned.colWidthsByTab)
        );
        const activeCronoPreset = cloned.activePresetByTab?.cronograma;
        if (activeCronoPreset) {
          window.localStorage.setItem('ganttflow_reports_active_preset_v1', activeCronoPreset);
        }
      }
    } catch {}
  };

  const recordPlanChange = (
    actionType: PlanHistoryActionType,
    actionLabel: string,
    description: string,
    nextItems: GanttItem[],
    nextProjects: GanttProject[],
    targetId?: string,
    options?: {
      releases?: Release[];
      prevReleases?: Release[];
      reportsLayout?: ReportsLayoutSnapshot;
      prevReportsLayout?: ReportsLayoutSnapshot;
      dismissedDuplicateKeys?: string[];
      prevDismissedDuplicateKeys?: string[];
    }
  ) => {
    const now = Date.now();
    const nowDate = new Date(now);
    const formattedDate = nowDate.toLocaleString('es-ES', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    const snapshotReleases = cloneReleases(options?.releases ?? releases);
    const snapshotLayout = cloneReportsLayout(
      options?.reportsLayout ?? latestReportsLayoutRef.current
    );
    const snapshotDismissedDupes = [
      ...(options?.dismissedDuplicateKeys ?? dismissedDuplicateKeys),
    ];
    if (options?.reportsLayout) {
      latestReportsLayoutRef.current = cloneReportsLayout(options.reportsLayout);
    }

    if (
      targetId &&
      actionType === 'edit_item' &&
      lastEditRef.current &&
      lastEditRef.current.id === targetId &&
      now - lastEditRef.current.time < 800
    ) {
      lastEditRef.current.time = now;
      setHistory((prev) => {
        const copy = [...prev];
        const cur = copy[historyIndex];
        if (cur) {
          copy[historyIndex] = {
            ...cur,
            description,
            timestamp: nowDate.toISOString(),
            formattedDate,
            snapshot: {
              items: nextItems.map(sanitizeGanttItem),
              projects: nextProjects.map((p) => ({ ...p })),
              ...(snapshotReleases ? { releases: snapshotReleases } : {}),
              ...(snapshotLayout ? { reportsLayout: snapshotLayout } : {}),
              dismissedDuplicateKeys: snapshotDismissedDupes,
            },
          };
        }
        return copy;
      });
      return;
    }

    if (targetId) {
      lastEditRef.current = { id: targetId, time: now, type: actionType };
    } else {
      lastEditRef.current = null;
    }

    const newEntry: PlanHistoryEntry = {
      id: `hist-${now}-${Math.random().toString(36).substring(2, 6)}`,
      timestamp: nowDate.toISOString(),
      formattedDate,
      actionType,
      actionLabel,
      description,
      itemsCount: nextItems.length,
      projectsCount: nextProjects.length,
      snapshot: {
        items: nextItems.map(sanitizeGanttItem),
        projects: nextProjects.map((p) => ({ ...p })),
        ...(snapshotReleases ? { releases: snapshotReleases } : {}),
        ...(snapshotLayout ? { reportsLayout: snapshotLayout } : {}),
        dismissedDuplicateKeys: snapshotDismissedDupes,
      },
    };

    setHistory((prev) => {
      const base = prev.slice(0, historyIndex + 1);
      if (base.length > 0) {
        const prevEntry = base[base.length - 1];
        const needsLayoutBaseline =
          options?.prevReportsLayout && !prevEntry.snapshot.reportsLayout;
        const needsReleasesBaseline =
          options?.prevReleases && !prevEntry.snapshot.releases;
        const needsDupesBaseline =
          options?.prevDismissedDuplicateKeys &&
          !prevEntry.snapshot.dismissedDuplicateKeys;
        if (needsLayoutBaseline || needsReleasesBaseline || needsDupesBaseline) {
          base[base.length - 1] = {
            ...prevEntry,
            snapshot: {
              ...prevEntry.snapshot,
              ...(needsReleasesBaseline
                ? { releases: cloneReleases(options?.prevReleases) }
                : {}),
              ...(needsLayoutBaseline
                ? { reportsLayout: cloneReportsLayout(options?.prevReportsLayout) }
                : {}),
              ...(needsDupesBaseline
                ? { dismissedDuplicateKeys: [...(options?.prevDismissedDuplicateKeys || [])] }
                : {}),
            },
          };
        }
      }
      const next = [...base, newEntry];
      if (next.length > 80) {
        return next.slice(next.length - 80);
      }
      return next;
    });
    setHistoryIndex((prev) => Math.min(prev + 1, 79));
  };

  const handleUpdateReleasesWithHistory = (
    nextOrUpdater: React.SetStateAction<Release[]>,
    description = 'Actualizar catálogo de releases'
  ) => {
    const nextReleases =
      typeof nextOrUpdater === 'function' ? nextOrUpdater(releases) : nextOrUpdater;
    setReleases(nextReleases);
    recordPlanChange(
      'edit_release',
      'Releases',
      description,
      items,
      effectiveProjects,
      undefined,
      {
        releases: nextReleases,
        prevReleases: releases,
      }
    );
  };

  const canUndo = historyIndex > 0;
  const canRedo = historyIndex < history.length - 1;

  const handleUndo = () => {
    if (historyIndex <= 0) return;
    const targetIndex = historyIndex - 1;
    const target = history[targetIndex];
    if (!target) return;

    setItems(target.snapshot.items.map(sanitizeGanttItem));
    setProjects(target.snapshot.projects.map((p) => ({ ...p })));
    if (target.snapshot.releases) {
      setReleases(cloneReleases(target.snapshot.releases) || releases);
    }
    if (target.snapshot.reportsLayout) {
      persistAndSyncReportsLayout(target.snapshot.reportsLayout);
    }
    if (Array.isArray(target.snapshot.dismissedDuplicateKeys)) {
      setDismissedDuplicateKeys([...target.snapshot.dismissedDuplicateKeys]);
    }
    setHistoryIndex(targetIndex);
    const currentDesc = history[historyIndex]?.description || 'Modificación';
    showToast(`Deshecho: ${currentDesc}`);
  };

  const handleRedo = () => {
    if (historyIndex >= history.length - 1) return;
    const targetIndex = historyIndex + 1;
    const target = history[targetIndex];
    if (!target) return;

    setItems(target.snapshot.items.map(sanitizeGanttItem));
    setProjects(target.snapshot.projects.map((p) => ({ ...p })));
    if (target.snapshot.releases) {
      setReleases(cloneReleases(target.snapshot.releases) || releases);
    }
    if (target.snapshot.reportsLayout) {
      persistAndSyncReportsLayout(target.snapshot.reportsLayout);
    }
    if (Array.isArray(target.snapshot.dismissedDuplicateKeys)) {
      setDismissedDuplicateKeys([...target.snapshot.dismissedDuplicateKeys]);
    }
    setHistoryIndex(targetIndex);
    showToast(`Rehecho: ${target.description}`);
  };

  const handleRestoreSnapshot = (entry: PlanHistoryEntry, index: number) => {
    setItems(entry.snapshot.items.map(sanitizeGanttItem));
    setProjects(entry.snapshot.projects.map((p) => ({ ...p })));
    if (entry.snapshot.releases) {
      setReleases(cloneReleases(entry.snapshot.releases) || releases);
    }
    if (entry.snapshot.reportsLayout) {
      persistAndSyncReportsLayout(entry.snapshot.reportsLayout);
    }
    if (Array.isArray(entry.snapshot.dismissedDuplicateKeys)) {
      setDismissedDuplicateKeys([...entry.snapshot.dismissedDuplicateKeys]);
    }
    setHistoryIndex(index);
    showToast(`Plan restaurado a la versión #${index + 1} (${entry.formattedDate})`);
  };

  const handleRevertHistoryEntry = (entry: PlanHistoryEntry, index: number) => {
    if (index <= 0 || !history[index - 1]) {
      showToast('El estado inicial no se puede deshacer de forma individual.');
      return;
    }
    const prevSnapshot = history[index - 1].snapshot;
    const result = revertHistoryEntry({
      prevSnapshot,
      entrySnapshot: entry.snapshot,
      currentItems: items,
      currentProjects: effectiveProjects,
      currentReleases: releases,
      currentDismissedDuplicateKeys: dismissedDuplicateKeys,
      actionType: entry.actionType,
    });
    if (result.revertedCount === 0) {
      showToast(`El cambio #${index + 1} ya no tiene efecto pendiente en el plan actual.`);
      return;
    }
    setItems(result.items);
    setProjects(result.projects);
    if (result.releases) {
      setReleases(result.releases);
    }
    if (result.reportsLayout) {
      persistAndSyncReportsLayout(result.reportsLayout);
    }
    if (result.dismissedDuplicateKeys) {
      setDismissedDuplicateKeys(result.dismissedDuplicateKeys);
    }
    recordPlanChange(
      'restore_snapshot',
      'Deshacer cambio',
      `Deshacer cambio #${index + 1}: ${entry.description}`,
      result.items,
      result.projects,
      undefined,
      {
        ...(result.releases ? { releases: result.releases, prevReleases: releases } : {}),
        ...(result.reportsLayout
          ? {
              reportsLayout: result.reportsLayout,
              prevReportsLayout: latestReportsLayoutRef.current,
            }
          : {}),
        ...(result.dismissedDuplicateKeys
          ? {
              dismissedDuplicateKeys: result.dismissedDuplicateKeys,
              prevDismissedDuplicateKeys: dismissedDuplicateKeys,
            }
          : {}),
      }
    );
    showToast(`Cambio #${index + 1} deshecho: ${entry.description}`);
  };

  const handleClearHistory = () => {
    const now = new Date();
    const resetEntry: PlanHistoryEntry = {
      id: `hist-reset-${Date.now()}`,
      timestamp: now.toISOString(),
      formattedDate: now.toLocaleString('es-ES', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
      actionType: 'initial_state',
      actionLabel: 'Reinicio',
      description: 'Historial reiniciado al estado actual',
      itemsCount: items.length,
      projectsCount: effectiveProjects.length,
      snapshot: {
        items: items.map(sanitizeGanttItem),
        projects: effectiveProjects.map((p) => ({ ...p })),
      },
    };
    setHistory([resetEntry]);
    setHistoryIndex(0);
    showToast('Historial reiniciado correctamente');
  };

  const handleClearCommits = () => {
    setCommits([]);
    showToast('Commits antiguos eliminados (línea base conservada)');
  };

  useEffect(() => {
    try {
      localStorage.setItem('ganttflow_show_table', String(showTable));
    } catch {}
  }, [showTable]);

  // Cross-browser-tab safety sync: if user opens 2 browser tabs side-by-side, live-sync data changes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleStorageSync = (e: StorageEvent) => {
      if (!e.newValue) return;
      try {
        if (e.key === STORAGE_KEY) {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed.projects)) {
            setProjects(parsed.projects.map((p: Partial<GanttProject>, idx: number) => sanitizeProject(p, idx + 1)));
          }
          if (Array.isArray(parsed.items)) {
            setItems(parsed.items.map((it: Partial<GanttItem>) => sanitizeGanttItem(it)));
          }
        } else if (e.key === RELEASES_STORAGE_KEY) {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) {
            setReleases(parsed);
          }
        }
      } catch {}
    };
    window.addEventListener('storage', handleStorageSync);
    return () => window.removeEventListener('storage', handleStorageSync);
  }, []);

  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>(() => {
    if (Array.isArray(initialSelectedProjectIds)) {
      return initialSelectedProjectIds;
    }
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(SELECTED_PROJECTS_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            const validIds = parsed.filter((id) =>
              initialState.projects.some((p) => p.id === id)
            );
            const allKnown = initialState.projects.every((p) => parsed.includes(p.id));
            if (allKnown && validIds.length > 0) {
              return validIds;
            }
            const unrecorded = initialState.projects
              .filter((p) => !parsed.includes(p.id))
              .map((p) => p.id);
            const combined = [...validIds, ...unrecorded];
            if (combined.length > 0) {
              return combined;
            }
          }
        }
      }
    } catch {}
    return initialState.projects.map((p) => p.id);
  });

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ganttflow_theme') === 'dark';
    } catch {
      return false;
    }
  });

  const hasSavedDayWidthRef = useRef<boolean>(false);
  const [dayWidth, setDayWidth] = useState<number>(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem('ganttflow_day_width');
        if (raw !== null) {
          const parsed = Number(raw);
          if (Number.isFinite(parsed) && parsed >= 4 && parsed <= 180) {
            hasSavedDayWidthRef.current = true;
            return parsed;
          }
        }
      }
    } catch {}
    const fit = computeFitToProjectScale(initialState.items, 980);
    return fit.spanDays > 45 ? fit.dayWidth : DEFAULT_DAY_WIDTH;
  });
  const [zoom, setZoom] = useState<ZoomLevel>(() => {
    const matched = resolveZoomPresetFromDayWidth(dayWidth);
    return matched !== 'custom' ? matched : 'day';
  });
  const [showCriticalPath, setShowCriticalPath] = useState<boolean>(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const saved = window.localStorage.getItem('ganttflow_show_critical_path');
        if (saved !== null) return saved !== 'false';
      }
    } catch {}
    return true;
  });
  const [showCpmFloat, setShowCpmFloat] = useState<boolean>(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const saved = window.localStorage.getItem('ganttflow_show_cpm_float');
        if (saved !== null) return saved === 'true';
      }
    } catch {}
    return false;
  });
  const [autoCascade, setAutoCascade] = useState<boolean>(true);
  const [groupByProject, setGroupByProject] = useState<boolean>(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const saved = window.localStorage.getItem('ganttflow_group_by_project');
        if (saved !== null) return saved !== 'false';
      }
    } catch {}
    return true;
  });
  const [selectedProjectId, setSelectedProjectId] = useState<string>('all');
  const [arrowVisibility, setArrowVisibility] = useState<ArrowVisibility>(() => {
    try {
      const saved = localStorage.getItem('ganttflow_arrow_visibility');
      if (saved === 'all' || saved === 'hover' || saved === 'critical' || saved === 'none') {
        return saved as ArrowVisibility;
      }
    } catch {}
    return 'all';
  });

  useEffect(() => {
    try {
      localStorage.setItem('ganttflow_day_width', String(dayWidth));
    } catch {}
  }, [dayWidth]);

  useEffect(() => {
    try {
      localStorage.setItem('ganttflow_show_critical_path', String(showCriticalPath));
    } catch {}
  }, [showCriticalPath]);

  useEffect(() => {
    try {
      localStorage.setItem('ganttflow_show_cpm_float', String(showCpmFloat));
    } catch {}
  }, [showCpmFloat]);

  useEffect(() => {
    try {
      localStorage.setItem('ganttflow_group_by_project', String(groupByProject));
    } catch {}
  }, [groupByProject]);

  useEffect(() => {
    try {
      localStorage.setItem('ganttflow_arrow_visibility', arrowVisibility);
    } catch {}
  }, [arrowVisibility]);

  useEffect(() => {
    try {
      localStorage.setItem(
        SELECTED_PROJECTS_STORAGE_KEY,
        JSON.stringify(selectedProjectIds)
      );
    } catch {}
  }, [selectedProjectIds]);

  // Releases state & configurations
  const [releases, setReleases] = useState<Release[]>(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(RELEASES_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed;
          }
        }
      }
    } catch {}
    return DEFAULT_PREDEFINED_RELEASES;
  });

  const [releaseGuideVisibility, setReleaseGuideVisibility] = useState<ReleaseGuideVisibility>(() => {
    if (initialReleaseGuideVisibility) return initialReleaseGuideVisibility;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const saved = window.localStorage.getItem(RELEASE_GUIDE_VISIBILITY_KEY);
        if (saved === 'selected' || saved === 'assigned' || saved === 'all' || saved === 'none') {
          return saved as ReleaseGuideVisibility;
        }
      }
    } catch {}
    return 'selected';
  });

  const [groupingMode, setGroupingMode] = useState<GroupingMode>(() => {
    if (initialGroupingMode) return initialGroupingMode;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const saved = window.localStorage.getItem('ganttflow_grouping_mode');
        if (saved === 'release' || saved === 'project') return saved;
      }
    } catch {}
    return 'release';
  });

  useEffect(() => {
    try {
      localStorage.setItem('ganttflow_grouping_mode', groupingMode);
    } catch {}
  }, [groupingMode]);

  const [showReleasesModal, setShowReleasesModal] = useState<boolean>(initialReleasesModalOpen || false);
  const [settingsCategory, setSettingsCategory] = useState<SettingsCategory>(
    initialProjectMenuOpen ? 'projects' : 'general'
  );
  const openSettings = (category: SettingsCategory = 'general') => {
    setSettingsCategory(category);
    setShowSettingsModal(true);
  };

  useEffect(() => {
    try {
      localStorage.setItem(RELEASES_STORAGE_KEY, JSON.stringify(releases));
    } catch {}
  }, [releases]);

  const activeBaselineCommit = useMemo(
    () => (activeBaselineCommitId ? commits.find((c) => c.id === activeBaselineCommitId) || null : null),
    [commits, activeBaselineCommitId]
  );

  const twoWayCommitComparison = useMemo(
    () => compareTwoCommits(commits, comparedCommitIds, releases),
    [commits, comparedCommitIds, releases]
  );

  const baselineSnapshot = useMemo(() => {
    if (twoWayCommitComparison) {
      return {
        label: `${twoWayCommitComparison.baseCommit.message} → ${twoWayCommitComparison.targetCommit.message}`,
        items: twoWayCommitComparison.baseCommit.snapshot.items,
      };
    }
    return activeBaselineCommit
      ? {
          label: activeBaselineCommit.message,
          items: activeBaselineCommit.snapshot.items,
        }
      : null;
  }, [activeBaselineCommit, twoWayCommitComparison]);

  const pendingCommitChanges = useMemo(
    () =>
      computeHistoryEntryDiff(
        commitBaseline,
        {
          items: items.map(sanitizeGanttItem),
          projects: projects.map((p) => ({ ...p })),
        },
        releases
      ),
    [commitBaseline, items, projects, releases]
  );

  const handleCreateCommit = (commitMessage: string) => {
    const trimmed = commitMessage.trim();
    if (!trimmed || pendingCommitChanges.length === 0) return;
    const nowDate = new Date();
    const formattedDate = nowDate.toLocaleString('es-ES', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    const snapshot = {
      items: items.map(sanitizeGanttItem),
      projects: projects.map((p) => ({ ...p })),
    };
    const changesCount = pendingCommitChanges.reduce(
      (acc, ec) => acc + Math.max(1, ec.changes.length),
      0
    );
    const newCommit: PlanCommit = {
      id: `commit-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      timestamp: nowDate.toISOString(),
      formattedDate,
      message: trimmed,
      itemsCount: snapshot.items.length,
      projectsCount: snapshot.projects.length,
      changesCount,
      entityChanges: pendingCommitChanges,
      snapshot,
    };
    setCommits((prev) => [newCommit, ...prev]);
    commitBaselineDirtyRef.current = true;
    setCommitBaseline(snapshot);

    if (clearHistoryOnCommit) {
      const resetEntry: PlanHistoryEntry = {
        id: `hist-commit-${Date.now()}`,
        timestamp: nowDate.toISOString(),
        formattedDate: nowDate.toLocaleString('es-ES', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        actionType: 'initial_state',
        actionLabel: 'Commit',
        description: `Historial reiniciado tras commit: «${trimmed}»`,
        itemsCount: snapshot.items.length,
        projectsCount: snapshot.projects.length,
        snapshot: {
          items: snapshot.items,
          projects: snapshot.projects,
          releases: cloneReleases(releases),
          reportsLayout: cloneReportsLayout(latestReportsLayoutRef.current),
          dismissedDuplicateKeys: [...dismissedDuplicateKeys],
        },
      };
      setHistory([resetEntry]);
      setHistoryIndex(0);
      showToast(`Commit «${trimmed}» guardado e historial de cambios reiniciado`);
    } else {
      showToast(`Commit «${trimmed}» guardado`);
    }
  };

  const handleRestoreCommit = (commit: PlanCommit) => {
    const restoredItems = commit.snapshot.items.map(sanitizeGanttItem);
    const restoredProjects = commit.snapshot.projects.map((p) => ({ ...p }));
    setItems(restoredItems);
    setProjects(restoredProjects);
    commitBaselineDirtyRef.current = true;
    setCommitBaseline({
      items: restoredItems.map(sanitizeGanttItem),
      projects: restoredProjects.map((p) => ({ ...p })),
    });
    recordPlanChange(
      'restore_snapshot',
      'Restaurar Commit',
      `Plan restaurado al commit: «${commit.message}»`,
      restoredItems,
      restoredProjects
    );
  };

  useEffect(() => {
    try {
      localStorage.setItem(RELEASE_GUIDE_VISIBILITY_KEY, releaseGuideVisibility);
    } catch {}
  }, [releaseGuideVisibility]);

  useEffect(() => {
    try {
      localStorage.setItem(GROUPING_MODE_KEY, 'release');
    } catch {}
  }, []);

  // Horizontal task row separation lines visibility (persisted in localStorage)
  const [showRowSeparators, setShowRowSeparators] = useState<boolean>(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const saved = window.localStorage.getItem('ganttflow_show_row_separators');
        return saved !== null ? saved === 'true' : true;
      }
    } catch {}
    return true;
  });

  useEffect(() => {
    try {
      localStorage.setItem('ganttflow_show_row_separators', String(showRowSeparators));
    } catch {}
  }, [showRowSeparators]);

  // Weekend column shading visibility (persisted in localStorage, default false for clean background)
  const [showWeekendShading, setShowWeekendShading] = useState<boolean>(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const saved = window.localStorage.getItem('ganttflow_show_weekend_shading');
        return saved !== null ? saved === 'true' : false;
      }
    } catch {}
    return false;
  });

  useEffect(() => {
    try {
      localStorage.setItem('ganttflow_show_weekend_shading', String(showWeekendShading));
    } catch {}
  }, [showWeekendShading]);

  // Hidden Releases (persisted in localStorage)
  const [hiddenReleaseIds, setHiddenReleaseIds] = useState<string[]>(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(HIDDEN_RELEASES_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return parsed;
        }
      }
    } catch {}
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(HIDDEN_RELEASES_STORAGE_KEY, JSON.stringify(hiddenReleaseIds));
    } catch {}
  }, [hiddenReleaseIds]);

  const handleToggleHideRelease = (releaseId: string) => {
    setHiddenReleaseIds((prev) => {
      const isHidden = prev.includes(releaseId);
      const next = isHidden ? prev.filter((id) => id !== releaseId) : [...prev, releaseId];
      const rel = releases.find((r) => r.id === releaseId);
      showToast(
        isHidden
          ? `Release '${rel?.code || releaseId}' ahora es visible con sus proyectos.`
          : `Release '${rel?.code || releaseId}' y sus proyectos asociados han sido ocultados.`
      );
      return next;
    });
  };

  const handleResetHiddenReleases = () => {
    setHiddenReleaseIds([]);
    showToast('Se ha restablecido la visibilidad de todas las releases y proyectos.');
  };

  // Text Truncation Limit state & persistence
  const [truncateCharLimit, setTruncateCharLimit] = useState<number>(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const saved = window.localStorage.getItem(TRUNCATE_LIMIT_STORAGE_KEY);
        if (saved) {
          const num = parseInt(saved, 10);
          if (Number.isFinite(num) && num >= 5 && num <= 200) return num;
        }
      }
    } catch {}
    return DEFAULT_TRUNCATE_CHAR_LIMIT;
  });

  useEffect(() => {
    try {
      localStorage.setItem(TRUNCATE_LIMIT_STORAGE_KEY, String(truncateCharLimit));
    } catch {}
  }, [truncateCharLimit]);

  const [antiDuplicateConfig, setAntiDuplicateConfig] = useState<AntiDuplicateConfig>(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(ANTI_DUPLICATE_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          return {
            enabled: parsed.enabled !== false,
            sensitivity:
              typeof parsed.sensitivity === 'number' &&
              parsed.sensitivity >= 0.25 &&
              parsed.sensitivity <= 0.9
                ? parsed.sensitivity
                : DEFAULT_ANTI_DUPLICATE_CONFIG.sensitivity,
            checkProjects: parsed.checkProjects !== false,
            checkTasks: parsed.checkTasks !== false,
          };
        }
      }
    } catch {}
    return { ...DEFAULT_ANTI_DUPLICATE_CONFIG };
  });

  useEffect(() => {
    try {
      localStorage.setItem(ANTI_DUPLICATE_STORAGE_KEY, JSON.stringify(antiDuplicateConfig));
    } catch {}
  }, [antiDuplicateConfig]);

  const [ticketTypeRules, setTicketTypeRules] = useState<TicketTypeRule[]>(() =>
    loadTicketTypeRules()
  );
  useEffect(() => {
    saveTicketTypeRules(ticketTypeRules);
  }, [ticketTypeRules]);

  const DISMISSED_DUPLICATES_STORAGE_KEY = 'ganttflow_dismissed_duplicates_v1';
  const [dismissedDuplicateKeys, setDismissedDuplicateKeys] = useState<string[]>(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(DISMISSED_DUPLICATES_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            return parsed.filter((k): k is string => typeof k === 'string');
          }
        }
      }
    } catch {}
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(
        DISMISSED_DUPLICATES_STORAGE_KEY,
        JSON.stringify(dismissedDuplicateKeys)
      );
    } catch {}
  }, [dismissedDuplicateKeys]);

  // Duplicate detection is surfaced non-intrusively via the header badge & Duplicados tab
  const warnIfPotentialDuplicate = (
    _kind: 'project' | 'task',
    _candidateName: string,
    _excludeId?: string,
    _projectId?: string
  ) => {};

  const [showSettingsModal, setShowSettingsModal] = useState<boolean>(
    Boolean(initialSettingsOpen || initialProjectMenuOpen)
  );
  const [showContextualHelp, setShowContextualHelp] = useState<boolean>(false);
  const [showReleaseNotesModal, setShowReleaseNotesModal] = useState<boolean>(false);

  // Focus Mode state
  const [isFocusMode, setIsFocusMode] = useState<boolean>(false);
  const [focusEntity, setFocusEntity] = useState<FocusEntity | null>(null);
  const [selectedEntity, setSelectedEntity] = useState<FocusEntity | null>(null);

  const handleExitFocusMode = () => {
    setIsFocusMode(false);
    setFocusEntity(null);
    showToast('Modo Enfoque desactivado: mostrando todos los elementos.');
  };

  const handleSetFocusEntity = (entity: FocusEntity | null) => {
    if (!entity) {
      handleExitFocusMode();
      return;
    }
    // Si ya estamos en modo enfoque para la MISMA entidad, salir de enfoque
    if (isFocusMode && focusEntity?.type === entity.type && focusEntity?.id === entity.id) {
      handleExitFocusMode();
      return;
    }
    setFocusEntity(entity);
    setIsFocusMode(true);
    showToast(
      `Modo Enfoque activado en ${
        entity.type === 'task'
          ? 'tarea'
          : entity.type === 'project'
          ? 'proyecto'
          : 'release'
      }: '${entity.name || entity.id}'`
    );
  };

  // Platform Filter state ('all' | 'iOS' | 'Android' | 'iOS/Android')
  const [selectedPlatform, setSelectedPlatform] = useState<
    'all' | 'iOS' | 'Android' | 'iOS/Android'
  >('all');

  const [scenarioSavedToast, setScenarioSavedToast] = useState<string | null>(null);
  const [appLockedAlert, setAppLockedAlert] = useState<{
    project: GanttProject;
    attemptedAction?: string;
  } | null>(null);
  const [pendingProjectMerge, setPendingProjectMerge] = useState<{
    source: GanttProject;
    target: GanttProject;
    conflicts: ProjectMergeConflicts;
  } | null>(null);

  // Minimalist UI toggles and menus
  const [showMetricsDrawer, setShowMetricsDrawer] = useState<boolean>(false);
  const [createProjectModalOpen, setCreateProjectModalOpen] = useState<boolean>(false);
  const [headerWizardOpen, setHeaderWizardOpen] = useState<boolean>(false);
  const [newProjectFormName, setNewProjectFormName] = useState<string>('');
  const [newProjectFormReleaseId, setNewProjectFormReleaseId] = useState<string>('');
  const [newProjectFormColor, setNewProjectFormColor] = useState<string>('indigo');
  const [newProjectFormPlatform, setNewProjectFormPlatform] = useState<ProjectPlatform>('iOS/Android');
  const [newProjectFormAlertLevel, setNewProjectFormAlertLevel] = useState<ProjectAlertLevel>(0);

  const metricsDrawerRef = useRef<HTMLDivElement>(null);
  const metricsToggleBtnRef = useRef<HTMLButtonElement>(null);
  const handleExportJSONRef = useRef<() => void>(() => {});
  const panelShortcutsRef = useRef({
    showSettingsModal: false,
    showReleasesModal: false,
    showReleaseNotesModal: false,
    showMetricsDrawer: false,
    showCommitsSidebar: false,
    selectedEntity: null as FocusEntity | null,
  });
  panelShortcutsRef.current = {
    showSettingsModal,
    showReleasesModal,
    showReleaseNotesModal,
    showMetricsDrawer,
    showCommitsSidebar,
    selectedEntity,
  };

  useEffect(() => {
    const handleGlobalClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        showMetricsDrawer &&
        metricsDrawerRef.current &&
        !metricsDrawerRef.current.contains(target) &&
        metricsToggleBtnRef.current &&
        !metricsToggleBtnRef.current.contains(target)
      ) {
        setShowMetricsDrawer(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        const st = panelShortcutsRef.current;
        if (createProjectModalOpen) {
          e.preventDefault();
          e.stopPropagation();
          setCreateProjectModalOpen(false);
          return;
        }
        if (
          st.showMetricsDrawer ||
          st.showSettingsModal ||
          st.showReleasesModal ||
          st.showReleaseNotesModal
        ) {
          setShowMetricsDrawer(false);
          setShowSettingsModal(false);
          setShowReleasesModal(false);
          setShowReleaseNotesModal(false);
          return;
        }
        if (isFocusMode) {
          handleExitFocusMode();
          return;
        }
        if (st.showCommitsSidebar) {
          setShowCommitsSidebar(false);
          return;
        }
        if (st.selectedEntity) {
          setSelectedEntity(null);
          return;
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleExportJSONRef.current();
        return;
      }

      // Universal Search: Cmd+F / Ctrl+F (plus Cmd+Shift+F / Ctrl+Shift+F / Alt+Shift+F)
      if (
        (((e.metaKey || e.ctrlKey) && !e.altKey) ||
          (e.altKey && e.shiftKey && !e.metaKey && !e.ctrlKey)) &&
        e.key.toLowerCase() === 'f'
      ) {
        e.preventDefault();
        setShowSettingsModal(false);
        openUniversalSearch();
        return;
      }

      // Option+Tab (next tab) / Shift+Option+Tab (previous tab) — bidirectional wrap-around
      if (
        e.altKey &&
        !e.metaKey &&
        !e.ctrlKey &&
        (e.key === 'Tab' || e.code === 'Tab') &&
        !document.querySelector('[role="dialog"]')
      ) {
        e.preventDefault();
        selectRelativeTabRef.current(e.shiftKey ? -1 : 1);
        return;
      }

      const target = e.target as HTMLElement | null;
      const isTextInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          Boolean(target.closest?.('.ProseMirror, [contenteditable="true"]')));

      if (!isTextInput) {
        const isMac =
          typeof navigator !== 'undefined' &&
          /Mac|iPod|iPhone|iPad/.test(navigator.platform);
        const isCmdOrCtrl = isMac ? e.metaKey : e.ctrlKey;
        const keyLower = e.key.toLowerCase();

        if (currentViewRef.current !== 'notes') {
          if (isCmdOrCtrl && keyLower === 'z') {
            if (e.shiftKey) {
              e.preventDefault();
              handleRedo();
            } else {
              e.preventDefault();
              handleUndo();
            }
            return;
          } else if (isCmdOrCtrl && keyLower === 'y') {
            e.preventDefault();
            handleRedo();
            return;
          }
        }

        const altDigitMatch =
          e.altKey && !e.metaKey && !e.ctrlKey
            ? e.key >= '1' && e.key <= '9'
              ? Number(e.key)
              : /^Digit([1-9])$/.test(e.code)
              ? Number(e.code.slice(5))
              : null
            : null;
        if (altDigitMatch !== null) {
          e.preventDefault();
          selectTabByIndexRef.current(altDigitMatch - 1);
          return;
        }

        // Single-key navigation & panel shortcuts (only without modifiers and outside non-settings dialogs)
        if (
          !e.metaKey &&
          !e.ctrlKey &&
          !e.altKey &&
          !createProjectModalOpen &&
          !document.querySelector(
            '[role="dialog"]:not([data-testid="settings-modal"]):not([data-testid="contextual-help-modal"])'
          )
        ) {
          if (keyLower === 'p') {
            e.preventDefault();
            setShowSettingsModal(false);
            setUniversalSearchActive(false);
            navigateToViewRef.current('gantt');
          } else if (keyLower === 'n') {
            e.preventDefault();
            setShowSettingsModal(false);
            setUniversalSearchActive(false);
            navigateToViewRef.current('notes');
          } else if (keyLower === 'c') {
            e.preventDefault();
            setShowSettingsModal(false);
            setUniversalSearchActive(false);
            navigateToViewRef.current('calendar');
          } else if (keyLower === 'b') {
            e.preventDefault();
            setShowSettingsModal(false);
            openUniversalSearch();
          } else if (keyLower === 't' && currentViewRef.current !== 'notes' && currentViewRef.current !== 'search') {
            e.preventDefault();
            setShowSettingsModal(false);
            togglePrimaryViewRef.current();
          } else if (keyLower === 'v') {
            e.preventDefault();
            openSettings('changelog');
          } else if (keyLower === 'a') {
            e.preventDefault();
            setShowContextualHelp((prev) => !prev);
          } else if (keyLower === 'g') {
            e.preventDefault();
            openSettings('general');
          } else if (keyLower === 'h') {
            e.preventDefault();
            openSettings('history');
          } else if (e.key === '/' && currentViewRef.current !== 'notes') {
            const searchEl = document.querySelector<HTMLInputElement>(
              'input[data-testid$="-search-input"]'
            );
            if (searchEl) {
              e.preventDefault();
              searchEl.focus();
              searchEl.select();
            }
          } else if (
            !panelShortcutsRef.current.showSettingsModal &&
            currentViewRef.current !== 'notes' &&
            currentViewRef.current !== 'calendar'
          ) {
            if (keyLower === 'd') {
              e.preventDefault();
              setShowCommitsSidebar(true);
              setRightSidebarTab('details');
            } else if (keyLower === 'i' || e.key === ']') {
              e.preventDefault();
              setShowCommitsSidebar((prev) => !prev);
            } else if (
              e.key === 'Enter' &&
              panelShortcutsRef.current.selectedEntity &&
              (!target || (target.tagName !== 'BUTTON' && target.tagName !== 'A'))
            ) {
              e.preventDefault();
              setShowCommitsSidebar(true);
              setRightSidebarTab('details');
            }
          }
        }
      }
    };
    document.addEventListener('mousedown', handleGlobalClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleGlobalClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showMetricsDrawer, handleUndo, handleRedo, isFocusMode, createProjectModalOpen]);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const dragCounterRef = useRef<number>(0);

  // Prevent browser from navigating away if a file is dropped outside dropzone
  useEffect(() => {
    const handleWindowDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types?.includes('Files')) {
        e.preventDefault();
      }
    };
    const handleWindowDrop = (e: DragEvent) => {
      if (e.dataTransfer?.types?.includes('Files')) {
        e.preventDefault();
        dragCounterRef.current = 0;
        setIsDraggingFile(false);
        const file = e.dataTransfer.files?.[0];
        if (file) {
          handleImportFile(file);
        }
      }
    };
    window.addEventListener('dragover', handleWindowDragOver);
    window.addEventListener('drop', handleWindowDrop);
    return () => {
      window.removeEventListener('dragover', handleWindowDragOver);
      window.removeEventListener('drop', handleWindowDrop);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem('ganttflow_theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('ganttflow_theme', 'light');
    }
  }, [darkMode]);

  // Compute base enriched items with WBS, Slack End Dates, Critical Path (CPM), and Conflict flags
  const baseComputedItems = useMemo(() => computeGanttMetrics(items), [items]);

  // Compute project groups with rolled-up dates, durations, and hierarchical WBS
  const projectGroups = useMemo(
    () => groupItemsByProject(baseComputedItems, projects),
    [baseComputedItems, projects]
  );

  // Synchronized list of projects (including any auto-recovered orphan project groups,
  // excluding the virtual EXTERNAL_MILESTONES_GROUP_ID so it is never persisted into projects[])
  // Preserve explicit unassigned projects (releaseId: undefined) instead of forcing releases[0]
  const effectiveProjects = useMemo(
    () =>
      projectGroups
        .filter((g) => g.project.id !== EXTERNAL_MILESTONES_GROUP_ID)
        .map((g) => ({
          ...g.project,
          releaseId: g.project.releaseId || undefined,
        })),
    [projectGroups]
  );

  const [duplicateScanVersion, setDuplicateScanVersion] = useState(0);

  const duplicateAlerts = useMemo(
    () =>
      detectAllPotentialDuplicates(
        effectiveProjects,
        items,
        releases,
        antiDuplicateConfig,
        dismissedDuplicateKeys
      ),
    [
      effectiveProjects,
      items,
      releases,
      antiDuplicateConfig,
      dismissedDuplicateKeys,
      duplicateScanVersion,
    ]
  );

  const handleRescanDuplicates = () => {
    const prevDismissed = dismissedDuplicateKeys;
    const freshAlerts = detectAllPotentialDuplicates(
      effectiveProjects,
      items,
      releases,
      antiDuplicateConfig,
      []
    );
    setDismissedDuplicateKeys([]);
    setDuplicateScanVersion((v) => v + 1);
    if (prevDismissed.length > 0) {
      recordPlanChange(
        'dismiss_duplicate',
        'Duplicados',
        'Re-escanear posibles duplicados',
        items,
        effectiveProjects,
        undefined,
        {
          dismissedDuplicateKeys: [],
          prevDismissedDuplicateKeys: prevDismissed,
        }
      );
    }
    showToast(
      freshAlerts.length > 0
        ? `Escaneo completado: ${freshAlerts.length} posible(s) duplicado(s) detectado(s)`
        : 'Escaneo completado: sin posibles duplicados'
    );
  };

  const handleDismissDuplicate = (pairKey: string) => {
    if (dismissedDuplicateKeys.includes(pairKey)) return;
    const nextKeys = [...dismissedDuplicateKeys, pairKey];
    const alert = duplicateAlerts.find((a) => a.pairKey === pairKey);
    const desc = alert
      ? `Descartar duplicado: '${alert.sourceName}'`
      : 'Descartar alerta de duplicado';
    setDismissedDuplicateKeys(nextKeys);
    recordPlanChange(
      'dismiss_duplicate',
      'Duplicados',
      desc,
      items,
      effectiveProjects,
      pairKey,
      {
        dismissedDuplicateKeys: nextKeys,
        prevDismissedDuplicateKeys: dismissedDuplicateKeys,
      }
    );
  };

  const handleDismissAllDuplicates = () => {
    if (duplicateAlerts.length === 0) return;
    const nextSet = new Set(dismissedDuplicateKeys);
    for (const a of duplicateAlerts) nextSet.add(a.pairKey);
    const nextKeys = Array.from(nextSet);
    if (nextKeys.length === dismissedDuplicateKeys.length) return;
    setDismissedDuplicateKeys(nextKeys);
    recordPlanChange(
      'dismiss_duplicate',
      'Duplicados',
      `Descartar ${duplicateAlerts.length} alerta(s) de duplicados`,
      items,
      effectiveProjects,
      undefined,
      {
        dismissedDuplicateKeys: nextKeys,
        prevDismissedDuplicateKeys: dismissedDuplicateKeys,
      }
    );
  };

  // Keep active workspace synced in localStorage (releases live in their own RELEASES_STORAGE_KEY)
  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ projectName, projects: effectiveProjects, items })
      );
      localStorage.setItem(
        SELECTED_PROJECTS_STORAGE_KEY,
        JSON.stringify(selectedProjectIds)
      );
    } catch {
      // ignore quota errors
    }
  }, [projectName, effectiveProjects, items, selectedProjectIds]);


  // Enrich computedItems with hierarchical wbsCode (e.g. 1.1, 1.2, 2.1) and resolved projectId
  const computedItems = useMemo(() => {
    const enrichedMap = new Map<string, ComputedGanttItem>();
    for (const group of projectGroups) {
      for (const it of group.items) {
        enrichedMap.set(it.id, it);
      }
    }
    return baseComputedItems.map((it) => enrichedMap.get(it.id) || it);
  }, [baseComputedItems, projectGroups]);

  // Free Notes state, @mention candidates & live entity existence set
  const freeNotes = useFreeNotes();
  const developersStore = useDevelopers();
  const handleDeleteDeveloperWithCleanup = useCallback(
    (devId: string) => {
      developersStore.deleteDeveloper(devId);
      setProjects((prev) =>
        prev.map((p) => {
          if (!p.developerIds?.includes(devId)) return p;
          const nextIds = p.developerIds.filter((id) => id !== devId);
          return { ...p, developerIds: nextIds.length > 0 ? nextIds : undefined };
        })
      );
    },
    [developersStore]
  );

  // In-session Back / Forward navigation history across views, tabs, notes, planning elements, and help pages
  type NavHistoryEntry = {
    tabId: string;
    view: 'gantt' | 'history' | 'help' | 'notes' | 'calendar' | 'search';
    viewFormat: UnifiedViewFormat;
    noteId: string | null;
    selectedEntity: { type: 'release' | 'project' | 'task'; id: string; name?: string } | null;
    helpOverlay: 'none' | 'contextual' | 'settings_help';
  };
  const currentHelpOverlay: NavHistoryEntry['helpOverlay'] = showContextualHelp
    ? 'contextual'
    : showSettingsModal && settingsCategory === 'help'
    ? 'settings_help'
    : 'none';
  const [navHistoryState, setNavHistoryState] = useState<{
    entries: NavHistoryEntry[];
    index: number;
  }>(() => ({
    entries: [
      {
        tabId: workspaceTabs.activeTabId,
        view: currentView,
        viewFormat: workspaceTabs.activeTab.viewFormat,
        noteId: currentView === 'notes' ? (freeNotes.activeNoteId ?? null) : null,
        selectedEntity:
          currentView === 'gantt' && selectedEntity
            ? { type: selectedEntity.type, id: selectedEntity.id, name: selectedEntity.name }
            : null,
        helpOverlay: currentHelpOverlay,
      },
    ],
    index: 0,
  }));
  const isApplyingNavHistoryRef = useRef(false);
  const applyNoteForTabRef = useRef<(tabId: string, noteId: string | null) => void>(() => {});

  useEffect(() => {
    if (isApplyingNavHistoryRef.current) {
      isApplyingNavHistoryRef.current = false;
      return;
    }
    const nextEntry: NavHistoryEntry = {
      tabId: workspaceTabs.activeTabId,
      view: currentView,
      viewFormat: workspaceTabs.activeTab.viewFormat,
      noteId: currentView === 'notes' ? (freeNotes.activeNoteId ?? null) : null,
      selectedEntity:
        currentView === 'gantt' && selectedEntity
          ? { type: selectedEntity.type, id: selectedEntity.id, name: selectedEntity.name }
          : null,
      helpOverlay: currentHelpOverlay,
    };
    setNavHistoryState((prev) => {
      const cur = prev.entries[prev.index];
      const sameEntity =
        (cur?.selectedEntity?.type ?? null) === (nextEntry.selectedEntity?.type ?? null) &&
        (cur?.selectedEntity?.id ?? null) === (nextEntry.selectedEntity?.id ?? null);
      if (
        cur &&
        cur.tabId === nextEntry.tabId &&
        cur.view === nextEntry.view &&
        cur.viewFormat === nextEntry.viewFormat &&
        (nextEntry.view !== 'notes' || cur.noteId === nextEntry.noteId) &&
        (nextEntry.view !== 'gantt' || sameEntity) &&
        cur.helpOverlay === nextEntry.helpOverlay
      ) {
        return prev;
      }
      const trimmed = prev.entries.slice(0, prev.index + 1);
      trimmed.push(nextEntry);
      const capped = trimmed.length > 100 ? trimmed.slice(trimmed.length - 100) : trimmed;
      return { entries: capped, index: capped.length - 1 };
    });
  }, [
    workspaceTabs.activeTabId,
    currentView,
    workspaceTabs.activeTab.viewFormat,
    freeNotes.activeNoteId,
    selectedEntity,
    currentHelpOverlay,
  ]);

  const applyNavHistoryEntry = useCallback(
    (entry: NavHistoryEntry) => {
      isApplyingNavHistoryRef.current = true;
      const targetExists = workspaceTabs.tabs.some((t) => t.id === entry.tabId);
      const effectiveTabId = targetExists ? entry.tabId : workspaceTabs.activeTabId;
      if (effectiveTabId !== workspaceTabs.activeTabId) {
        workspaceTabs.selectTab(effectiveTabId);
      }
      if (entry.view === 'gantt' || entry.view === 'notes') {
        workspaceTabs.updateTabLayout(effectiveTabId, {
          pageView: entry.view,
          viewFormat: entry.viewFormat,
        });
      }
      setCurrentView(entry.view);
      if (entry.view === 'notes' && entry.noteId) {
        applyNoteForTabRef.current(effectiveTabId, entry.noteId);
        freeNotes.setActiveNoteId(entry.noteId);
      }
      if (entry.view === 'gantt') {
        setSelectedEntity(entry.selectedEntity);
      }
      if (entry.helpOverlay === 'contextual') {
        setShowContextualHelp(true);
        setShowSettingsModal(false);
      } else if (entry.helpOverlay === 'settings_help') {
        setShowContextualHelp(false);
        setSettingsCategory('help');
        setShowSettingsModal(true);
      } else {
        setShowContextualHelp(false);
        if (showSettingsModal && settingsCategory === 'help') {
          setShowSettingsModal(false);
        }
      }
    },
    [workspaceTabs, freeNotes, showSettingsModal, settingsCategory]
  );

  const canNavBack = navHistoryState.index > 0;
  const canNavForward = navHistoryState.index < navHistoryState.entries.length - 1;

  const describeNavHistoryEntry = useCallback(
    (entry: NavHistoryEntry | undefined): string => {
      if (!entry) return '';
      if (entry.helpOverlay === 'contextual') return 'Ayuda rápida y atajos';
      if (entry.helpOverlay === 'settings_help' || entry.view === 'help') return 'Ayuda';
      if (entry.view === 'notes') {
        const note = entry.noteId ? freeNotes.notes.find((n) => n.id === entry.noteId) : null;
        return note?.title?.trim() || 'Notas';
      }
      if (entry.view === 'calendar') return 'Calendario';
      if (entry.view === 'search') return 'Buscar';
      if (entry.view === 'history') return 'Historial';
      if (entry.selectedEntity) {
        return entry.selectedEntity.name || entry.selectedEntity.id;
      }
      return 'Planificación';
    },
    [freeNotes.notes]
  );
  const navBackTooltip = canNavBack
    ? `Atrás: ${describeNavHistoryEntry(navHistoryState.entries[navHistoryState.index - 1])} (⌘[ · ⌥←)`
    : 'Atrás en el historial de navegación (⌘[ · ⌥←)';
  const navForwardTooltip = canNavForward
    ? `Adelante: ${describeNavHistoryEntry(navHistoryState.entries[navHistoryState.index + 1])} (⌘] · ⌥→)`
    : 'Adelante en el historial de navegación (⌘] · ⌥→)';

  const handleNavBack = useCallback(() => {
    if (navHistoryState.index <= 0) return;
    const nextIdx = navHistoryState.index - 1;
    const entry = navHistoryState.entries[nextIdx];
    if (!entry) return;
    setNavHistoryState((prev) => ({ ...prev, index: nextIdx }));
    applyNavHistoryEntry(entry);
  }, [navHistoryState, applyNavHistoryEntry]);

  const handleNavForward = useCallback(() => {
    if (navHistoryState.index >= navHistoryState.entries.length - 1) return;
    const nextIdx = navHistoryState.index + 1;
    const entry = navHistoryState.entries[nextIdx];
    if (!entry) return;
    setNavHistoryState((prev) => ({ ...prev, index: nextIdx }));
    applyNavHistoryEntry(entry);
  }, [navHistoryState, applyNavHistoryEntry]);

  const handleNavBackRef = useRef(handleNavBack);
  handleNavBackRef.current = handleNavBack;
  const handleNavForwardRef = useRef(handleNavForward);
  handleNavForwardRef.current = handleNavForward;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable)
      );
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey) {
        if (e.key === '[') {
          e.preventDefault();
          handleNavBackRef.current();
        } else if (e.key === ']') {
          e.preventDefault();
          handleNavForwardRef.current();
        }
      } else if (e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey && !inEditable) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          handleNavBackRef.current();
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          handleNavForwardRef.current();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  const linkedNotesMap = useMemo(
    () => buildLinkedNoteLookupMap(freeNotes.notes),
    [freeNotes.notes]
  );

  // Automatic idempotent provisioning & migration: every Release, Project, and Task/Milestone
  // gets a linked FreeNote, and legacy statusComments + description/notes are merged without loss.
  useEffect(() => {
    if (!freeNotes.isHydrated) return;
    const result = migrateLegacyStatusCommentsToNotes({
      releases,
      projects,
      items,
      notes: freeNotes.notes,
      ensureAllEntities: true,
    });
    if (result.createdNotes.length > 0) {
      freeNotes.bulkUpsertNotes(result.createdNotes);
    }
    if (result.migratedCount > 0) {
      if (result.nextReleases.some((r, idx) => r !== releases[idx])) {
        setReleases(result.nextReleases);
      }
      if (result.nextProjects.some((p, idx) => p !== projects[idx])) {
        setProjects(result.nextProjects);
      }
      if (result.nextItems.some((it, idx) => it !== items[idx])) {
        setItems(result.nextItems);
      }
    }
  }, [freeNotes.isHydrated, releases, projects, items, freeNotes.notes, freeNotes.bulkUpsertNotes]);

  // Keep unique TEMP-XXXXXX codes assigned to projects/tasks without a definitive HDEV-/Jira code,
  // and clear/replace them automatically once renamed with a definitive code.
  useEffect(() => {
    const res = syncPlanTempCodes(projects, items);
    if (!res.changed) return;
    if (res.nextProjects !== projects) {
      setProjects(res.nextProjects);
    }
    if (res.nextItems !== items) {
      setItems(res.nextItems);
    }
    if (res.replacements.length > 0 && freeNotes.isHydrated) {
      const replacementMap = new Map(res.replacements.map((r) => [r.oldTempCode.toUpperCase(), r.newCode]));
      const updatedNotes = freeNotes.notes.reduce<FreeNote[]>((acc, note) => {
        const currentCode = note.linkedEntity?.code?.trim().toUpperCase();
        if (currentCode && replacementMap.has(currentCode)) {
          const nextCode = replacementMap.get(currentCode)!;
          acc.push({
            ...note,
            linkedEntity: note.linkedEntity ? { ...note.linkedEntity, code: nextCode } : note.linkedEntity,
          });
        }
        return acc;
      }, []);
      if (updatedNotes.length > 0) {
        freeNotes.bulkUpsertNotes(updatedNotes);
      }
    }
  }, [projects, items, freeNotes.isHydrated, freeNotes.notes, freeNotes.bulkUpsertNotes]);

  // Keep linked note titles & codes automatically synchronized when Releases, Projects, or Tasks are renamed
  useEffect(() => {
    if (!freeNotes.isHydrated) return;
    const synced = syncLinkedNoteTitlesFromPlan({
      releases,
      projects,
      items,
      notes: freeNotes.notes,
    });
    if (synced.length > 0) {
      freeNotes.bulkUpsertNotes(synced);
    }
  }, [freeNotes.isHydrated, releases, projects, items, freeNotes.notes, freeNotes.bulkUpsertNotes]);

  const handleUpdateNoteWithEntitySync = useCallback(
    (noteId: string, patch: Partial<FreeNote>) => {
      freeNotes.updateNote(noteId, patch);
      if (typeof patch.title !== 'string') return;
      const nextName = patch.title.trim();
      if (!nextName) return;
      const targetNote = freeNotes.notes.find((n) => n.id === noteId);
      const linked = targetNote?.linkedEntity;
      if (!linked) return;
      if (linked.entityType === 'release') {
        setReleases((prev) =>
          prev.map((r) =>
            r.id === linked.entityId && r.name.trim() !== nextName
              ? { ...r, name: nextName }
              : r
          )
        );
      } else if (linked.entityType === 'project') {
        setProjects((prev) =>
          prev.map((p) =>
            p.id === linked.entityId && p.name.trim() !== nextName
              ? { ...p, name: nextName }
              : p
          )
        );
      } else if (linked.entityType === 'task') {
        setItems((prev) =>
          prev.map((it) =>
            it.id === linked.entityId && it.name.trim() !== nextName
              ? { ...it, name: nextName }
              : it
          )
        );
      }
    },
    [freeNotes.notes, freeNotes.updateNote]
  );

  const [collapsedReleaseIds, setCollapsedReleaseIds] = useState<string[]>(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const saved = window.localStorage.getItem('ganttflow_collapsed_releases');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) return parsed.filter((x): x is string => typeof x === 'string');
        }
      }
    } catch {}
    return [];
  });

  const [searchQueryByTabId, setSearchQueryByTabId] = useState<Record<string, string>>({});
  const [notesStructuredFiltersByTabId, setNotesStructuredFiltersByTabId] = useState<
    Record<string, NotesStructuredFilters>
  >({});
  const [activeNoteIdByTabId, setActiveNoteIdByTabId] = useState<Record<string, string | null>>({});

  const activeTabIdForState = workspaceTabs.activeTab.id;
  const sharedSearchQuery: string =
    searchQueryByTabId[activeTabIdForState] !== undefined
      ? searchQueryByTabId[activeTabIdForState]
      : resolveTabSearchQuery(workspaceTabs.activeTab);
  const setSharedSearchQuery = (next: string) => {
    const tabId = workspaceTabs.activeTab.id;
    setSearchQueryByTabId((prev) => (prev[tabId] === next ? prev : { ...prev, [tabId]: next }));
  };

  const notesStructuredFilters: NotesStructuredFilters =
    notesStructuredFiltersByTabId[activeTabIdForState] ??
    workspaceTabs.activeTab.notesViewState?.structuredFilters ??
    DEFAULT_NOTES_STRUCTURED_FILTERS;
  const setNotesStructuredFilters = (next: NotesStructuredFilters) => {
    const tabId = workspaceTabs.activeTab.id;
    setNotesStructuredFiltersByTabId((prev) => ({ ...prev, [tabId]: next }));
  };

  const candidateActiveNoteId =
    activeNoteIdByTabId[activeTabIdForState] !== undefined
      ? activeNoteIdByTabId[activeTabIdForState]
      : workspaceTabs.activeTab.notesViewState?.activeNoteId !== undefined
        ? workspaceTabs.activeTab.notesViewState.activeNoteId
        : freeNotes.activeNoteId;
  const activeTabNoteId =
    candidateActiveNoteId && freeNotes.notes.some((n) => n.id === candidateActiveNoteId)
      ? candidateActiveNoteId
      : freeNotes.activeNoteId;
  const handleSelectNoteForTab = (noteId: string | null) => {
    const tabId = workspaceTabs.activeTab.id;
    setActiveNoteIdByTabId((prev) => (prev[tabId] === noteId ? prev : { ...prev, [tabId]: noteId }));
    freeNotes.setActiveNoteId(noteId);
  };
  applyNoteForTabRef.current = (tabId: string, noteId: string | null) => {
    setActiveNoteIdByTabId((prev) => (prev[tabId] === noteId ? prev : { ...prev, [tabId]: noteId }));
  };

  const [hierarchyStyle, setHierarchyStyle] = useState<FreeNotesHierarchyStyle>(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const saved = window.localStorage.getItem(FREE_NOTES_HIERARCHY_STYLE_STORAGE_KEY);
        if (saved === 'plan' || saved === 'compact') return saved;
      }
    } catch {}
    return 'plan';
  });

  const [hierarchySize, setHierarchySize] = useState<FreeNotesHierarchySize>(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const saved = window.localStorage.getItem(FREE_NOTES_HIERARCHY_SIZE_STORAGE_KEY);
        if (saved === 'sm' || saved === 'md' || saved === 'lg') return saved;
      }
    } catch {}
    return 'md';
  });

  const [noteTemplates, setNoteTemplates] = useState<FreeNoteTemplate[]>(() =>
    loadFreeNoteTemplates()
  );
  const [showQuickNoteTemplates, setShowQuickNoteTemplates] = useState<boolean>(() =>
    loadShowQuickNoteTemplates()
  );

  const handleChangeNoteTemplates = (next: FreeNoteTemplate[]) => {
    setNoteTemplates(next);
    saveFreeNoteTemplates(next);
  };

  const handleToggleShowQuickNoteTemplates = () => {
    setShowQuickNoteTemplates((prev) => {
      const next = !prev;
      saveShowQuickNoteTemplates(next);
      return next;
    });
  };

  useEffect(() => {
    try {
      window.localStorage?.setItem(FREE_NOTES_HIERARCHY_STYLE_STORAGE_KEY, hierarchyStyle);
    } catch {}
  }, [hierarchyStyle]);

  useEffect(() => {
    try {
      window.localStorage?.setItem(FREE_NOTES_HIERARCHY_SIZE_STORAGE_KEY, hierarchySize);
    } catch {}
  }, [hierarchySize]);

  const handleToggleReleaseCollapse = useCallback((releaseId: string) => {
    setCollapsedReleaseIds((prev) => {
      const next = prev.includes(releaseId)
        ? prev.filter((id) => id !== releaseId)
        : [...prev, releaseId];
      try {
        window.localStorage?.setItem('ganttflow_collapsed_releases', JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const collapsedReleaseSet = useMemo(() => new Set(collapsedReleaseIds), [collapsedReleaseIds]);

  const notesPlanHierarchy: FreeNotesHierarchyData = useMemo(() => {
    const releaseById = new Map(releases.map((r) => [r.id, r]));
    const projectById = new Map<string, { project: GanttProject; projectIndex: number }>();
    effectiveProjects.forEach((p, idx) => {
      projectById.set(p.id, { project: p, projectIndex: p.projectIndex ?? idx + 1 });
    });
    const projectDupMap = new Map<string, string[]>();
    const taskDupMap = new Map<string, string[]>();
    for (const alert of duplicateAlerts) {
      if (alert.kind === 'project') {
        projectDupMap.set(alert.sourceId, [...(projectDupMap.get(alert.sourceId) || []), alert.targetName]);
        projectDupMap.set(alert.targetId, [...(projectDupMap.get(alert.targetId) || []), alert.sourceName]);
      } else {
        taskDupMap.set(alert.sourceId, [...(taskDupMap.get(alert.sourceId) || []), alert.targetName]);
        taskDupMap.set(alert.targetId, [...(taskDupMap.get(alert.targetId) || []), alert.sourceName]);
      }
    }
    return {
      releases: releases
        .filter((r) => !hiddenReleaseIds.includes(r.id))
        .map((r) => ({
          id: r.id,
          code: r.code,
          name: r.name,
          color: r.color,
          collapsed: collapsedReleaseSet.has(r.id),
          linkedNoteId: r.linkedNoteId,
        })),
      projects: effectiveProjects.map((p, idx) => {
        const dupNames = projectDupMap.get(p.id);
        return {
          id: p.id,
          name: p.name,
          releaseId: p.releaseId,
          color: p.color,
          collapsed: Boolean(p.collapsed),
          locked: Boolean(p.locked),
          projectIndex: p.projectIndex ?? idx + 1,
          tempCode: p.tempCode,
          linkedNoteId: p.linkedNoteId,
          platform: p.platform,
          alertLevel: p.alertLevel,
          commentsCount: p.statusComments?.length ?? 0,
          duplicateWarningTitle:
            dupNames && dupNames.length > 0
              ? `Posible duplicado (${dupNames.join(', ')})`
              : undefined,
          url: p.url,
        };
      }),
      items: computedItems.map((it) => {
        const projEntry = it.projectId ? projectById.get(it.projectId) : undefined;
        const projIndex = projEntry?.projectIndex;
        const taskDisplayId =
          it.displayId ||
          (projIndex ? `P${projIndex}-T${it.taskIndex || it.wbs}` : `T${it.taskIndex || it.wbs}`);
        const effectiveRelId = it.releaseId || projEntry?.project.releaseId;
        const itemRelease = effectiveRelId ? releaseById.get(effectiveRelId) : undefined;
        const showRelBadge =
          Boolean(itemRelease) && (Boolean(it.releaseId) || isReleaseAssociatedTask(it));
        const releaseViolations =
          itemRelease && projEntry
            ? checkTaskReleaseCompliance(it, projEntry.project, itemRelease)
            : [];
        const dupNames = taskDupMap.get(it.id);
        return {
          id: it.id,
          name: it.name,
          projectId: it.projectId || '',
          type: it.type,
          color: getItemEffectiveColor(it),
          isExternal: it.isExternal,
          taskIndex: it.taskIndex,
          tempCode: it.tempCode,
          displayId: taskDisplayId,
          progress: it.progress,
          linkedNoteId: it.linkedNoteId,
          assignee: it.assignee,
          alertLevel: it.alertLevel,
          commentsCount: it.statusComments?.length ?? 0,
          releaseCode: showRelBadge ? itemRelease?.code : undefined,
          isCritical: Boolean(it.isCritical),
          hasConflict: Boolean(it.hasConflict),
          conflictMessage: it.conflictMessage,
          duplicateWarningTitle:
            dupNames && dupNames.length > 0
              ? `Posible duplicado (${dupNames.join(', ')})`
              : undefined,
          releaseViolationBadge:
            releaseViolations.length > 0 && itemRelease
              ? {
                  daysLate: releaseViolations[0].daysLate,
                  milestoneCode: releaseViolations[0].milestoneCode,
                  title: `Excede hito de ${itemRelease.code}: ${releaseViolations
                    .map((v) => `${v.milestoneCode} (+${v.daysLate}d)`)
                    .join(', ')}`,
                }
              : undefined,
          hidden: it.hidden,
          url: it.url,
        };
      }),
    };
  }, [releases, hiddenReleaseIds, effectiveProjects, computedItems, collapsedReleaseSet, duplicateAlerts]);

  const notesHierarchyActions: FreeNotesHierarchyActions = {
    onToggleReleaseCollapse: handleToggleReleaseCollapse,
    onToggleProjectCollapse: (projectId) => handleToggleProjectCollapse(projectId),
    onMoveItem: (itemId, targetProjectId, targetItemId, position) =>
      handleMoveItem(itemId, targetItemId || `project:${targetProjectId}`, position || 'after'),
    onAssignProjectToRelease: (projectId, releaseId) =>
      handleAssignProjectToRelease(projectId, releaseId),
    onChangeProjectColor: (projectId, color) =>
      handleChangeProjectColor(projectId, color as TaskColor),
    onToggleProjectLock: (projectId) => {
      const proj = effectiveProjects.find((p) => p.id === projectId);
      if (!proj) return;
      handleUpdateProject({ ...proj, locked: !proj.locked });
    },
    onChangeItemColor: (itemId, color) => {
      const target = items.find((it) => it.id === itemId);
      if (!target) return;
      handleUpdateInline({ ...target, color: color as TaskColor }, false);
    },
    onDuplicateItem: (itemId) => {
      const target = computedItems.find((it) => it.id === itemId);
      if (!target) return;
      handleDuplicateItem(target);
    },
    onDeleteItem: (itemId) => handleDeleteItem(itemId),
    onDeleteProject: (projectId) => handleDeleteProject(projectId),
    onOpenInGantt: (entityType, entityId, label) => {
      setUniversalSearchActive(false);
      handleNavigateFromNoteMention({ id: entityId, entityType, label });
    },
    onRenameProject: (projectId, name) => {
      const proj = guardAppProjectUnlocked(projectId, 'renombrar el proyecto');
      const trimmed = name.trim();
      if (!proj || !trimmed || trimmed === proj.name) return;
      handleUpdateProject({ ...proj, name: trimmed });
    },
    onRenameItem: (itemId, name) => {
      const target = items.find((it) => it.id === itemId);
      const trimmed = name.trim();
      if (!target || !trimmed || trimmed === target.name) return;
      if (target.projectId && !guardAppProjectUnlocked(target.projectId, 'renombrar la tarea')) return;
      handleUpdateInline({ ...target, name: trimmed }, false);
    },
    onCreateTaskInProject: (projectId) => handleCreateTaskDirect(projectId),
    onCreateProjectInRelease: (releaseId) => handleCreateProject({ releaseId }),
    onOpenDetails: (entityType, entityId, label) => {
      setSelectedEntity({ type: entityType, id: entityId, name: label });
      setShowCommitsSidebar(true);
      setRightSidebarTab('details');
    },
    onToggleItemHidden: (itemId) => {
      const target = items.find((it) => it.id === itemId);
      if (!target) return;
      if (target.projectId && !guardAppProjectUnlocked(target.projectId, 'ocultar la tarea')) return;
      handleUpdateInline({ ...target, hidden: !target.hidden }, false);
    },
    onToggleReleaseHidden: (releaseId) => handleToggleHideRelease(releaseId),
    onFocusEntity: (entityType, entityId, label) =>
      handleSetFocusEntity({ type: entityType, id: entityId, name: label } as FocusEntity),
    onAutoColorTasks: (projectId) => handleAutoColorTasks(projectId),
    onShiftItemsDates: (itemIds, days) => {
      const ids = new Set(itemIds);
      if (days === 0 || ids.size === 0) return;
      for (const id of ids) {
        const t = items.find((it) => it.id === id);
        const lockedProj = t ? getLockedProjectForItem(t, effectiveProjects) : undefined;
        if (lockedProj) {
          setAppLockedAlert({ project: lockedProj, attemptedAction: 'mover selección múltiple' });
          return;
        }
      }
      const nextItems = items.map((it) => {
        if (!ids.has(it.id)) return it;
        const newStart = formatDateISO(addDays(parseDateSafe(it.startDate), days));
        const newEnd =
          it.type === 'milestone'
            ? newStart
            : calculateEndDateFromDuration(newStart, Math.max(1, it.duration), 'task');
        return { ...it, startDate: newStart, endDate: newEnd };
      });
      handleUpdateItems(nextItems, {
        actionType: 'edit_item',
        actionLabel: 'Mover Múltiple',
        description: `Mover ${ids.size} elemento(s) juntos (${days > 0 ? '+' : ''}${days}d)`,
      });
    },
    onSetItemsHidden: (itemIds, hidden) => {
      const lockedSet = new Set(effectiveProjects.filter((p) => p.locked).map((p) => p.id));
      const ids = new Set(
        items.filter((it) => itemIds.includes(it.id) && !(it.projectId && lockedSet.has(it.projectId))).map((it) => it.id)
      );
      if (ids.size === 0) return;
      handleUpdateItems(
        items.map((it) => (ids.has(it.id) ? { ...it, hidden } : it)),
        {
          actionType: 'edit_item',
          actionLabel: hidden ? 'Ocultar Múltiple' : 'Mostrar Múltiple',
          description: `${hidden ? 'Ocultar' : 'Mostrar'} ${ids.size} ítem(s) en el diagrama`,
        }
      );
    },
    onSetProjectsLocked: (projectIds, locked) => {
      const ids = new Set(projectIds);
      const nextProjects = effectiveProjects.map((p) => (ids.has(p.id) ? { ...p, locked } : p));
      setProjects(nextProjects);
      recordPlanChange(
        'toggle_project_lock',
        'Bloqueo Proyecto',
        `${locked ? 'Bloquear' : 'Desbloquear'} ${ids.size} proyecto(s)`,
        items,
        nextProjects
      );
    },
    onChangeSelectionColor: (projectIds, itemIds, color) => {
      const unlockedProjects = effectiveProjects.filter((p) => projectIds.includes(p.id) && !p.locked);
      for (const proj of unlockedProjects) handleChangeProjectColor(proj.id, color as TaskColor);
      const lockedSet = new Set(effectiveProjects.filter((p) => p.locked).map((p) => p.id));
      const ids = new Set(
        items.filter((it) => itemIds.includes(it.id) && !(it.projectId && lockedSet.has(it.projectId))).map((it) => it.id)
      );
      if (ids.size === 0) return;
      handleUpdateItems(
        items.map((it) => (ids.has(it.id) ? { ...it, color: color as TaskColor } : it)),
        {
          actionType: 'edit_item',
          actionLabel: 'Color Múltiple',
          description: `Cambiar color de ${ids.size} ítem(s)`,
        }
      );
    },
    onDuplicateItems: (itemIds) => {
      const ids = new Set(itemIds);
      const stamp = Date.now();
      let n = 0;
      const next: GanttItem[] = [];
      for (const it of items) {
        next.push(it);
        if (ids.has(it.id)) {
          next.push(
            sanitizeGanttItem({
              ...it,
              id: `${it.type === 'milestone' ? 'm' : 't'}-${stamp}-${n++}`,
              name: `${it.name} (Copia)`,
              linkedNoteId: undefined,
              createdAt: new Date().toISOString(),
            })
          );
        }
      }
      if (n === 0) return;
      setItems(next);
      recordPlanChange('duplicate_item', 'Duplicación', `Duplicar ${n} elemento(s)`, next, effectiveProjects);
    },
    onDeleteSelection: (projectIds, itemIds) => {
      const lockedSet = new Set(effectiveProjects.filter((p) => p.locked).map((p) => p.id));
      const delProjects = new Set(projectIds.filter((id) => !lockedSet.has(id)));
      const delItems = new Set(
        items
          .filter(
            (it) =>
              itemIds.includes(it.id) &&
              !(it.projectId && (lockedSet.has(it.projectId) || delProjects.has(it.projectId)))
          )
          .map((it) => it.id)
      );
      if (delProjects.size === 0 && delItems.size === 0) return;
      if (typeof window !== 'undefined' && window.confirm) {
        if (
          !window.confirm(
            `¿Eliminar ${delProjects.size} proyecto(s) y ${delItems.size} tarea(s) seleccionadas? Esta acción no se puede deshacer.`
          )
        )
          return;
      }
      const remainingProjects = effectiveProjects.filter((p) => !delProjects.has(p.id));
      const nextItems = items
        .filter((it) => !delItems.has(it.id) && !(it.projectId && delProjects.has(it.projectId)))
        .map((it) => ({ ...it, dependencies: it.dependencies.filter((d) => !delItems.has(d)) }));
      setProjects(remainingProjects);
      setItems(nextItems);
      setSelectedEntity(null);
      recordPlanChange(
        'delete_item',
        'Eliminación múltiple',
        `Eliminar ${delProjects.size} proyecto(s) y ${delItems.size} tarea(s)`,
        nextItems,
        remainingProjects
      );
    },
  };

  const [notesMultiline, setNotesMultiline] = useState<boolean>(() => {
    try {
      return window.localStorage?.getItem('ganttflow_notes_hierarchy_multiline') === 'true';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      window.localStorage?.setItem('ganttflow_notes_hierarchy_multiline', String(notesMultiline));
    } catch {}
  }, [notesMultiline]);
  const notesHierarchyDisplay: FreeNotesHierarchyDisplay = {
    showRowSeparators,
    onToggleRowSeparators: () => setShowRowSeparators((prev) => !prev),
    multiline: notesMultiline,
    onToggleMultiline: () => setNotesMultiline((prev) => !prev),
  };

  const handleUpdateRelease = useCallback((updatedRelease: Release) => {
    setReleases((prev) => prev.map((r) => (r.id === updatedRelease.id ? updatedRelease : r)));
  }, []);

  const noteMentionCandidates = useMemo(
    () => buildMentionCandidates(releases, effectiveProjects, computedItems),
    [releases, effectiveProjects, computedItems]
  );
  const liveEntityIds = useMemo(
    () =>
      new Set<string>([
        ...releases.map((r) => r.id),
        ...effectiveProjects.map((p) => p.id),
        ...computedItems.map((it) => it.id),
      ]),
    [releases, effectiveProjects, computedItems]
  );

  const linkedNoteBridge: LinkedNoteBridge = useMemo(
    () => ({
      notes: freeNotes.notes,
      notesMap: linkedNotesMap,
      planHierarchy: notesPlanHierarchy,
      mentionCandidates: noteMentionCandidates,
      liveEntityIds,
      EditorComponent: NotionLiteEditor,
      onEnsureLinkedNote: freeNotes.ensureLinkedNote,
      onUpdateNote: handleUpdateNoteWithEntitySync,
      onOpenNoteInNotesPage: (noteId: string) => {
        freeNotes.setActiveNoteId(noteId);
        pageViewStateRef.current.notes = {
          ...(pageViewStateRef.current.notes || {
            activeNoteId: noteId,
            searchQuery: '',
            selectedFolder: 'all',
            focusMode: false,
            sidebarCollapsed: false,
          }),
          activeNoteId: noteId,
          selectedFolder:
            pageViewStateRef.current.notes?.selectedFolder === 'Todas'
              ? 'all'
              : pageViewStateRef.current.notes?.selectedFolder || 'all',
        };
        navigateToViewRef.current('notes');
      },
      onClickMention: (mention) => handleNavigateFromNoteMention(mention),
    }),
    [
      freeNotes.notes,
      freeNotes.ensureLinkedNote,
      handleUpdateNoteWithEntitySync,
      freeNotes.setActiveNoteId,
      linkedNotesMap,
      notesPlanHierarchy,
      noteMentionCandidates,
      liveEntityIds,
    ]
  );

  const calendarEntries = useMemo(
    () =>
      extractCalendarEntriesFromPlan(
        effectiveProjects,
        computedItems,
        releases,
        new Date(),
        freeNotes.notes
      ),
    [effectiveProjects, computedItems, releases, freeNotes.notes]
  );

  const universalSearchDocs = useMemo(
    () =>
      buildUniversalSearchIndex({
        releases,
        projects: effectiveProjects,
        items: computedItems,
        notes: freeNotes.notes,
        calendarEntries,
      }),
    [releases, effectiveProjects, computedItems, freeNotes.notes, calendarEntries]
  );

  const handleCreateLinkedNoteForSearchDoc = useCallback(
    (doc: UniversalSearchDocument): FreeNote => {
      const entityType =
        doc.source === 'release'
          ? 'release'
          : doc.source === 'project'
          ? 'project'
          : 'task';
      const created = freeNotes.ensureLinkedNote({
        entityType,
        entityId: doc.entityId,
        title: doc.title,
        code: doc.code,
        icon:
          doc.source === 'release'
            ? '🚀'
            : doc.source === 'project'
            ? '📁'
            : doc.source === 'milestone'
            ? '◆'
            : '✅',
      });
      if (entityType === 'release') {
        setReleases((prev) =>
          prev.map((r) => (r.id === doc.entityId ? { ...r, linkedNoteId: created.id } : r))
        );
      } else if (entityType === 'project') {
        setProjects((prev) =>
          prev.map((p) => (p.id === doc.entityId ? { ...p, linkedNoteId: created.id } : p))
        );
      } else {
        setItems((prev) =>
          prev.map((it) => (it.id === doc.entityId ? { ...it, linkedNoteId: created.id } : it))
        );
      }
      return created;
    },
    [freeNotes.ensureLinkedNote]
  );

  const handleOpenDateInCalendar = (isoDate: string) => {
    setCalendarFocusedDate(isoDate);
    setCurrentView('calendar');
  };

  const handleSelectInlineHashtag = (tag: string) => {
    setCalendarTagFilter((prev) =>
      prev && prev.toLowerCase() === tag.toLowerCase() && currentView === 'calendar' ? null : tag
    );
    setCurrentView('calendar');
  };

  // Project KPI metrics (scoped to currently selected projects when a subset is selected)
  const metrics = useMemo(() => {
    const selectedSet = new Set(selectedProjectIds);
    const activeGroups =
      selectedSet.size > 0 && selectedSet.size < projectGroups.length
        ? projectGroups.filter((g) => selectedSet.has(g.project.id))
        : projectGroups;
    const activeItems =
      selectedSet.size > 0 && selectedSet.size < projectGroups.length
        ? activeGroups.flatMap((g) => g.items)
        : computedItems;

    const projectMap = new Map(projectGroups.map((g) => [g.project.id, g.project.name]));
    const itemMapById = new Map(computedItems.map((it) => [it.id, it]));

    if (activeItems.length === 0) {
      return {
        startStr: formatDateISO(new Date()),
        endStr: formatDateISO(new Date()),
        totalDays: 0,
        projectsCount: activeGroups.length,
        tasksCount: 0,
        milestonesCount: 0,
        criticalCount: 0,
        totalSlackDays: 0,
        avgProgress: 0,
        conflictCount: 0,
        conflictItems: [] as Array<{
          id: string;
          name: string;
          type: TaskType;
          projectId?: string;
          projectName?: string;
          startDate: string;
          endDate: string;
          conflictMessage?: string;
          predecessorNames: string[];
        }>,
      };
    }

    let minStart = parseDateSafe(activeItems[0].startDate);
    let maxEnd = parseDateSafe(activeItems[0].endDate);
    let tasksCount = 0;
    let milestonesCount = 0;
    let criticalCount = 0;
    let totalSlackDays = 0;
    let progressSum = 0;
    let conflictCount = 0;
    const conflictItems: Array<{
      id: string;
      name: string;
      type: TaskType;
      projectId?: string;
      projectName?: string;
      startDate: string;
      endDate: string;
      conflictMessage?: string;
      predecessorNames: string[];
    }> = [];

    for (const it of activeItems) {
      const s = parseDateSafe(it.startDate);
      const e = parseDateSafe(it.endDate);
      if (s < minStart) minStart = s;
      if (e > maxEnd) maxEnd = e;

      if (it.type === 'milestone') {
        milestonesCount++;
      } else {
        tasksCount++;
        totalSlackDays += it.slack || 0;
        progressSum += it.progress || 0;
      }

      if (it.isCritical) criticalCount++;
      if (it.hasConflict) {
        conflictCount++;
        const predNames = (it.dependencies || [])
          .map((pid) => itemMapById.get(pid)?.name)
          .filter((n): n is string => Boolean(n));
        conflictItems.push({
          id: it.id,
          name: it.name,
          type: it.type,
          projectId: it.projectId,
          projectName: it.projectId ? projectMap.get(it.projectId) : undefined,
          startDate: it.startDate,
          endDate: it.endDate,
          conflictMessage: it.conflictMessage,
          predecessorNames: predNames,
        });
      }
    }

    const totalDays = Math.max(1, differenceInCalendarDays(maxEnd, minStart) + 1);
    const avgProgress = tasksCount > 0 ? Math.round(progressSum / tasksCount) : 0;

    return {
      startStr: formatDateISO(minStart),
      endStr: formatDateISO(maxEnd),
      totalDays,
      projectsCount: activeGroups.length,
      tasksCount,
      milestonesCount,
      criticalCount,
      totalSlackDays,
      avgProgress,
      conflictCount,
      conflictItems,
    };
  }, [computedItems, projectGroups, selectedProjectIds]);

  const focusRelatedItemCount = useMemo(() => {
    if (!isFocusMode || !focusEntity) return 0;
    const res = getRelatedFocusEntityIds(focusEntity, computedItems, effectiveProjects);
    return res.itemIds.length;
  }, [isFocusMode, focusEntity, computedItems, effectiveProjects]);

  const handleUpdateInline = (updatedItem: GanttItem, cascade: boolean) => {
    const prevItem = items.find((it) => it.id === updatedItem.id);
    const resolvedPlatform = prevItem
      ? resolvePlatformOnRename(prevItem.name, updatedItem.name, prevItem.platform, updatedItem.platform)
      : updatedItem.platform;
    let patchedItem: GanttItem =
      resolvedPlatform !== updatedItem.platform ? { ...updatedItem, platform: resolvedPlatform } : updatedItem;
    if (
      prevItem &&
      (prevItem.name !== patchedItem.name || prevItem.ticketType !== patchedItem.ticketType) &&
      prevItem.startDate === patchedItem.startDate &&
      prevItem.endDate === patchedItem.endDate
    ) {
      const prevType = resolveElementTicketType(prevItem.name, prevItem.ticketType, ticketTypeRules);
      const nextType = resolveElementTicketType(patchedItem.name, patchedItem.ticketType, ticketTypeRules);
      if (nextType && nextType !== prevType) {
        const parentProj = patchedItem.projectId
          ? effectiveProjects.find((p) => p.id === patchedItem.projectId)
          : undefined;
        const relId = patchedItem.releaseId || parentProj?.releaseId;
        const assocRelease = relId ? releases.find((r) => r.id === relId) : undefined;
        const autoEnd = resolveDefaultEndDateForTicketType(
          patchedItem.name,
          patchedItem.ticketType,
          assocRelease,
          ticketTypeRules
        );
        if (autoEnd) {
          const nextEnd = autoEnd.endDate;
          const nextStart = patchedItem.startDate > nextEnd ? nextEnd : patchedItem.startDate;
          patchedItem = {
            ...patchedItem,
            startDate: nextStart,
            endDate: nextEnd,
            duration: calculateDurationFromDates(nextStart, nextEnd, patchedItem.type, workCalendar),
          };
        }
      }
    }
    const cleanItem = sanitizeGanttItem(patchedItem);
    const nextRaw = items.map((it) => (it.id === cleanItem.id ? cleanItem : it));
    const next = cascade ? cascadeDependencies(nextRaw, effectiveProjects) : nextRaw;
    setItems(next);

    let actionType: PlanHistoryActionType = 'edit_item';
    let actionLabel = 'Edición';
    const itemDiffs = describeItemStateChanges(
      prevItem,
      cleanItem,
      effectiveProjects,
      next,
      releases
    );
    const diffSummary = formatFieldDiffsInline(itemDiffs);
    let desc = diffSummary
      ? `Actualizar '${cleanItem.name}' (${diffSummary})`
      : `Actualizar '${cleanItem.name}'`;

    if (prevItem) {
      if (prevItem.startDate !== cleanItem.startDate) {
        actionType = 'drag_move';
        actionLabel = 'Desplazamiento';
        desc = `Mover '${cleanItem.name}' de ${prevItem.startDate} a ${cleanItem.startDate}`;
      } else if (prevItem.duration !== cleanItem.duration) {
        actionType = 'drag_resize';
        actionLabel = 'Redimensión';
        desc = `Cambiar duración de '${cleanItem.name}' de ${prevItem.duration}d a ${cleanItem.duration}d`;
      } else if (prevItem.name !== cleanItem.name) {
        actionType = 'edit_item';
        actionLabel = 'Edición';
        desc = `Renombrar '${prevItem.name}' a '${cleanItem.name}'`;
        warnIfPotentialDuplicate('task', cleanItem.name, cleanItem.id, cleanItem.projectId);
      } else if (prevItem.progress !== cleanItem.progress) {
        actionType = 'edit_item';
        actionLabel = 'Edición';
        desc = `Progreso de '${cleanItem.name}': ${prevItem.progress || 0}% → ${cleanItem.progress}%`;
      } else if (prevItem.assignee !== cleanItem.assignee) {
        actionType = 'edit_item';
        actionLabel = 'Edición';
        desc = `Equipo de '${cleanItem.name}': ${prevItem.assignee || 'Sin asignar'} → ${cleanItem.assignee || 'Sin asignar'}`;
      } else if (prevItem.color !== cleanItem.color) {
        actionType = 'edit_item';
        actionLabel = 'Edición';
        desc = `Color de '${cleanItem.name}': ${prevItem.color} → ${cleanItem.color}`;
      } else if (Boolean(prevItem.hidden) !== Boolean(cleanItem.hidden)) {
        actionType = 'edit_item';
        actionLabel = 'Visibilidad';
        desc = cleanItem.hidden
          ? `Ocultar '${cleanItem.name}' del diagrama`
          : `Mostrar '${cleanItem.name}' en el diagrama`;
      }
    }

    recordPlanChange(
      actionType,
      actionLabel,
      desc,
      next,
      effectiveProjects,
      actionType === 'edit_item' ? cleanItem.id : undefined
    );
  };

  const handleUpdateItems = (
    nextItems: GanttItem[],
    meta?: {
      actionType?: 'edit_item' | 'dependency_change';
      actionLabel?: string;
      description?: string;
    }
  ) => {
    const clean = nextItems.map(sanitizeGanttItem);
    setItems(clean);
    recordPlanChange(
      meta?.actionType || 'dependency_change',
      meta?.actionLabel || 'Dependencia',
      meta?.description || 'Actualizar dependencias en el diagrama',
      clean,
      effectiveProjects
    );
  };

  const handleDeleteItem = (id: string) => {
    const itemToDelete = items.find((it) => it.id === id);
    if (
      itemToDelete?.projectId &&
      !guardAppProjectUnlocked(itemToDelete.projectId, 'eliminar la tarea')
    ) {
      return;
    }
    const next = items
      .filter((it) => it.id !== id)
      .map((it) => ({
        ...it,
        dependencies: it.dependencies.filter((depId) => depId !== id),
      }));
    setItems(next);
    if (selectedEntity?.type === 'task' && selectedEntity.id === id) {
      setSelectedEntity(null);
    }
    const isM = itemToDelete?.type === 'milestone';
    const desc = itemToDelete
      ? `Eliminar ${isM ? 'hito' : 'tarea'} '${itemToDelete.name}'`
      : `Eliminar ítem '${id}'`;
    recordPlanChange('delete_item', 'Eliminación', desc, next, effectiveProjects);
  };

  const handleDuplicateItem = (item: ComputedGanttItem) => {
    const copy = sanitizeGanttItem({
      ...item,
      id: `${item.type === 'milestone' ? 'm' : 't'}-${Date.now()}`,
      name: `${item.name} (Copia)`,
      linkedNoteId: undefined,
      createdAt: new Date().toISOString(),
    });
    const idx = items.findIndex((x) => x.id === item.id);
    const next = [...items];
    next.splice(idx + 1, 0, copy);
    setItems(next);
    recordPlanChange('duplicate_item', 'Duplicación', `Duplicar '${item.name}'`, next, effectiveProjects);
  };

  const handleReorderItem = (itemId: string, direction: 'up' | 'down') => {
    const it = items.find((x) => x.id === itemId);
    const next = reorderTaskItem(items, itemId, direction, groupByProject, effectiveProjects);
    setItems(next);
    recordPlanChange(
      'reorder_item',
      'Reordenación',
      `Mover '${it?.name || itemId}' hacia ${direction === 'up' ? 'arriba' : 'abajo'}`,
      next,
      effectiveProjects
    );
  };

  const handleMoveItem = (
    sourceId: string,
    targetId: string,
    position: 'before' | 'after'
  ) => {
    const it = items.find((x) => x.id === sourceId);
    const next = moveTaskItem(items, sourceId, targetId, position, effectiveProjects);
    let nextProjects = effectiveProjects;
    if (targetId.startsWith('project:')) {
      const targetProjId = targetId.slice('project:'.length);
      nextProjects = effectiveProjects.map((p) =>
        p.id === targetProjId && p.collapsed ? { ...p, collapsed: false } : p
      );
      setProjects(nextProjects);
    }
    setItems(next);
    recordPlanChange(
      'reorder_item',
      'Reordenación',
      `Mover posición de '${it?.name || sourceId}'`,
      next,
      nextProjects
    );
  };

  const handleMoveItems = (
    sourceIds: string[],
    targetId: string,
    position: 'before' | 'after'
  ) => {
    const next = moveMultipleTaskItems(
      items,
      sourceIds,
      targetId,
      position,
      effectiveProjects
    );
    let nextProjects = effectiveProjects;
    if (targetId.startsWith('project:')) {
      const targetProjId = targetId.slice('project:'.length);
      nextProjects = effectiveProjects.map((p) =>
        p.id === targetProjId && p.collapsed ? { ...p, collapsed: false } : p
      );
      setProjects(nextProjects);
    }
    setItems(next);
    recordPlanChange(
      'reorder_item',
      'Reordenación múltiple',
      `Mover posición de ${sourceIds.length} tareas seleccionadas`,
      next,
      nextProjects
    );
  };

  const handleToggleSelectProject = (projectId: string) => {
    setSelectedProjectIds((prev) => {
      const isSelected = prev.includes(projectId);
      const next = isSelected
        ? prev.filter((id) => id !== projectId)
        : [...prev, projectId];
      if (next.length === 1) {
        setSelectedProjectId(next[0]);
      } else {
        setSelectedProjectId('all');
      }
      return next;
    });
  };

  const handleSelectAllProjects = () => {
    setSelectedProjectIds(effectiveProjects.map((p) => p.id));
    setSelectedProjectId('all');
  };

  const handleDeselectAllProjects = () => {
    setSelectedProjectIds([]);
    setSelectedProjectId('all');
  };

  const handleSelectOnlySingleProject = (projectId: string) => {
    setSelectedProjectIds([projectId]);
    setSelectedProjectId(projectId);
  };

  const handleOpenCreateModal = (type: TaskType, projectId?: string) => {
    if (type === 'milestone') {
      const todayISO = formatDateISO(new Date());
      const newMilestone: GanttItem = sanitizeGanttItem({
        id: `m-${Date.now()}`,
        name: 'Nuevo Hito Externo',
        type: 'milestone',
        isExternal: true,
        startDate: todayISO,
        endDate: todayISO,
        duration: 0,
        progress: 0,
        dependencies: [],
        slack: 0,
        color: 'amber',
        createdAt: new Date().toISOString(),
      });
      const nextItems = [...items, newMilestone];
      setItems(nextItems);
      setSelectedEntity({ type: 'task', id: newMilestone.id, name: newMilestone.name });
      setShowCommitsSidebar(true);
      setRightSidebarTab('details');
      showToast('Nuevo hito externo creado');
      recordPlanChange(
        'create_item',
        'Nuevo Hito Externo',
        `Crear hito externo '${newMilestone.name}'`,
        nextItems,
        effectiveProjects
      );
      return;
    }

    const resolvedProjectId =
      projectId ||
      (selectedProjectIds.length === 1
        ? selectedProjectIds[0]
        : selectedProjectId !== 'all'
        ? selectedProjectId
        : effectiveProjects[0]?.id);
    if (resolvedProjectId) {
      handleCreateTaskDirect(resolvedProjectId);
      setShowCommitsSidebar(true);
      setRightSidebarTab('details');
    } else {
      handleCreateUnassignedTask();
      setShowCommitsSidebar(true);
      setRightSidebarTab('details');
    }
  };

  const handleOpenEditModal = (item: ComputedGanttItem) => {
    setSelectedEntity({ type: 'task', id: item.id, name: item.name });
    setShowCommitsSidebar(true);
    setRightSidebarTab('details');
  };

  const handleCreateProject = (newProj?: Partial<GanttProject>) => {
    const nextProjectIndex =
      effectiveProjects.reduce((max, p, i) => Math.max(max, p.projectIndex || i + 1), 0) + 1;
    const hasExplicitRelease = newProj && 'releaseId' in newProj;
    const resolvedReleaseId = hasExplicitRelease
      ? newProj.releaseId || undefined
      : releases[0]?.id || 'rel-t-26-12-1';
    const nowIso = new Date().toISOString();
    const clean = {
      ...sanitizeProject(
        {
          id: `proj-${Date.now()}`,
          projectIndex: nextProjectIndex,
          name: newProj?.name || `Proyecto ${nextProjectIndex}`,
          color: newProj?.color || suggestProjectColor(effectiveProjects, resolvedReleaseId),
          releaseId: resolvedReleaseId,
          platform: newProj?.platform || detectPlatformFromName(newProj?.name) || 'iOS/Android',
          ...newProj,
          createdAt: newProj?.createdAt || nowIso,
          isDemo: false,
        },
        effectiveProjects.length
      ),
      isDemo: false,
    };
    const nextProjects = [...effectiveProjects, clean];
    setProjects(nextProjects);
    warnIfPotentialDuplicate('project', clean.name, clean.id);
    setSelectedProjectIds((prev) =>
      prev.includes(clean.id) ? prev : [...prev, clean.id]
    );
    setGroupByProject(true);
    setSelectedProjectId('all');

    // Automatically create a task named "DIGI" spanning the entire assigned release
    // (or ending on the configured ticket-type milestone such as IOP for SCR/HDEV)
    const targetRelease = releases.find((r) => r.id === clean.releaseId) || releases[0];
    const span = getReleaseDateSpan(targetRelease);
    const autoEndForProj = resolveDefaultEndDateForTicketType(
      clean.name,
      clean.ticketType,
      targetRelease,
      ticketTypeRules
    );
    const initEndDate = autoEndForProj ? autoEndForProj.endDate : span.endDate;
    const initStartDate = span.startDate > initEndDate ? initEndDate : span.startDate;
    const initDuration = autoEndForProj
      ? calculateDurationFromDates(initStartDate, initEndDate, 'task', workCalendar)
      : span.duration;

    const digiTask: GanttItem = {
      id: `task-${Date.now()}`,
      projectId: clean.id,
      name: 'DIGI',
      type: 'task',
      startDate: initStartDate,
      endDate: initEndDate,
      duration: initDuration,
      progress: 0,
      dependencies: [],
      slack: 0,
      color: clean.color || 'indigo',
      releaseId: clean.releaseId,
      platform: clean.platform,
      createdAt: nowIso,
    };
    const nextItems = [...items, digiTask];
    setItems(nextItems);
    setSelectedEntity({ type: 'project', id: clean.id, name: clean.name });

    recordPlanChange(
      'create_project',
      'Nuevo Proyecto',
      `Crear proyecto '${clean.name}' con tarea DIGI (${targetRelease ? targetRelease.code : ''})`,
      nextItems,
      nextProjects
    );
  };

  const handleCreateProjectFromWizard = (payload: ProjectWizardPayload) => {
    const nextProjectIndex =
      effectiveProjects.reduce((max, p, i) => Math.max(max, p.projectIndex || i + 1), 0) + 1;
    const baseProj = payload.project || {};
    const wizardReleaseId = baseProj.releaseId || undefined;
    const nowIso = new Date().toISOString();
    const clean = {
      ...sanitizeProject(
        {
          id: `proj-${Date.now()}`,
          projectIndex: nextProjectIndex,
          name: baseProj.name || `Proyecto ${nextProjectIndex}`,
          releaseId: wizardReleaseId,
          platform: baseProj.platform || detectPlatformFromName(baseProj.name) || 'iOS/Android',
          ...baseProj,
          color:
            baseProj.color && baseProj.color !== 'indigo'
              ? baseProj.color
              : suggestProjectColor(effectiveProjects, wizardReleaseId),
          createdAt: baseProj.createdAt || nowIso,
          isDemo: false,
        },
        effectiveProjects.length
      ),
      isDemo: false,
    };
    const nextProjects = [...effectiveProjects, clean];
    setProjects(nextProjects);
    warnIfPotentialDuplicate('project', clean.name, clean.id);
    setSelectedProjectIds((prev) =>
      prev.includes(clean.id) ? prev : [...prev, clean.id]
    );
    setGroupByProject(true);
    setSelectedProjectId('all');

    const nowTs = Date.now();
    const createdSubtasks: GanttItem[] = (payload.subtasks || []).map((st, idx) =>
      sanitizeGanttItem({
        id: `task-${nowTs}-${idx + 1}`,
        projectId: clean.id,
        taskIndex: idx + 1,
        name: st.name || `Subtarea ${idx + 1}`,
        type: 'task',
        startDate: st.startDate,
        endDate: st.endDate,
        duration: calculateDurationFromDates(st.startDate, st.endDate, 'task'),
        progress: 0,
        dependencies: [],
        slack: 0,
        color: AUTO_COLOR_PALETTE[idx % AUTO_COLOR_PALETTE.length],
        customColor: true,
        releaseId: clean.releaseId,
        platform: st.platform || detectPlatformFromName(st.name) || clean.platform,
        assignee: st.assignee || undefined,
        createdAt: nowIso,
      })
    );

    const nextItems = [...items, ...createdSubtasks];
    setItems(nextItems);
    setSelectedEntity({ type: 'project', id: clean.id, name: clean.name });
    setShowCommitsSidebar(true);
    setRightSidebarTab('details');

    const targetRelease = releases.find((r) => r.id === clean.releaseId);
    showToast(
      `Proyecto '${clean.name}' creado con ${createdSubtasks.length} subtarea(s)${
        targetRelease ? ` (${targetRelease.code})` : ''
      }`
    );
    recordPlanChange(
      'create_project',
      'Nuevo Proyecto (Wizard)',
      `Crear proyecto '${clean.name}' con ${createdSubtasks.length} subtarea(s)`,
      nextItems,
      nextProjects,
      clean.id
    );
  };

  const handleCreateDigiTask = (project: GanttProject, taskType: 'DIGI' | 'SCR' = 'DIGI') => {
    const targetRelease = releases.find((r) => r.id === project.releaseId) || releases[0];
    const span = getReleaseDateSpan(targetRelease);
    const autoEnd = resolveDefaultEndDateForTicketType(
      taskType,
      taskType,
      targetRelease,
      ticketTypeRules
    );
    const taskEndDate = autoEnd ? autoEnd.endDate : span.endDate;
    const taskStartDate = span.startDate > taskEndDate ? taskEndDate : span.startDate;
    const taskDuration = autoEnd
      ? calculateDurationFromDates(taskStartDate, taskEndDate, 'task', workCalendar)
      : span.duration;
    const relTask: GanttItem = {
      id: `task-${Date.now()}`,
      projectId: project.id,
      name: taskType,
      type: 'task',
      startDate: taskStartDate,
      endDate: taskEndDate,
      duration: taskDuration,
      progress: 0,
      dependencies: [],
      slack: 0,
      color: project.color || 'indigo',
      releaseId: project.releaseId || targetRelease?.id,
      platform: project.platform,
      createdAt: new Date().toISOString(),
    };
    const nextItems = [...items, relTask];
    setItems(nextItems);
    showToast(`Tarea ${taskType} creada para '${project.name}' (${targetRelease?.code || ''})`);
    recordPlanChange(
      'create_item',
      `Creación Tarea ${taskType}`,
      `Crear tarea ${taskType} en proyecto '${project.name}'`,
      nextItems,
      effectiveProjects
    );
  };

  const handleCreateTaskDirect = (projectId: string) => {
    const project = guardAppProjectUnlocked(projectId, 'crear una tarea');
    if (!project) return;
    const targetRelease = project.releaseId
      ? releases.find((r) => r.id === project.releaseId)
      : undefined;
    const projectItems = items.filter((it) => it.projectId === project.id);
    let startDate: string;
    if (projectItems.length > 0) {
      const latestEnd = projectItems.reduce(
        (max, it) => ((it.endDate || it.startDate) > max ? it.endDate || it.startDate : max),
        projectItems[0].endDate || projectItems[0].startDate
      );
      startDate = formatDateISO(addDays(parseDateSafe(latestEnd), 1));
    } else if (targetRelease) {
      startDate = getReleaseDateSpan(targetRelease).startDate;
    } else {
      startDate = formatDateISO(new Date());
    }
    const defaultDuration = 5;
    const endDate = calculateEndDateFromDuration(
      startDate,
      defaultDuration,
      'task',
      workCalendar
    );

    const nextTaskIndex =
      projectItems.reduce((max, it, i) => Math.max(max, it.taskIndex || i + 1), 0) + 1;

    const newTask: GanttItem = {
      id: `task-${Date.now()}`,
      projectId: project.id,
      taskIndex: nextTaskIndex,
      name: 'Nueva Tarea',
      type: 'task',
      startDate,
      endDate,
      duration: defaultDuration,
      progress: 0,
      dependencies: [],
      slack: 0,
      color: suggestTaskColor(items, project.id),
      customColor: true,
      releaseId: project.releaseId,
      platform: project.platform,
      createdAt: new Date().toISOString(),
    };

    const nextItems = [...items, newTask];
    setItems(nextItems);
    setSelectedEntity({ type: 'task', id: newTask.id, name: newTask.name });
    showToast(
      `Nueva tarea creada en '${project.name}'${targetRelease ? ` (${targetRelease.code})` : ''}`
    );
    recordPlanChange(
      'create_item',
      'Nueva Tarea',
      `Crear tarea directa en proyecto '${project.name}'`,
      nextItems,
      effectiveProjects,
      newTask.id
    );
  };

  const handleCreateMilestoneDirect = (projectId?: string) => {
    if (!projectId) {
      handleOpenCreateModal('milestone');
      return;
    }
    const project = guardAppProjectUnlocked(projectId, 'crear un hito');
    if (!project) return;
    const targetRelease = project.releaseId
      ? releases.find((r) => r.id === project.releaseId)
      : undefined;
    const projectItems = items.filter((it) => it.projectId === project.id);
    let dateStr: string;
    if (projectItems.length > 0) {
      const latestEnd = projectItems.reduce(
        (max, it) => ((it.endDate || it.startDate) > max ? it.endDate || it.startDate : max),
        projectItems[0].endDate || projectItems[0].startDate
      );
      dateStr = formatDateISO(addDays(parseDateSafe(latestEnd), 1));
    } else if (targetRelease) {
      dateStr = getReleaseDateSpan(targetRelease).endDate;
    } else {
      dateStr = formatDateISO(new Date());
    }

    const nextTaskIndex =
      projectItems.reduce((max, it, i) => Math.max(max, it.taskIndex || i + 1), 0) + 1;

    const newMilestone: GanttItem = sanitizeGanttItem({
      id: `m-${Date.now()}`,
      projectId: project.id,
      taskIndex: nextTaskIndex,
      name: 'Nuevo Hito',
      type: 'milestone',
      isExternal: false,
      startDate: dateStr,
      endDate: dateStr,
      duration: 0,
      progress: 0,
      dependencies: [],
      slack: 0,
      color: project.color || 'amber',
      releaseId: project.releaseId,
      platform: project.platform,
      createdAt: new Date().toISOString(),
    });

    const nextItems = [...items, newMilestone];
    setItems(nextItems);
    setSelectedEntity({ type: 'task', id: newMilestone.id, name: newMilestone.name });
    setShowCommitsSidebar(true);
    setRightSidebarTab('details');
    showToast(
      `Nuevo hito creado en '${project.name}'${targetRelease ? ` (${targetRelease.code})` : ''}`
    );
    recordPlanChange(
      'create_item',
      'Nuevo Hito',
      `Crear hito en proyecto '${project.name}'`,
      nextItems,
      effectiveProjects,
      newMilestone.id
    );
  };

  const handleCreateUnassignedTask = () => {
    let targetProj: GanttProject | undefined = effectiveProjects.find((p) => !p.releaseId);
    let nextProjectsList: GanttProject[] = effectiveProjects;
    if (!targetProj) {
      const nextProjectIndex =
        effectiveProjects.reduce((max, p, i) => Math.max(max, p.projectIndex || i + 1), 0) + 1;
      const createdProj = sanitizeProject(
        {
          id: `proj-unassigned-${Date.now()}`,
          projectIndex: nextProjectIndex,
          name: 'Tareas sin release',
          color: 'indigo',
          releaseId: undefined,
          platform: 'iOS/Android',
          collapsed: false,
          isDemo: false,
          createdAt: new Date().toISOString(),
        },
        effectiveProjects.length
      );
      targetProj = createdProj;
      nextProjectsList = [...effectiveProjects, createdProj];
      setProjects(nextProjectsList);
      setSelectedProjectIds((prev) =>
        prev.includes(createdProj.id) ? prev : [...prev, createdProj.id]
      );
    }

    const startDate = formatDateISO(new Date());
    const defaultDuration = 5;
    const endDate = calculateEndDateFromDuration(
      startDate,
      defaultDuration,
      'task',
      workCalendar
    );

    const targetProjItems = items.filter((it) => it.projectId === targetProj!.id);
    const nextTaskIndex =
      targetProjItems.reduce((max, it, i) => Math.max(max, it.taskIndex || i + 1), 0) + 1;

    const newTask: GanttItem = {
      id: `task-${Date.now()}`,
      projectId: targetProj.id,
      taskIndex: nextTaskIndex,
      name: 'Nueva Tarea',
      type: 'task',
      startDate,
      endDate,
      duration: defaultDuration,
      progress: 0,
      dependencies: [],
      slack: 0,
      color: targetProj.color || 'indigo',
      releaseId: undefined,
      platform: targetProj.platform,
      createdAt: new Date().toISOString(),
    };

    const nextItems = [...items, newTask];
    setItems(nextItems);
    setSelectedEntity({ type: 'task', id: newTask.id, name: newTask.name });
    showToast('Nueva tarea creada sin release');
    recordPlanChange(
      'create_item',
      'Nueva Tarea sin Release',
      `Crear tarea sin release en '${targetProj.name}'`,
      nextItems,
      nextProjectsList,
      newTask.id
    );
  };

  const guardAppProjectUnlocked = (
    projectId: string,
    attemptedAction: string
  ): GanttProject | undefined => {
    const target = effectiveProjects.find((p) => p.id === projectId);
    if (target?.locked) {
      setAppLockedAlert({ project: target, attemptedAction });
      return undefined;
    }
    return target;
  };

  const handleRenameTagAcrossPlan = useCallback(
    (oldTag: string, newTag: string) => {
      const oldKey = normalizeTagKey(oldTag);
      const nextClean = cleanTagLabel(newTag);
      if (!oldKey || !nextClean) return;
      const remap = (tags?: string[]) => {
        if (!tags || tags.length === 0) return tags;
        const out: string[] = [];
        const seen = new Set<string>();
        let changed = false;
        for (const t of tags) {
          const clean = cleanTagLabel(t);
          const isMatch = clean.toLowerCase() === oldKey;
          const val = isMatch ? nextClean : clean;
          if (isMatch) changed = true;
          const valKey = val.toLowerCase();
          if (val && !seen.has(valKey)) {
            seen.add(valKey);
            out.push(val);
          }
        }
        return changed ? (out.length > 0 ? out : undefined) : tags;
      };
      const nextReleases = releases.map((r) => {
        const nextTags = remap(r.tags);
        return nextTags === r.tags ? r : { ...r, tags: nextTags };
      });
      const nextProjects = effectiveProjects.map((p) => {
        const nextTags = remap(p.tags);
        const descRes = p.description
          ? transformInlineTagInHtml(p.description, oldTag, nextClean)
          : { html: p.description || '', changed: false };
        if (nextTags === p.tags && !descRes.changed) return p;
        return {
          ...p,
          tags: nextTags,
          description: descRes.changed ? descRes.html : p.description,
        };
      });
      const nextItems = items.map((it) => {
        const nextTags = remap(it.tags);
        const notesRes = it.notes
          ? transformInlineTagInHtml(it.notes, oldTag, nextClean)
          : { html: it.notes || '', changed: false };
        if (nextTags === it.tags && !notesRes.changed) return it;
        return {
          ...it,
          tags: nextTags,
          notes: notesRes.changed ? notesRes.html : it.notes,
        };
      });
      const updatedNotes = freeNotes.notes.flatMap((n) => {
        const nextTags = remap(n.tags);
        const htmlRes = transformInlineTagInHtml(n.contentHtml, oldTag, nextClean);
        if (nextTags === n.tags && !htmlRes.changed) return [];
        return [{
          ...n,
          tags: nextTags || [],
          contentHtml: htmlRes.changed ? htmlRes.html : n.contentHtml,
          updatedAt: new Date().toISOString(),
        }];
      });
      setReleases(nextReleases);
      setProjects(nextProjects);
      setItems(nextItems);
      if (updatedNotes.length > 0) {
        freeNotes.bulkUpsertNotes(updatedNotes);
      }
      recordPlanChange(
        'edit_project',
        'Etiquetas',
        `Renombrar etiqueta #${oldTag} → #${nextClean}`,
        nextItems,
        nextProjects,
        undefined,
        { releases: nextReleases, prevReleases: releases }
      );
      showToast(
        updatedNotes.length > 0
          ? `Etiqueta #${oldTag} renombrada a #${nextClean} (${updatedNotes.length} nota(s) actualizada(s))`
          : `Etiqueta #${oldTag} renombrada a #${nextClean}`
      );
    },
    [releases, effectiveProjects, items, freeNotes.notes, freeNotes.bulkUpsertNotes]
  );

  const handleDeleteTagAcrossPlan = useCallback(
    (tagToDelete: string) => {
      const targetKey = normalizeTagKey(tagToDelete);
      if (!targetKey) return;
      const strip = (tags?: string[]) => {
        if (!tags || tags.length === 0) return tags;
        const filtered = tags.filter((t) => normalizeTagKey(t) !== targetKey);
        if (filtered.length === tags.length) return tags;
        return filtered.length > 0 ? filtered : undefined;
      };
      const nextReleases = releases.map((r) => {
        const nextTags = strip(r.tags);
        return nextTags === r.tags ? r : { ...r, tags: nextTags };
      });
      const nextProjects = effectiveProjects.map((p) => {
        const nextTags = strip(p.tags);
        const descRes = p.description
          ? transformInlineTagInHtml(p.description, tagToDelete, null)
          : { html: p.description || '', changed: false };
        if (nextTags === p.tags && !descRes.changed) return p;
        return {
          ...p,
          tags: nextTags,
          description: descRes.changed ? descRes.html : p.description,
        };
      });
      const nextItems = items.map((it) => {
        const nextTags = strip(it.tags);
        const notesRes = it.notes
          ? transformInlineTagInHtml(it.notes, tagToDelete, null)
          : { html: it.notes || '', changed: false };
        if (nextTags === it.tags && !notesRes.changed) return it;
        return {
          ...it,
          tags: nextTags,
          notes: notesRes.changed ? notesRes.html : it.notes,
        };
      });
      const updatedNotes = freeNotes.notes.flatMap((n) => {
        const nextTags = strip(n.tags);
        const htmlRes = transformInlineTagInHtml(n.contentHtml, tagToDelete, null);
        if (nextTags === n.tags && !htmlRes.changed) return [];
        return [{
          ...n,
          tags: nextTags || [],
          contentHtml: htmlRes.changed ? htmlRes.html : n.contentHtml,
          updatedAt: new Date().toISOString(),
        }];
      });
      setReleases(nextReleases);
      setProjects(nextProjects);
      setItems(nextItems);
      if (updatedNotes.length > 0) {
        freeNotes.bulkUpsertNotes(updatedNotes);
      }
      recordPlanChange(
        'edit_project',
        'Etiquetas',
        `Eliminar etiqueta #${tagToDelete} de todo el plan`,
        nextItems,
        nextProjects,
        undefined,
        { releases: nextReleases, prevReleases: releases }
      );
      showToast(
        updatedNotes.length > 0
          ? `Etiqueta #${tagToDelete} eliminada de todo el plan (${updatedNotes.length} nota(s) actualizada(s))`
          : `Etiqueta #${tagToDelete} eliminada de todo el plan`
      );
    },
    [releases, effectiveProjects, items, freeNotes.notes, freeNotes.bulkUpsertNotes]
  );

  const handleUpdateDeveloperWithTagSync = useCallback(
    (id: string, patch: Partial<Omit<Developer, 'id'>>) => {
      const prevDev = developersStore.developers.find((d) => d.id === id);
      developersStore.updateDeveloper(id, patch);
      if (prevDev && patch.name !== undefined) {
        const oldTag = formatDeveloperSystemTag(prevDev.name);
        const nextTag = formatDeveloperSystemTag(patch.name);
        if (oldTag && nextTag && oldTag.toLowerCase() !== nextTag.toLowerCase()) {
          handleRenameTagAcrossPlan(oldTag, nextTag);
        }
      }
    },
    [developersStore, handleRenameTagAcrossPlan]
  );

  const handleUpdateProject = (updatedProj: GanttProject) => {
    const prevProj = effectiveProjects.find((p) => p.id === updatedProj.id);
    const onlyUpdatedFlagChanged =
      !!prevProj && Boolean(prevProj.updated) !== Boolean(updatedProj.updated);
    if (prevProj?.locked && updatedProj.locked && !onlyUpdatedFlagChanged) {
      setAppLockedAlert({
        project: prevProj,
        attemptedAction: 'editar las propiedades del proyecto',
      });
      return;
    }
    const resolvedProjPlatform = prevProj
      ? resolvePlatformOnRename(prevProj.name, updatedProj.name, prevProj.platform, updatedProj.platform)
      : updatedProj.platform;
    const effectiveUpdatedProj =
      resolvedProjPlatform !== updatedProj.platform
        ? { ...updatedProj, platform: resolvedProjPlatform }
        : updatedProj;
    const nextProjects = effectiveProjects.map((p) =>
      p.id === effectiveUpdatedProj.id
        ? { ...effectiveUpdatedProj, projectIndex: effectiveUpdatedProj.projectIndex ?? p.projectIndex }
        : p
    );
    const nextItems = propagateProjectChangesToItems(prevProj, effectiveUpdatedProj, items, releases);
    setProjects(nextProjects);
    if (nextItems !== items) {
      setItems(nextItems);
    }
    if (prevProj && prevProj.name !== updatedProj.name) {
      warnIfPotentialDuplicate('project', updatedProj.name, updatedProj.id);
    }
    const projDiffs = describeProjectStateChanges(prevProj, updatedProj, releases);
    const prevLocked = Boolean(prevProj?.locked);
    const nextLocked = Boolean(updatedProj.locked);
    if (prevProj && prevLocked !== nextLocked && projDiffs.length === 1) {
      recordPlanChange(
        'toggle_project_lock',
        'Bloqueo Proyecto',
        nextLocked
          ? `Bloquear proyecto '${updatedProj.name}'`
          : `Desbloquear proyecto '${updatedProj.name}'`,
        nextItems,
        nextProjects,
        updatedProj.id
      );
      return;
    }

    const diffSummary = formatFieldDiffsInline(projDiffs);
    const baseDesc = `Actualizar proyecto '${updatedProj.name}'`;
    const desc = diffSummary ? `${baseDesc} (${diffSummary})` : baseDesc;
    recordPlanChange(
      'edit_project',
      'Edición Proyecto',
      desc,
      nextItems,
      nextProjects,
      updatedProj.id
    );
  };

  const handleReorderProject = (projectId: string, direction: 'up' | 'down') => {
    const targetProj = guardAppProjectUnlocked(projectId, 'reordenar el proyecto');
    if (!targetProj) return;

    const nextProjects = reorderProject(effectiveProjects, projectId, direction);
    if (nextProjects === effectiveProjects) return;

    setProjects(nextProjects);
    recordPlanChange(
      'reorder_project',
      'Reordenar Proyecto',
      `Mover proyecto '${targetProj.name}' ${direction === 'up' ? 'hacia arriba' : 'hacia abajo'}`,
      items,
      nextProjects,
      targetProj.id
    );
  };

  const handleMoveProject = (
    sourceProjectId: string,
    targetProjectId: string,
    position: 'before' | 'after'
  ) => {
    const sourceProj = guardAppProjectUnlocked(sourceProjectId, 'reordenar el proyecto');
    if (!sourceProj) return;
    const targetProj = effectiveProjects.find((p) => p.id === targetProjectId);
    if (!targetProj) return;

    const nextProjects = moveProject(
      effectiveProjects,
      sourceProjectId,
      targetProjectId,
      position
    );
    if (nextProjects === effectiveProjects) return;

    const changed = nextProjects.some((p, idx) => p.id !== effectiveProjects[idx]?.id);
    if (!changed) return;

    setProjects(nextProjects);
    recordPlanChange(
      'reorder_project',
      'Reordenar Proyecto',
      `Mover proyecto '${sourceProj.name}' ${position === 'before' ? 'antes de' : 'después de'} '${targetProj.name}'`,
      items,
      nextProjects,
      sourceProj.id
    );
  };

  const handleChangeProjectColor = (projectId: string, newColor: TaskColor) => {
    if (!guardAppProjectUnlocked(projectId, 'cambiar el color del proyecto')) return;

    const nextProjects = effectiveProjects.map((p) =>
      p.id === projectId ? { ...p, color: newColor } : p
    );
    const nextItems = items.map((it) => {
      if (it.projectId === projectId && it.type === 'task') {
        return {
          ...it,
          color: newColor,
          customColor: true,
        };
      }
      return it;
    });

    setProjects(nextProjects);
    setItems(nextItems);
    recordPlanChange(
      'change_project_color',
      'Color de Proyecto',
      `Cambiar color del proyecto y todas sus tareas a '${newColor}'`,
      nextItems,
      nextProjects,
      projectId
    );
  };

  const handleAutoColorProjects = (releaseId?: string) => {
    const releaseProjects = effectiveProjects.filter(
      (p) => (p.releaseId || undefined) === (releaseId || undefined)
    );
    const lockedProj = releaseProjects.find((p) => p.locked);
    const nextProjects = autoColorProjectsInRelease(effectiveProjects, releaseId);
    if (nextProjects.every((p, i) => p === effectiveProjects[i])) {
      showToast('Los proyectos de esta release ya tienen colores distintos');
      return;
    }
    setProjects(nextProjects);
    const rel = releases.find((r) => r.id === releaseId);
    recordPlanChange(
      'change_project_color',
      'Color de Proyecto',
      `Colorear automáticamente ${releaseProjects.length} proyecto(s) de ${rel?.code || 'sin release'}`,
      items,
      nextProjects
    );
    showToast(
      lockedProj
        ? `Proyectos recoloreados (los bloqueados mantienen su color)`
        : `Proyectos de ${rel?.code || 'sin release'} recoloreados`
    );
  };

  const handleAutoColorTasks = (projectId: string) => {
    const project = guardAppProjectUnlocked(projectId, 'colorear automáticamente las tareas');
    if (!project) return;
    const nextItems = autoColorTasksInProject(items, projectId);
    if (nextItems.every((it, i) => it === items[i])) {
      showToast('Las tareas de este proyecto ya tienen colores distintos');
      return;
    }
    setItems(nextItems);
    recordPlanChange(
      'change_project_color',
      'Color de Tareas',
      `Colorear automáticamente las tareas de '${project.name}'`,
      nextItems,
      effectiveProjects,
      projectId
    );
    showToast(`Tareas de '${project.name}' recoloreadas`);
  };

  const handleToggleProjectCollapse = (projectId: string) => {
    setProjects(() =>
      effectiveProjects.map((p) =>
        p.id === projectId ? { ...p, collapsed: !p.collapsed } : p
      )
    );
  };

  const handleExpandCollapseAll = (collapsed: boolean) => {
    setProjects(() => effectiveProjects.map((p) => ({ ...p, collapsed })));
  };

  const handleSetProjectsCollapsedInRelease = (
    releaseId: string | undefined,
    collapsed: boolean
  ) => {
    setProjects(() =>
      effectiveProjects.map((p) =>
        (p.releaseId || undefined) === (releaseId || undefined) ? { ...p, collapsed } : p
      )
    );
  };

  const handleDeleteProject = (projectId: string, skipConfirm = false) => {
    const proj = guardAppProjectUnlocked(projectId, 'eliminar el proyecto');
    if (!proj) return;
    const projectName = proj.name || 'este proyecto';
    const taskCount = items.filter((it) => it.projectId === projectId).length;
    if (!skipConfirm && typeof window !== 'undefined' && window.confirm) {
      const confirmed = window.confirm(
        `¿Eliminar el proyecto "${projectName}" y todas sus tareas asociadas (${taskCount} elementos)? Esta acción no se puede deshacer.`
      );
      if (!confirmed) {
        return;
      }
    }
    const remaining = effectiveProjects.filter((p) => p.id !== projectId);
    const nextItems = items.filter((it) => it.projectId !== projectId);
    setProjects(remaining);
    setItems(nextItems);
    setSelectedProjectIds((prev) => {
      const next = prev.filter((id) => id !== projectId);
      return next.length > 0 ? next : remaining.map((p) => p.id);
    });
    if (selectedProjectId === projectId) {
      setSelectedProjectId('all');
    }
    if (
      selectedEntity &&
      ((selectedEntity.type === 'project' && selectedEntity.id === projectId) ||
        (selectedEntity.type === 'task' &&
          items.some((it) => it.id === selectedEntity.id && it.projectId === projectId)))
    ) {
      setSelectedEntity(null);
    }
    recordPlanChange(
      'delete_project',
      'Eliminar Proyecto',
      `Eliminar proyecto '${proj.name || projectId}'`,
      nextItems,
      remaining
    );
  };

  const handleAssignProjectToRelease = (
    projectId: string,
    releaseId?: string,
    targetProjectId?: string,
    position?: 'before' | 'after'
  ) => {
    const prevProj = guardAppProjectUnlocked(projectId, 'asignar una release al proyecto');
    if (!prevProj) return;
    const updatedProj: GanttProject = {
      ...prevProj,
      releaseId: releaseId || undefined,
    };
    let nextProjects: GanttProject[] = effectiveProjects.map((p) =>
      p.id === projectId ? { ...p, releaseId: releaseId || undefined } : p
    );
    if (targetProjectId && position && targetProjectId !== projectId) {
      nextProjects = moveProject(nextProjects, projectId, targetProjectId, position);
    } else {
      const firstInTargetRelease = nextProjects.find(
        (p) => p.id !== projectId && (p.releaseId || undefined) === (releaseId || undefined)
      );
      if (firstInTargetRelease) {
        nextProjects = moveProject(nextProjects, projectId, firstInTargetRelease.id, 'before');
      }
    }
    setProjects(nextProjects);
    const rel = releases.find((r) => r.id === releaseId);

    const nextItems = propagateProjectChangesToItems(prevProj, updatedProj, items, releases, {
      release: true,
    });
    if (nextItems !== items) {
      setItems(nextItems);
    }
    if (prevProj && prevProj.name !== updatedProj.name) {
      warnIfPotentialDuplicate('project', updatedProj.name, updatedProj.id);
    }

    recordPlanChange(
      'edit_project',
      'Release',
      releaseId
        ? `Asignar proyecto '${prevProj.name || projectId}' a release '${rel?.code || releaseId}'`
        : `Desasignar release de proyecto '${prevProj.name || projectId}'`,
      nextItems,
      nextProjects,
      projectId
    );
  };

  const executeMergeProjects = (
    sourceId: string,
    targetId: string,
    overrides?: MergeProjectsOverrides
  ) => {
    const sourceProj = effectiveProjects.find((p) => p.id === sourceId);
    const targetProj = effectiveProjects.find((p) => p.id === targetId);
    if (!sourceProj || !targetProj) return;
    const { projects: nextProjects, items: nextItems, mergedProject } = mergeProjectsIntoTarget(
      effectiveProjects,
      items,
      sourceId,
      targetId,
      overrides,
      releases
    );
    if (!mergedProject) return;
    setProjects(nextProjects);
    setItems(nextItems);
    setSelectedProjectIds((prev) =>
      prev.includes(sourceId)
        ? Array.from(new Set([...prev.filter((id) => id !== sourceId), targetId]))
        : prev
    );
    setSelectedEntity({ type: 'project', id: targetId, name: mergedProject.name });
    recordPlanChange(
      'edit_project',
      'Fusión',
      `Fusionar proyecto '${sourceProj.name}' en '${mergedProject.name}'`,
      nextItems,
      nextProjects,
      targetId
    );
    showToast(`Proyecto «${sourceProj.name}» fusionado en «${mergedProject.name}» (⌘Z para deshacer)`);
  };

  const handleRequestMergeProjects = (sourceId: string, targetId: string) => {
    const sourceProj = guardAppProjectUnlocked(sourceId, 'fusionar proyecto');
    if (!sourceProj) return;
    const targetProj = guardAppProjectUnlocked(targetId, 'fusionar en proyecto bloqueado');
    if (!targetProj) return;
    const conflicts = detectProjectMergeConflicts(sourceProj, targetProj, items);
    setPendingProjectMerge({ source: sourceProj, target: targetProj, conflicts });
  };

  const showToast = (msg: string) => {
    setScenarioSavedToast(msg);
    setTimeout(() => {
      setScenarioSavedToast((prev) => (prev === msg ? null : prev));
    }, 2800);
  };

  const handleResolveAllConflicts = () => {
    const { updatedItems, movedCount, blockedProjects } = autoScheduleConflicts(
      items,
      effectiveProjects,
      workCalendar
    );

    if (movedCount === 0) {
      if (blockedProjects.length > 0) {
        setAppLockedAlert({
          project: blockedProjects[0],
          attemptedAction: 'reprogramar automáticamente las dependencias en conflicto',
        });
      }
      return;
    }

    setItems(updatedItems);
    recordPlanChange(
      'resolve_conflicts',
      'Auto-planificar',
      `Auto-planificación aplicada (${movedCount} tarea(s) reajustada(s))`,
      updatedItems,
      effectiveProjects
    );

    if (blockedProjects.length > 0) {
      showToast(
        `Auto-planificación aplicada (${movedCount} tareas). '${blockedProjects[0].name}' está bloqueado y no se modificó.`
      );
    } else {
      showToast(`Auto-planificación completada: ${movedCount} tarea(s) reajustada(s).`);
    }
  };

  const handleNavigateFromNoteMention = (mention: {
    id: string;
    entityType: FreeNoteMentionEntityType;
    label: string;
  }) => {
    const { id, entityType, label } = mention;

    if (entityType === 'release') {
      const rel = releases.find((r) => r.id === id);
      if (!rel) {
        showToast(`Error: La release «${label}» ya no existe en el plan actual.`);
        return;
      }
      if (isFocusMode) {
        setIsFocusMode(false);
        setFocusEntity(null);
      }
      if (hiddenReleaseIds.includes(rel.id)) {
        setHiddenReleaseIds((prev) => prev.filter((rid) => rid !== rel.id));
      }
      if (selectedPlatform !== 'all') setSelectedPlatform('all');
      setCurrentView('gantt');
      setSelectedEntity({ type: 'release', id: rel.id, name: rel.name });
      return;
    }

    if (entityType === 'project') {
      const proj = effectiveProjects.find((p) => p.id === id);
      if (!proj) {
        showToast(`Error: El proyecto «${label}» ya no existe en el plan actual.`);
        return;
      }
      if (isFocusMode) {
        setIsFocusMode(false);
        setFocusEntity(null);
      }
      setSelectedProjectIds((prev) => (prev.includes(proj.id) ? prev : [...prev, proj.id]));
      if (proj.releaseId && hiddenReleaseIds.includes(proj.releaseId)) {
        setHiddenReleaseIds((prev) => prev.filter((rid) => rid !== proj.releaseId));
      }
      if (selectedPlatform !== 'all') setSelectedPlatform('all');
      setCurrentView('gantt');
      setSelectedEntity({ type: 'project', id: proj.id, name: proj.name });
      return;
    }

    const item = computedItems.find((it) => it.id === id);
    if (!item) {
      showToast(`Error: El elemento «${label}» ya no existe en el plan actual.`);
      return;
    }
    if (isFocusMode) {
      setIsFocusMode(false);
      setFocusEntity(null);
    }
    const pid = item.projectId;
    if (pid) {
      setProjects((prev) => prev.map((p) => (p.id === pid ? { ...p, collapsed: false } : p)));
      setSelectedProjectIds((prev) => (prev.includes(pid) ? prev : [...prev, pid]));
    }
    const parentProj = effectiveProjects.find((p) => p.id === pid);
    const targetReleaseId = item.releaseId || parentProj?.releaseId;
    if (targetReleaseId && hiddenReleaseIds.includes(targetReleaseId)) {
      setHiddenReleaseIds((prev) => prev.filter((rid) => rid !== targetReleaseId));
    }
    if (selectedPlatform !== 'all') setSelectedPlatform('all');
    setCurrentView('gantt');
    setSelectedEntity({ type: 'task', id: item.id, name: item.name });
  };

  const handleNavigateToDuplicateEntity = (
    kind: 'project' | 'task',
    id: string,
    projectId?: string
  ) => {
    if (kind === 'project') {
      const proj = effectiveProjects.find((p) => p.id === id);
      if (!proj) return;
      setSelectedProjectIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
      if (proj.releaseId && hiddenReleaseIds.includes(proj.releaseId)) {
        setHiddenReleaseIds((prev) => prev.filter((rid) => rid !== proj.releaseId));
      }
      if (selectedPlatform !== 'all') setSelectedPlatform('all');
      setSelectedEntity({ type: 'project', id: proj.id, name: proj.name });
      return;
    }

    const item = computedItems.find((it) => it.id === id);
    if (!item) return;
    const pid = projectId || item.projectId;
    if (pid) {
      setProjects((prev) => prev.map((p) => (p.id === pid ? { ...p, collapsed: false } : p)));
      setSelectedProjectIds((prev) => (prev.includes(pid) ? prev : [...prev, pid]));
    }
    const parentProj = effectiveProjects.find((p) => p.id === pid);
    const targetReleaseId = item.releaseId || parentProj?.releaseId;
    if (targetReleaseId && hiddenReleaseIds.includes(targetReleaseId)) {
      setHiddenReleaseIds((prev) => prev.filter((rid) => rid !== targetReleaseId));
    }
    if (selectedPlatform !== 'all') setSelectedPlatform('all');
    setSelectedEntity({ type: 'task', id: item.id, name: item.name });
  };

  const handleNavigateToConflictItem = (conflictItem: {
    id: string;
    name: string;
    type: TaskType;
    projectId?: string;
    projectName?: string;
    startDate: string;
  }) => {
    // 1. Expand parent project if collapsed
    if (conflictItem.projectId) {
      setProjects((prev) =>
        prev.map((p) => (p.id === conflictItem.projectId ? { ...p, collapsed: false } : p))
      );
      setSelectedProjectIds((prev) =>
        prev.includes(conflictItem.projectId!) ? prev : [...prev, conflictItem.projectId!]
      );
    }

    // 2. Unhide parent release if hidden
    const fullItem = computedItems.find((it) => it.id === conflictItem.id);
    const parentProj = effectiveProjects.find((p) => p.id === conflictItem.projectId);
    const targetReleaseId = fullItem?.releaseId || parentProj?.releaseId;
    if (targetReleaseId && hiddenReleaseIds.includes(targetReleaseId)) {
      setHiddenReleaseIds((prev) => prev.filter((id) => id !== targetReleaseId));
    }

    // 3. Reset platform filter if active so the item is guaranteed visible
    if (selectedPlatform !== 'all') {
      setSelectedPlatform('all');
    }

    // 4. Select the item so it highlights and opens its inspection panel
    setSelectedEntity({
      type: 'task',
      id: conflictItem.id,
      name: conflictItem.name,
    });

    // 5. Scroll vertically and horizontally to the item in the table & timeline
    const scrollToElement = () => {
      if (typeof document === 'undefined') return;
      const rowEl = document.querySelector(
        `[data-task-row="${conflictItem.id}"]`
      ) as HTMLElement | null;
      const barEl = document.querySelector(
        `[data-timeline-task="${conflictItem.id}"], [data-timeline-milestone="${conflictItem.id}"]`
      ) as HTMLElement | null;

      if (rowEl && typeof rowEl.scrollIntoView === 'function') {
        rowEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (barEl && typeof barEl.scrollIntoView === 'function') {
        barEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }

      const container = scrollContainerRef.current;
      if (container) {
        if (barEl) {
          const wrapper = barEl.closest('[style*="left:"]') as HTMLElement | null;
          const rawLeft = wrapper
            ? parseFloat(wrapper.style.left || '0')
            : parseFloat(barEl.style.left || '0');
          if (Number.isFinite(rawLeft)) {
            const targetScrollLeft = Math.max(0, rawLeft - container.clientWidth / 3);
            container.scrollTo({ left: targetScrollLeft, behavior: 'smooth' });
            return;
          }
        }
        const extraDates = collectTimelineAnchorDates({
          projects: effectiveProjects,
          releases,
          items: computedItems,
          hiddenReleaseIds,
        });
        const { timelineStart } = computeTimelineBounds(
          computedItems,
          new Date(),
          extraDates
        );
        const startOffsetDays = differenceInCalendarDays(
          parseDateSafe(conflictItem.startDate),
          timelineStart
        );
        const targetScrollLeft = Math.max(
          0,
          Math.round(startOffsetDays * dayWidth - container.clientWidth / 3)
        );
        container.scrollTo({ left: targetScrollLeft, behavior: 'smooth' });
      }
    };

    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => {
        scrollToElement();
        setTimeout(scrollToElement, 80);
      });
    }
  };

  const handleSelectZoomPreset = (preset: ZoomLevel) => {
    const newDayWidth = getDayWidthForPreset(preset);
    const container = scrollContainerRef.current;
    if (container && container.clientWidth > 0 && dayWidth > 0 && newDayWidth !== dayWidth) {
      const centerX = container.clientWidth / 2;
      const dayAtCenter = (container.scrollLeft + centerX) / dayWidth;
      const nextScrollLeft = Math.max(0, dayAtCenter * newDayWidth - centerX);
      requestAnimationFrame(() => {
        container.scrollTo({ left: nextScrollLeft, behavior: 'smooth' });
      });
    }
    setZoom(preset);
    setDayWidth(newDayWidth);
  };

  const handleChangeDayWidth = (nextWidth: number) => {
    const clamped = clampDayWidth(nextWidth);
    setDayWidth(clamped);
    const matchedPreset = resolveZoomPresetFromDayWidth(clamped);
    if (matchedPreset !== 'custom') {
      setZoom(matchedPreset);
    }
  };

  const handleFitToProject = (
    targetProjectId?: string,
    notify = true,
    options?: { timelineStart?: Date }
  ) => {
    const container = scrollContainerRef.current;
    const viewportW = container && container.clientWidth > 0 ? container.clientWidth : 980;
    const hasExplicitProjectTarget = Boolean(targetProjectId && targetProjectId !== 'all');
    const useFocusFit = !hasExplicitProjectTarget && isFocusMode && Boolean(focusEntity);
    const pid = useFocusFit ? 'all' : targetProjectId || selectedProjectId || 'all';
    const selectedSet = new Set(selectedProjectIds);
    const projectsToFit =
      hasExplicitProjectTarget
        ? effectiveProjects.filter((p) => p.id === targetProjectId)
        : !targetProjectId &&
          pid === 'all' &&
          selectedSet.size > 0 &&
          selectedSet.size < effectiveProjects.length
        ? effectiveProjects.filter((p) => selectedSet.has(p.id))
        : effectiveProjects;
    const itemsToFit =
      !hasExplicitProjectTarget &&
      !useFocusFit &&
      pid === 'all' &&
      selectedSet.size > 0 &&
      selectedSet.size < effectiveProjects.length
        ? computedItems.filter((it) =>
            selectedSet.has(it.projectId || effectiveProjects[0]?.id || 'proj-default')
          )
        : computedItems;
    const extraDates = useFocusFit
      ? undefined
      : collectTimelineAnchorDates({
          projects: projectsToFit,
          releases,
          items: hasExplicitProjectTarget
            ? computedItems.filter((it) => it.projectId === targetProjectId)
            : itemsToFit,
          hiddenReleaseIds,
        });
    const timelineExtraDates = collectTimelineAnchorDates({
      projects: effectiveProjects,
      releases,
      items: computedItems,
      hiddenReleaseIds,
    });
    const fit = computeFitToProjectScale(
      itemsToFit.length > 0 ? itemsToFit : computedItems,
      viewportW,
      {
        projectId: pid,
        focusEntity: useFocusFit ? focusEntity : null,
        projects: effectiveProjects,
        releases,
        extraDates,
        timelineItems: computedItems,
        timelineExtraDates,
        timelineStart: options?.timelineStart,
      }
    );
    setDayWidth(fit.dayWidth);
    const matchedPreset = resolveZoomPresetFromDayWidth(fit.dayWidth);
    if (matchedPreset !== 'custom') {
      setZoom(matchedPreset);
    }
    if (container) {
      requestAnimationFrame(() => {
        container.scrollTo({
          left: fit.scrollLeft,
          behavior: 'smooth',
        });
      });
    }
    if (notify) {
      if (useFocusFit && focusEntity) {
        const entityLabel =
          focusEntity.type === 'release'
            ? 'release'
            : focusEntity.type === 'project'
            ? 'proyecto'
            : 'enfoque';
        showToast(
          `Zoom ajustado a ${entityLabel} '${focusEntity.name || focusEntity.id}': ${fit.dayWidth} px/día (${fit.spanDays} días en vista)`
        );
      } else {
        showToast(`Escala auto-ajustada: ${fit.dayWidth} px/día (${fit.spanDays} días en vista)`);
      }
    }
  };

  // Auto-fit or reset scale on initial mount ONLY when no persisted dayWidth / scrollLeft exists
  useEffect(() => {
    const savedScrollLeft =
      workspaceTabs.activeTab.viewState.timelineScrollLeft ??
      pageViewStateRef.current.gantt?.timelineScrollLeft ??
      0;
    const hasSavedScroll = typeof savedScrollLeft === 'number' && savedScrollLeft > 0;
    if (hasSavedDayWidthRef.current && hasSavedScroll) {
      return;
    }

    const container = scrollContainerRef.current;
    const viewportW = container && container.clientWidth > 0 ? container.clientWidth : 980;
    const fit = computeFitToProjectScale(computedItems, viewportW, {
      projectId: selectedProjectId,
    });
    if (fit.spanDays > 45) {
      if (!hasSavedDayWidthRef.current) {
        setDayWidth(fit.dayWidth);
        const matched = resolveZoomPresetFromDayWidth(fit.dayWidth);
        if (matched !== 'custom') setZoom(matched);
      }
      if (container && !hasSavedScroll) {
        requestAnimationFrame(() => {
          container.scrollLeft = fit.scrollLeft;
        });
      }
    } else {
      const targetWidth = DEFAULT_DAY_WIDTH;
      if (!hasSavedDayWidthRef.current) {
        setDayWidth(targetWidth);
        setZoom('day');
      }
      if (container && computedItems.length > 0 && !hasSavedScroll) {
        const { timelineStart } = computeTimelineBounds(computedItems);
        let earliest = parseDateSafe(computedItems[0].startDate);
        for (const it of computedItems) {
          const s = parseDateSafe(it.startDate);
          if (s < earliest) earliest = s;
        }
        const startOffsetDays = differenceInCalendarDays(earliest, timelineStart);
        const scrollLeft = Math.max(0, Math.round(startOffsetDays * targetWidth - 36));
        requestAnimationFrame(() => {
          container.scrollLeft = scrollLeft;
        });
      }
    }
  }, []);

  const scrollToToday = () => {
    if (!scrollContainerRef.current) return;
    const container = scrollContainerRef.current;
    const marker = container.querySelector('#gantt-today-marker') as HTMLElement | null;
    const todayX = marker ? Number(marker.getAttribute('data-today-x') || marker.offsetLeft) : 180;
    const targetLeft = Math.max(0, todayX - container.clientWidth / 3);
    container.scrollTo({
      left: targetLeft,
      behavior: 'smooth',
    });
  };

  const buildCurrentBackupSources = (): BackupDataSources => ({
    projectName,
    projects: effectiveProjects,
    items,
    developers: developersStore.developers,
    releases,
    freeNotes: freeNotes.notes,
    commits,
    commitBaseline,
    planHistory: history,
    historyIndex,
  });

  const getExportPreviewBytes = (opts: ExportBackupOptions): number => {
    const payload = buildBackupPayload(buildCurrentBackupSources(), opts);
    return serializeBackupPayload(payload, opts.pretty).bytesUtf8;
  };

  const handleExportJSON = (overrideOptions?: ExportBackupOptions) => {
    const activeOptions =
      overrideOptions && typeof overrideOptions === 'object' && 'modules' in overrideOptions
        ? overrideOptions
        : exportBackupOptions;
    const payload = buildBackupPayload(buildCurrentBackupSources(), activeOptions);
    const { json } = serializeBackupPayload(payload, activeOptions.pretty);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = projectName.toLowerCase().replace(/\s+/g, '-');
    const isExtendedBackup =
      activeOptions.modules.commits ||
      activeOptions.modules.history ||
      activeOptions.modules.preferences;
    a.download = `${slug}-${isExtendedBackup ? 'backup' : 'gantt'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setLastBackupAt(saveLastBackupAt());
  };
  handleExportJSONRef.current = () => handleExportJSON();

  const handleExportExcel = () => {
    try {
      const ganttSnap = pageViewStateRef.current.gantt;
      downloadGanttExcelFile(releases, effectiveProjects, computedItems, undefined, {
        rollupProjectSubtasks:
          ganttSnap?.tableTypeFilter === 'PROYECTO' && !ganttSnap?.showSubtasksOnFilter,
      });
      setShowExcelMenu(false);
      setScenarioSavedToast('Excel completo (.xlsx) descargado');
      setTimeout(() => setScenarioSavedToast(null), 2500);
    } catch {
      setScenarioSavedToast('Error al generar Excel');
      setTimeout(() => setScenarioSavedToast(null), 3000);
    }
  };

  const handleExportFilteredExcel = () => {
    try {
      const getter = filteredExcelGetterRef.current;
      if (!getter) {
        handleExportExcel();
        return;
      }
      const payload = getter();
      downloadFilteredExcelFile(releases, effectiveProjects, computedItems, {
        ...payload,
        freeNotes: freeNotes.notes,
      });
      setShowExcelMenu(false);
      setScenarioSavedToast('Excel vista actual (.xlsx) descargado');
      setTimeout(() => setScenarioSavedToast(null), 2500);
    } catch {
      setScenarioSavedToast('Error al generar Excel filtrado');
      setTimeout(() => setScenarioSavedToast(null), 3000);
    }
  };

  const handleExportCSV = () => {
    const projectMap = new Map(
      projectGroups.map((g) => [g.project.id, g.project.name])
    );
    const orderedItems = groupByProject
      ? projectGroups.flatMap((g) => g.items)
      : computedItems;

    const idToWbs = new Map(
      orderedItems.map((it) => [it.id, it.wbsCode || String(it.wbs)])
    );

    const headers = [
      'WBS',
      'Proyecto',
      'Tipo',
      'Nombre',
      'Initial Date',
      'Final Date',
      'Duration (Dias)',
      'Slack (Dias)',
      'Dependencias',
      'Progreso (%)',
      'Ruta Critica',
      'Responsable',
    ];
    const rows = orderedItems.map((it) => [
      groupByProject ? it.wbsCode || it.wbs : it.wbs,
      `"${(projectMap.get(it.projectId || '') || 'General').replace(/"/g, '""')}"`,
      it.type === 'milestone' ? 'Hito' : 'Tarea',
      `"${it.name.replace(/"/g, '""')}"`,
      it.startDate,
      it.endDate,
      it.duration,
      it.slack,
      `"${it.dependencies.map((d) => idToWbs.get(d) || d).join(', ')}"`,
      it.progress,
      it.isCritical ? 'SI' : 'NO',
      `"${(it.assignee || '').replace(/"/g, '""')}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${projectName.toLowerCase().replace(/\s+/g, '-')}-gantt.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  handleExportJSONRef.current = handleExportJSON;

  const [pendingImportAnalysis, setPendingImportAnalysis] =
    useState<ImportPreviewAnalysis | null>(null);

  const handleImportFile = (file: File) => {
    if (!file) return;

    const fileName = file.name || 'archivo';
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const rawText = String(ev.target?.result || '');
        const payload = parseStagedImportFile({
          rawText,
          fileName,
          mimeType: file.type,
        });
        const analysis = analyzeStagedImport({
          payload,
          currentReleases: releases,
          currentProjects: effectiveProjects,
          currentItems: items,
          currentDevelopers: developersStore.developers,
          currentNotes: freeNotes.notes,
          currentCommitsCount: commits.length,
          currentHistoryCount: history.length,
        });
        setPendingImportAnalysis(analysis);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error al procesar los datos.';
        showToast(`Error al importar: ${msg}`);
      }
    };
    reader.onerror = () => {
      showToast('Error: No se pudo leer el archivo.');
    };
    reader.readAsText(file);
  };

  const handleConfirmStagedImport = (mode: ImportMode) => {
    if (!pendingImportAnalysis) return;
    const { payload } = pendingImportAnalysis;
    setPendingImportAnalysis(null);

    try {
      let importedNotesStats = { addedCount: 0, updatedCount: 0 };
      let replacedNotesCount = 0;
      let importedDevelopersCount = 0;
      let developerIdMap: Map<string, string> | undefined;
      let importedReleasesCount = 0;
      let importedCommitsCount = 0;
      let importedHistoryCount = 0;
      let importedPrefsCount = 0;

      if (payload.hasExplicitDevelopersField || payload.incomingDevelopers.length > 0) {
        if (mode === 'clean') {
          developersStore.setDevelopers(payload.incomingDevelopers);
          importedDevelopersCount = payload.incomingDevelopers.length;
        } else if (payload.incomingDevelopers.length > 0) {
          const mergedDevs = mergeImportedDevelopers(
            developersStore.developers,
            payload.incomingDevelopers
          );
          developersStore.setDevelopers(mergedDevs.developers);
          developerIdMap = mergedDevs.idMap;
          importedDevelopersCount = mergedDevs.addedCount + mergedDevs.updatedCount;
        }
      }

      if (payload.incomingNotesRaw) {
        if (mode === 'clean') {
          replacedNotesCount = freeNotes.replaceAllNotes(payload.incomingNotesRaw);
        } else {
          importedNotesStats = freeNotes.importNotes(payload.incomingNotesRaw);
        }
      }

      if (payload.incomingReleases.length > 0) {
        if (mode === 'clean') {
          setReleases(payload.incomingReleases);
        } else {
          setReleases((prev) => {
            const byId = new Map(prev.map((r) => [r.id, r]));
            const byCode = new Map(prev.map((r) => [r.code.trim().toLowerCase(), r]));
            const next = [...prev];
            for (const rel of payload.incomingReleases) {
              const existing =
                byId.get(rel.id) ?? byCode.get(rel.code.trim().toLowerCase());
              if (existing) {
                const idx = next.findIndex((x) => x.id === existing.id);
                if (idx !== -1) next[idx] = { ...existing, ...rel, id: existing.id };
              } else {
                next.push(rel);
              }
            }
            return next;
          });
        }
        importedReleasesCount = payload.incomingReleases.length;
      }

      if (payload.incomingCommits.length > 0) {
        setCommits(payload.incomingCommits);
        importedCommitsCount = payload.incomingCommits.length;
      }
      if (payload.incomingCommitBaseline) {
        setCommitBaseline(payload.incomingCommitBaseline);
      }
      if (payload.incomingPlanHistory.length > 0) {
        setHistory(payload.incomingPlanHistory);
        setHistoryIndex(
          payload.incomingHistoryIndex ?? payload.incomingPlanHistory.length - 1
        );
        importedHistoryCount = payload.incomingPlanHistory.length;
      }
      if (payload.incomingPreferences) {
        const prefsObj = payload.incomingPreferences;
        importedPrefsCount = applyImportedPreferences(prefsObj);
        if (prefsObj.ganttflow_theme === 'dark' || prefsObj.ganttflow_theme === 'light') {
          setDarkMode(prefsObj.ganttflow_theme === 'dark');
        }
        if (
          prefsObj.ganttflow_arrow_visibility === 'all' ||
          prefsObj.ganttflow_arrow_visibility === 'hover' ||
          prefsObj.ganttflow_arrow_visibility === 'critical' ||
          prefsObj.ganttflow_arrow_visibility === 'none'
        ) {
          setArrowVisibility(prefsObj.ganttflow_arrow_visibility);
        }
        if (
          prefsObj[RELEASE_GUIDE_VISIBILITY_KEY] === 'all' ||
          prefsObj[RELEASE_GUIDE_VISIBILITY_KEY] === 'selected' ||
          prefsObj[RELEASE_GUIDE_VISIBILITY_KEY] === 'none'
        ) {
          setReleaseGuideVisibility(prefsObj[RELEASE_GUIDE_VISIBILITY_KEY]);
        }
        if (typeof prefsObj.ganttflow_show_row_separators === 'boolean') {
          setShowRowSeparators(prefsObj.ganttflow_show_row_separators);
        }
        if (typeof prefsObj.ganttflow_show_weekend_shading === 'boolean') {
          setShowWeekendShading(prefsObj.ganttflow_show_weekend_shading);
        }
        if (Array.isArray(prefsObj[HIDDEN_RELEASES_STORAGE_KEY])) {
          setHiddenReleaseIds(prefsObj[HIDDEN_RELEASES_STORAGE_KEY] as string[]);
        }
        if (typeof prefsObj[CLEAR_HISTORY_ON_COMMIT_STORAGE_KEY] === 'boolean') {
          setClearHistoryOnCommit(prefsObj[CLEAR_HISTORY_ON_COMMIT_STORAGE_KEY]);
        }
        if (
          prefsObj[WORK_CALENDAR_STORAGE_KEY] &&
          typeof prefsObj[WORK_CALENDAR_STORAGE_KEY] === 'object'
        ) {
          const wc = prefsObj[WORK_CALENDAR_STORAGE_KEY] as Record<string, unknown>;
          if (typeof wc.workdaysOnly === 'boolean') {
            setWorkCalendar({
              workdaysOnly: wc.workdaysOnly,
              holidays: Array.isArray(wc.holidays) ? (wc.holidays as string[]) : [],
            });
          }
        }
      }

      if (!payload.ganttResult) {
        const parts: string[] = [];
        if (importedDevelopersCount > 0) parts.push(`${importedDevelopersCount} desarrolladores`);
        if (importedReleasesCount > 0) parts.push(`${importedReleasesCount} releases`);
        if (mode === 'clean' && replacedNotesCount > 0) {
          parts.push(`${replacedNotesCount} notas (limpio)`);
        } else if (importedNotesStats.addedCount + importedNotesStats.updatedCount > 0) {
          parts.push(
            `${importedNotesStats.addedCount} notas nuevas, ${importedNotesStats.updatedCount} actualizadas`
          );
        }
        if (importedCommitsCount > 0) parts.push(`${importedCommitsCount} commits`);
        if (importedHistoryCount > 0) parts.push(`${importedHistoryCount} entradas historial`);
        if (importedPrefsCount > 0) parts.push(`${importedPrefsCount} preferencias`);
        showToast(
          parts.length > 0
            ? `${mode === 'clean' ? 'Importación limpia' : 'Backup restaurado'} (${parts.join(' · ')})`
            : 'Archivo JSON importado sin cambios nuevos'
        );
        return;
      }

      const extraParts: string[] = [];
      if (importedDevelopersCount > 0) extraParts.push(`${importedDevelopersCount} dev`);
      if (importedReleasesCount > 0) extraParts.push(`${importedReleasesCount} releases`);
      if (mode === 'clean' && replacedNotesCount > 0) {
        extraParts.push(`${replacedNotesCount} notas`);
      } else if (importedNotesStats.addedCount + importedNotesStats.updatedCount > 0) {
        extraParts.push(
          `+${importedNotesStats.addedCount} notas` +
            (importedNotesStats.updatedCount > 0
              ? ` (${importedNotesStats.updatedCount} act.)`
              : '')
        );
      }
      if (importedCommitsCount > 0) extraParts.push(`${importedCommitsCount} commits`);
      if (importedHistoryCount > 0) extraParts.push(`${importedHistoryCount} historial`);
      if (importedPrefsCount > 0) extraParts.push(`${importedPrefsCount} prefs`);
      const extraSuffix = extraParts.length > 0 ? `, ${extraParts.join(', ')}` : '';

      if (mode === 'clean') {
        const clean = buildCleanGanttWorkspaceFromImport(payload.ganttResult);
        setProjects(clean.projects);
        setItems(clean.items);
        setSelectedProjectIds(clean.projects.map((p) => p.id));
        setSelectedProjectId('all');
        setSelectedEntity(null);

        if (importedHistoryCount === 0) {
          recordPlanChange(
            'create_item',
            'Importación limpia',
            `Importar limpio ${payload.fileName} (${clean.projects.length} proy, ${clean.items.length} tareas)`,
            clean.items,
            clean.projects
          );
        }

        const fit = computeFitToProjectScale(clean.items, 980);
        if (fit.spanDays > 0) {
          setDayWidth(fit.dayWidth);
        }
        showToast(
          `Importación limpia completada (${clean.projects.length} proy, ${clean.items.length} tareas${extraSuffix})`
        );
      } else {
        const merged = mergeImportedGanttData(effectiveProjects, items, payload.ganttResult, {
          developerIdMap,
        });
        setProjects(merged.projects);
        setItems(merged.items);
        setSelectedProjectIds((prev) => {
          const next = new Set(prev);
          for (const pid of merged.mergedProjectIds) {
            next.add(pid);
          }
          return Array.from(next);
        });
        setSelectedProjectId('all');

        if (importedHistoryCount === 0) {
          recordPlanChange(
            'create_item',
            'Importación',
            `Importar ${payload.fileName} (+${merged.addedItemsCount} tareas)`,
            merged.items,
            merged.projects
          );
        }

        const fit = computeFitToProjectScale(merged.items, 980);
        if (fit.spanDays > 0) {
          setDayWidth(fit.dayWidth);
        }
        showToast(
          `Datos fusionados (+${merged.addedProjectsCount} proy, +${merged.addedItemsCount} tareas nuevas, ${merged.updatedItemsCount} actualizadas${extraSuffix})`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al procesar los datos.';
      showToast(`Error al importar: ${msg}`);
    }
  };

  const handleImportJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleImportFile(file);
    }
    e.target.value = '';
  };

  const handleDragEnter = (e: React.DragEvent) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current += 1;
    setIsDraggingFile(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current -= 1;
    if (dragCounterRef.current <= 0) {
      dragCounterRef.current = 0;
      setIsDraggingFile(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = 0;
    setIsDraggingFile(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      handleImportFile(file);
    }
  };

  const embeddedReleaseCodeFilter =
    notesStructuredFilters.releaseId === 'all'
      ? 'all'
      : releases.find((r) => r.id === notesStructuredFilters.releaseId)?.code ?? 'all';

  const renderGanttWorkspace = (
    overrides?: Partial<React.ComponentProps<typeof GanttWorkspace>>
  ) => (
    <GanttWorkspace
      key={workspaceTabs.activeTab.id}
      items={computedItems}
      projects={effectiveProjects}
      releases={releases}
      releaseGuideVisibility={releaseGuideVisibility}
      groupingMode={groupingMode}
      onToggleGroupingMode={() =>
        setGroupingMode((prev) => (prev === 'release' ? 'project' : 'release'))
      }
      onOpenReleasesModal={() => openSettings('releases')}
      groupByProject={groupByProject}
      selectedProjectId={selectedProjectId}
      selectedProjectIds={selectedProjectIds}
      zoom={zoom}
      dayWidth={dayWidth}
      onChangeDayWidth={handleChangeDayWidth}
      sharedSearchQuery={sharedSearchQuery}
      onChangeSharedSearchQuery={setSharedSearchQuery}
      onFitToProject={(pid, opts) => handleFitToProject(pid, true, opts)}
      showCriticalPath={showCriticalPath}
      onToggleCriticalPath={() => setShowCriticalPath((prev) => !prev)}
      onScrollToToday={scrollToToday}
      showMetricsDrawer={showMetricsDrawer}
      onToggleMetricsDrawer={() => setShowMetricsDrawer((prev) => !prev)}
      metricsToggleBtnRef={metricsToggleBtnRef}
      showCpmFloat={showCpmFloat}
      autoCascade={autoCascade}
      arrowVisibility={arrowVisibility}
      onChangeArrowVisibility={setArrowVisibility}
      onUpdateItem={handleUpdateInline}
      onUpdateItems={handleUpdateItems}
      onReorderItem={handleReorderItem}
      onMoveItem={handleMoveItem}
      onMoveItems={handleMoveItems}
      onEditModal={handleOpenEditModal}
      onDeleteItem={handleDeleteItem}
      onDuplicateItem={handleDuplicateItem}
      onQuickAdd={handleOpenCreateModal}
      onToggleGroupByProject={() => setGroupByProject((prev) => !prev)}
      onToggleProjectCollapse={handleToggleProjectCollapse}
      onUpdateProject={handleUpdateProject}
      onReorderProject={handleReorderProject}
      onMoveProject={handleMoveProject}
      onMergeProjects={handleRequestMergeProjects}
      onMoveProjectToRelease={handleAssignProjectToRelease}
      onChangeProjectColor={handleChangeProjectColor}
      onAutoColorProjects={handleAutoColorProjects}
      onAutoColorTasks={handleAutoColorTasks}
      onDeleteProject={handleDeleteProject}
      onCreateProject={handleCreateProject}
      onOpenNewProjectWizard={() => setHeaderWizardOpen(true)}
      onCreateDigiTask={handleCreateDigiTask}
      onCreateTaskDirect={handleCreateTaskDirect}
      onCreateUnassignedTask={handleCreateUnassignedTask}
      duplicateAlerts={duplicateAlerts}
      onOpenWarnings={(subTab, entityId) => {
        setShowCommitsSidebar(true);
        setRightSidebarTab('warnings');
        if (subTab) {
          setWarningsSubTab(subTab);
          setFocusedWarningTarget(entityId ? { subTab, entityId, nonce: Date.now() } : null);
        }
      }}
      onSetProjectsCollapsedInRelease={handleSetProjectsCollapsedInRelease}
      scrollContainerRef={scrollContainerRef}
      showTable={showTable}
      onToggleShowTable={() => setShowTable((prev) => !prev)}
      onCycleLayoutMode={cycleLayoutMode}
      layoutCycleDirection={layoutCycleDirection}
      showRowSeparators={showRowSeparators}
      onToggleRowSeparators={() => setShowRowSeparators((prev) => !prev)}
      showWeekendShading={showWeekendShading}
      onToggleWeekendShading={() => setShowWeekendShading((prev) => !prev)}
      hiddenReleaseIds={hiddenReleaseIds}
      onToggleHideRelease={handleToggleHideRelease}
      onResetHiddenReleases={handleResetHiddenReleases}
      truncateCharLimit={truncateCharLimit}
      onChangeTruncateCharLimit={setTruncateCharLimit}
      isFocusMode={isFocusMode}
      focusEntity={focusEntity}
      onExitFocusMode={handleExitFocusMode}
      onSetFocusEntity={handleSetFocusEntity}
      selectedEntity={selectedEntity}
      onSelectEntity={(entity) => {
        setSelectedEntity(entity);
        if (entity) {
          if (viewFormat !== 'notes') {
            setShowCommitsSidebar(true);
            setRightSidebarTab('details');
          }
        } else if (rightSidebarTab === 'details') {
          setShowCommitsSidebar(false);
        }
      }}
      useRightSidebarInspector={true}
      selectedPlatform={selectedPlatform}
      onChangeSelectedPlatform={setSelectedPlatform}
      baselineSnapshot={baselineSnapshot}
      workCalendar={workCalendar}
      viewFormat={viewFormat}
      onChangeViewFormat={switchViewFormat}
      beforeViewFormatChangeRef={beforeViewFormatChangeRef}
      onOpenSavedFilterInNewTab={(filter) => {
        if (currentView !== 'gantt') setCurrentView('gantt');
        workspaceTabs.openSavedFilterInNewTab(filter);
      }}
      registerFilteredExcelGetter={(getter) => {
        filteredExcelGetterRef.current = getter;
      }}
      persistedState={workspaceTabs.activeTab.viewState}
      onPersistState={(snap) => handlePersistGanttViewStateForTab(workspaceTabs.activeTab.id, snap)}
      onUpdateRelease={handleUpdateRelease}
      linkedNoteBridge={linkedNoteBridge}
      developers={developersStore.developers}
      ticketTypeRules={ticketTypeRules}
      externalCollapsedReleaseIds={collapsedReleaseIds}
      onChangeCollapsedReleaseIds={setCollapsedReleaseIds}
      hierarchyStyle={hierarchyStyle}
      onChangeHierarchyStyle={setHierarchyStyle}
      hierarchySize={hierarchySize}
      onChangeHierarchySize={setHierarchySize}
      renderSelectedEntityNotesPane={(target, _searchQuery, searchContext) => (
        <ProjectDetailView
          selectedEntity={target}
          releases={releases}
          projects={effectiveProjects}
          items={computedItems}
          notes={freeNotes.notes}
          developers={developersStore.developers}
          mentionCandidates={noteMentionCandidates}
          liveEntityIds={liveEntityIds}
          searchHighlightTerms={searchContext?.highlightTerms}
          initialSearchMatchIdx={searchContext?.initialMatchIdx}
          searchScrollSeq={searchContext?.scrollSeq}
          onUpdateProject={handleUpdateProject}
          onUpdateItems={handleUpdateItems}
          onCreateDeveloper={developersStore.createDeveloper}
          onCreateTaskInProject={(projectId) => handleCreateTaskDirect(projectId)}
          onUpdateNote={handleUpdateNoteWithEntitySync}
          onEnsureLinkedNote={freeNotes.ensureLinkedNote}
          onClickMention={(mention) => {
            const targetType: 'release' | 'project' | 'task' =
              mention.entityType === 'milestone' ? 'task' : mention.entityType;
            setSelectedEntity({
              type: targetType,
              id: mention.id,
              name: mention.label,
            });
          }}
          onSelectEntity={(nextEntity) => {
            setSelectedEntity(nextEntity);
          }}
          onSwitchViewFormat={(fmt) => {
            switchViewFormat(fmt);
            setShowTable(true);
          }}
          onOpenNoteInNotesPage={(noteId) => {
            handleSelectNoteForTab(noteId);
            navigateToView('notes');
          }}
          onDeleteProject={handleDeleteProject}
          onToggleProjectLock={(proj) => {
            if (proj.locked) {
              setAppLockedAlert({
                project: proj,
                attemptedAction: 'desbloquear proyecto desde Detalle',
              });
            } else {
              handleUpdateProject({ ...proj, locked: true });
            }
          }}
          onDeleteTask={handleDeleteItem}
        />
      )}
      {...overrides}
    />
  );

  return (
    <div
      className={`${
        currentView === 'gantt' || currentView === 'notes' || currentView === 'search'
          ? 'h-screen overflow-hidden'
          : 'min-h-screen'
      } flex flex-col bg-[#F4F4F1] dark:bg-[#0C0C09] text-[#0C0C09] dark:text-[#F4F4F1] selection:bg-indigo-500/20 selection:text-inherit dark:selection:bg-indigo-400/35 relative font-sans`}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Top Navigation Bar — Single Clean 48px Bar */}
      <header className="sticky top-0 z-50 shrink-0 h-12 px-4 bg-[#F4F4F1] dark:bg-[#0C0C09] border-b border-[#0C0C09] dark:border-zinc-800 flex items-center justify-between gap-3 select-none">
        
        {/* LEFT + CENTER: Back/Forward Navigation History + Internal Workspace Tabs + Contextual Alerts */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className="inline-flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              data-testid="header-nav-back-btn"
              disabled={!canNavBack}
              onClick={handleNavBack}
              title={navBackTooltip}
              aria-label="Atrás"
              className={`w-7 h-7 rounded-[4px] border flex items-center justify-center transition ${
                canNavBack
                  ? 'bg-white dark:bg-zinc-900 border-[#0C0C09]/25 dark:border-zinc-700 text-[#0C0C09] dark:text-zinc-200 hover:bg-[#EAEAE5] dark:hover:bg-zinc-800 cursor-pointer'
                  : 'bg-transparent border-transparent text-[#A8A8A2] dark:text-zinc-600 opacity-45 cursor-not-allowed'
              }`}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              data-testid="header-nav-forward-btn"
              disabled={!canNavForward}
              onClick={handleNavForward}
              title={navForwardTooltip}
              aria-label="Adelante"
              className={`w-7 h-7 rounded-[4px] border flex items-center justify-center transition ${
                canNavForward
                  ? 'bg-white dark:bg-zinc-900 border-[#0C0C09]/25 dark:border-zinc-700 text-[#0C0C09] dark:text-zinc-200 hover:bg-[#EAEAE5] dark:hover:bg-zinc-800 cursor-pointer'
                  : 'bg-transparent border-transparent text-[#A8A8A2] dark:text-zinc-600 opacity-45 cursor-not-allowed'
              }`}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Selector exclusivo de página: Underline tabs (Planificación | Notas | Calendario | Buscar) */}
          <div
            data-testid="header-page-selector"
            role="group"
            aria-label="Selector de página"
            className="inline-flex items-stretch gap-1 h-12 shrink-0"
          >
            <button
              type="button"
              data-testid="header-planning-btn"
              aria-pressed={currentView === 'gantt'}
              onClick={() => {
                setUniversalSearchActive(false);
                navigateToView('gantt');
              }}
              className={`h-full flex items-center gap-1.5 px-2.5 border-b-2 text-xs transition cursor-pointer shrink-0 ${
                currentView === 'gantt'
                  ? 'border-[#0C0C09] dark:border-zinc-100 text-[#0C0C09] dark:text-zinc-100 font-semibold'
                  : 'border-transparent text-[#6B6B66] dark:text-zinc-400 font-medium hover:text-[#0C0C09] dark:hover:text-zinc-100 hover:border-[#D1D1CB] dark:hover:border-zinc-600'
              }`}
              title="Ir a Planificación (P)"
            >
              <GanttChart
                className={`w-3.5 h-3.5 shrink-0 ${
                  currentView === 'gantt'
                    ? 'text-[#0C0C09] dark:text-zinc-100'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              />
              <span>Planificación</span>
            </button>

            <button
              type="button"
              data-testid="header-notes-btn"
              aria-pressed={currentView === 'notes'}
              onClick={() => {
                setUniversalSearchActive(false);
                navigateToView('notes');
              }}
              className={`h-full flex items-center gap-1.5 px-2.5 border-b-2 text-xs transition cursor-pointer shrink-0 ${
                currentView === 'notes'
                  ? 'border-[#0C0C09] dark:border-zinc-100 text-[#0C0C09] dark:text-zinc-100 font-semibold'
                  : 'border-transparent text-[#6B6B66] dark:text-zinc-400 font-medium hover:text-[#0C0C09] dark:hover:text-zinc-100 hover:border-[#D1D1CB] dark:hover:border-zinc-600'
              }`}
              title="Abrir Notas y Búsqueda Universal (N · Cmd/Ctrl+Shift+F)"
            >
              <FileText
                className={`w-3.5 h-3.5 shrink-0 ${
                  currentView === 'notes' ? 'text-[#0C0C09] dark:text-zinc-100' : 'text-indigo-500'
                }`}
              />
              <span>Notas</span>
            </button>

            <button
              type="button"
              data-testid="header-calendar-btn"
              aria-pressed={currentView === 'calendar'}
              onClick={() => {
                setUniversalSearchActive(false);
                setCurrentView('calendar');
              }}
              className={`h-full flex items-center gap-1.5 px-2.5 border-b-2 text-xs transition cursor-pointer shrink-0 ${
                currentView === 'calendar'
                  ? 'border-[#0C0C09] dark:border-zinc-100 text-[#0C0C09] dark:text-zinc-100 font-semibold'
                  : 'border-transparent text-[#6B6B66] dark:text-zinc-400 font-medium hover:text-[#0C0C09] dark:hover:text-zinc-100 hover:border-[#D1D1CB] dark:hover:border-zinc-600'
              }`}
              title="Abrir Calendario de fechas y QGs (C)"
            >
              <Calendar
                className={`w-3.5 h-3.5 shrink-0 ${
                  currentView === 'calendar' ? 'text-[#0C0C09] dark:text-zinc-100' : 'text-sky-500'
                }`}
              />
              <span>Calendario</span>
              {calendarEntries.length > 0 && (
                <span
                  className={`px-1.5 py-0 rounded-full font-mono text-[10px] font-bold ${
                    currentView === 'calendar'
                      ? 'bg-[#0C0C09]/10 text-[#0C0C09] dark:bg-white/15 dark:text-zinc-100'
                      : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                  }`}
                >
                  {calendarEntries.length}
                </span>
              )}
            </button>

            <button
              type="button"
              data-testid="header-search-btn"
              aria-pressed={currentView === 'search'}
              onClick={() => openUniversalSearch()}
              className={`h-full flex items-center gap-1.5 px-2.5 border-b-2 text-xs transition cursor-pointer shrink-0 ${
                currentView === 'search'
                  ? 'border-[#0C0C09] dark:border-zinc-100 text-[#0C0C09] dark:text-zinc-100 font-semibold'
                  : 'border-transparent text-[#6B6B66] dark:text-zinc-400 font-medium hover:text-[#0C0C09] dark:hover:text-zinc-100 hover:border-[#D1D1CB] dark:hover:border-zinc-600'
              }`}
              title="Abrir Búsqueda Universal en Planificación y Notas (⌘F / B)"
            >
              <Search
                className={`w-3.5 h-3.5 shrink-0 ${
                  currentView === 'search' ? 'text-[#0C0C09] dark:text-zinc-100' : 'text-amber-500'
                }`}
              />
              <span>Buscar</span>
            </button>
          </div>

          <div className="w-px h-5 bg-[#D1D1CB] dark:bg-zinc-700 shrink-0" />

          <WorkspaceTabsBar
            tabs={workspaceTabs.tabs}
            activeTabId={workspaceTabs.activeTabId}
            onSelectTab={(tabId) => {
              const targetTab = workspaceTabs.tabs.find((t) => t.id === tabId);
              workspaceTabs.selectTab(tabId);
              const nextPage = targetTab?.pageView === 'notes' ? 'notes' : 'gantt';
              if (currentView !== nextPage) setCurrentView(nextPage);
            }}
            onCreateTab={() => {
              setCurrentView('gantt');
              workspaceTabs.createTab({ pageView: 'gantt' });
            }}
            onDuplicateTab={(tabId) => {
              const sourceTab = workspaceTabs.tabs.find((t) => t.id === tabId);
              const nextPage = sourceTab?.pageView === 'notes' ? 'notes' : 'gantt';
              if (currentView !== nextPage) setCurrentView(nextPage);
              workspaceTabs.duplicateTab(tabId);
            }}
            onRenameTab={workspaceTabs.renameTab}
            onCloseTab={workspaceTabs.closeTab}
            onCloseOtherTabs={workspaceTabs.closeOtherTabs}
            onReorderTabs={workspaceTabs.reorderTabs}
          />

          {/* Indicador discreto cuando hay proyectos ocultos (la gestión completa está en Ajustes → Proyectos) */}
          {selectedProjectIds.length < effectiveProjects.length && (
            <button
              type="button"
              data-testid="header-hidden-projects-btn"
              onClick={() => openSettings('projects')}
              className="flex items-center gap-1.5 px-2 py-1 rounded-[4px] border border-amber-600 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-xs font-medium transition cursor-pointer shrink-0 animate-fade-in"
              title={`Mostrando ${selectedProjectIds.length} de ${effectiveProjects.length} proyectos. Clic para gestionar en Ajustes → Proyectos.`}
            >
              <FolderKanban className="w-3.5 h-3.5 shrink-0" />
              <span className="font-mono text-[11px] font-bold">
                {selectedProjectIds.length}/{effectiveProjects.length}
              </span>
            </button>
          )}

          {/* Botón para restablecer releases ocultas cuando hay alguna oculta (Icon-Only) */}
          {hiddenReleaseIds.length > 0 && (
            <button
              type="button"
              data-testid="header-reset-hidden-releases-btn"
              onClick={handleResetHiddenReleases}
              className="p-1.5 rounded-[4px] border border-amber-600 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/60 transition cursor-pointer shrink-0 animate-fade-in flex items-center justify-center"
              title={`Hay ${hiddenReleaseIds.length} release(s) oculta(s). Clic para restablecer la visibilidad y ver todos los proyectos.`}
              aria-label="Restablecer visibilidad de releases"
            >
              <Eye className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            </button>
          )}

          {scenarioSavedToast && (
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] text-[11px] font-mono font-semibold text-white shadow-none animate-fade-in ${
                scenarioSavedToast.startsWith('Error')
                  ? 'bg-[#DC2626]'
                  : 'bg-[#16A34A]'
              }`}
            >
              {scenarioSavedToast.startsWith('Error') ? (
                <AlertTriangle className="w-3.5 h-3.5" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              {scenarioSavedToast}
            </span>
          )}
        </div>

        {/* RIGHT: Import/Export/Excel + Quick Theme Toggle + Unified Tools & Settings */}
        <div data-testid="header-right-actions" className="flex items-center gap-2 shrink-0">

          {/* Botones de Importar, Exportar JSON y Descargar Excel a la derecha de la barra superior */}
          <div ref={excelMenuRef} className="relative shrink-0">
            <div
              data-testid="header-import-export-group"
              className="flex items-center border border-[#0C0C09] dark:border-zinc-700 rounded-[4px] bg-white dark:bg-zinc-900 overflow-hidden shrink-0"
            >
              <button
                type="button"
                data-testid="header-import-btn"
                onClick={() => fileInputRef.current?.click()}
                className="p-1.5 text-[#0C0C09] dark:text-zinc-200 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 transition cursor-pointer flex items-center justify-center"
                title="Importar cronograma (JSON / CSV)"
                aria-label="Importar"
              >
                <Upload className="w-3.5 h-3.5 text-indigo-500" />
              </button>
              <div className="w-px h-3.5 bg-[#E2E2DC] dark:bg-zinc-800" />
              <button
                type="button"
                data-testid="header-export-btn"
                onClick={() => handleExportJSON()}
                className="p-1.5 text-[#0C0C09] dark:text-zinc-200 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 transition cursor-pointer flex items-center justify-center"
                title="Exportar JSON rápido (configurable en Ajustes) · Cmd/Ctrl+S"
                aria-label="Exportar"
              >
                <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              </button>
              <div className="w-px h-3.5 bg-[#E2E2DC] dark:bg-zinc-800" />
              <button
                type="button"
                data-testid="header-export-excel-btn"
                onClick={() => setShowExcelMenu((prev) => !prev)}
                className={`p-1.5 text-[#0C0C09] dark:text-zinc-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition cursor-pointer flex items-center justify-center ${
                  showExcelMenu ? 'bg-emerald-50 dark:bg-emerald-950/50' : ''
                }`}
                title="Descargar Excel (.xlsx): completo o vista filtrada actual"
                aria-label="Descargar Excel (.xlsx)"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400"
                  aria-hidden="true"
                >
                  <path
                    d="M11 3.5H19.5C20.3284 3.5 21 4.17157 21 5V19C21 19.8284 20.3284 20.5 19.5 20.5H11"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                  />
                  <path
                    d="M15 9H18.5M15 12.5H18.5M15 16H18.5"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                  <rect x="2.5" y="5" width="11.5" height="14" rx="2" fill="currentColor" />
                  <path
                    d="M6 9L10.5 15M10.5 9L6 15"
                    className="stroke-white dark:stroke-[#0C0C09]"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </div>

            {showExcelMenu && (
              <div
                data-testid="header-excel-export-menu"
                className="absolute right-0 top-full mt-1.5 w-60 rounded-[5px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-xl z-50 p-1 text-xs"
              >
                <button
                  type="button"
                  data-testid="excel-export-full-btn"
                  onClick={handleExportExcel}
                  className="w-full px-2.5 py-2 rounded-[3px] text-left hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition cursor-pointer flex flex-col gap-0.5"
                >
                  <span className="font-semibold text-[#0C0C09] dark:text-zinc-100">
                    Excel completo (.xlsx)
                  </span>
                  <span className="text-[10px] text-[#6B6B66] dark:text-zinc-400">
                    Todos los proyectos, tareas y Catálogo de Releases
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="excel-export-filtered-btn"
                  onClick={handleExportFilteredExcel}
                  className="w-full px-2.5 py-2 rounded-[3px] text-left hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition cursor-pointer flex flex-col gap-0.5 border-t border-[#E2E2DC] dark:border-zinc-800 mt-0.5"
                >
                  <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                    Excel vista actual (.xlsx)
                  </span>
                  <span className="text-[10px] text-[#6B6B66] dark:text-zinc-400">
                    Respeta los filtros y columnas visibles en tabla
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* Selector Rápido de Tema (Claro / Oscuro) */}
          <button
            type="button"
            data-testid="header-theme-toggle-btn"
            onClick={() => setDarkMode((prev) => !prev)}
            className="p-1.5 rounded-[4px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[#0C0C09] dark:text-zinc-200 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 transition shadow-none cursor-pointer flex items-center justify-center"
            aria-label={darkMode ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            title={darkMode ? 'Modo claro' : 'Modo oscuro'}
          >
            {darkMode ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-[#0C0C09]" />
            )}
          </button>

          {/* Acceso Directo a Configuración (General, Releases, Historial y Versiones) */}
          <button
            type="button"
            data-testid="header-settings-btn"
            onClick={() => openSettings('general')}
            className={`p-1.5 rounded-[4px] border transition cursor-pointer shrink-0 flex items-center justify-center ${
              showSettingsModal
                ? 'bg-[#0C0C09] border-[#0C0C09] text-white dark:bg-zinc-100 dark:border-white dark:text-[#0C0C09]'
                : 'bg-white dark:bg-zinc-900 border-[#0C0C09] dark:border-zinc-700 text-[#0C0C09] dark:text-zinc-200 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800'
            }`}
            title="Configuración (General: G · Historial: H · Versiones: V · Ayuda: A)"
            aria-label="Ajustes"
          >
            <Settings className="w-3.5 h-3.5 text-current" />
          </button>

          {/* Compact Conflict Indicator Pill (opens Warnings tab in RightSidePanel) */}
          {metrics.conflictCount > 0 && (
            <button
              type="button"
              data-testid="header-conflicts-pill"
              onClick={() => {
                setShowCommitsSidebar(true);
                setRightSidebarTab('warnings');
                setWarningsSubTab('conflicts');
                setFocusedWarningTarget(null);
              }}
              className="px-2 py-1 rounded-[4px] border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition shrink-0"
              title="Ver conflictos de dependencias en Warnings"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
              <span>{metrics.conflictCount}</span>
            </button>
          )}

          {/* Toggle Side Bar: Detalles, Commits y Conflictos */}
          <button
            type="button"
            data-testid="toggle-commits-sidebar-btn"
            onClick={() => setShowCommitsSidebar((prev) => !prev)}
            className={`relative p-1.5 rounded-[4px] border transition cursor-pointer shrink-0 flex items-center justify-center ${
              showCommitsSidebar
                ? 'bg-[#0C0C09] border-[#0C0C09] text-white dark:bg-zinc-100 dark:border-white dark:text-[#0C0C09]'
                : 'bg-white dark:bg-zinc-900 border-[#0C0C09] dark:border-zinc-700 text-[#0C0C09] dark:text-zinc-200 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800'
            }`}
            aria-label="Mostrar u ocultar panel lateral de commits"
            title="Panel lateral de detalles, cambios, commits y warnings (I o ])"
          >
            <PanelRight className="w-4 h-4 text-current" />
            {pendingCommitChanges.length > 0 && (
              <span
                data-testid="pending-commits-dot"
                className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-amber-500 ring-2 ring-white dark:ring-[#0C0C09]"
                title={`${pendingCommitChanges.length} cambio(s) pendiente(s) de commit`}
              />
            )}
          </button>

        </div>
      </header>

      {/* Collapsible Metrics Drawer (Hidden by default) */}
      {showMetricsDrawer && (
        <div
          ref={metricsDrawerRef}
          className="px-4 py-3 bg-white dark:bg-[#0C0C09] border-b border-[#0C0C09] dark:border-zinc-800 text-xs"
        >
          <div className="w-full">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#6B6B66] dark:text-zinc-400">
                Métricas Clave del Proyecto
              </span>
              <button
                type="button"
                onClick={() => setShowMetricsDrawer(false)}
                className="text-[#6B6B66] hover:text-[#0C0C09] dark:hover:text-white text-xs cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <div
                className="p-2.5 rounded-[4px] bg-[#F4F4F1] dark:bg-zinc-900 border border-[#E2E2DC] dark:border-zinc-800"
                title="Número de proyectos visibles y duración total en días calendario desde la primera hasta la última tarea"
              >
                <div className="text-[#6B6B66] dark:text-zinc-400 text-[10px] font-mono uppercase">Duración Total</div>
                <div className="font-semibold text-[#0C0C09] dark:text-white mt-0.5">
                  {metrics.projectsCount} proy · {metrics.totalDays}d
                </div>
              </div>
              <div
                className="p-2.5 rounded-[4px] bg-[#F4F4F1] dark:bg-zinc-900 border border-[#E2E2DC] dark:border-zinc-800"
                title="Total de tareas activas y porcentaje medio de progreso completado"
              >
                <div className="text-[#6B6B66] dark:text-zinc-400 text-[10px] font-mono uppercase">Avance Global</div>
                <div className="font-semibold text-[#0C0C09] dark:text-white mt-0.5">
                  {metrics.tasksCount} tareas · {metrics.avgProgress}%
                </div>
              </div>
              <div
                className="p-2.5 rounded-[4px] bg-[#F4F4F1] dark:bg-zinc-900 border border-[#E2E2DC] dark:border-zinc-800"
                title="Cantidad total de hitos (fechas clave de duración 0 días) en los proyectos visibles"
              >
                <div className="text-[#6B6B66] dark:text-zinc-400 text-[10px] font-mono uppercase">Hitos Clave</div>
                <div className="font-semibold text-[#D97706] mt-0.5">
                  {metrics.milestonesCount} hitos
                </div>
              </div>
              <div
                className="p-2.5 rounded-[4px] bg-[#F4F4F1] dark:bg-zinc-900 border border-[#E2E2DC] dark:border-zinc-800"
                title="Suma de días de margen o holgura configurados en las tareas del cronograma"
              >
                <div className="text-[#6B6B66] dark:text-zinc-400 text-[10px] font-mono uppercase">Holgura (Slack)</div>
                <div className="font-semibold text-[#312C85] dark:text-indigo-400 mt-0.5">
                  +{metrics.totalSlackDays}d de margen
                </div>
              </div>
              <div
                className="p-2.5 rounded-[4px] bg-[#F4F4F1] dark:bg-zinc-900 border border-[#E2E2DC] dark:border-zinc-800"
                title="Número de tareas críticas (holgura total 0) cuyo retraso impactaría directamente la fecha fin del plan"
              >
                <div className="text-[#6B6B66] dark:text-zinc-400 text-[10px] font-mono uppercase">Ruta Crítica</div>
                <div className="font-semibold text-[#DC2626] mt-0.5">
                  {metrics.criticalCount} críticas
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area + Right Commit History Sidebar */}
      <RichChipNavigationContext.Provider
        value={{
          onOpenDateInCalendar: handleOpenDateInCalendar,
          onSelectHashtag: handleSelectInlineHashtag,
          releases,
        }}
      >
      <div
        className={`flex flex-1 min-h-0 w-full ${
          currentView === 'gantt' || currentView === 'notes' ? 'overflow-hidden' : ''
        }`}
      >
        <main
          data-testid="app-main-shell"
          className={`flex-1 flex flex-col w-full min-h-0 min-w-0 ${
            currentView === 'gantt' || currentView === 'notes'
              ? 'p-0 gap-0 overflow-hidden'
              : 'px-2 sm:px-4 py-2 sm:py-3 gap-2'
          }`}
        >
        {currentView === 'calendar' ? (
          <CalendarPage
            entries={calendarEntries}
            focusedDate={calendarFocusedDate}
            activeTagFilter={calendarTagFilter}
            onChangeTagFilter={setCalendarTagFilter}
            onBackToGantt={() => navigateToView('gantt')}
            onNavigateToEntity={(target) =>
              handleNavigateFromNoteMention({
                id: target.id,
                entityType: target.entityType,
                label: target.label,
              })
            }
          />
        ) : currentView === 'notes' ? (
          <FreeNotesPage
            key={workspaceTabs.activeTabId}
            freeNotesOnly
            developers={developersStore.developers}
            initialEnabledCategories={['notes']}
            notes={freeNotes.notes}
            activeNoteId={activeTabNoteId}
            onSelectNote={handleSelectNoteForTab}
            onCreateNote={(template, options) => {
              const created = freeNotes.createNote(template, options);
              if (created?.id) {
                const tabId = workspaceTabs.activeTab.id;
                setActiveNoteIdByTabId((prev) => ({ ...prev, [tabId]: created.id }));
              }
              return created;
            }}
            onUpdateNote={handleUpdateNoteWithEntitySync}
            onReorderNote={freeNotes.reorderNote}
            onDuplicateNote={(id) => {
              const duplicated = freeNotes.duplicateNote(id);
              if (duplicated?.id) {
                const tabId = workspaceTabs.activeTab.id;
                setActiveNoteIdByTabId((prev) => ({ ...prev, [tabId]: duplicated.id }));
              }
              return duplicated;
            }}
            onDeleteNote={freeNotes.deleteNote}
            onRestoreNote={freeNotes.restoreNote}
            onUndoNotes={freeNotes.undoNotes}
            onRedoNotes={freeNotes.redoNotes}
            onTogglePinNote={freeNotes.togglePinNote}
            mentionCandidates={noteMentionCandidates}
            liveEntityIds={liveEntityIds}
            planHierarchy={notesPlanHierarchy}
            hierarchyActions={notesHierarchyActions}
            hierarchyDisplay={notesHierarchyDisplay}
            hierarchySize={hierarchySize}
            onChangeHierarchySize={setHierarchySize}
            noteTemplates={noteTemplates}
            showQuickNoteTemplates={showQuickNoteTemplates}
            universalSearchDocs={universalSearchDocs}
            universalSearchActive={universalSearchActive}
            universalSearchFocusSeq={universalSearchFocusSeq}
            sharedSearchQuery={sharedSearchQuery}
            onChangeSharedSearchQuery={setSharedSearchQuery}
            structuredFilters={notesStructuredFilters}
            onChangeStructuredFilters={setNotesStructuredFilters}
            onSelectPlanningEntity={(entity) => {
              setSelectedEntity(entity);
              if (entity) {
                setShowCommitsSidebar(true);
                setRightSidebarTab('details');
              }
            }}
            renderFullGanttWorkspace={() => renderGanttWorkspace()}
            renderGanttTimeline={(externalVerticalScrollRef) =>
              renderGanttWorkspace({
                embeddedInNotes: true,
                viewFormat: 'gantt',
                showTable: false,
                externalTypeFilter: notesStructuredFilters.type,
                externalReleaseFilter: embeddedReleaseCodeFilter,
                externalPlatformFilter: notesStructuredFilters.platform,
                externalAlertFilter: notesStructuredFilters.alertLevel,
                externalTeamFilter: notesStructuredFilters.team,
                externalVerticalScrollRef,
                persistedState: {
                  timelineScrollLeft:
                    pageViewStateRef.current.notes?.embeddedTimelineScrollLeft ??
                    workspaceTabs.activeTab.viewState.timelineScrollLeft ??
                    0,
                  timelineScrollTop:
                    pageViewStateRef.current.notes?.embeddedTimelineScrollTop ??
                    workspaceTabs.activeTab.viewState.timelineScrollTop ??
                    0,
                  windowScrollY:
                    pageViewStateRef.current.notes?.embeddedTimelineScrollTop ??
                    workspaceTabs.activeTab.viewState.timelineScrollTop ??
                    0,
                },
                onPersistState: (embeddedSnap) => {
                  const prevNotes = pageViewStateRef.current.notes;
                  if (!prevNotes) return;
                  pageViewStateRef.current = {
                    ...pageViewStateRef.current,
                    notes: {
                      ...prevNotes,
                      embeddedTimelineScrollLeft: embeddedSnap.timelineScrollLeft,
                      embeddedTimelineScrollTop: embeddedSnap.timelineScrollTop,
                    },
                  };
                  savePersistedPageViewStates(pageViewStateRef.current);
                },
                onSelectEntity: (entity) => setSelectedEntity(entity),
              })
            }
            onOpenUniversalSearch={openUniversalSearch}
            onCloseUniversalSearch={(returnToPrevious = true) =>
              closeUniversalSearch(returnToPrevious)
            }
            onCreateLinkedNoteForEntity={handleCreateLinkedNoteForSearchDoc}
            onOpenCalendar={() => {
              setUniversalSearchActive(false);
              navigateToView('calendar');
            }}
            onClickMention={(mention) => {
              setUniversalSearchActive(false);
              handleNavigateFromNoteMention(mention);
            }}
            onBackToGantt={() => {
              setUniversalSearchActive(false);
              navigateToView('gantt');
            }}
            storageError={freeNotes.storageError}
            persistedState={{
              ...(workspaceTabs.activeTab.notesViewState ?? {}),
              sidebarWidth:
                typeof workspaceTabs.activeTab.viewState.splitWidth === 'number'
                  ? workspaceTabs.activeTab.viewState.splitWidth
                  : (workspaceTabs.activeTab.notesViewState?.sidebarWidth ??
                    pageViewStateRef.current.notes?.sidebarWidth),
            }}
            onPersistState={(snap) =>
              handlePersistFreeNotesViewStateForTab(workspaceTabs.activeTab.id, snap)
            }
          />
        ) : currentView === 'search' ? (
          <UniversalSearchPage
            releases={releases}
            projects={effectiveProjects}
            items={computedItems}
            notes={freeNotes.notes}
            developers={developersStore.developers}
            hiddenReleaseIds={hiddenReleaseIds}
            focusSeq={universalSearchFocusSeq}
            mentionCandidates={noteMentionCandidates}
            liveEntityIds={liveEntityIds}
            onUpdateProject={handleUpdateProject}
            onUpdateItems={handleUpdateItems}
            onCreateDeveloper={developersStore.createDeveloper}
            onCreateTaskInProject={(projectId) => handleCreateTaskDirect(projectId)}
            onUpdateNote={handleUpdateNoteWithEntitySync}
            onDuplicateNote={freeNotes.duplicateNote}
            onDeleteNote={freeNotes.deleteNote}
            onTogglePinNote={freeNotes.togglePinNote}
            onEnsureLinkedNote={freeNotes.ensureLinkedNote}
            onOpenPlanningEntity={(target, fmt) => {
              setUniversalSearchActive(false);
              setSelectedEntity(target);
              if (fmt) {
                switchViewFormat(fmt);
                setShowTable(true);
              } else {
                navigateToView('gantt');
              }
            }}
            onOpenNoteInNotesPage={(noteId) => {
              setUniversalSearchActive(false);
              handleSelectNoteForTab(noteId);
              navigateToView('notes');
            }}
          />
        ) : currentView === 'help' ? (
          <HelpPage
            onBackToGantt={() => navigateToView('gantt')}
            persistedState={pageViewStateRef.current.help}
            onPersistState={handlePersistHelpViewState}
          />
        ) : currentView === 'history' ? (
          <PlanHistoryPage
            history={history}
            currentIndex={historyIndex}
            canUndo={canUndo}
            canRedo={canRedo}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onRestoreSnapshot={handleRestoreSnapshot}
            onRevertEntry={handleRevertHistoryEntry}
            onBackToGantt={() => navigateToView('gantt')}
            onClearHistory={handleClearHistory}
            releases={releases}
            persistedState={pageViewStateRef.current.history}
            onPersistState={handlePersistHistoryViewState}
          />
        ) : (
          <>
            {/* Focus Mode active banner */}
            {isFocusMode && focusEntity && (
              <div
                data-testid="focus-mode-active-banner"
                className="flex items-center justify-between gap-4 px-4 py-2 rounded-none border-b border-indigo-700 bg-indigo-600 text-white text-xs font-semibold animate-fade-in"
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <Sparkles className="w-4 h-4 text-amber-300 animate-pulse shrink-0" />
                  <span>
                    <strong>MODO ENFOQUE ACTIVO:</strong> Viendo únicamente elementos relacionados con {focusEntity.type === 'task' ? 'la tarea' : focusEntity.type === 'project' ? 'el proyecto' : 'la release'}{' '}
                    <strong className="underline underline-offset-2">&ldquo;{focusEntity.name || focusEntity.id}&rdquo;</strong>
                  </span>
                  {focusRelatedItemCount === 0 && (
                    <span className="px-2 py-0.5 rounded bg-amber-400 text-amber-950 font-bold text-[10px]">
                      ⚠️ Sin tareas asociadas
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {focusRelatedItemCount === 0 && focusEntity.type === 'project' && (
                    <button
                      type="button"
                      data-testid="focus-empty-create-task-btn"
                      onClick={() => handleOpenCreateModal('task', focusEntity.id)}
                      className="px-2.5 py-1 rounded-[3px] bg-amber-300 text-amber-950 font-bold hover:bg-amber-200 transition cursor-pointer text-xs flex items-center gap-1 shrink-0"
                      title="Crear primera tarea en este proyecto"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>+ Crear Tarea</span>
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="exit-focus-mode-btn"
                    onClick={handleExitFocusMode}
                    className="px-3 py-1 rounded-[3px] bg-white text-indigo-900 font-bold hover:bg-zinc-100 transition cursor-pointer text-xs flex items-center gap-1.5 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Salir del Enfoque</span>
                  </button>
                </div>
              </div>
            )}

            {/* Active Baseline Comparison Banner */}
            {baselineSnapshot && (
              <div
                data-testid="active-baseline-banner"
                className="flex items-center justify-between gap-3 px-4 py-1.5 rounded-none bg-slate-100 dark:bg-zinc-900 border-b border-[#0C0C09]/30 dark:border-zinc-700 text-xs"
              >
                <span className="text-[#0C0C09] dark:text-zinc-200 truncate">
                  Comparando con Línea Base:{' '}
                  <strong className="font-semibold">«{baselineSnapshot.label}»</strong>
                </span>
                <button
                  type="button"
                  data-testid="clear-baseline-btn"
                  onClick={() => setActiveBaselineCommitId(null)}
                  className="px-2 py-0.5 rounded-[3px] border border-[#0C0C09]/40 dark:border-zinc-600 text-[11px] font-medium hover:bg-white dark:hover:bg-zinc-800 transition cursor-pointer shrink-0"
                >
                  Desactivar Línea Base
                </button>
              </div>
            )}

            {/* Interactive Split-Pane Gantt Chart & WBS Table with Project Grouping */}
            {renderGanttWorkspace()}
          </>
        )}
        </main>

        {showCommitsSidebar && currentView !== 'calendar' && (
          <div
            data-testid="right-side-panel-overlay"
            className="fixed top-12 right-0 bottom-0 z-40 flex shadow-2xl"
          >
          <RightSidePanel
            developers={developersStore.developers}
            onCreateDeveloper={developersStore.createDeveloper}
            activeTab={rightSidebarTab}
            onChangeTab={setRightSidebarTab}
            onClose={() => {
              setShowCommitsSidebar(false);
              if (rightSidebarTab === 'details') {
                setSelectedEntity(null);
              }
            }}
            selectedEntity={selectedEntity}
            onSelectEntity={(entity) => {
              setSelectedEntity(entity);
            }}
            items={computedItems}
            projects={effectiveProjects}
            releases={releases}
            workCalendar={workCalendar}
            onEditTask={(it) => handleOpenEditModal(it)}
            onUpdateItem={handleUpdateInline}
            onDeleteTask={handleDeleteItem}
            onUpdateProject={handleUpdateProject}
            onUpdateRelease={handleUpdateRelease}
            onDeleteProject={handleDeleteProject}
            linkedNoteBridge={linkedNoteBridge}
            hideDuplicateSeguimientoEditor={currentView === 'gantt' && viewFormat === 'notes'}
            hideDetailsTab={currentView === 'gantt' && viewFormat === 'notes'}
            hideWarningsTab={currentView === 'gantt' && viewFormat === 'notes'}
            onToggleProjectLock={(proj) => {
              if (proj.locked) {
                setAppLockedAlert({
                  project: proj,
                  attemptedAction: 'desbloquear proyecto desde el panel de detalles',
                });
              } else {
                handleUpdateProject({ ...proj, locked: true });
              }
            }}
            isFocusMode={isFocusMode}
            focusEntity={focusEntity}
            onSetFocusEntity={handleSetFocusEntity}
            onExitFocusMode={handleExitFocusMode}
            hiddenReleaseIds={hiddenReleaseIds}
            onToggleHideRelease={handleToggleHideRelease}
            onOpenReleasesModal={() => openSettings('releases')}
            commits={commits}
            pendingChanges={pendingCommitChanges}
            activeBaselineCommitId={activeBaselineCommitId}
            onToggleBaselineCommit={setActiveBaselineCommitId}
            comparedCommitIds={comparedCommitIds}
            onToggleCompareCommit={handleToggleCompareCommit}
            onClearCompareCommits={handleClearCompareCommits}
            onCreateCommit={handleCreateCommit}
            onRestoreCommit={handleRestoreCommit}
            conflictItems={metrics.conflictItems}
            onNavigateToConflictItem={handleNavigateToConflictItem}
            onResolveAllConflicts={handleResolveAllConflicts}
            duplicateAlerts={duplicateAlerts}
            onDismissDuplicate={handleDismissDuplicate}
            onDismissAllDuplicates={handleDismissAllDuplicates}
            onRescanDuplicates={handleRescanDuplicates}
            onNavigateToDuplicateEntity={handleNavigateToDuplicateEntity}
            activeWarningsSubTab={warningsSubTab}
            onChangeWarningsSubTab={(sub) => {
              setWarningsSubTab(sub);
              setFocusedWarningTarget(null);
            }}
            focusedWarningTarget={focusedWarningTarget}
            history={history}
            currentHistoryIndex={historyIndex}
            onRestoreHistorySnapshot={handleRestoreSnapshot}
          />
          </div>
        )}
      </div>
      </RichChipNavigationContext.Provider>

      {/* Modal de Creación de Proyecto con Selección de Release */}
      {createProjectModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="create-project-modal"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setCreateProjectModalOpen(false);
            }
          }}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-zinc-900 border border-[#0C0C09] dark:border-zinc-700 rounded-[6px] shadow-2xl p-5 text-[#0C0C09] dark:text-zinc-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E2DC] dark:border-zinc-800">
              <div className="flex items-center gap-2">
                <FolderKanban className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                <h3 className="font-display font-bold text-sm tracking-tight">Crear Nuevo Proyecto</h3>
              </div>
              <button
                type="button"
                onClick={() => setCreateProjectModalOpen(false)}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 transition"
                aria-label="Cerrar modal de creación de proyecto"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = newProjectFormName.trim();
                if (!trimmed) return;
                handleCreateProject({
                  name: trimmed,
                  color: newProjectFormColor as any,
                  releaseId: newProjectFormReleaseId || releases[0]?.id || 'rel-t-26-12-1',
                  platform: newProjectFormPlatform,
                  alertLevel: newProjectFormAlertLevel,
                });
                setNewProjectFormPlatform('iOS/Android');
                setNewProjectFormAlertLevel(0);
                setCreateProjectModalOpen(false);
              }}
              className="mt-4 space-y-4"
            >
              <div>
                <label className="block text-xs font-semibold text-[#0C0C09] dark:text-zinc-300 mb-1">
                  Nombre del Proyecto
                </label>
                <input
                  type="text"
                  autoFocus
                  required
                  data-testid="create-project-name-input"
                  value={newProjectFormName}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    const prevDetected = detectPlatformFromName(newProjectFormName);
                    const nextDetected = detectPlatformFromName(nextVal);
                    setNewProjectFormName(nextVal);
                    if (nextDetected && nextDetected !== prevDetected) {
                      setNewProjectFormPlatform(nextDetected);
                    }
                  }}
                  placeholder="ej. Sistema de Facturación..."
                  className="w-full px-3 py-2 text-xs rounded-[4px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-[#0C0C09] dark:text-zinc-100 outline-none focus:ring-1 focus:ring-indigo-500 font-sans"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0C0C09] dark:text-zinc-300 mb-1">
                  Release Asociada
                </label>
                <select
                  data-testid="create-project-modal-release-select"
                  value={newProjectFormReleaseId}
                  onChange={(e) => setNewProjectFormReleaseId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-[4px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-[#0C0C09] dark:text-zinc-100 outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
                >
                  {releases.map((rel) => (
                    <option key={rel.id} value={rel.id}>
                      {rel.code} ({rel.name})
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-[#6B6B66] dark:text-zinc-400 mt-1">
                  El proyecto y sus tareas se agruparán bajo esta Release en el cronograma Gantt.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0C0C09] dark:text-zinc-300 mb-1">
                  Plataforma
                </label>
                <select
                  data-testid="create-project-modal-platform-select"
                  value={newProjectFormPlatform}
                  onChange={(e) => setNewProjectFormPlatform(e.target.value as ProjectPlatform)}
                  className="w-full px-3 py-2 text-xs rounded-[4px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-[#0C0C09] dark:text-zinc-100 outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
                >
                  <option value="iOS/Android">iOS/Android</option>
                  <option value="iOS">iOS</option>
                  <option value="Android">Android</option>
                </select>
                <p className="text-[10px] text-[#6B6B66] dark:text-zinc-400 mt-1">
                  Identifica la tecnología destino para filtrar en el cronograma.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0C0C09] dark:text-zinc-300 mb-1">
                  Nivel de Alerta
                </label>
                <select
                  data-testid="create-project-modal-alert-select"
                  value={newProjectFormAlertLevel}
                  onChange={(e) => setNewProjectFormAlertLevel(Number(e.target.value) as ProjectAlertLevel)}
                  className="w-full px-3 py-2 text-xs rounded-[4px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-[#0C0C09] dark:text-zinc-100 outline-none focus:ring-1 focus:ring-indigo-500 font-sans"
                >
                  <option value={0}>Nivel 0 — Normal (Sin alerta)</option>
                  <option value={1}>Nivel 1 — Baja (Alerta leve)</option>
                  <option value={2}>Nivel 2 — Media (Alerta moderada)</option>
                  <option value={3}>Nivel 3 — Alta (Alerta crítica)</option>
                </select>
                <p className="text-[10px] text-[#6B6B66] dark:text-zinc-400 mt-1">
                  Permite categorizar la urgencia o riesgo del proyecto (0 a 3) para seguimiento y filtrado.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0C0C09] dark:text-zinc-300 mb-1.5">
                  Color Identificador
                </label>
                <div className="flex items-center gap-2">
                  {PROJECT_COLORS.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => setNewProjectFormColor(c.value)}
                      className={`w-5 h-5 rounded-full ${c.bg} flex items-center justify-center transition-transform ${
                        newProjectFormColor === c.value
                          ? 'ring-2 ring-offset-2 ring-indigo-600 scale-110'
                          : 'opacity-70 hover:opacity-100'
                      }`}
                      title={c.value}
                    >
                      {newProjectFormColor === c.value && (
                        <Check className="w-3 h-3 text-white" />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-[#E2E2DC] dark:border-zinc-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateProjectModalOpen(false)}
                  className="px-3 py-1.5 text-xs rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 text-[#0C0C09] dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={!newProjectFormName.trim()}
                  data-testid="create-project-submit-btn"
                  className="px-4 py-1.5 text-xs font-semibold rounded-[4px] bg-[#0C0C09] hover:bg-[#312C85] dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-[#0C0C09] transition disabled:opacity-40 cursor-pointer"
                >
                  Crear Proyecto
                </button>
              </div>
            </form>
          </div>
        </div>
      )}


      {/* Releases Management Modal Hub */}
      <ReleasesModal
        isOpen={showReleasesModal}
        onClose={() => setShowReleasesModal(false)}
        releases={releases}
        onUpdateReleases={handleUpdateReleasesWithHistory}
        projects={effectiveProjects}
        items={computedItems}
        onAssignProjectToRelease={handleAssignProjectToRelease}
        guideVisibility={releaseGuideVisibility}
        onChangeGuideVisibility={setReleaseGuideVisibility}
        hiddenReleaseIds={hiddenReleaseIds}
        onToggleHideRelease={handleToggleHideRelease}
        onResetHiddenReleases={handleResetHiddenReleases}
      />

      {/* Contextual Help & Shortcuts Overlay (Shortcut: A · Dismiss: Esc) */}
      <ContextualHelpModal
        isOpen={showContextualHelp}
        onClose={() => setShowContextualHelp(false)}
        currentView={currentView}
        viewFormat={viewFormat}
        onOpenFullHelp={() => openSettings('help')}
      />

      {/* Settings Modal (macOS System Settings style: General | Releases | Historial | Versiones) */}
      <SettingsModal
        developers={developersStore.developers}
        onCreateDeveloper={developersStore.createDeveloper}
        onUpdateDeveloper={handleUpdateDeveloperWithTagSync}
        onDeleteDeveloper={handleDeleteDeveloperWithCleanup}
        isOpen={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
        initialCategory={settingsCategory}
        onCategoryChange={setSettingsCategory}
        truncateCharLimit={truncateCharLimit}
        onChangeTruncateCharLimit={setTruncateCharLimit}
        showRowSeparators={showRowSeparators}
        onToggleRowSeparators={() => setShowRowSeparators((prev) => !prev)}
        showWeekendShading={showWeekendShading}
        onToggleWeekendShading={() => setShowWeekendShading((prev) => !prev)}
        hiddenReleaseCount={hiddenReleaseIds.length}
        onResetHiddenReleases={handleResetHiddenReleases}
        onOpenReleaseNotes={() => openSettings('changelog')}
        workCalendar={workCalendar}
        onChangeWorkCalendar={setWorkCalendar}
        antiDuplicateConfig={antiDuplicateConfig}
        onChangeAntiDuplicateConfig={setAntiDuplicateConfig}
        ticketTypeRules={ticketTypeRules}
        onChangeTicketTypeRules={setTicketTypeRules}
        releases={releases}
        projects={effectiveProjects}
        items={computedItems}
        notes={freeNotes.notes}
        selectedProjectIds={selectedProjectIds}
        hiddenReleaseIds={hiddenReleaseIds}
        onToggleSelectProject={handleToggleSelectProject}
        onSelectAllProjects={handleSelectAllProjects}
        onDeselectAllProjects={handleDeselectAllProjects}
        onDeleteProject={handleDeleteProject}
        onCreateNewProject={() => {
          setNewProjectFormName(`Proyecto ${projects.length + 1}`);
          setNewProjectFormReleaseId(releases[0]?.id || 'rel-t-26-12-1');
          setNewProjectFormColor('indigo');
          setCreateProjectModalOpen(true);
        }}
        guideVisibility={releaseGuideVisibility}
        onChangeGuideVisibility={setReleaseGuideVisibility}
        onUpdateReleases={handleUpdateReleasesWithHistory}
        onAssignProjectToRelease={handleAssignProjectToRelease}
        history={history}
        historyIndex={historyIndex}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onRestoreSnapshot={handleRestoreSnapshot}
        onRevertEntry={handleRevertHistoryEntry}
        onClearHistory={handleClearHistory}
        clearHistoryOnCommit={clearHistoryOnCommit}
        onToggleClearHistoryOnCommit={() => setClearHistoryOnCommit((prev) => !prev)}
        onExportBackupJSON={handleExportJSON}
        exportBackupOptions={exportBackupOptions}
        onChangeExportBackupOptions={handleChangeExportBackupOptions}
        exportModuleSizes={computeExportModuleSizes(buildCurrentBackupSources())}
        getExportPreviewBytes={getExportPreviewBytes}
        lastBackupAt={lastBackupAt}
        commitsCount={commits.length}
        onClearCommits={handleClearCommits}
        noteTemplates={noteTemplates}
        onChangeNoteTemplates={handleChangeNoteTemplates}
        showQuickNoteTemplates={showQuickNoteTemplates}
        onToggleShowQuickNoteTemplates={handleToggleShowQuickNoteTemplates}
        onRenameTagAcrossPlan={handleRenameTagAcrossPlan}
        onDeleteTagAcrossPlan={handleDeleteTagAcrossPlan}
        onOpenTagUsage={(usage) => {
          setShowSettingsModal(false);
          if (usage.kind === 'note') {
            freeNotes.setActiveNoteId(usage.id);
            setCurrentView('notes');
            return;
          }
          setCurrentView('gantt');
          setViewFormat('notes');
          setSelectedEntity({
            type: usage.kind === 'milestone' ? 'task' : usage.kind,
            id: usage.id,
            name: usage.label,
          });
        }}
      />

      {/* Release Notes Modal (Changelog de versiones) */}
      <ReleaseNotesModal
        isOpen={showReleaseNotesModal}
        onClose={() => setShowReleaseNotesModal(false)}
      />

      <ProjectLockedAlertModal
        project={appLockedAlert?.project ?? null}
        attemptedAction={appLockedAlert?.attemptedAction}
        onUnlock={(proj) => {
          setAppLockedAlert(null);
          handleUpdateProject({ ...proj, locked: false });
          showToast(`Proyecto "${proj.name}" desbloqueado.`);
        }}
        onClose={() => setAppLockedAlert(null)}
      />

      {pendingProjectMerge && (
        <MergeProjectModal
          sourceProject={pendingProjectMerge.source}
          targetProject={pendingProjectMerge.target}
          conflicts={pendingProjectMerge.conflicts}
          releases={releases}
          onConfirm={(overrides) => {
            executeMergeProjects(
              pendingProjectMerge.source.id,
              pendingProjectMerge.target.id,
              overrides
            );
            setPendingProjectMerge(null);
          }}
          onCancel={() => setPendingProjectMerge(null)}
        />
      )}

      {/* Global 3-Step Project Creation Wizard Modal (opened from top header button) */}
      <ProjectWizardModal
        isOpen={headerWizardOpen}
        onClose={() => setHeaderWizardOpen(false)}
        releases={releases}
        existingProjects={effectiveProjects}
        antiDuplicateConfig={antiDuplicateConfig}
        ticketTypeRules={ticketTypeRules}
        existingTeams={collectAvailableTeams(computedItems)}
        initialReleaseId={(() => {
          const activeRelCode = pageViewStateRef.current.gantt?.tableReleaseFilter;
          if (activeRelCode && activeRelCode !== 'all') {
            return releases.find((r) => r.code === activeRelCode)?.id;
          }
          return undefined;
        })()}
        onCreate={(payload: ProjectWizardPayload) => {
          handleCreateProjectFromWizard(payload);
          setHeaderWizardOpen(false);
        }}
      />

      {/* Pre-Import Preview & Clean/Merge Validation Modal */}
      {pendingImportAnalysis && (
        <ImportPreviewModal
          analysis={pendingImportAnalysis}
          onConfirm={handleConfirmStagedImport}
          onCancel={() => setPendingImportAnalysis(null)}
        />
      )}

      {/* Hidden File Input for JSON / CSV Import */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json,.csv,text/csv,.tsv,text/tab-separated-values,text/plain"
        className="hidden"
        style={{ display: 'none' }}
        data-testid="file-import-input"
        onChange={handleImportJSON}
        aria-label="Importar archivo JSON o CSV"
      />

      {/* Drag & Drop Visual Overlay */}
      {isDraggingFile && (
        <div className="fixed inset-0 z-60 bg-indigo-950/60 backdrop-blur-xs border-4 border-dashed border-indigo-400 flex flex-col items-center justify-center p-6 transition-all pointer-events-none select-none">
          <div className="bg-white dark:bg-zinc-900 p-8 rounded-2xl shadow-2xl flex flex-col items-center gap-3 border border-indigo-200 dark:border-indigo-800 text-center pointer-events-none max-w-sm">
            <div className="w-16 h-16 rounded-full bg-indigo-100 dark:bg-indigo-950/80 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shadow-inner">
              <Upload className="w-8 h-8 animate-bounce" />
            </div>
            <h3 className="text-base font-bold text-slate-800 dark:text-zinc-100">
              Suelta tu archivo aquí
            </h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Importa tus tareas, proyectos o escenarios directamente en tu diagrama de Gantt (.json o .csv)
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
