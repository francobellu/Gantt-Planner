export const APP_VERSION = '1.84.14';

export const DEFAULT_TRUNCATE_CHAR_LIMIT = 37;
export const TRUNCATE_LIMIT_STORAGE_KEY = 'ganttflow_truncate_char_limit';
export const ANTI_DUPLICATE_STORAGE_KEY = 'ganttflow_antiduplicate_config';
export const TICKET_TYPE_RULES_STORAGE_KEY = 'ganttflow_ticket_type_rules_v1';

export interface TicketTypeRule {
  id: string;
  label: string;
  prefixes: string[];
  color: TaskColor;
  /** Optional Release milestone code (e.g. 'IOP', 'QG5', 'QG8') auto-assigned as endDate when creating elements of this type. Empty string disables it. */
  defaultEndMilestoneCode?: string;
}

export const DEFAULT_TICKET_TYPE_RULES: TicketTypeRule[] = [
  { id: 'DIGI', label: 'DIGI', prefixes: ['DIGI'], color: 'indigo', defaultEndMilestoneCode: '' },
  { id: 'SCR', label: 'SCR', prefixes: ['SCR', 'HDEV'], color: 'emerald', defaultEndMilestoneCode: 'IOP' },
  { id: 'SSM', label: 'SSM', prefixes: ['SSM'], color: 'amber', defaultEndMilestoneCode: '' },
];

export interface AntiDuplicateConfig {
  enabled: boolean;
  sensitivity: number; // 0.35 (high) .. 0.75 (strict), default 0.5
  checkProjects: boolean;
  checkTasks: boolean;
}

export const DEFAULT_ANTI_DUPLICATE_CONFIG: AntiDuplicateConfig = {
  enabled: true,
  sensitivity: 0.5,
  checkProjects: true,
  checkTasks: true,
};

export type TaskType = 'task' | 'milestone';

export type DependencyType = 'FS' | 'SS' | 'FF' | 'SF';

export type ProjectPlatform = 'iOS' | 'Android' | 'iOS/Android';

export type ProjectAlertLevel = 0 | 1 | 2 | 3;

export interface StatusComment {
  id: string;
  text: string;
  createdAt: string; // ISO-8601 timestamp
  updatedAt?: string; // ISO-8601 timestamp when edited
  progressBefore?: number;
  progressAfter?: number;
  alertLevelBefore?: ProjectAlertLevel;
  alertLevelAfter?: ProjectAlertLevel;
}

export interface FocusEntity {
  type: 'task' | 'project' | 'release';
  id: string;
  name?: string;
}

export type TaskColor =
  | 'indigo'
  | 'blue'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'violet'
  | 'cyan'
  | 'teal'
  | 'orange'
  | 'pink'
  | 'slate'
  | 'sky'
  | 'lime';

export const PROJECT_COLORS: { value: TaskColor; bg: string }[] = [
  { value: 'indigo', bg: 'bg-indigo-500' },
  { value: 'violet', bg: 'bg-violet-500' },
  { value: 'emerald', bg: 'bg-emerald-500' },
  { value: 'blue', bg: 'bg-blue-500' },
  { value: 'teal', bg: 'bg-teal-500' },
  { value: 'amber', bg: 'bg-amber-500' },
  { value: 'orange', bg: 'bg-orange-500' },
  { value: 'rose', bg: 'bg-rose-500' },
  { value: 'pink', bg: 'bg-pink-500' },
  { value: 'cyan', bg: 'bg-cyan-500' },
  { value: 'sky', bg: 'bg-sky-500' },
  { value: 'lime', bg: 'bg-lime-500' },
  { value: 'slate', bg: 'bg-slate-500' },
];

export type ZoomLevel = 'day' | 'week' | 'month' | 'quarter';

export interface FitToProjectResult {
  dayWidth: number;
  scrollLeft: number;
  spanDays: number;
  startDate: string;
  endDate: string;
  targetProjectId: string;
}

