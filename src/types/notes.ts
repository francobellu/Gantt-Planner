export const FREE_NOTES_STORAGE_KEY = 'ganttflow_free_notes_v1';
export const FREE_NOTES_PAGE_WIDTH_STORAGE_KEY = 'ganttflow_free_notes_page_width_v1';
export const FREE_NOTES_ORG_MODE_STORAGE_KEY = 'ganttflow_free_notes_org_mode_v1';
export const FREE_NOTES_HIERARCHY_SIZE_STORAGE_KEY = 'ganttflow_free_notes_hierarchy_size_v1';
export const FREE_NOTES_HIERARCHY_STYLE_STORAGE_KEY = 'ganttflow_free_notes_hierarchy_style_v1';
export const FREE_NOTE_TEMPLATES_STORAGE_KEY = 'ganttflow_free_note_templates_v1';
export const SHOW_QUICK_NOTE_TEMPLATES_STORAGE_KEY = 'ganttflow_show_quick_note_templates_v1';

export type FreeNotesOrganizationMode = 'list' | 'hierarchy';
export type FreeNotesHierarchySize = 'sm' | 'md' | 'lg';
export type FreeNotesHierarchyStyle = 'plan' | 'compact';

export interface NotesStructuredFilters {
  type: 'all' | 'RELEASE' | 'PROYECTO' | 'TAREA' | 'HITO';
  releaseId: string;
  platform: 'all' | 'iOS' | 'Android' | 'iOS/Android';
  alertLevel: 'all' | 0 | 1 | 2 | 3;
  team: string;
}

export const DEFAULT_NOTES_STRUCTURED_FILTERS: NotesStructuredFilters = {
  type: 'all',
  releaseId: 'all',
  platform: 'all',
  alertLevel: 'all',
  team: 'all',
};

/** Shared pixel row heights for S / M / L across Planificación, Cronograma and Notas */
export const HIERARCHY_ROW_HEIGHT_PX: Record<FreeNotesHierarchySize, number> = {
  sm: 36,
  md: 50,
  lg: 62,
};

export interface FreeNotesHierarchyData {
  releases: Array<{
    id: string;
    code: string;
    name: string;
    color?: string;
    collapsed?: boolean;
    linkedNoteId?: string;
  }>;
  projects: Array<{
    id: string;
    name: string;
    releaseId?: string;
    color?: string;
    collapsed?: boolean;
    locked?: boolean;
    projectIndex?: number;
    tempCode?: string;
    linkedNoteId?: string;
    platform?: string;
    alertLevel?: number;
    commentsCount?: number;
    duplicateWarningTitle?: string;
    url?: string;
  }>;
  items: Array<{
    id: string;
    name: string;
    projectId: string;
    type?: 'task' | 'milestone';
    color?: string;
    isExternal?: boolean;
    taskIndex?: number;
    tempCode?: string;
    displayId?: string;
    progress?: number;
    linkedNoteId?: string;
    assignee?: string;
    alertLevel?: number;
    commentsCount?: number;
    releaseCode?: string;
    isCritical?: boolean;
    hasConflict?: boolean;
    conflictMessage?: string;
    duplicateWarningTitle?: string;
    releaseViolationBadge?: {
      daysLate: number;
      milestoneCode: string;
      title: string;
    };
    hidden?: boolean;
    url?: string;
  }>;
}

export type FreeNotePageWidthMode = 'narrow' | 'standard' | 'wide' | 'full' | 'custom';

export interface FreeNotePageWidthConfig {
  mode: FreeNotePageWidthMode;
  customWidthPx: number;
}

export type FreeNoteMentionEntityType = 'release' | 'project' | 'task' | 'milestone';

export type FreeNoteLinkedEntityType = 'release' | 'project' | 'task';

export interface FreeNoteLinkedEntity {
  entityType: FreeNoteLinkedEntityType;
  entityId: string;
  code?: string;
}

export interface FreeNoteMentionCandidate {
  id: string;
  entityType: FreeNoteMentionEntityType;
  label: string;
  code?: string;
  subtitle?: string;
  color?: string;
}

export interface FreeNote {
  id: string;
  title: string;
  icon?: string;
  parentId?: string | null;
  contentHtml: string;
  folder: string;
  tags: string[];
  pinned?: boolean;
  sortOrder?: number;
  linkedEntity?: FreeNoteLinkedEntity;
  createdAt: string;
  updatedAt: string;
}

