export const FREE_NOTES_STORAGE_KEY = 'ganttflow_free_notes_v1';
export const FREE_NOTES_PAGE_WIDTH_STORAGE_KEY = 'ganttflow_free_notes_page_width_v1';
export const FREE_NOTES_ORG_MODE_STORAGE_KEY = 'ganttflow_free_notes_org_mode_v1';

export type FreeNotesOrganizationMode = 'manual' | 'hierarchy';

export interface FreeNotesHierarchyData {
  releases: Array<{
    id: string;
    code: string;
    name: string;
    color?: string;
    linkedNoteId?: string;
  }>;
  projects: Array<{
    id: string;
    name: string;
    releaseId?: string;
    color?: string;
    projectIndex?: number;
    linkedNoteId?: string;
  }>;
  items: Array<{
    id: string;
    name: string;
    projectId: string;
    type?: 'task' | 'milestone';
    taskIndex?: number;
    linkedNoteId?: string;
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
  linkedEntity?: FreeNoteLinkedEntity;
  createdAt: string;
  updatedAt: string;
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
}