export const DEVELOPERS_STORAGE_KEY = 'ganttflow_developers_v1';

export interface Developer {
  id: string;
  name: string;
  role?: string;
  team?: string;
  email?: string;
  color?: TaskColor;
}

export interface GanttProject {
  id: string;
  name: string;
  color: TaskColor;
  description?: string;
  releaseId?: string;
  collapsed?: boolean;
  isDemo?: boolean;
  platform?: ProjectPlatform;
  projectIndex?: number; // Unique, fixed project identifier number (e.g. 1 -> P1) that does not change on reorder
  tempCode?: string; // Unique temporary code (TEMP-XXXXXX) assigned when name has no HDEV-/Jira ticket code; cleared once renamed with one
  alertLevel?: ProjectAlertLevel; // Alert level 0 (Normal), 1 (Baja), 2 (Media), 3 (Alta)
  locked?: boolean; // When true, project items and structure are locked in the schedule against accidental moves/edits
  url?: string; // Auto-generated or linked Jira URL when name starts with DIGI-..., HDEV-..., or HUAT-...
  tags?: string[]; // Optional temporary / cross-cutting tags (e.g. urgente, requerimientoXX)
  statusComments?: StatusComment[]; // Legacy chronological status update log (migrated to linkedNoteId)
  linkedNoteId?: string; // ID of the linked FreeNote serving as this project's Seguimiento
  developerIds?: string[]; // IDs of developers from the global catalog assigned to this project
  ticketType?: string; // Optional manual classification override (e.g. DIGI, SCR, SSM)
  updated?: boolean; // Flag indicating whether this project has been marked as updated
  createdAt?: string; // ISO-8601 timestamp when this project was created
  mergedFromProjects?: string[]; // Names of source projects merged into this project
}

export interface GanttItem {
  id: string;
  name: string;
  type: TaskType;
  projectId?: string; // ID of the GanttProject this task/milestone belongs to
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  duration: number;  // Days (>= 1 for task, 0 for milestone)
  slack: number;     // Days of configurable slack / buffer (default 0)
  dependencies: string[]; // Predecessor IDs
  dependencyTypes?: Record<string, DependencyType>;
  progress: number;  // 0 - 100
  color: TaskColor;
  customColor?: boolean;
  assignee?: string;
  notes?: string;
  hidden?: boolean;
  isExternal?: boolean; // When true, milestone/task is external (does not belong to or get constrained by the release)
  platform?: ProjectPlatform; // Optional task-level platform override (iOS, Android, Multiplataforma)
  releaseId?: string; // Optional task-level release association (propagated from project or overridden; used by DIGI, SCR, etc.)
  alertLevel?: ProjectAlertLevel; // Alert level 0 (Normal), 1 (Baja), 2 (Media), 3 (Alta)
  taskIndex?: number; // Unique, fixed task identifier number within its project or standalone (e.g. 1 -> P1T1 or T1)
  tempCode?: string; // Unique temporary code (TEMP-XXXXXX) assigned when name has no HDEV-/Jira ticket code; cleared once renamed with one
  url?: string; // Auto-generated or linked Jira URL when name starts with DIGI-..., HDEV-..., or HUAT-...
  tags?: string[]; // Optional temporary / cross-cutting tags (e.g. urgente, requerimientoXX)
  statusComments?: StatusComment[]; // Legacy chronological status update log (migrated to linkedNoteId)
  linkedNoteId?: string; // ID of the linked FreeNote serving as this task/milestone's Seguimiento
  ticketType?: string; // Optional manual classification override (e.g. DIGI, SCR, SSM)
  updated?: boolean; // Flag indicating whether this task/milestone has been marked as updated
  createdAt?: string; // ISO-8601 timestamp when this task/milestone was created
}