export interface FreeNotesHierarchyActions {
  onToggleReleaseCollapse?: (releaseId: string) => void;
  onToggleProjectCollapse?: (projectId: string) => void;
  onMoveItem?: (
    itemId: string,
    targetProjectId: string,
    targetItemId?: string,
    position?: 'before' | 'after'
  ) => void;
  onAssignProjectToRelease?: (projectId: string, releaseId?: string) => void;
  onChangeProjectColor?: (projectId: string, color: string) => void;
  onToggleProjectLock?: (projectId: string) => void;
  onChangeItemColor?: (itemId: string, color: string) => void;
  onDuplicateItem?: (itemId: string) => void;
  onDeleteItem?: (itemId: string) => void;
  onDeleteProject?: (projectId: string) => void;
  onOpenInGantt?: (entityType: 'release' | 'project' | 'task', entityId: string, label: string) => void;
  /** Inline rename (respects locked projects in the host handler). */
  onRenameProject?: (projectId: string, name: string) => void;
  onRenameItem?: (itemId: string, name: string) => void;
  /** Quick-create shortcuts. */
  onCreateTaskInProject?: (projectId: string) => void;
  onCreateProjectInRelease?: (releaseId: string) => void;
  /** Detalles / Editar (opens Inspector). */
  onOpenDetails?: (entityType: 'release' | 'project' | 'task', entityId: string, label: string) => void;
  onToggleItemHidden?: (itemId: string) => void;
  onToggleReleaseHidden?: (releaseId: string) => void;
  onFocusEntity?: (entityType: 'release' | 'project' | 'task', entityId: string, label: string) => void;
  onAutoColorTasks?: (projectId: string) => void;
  /** Batch handlers (multi-selection action bar). */
  onShiftItemsDates?: (itemIds: string[], days: number) => void;
  onSetItemsHidden?: (itemIds: string[], hidden: boolean) => void;
  onSetProjectsLocked?: (projectIds: string[], locked: boolean) => void;
  onChangeSelectionColor?: (projectIds: string[], itemIds: string[], color: string) => void;
  onDuplicateItems?: (itemIds: string[]) => void;
  onDeleteSelection?: (projectIds: string[], itemIds: string[]) => void;
}

/** Display toggles shared with Planificación (row separators / multiline names). */
export interface FreeNotesHierarchyDisplay {
  showRowSeparators: boolean;
  onToggleRowSeparators?: () => void;
  multiline: boolean;
  onToggleMultiline?: () => void;
}

export interface FreeNoteTemplate {
  id: string;
  name: string;
  description: string;
  icon: string;
  folder: string;
  tags: string[];
  title: string;
  contentHtml: string;
}

export interface NotesSidebarTreeState {
  filterCollapsedHierarchyKeys?: string[];
  expandedNoteIds?: string[];
  planningSectionExpanded?: boolean;
  pagesExpanded?: boolean;
  favoritesExpanded?: boolean;
  filterSectionOverrides?: {
    planning?: boolean;
    freeNotes?: boolean;
  };
}

export interface FreeNotesViewStateSnapshot {
  activeNoteId: string | null;
  searchQuery: string;
  selectedFolder: string;
  focusMode: boolean;
  sidebarCollapsed?: boolean;
  sidebarWidth?: number;
  pageWidthMode?: FreeNotePageWidthMode;
  pageWidthPx?: number;
  organizationMode?: FreeNotesOrganizationMode;
  enabledCategories?: Array<'planning' | 'notes' | 'calendar'>;
  detailPaneMode?: 'note' | 'timeline';
  structuredFilters?: NotesStructuredFilters;
  filterCollapsedHierarchyKeys?: string[];
  expandedNoteIds?: string[];
  planningSectionExpanded?: boolean;
  pagesExpanded?: boolean;
  favoritesExpanded?: boolean;
  filterSectionOverrides?: {
    planning?: boolean;
    freeNotes?: boolean;
  };
  hierarchyScrollTop?: number;
  listScrollTop?: number;
  editorScrollTop?: number;
  embeddedTimelineScrollLeft?: number;
  embeddedTimelineScrollTop?: number;
}