export interface ComputedGanttItem extends GanttItem {
  wbs: number;
  wbsCode?: string;
  displayId?: string; // Unique formatted ID: P1T1 (inside project P1) or T1 (standalone task)
  slackEndDate: string;
  cpmTotalFloat: number;
  freeSlack: number; // Automatic free slack given successor tasks (in calendar days)
  hasSuccessors: boolean; // True if this item has at least one direct successor task
  successorIds: string[]; // List of direct successor item IDs that depend on this item
  drivingSuccessorId?: string; // ID of the successor item that limits the free slack
  drivingSuccessorName?: string; // Name of the successor item that limits the free slack
  isCritical: boolean;
  hasConflict: boolean;
  conflictMessage?: string;
  earliestAllowedStart?: string;
}

export interface ComputedProjectGroup {
  project: GanttProject;
  projectIndex: number;
  items: ComputedGanttItem[];
  startDate: string;
  endDate: string;
  slackEndDate: string;
  duration: number;
  progress: number;
  tasksCount: number;
  milestonesCount: number;
  criticalCount: number;
  totalSlack: number;
  totalFreeSlack: number;
  hasConflict: boolean;
}

export interface ProjectTemplate {
  id: string;
  name: string;
  description: string;
  projects: GanttProject[];
  items: GanttItem[];
  isDemo?: boolean;
}

export interface SavedScenario {
  id: string;
  name: string;
  projects: GanttProject[];
  items: GanttItem[];
  updatedAt: string;
  sourceTemplateId?: string;
  isDemo?: boolean;
}

export type ArrowVisibility = 'all' | 'hover' | 'critical' | 'none';

export interface GanttImportResult {
  primaryScenario: SavedScenario;
  allScenarios?: SavedScenario[];
}

export type PlanHistoryActionType =
  | 'create_item'
  | 'edit_item'
  | 'drag_move'
  | 'drag_resize'
  | 'delete_item'
  | 'duplicate_item'
  | 'reorder_item'
  | 'reorder_project'
  | 'change_project_color'
  | 'create_project'
  | 'edit_project'
  | 'toggle_project_lock'
  | 'delete_project'
  | 'dependency_change'
  | 'resolve_conflicts'
  | 'dismiss_duplicate'
  | 'edit_release'
  | 'layout_columns'
  | 'restore_snapshot'
  | 'initial_state';

export interface ReportsLayoutSnapshot {
  colOrderByTab: Record<string, string[]>;
  hiddenColsByTab: Record<string, Record<string, boolean>>;
  colWidthsByTab: Record<string, Record<string, number>>;
  activePresetByTab: Record<string, string>;
}

export interface PlanHistoryEntry {
  id: string;
  timestamp: string;
  formattedDate: string;
  actionType: PlanHistoryActionType;
  actionLabel: string;
  description: string;
  itemsCount: number;
  projectsCount: number;
  snapshot: {
    items: GanttItem[];
    projects: GanttProject[];
    releases?: Release[];
    reportsLayout?: ReportsLayoutSnapshot;
    dismissedDuplicateKeys?: string[];
  };
}

export interface ReleaseMilestoneDefinition {
  id: string;
  code: string;
  name: string;
  category: string;
  color: TaskColor;
}

export interface ReleaseMilestone {
  id: string;
  key: string;
  code: string;
  name: string;
  category: string;
  date: string; // YYYY-MM-DD
  color?: TaskColor;
}

export interface Release {
  id: string;
  code: string; // e.g. 'T_26.12.1'
  name: string; // e.g. 'T_26.12.1 DICIEMBRE 2026'
  month?: string;
  year?: number;
  startDate?: string;
  endDate?: string;
  color: TaskColor;
  milestones: ReleaseMilestone[];
  projectIds?: string[];
  notes?: string;
  tags?: string[]; // Optional custom tags (releases always carry default tag 'release' effectively)
  linkedNoteId?: string; // ID of the linked FreeNote serving as this release's Seguimiento
}

export type ReleaseGuideVisibility = 'all' | 'assigned' | 'selected' | 'none';
export type GroupingMode = 'project' | 'release' | 'none';

export interface ComputedReleaseGroup {
  release: Release;
  projectGroups: ComputedProjectGroup[];
  startDate: string;
  endDate: string;
  duration: number;
  progress: number;
  tasksCount: number;
  milestonesCount: number;
  violationsCount: number;
}

export interface PlanCommit {
  id: string;
  timestamp: string;
  formattedDate: string;
  message: string;
  itemsCount: number;
  projectsCount: number;
  changesCount: number;
  entityChanges: import('../utils/ganttEngine').HistoryEntityChange[];
  snapshot: {
    items: GanttItem[];
    projects: GanttProject[];
  };
}

export interface WorkCalendarConfig {
  workdaysOnly: boolean;
  holidays: string[];
}

export const WORK_CALENDAR_STORAGE_KEY = 'ganttflow_work_calendar_v1';
export const VIEW_STATE_SESSION_STORAGE_KEY = 'ganttflow_page_view_state_v1';
export const WORKSPACE_TABS_STORAGE_KEY = 'ganttflow_workspace_tabs_v1';

export interface SearchFieldsSnapshot {
  name: boolean;
  description: boolean;
  statusComments?: boolean;
  assignee: boolean;
  platform: boolean;
  predecessors: boolean;
  displayId: boolean;
}

export type UnifiedRowTypeFilterValue = 'all' | 'RELEASE' | 'PROYECTO' | 'TAREA' | 'HITO';
export type WorkspaceLayoutMode = 'timeline' | 'split' | 'table' | 'notes';

export interface WorkspaceTab {
  id: string;
  title: string;
  pageView?: 'gantt' | 'notes';
  viewFormat: 'gantt' | 'table' | 'notes';
  showTable: boolean;
  viewState: Partial<GanttViewStateSnapshot>;
  notesViewState?: Partial<import('./notes').FreeNotesViewStateSnapshot>;
}

export interface GanttViewStateSnapshot {
  viewFormat?: 'gantt' | 'table' | 'notes';
  showTable?: boolean;
  multilineInTable?: boolean;
  showParentsOnFilter?: boolean;
  tableSearchQuery: string;
  tableExcludeQuery: string;
  searchFields: SearchFieldsSnapshot;
  tableTypeFilter: UnifiedRowTypeFilterValue;
  tablePlatformFilter: 'all' | ProjectPlatform;
  tableAlertFilter: 'all' | ProjectAlertLevel;
  tableReleaseFilter: string;
  tableTeamFilter: string;
  tableTagFilter: string;
  showSubtasksOnFilter: boolean;
  activeSavedFilterId: string | null;
  collapsedReleaseIds: string[];
  expandedFilteredNodes?: string[];
  splitWidth: number;
  splitExpandedPrevWidth: number | null;
  wheelZoomEnabled: boolean;
  selectedItemId: string | null;
  selectedDiagramProjectId: string | null;
  selectedDiagramReleaseId: string | null;
  multiSelectedItemIds: string[];
  multiSelectedProjectIds: string[];
  timelineScrollLeft: number;
  timelineScrollTop: number;
  tableScrollLeft?: number;
  windowScrollY: number;
}

export interface PlanHistoryViewStateSnapshot {
  searchQuery: string;
  filterType: string;
  expandedEntryId: string | null;
  viewMode: 'chronological' | 'grouped';
  sortOrder?: 'desc' | 'asc';
  groupByDay?: boolean;
  selectedDay?: string;
  collapsedReleaseKeys: string[];
  collapsedProjectKeys: string[];
  expandedEntityKeys: string[];
  windowScrollY: number;
}

export interface HelpViewStateSnapshot {
  searchQuery: string;
  selectedCategory: string;
  windowScrollY: number;
}

export { FREE_NOTES_STORAGE_KEY } from './notes';
export type { FreeNotesViewStateSnapshot } from './notes';



