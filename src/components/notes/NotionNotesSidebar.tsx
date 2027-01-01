import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Copy,
  CornerUpLeft,
  Diamond,
  Ellipsis,
  Eye,
  EyeOff,
  Link2,
  Pencil,
  Sparkles,
  Target,
  Rows3,
  WrapText,
  MoveHorizontal,
  ExternalLink,
  FileText,
  FolderKanban,
  GitBranch,
  List,
  Lock,
  Palette,
  PanelLeft,
  Pin,
  PinOff,
  Plus,
  Rocket,
  SlidersHorizontal,
  SquarePen,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { BooleanSyntaxBadges } from '../BooleanSearchInput';
import {
  DEFAULT_GANTT_SEARCH_FIELDS,
  SearchFilterBar,
  type UnifiedRowTypeFilter,
} from '../SearchFilterBar';
import {
  DEFAULT_NOTES_STRUCTURED_FILTERS,
  FREE_NOTES_HIERARCHY_SIZE_STORAGE_KEY,
  FREE_NOTES_HIERARCHY_STYLE_STORAGE_KEY,
  HIERARCHY_ROW_HEIGHT_PX,
  type FreeNote,
  type FreeNotesHierarchyActions,
  type FreeNotesHierarchyData,
  type FreeNotesHierarchyDisplay,
  type FreeNotesHierarchySize,
  type FreeNotesHierarchyStyle,
  type FreeNotesOrganizationMode,
  type FreeNoteTemplate,
  type NotesSidebarTreeState,
  type NotesStructuredFilters,
} from '../../types/notes';
import { PROJECT_COLORS, type ProjectAlertLevel, type TaskColor } from '../../types/gantt';
import { getProjectAccent, PROJECT_ACCENT_COLORS } from '../../utils/themeTokens';
import { WORKSPACE_SHELL_TOKENS } from '../../utils/workspaceShellTokens';
import {
  extractQueryHashtagKeys,
  getEffectiveNoteTags,
  matchesTagFilters,
  extractInlineHashtagsFromHtml,
  type TagOrigin,
} from '../../utils/tagEngine';
import {
  EntityIdBadge,
  ProjectInlineTrailingBadges,
  ProjectRowHeader,
  ReleaseRowHeader,
  RowCollapseChevron,
  TaskInlineTrailingBadges,
  TaskRowHeader,
} from '../TableRowPrimitives';
import {
  buildFreeNoteTree,
  buildHierarchicalNoteGroups,
  FREE_NOTE_TEMPLATES,
  FreeNoteTreeNode,
  HierarchicalProjectNoteGroup,
  noteMatchesTag,
  wouldCreateNoteCycle,
} from '../../utils/notesEngine';
import {
  ALL_UNIVERSAL_SEARCH_CATEGORIES,
  findTextMatchesForTerms,
  type ParsedBooleanQuery,
  type SearchPositiveTerm,
  type UniversalSearchCategory,
  type UniversalSearchResult,
  type UniversalSearchSource,
  type UniversalSearchSourceCategory,
} from '../../utils/universalSearchEngine';

const SOURCE_META: Record<
  UniversalSearchSource,
  { label: string; cls: string; icon: React.ReactNode }
> = {
  release: {
    label: 'REL',
    cls: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
    icon: <Rocket className="w-3 h-3 shrink-0 text-emerald-600 dark:text-emerald-400" />,
  },
  project: {
    label: 'PROY',
    cls: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800',
    icon: <FolderKanban className="w-3 h-3 shrink-0 text-indigo-600 dark:text-indigo-400" />,
  },
  task: {
    label: 'TAREA',
    cls: 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800',
    icon: <CheckSquare className="w-3 h-3 shrink-0 text-sky-600 dark:text-sky-400" />,
  },
  milestone: {
    label: 'HITO',
    cls: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800',
    icon: <Diamond className="w-2.5 h-2.5 fill-current shrink-0 text-amber-600 dark:text-amber-400" />,
  },
  note: {
    label: 'NOTA',
    cls: 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700',
    icon: <FileText className="w-3 h-3 shrink-0 text-[#6B6B66] dark:text-zinc-400" />,
  },
  calendar: {
    label: 'CAL',
    cls: 'bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800',
    icon: <Calendar className="w-3 h-3 shrink-0 text-violet-600 dark:text-violet-400" />,
  },
};

function renderHighlightedTitle(
  text: string,
  positiveTerms: readonly SearchPositiveTerm[]
): React.ReactNode {
  if (!positiveTerms.length) return text;
  const ranges = findTextMatchesForTerms(text, positiveTerms);
  if (!ranges.length) return text;
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  ranges.forEach((r, idx) => {
    if (r.start > cursor) {
      parts.push(<React.Fragment key={`t-${idx}`}>{text.slice(cursor, r.start)}</React.Fragment>);
    }
    parts.push(
      <mark
        key={`m-${idx}`}
        className="bg-amber-200/90 dark:bg-amber-500/35 text-inherit rounded-[2px] px-0.5"
      >
        {text.slice(r.start, r.end)}
      </mark>
    );
    cursor = r.end;
  });
  if (cursor < text.length) {
    parts.push(<React.Fragment key="t-end">{text.slice(cursor)}</React.Fragment>);
  }
  return parts;
}

export interface UnifiedSidebarSearchProps {
  parsed: ParsedBooleanQuery;
  category: UniversalSearchCategory;
  enabledCategories?: readonly UniversalSearchSourceCategory[];
  onChangeCategory: (cat: UniversalSearchCategory) => void;
  onToggleCategory?: (cat: UniversalSearchCategory) => void;
  countsByCategory: Record<UniversalSearchCategory, number>;
  results: UniversalSearchResult[];
  totalOccurrences: number;
  selectedDocId: string | null;
  onSelectResult: (docId: string) => void;
  onCreateNoteFromQuery: (title: string) => void;
}

type QuickTab = 'all' | 'pinned';

export interface NotionNotesSidebarProps {
  notes: FreeNote[];
  filteredNotes: FreeNote[];
  activeNote: FreeNote | null;
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  selectedFolder: string;
  onChangeSelectedFolder: (folder: string) => void;
  foldersList: string[];
  onCreateFolder?: (name: string) => void;
  onRenameFolder?: (oldName: string, newName: string) => void;
  onDeleteFolder?: (name: string) => void;
  onSelectNote: (id: string) => void;
  onCreateNote: (
    template?: FreeNoteTemplate,
    options?: { parentId?: string | null; folder?: string }
  ) => FreeNote;
  onCreateSubpage: (parentId: string) => void;
  onReparentNote: (noteId: string, nextParentId: string | null) => void;
  onReorderNote?: (sourceId: string, targetId: string, position: 'before' | 'after' | 'inside') => void;
  onTogglePinNote: (id: string) => void;
  onDuplicateNote: (id: string) => void;
  onDeleteNote: (note: FreeNote) => void;
  onCollapseSidebar: () => void;
  onBackToGantt: () => void;
  onNavigateToPlanning?: (entity: {
    type: 'release' | 'project' | 'task';
    id: string;
    label: string;
  }) => void;
  planHierarchy?: FreeNotesHierarchyData;
  hierarchyActions?: FreeNotesHierarchyActions;
  hierarchyDisplay?: FreeNotesHierarchyDisplay;
  hierarchyStyle?: FreeNotesHierarchyStyle;
  onChangeHierarchyStyle?: (style: FreeNotesHierarchyStyle) => void;
  hierarchySize?: FreeNotesHierarchySize;
  onChangeHierarchySize?: (size: FreeNotesHierarchySize) => void;
  noteTemplates?: FreeNoteTemplate[];
  organizationMode?: FreeNotesOrganizationMode;
  onChangeOrganizationMode?: (mode: FreeNotesOrganizationMode) => void;
  width: number;
  onChangeWidth: (width: number) => void;
  searchInputRef: React.RefObject<HTMLInputElement>;
  universalSearch?: UnifiedSidebarSearchProps | null;
  initialShowAdvancedFilters?: boolean;
  structuredFilters?: NotesStructuredFilters;
  onChangeStructuredFilters?: (next: NotesStructuredFilters) => void;
  isSyncedWithTimeline?: boolean;
  hierarchyScrollRef?: React.RefObject<HTMLDivElement>;
  listScrollRef?: React.RefObject<HTMLDivElement>;
  syncedTopSpacerPx?: number;
  /** When true, omits org-mode & category pills inside the sidebar because the parent renders them in a shared fixed top bar. */
  /** When true, renders Planning element notes as a collapsible section (collapsed by default) inside the Notes sidebar instead of a separate toggle button. */
  collapsiblePlanningSection?: boolean;
  hideTopModeControls?: boolean;
  initialTreeState?: NotesSidebarTreeState;
  onTreeStateChange?: (state: NotesSidebarTreeState) => void;
}

const MIN_SIDEBAR_WIDTH = 216;
const getMaxSidebarWidth = (): number =>
  typeof window !== 'undefined' && window.innerWidth > 0
    ? Math.max(600, window.innerWidth - 120)
    : 1400;

const HIERARCHY_SIZE_CONFIG: Record<
  FreeNotesHierarchySize,
  {
    rowHeightPx: number;
    textCls: string;
  }
> = {
  sm: {
    rowHeightPx: HIERARCHY_ROW_HEIGHT_PX.sm,
    textCls: 'text-[11.5px]',
  },
  md: {
    rowHeightPx: HIERARCHY_ROW_HEIGHT_PX.md,
    textCls: 'text-xs',
  },
  lg: {
    rowHeightPx: HIERARCHY_ROW_HEIGHT_PX.lg,
    textCls: 'text-[13px]',
  },
};

function resolveTaskColorKey(color?: string): TaskColor {
  if (color && Object.prototype.hasOwnProperty.call(PROJECT_ACCENT_COLORS, color)) {
    return color as TaskColor;
  }
  return 'indigo';
}

function renderPageIcon(icon?: string) {
  if (!icon || icon === '📄') {
    return (
      <FileText className="w-[15px] h-[15px] shrink-0 text-[#8A8A84] dark:text-[#7D7C78]" />
    );
  }
  return <span className="text-[14px] leading-none shrink-0">{icon}</span>;
}

export const NotionNotesSidebar: React.FC<NotionNotesSidebarProps> = ({
  notes,
  filteredNotes,
  activeNote,
  searchQuery,
  onChangeSearchQuery,
  selectedFolder,
  onChangeSelectedFolder,
  foldersList,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onSelectNote,
  onCreateNote,
  onCreateSubpage,
  onReparentNote,
  onReorderNote,
  onTogglePinNote,
  onDuplicateNote,
  onDeleteNote,
  onCollapseSidebar,
  onBackToGantt,
  onNavigateToPlanning,
  planHierarchy,
  hierarchyActions,
  hierarchyDisplay,
  hierarchyStyle: hierarchyStyleProp,
  onChangeHierarchyStyle,
  hierarchySize: hierarchySizeProp,
  onChangeHierarchySize,
  noteTemplates = FREE_NOTE_TEMPLATES,
  organizationMode = 'list',
  onChangeOrganizationMode,
  width,
  onChangeWidth,
  searchInputRef,
  universalSearch,
  initialShowAdvancedFilters = false,
  structuredFilters: controlledStructuredFilters,
  onChangeStructuredFilters,
  isSyncedWithTimeline = false,
  hierarchyScrollRef,
  listScrollRef,
  syncedTopSpacerPx = 0,
  collapsiblePlanningSection = false,
  hideTopModeControls = false,
  initialTreeState,
  onTreeStateChange,
}) => {
  const [quickTab, setQuickTab] = useState<QuickTab>('all');
  const [addingFolder, setAddingFolder] = useState(false);
  const [newFolderDraft, setNewFolderDraft] = useState('');
  const [renamingFolder, setRenamingFolder] = useState<string | null>(null);
  const [renameFolderDraft, setRenameFolderDraft] = useState('');
  const [showAllTags, setShowAllTags] = useState(false);
  const [filterSectionOverrides, setFilterSectionOverrides] = useState<{
    planning?: boolean;
    freeNotes?: boolean;
  }>(() => (initialTreeState?.filterSectionOverrides ? { ...initialTreeState.filterSectionOverrides } : {}));
  const prevSearchForSectionsRef = useRef(searchQuery);
  useEffect(() => {
    if (prevSearchForSectionsRef.current === searchQuery) return;
    prevSearchForSectionsRef.current = searchQuery;
    setFilterSectionOverrides({});
  }, [searchQuery]);
  const [favoritesExpanded, setFavoritesExpanded] = useState(
    initialTreeState?.favoritesExpanded ?? true
  );
  const [planningSectionExpanded, setPlanningSectionExpanded] = useState(
    initialTreeState?.planningSectionExpanded ?? false
  );
  const [pagesExpanded, setPagesExpanded] = useState(
    initialTreeState?.pagesExpanded ?? true
  );
  const notesSidebarRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const handleGlobalSidebarNav = (e: KeyboardEvent) => {
      const root = notesSidebarRef.current;
      if (!root) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.closest('[contenteditable="true"], .ProseMirror, [role="dialog"]'))
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey) return;

      const key = e.key;
      const keyLower = key.toLowerCase();
      const isNavKey =
        key === 'ArrowDown' ||
        key === 'ArrowUp' ||
        key === 'ArrowRight' ||
        key === 'ArrowLeft' ||
        key === 'Home' ||
        key === 'End' ||
        key === ' ' ||
        key === 'Enter' ||
        (!e.altKey && !e.shiftKey && (keyLower === 'j' || keyLower === 'k'));
      if (!isNavKey) return;

      const items = Array.from(
        root.querySelectorAll<HTMLElement>('[data-notes-nav-item="true"]')
      ).filter((el) => el.offsetParent !== null);
      if (items.length === 0) return;

      const focusItem = (el: HTMLElement | undefined) => {
        if (!el) return;
        el.focus({ preventScroll: true });
        el.scrollIntoView({ block: 'nearest' });
      };

      const activeEl = document.activeElement as HTMLElement | null;
      const currentIdx = activeEl ? items.indexOf(activeEl) : -1;
      const current = currentIdx >= 0 ? items[currentIdx] : undefined;

      // Shift + ArrowRight / ArrowLeft: expand all / collapse all visible sections & nodes
      if (e.shiftKey && (key === 'ArrowRight' || key === 'ArrowLeft')) {
        e.preventDefault();
        const expand = key === 'ArrowRight';
        setFavoritesExpanded(expand);
        setPagesExpanded(expand);
        setPlanningSectionExpanded(expand);
        const toggleButtons = Array.from(
          root.querySelectorAll<HTMLButtonElement>(
            expand
              ? 'button[aria-label="Expandir"], button[data-collapsed="true"]'
              : 'button[aria-label="Contraer"], button[data-collapsed="false"]'
          )
        );
        for (const btn of toggleButtons) btn.click();
        return;
      }

      // Alt + ArrowUp / ArrowDown: jump between section headers (Fijadas, Seguimiento, Notas libres)
      if (e.altKey && (key === 'ArrowDown' || key === 'ArrowUp')) {
        e.preventDefault();
        const sections = items.filter((el) => el.dataset.notesNavSection === 'true');
        if (sections.length === 0) return;
        if (key === 'ArrowDown') {
          const next = sections.find((s) => items.indexOf(s) > currentIdx) || sections[0];
          focusItem(next);
        } else {
          const prevCandidates = sections.filter((s) => items.indexOf(s) < (currentIdx === -1 ? items.length : currentIdx));
          const prev = prevCandidates[prevCandidates.length - 1] || sections[sections.length - 1];
          focusItem(prev);
        }
        return;
      }

      if (key === 'ArrowDown' || (!e.altKey && !e.shiftKey && keyLower === 'j')) {
        e.preventDefault();
        const nextIdx = currentIdx < 0 ? 0 : Math.min(items.length - 1, currentIdx + 1);
        focusItem(items[nextIdx]);
        return;
      }

      if (key === 'ArrowUp' || (!e.altKey && !e.shiftKey && keyLower === 'k')) {
        e.preventDefault();
        const prevIdx = currentIdx < 0 ? 0 : Math.max(0, currentIdx - 1);
        focusItem(items[prevIdx]);
        return;
      }

      if (key === 'Home') {
        e.preventDefault();
        focusItem(items[0]);
        return;
      }

      if (key === 'End') {
        e.preventDefault();
        focusItem(items[items.length - 1]);
        return;
      }

      if (key === 'ArrowRight') {
        e.preventDefault();
        if (!current) {
          focusItem(items[0]);
          return;
        }
        if (current.getAttribute('aria-expanded') === 'false') {
          current.click();
          return;
        }
        const expandBtn = current.querySelector<HTMLButtonElement>(
          'button[aria-label="Expandir"], button[data-collapsed="true"]'
        );
        if (expandBtn) {
          expandBtn.click();
          return;
        }
        if (currentIdx + 1 < items.length) {
          focusItem(items[currentIdx + 1]);
        }
        return;
      }

      if (key === 'ArrowLeft') {
        e.preventDefault();
        if (!current) {
          focusItem(items[0]);
          return;
        }
        if (current.getAttribute('aria-expanded') === 'true') {
          current.click();
          return;
        }
        const collapseBtn = current.querySelector<HTMLButtonElement>(
          'button[aria-label="Contraer"], button[data-collapsed="false"]'
        );
        if (collapseBtn) {
          collapseBtn.click();
          return;
        }
        // Otherwise jump up to the nearest preceding section header
        const prevSections = items.filter(
          (el, idx) => idx < currentIdx && el.dataset.notesNavSection === 'true'
        );
        if (prevSections.length > 0) {
          focusItem(prevSections[prevSections.length - 1]);
        } else if (currentIdx > 0) {
          focusItem(items[currentIdx - 1]);
        }
        return;
      }

      if (key === ' ' && current) {
        if (current.getAttribute('aria-expanded') !== null) {
          e.preventDefault();
          current.click();
          return;
        }
        const chevronBtn = current.querySelector<HTMLButtonElement>(
          'button[aria-label="Expandir"], button[aria-label="Contraer"], button[data-collapsed="true"], button[data-collapsed="false"]'
        );
        if (chevronBtn) {
          e.preventDefault();
          chevronBtn.click();
          return;
        }
      }

      if (key === 'Enter' && current) {
        e.preventDefault();
        current.click();
        return;
      }
    };

    window.addEventListener('keydown', handleGlobalSidebarNav);
    return () => window.removeEventListener('keydown', handleGlobalSidebarNav);
  }, []);
  const [collapsedHierarchyKeys, setCollapsedHierarchyKeys] = useState<Set<string>>(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem('ganttflow_notes_collapsed_hierarchy_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return new Set(parsed.map(String));
        }
      }
    } catch {}
    return new Set();
  });
  useEffect(() => {
    try {
      window.localStorage?.setItem(
        'ganttflow_notes_collapsed_hierarchy_v1',
        JSON.stringify(Array.from(collapsedHierarchyKeys))
      );
    } catch {}
  }, [collapsedHierarchyKeys]);
  const [filterCollapsedHierarchyKeys, setFilterCollapsedHierarchyKeys] = useState<Set<string>>(
    () =>
      Array.isArray(initialTreeState?.filterCollapsedHierarchyKeys)
        ? new Set(initialTreeState.filterCollapsedHierarchyKeys.map(String))
        : new Set()
  );

  // Reset temporary search-mode collapse overrides only when search/filter query actually changes after mount
  const prevFilterCollapseDepsRef = useRef({ searchQuery, selectedFolder, quickTab });
  useEffect(() => {
    const prev = prevFilterCollapseDepsRef.current;
    if (
      prev.searchQuery === searchQuery &&
      prev.selectedFolder === selectedFolder &&
      prev.quickTab === quickTab
    ) {
      return;
    }
    prevFilterCollapseDepsRef.current = { searchQuery, selectedFolder, quickTab };
    setFilterCollapsedHierarchyKeys(new Set());
  }, [searchQuery, selectedFolder, quickTab]);
  const [internalHierarchyStyle, setInternalHierarchyStyle] = useState<FreeNotesHierarchyStyle>(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const saved = window.localStorage.getItem(FREE_NOTES_HIERARCHY_STYLE_STORAGE_KEY);
        if (saved === 'plan' || saved === 'compact') return saved;
      }
    } catch {}
    return 'plan';
  });
  const [internalHierarchySize, setInternalHierarchySize] = useState<FreeNotesHierarchySize>(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const saved = window.localStorage.getItem(FREE_NOTES_HIERARCHY_SIZE_STORAGE_KEY);
        if (saved === 'sm' || saved === 'md' || saved === 'lg') return saved;
      }
    } catch {}
    return 'md';
  });
  const hierarchyStyle: FreeNotesHierarchyStyle = hierarchyStyleProp ?? internalHierarchyStyle;
  const hierarchySize: FreeNotesHierarchySize = hierarchySizeProp ?? internalHierarchySize;
  const setHierarchyStyle = (next: FreeNotesHierarchyStyle) => {
    setInternalHierarchyStyle(next);
    onChangeHierarchyStyle?.(next);
  };
  const setHierarchySize = (next: FreeNotesHierarchySize) => {
    setInternalHierarchySize(next);
    onChangeHierarchySize?.(next);
  };
  const [hierarchyContextMenu, setHierarchyContextMenu] = useState<{
    type: 'release' | 'project' | 'task';
    entityId: string;
    label: string;
    noteId?: string;
    color?: string;
    locked?: boolean;
    isCollapsed?: boolean;
    url?: string;
    hidden?: boolean;
    x: number;
    y: number;
  } | null>(null);
  const [calendarContextMenu, setCalendarContextMenu] = useState<{
    docId: string;
    title: string;
    code?: string;
    linkedNoteId?: string;
    x: number;
    y: number;
  } | null>(null);
  const [renamingEntity, setRenamingEntity] = useState<{
    kind: 'project' | 'task';
    id: string;
  } | null>(null);
  const renameDoneRef = useRef(false);
  const [selProjectIds, setSelProjectIds] = useState<Set<string>>(() => new Set());
  const [selItemIds, setSelItemIds] = useState<Set<string>>(() => new Set());
  const selAnchorRef = useRef<{ kind: 'project' | 'task'; id: string } | null>(null);
  const [multiColorOpen, setMultiColorOpen] = useState(false);
  const showRowSeparators = hierarchyDisplay?.showRowSeparators ?? true;
  const isMultiline = hierarchyDisplay?.multiline ?? false;
  const multiSelectEnabled = Boolean(
    hierarchyActions?.onSetItemsHidden ||
      hierarchyActions?.onShiftItemsDates ||
      hierarchyActions?.onDeleteSelection
  );
  const clearHierarchySelection = () => {
    setSelProjectIds(new Set());
    setSelItemIds(new Set());
    setMultiColorOpen(false);
    selAnchorRef.current = null;
  };
  const hasHierarchySelection = selProjectIds.size + selItemIds.size > 0;
  const [draggingHierarchyItem, setDraggingHierarchyItem] = useState<{
    kind: 'project' | 'task';
    entityId: string;
    projectId?: string;
  } | null>(null);
  const [hierarchyDropTarget, setHierarchyDropTarget] = useState<{
    kind: 'release' | 'project' | 'task';
    entityId: string;
    position?: 'before' | 'after';
  } | null>(null);
  const [advancedFiltersOpen, setAdvancedFiltersOpen] = useState(initialShowAdvancedFilters);
  const [localStructuredFilters, setLocalStructuredFilters] = useState<NotesStructuredFilters>(
    DEFAULT_NOTES_STRUCTURED_FILTERS
  );
  const activeStructuredFilters = controlledStructuredFilters ?? localStructuredFilters;
  const updateStructuredFilters = (patch: Partial<NotesStructuredFilters>) => {
    const next: NotesStructuredFilters = { ...activeStructuredFilters, ...patch };
    setLocalStructuredFilters(next);
    onChangeStructuredFilters?.(next);
  };
  const filterType = activeStructuredFilters.type;
  const setFilterType = (type: NotesStructuredFilters['type']) => updateStructuredFilters({ type });
  const filterRelease = activeStructuredFilters.releaseId;
  const setFilterRelease = (releaseId: string) => updateStructuredFilters({ releaseId });
  const filterPlatform = activeStructuredFilters.platform;
  const setFilterPlatform = (platform: NotesStructuredFilters['platform']) =>
    updateStructuredFilters({ platform });
  const filterAlert = activeStructuredFilters.alertLevel;
  const setFilterAlert = (alertLevel: NotesStructuredFilters['alertLevel']) =>
    updateStructuredFilters({ alertLevel });
  const filterTeam = activeStructuredFilters.team;
  const setFilterTeam = (team: string) => updateStructuredFilters({ team });
  const advancedFiltersRef = useRef<HTMLDivElement | null>(null);

  const activeStructuredFiltersCount =
    (filterType !== 'all' ? 1 : 0) +
    (filterRelease !== 'all' ? 1 : 0) +
    (filterPlatform !== 'all' ? 1 : 0) +
    (filterAlert !== 'all' ? 1 : 0) +
    (filterTeam !== 'all' ? 1 : 0);

  const clearStructuredFilters = () => {
    setLocalStructuredFilters(DEFAULT_NOTES_STRUCTURED_FILTERS);
    onChangeStructuredFilters?.(DEFAULT_NOTES_STRUCTURED_FILTERS);
  };

  useEffect(() => {
    if (!advancedFiltersOpen) return;
    const handlePointerDown = (ev: MouseEvent) => {
      if (
        advancedFiltersRef.current &&
        !advancedFiltersRef.current.contains(ev.target as Node)
      ) {
        setAdvancedFiltersOpen(false);
      }
    };
    const handleKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setAdvancedFiltersOpen(false);
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKey);
    };
  }, [advancedFiltersOpen]);

  const availableTeams = useMemo(() => {
    if (!planHierarchy) return [] as string[];
    const set = new Set<string>();
    for (const it of planHierarchy.items) {
      const a = it.assignee?.trim();
      if (a) set.add(a);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [planHierarchy]);

  const planMetaMaps = useMemo(() => {
    const projectById = new Map<
      string,
      { releaseId?: string; platform?: string; alertLevel?: number }
    >();
    const itemById = new Map<
      string,
      { projectId: string; type?: 'task' | 'milestone'; assignee?: string }
    >();
    if (planHierarchy) {
      for (const p of planHierarchy.projects) {
        projectById.set(p.id, {
          releaseId: p.releaseId,
          platform: p.platform,
          alertLevel: p.alertLevel,
        });
      }
      for (const it of planHierarchy.items) {
        itemById.set(it.id, {
          projectId: it.projectId,
          type: it.type,
          assignee: it.assignee,
        });
      }
    }
    return { projectById, itemById };
  }, [planHierarchy]);

  const matchesStructuredFilters = (
    kind: 'release' | 'project' | 'task' | 'milestone',
    entityId: string
  ): boolean => {
    if (activeStructuredFiltersCount === 0) return true;
    if (kind === 'release') {
      if (filterType !== 'all' && filterType !== 'RELEASE') return false;
      if (filterRelease !== 'all' && entityId !== filterRelease) return false;
      if (filterPlatform !== 'all' || filterAlert !== 'all' || filterTeam !== 'all') return false;
      return true;
    }
    if (kind === 'project') {
      const proj = planMetaMaps.projectById.get(entityId);
      if (filterType !== 'all' && filterType !== 'PROYECTO') return false;
      if (filterRelease !== 'all' && proj?.releaseId !== filterRelease) return false;
      if (filterPlatform !== 'all' && proj?.platform !== filterPlatform) return false;
      if (filterAlert !== 'all' && (proj?.alertLevel ?? 0) !== filterAlert) return false;
      if (filterTeam !== 'all') return false;
      return true;
    }
    const item = planMetaMaps.itemById.get(entityId);
    const parentProj = item ? planMetaMaps.projectById.get(item.projectId) : undefined;
    const isMilestone = kind === 'milestone' || item?.type === 'milestone';
    if (filterType !== 'all') {
      if (filterType === 'HITO' && !isMilestone) return false;
      if (filterType === 'TAREA' && isMilestone) return false;
      if (filterType === 'RELEASE' || filterType === 'PROYECTO') return false;
    }
    if (filterRelease !== 'all' && parentProj?.releaseId !== filterRelease) return false;
    if (filterPlatform !== 'all' && parentProj?.platform !== filterPlatform) return false;
    if (filterAlert !== 'all' && (parentProj?.alertLevel ?? 0) !== filterAlert) return false;
    if (filterTeam !== 'all' && (item?.assignee?.trim() || '') !== filterTeam) return false;
    return true;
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

  useEffect(() => {
    if (!hierarchyContextMenu && !calendarContextMenu) return;
    const handlePointerDown = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      if (
        target?.closest('[data-testid="notes-hierarchy-context-menu"]') ||
        target?.closest('[data-testid="notes-calendar-context-menu"]')
      ) {
        return;
      }
      setHierarchyContextMenu(null);
      setCalendarContextMenu(null);
    };
    const handleKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setHierarchyContextMenu(null);
        setCalendarContextMenu(null);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKey);
    };
  }, [hierarchyContextMenu, calendarContextMenu]);

  const entityColorByKey = useMemo(() => {
    const map = new Map<string, TaskColor>();
    if (!planHierarchy) return map;
    const projColorMap = new Map<string, TaskColor>();
    for (const r of planHierarchy.releases) {
      map.set(`release:${r.id}`, resolveTaskColorKey(r.color || 'emerald'));
    }
    for (const p of planHierarchy.projects) {
      const c = resolveTaskColorKey(p.color);
      projColorMap.set(p.id, c);
      map.set(`project:${p.id}`, c);
    }
    for (const it of planHierarchy.items) {
      const c = resolveTaskColorKey(it.color || projColorMap.get(it.projectId));
      map.set(`task:${it.id}`, c);
    }
    return map;
  }, [planHierarchy]);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    if (Array.isArray(initialTreeState?.expandedNoteIds)) {
      return new Set(initialTreeState.expandedNoteIds.map(String));
    }
    const parents = new Set<string>();
    for (const n of notes) {
      if (n.parentId) parents.add(n.parentId);
    }
    return parents;
  });

  const onTreeStateChangeRef = useRef(onTreeStateChange);
  onTreeStateChangeRef.current = onTreeStateChange;
  const didMountTreeStateRef = useRef(false);
  useEffect(() => {
    if (!didMountTreeStateRef.current) {
      didMountTreeStateRef.current = true;
      return;
    }
    onTreeStateChangeRef.current?.({
      filterCollapsedHierarchyKeys: Array.from(filterCollapsedHierarchyKeys),
      expandedNoteIds: Array.from(expandedIds),
      planningSectionExpanded,
      pagesExpanded,
      favoritesExpanded,
      filterSectionOverrides: { ...filterSectionOverrides },
    });
  }, [
    filterCollapsedHierarchyKeys,
    expandedIds,
    planningSectionExpanded,
    pagesExpanded,
    favoritesExpanded,
    filterSectionOverrides,
  ]);
  const [openRowMenu, setOpenRowMenu] = useState<{
    noteId: string;
    top: number;
    left: number;
  } | null>(null);
  const [draggingNoteId, setDraggingNoteId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | 'root' | null>(null);
  const [dropNotePosition, setDropNotePosition] = useState<'before' | 'after' | 'inside'>('inside');

  const rowMenuRef = useRef<HTMLDivElement | null>(null);
  void noteTemplates;
  const internalFlatListRef = useRef<HTMLDivElement | null>(null);
  const flatListRef = listScrollRef || internalFlatListRef;
  const prevSelectedDocIdRef = useRef<string | null | undefined>(universalSearch?.selectedDocId);

  const trimmedQuery = searchQuery.trim();
  const showingFlatList = Boolean(universalSearch && organizationMode === 'list');
  const isHierarchyBooleanSearch = Boolean(
    !showingFlatList && universalSearch && trimmedQuery.length > 0
  );
  const hierarchyPositiveTerms = isHierarchyBooleanSearch
    ? universalSearch!.parsed.positiveTerms
    : [];

  const { searchResultByNoteId, matchedCalendarResults } = useMemo(() => {
    const byNoteId = new Map<string, UniversalSearchResult>();
    const calResults: UniversalSearchResult[] = [];
    if (!isHierarchyBooleanSearch || !universalSearch) {
      return { searchResultByNoteId: byNoteId, matchedCalendarResults: calResults };
    }
    for (const res of universalSearch.results) {
      if (res.doc.source === 'calendar') {
        calResults.push(res);
      } else if (res.doc.linkedNoteId && !byNoteId.has(res.doc.linkedNoteId)) {
        byNoteId.set(res.doc.linkedNoteId, res);
      }
    }
    return { searchResultByNoteId: byNoteId, matchedCalendarResults: calResults };
  }, [isHierarchyBooleanSearch, universalSearch]);

  // Scroll active flat-list search result into view on keyboard navigation (not on initial mount)
  useEffect(() => {
    const nextDocId = universalSearch?.selectedDocId;
    if (prevSelectedDocIdRef.current === nextDocId) return;
    prevSelectedDocIdRef.current = nextDocId;
    if (!showingFlatList || !nextDocId || !flatListRef.current) return;
    const activeEl = flatListRef.current.querySelector<HTMLElement>(
      `[data-search-doc-id="${CSS.escape(nextDocId)}"]`
    );
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [showingFlatList, universalSearch?.selectedDocId, flatListRef]);

  // Auto-reveal ancestor chain whenever active note changes or new sub-page is added
  useEffect(() => {
    if (!activeNote?.parentId) return;
    const parentById = new Map(notes.map((n) => [n.id, n.parentId]));
    setExpandedIds((prev) => {
      const next = new Set(prev);
      let cursor: string | null | undefined = activeNote.parentId;
      const visited = new Set<string>();
      let changed = false;
      while (cursor && !visited.has(cursor)) {
        visited.add(cursor);
        if (!next.has(cursor)) {
          next.add(cursor);
          changed = true;
        }
        cursor = parentById.get(cursor);
      }
      return changed ? next : prev;
    });
  }, [activeNote?.id, activeNote?.parentId, notes]);

  // Dismiss popovers on outside click / Escape
  useEffect(() => {
    if (!openRowMenu) return;
    const handlePointer = (e: MouseEvent) => {
      const target = e.target as Node;
      if (openRowMenu && rowMenuRef.current && !rowMenuRef.current.contains(target)) {
        setOpenRowMenu(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenRowMenu(null);
      }
    };
    window.addEventListener('mousedown', handlePointer);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handlePointer);
      window.removeEventListener('keydown', handleKey);
    };
  }, [openRowMenu]);

  const [selectedNotesTags, setSelectedNotesTags] = useState<string[]>([]);
  const [notesTagMatchMode, setNotesTagMatchMode] = useState<'and' | 'or'>('and');

  const isFiltering =
    Boolean(searchQuery.trim()) ||
    selectedNotesTags.length > 0 ||
    selectedFolder !== 'all' ||
    quickTab === 'pinned' ||
    activeStructuredFiltersCount > 0;

  const queryHashtagKeys = useMemo(
    () => extractQueryHashtagKeys(searchQuery),
    [searchQuery]
  );
  // Only apply chip-level tag filtering for tags NOT already explicitly governed by `searchQuery`
  // (e.g. when the user writes `#testTagX OR #testTagY`, do not let default `Y` chips hide OR matches).
  const effectiveNotesTagChips = useMemo(
    () => selectedNotesTags.filter((t) => !queryHashtagKeys.has(t.trim().replace(/^#+/, '').toLowerCase())),
    [selectedNotesTags, queryHashtagKeys]
  );

  const displayedNotes = useMemo(() => {
    const base = isHierarchyBooleanSearch
      ? notes.filter((n) => {
          if (!searchResultByNoteId.has(n.id)) return false;
          if (quickTab === 'pinned' && !n.pinned) return false;
          if (selectedFolder !== 'all' && !noteMatchesTag(n, selectedFolder)) return false;
          return true;
        })
      : quickTab === 'pinned'
      ? filteredNotes.filter((n) => Boolean(n.pinned))
      : filteredNotes;
    if (effectiveNotesTagChips.length === 0) return base;
    return base.filter((n) =>
      matchesTagFilters(getEffectiveNoteTags(n), effectiveNotesTagChips, notesTagMatchMode)
    );
  }, [
    isHierarchyBooleanSearch,
    notes,
    searchResultByNoteId,
    filteredNotes,
    quickTab,
    selectedFolder,
    effectiveNotesTagChips,
    notesTagMatchMode,
  ]);

  const pinnedShortcuts = useMemo(
    () => notes.filter((n) => Boolean(n.pinned)),
    [notes]
  );

  const noteTree = useMemo(
    () => buildFreeNoteTree(displayedNotes),
    [displayedNotes]
  );

  const hierarchicalGroups = useMemo(() => {
    if (organizationMode !== 'hierarchy' || !planHierarchy) return null;
    const base = buildHierarchicalNoteGroups(displayedNotes, planHierarchy);
    if (activeStructuredFiltersCount === 0) return base;

    const filterProjectGroup = (proj: (typeof base.unassignedProjects)[number]) => {
      const projMatches = matchesStructuredFilters('project', proj.entityId);
      const matchingTasks = proj.tasks.filter((t) =>
        matchesStructuredFilters(t.isMilestone ? 'milestone' : 'task', t.entityId)
      );
      if (!projMatches && matchingTasks.length === 0) return null;
      return {
        ...proj,
        tasks: matchingTasks,
      };
    };

    const nextReleaseGroups = base.releaseGroups
      .map((rel) => {
        if (filterRelease !== 'all' && rel.entityId !== filterRelease) return null;
        const relMatches = matchesStructuredFilters('release', rel.entityId);
        const nextProjects = rel.projects
          .map(filterProjectGroup)
          .filter((p): p is NonNullable<typeof p> => p !== null);
        if (!relMatches && nextProjects.length === 0) return null;
        return {
          ...rel,
          projects: nextProjects,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    const nextUnassigned =
      filterRelease !== 'all'
        ? []
        : base.unassignedProjects
            .map(filterProjectGroup)
            .filter((p): p is NonNullable<typeof p> => p !== null);

    return {
      ...base,
      releaseGroups: nextReleaseGroups,
      unassignedProjects: nextUnassigned,
    };
  }, [
    organizationMode,
    planHierarchy,
    displayedNotes,
    activeStructuredFiltersCount,
    filterType,
    filterRelease,
    filterPlatform,
    filterAlert,
    filterTeam,
    planMetaMaps,
  ]);

  const activeCategorySet = useMemo(() => {
    if (!universalSearch) {
      return new Set<UniversalSearchSourceCategory>(ALL_UNIVERSAL_SEARCH_CATEGORIES);
    }
    if (universalSearch.enabledCategories !== undefined) {
      return new Set<UniversalSearchSourceCategory>(universalSearch.enabledCategories);
    }
    return new Set<UniversalSearchSourceCategory>(
      universalSearch.category === 'all'
        ? ALL_UNIVERSAL_SEARCH_CATEGORIES
        : [universalSearch.category]
    );
  }, [universalSearch]);

  const noCategoriesActive = Boolean(universalSearch && activeCategorySet.size === 0);

  const notesTagSuggestions = useMemo(() => {
    const map = new Map<string, { tag: string; origins: TagOrigin[]; usageCount: number }>();
    const bump = (raw: string, origin: TagOrigin) => {
      const clean = String(raw || '').trim().replace(/^#+/, '');
      if (!clean) return;
      const key = clean.toLowerCase();
      const prev = map.get(key);
      if (!prev) {
        map.set(key, { tag: clean, origins: [origin], usageCount: 1 });
      } else {
        if (!prev.origins.includes(origin)) prev.origins.push(origin);
        prev.usageCount += 1;
      }
    };
    for (const n of notes) {
      const seenInNote = new Set<string>();
      for (const t of n.tags || []) {
        const key = String(t || '').trim().replace(/^#+/, '').toLowerCase();
        if (!key) continue;
        bump(t, 'structured');
        seenInNote.add(key);
      }
      for (const t of extractInlineHashtagsFromHtml(n.contentHtml)) {
        const key = t.toLowerCase();
        if (!seenInNote.has(key)) {
          bump(t, 'inline');
          seenInNote.add(key);
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      if (b.usageCount !== a.usageCount) return b.usageCount - a.usageCount;
      return a.tag.localeCompare(b.tag, 'es');
    });
  }, [notes]);

  const filteredUniversalResults = useMemo(() => {
    if (!universalSearch || noCategoriesActive) return [];
    const base =
      activeStructuredFiltersCount === 0
        ? universalSearch.results
        : universalSearch.results.filter((res) => {
            const { doc } = res;
            if (
              doc.source === 'release' ||
              doc.source === 'project' ||
              doc.source === 'task' ||
              doc.source === 'milestone'
            ) {
              return matchesStructuredFilters(doc.source, doc.entityId);
            }
            return false;
          });
    if (effectiveNotesTagChips.length === 0) return base;
    const noteById = new Map(notes.map((n) => [n.id, n]));
    return base.filter((res) => {
      const linkedNote = res.doc.linkedNoteId ? noteById.get(res.doc.linkedNoteId) : undefined;
      return matchesTagFilters(getEffectiveNoteTags(linkedNote), effectiveNotesTagChips, notesTagMatchMode);
    });
  }, [
    universalSearch,
    noCategoriesActive,
    activeStructuredFiltersCount,
    effectiveNotesTagChips,
    notesTagMatchMode,
    notes,
    filterType,
    filterRelease,
    filterPlatform,
    filterAlert,
    filterTeam,
    planMetaMaps,
  ]);

  const toggleHierarchyKey = (key: string) => {
    setCollapsedHierarchyKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const childrenExistSet = useMemo(() => {
    const s = new Set<string>();
    for (const n of notes) {
      if (n.parentId) s.add(n.parentId);
    }
    return s;
  }, [notes]);

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleStartResize = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = width;
    const handleMove = (moveEvent: MouseEvent) => {
      const next = Math.max(
        MIN_SIDEBAR_WIDTH,
        Math.min(getMaxSidebarWidth(), startWidth + (moveEvent.clientX - startX))
      );
      onChangeWidth(next);
    };
    const handleUp = () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
  };

  const handleOpenRowMenu = (e: React.MouseEvent<HTMLButtonElement>, noteId: string) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    setOpenRowMenu((prev) =>
      prev?.noteId === noteId
        ? null
        : {
            noteId,
            top: Math.min(window.innerHeight - 230, Math.max(12, rect.bottom + 4)),
            left: Math.min(window.innerWidth - 220, Math.max(12, rect.left)),
          }
    );
  };

  const openNoteRowContextMenu = (e: React.MouseEvent, noteId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setHierarchyContextMenu(null);
    setCalendarContextMenu(null);
    const maxLeft = typeof window !== 'undefined' ? Math.max(8, window.innerWidth - 220) : 960;
    const maxTop = typeof window !== 'undefined' ? Math.max(8, window.innerHeight - 240) : 500;
    setOpenRowMenu({
      noteId,
      top: Math.max(8, Math.min(e.clientY, maxTop)),
      left: Math.max(8, Math.min(e.clientX, maxLeft)),
    });
  };

  const handleUniversalDocContextMenu = (e: React.MouseEvent, doc: UniversalSearchResult['doc']) => {
    e.preventDefault();
    e.stopPropagation();
    setOpenRowMenu(null);
    setHierarchyContextMenu(null);
    setCalendarContextMenu(null);

    if (doc.source === 'note') {
      const noteId = doc.linkedNoteId || doc.entityId || doc.id.replace(/^note:/, '');
      if (noteId && notes.some((n) => n.id === noteId)) {
        openNoteRowContextMenu(e, noteId);
      }
      return;
    }

    if (doc.source === 'calendar') {
      setCalendarContextMenu({
        docId: doc.id,
        title: doc.title,
        code: doc.code,
        linkedNoteId: doc.linkedNoteId,
        x: e.clientX,
        y: e.clientY,
      });
      return;
    }

    if (doc.source === 'release' && doc.entityId) {
      const rel = planHierarchy?.releases.find((r) => r.id === doc.entityId);
      setHierarchyContextMenu({
        type: 'release',
        entityId: doc.entityId,
        label: rel ? `${rel.code} ${rel.name}` : doc.title,
        noteId: doc.linkedNoteId || rel?.linkedNoteId,
        color: rel?.color,
        isCollapsed: rel ? collapsedHierarchyKeys.has(`rel:${rel.id}`) : undefined,
        x: e.clientX,
        y: e.clientY,
      });
      return;
    }

    if (doc.source === 'project' && doc.entityId) {
      const proj = planHierarchy?.projects.find((p) => p.id === doc.entityId);
      setHierarchyContextMenu({
        type: 'project',
        entityId: doc.entityId,
        label: proj?.name || doc.title,
        noteId: doc.linkedNoteId || proj?.linkedNoteId,
        color: proj?.color,
        locked: proj?.locked,
        isCollapsed: proj ? collapsedHierarchyKeys.has(`proj:${proj.id}`) : undefined,
        x: e.clientX,
        y: e.clientY,
      });
      return;
    }

    if ((doc.source === 'task' || doc.source === 'milestone') && doc.entityId) {
      const item = planHierarchy?.items.find((it) => it.id === doc.entityId);
      setHierarchyContextMenu({
        type: 'task',
        entityId: doc.entityId,
        label: item?.name || doc.title,
        noteId: doc.linkedNoteId || item?.linkedNoteId,
        color: item?.color,
        url: item?.url,
        hidden: item?.hidden,
        x: e.clientX,
        y: e.clientY,
      });
    }
  };

  const renderOccurrenceCard = ({
    res,
    isSelected,
    positiveTerms,
    indentPx = 0,
    hasChildren = false,
    isExpanded = false,
    onToggleExpand,
    onClick,
  }: {
    res: UniversalSearchResult;
    isSelected: boolean;
    positiveTerms: readonly SearchPositiveTerm[];
    indentPx?: number;
    hasChildren?: boolean;
    isExpanded?: boolean;
    onToggleExpand?: (e: React.MouseEvent) => void;
    onClick: () => void;
  }) => {
    const { doc } = res;
    const meta = SOURCE_META[doc.source];
    const cardSizeCfg = HIERARCHY_SIZE_CONFIG[hierarchySize];
    const isPlanEntityCard =
      doc.source === 'project' || doc.source === 'task' || doc.source === 'milestone';
    const entityLookupType = doc.source === 'milestone' ? 'task' : doc.source;
    const realEntityColor =
      isPlanEntityCard && doc.entityId
        ? entityColorByKey.get(`${entityLookupType}:${doc.entityId}`) || 'indigo'
        : undefined;
    const realEntityAccent = realEntityColor ? getProjectAccent(realEntityColor) : undefined;
    const noteDragId = doc.linkedNoteId || (doc.source === 'note' ? doc.entityId : undefined);
    const canDragCard = Boolean(onReorderNote && noteDragId && !hasChildren && doc.source === 'note');
    const isCardDropHere = Boolean(canDragCard && dropTargetId === noteDragId && draggingNoteId !== noteDragId);
    const cardDropPosHere = isCardDropHere ? dropNotePosition : null;

    return (
      <div
        role="button"
        tabIndex={0}
        data-occurrence-card="true"
        data-notes-nav-item="true"
        data-search-doc-id={doc.id}
        data-testid={`universal-search-result-${doc.id}`}
        draggable={canDragCard || undefined}
        onDragStart={(e) => {
          if (!canDragCard || !noteDragId) return;
          setDraggingNoteId(noteDragId);
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', noteDragId);
        }}
        onDragEnd={() => {
          if (!canDragCard) return;
          setDraggingNoteId(null);
          setDropTargetId(null);
          setDropNotePosition('inside');
        }}
        onDragOver={(e) => {
          if (!canDragCard || !noteDragId || !draggingNoteId || draggingNoteId === noteDragId) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const relY = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.5;
          const nextPos: 'before' | 'after' | 'inside' =
            relY < 0.35 ? 'before' : relY > 0.65 ? 'after' : 'inside';
          if (nextPos === 'inside' && wouldCreateNoteCycle(notes, draggingNoteId, noteDragId)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          if (dropTargetId !== noteDragId) setDropTargetId(noteDragId);
          if (dropNotePosition !== nextPos) setDropNotePosition(nextPos);
        }}
        onDragLeave={(e) => {
          if (!canDragCard || !noteDragId) return;
          if (!e.currentTarget.contains(e.relatedTarget as Node) && dropTargetId === noteDragId) {
            setDropTargetId(null);
            setDropNotePosition('inside');
          }
        }}
        onDrop={(e) => {
          if (!canDragCard || !noteDragId) return;
          e.preventDefault();
          const sourceId = draggingNoteId || e.dataTransfer.getData('text/plain');
          const pos = dropNotePosition;
          setDraggingNoteId(null);
          setDropTargetId(null);
          setDropNotePosition('inside');
          if (!sourceId || sourceId === noteDragId) return;
          if (pos === 'inside' && wouldCreateNoteCycle(notes, sourceId, noteDragId)) return;
          onReorderNote?.(sourceId, noteDragId, pos);
        }}
        onClick={onClick}
        onContextMenu={(e) => handleUniversalDocContextMenu(e, doc)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick();
          }
        }}
        style={{
          height: `${cardSizeCfg.rowHeightPx}px`,
          ...(indentPx > 0 ? { marginLeft: `${indentPx}px` } : {}),
        }}
        className={`relative text-left px-2.5 rounded-[7px] border transition cursor-pointer flex items-center gap-1.5 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/70 ${cardSizeCfg.textCls} ${
          cardDropPosHere === 'inside'
            ? 'ring-1 ring-indigo-500/80 bg-indigo-500/10 border-indigo-400'
            : isSelected
            ? 'bg-white dark:bg-[#2A2A28] border-indigo-400 dark:border-indigo-600 shadow-xs'
            : 'bg-transparent border-transparent hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
        }`}
      >
        {cardDropPosHere === 'before' && (
          <span
            data-testid="note-drop-indicator-before"
            aria-hidden="true"
            className="pointer-events-none absolute -top-px left-1 right-1 h-[2px] rounded-full bg-indigo-500 z-20 flex items-center"
          >
            <span className="w-2 h-2 rounded-full bg-indigo-500 -ml-1 shrink-0" />
          </span>
        )}
        {cardDropPosHere === 'after' && (
          <span
            data-testid="note-drop-indicator-after"
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-px left-1 right-1 h-[2px] rounded-full bg-indigo-500 z-20 flex items-center"
          >
            <span className="w-2 h-2 rounded-full bg-indigo-500 -ml-1 shrink-0" />
          </span>
        )}
        {hasChildren && onToggleExpand && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleExpand(e);
            }}
            className="w-[16px] h-[16px] -ml-1 rounded-[4px] flex items-center justify-center shrink-0 hover:bg-black/[0.07] dark:hover:bg-white/[0.08] cursor-pointer opacity-80"
            aria-label={isExpanded ? 'Contraer' : 'Expandir'}
          >
            {isExpanded ? (
              <ChevronDown className="w-3 h-3" />
            ) : (
              <ChevronRight className="w-3 h-3" />
            )}
          </button>
        )}
        {isPlanEntityCard && realEntityColor && realEntityAccent ? (
          <span className="shrink-0 inline-flex items-center">
            <EntityIdBadge
              variant={doc.source === 'project' ? 'project' : 'task'}
              label={doc.code || meta.label}
              badgeBgClass={realEntityAccent.badgeBg}
              dataTaskColor={realEntityColor}
              isMilestone={doc.source === 'milestone'}
            />
          </span>
        ) : (
          <>
            <span className="shrink-0">{meta.icon}</span>
            <span
              className={`px-1 py-0 rounded-[3px] text-[9px] font-mono font-bold border shrink-0 ${meta.cls}`}
            >
              {meta.label}
            </span>
            {doc.code && (
              <span className="font-mono text-[10px] font-semibold text-[#55544E] dark:text-zinc-300 shrink-0 max-w-[82px] truncate">
                {doc.code}
              </span>
            )}
          </>
        )}
        <span
          className="flex-1 min-w-0 font-semibold text-[#191918] dark:text-[#F0F0ED] truncate"
          title={doc.title}
        >
          {renderHighlightedTitle(doc.title, positiveTerms)}
        </span>
        {res.matchCount > 0 && (
          <span
            data-testid={`universal-search-match-count-${doc.id}`}
            className="px-1.5 py-0 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300/70 dark:border-amber-800 text-[9.5px] font-mono font-bold shrink-0"
          >
            {res.matchCount}
          </span>
        )}
      </div>
    );
  };

  const renderTreeRow = (node: FreeNoteTreeNode): React.ReactNode => {
    const { note, children, depth } = node;
    const isActive = activeNote?.id === note.id;
    const hasChildren = children.length > 0;
    const isExpanded = isFiltering ? hasChildren : expandedIds.has(note.id);
    const isDropHere = dropTargetId === note.id && draggingNoteId !== note.id;
    const dropPosHere = isDropHere ? dropNotePosition : null;
    const isMenuOpen = openRowMenu?.noteId === note.id;

    const matchRes = isHierarchyBooleanSearch ? searchResultByNoteId.get(note.id) : undefined;
    if (matchRes && universalSearch) {
      const isSelected =
        universalSearch.selectedDocId === matchRes.doc.id ||
        (!universalSearch.selectedDocId && isActive);
      return (
        <div key={note.id} className="select-none space-y-0.5">
          {renderOccurrenceCard({
            res: matchRes,
            isSelected,
            positiveTerms: hierarchyPositiveTerms,
            indentPx: depth * 12,
            hasChildren,
            isExpanded,
            onToggleExpand: () => toggleExpanded(note.id),
            onClick: () => universalSearch.onSelectResult(matchRes.doc.id),
          })}
          {isExpanded && hasChildren && (
            <div className="space-y-0.5">
              {children.map((child) => renderTreeRow(child))}
            </div>
          )}
        </div>
      );
    }

    return (
      <div key={note.id} className="select-none">
        <div
          data-testid={`note-list-item-${note.id}`}
          data-notes-nav-item="true"
          tabIndex={0}
          draggable
          onDragStart={(e) => {
            setDraggingNoteId(note.id);
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', note.id);
          }}
          onDragEnd={() => {
            setDraggingNoteId(null);
            setDropTargetId(null);
            setDropNotePosition('inside');
          }}
          onDragOver={(e) => {
            if (!draggingNoteId || draggingNoteId === note.id) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const relY = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.5;
            const nextPos: 'before' | 'after' | 'inside' =
              onReorderNote && relY < 0.28
                ? 'before'
                : onReorderNote && relY > 0.72
                ? 'after'
                : 'inside';
            if (nextPos === 'inside' && wouldCreateNoteCycle(notes, draggingNoteId, note.id)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            if (dropTargetId !== note.id) setDropTargetId(note.id);
            if (dropNotePosition !== nextPos) setDropNotePosition(nextPos);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
              if (dropTargetId === note.id) {
                setDropTargetId(null);
                setDropNotePosition('inside');
              }
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            const sourceId = draggingNoteId || e.dataTransfer.getData('text/plain');
            const pos = dropNotePosition;
            setDraggingNoteId(null);
            setDropTargetId(null);
            setDropNotePosition('inside');
            if (!sourceId || sourceId === note.id) return;
            if (pos === 'inside') {
              if (wouldCreateNoteCycle(notes, sourceId, note.id)) return;
              setExpandedIds((prev) => new Set(prev).add(note.id));
              if (onReorderNote) {
                onReorderNote(sourceId, note.id, 'inside');
              } else {
                onReparentNote(sourceId, note.id);
              }
            } else if (onReorderNote) {
              onReorderNote(sourceId, note.id, pos);
            }
          }}
          onClick={() => {
            if (matchRes && universalSearch) {
              universalSearch.onSelectResult(matchRes.doc.id);
            } else {
              onSelectNote(note.id);
            }
          }}
          onContextMenu={(e) => openNoteRowContextMenu(e, note.id)}
          style={{ paddingLeft: `${6 + depth * 14}px` }}
          className={`group relative h-[30px] pr-1 flex items-center gap-1 rounded-[6px] text-[13.5px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/70 ${
            dropPosHere === 'inside'
              ? 'ring-1 ring-indigo-500/80 bg-indigo-500/10'
              : isActive
              ? 'bg-black/[0.065] dark:bg-[#2C2C2B] text-[#191918] dark:text-[#F2F2EF] font-medium'
              : 'text-[#55544E] dark:text-[#A5A4A0] hover:bg-black/[0.04] dark:hover:bg-white/[0.055] hover:text-[#191918] dark:hover:text-[#ECECE9]'
          }`}
        >
          {dropPosHere === 'before' && (
            <span
              data-testid="note-drop-indicator-before"
              aria-hidden="true"
              className="pointer-events-none absolute -top-px left-1 right-1 h-[2px] rounded-full bg-indigo-500 z-20 flex items-center"
            >
              <span className="w-2 h-2 rounded-full bg-indigo-500 -ml-1 shrink-0" />
            </span>
          )}
          {dropPosHere === 'after' && (
            <span
              data-testid="note-drop-indicator-after"
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-px left-1 right-1 h-[2px] rounded-full bg-indigo-500 z-20 flex items-center"
            >
              <span className="w-2 h-2 rounded-full bg-indigo-500 -ml-1 shrink-0" />
            </span>
          )}
          {/* Disclosure chevron */}
          <button
            type="button"
            aria-label={isExpanded ? 'Contraer subpáginas' : 'Expandir subpáginas'}
            data-testid={`note-toggle-children-${note.id}`}
            onClick={(e) => {
              e.stopPropagation();
              toggleExpanded(note.id);
            }}
            className={`w-[18px] h-[18px] rounded-[4px] flex items-center justify-center shrink-0 hover:bg-black/[0.07] dark:hover:bg-white/[0.08] transition-opacity cursor-pointer ${
              hasChildren || childrenExistSet.has(note.id)
                ? 'opacity-75'
                : 'opacity-0 group-hover:opacity-55'
            }`}
          >
            {isExpanded ? (
              <ChevronDown className="w-3 h-3" />
            ) : (
              <ChevronRight className="w-3 h-3" />
            )}
          </button>

          {/* Notion-style page icon + unified NOTA badge */}
          {note.icon && note.icon !== '📄' ? renderPageIcon(note.icon) : SOURCE_META.note.icon}
          {!note.linkedEntity && (
            <span
              className={`px-1 py-0 rounded-[3px] text-[9px] font-mono font-bold border shrink-0 ${SOURCE_META.note.cls}`}
            >
              {SOURCE_META.note.label}
            </span>
          )}

          {/* Single-line title + linked Gantt entity badge */}
          <span className="flex-1 min-w-0 truncate leading-snug text-[12.5px]">
            {renderHighlightedTitle(note.title.trim() || 'Sin título', hierarchyPositiveTerms)}
          </span>
          {note.pinned && (
            <span
              data-testid={`note-pinned-indicator-${note.id}`}
              title="Nota fijada"
              className="shrink-0 inline-flex items-center text-amber-500 dark:text-amber-400 group-hover:hidden"
            >
              <Pin className="w-3 h-3" />
            </span>
          )}
          {matchRes && matchRes.matchCount > 0 && (
            <span
              data-testid={`universal-search-match-count-${matchRes.doc.id}`}
              className="px-1.5 py-0 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300/70 dark:border-amber-800 text-[9.5px] font-mono font-bold shrink-0 group-hover:hidden"
            >
              {matchRes.matchCount}
            </span>
          )}
          {note.linkedEntity && (() => {
            const linkedColor =
              entityColorByKey.get(`${note.linkedEntity.entityType}:${note.linkedEntity.entityId}`) ||
              'indigo';
            const badgeBg = getProjectAccent(linkedColor).badgeBg;
            return (
              <span
                data-testid={`note-linked-entity-badge-${note.id}`}
                data-entity-color={linkedColor}
                title={`Seguimiento vinculado (${note.linkedEntity.entityType})`}
                className={`shrink-0 px-1.5 py-0 rounded-[3px] text-white font-mono text-[9px] font-bold group-hover:hidden ${badgeBg}`}
              >
                {note.linkedEntity.code ||
                  (note.linkedEntity.entityType === 'release'
                    ? 'REL'
                    : note.linkedEntity.entityType === 'project'
                    ? 'PROY'
                    : 'TAREA')}
              </span>
            );
          })()}

          {/* Hover actions: More (⋯) & Add subpage (+) */}
          <div
            className={`items-center gap-0.5 shrink-0 ${
              isMenuOpen ? 'flex' : 'hidden group-hover:flex'
            }`}
          >
            <button
              type="button"
              data-testid={`note-row-menu-btn-${note.id}`}
              onClick={(e) => handleOpenRowMenu(e, note.id)}
              className="w-5 h-5 rounded-[4px] flex items-center justify-center text-[#787774] dark:text-[#8E8E8B] hover:bg-black/[0.07] dark:hover:bg-white/[0.1] hover:text-[#191918] dark:hover:text-white cursor-pointer"
              title="Acciones de página"
            >
              <Ellipsis className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid={`note-add-subpage-${note.id}`}
              onClick={(e) => {
                e.stopPropagation();
                setExpandedIds((prev) => new Set(prev).add(note.id));
                onCreateSubpage(note.id);
              }}
              className="w-5 h-5 rounded-[4px] flex items-center justify-center text-[#787774] dark:text-[#8E8E8B] hover:bg-black/[0.07] dark:hover:bg-white/[0.1] hover:text-[#191918] dark:hover:text-white cursor-pointer"
              title="Añadir una página dentro"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Children / Empty expansion hint */}
        {isExpanded && hasChildren && (
          <div className="mt-0.5 space-y-0.5">
            {children.map((child) => renderTreeRow(child))}
          </div>
        )}
        {isExpanded && !hasChildren && !isFiltering && (
          <button
            type="button"
            onClick={() => onCreateSubpage(note.id)}
            style={{ paddingLeft: `${28 + depth * 14}px` }}
            className="w-full h-[26px] pr-2 flex items-center gap-1.5 text-[12px] text-[#9A9A94] dark:text-[#6B6B68] hover:text-[#55544E] dark:hover:text-[#A5A4A0] hover:bg-black/[0.03] dark:hover:bg-white/[0.03] rounded-[5px] transition cursor-pointer"
          >
            <Plus className="w-3 h-3 opacity-70" />
            <span className="truncate">Añadir subpágina</span>
          </button>
        )}
      </div>
    );
  };

  const menuNote = openRowMenu ? notes.find((n) => n.id === openRowMenu.noteId) ?? null : null;

  // --- Planificación parity: metadata, selection, rename, status bar ---
  const hierarchyItemMeta = useMemo(() => {
    const map = new Map<string, FreeNotesHierarchyData['items'][number]>();
    for (const it of planHierarchy?.items ?? []) map.set(it.id, it);
    return map;
  }, [planHierarchy]);
  const hierarchyProjectMeta = useMemo(() => {
    const map = new Map<string, FreeNotesHierarchyData['projects'][number]>();
    for (const p of planHierarchy?.projects ?? []) map.set(p.id, p);
    return map;
  }, [planHierarchy]);

  const startRename = (kind: 'project' | 'task', id: string, locked?: boolean, label?: string) => {
    if (kind === 'project' && locked) {
      // Host guard shows the "Proyecto bloqueado" alert.
      hierarchyActions?.onRenameProject?.(id, label ?? '');
      return;
    }
    const itemProjectId = kind === 'task' ? hierarchyItemMeta.get(id)?.projectId : undefined;
    if (itemProjectId && hierarchyProjectMeta.get(itemProjectId)?.locked) {
      hierarchyActions?.onRenameItem?.(id, label ?? '');
      return;
    }
    if (kind === 'project' ? !hierarchyActions?.onRenameProject : !hierarchyActions?.onRenameItem) return;
    renameDoneRef.current = false;
    setRenamingEntity({ kind, id });
  };
  const commitRename = (kind: 'project' | 'task', id: string, value: string) => {
    if (renameDoneRef.current) return;
    renameDoneRef.current = true;
    setRenamingEntity(null);
    if (kind === 'project') hierarchyActions?.onRenameProject?.(id, value);
    else hierarchyActions?.onRenameItem?.(id, value);
  };
  const cancelRename = () => {
    renameDoneRef.current = true;
    setRenamingEntity(null);
  };

  const getOrderedHierarchyRows = () => {
    const out: Array<{ kind: 'project' | 'task'; id: string }> = [];
    if (!hierarchicalGroups) return out;
    const pushProj = (p: HierarchicalProjectNoteGroup) => {
      out.push({ kind: 'project', id: p.entityId });
      if (!p.collapsed) for (const t of p.tasks) out.push({ kind: 'task', id: t.entityId });
    };
    for (const r of hierarchicalGroups.releaseGroups) r.projects.forEach(pushProj);
    hierarchicalGroups.unassignedProjects.forEach(pushProj);
    return out;
  };
  const toggleHierarchySelect = (kind: 'project' | 'task', id: string, shiftKey = false) => {
    const anchor = selAnchorRef.current;
    const nextP = new Set(selProjectIds);
    const nextI = new Set(selItemIds);
    if (shiftKey && anchor) {
      const rows = getOrderedHierarchyRows();
      const a = rows.findIndex((r) => r.kind === anchor.kind && r.id === anchor.id);
      const b = rows.findIndex((r) => r.kind === kind && r.id === id);
      if (a >= 0 && b >= 0) {
        const [lo, hi] = a < b ? [a, b] : [b, a];
        for (const r of rows.slice(lo, hi + 1)) (r.kind === 'project' ? nextP : nextI).add(r.id);
        setSelProjectIds(nextP);
        setSelItemIds(nextI);
        return;
      }
    }
    const target = kind === 'project' ? nextP : nextI;
    if (target.has(id)) target.delete(id);
    else target.add(id);
    selAnchorRef.current = { kind, id };
    setSelProjectIds(nextP);
    setSelItemIds(nextI);
  };
  const effectiveSelItemIds = useMemo(() => {
    const ids = new Set(selItemIds);
    if (selProjectIds.size > 0) {
      for (const it of planHierarchy?.items ?? []) {
        if (selProjectIds.has(it.projectId)) ids.add(it.id);
      }
    }
    return Array.from(ids);
  }, [selItemIds, selProjectIds, planHierarchy]);
  const selectedProjectsAllLocked =
    selProjectIds.size > 0 &&
    Array.from(selProjectIds).every((id) => hierarchyProjectMeta.get(id)?.locked);
  const selectedItemsAllHidden =
    effectiveSelItemIds.length > 0 &&
    effectiveSelItemIds.every((id) => hierarchyItemMeta.get(id)?.hidden);

  const renderDisplayToggles = () =>
    hierarchyDisplay ? (
      <div className="inline-flex items-center gap-1" data-testid="notes-hierarchy-display-toggles">
        <button
          type="button"
          data-testid="notes-hierarchy-row-separators-toggle"
          aria-pressed={showRowSeparators}
          onClick={() => hierarchyDisplay.onToggleRowSeparators?.()}
          title="Mostrar/ocultar separadores de fila (sincronizado con Planificación)"
          className={`p-1 rounded-[4px] border transition cursor-pointer ${
            showRowSeparators
              ? 'bg-[#0C0C09] text-white border-[#0C0C09] dark:bg-zinc-100 dark:text-[#0C0C09]'
              : 'border-[#E2E2DC] dark:border-zinc-700 text-[#6B6B66] dark:text-zinc-400 bg-white/80 dark:bg-zinc-900'
          }`}
        >
          <Rows3 className="w-3 h-3" />
        </button>
        <button
          type="button"
          data-testid="notes-hierarchy-multiline-toggle"
          aria-pressed={isMultiline}
          onClick={() => hierarchyDisplay.onToggleMultiline?.()}
          title="Nombres multilínea"
          className={`p-1 rounded-[4px] border transition cursor-pointer ${
            isMultiline
              ? 'bg-[#0C0C09] text-white border-[#0C0C09] dark:bg-zinc-100 dark:text-[#0C0C09]'
              : 'border-[#E2E2DC] dark:border-zinc-700 text-[#6B6B66] dark:text-zinc-400 bg-white/80 dark:bg-zinc-900'
          }`}
        >
          <WrapText className="w-3 h-3" />
        </button>
      </div>
    ) : null;

  const statusCounts = (() => {
    if (!planHierarchy || !hierarchicalGroups) return null;
    let shownProjects = 0;
    let shownTasks = 0;
    let shownMilestones = 0;
    const countProj = (p: HierarchicalProjectNoteGroup) => {
      shownProjects += 1;
      for (const t of p.tasks) {
        if (t.isMilestone) shownMilestones += 1;
        else shownTasks += 1;
      }
    };
    for (const r of hierarchicalGroups.releaseGroups) r.projects.forEach(countProj);
    hierarchicalGroups.unassignedProjects.forEach(countProj);
    return {
      releases: [hierarchicalGroups.releaseGroups.length, planHierarchy.releases.length],
      projects: [shownProjects, planHierarchy.projects.length],
      tasks: [shownTasks, planHierarchy.items.filter((i) => i.type !== 'milestone').length],
      milestones: [shownMilestones, planHierarchy.items.filter((i) => i.type === 'milestone').length],
    } as Record<'releases' | 'projects' | 'tasks' | 'milestones', [number, number]>;
  })();
  const statusChips: Array<{ key: string; label: string; clear: () => void }> = [];
  if (trimmedQuery) {
    statusChips.push({ key: 'query', label: `Búsqueda: ${trimmedQuery}`, clear: () => onChangeSearchQuery('') });
  }
  if (filterType !== 'all') statusChips.push({ key: 'type', label: `Tipo: ${filterType}`, clear: () => setFilterType('all') });
  if (filterRelease !== 'all') {
    statusChips.push({
      key: 'release',
      label: `Release: ${planHierarchy?.releases.find((r) => r.id === filterRelease)?.code || filterRelease}`,
      clear: () => setFilterRelease('all'),
    });
  }
  if (filterPlatform !== 'all') statusChips.push({ key: 'platform', label: `Plat: ${filterPlatform}`, clear: () => setFilterPlatform('all') });
  if (filterAlert !== 'all') statusChips.push({ key: 'alert', label: `Alerta: ${filterAlert}`, clear: () => setFilterAlert('all') });
  if (filterTeam !== 'all') statusChips.push({ key: 'team', label: `Equipo: ${filterTeam}`, clear: () => setFilterTeam('all') });

  const renderHierarchyStatusBar = () => {
    if (!statusCounts || !activeCategorySet.has('planning')) return null;
    const entries: Array<[string, [number, number]]> = [
      ['Releases', statusCounts.releases],
      ['Proyectos', statusCounts.projects],
      ['Tareas', statusCounts.tasks],
      ['Hitos', statusCounts.milestones],
    ];
    const totalShown =
      statusCounts.releases[0] +
      statusCounts.projects[0] +
      statusCounts.tasks[0] +
      statusCounts.milestones[0];
    return (
      <div
        data-testid="notes-hierarchy-status-bar"
        className="px-2.5 py-1 min-h-[28px] border-t border-[#E2E2DC] dark:border-zinc-800 bg-[#F4F4F1]/90 dark:bg-zinc-900/80 shrink-0 text-[10px] font-mono text-[#6B6B66] dark:text-zinc-400 space-y-1"
      >
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
          <span className="inline-flex items-center gap-1 text-[#2A6F4E] dark:text-emerald-400 font-semibold">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            <span>Listo</span>
          </span>
          {entries.map(([label, [shown, total]]) => (
            <span key={label} data-testid={`notes-status-${label.toLowerCase()}`}>
              <strong className="text-[#0C0C09] dark:text-zinc-100">
                {shown}
              </strong>{' '}
              {label.toLowerCase()}
              {shown !== total ? <span className="opacity-65">/{total}</span> : null}
            </span>
          ))}
          <span className="ml-auto">
            Total: <strong className="text-[#0C0C09] dark:text-zinc-100">{totalShown}</strong>
          </span>
        </div>
        {statusChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-1" data-testid="notes-status-filter-chips">
            {statusChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                data-testid={`notes-status-chip-${chip.key}`}
                onClick={chip.clear}
                title="Quitar filtro"
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 cursor-pointer"
              >
                <span className="truncate max-w-[110px]">{chip.label}</span>
                <X className="w-2.5 h-2.5" />
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderMultiSelectBar = () => {
    if (!hasHierarchySelection || !multiSelectEnabled) return null;
    const a = hierarchyActions!;
    const btn =
      'px-1.5 py-0.5 rounded-[4px] border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-[10.5px] font-semibold text-zinc-700 dark:text-zinc-200 transition cursor-pointer disabled:opacity-40';
    return (
      <div
        data-testid="notes-multi-select-bar"
        className="px-2 py-1.5 border-t border-[#E2E2DC] dark:border-zinc-800 bg-white dark:bg-zinc-900 shrink-0 text-xs space-y-1"
      >
        <div className="flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-zinc-100">
          <MoveHorizontal className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
          <span data-testid="notes-multi-select-count">
            {effectiveSelItemIds.length} {effectiveSelItemIds.length === 1 ? 'tarea' : 'tareas'}
            {selProjectIds.size > 0
              ? ` · ${selProjectIds.size} ${selProjectIds.size === 1 ? 'proyecto' : 'proyectos'}`
              : ''}
          </span>
          <button
            type="button"
            data-testid="notes-multi-select-clear"
            onClick={clearHierarchySelection}
            className="ml-auto text-[10.5px] font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
          >
            Limpiar
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {a.onShiftItemsDates &&
            [-7, -1, 1, 7].map((d) => (
              <button
                key={d}
                type="button"
                data-testid={`notes-multi-shift-${d}`}
                disabled={effectiveSelItemIds.length === 0}
                onClick={() => a.onShiftItemsDates!(effectiveSelItemIds, d)}
                title={`Desplazar selección ${d > 0 ? '+' : ''}${d}d`}
                className={`${btn} font-mono`}
              >
                {d > 0 ? '+' : ''}
                {d}d
              </button>
            ))}
          {a.onSetItemsHidden && (
            <button
              type="button"
              data-testid="notes-multi-toggle-hidden"
              disabled={effectiveSelItemIds.length === 0}
              onClick={() => a.onSetItemsHidden!(effectiveSelItemIds, !selectedItemsAllHidden)}
              className={btn}
              title={selectedItemsAllHidden ? 'Mostrar tareas' : 'Ocultar tareas'}
            >
              {selectedItemsAllHidden ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
            </button>
          )}
          {a.onSetProjectsLocked && selProjectIds.size > 0 && (
            <button
              type="button"
              data-testid="notes-multi-toggle-lock"
              onClick={() =>
                a.onSetProjectsLocked!(Array.from(selProjectIds), !selectedProjectsAllLocked)
              }
              className={btn}
              title={selectedProjectsAllLocked ? 'Desbloquear proyectos' : 'Bloquear proyectos'}
            >
              {selectedProjectsAllLocked ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
            </button>
          )}
          {a.onChangeSelectionColor && (
            <button
              type="button"
              data-testid="notes-multi-color-btn"
              onClick={() => setMultiColorOpen((v) => !v)}
              className={btn}
              title="Color"
            >
              <Palette className="w-3 h-3" />
            </button>
          )}
          {a.onDuplicateItems && (
            <button
              type="button"
              data-testid="notes-multi-duplicate"
              disabled={effectiveSelItemIds.length === 0}
              onClick={() => {
                a.onDuplicateItems!(effectiveSelItemIds);
                clearHierarchySelection();
              }}
              className={btn}
              title="Duplicar"
            >
              <Copy className="w-3 h-3" />
            </button>
          )}
          {a.onDeleteSelection && (
            <button
              type="button"
              data-testid="notes-multi-delete"
              onClick={() => {
                a.onDeleteSelection!(Array.from(selProjectIds), Array.from(selItemIds));
                clearHierarchySelection();
              }}
              className={`${btn} text-rose-600 dark:text-rose-400`}
              title="Eliminar selección"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
        {multiColorOpen && a.onChangeSelectionColor && (
          <div className="flex flex-wrap gap-1.5 pt-0.5" data-testid="notes-multi-color-palette">
            {PROJECT_COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                title={c.value}
                onClick={() => {
                  a.onChangeSelectionColor!(Array.from(selProjectIds), Array.from(selItemIds), c.value);
                  setMultiColorOpen(false);
                }}
                className={`w-4 h-4 rounded-full ${c.bg} cursor-pointer hover:scale-110 transition`}
              />
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderQuickAddButton = (testId: string, title: string, onClick: () => void) => (
    <button
      type="button"
      data-testid={testId}
      title={title}
      aria-label={title}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      onDoubleClick={(e) => e.stopPropagation()}
      className="shrink-0 w-5 h-5 rounded-[4px] inline-flex items-center justify-center opacity-0 group-hover:opacity-100 group-hover/release:opacity-100 focus:opacity-100 bg-black/10 dark:bg-white/15 hover:bg-indigo-600 hover:text-white transition cursor-pointer"
    >
      <Plus className="w-3 h-3" />
    </button>
  );

  const renderRowCheckbox = (kind: 'project' | 'task', id: string) => {
    if (!multiSelectEnabled) return null;
    const checked = (kind === 'project' ? selProjectIds : selItemIds).has(id);
    return (
      <input
        type="checkbox"
        data-testid={`notes-multi-select-${kind}-${id}`}
        aria-label="Seleccionar fila"
        checked={checked}
        onChange={() => {}}
        onClick={(e) => {
          e.stopPropagation();
          toggleHierarchySelect(kind, id, e.shiftKey);
        }}
        onDoubleClick={(e) => e.stopPropagation()}
        className={`shrink-0 w-3 h-3 cursor-pointer accent-indigo-600 ${
          checked || hasHierarchySelection ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
        }`}
      />
    );
  };

  const renderHierarchyName = (
    kind: 'project' | 'task',
    id: string,
    label: string,
    locked?: boolean
  ) => {
    if (renamingEntity?.kind === kind && renamingEntity.id === id) {
      return (
        <input
          autoFocus
          data-testid={`notes-hierarchy-rename-input-${id}`}
          defaultValue={label}
          onFocus={(e) => e.currentTarget.select()}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') commitRename(kind, id, e.currentTarget.value);
            else if (e.key === 'Escape') cancelRename();
          }}
          onBlur={(e) => commitRename(kind, id, e.currentTarget.value)}
          className="flex-1 min-w-0 px-1 py-0.5 rounded-[3px] border border-indigo-500 bg-white dark:bg-zinc-900 text-inherit font-normal outline-none"
        />
      );
    }
    return (
      <span
        data-testid={`notes-hierarchy-name-${id}`}
        onDoubleClick={(e) => {
          if (!hierarchyActions?.onRenameProject && !hierarchyActions?.onRenameItem) return;
          e.stopPropagation();
          startRename(kind, id, locked, label);
        }}
        className={`flex-1 min-w-0 ${
          isMultiline ? 'whitespace-normal break-words leading-tight line-clamp-2' : 'truncate'
        }`}
      >
        {label}
      </span>
    );
  };

  const withSelectionClick = (
    e: React.MouseEvent,
    kind: 'project' | 'task',
    id: string,
    fallback: () => void
  ) => {
    if (multiSelectEnabled && (e.metaKey || e.ctrlKey || e.shiftKey)) {
      e.preventDefault();
      toggleHierarchySelect(kind, id, e.shiftKey);
      return;
    }
    fallback();
  };

  const isPlanningHierarchyActive = Boolean(
    planHierarchy &&
      organizationMode === 'hierarchy' &&
      !showingFlatList &&
      activeCategorySet.has('planning') &&
      !collapsiblePlanningSection
  );

  return (
    <div className="relative flex h-full shrink-0">
      <aside
        ref={notesSidebarRef}
        data-testid="notes-sidebar"
        style={{ width: `${width}px` }}
        className={`h-full shrink-0 ${WORKSPACE_SHELL_TOKENS.splitDividerRight} ${WORKSPACE_SHELL_TOKENS.leftSidebarBg} ${WORKSPACE_SHELL_TOKENS.leftSidebarText} flex flex-col select-none`}
      >
        {/* Top Notion Header Bar: kept fixed & identical whether Planif. is active or not */}
        {!isSyncedWithTimeline && (
        <div className="min-h-[42px] h-[42px] px-3 flex items-center justify-between gap-1 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              data-testid="notes-sidebar-collapse-btn"
              onClick={onCollapseSidebar}
              className={WORKSPACE_SHELL_TOKENS.collapseBtnEnabled}
              title="Ocultar barra lateral (⌘\\)"
            >
              <PanelLeft className="w-[17px] h-[17px]" />
            </button>
            <span className={WORKSPACE_SHELL_TOKENS.sidebarTitle}>
              Notas
            </span>
          </div>

          <div className="relative flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              data-testid="notes-create-btn"
              onClick={() =>
                onCreateNote(undefined, {
                  folder: selectedFolder !== 'all' ? selectedFolder : 'General',
                })
              }
              className={WORKSPACE_SHELL_TOKENS.collapseBtnEnabled}
              title="Nueva página"
            >
              <SquarePen className="w-[16px] h-[16px]" />
            </button>
          </div>
        </div>
        )}

        {/* Unified SearchFilterBar (identical BooleanSearchInput, #tag autocomplete, multi-tag chips & Gmail-style popover as Planificación) */}
        <div className="px-2.5 pb-2 shrink-0 space-y-1.5">
          <SearchFilterBar
            testIdPrefix="notes"
            searchInputVariant="sidebar"
            inputRef={searchInputRef}
            searchInputTestId={universalSearch ? 'universal-search-input' : 'notes-search-input'}
            searchQuery={searchQuery}
            onChangeSearchQuery={onChangeSearchQuery}
            tagSuggestions={notesTagSuggestions}
            selectedTags={selectedNotesTags}
            onChangeSelectedTags={setSelectedNotesTags}
            tagMatchMode={notesTagMatchMode}
            onChangeTagMatchMode={setNotesTagMatchMode}
            searchFields={DEFAULT_GANTT_SEARCH_FIELDS}
            onChangeSearchFields={() => {}}
            selectedType={filterType as UnifiedRowTypeFilter}
            onChangeSelectedType={(next) =>
              setFilterType(next as NotesStructuredFilters['type'])
            }
            selectedPlatform={filterPlatform}
            onChangeSelectedPlatform={(next) =>
              setFilterPlatform(next as NotesStructuredFilters['platform'])
            }
            selectedAlert={filterAlert}
            onChangeSelectedAlert={(next) =>
              setFilterAlert(next as NotesStructuredFilters['alertLevel'])
            }
            releases={planHierarchy?.releases || []}
            selectedRelease={filterRelease}
            onChangeSelectedRelease={setFilterRelease}
            teams={availableTeams}
            selectedTeam={filterTeam}
            onChangeSelectedTeam={setFilterTeam}
            showSubtasksOnFilter={true}
            onChangeShowSubtasksOnFilter={() => {}}
            showSubtasksToggle={false}
            showParentsToggle={false}
            enableBuiltInSavedFilters
            initialShowAdvancedPanel={initialShowAdvancedFilters}
            searchPlaceholder={
              universalSearch
                ? 'Buscar… "exacta", AND, OR, -excluir'
                : 'Buscar en notas...'
            }
            shortcutHint={universalSearch ? '⌘⇧F' : '⌘K'}
            shortcutTitle={
              universalSearch
                ? 'Enfocar búsqueda universal (⌘⇧F o ⌘K)'
                : 'Enfocar búsqueda (⌘K)'
            }
            parsedQuery={universalSearch?.parsed}
            onClearFilters={() => {
              onChangeSearchQuery('');
              setSelectedNotesTags([]);
              setNotesTagMatchMode('and');
              clearStructuredFilters();
            }}
          />

          {/* Active summary count (avoid duplicating AND/OR badges already rendered inside BooleanSearchInput) */}
          {(showingFlatList || trimmedQuery.length > 0) && universalSearch && (() => {
            const visibleOccurrences = filteredUniversalResults.reduce(
              (sum, r) => sum + r.matchCount,
              0
            );
            return (
              <div className="flex items-center justify-between gap-1 px-0.5 text-[10px] text-[#787774] dark:text-[#969590]">
                <span className="truncate">
                  {!trimmedQuery ? '↑↓ navegar · Enter editar · F3 coinc.' : ''}
                </span>
                <span
                  data-testid="universal-search-summary-count"
                  className="font-mono shrink-0"
                >
                  {filteredUniversalResults.length}{' '}
                  {filteredUniversalResults.length === 1 ? 'elem.' : 'elems.'}
                  {trimmedQuery && visibleOccurrences > 0
                    ? ` · ${visibleOccurrences} coinc.`
                    : ''}
                </span>
              </div>
            );
          })()}
        </div>

        {/* 2-Mode Organization Toggle: Jerarquía (Árbol) vs Lista (Plana NV) */}
        {!hideTopModeControls && (planHierarchy || universalSearch) && onChangeOrganizationMode && (
          <div data-testid="notes-org-mode-toggle" className="px-2.5 pb-2 shrink-0">
            <div className="grid grid-cols-2 p-0.5 rounded-[7px] bg-black/[0.045] dark:bg-[#262625] border border-black/[0.04] dark:border-white/[0.05] text-[11px]">
              <button
                type="button"
                data-testid="notes-org-mode-hierarchy"
                onClick={() => onChangeOrganizationMode('hierarchy')}
                className={`flex items-center justify-center gap-1 py-1 px-2 rounded-[5px] transition cursor-pointer ${
                  !showingFlatList && organizationMode === 'hierarchy'
                    ? 'bg-white dark:bg-[#343432] text-[#191918] dark:text-[#F2F2EF] font-semibold shadow-2xs'
                    : 'text-[#6B6B66] dark:text-[#989792] hover:text-[#191918] dark:hover:text-[#ECECE9]'
                }`}
                title="Vista en árbol: Release → Proyecto → Tarea y Notas libres con subpáginas"
              >
                <GitBranch className="w-3 h-3 shrink-0" />
                <span>Jerarquía</span>
              </button>
              <button
                type="button"
                data-testid="notes-org-mode-list"
                onClick={() => onChangeOrganizationMode('list')}
                className={`flex items-center justify-center gap-1 py-1 px-2 rounded-[5px] transition cursor-pointer ${
                  showingFlatList || organizationMode === 'list'
                    ? 'bg-white dark:bg-[#343432] text-[#191918] dark:text-[#F2F2EF] font-semibold shadow-2xs'
                    : 'text-[#6B6B66] dark:text-[#989792] hover:text-[#191918] dark:hover:text-[#ECECE9]'
                }`}
                title="Vista en lista plana tipo Notational Velocity (Todos, Planificación, Notas y Calendario)"
              >
                <List className="w-3 h-3 shrink-0" />
                <span>Lista</span>
              </button>
            </div>
          </div>
        )}

        {/* Independent Category Toggle Pills (Todos + Planif. / Notas / Calend.) visible in BOTH Jerarquía and Lista */}
        {!hideTopModeControls && universalSearch && (
          <div
            data-testid="universal-search-category-pills"
            className="px-2.5 pb-2 grid grid-cols-4 gap-1 shrink-0"
          >
            {(() => {
              const allEnabled = ALL_UNIVERSAL_SEARCH_CATEGORIES.every((c) =>
                activeCategorySet.has(c)
              );
              const handleToggle = (catId: UniversalSearchCategory) => {
                if (universalSearch.onToggleCategory) {
                  universalSearch.onToggleCategory(catId);
                } else {
                  universalSearch.onChangeCategory(catId);
                }
              };
              return (
                [
                  { id: 'all', label: 'Todos' },
                  { id: 'planning', label: 'Planif.' },
                  { id: 'notes', label: 'Notas' },
                  { id: 'calendar', label: 'Calend.' },
                ] as Array<{ id: UniversalSearchCategory; label: string }>
              ).map((cat) => {
                const active = cat.id === 'all' ? allEnabled : activeCategorySet.has(cat.id);
                const count = universalSearch.countsByCategory[cat.id];
                return (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={active}
                    data-testid={`universal-search-cat-${cat.id}`}
                    onClick={() => handleToggle(cat.id)}
                    title={
                      cat.id === 'all'
                        ? allEnabled
                          ? 'Desactivar todas las categorías'
                          : 'Activar todas las categorías'
                        : `Activar o desactivar ${cat.label} independientemente`
                    }
                    className={`px-1.5 py-1 rounded-[5px] text-[10.5px] font-medium flex items-center justify-center gap-1 transition cursor-pointer ${
                      active
                        ? 'bg-[#191918] dark:bg-[#ECECE9] text-white dark:text-[#191918] font-semibold'
                        : 'bg-black/[0.045] dark:bg-white/[0.05] text-[#55544E] dark:text-[#A5A4A0] hover:bg-black/[0.08] dark:hover:bg-white/[0.09]'
                    }`}
                  >
                    <span className="truncate">{cat.label}</span>
                    <span className="font-mono text-[9.5px] opacity-75">{count}</span>
                  </button>
                );
              });
            })()}
          </div>
        )}

        {/* Mode-specific content: Flat List in Lista vs Tree in Jerarquía */}
        {showingFlatList && universalSearch ? (
          <div
            data-testid="universal-search-left-pane"
            className="flex-1 min-h-0 flex flex-col"
          >
            {/* Flat Notational Velocity Results List */}
            <div
              ref={flatListRef}
              data-testid="universal-search-results-list"
              className="flex-1 overflow-y-auto px-2 pb-3 space-y-1"
            >
              {filteredUniversalResults.length === 0 ? (
                noCategoriesActive ? (
                  <div
                    data-testid="universal-search-empty-categories"
                    className="px-3 py-8 text-center space-y-2.5"
                  >
                    <p className="text-xs font-medium text-[#6B6B66] dark:text-zinc-400">
                      Ninguna categoría activa
                    </p>
                    <p className="text-[11px] text-[#8A8A84] dark:text-zinc-500">
                      Activa Planif., Notas, Calend. o pulsa Todos para ver elementos.
                    </p>
                    <button
                      type="button"
                      data-testid="universal-search-reactivate-all-btn"
                      onClick={() =>
                        universalSearch.onToggleCategory
                          ? universalSearch.onToggleCategory('all')
                          : universalSearch.onChangeCategory('all')
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[5px] bg-[#191918] dark:bg-[#ECECE9] text-white dark:text-[#191918] text-[11px] font-medium cursor-pointer transition hover:opacity-90"
                    >
                      <span>Activar todas</span>
                    </button>
                  </div>
                ) : (
                  <div className="px-3 py-8 text-center space-y-3">
                    <p className="text-xs text-[#6B6B66] dark:text-zinc-400">
                      {trimmedQuery ? (
                        <>
                          Sin resultados para{' '}
                          <strong className="text-[#191918] dark:text-zinc-100">
                            &ldquo;{trimmedQuery}&rdquo;
                          </strong>
                        </>
                      ) : (
                        'Sin resultados'
                      )}
                    </p>
                    {trimmedQuery && (
                      <button
                        type="button"
                        data-testid="universal-search-create-note-btn"
                        onClick={() =>
                          universalSearch.onCreateNoteFromQuery(
                            trimmedQuery.replace(/^"+|"+$/g, '')
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer transition shadow-xs"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Crear nota &ldquo;{trimmedQuery.slice(0, 28)}&rdquo;</span>
                      </button>
                    )}
                  </div>
                )
              ) : (
                filteredUniversalResults.map((res) => {
                  const { doc } = res;
                  const isSelected =
                    universalSearch.selectedDocId === doc.id ||
                    (!universalSearch.selectedDocId &&
                      Boolean(doc.linkedNoteId && activeNote?.id === doc.linkedNoteId));
                  return (
                    <React.Fragment key={doc.id}>
                      {renderOccurrenceCard({
                        res,
                        isSelected,
                        positiveTerms: universalSearch.parsed.positiveTerms,
                        onClick: () => universalSearch.onSelectResult(doc.id),
                      })}
                    </React.Fragment>
                  );
                })
              )}
            </div>
          </div>
        ) : (
          <>
        {/* Direct Always-Visible Prioritized Multi-Select Tags Strip (writes #tags directly into searchQuery) */}
        {!isSyncedWithTimeline && !isPlanningHierarchyActive && (() => {
          const activeChipTags = new Set(
            selectedNotesTags.map((t) => t.trim().replace(/^#+/, '').toLowerCase())
          );
          const activeSearchTags = new Set([
            ...Array.from(queryHashtagKeys),
            ...activeChipTags,
          ]);
          const toggleTagInSearch = (tag: string) => {
            const lower = tag.toLowerCase();
            const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const re = new RegExp(`(^|\\s)#${escaped}(?=\\s|$)`, 'gi');
            if (activeChipTags.has(lower)) {
              setSelectedNotesTags((prev) =>
                prev.filter((t) => t.trim().replace(/^#+/, '').toLowerCase() !== lower)
              );
            } else if (re.test(searchQuery)) {
              const cleaned = searchQuery
                .replace(re, ' ')
                .replace(/\s{2,}/g, ' ')
                .trim();
              onChangeSearchQuery(cleaned);
            } else {
              // Single source of truth: toggle tag chip in selectedNotesTags
              setSelectedNotesTags((prev) => [...prev, tag]);
            }
            if (selectedFolder !== 'all') onChangeSelectedFolder('all');
          };
          const clearAllSearchTags = () => {
            setSelectedNotesTags([]);
            const cleaned = searchQuery
              .replace(/(^|\s)#[^\s#]+/g, ' ')
              .replace(/\s{2,}/g, ' ')
              .trim();
            onChangeSearchQuery(cleaned);
            if (selectedFolder !== 'all') onChangeSelectedFolder('all');
          };

          const tagCounts = new Map<string, number>();
          for (const tag of foldersList) {
            let count = 0;
            for (const n of notes) {
              if (noteMatchesTag(n, tag)) count += 1;
            }
            tagCounts.set(tag, count);
          }
          const sortedTags = [...foldersList].sort((a, b) => {
            const aActive = activeSearchTags.has(a.toLowerCase()) ? 1 : 0;
            const bActive = activeSearchTags.has(b.toLowerCase()) ? 1 : 0;
            if (aActive !== bActive) return bActive - aActive;
            const diff = (tagCounts.get(b) ?? 0) - (tagCounts.get(a) ?? 0);
            if (diff !== 0) return diff;
            return a.localeCompare(b, 'es');
          });
          const MAX_VISIBLE_TAGS = 6;
          const visibleTags = showAllTags ? sortedTags : sortedTags.slice(0, MAX_VISIBLE_TAGS);
          const hiddenCount = Math.max(0, sortedTags.length - visibleTags.length);

          return (
          <div
            data-testid="notes-tags-strip"
            className="px-2.5 pb-2 flex items-center gap-1 flex-wrap shrink-0"
          >
            <button
              type="button"
              onClick={clearAllSearchTags}
              title="Mostrar notas con cualquier tag"
              className={`px-2 py-0.5 rounded-[5px] text-[11px] font-medium transition cursor-pointer ${
                activeSearchTags.size === 0 && selectedFolder === 'all'
                  ? 'bg-[#191918] dark:bg-[#ECECE9] text-white dark:text-[#191918]'
                  : 'text-[#6B6B66] dark:text-[#989792] hover:bg-black/[0.05] dark:hover:bg-white/[0.06]'
              }`}
            >
              Todos
            </button>
            {visibleTags.map((tag) => {
              const isRenamingThis = renamingFolder === tag;
              const isSelected =
                activeSearchTags.has(tag.toLowerCase()) ||
                selectedFolder.toLowerCase() === tag.toLowerCase();
              const canEdit = Boolean(onRenameFolder || onDeleteFolder);
              const count = tagCounts.get(tag) ?? 0;

              if (isRenamingThis) {
                return (
                  <input
                    key={tag}
                    type="text"
                    autoFocus
                    data-testid={`notes-tag-rename-input-${tag}`}
                    value={renameFolderDraft}
                    onChange={(e) => setRenameFolderDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (renameFolderDraft.trim()) {
                          onRenameFolder?.(tag, renameFolderDraft);
                        }
                        setRenamingFolder(null);
                      } else if (e.key === 'Escape') {
                        setRenamingFolder(null);
                      }
                    }}
                    onBlur={() => {
                      if (renameFolderDraft.trim() && renameFolderDraft.trim() !== tag) {
                        onRenameFolder?.(tag, renameFolderDraft);
                      }
                      setRenamingFolder(null);
                    }}
                    className="w-24 px-1.5 py-0.5 rounded-[5px] text-[11px] font-mono bg-white dark:bg-zinc-900 border border-indigo-400 text-[#191918] dark:text-zinc-100 focus:outline-none"
                  />
                );
              }

              return (
                <div
                  key={tag}
                  className={`group/tag inline-flex items-center rounded-[5px] transition ${
                    isSelected
                      ? 'bg-violet-600 text-white'
                      : 'text-[#6B6B66] dark:text-[#989792] hover:bg-black/[0.05] dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <button
                    type="button"
                    data-testid={`notes-tag-chip-${tag}`}
                    aria-pressed={isSelected}
                    onClick={() => toggleTagInSearch(tag)}
                    title={
                      isSelected
                        ? `Quitar #${tag} de la búsqueda`
                        : `Añadir #${tag} a la búsqueda (${count} ${count === 1 ? 'nota' : 'notas'})`
                    }
                    className="px-2 py-0.5 text-[11px] font-mono font-medium cursor-pointer inline-flex items-center gap-1"
                  >
                    <span>#{tag}</span>
                    {count > 0 && (
                      <span className="text-[9.5px] opacity-65">{count}</span>
                    )}
                  </button>
                  {canEdit && (
                    <span className="hidden group-hover/tag:inline-flex items-center pr-1 gap-0.5">
                      {onRenameFolder && (
                        <button
                          type="button"
                          data-testid={`notes-tag-edit-btn-${tag}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setRenamingFolder(tag);
                            setRenameFolderDraft(tag);
                          }}
                          title={`Renombrar tag #${tag}`}
                          className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/15 cursor-pointer"
                        >
                          <Pencil className="w-2.5 h-2.5" />
                        </button>
                      )}
                      {onDeleteFolder && (
                        <button
                          type="button"
                          data-testid={`notes-tag-delete-btn-${tag}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteFolder(tag);
                          }}
                          title={`Eliminar tag #${tag}`}
                          className="p-0.5 rounded hover:bg-red-500/20 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </span>
                  )}
                </div>
              );
            })}
            {(hiddenCount > 0 || showAllTags) && sortedTags.length > MAX_VISIBLE_TAGS && (
              <button
                type="button"
                data-testid="notes-tags-show-all-btn"
                onClick={() => setShowAllTags((v) => !v)}
                title={showAllTags ? 'Mostrar solo los tags más usados' : 'Ver todos los tags'}
                className="px-1.5 py-0.5 rounded-[5px] text-[10.5px] font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition cursor-pointer"
              >
                {showAllTags ? 'Ver menos' : `+${hiddenCount} más`}
              </button>
            )}
            {onCreateFolder && (
              addingFolder ? (
                <input
                  type="text"
                  autoFocus
                  data-testid="notes-tag-create-input"
                  placeholder="Nuevo tag..."
                  value={newFolderDraft}
                  onChange={(e) => setNewFolderDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (newFolderDraft.trim()) {
                        onCreateFolder(newFolderDraft);
                      }
                      setNewFolderDraft('');
                      setAddingFolder(false);
                    } else if (e.key === 'Escape') {
                      setNewFolderDraft('');
                      setAddingFolder(false);
                    }
                  }}
                  onBlur={() => {
                    if (newFolderDraft.trim()) {
                      onCreateFolder(newFolderDraft);
                    }
                    setNewFolderDraft('');
                    setAddingFolder(false);
                  }}
                  className="w-28 px-1.5 py-0.5 rounded-[5px] text-[11px] font-mono bg-white dark:bg-zinc-900 border border-indigo-400 text-[#191918] dark:text-zinc-100 focus:outline-none"
                />
              ) : (
                <button
                  type="button"
                  data-testid="notes-tag-add-btn"
                  onClick={() => {
                    setAddingFolder(true);
                    setNewFolderDraft('');
                  }}
                  title="Crear nuevo tag"
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[5px] text-[11px] font-medium text-[#8A8A84] hover:text-[#191918] dark:hover:text-zinc-100 hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Nuevo</span>
                </button>
              )
            )}
          </div>
          );
        })()}

        {/* Compact ELEMENTO header strip matching GanttWorkspace WBS header when Planif. hierarchy is active */}
        {isPlanningHierarchyActive && !isSyncedWithTimeline && (
          <div
            data-testid="notes-hierarchy-elemento-header"
            className="h-8 px-3 border-b border-[#0C0C09]/80 dark:border-zinc-700 bg-[#F4F4F1] dark:bg-zinc-900 flex items-center justify-between gap-2 shrink-0"
          >
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#0C0C09] dark:text-zinc-200">
              ELEMENTO
            </span>
            <div className="flex items-center gap-1">
              {!hideTopModeControls && (
                <>
                  <div
                    className="inline-flex items-center rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white/80 dark:bg-zinc-900 p-0.5 text-[9.5px] font-mono"
                    title="Estilo visual de la jerarquía"
                  >
                    <button
                      type="button"
                      data-testid="notes-hierarchy-style-plan"
                      onClick={() => setHierarchyStyle('plan')}
                      title="Estilo Plan (con tarjetas y acentos)"
                      className={`px-1.5 py-0.5 rounded-[3px] transition cursor-pointer ${
                        hierarchyStyle === 'plan'
                          ? 'bg-[#0C0C09] text-white dark:bg-zinc-100 dark:text-[#0C0C09] font-bold'
                          : 'text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-100'
                      }`}
                    >
                      Plan
                    </button>
                    <button
                      type="button"
                      data-testid="notes-hierarchy-style-compact"
                      onClick={() => setHierarchyStyle('compact')}
                      title="Estilo Compacto"
                      className={`px-1.5 py-0.5 rounded-[3px] transition cursor-pointer ${
                        hierarchyStyle === 'compact'
                          ? 'bg-[#0C0C09] text-white dark:bg-zinc-100 dark:text-[#0C0C09] font-bold'
                          : 'text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-100'
                      }`}
                    >
                      Compacto
                    </button>
                  </div>
                  <div
                    className="inline-flex items-center rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white/80 dark:bg-zinc-900 p-0.5 text-[9.5px] font-mono"
                    title="Tamaño de los elementos en la jerarquía"
                  >
                    {(['sm', 'md', 'lg'] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        data-testid={`notes-hierarchy-size-${sz}`}
                        onClick={() => setHierarchySize(sz)}
                        title={`Tamaño ${sz === 'sm' ? 'pequeño (S)' : sz === 'md' ? 'mediano (M)' : 'grande (L)'}`}
                        className={`px-1.5 py-0.5 rounded-[3px] uppercase transition cursor-pointer ${
                          hierarchySize === sz
                            ? 'bg-indigo-600 text-white font-bold'
                            : 'text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-100'
                        }`}
                      >
                        {sz === 'sm' ? 'S' : sz === 'md' ? 'M' : 'L'}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {renderDisplayToggles()}
            </div>
          </div>
        )}

        {/* Fixed non-scrolling Cronograma style/size bar when locked 1:1 with Gantt timeline */}
        {isSyncedWithTimeline && (
          <div className="px-2.5 py-1 border-y border-[#E2E2DC] dark:border-zinc-800 bg-[#F4F4F1]/70 dark:bg-zinc-900/60 flex items-center justify-between gap-1.5 shrink-0">
            <span className="text-[11px] font-medium text-[#8A8A84] dark:text-[#7D7C78]">
              Cronograma
            </span>
            <div className="flex items-center gap-1">
              {!hideTopModeControls && (
                <>
                  <div
                    className="inline-flex items-center rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white/80 dark:bg-zinc-900 p-0.5 text-[9.5px] font-mono"
                    title="Estilo visual de la jerarquía"
                  >
                    <button
                      type="button"
                      data-testid="notes-hierarchy-style-plan"
                      onClick={() => setHierarchyStyle('plan')}
                      title="Estilo Plan (con tarjetas y acentos)"
                      className={`px-1.5 py-0.5 rounded-[3px] transition cursor-pointer ${
                        hierarchyStyle === 'plan'
                          ? 'bg-[#0C0C09] text-white dark:bg-zinc-100 dark:text-[#0C0C09] font-bold'
                          : 'text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-100'
                      }`}
                    >
                      Plan
                    </button>
                    <button
                      type="button"
                      data-testid="notes-hierarchy-style-compact"
                      onClick={() => setHierarchyStyle('compact')}
                      title="Estilo Compacto"
                      className={`px-1.5 py-0.5 rounded-[3px] transition cursor-pointer ${
                        hierarchyStyle === 'compact'
                          ? 'bg-[#0C0C09] text-white dark:bg-zinc-100 dark:text-[#0C0C09] font-bold'
                          : 'text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-100'
                      }`}
                    >
                      Compacto
                    </button>
                  </div>
                  <div
                    className="inline-flex items-center rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white/80 dark:bg-zinc-900 p-0.5 text-[9.5px] font-mono"
                    title="Tamaño de los elementos en la jerarquía"
                  >
                    {(['sm', 'md', 'lg'] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        data-testid={`notes-hierarchy-size-${sz}`}
                        onClick={() => setHierarchySize(sz)}
                        title={`Tamaño ${sz === 'sm' ? 'pequeño (S)' : sz === 'md' ? 'mediano (M)' : 'grande (L)'}`}
                        className={`px-1.5 py-0.5 rounded-[3px] uppercase transition cursor-pointer ${
                          hierarchySize === sz
                            ? 'bg-indigo-600 text-white font-bold'
                            : 'text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-100'
                        }`}
                      >
                        {sz === 'sm' ? 'S' : sz === 'md' ? 'M' : 'L'}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {renderDisplayToggles()}
            </div>
          </div>
        )}

        {/* Scrollable Hierarchical Workspace Tree */}
        <div
          ref={hierarchyScrollRef}
          tabIndex={0}
          aria-label="Árbol de jerarquía de notas y planificación"
          data-testid="notes-hierarchy-scroll-container"
          data-synced-with-timeline={isSyncedWithTimeline ? 'true' : undefined}
          onKeyDown={(e) => {
            if (
              e.key !== 'ArrowDown' &&
              e.key !== 'ArrowUp' &&
              e.key !== 'ArrowRight' &&
              e.key !== 'ArrowLeft'
            ) {
              return;
            }
            const target = e.target as HTMLElement | null;
            if (
              target &&
              (target.tagName === 'INPUT' ||
                target.tagName === 'TEXTAREA' ||
                target.tagName === 'SELECT' ||
                target.isContentEditable)
            ) {
              return;
            }
            const container = e.currentTarget;
            if (e.shiftKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
              e.preventDefault();
              const expandAll = e.key === 'ArrowRight';
              setFavoritesExpanded(expandAll);
              if (isFiltering) {
                setFilterSectionOverrides({ planning: expandAll, freeNotes: expandAll });
              } else {
                setPagesExpanded(expandAll);
                setPlanningSectionExpanded(expandAll);
              }
              return;
            }
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              const isExpand = e.key === 'ArrowRight';
              const activeEl = document.activeElement as HTMLElement | null;
              if (activeEl?.matches?.('button[aria-expanded]')) {
                const expanded = activeEl.getAttribute('aria-expanded') === 'true';
                if ((isExpand && !expanded) || (!isExpand && expanded)) {
                  e.preventDefault();
                  activeEl.click();
                  return;
                }
              }
            }
            const rows = Array.from(
              container.querySelectorAll<HTMLElement>(
                '[data-hierarchy-nav-row="true"], [data-testid^="note-list-item-"]'
              )
            ).filter((el) => el.offsetParent !== null);
            if (rows.length === 0) return;

            const activeIdx = rows.findIndex(
              (el) =>
                el === document.activeElement ||
                el.contains(document.activeElement) ||
                el.getAttribute('data-hierarchy-active') === 'true'
            );

            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const delta = e.key === 'ArrowDown' ? 1 : -1;
              const nextIdx =
                activeIdx === -1
                  ? delta > 0
                    ? 0
                    : rows.length - 1
                  : Math.max(0, Math.min(rows.length - 1, activeIdx + delta));
              const nextRow = rows[nextIdx];
              if (nextRow) {
                nextRow.scrollIntoView({ block: 'nearest' });
                nextRow.click();
              }
            } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              const isExpand = e.key === 'ArrowRight';
              const curRow = activeIdx >= 0 ? rows[activeIdx] : rows[0];
              if (!curRow) return;
              const toggleBtn = curRow.querySelector<HTMLButtonElement>(
                isExpand
                  ? 'button[aria-label*="Expandir"], button[title*="Expandir"], button[aria-expanded="false"]'
                  : 'button[aria-label*="Contraer"], button[aria-label*="Colapsar"], button[title*="Colapsar"], button[aria-expanded="true"]'
              );
              if (toggleBtn) {
                e.preventDefault();
                toggleBtn.click();
              }
            }
          }}
          style={
            isSyncedWithTimeline && syncedTopSpacerPx > 0
              ? { paddingTop: `${syncedTopSpacerPx}px` }
              : undefined
          }
          className={`flex-1 overflow-y-auto ${
            isSyncedWithTimeline || isPlanningHierarchyActive
              ? 'px-0 pb-0 space-y-0'
              : 'px-2 pb-3 space-y-3'
          }`}
        >
          {noteTree.length === 0 && matchedCalendarResults.length === 0 ? (
            <div className="px-3 py-8 text-center text-[12.5px] text-[#8A8A84] dark:text-[#7D7C78] space-y-2.5">
              <p>
                Sin resultados
                {trimmedQuery ? (
                  <>
                    {' '}
                    para{' '}
                    <strong className="text-[#191918] dark:text-zinc-100">
                      &ldquo;{trimmedQuery}&rdquo;
                    </strong>
                  </>
                ) : null}
              </p>
              {trimmedQuery && universalSearch && (
                <button
                  type="button"
                  data-testid="universal-search-create-note-btn"
                  onClick={() =>
                    universalSearch.onCreateNoteFromQuery(trimmedQuery.replace(/^"+|"+$/g, ''))
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer transition shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Crear nota &ldquo;{trimmedQuery.slice(0, 28)}&rdquo;</span>
                </button>
              )}
              {isFiltering && (
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      onChangeSearchQuery('');
                      onChangeSelectedFolder('all');
                      setQuickTab('all');
                    }}
                    className="text-[12px] font-medium text-[#191918] dark:text-[#ECECE9] hover:underline cursor-pointer"
                  >
                    Limpiar filtros
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Pinned / Favorites section (only shown when Planif. is NOT selected) */}
              {!isSyncedWithTimeline && !isPlanningHierarchyActive && !isFiltering && pinnedShortcuts.length > 0 && (
                <div className="space-y-0.5">
                  <button
                    type="button"
                    data-testid="notes-pinned-section-toggle"
                    data-notes-nav-item="true"
                    data-notes-nav-section="true"
                    aria-expanded={favoritesExpanded}
                    onClick={() => setFavoritesExpanded((v) => !v)}
                    title={favoritesExpanded ? 'Contraer notas fijadas' : 'Desplegar notas fijadas'}
                    className="w-full px-1.5 py-1 rounded-[5px] flex items-center justify-between text-[11px] font-medium text-[#8A8A84] dark:text-[#7D7C78] hover:text-[#37352F] dark:hover:text-[#C8C8C3] hover:bg-black/[0.03] dark:hover:bg-white/[0.03] transition cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1">
                      <ChevronRight
                        className={`w-3 h-3 shrink-0 transition-transform duration-150 ${
                          favoritesExpanded ? 'rotate-90' : ''
                        }`}
                      />
                      <span>Fijadas</span>
                    </span>
                    <span className="text-[10px] opacity-70">{pinnedShortcuts.length}</span>
                  </button>
                  {favoritesExpanded && (
                    <div className="space-y-0.5">
                      {pinnedShortcuts.map((note) => {
                        const isActive = activeNote?.id === note.id;
                        return (
                          <div
                            key={`fav-${note.id}`}
                            data-testid={`note-fav-item-${note.id}`}
                            data-notes-nav-item="true"
                            tabIndex={0}
                            onClick={() => onSelectNote(note.id)}
                            className={`group h-[30px] pl-2 pr-1 flex items-center gap-2 rounded-[6px] text-[13.5px] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/70 ${
                              isActive
                                ? 'bg-black/[0.065] dark:bg-[#2C2C2B] text-[#191918] dark:text-[#F2F2EF] font-medium'
                                : 'text-[#55544E] dark:text-[#A5A4A0] hover:bg-black/[0.04] dark:hover:bg-white/[0.055] hover:text-[#191918] dark:hover:text-[#ECECE9]'
                            }`}
                          >
                            {renderPageIcon(note.icon)}
                            <span className="flex-1 min-w-0 truncate">
                              {note.title.trim() || 'Sin título'}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onTogglePinNote(note.id);
                              }}
                              className="hidden group-hover:flex w-5 h-5 rounded-[4px] items-center justify-center text-[#8A8A84] hover:text-[#191918] dark:hover:text-white hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
                              title="Quitar de Fijadas"
                            >
                              <PinOff className="w-3 h-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Private / Hierarchical Pages section (acts as root dropzone for un-nesting) */}
              {organizationMode === 'hierarchy' && hierarchicalGroups ? (
                <div
                  data-testid="notes-hierarchy-tree"
                  data-hierarchy-style={hierarchyStyle}
                  data-hierarchy-size={hierarchySize}
                  className="space-y-2.5"
                >
                  {(() => {
                    const sizeCfg = HIERARCHY_SIZE_CONFIG[hierarchySize];
                    const isPlanStyle = hierarchyStyle === 'plan';

                    const toggleFilterKey = (key: string) => {
                      setFilterCollapsedHierarchyKeys((prev) => {
                        const next = new Set(prev);
                        if (next.has(key)) next.delete(key);
                        else next.add(key);
                        return next;
                      });
                    };

                    const handleToggleRel = (relEntityId: string) => {
                      if (isFiltering) {
                        toggleFilterKey(`rel:${relEntityId}`);
                        return;
                      }
                      if (hierarchyActions?.onToggleReleaseCollapse) {
                        hierarchyActions.onToggleReleaseCollapse(relEntityId);
                      } else {
                        toggleHierarchyKey(`rel:${relEntityId}`);
                      }
                    };

                    const handleToggleProj = (projEntityId: string) => {
                      if (isFiltering) {
                        toggleFilterKey(`proj:${projEntityId}`);
                        return;
                      }
                      if (hierarchyActions?.onToggleProjectCollapse) {
                        hierarchyActions.onToggleProjectCollapse(projEntityId);
                      } else {
                        toggleHierarchyKey(`proj:${projEntityId}`);
                      }
                    };

                    const renderProjectGroup = (
                      proj: HierarchicalProjectNoteGroup,
                      depth: number
                    ) => {
                      const projKey = `proj:${proj.entityId}`;
                      const isCollapsed = isFiltering
                        ? filterCollapsedHierarchyKeys.has(projKey)
                        : hierarchyActions?.onToggleProjectCollapse
                        ? Boolean(proj.collapsed)
                        : collapsedHierarchyKeys.has(projKey);
                      const isExpanded = !isCollapsed;
                      const isActive = Boolean(proj.note && activeNote?.id === proj.note.id);
                      const hasTasks = proj.tasks.length > 0;
                      const projColor = resolveTaskColorKey(proj.color);
                      const projAccent = getProjectAccent(projColor);
                      const projMatch =
                        isHierarchyBooleanSearch && proj.note
                          ? searchResultByNoteId.get(proj.note.id)
                          : undefined;
                      const isContextOnlyParent = isHierarchyBooleanSearch && !projMatch;
                      const isProjCardSelected = Boolean(
                        projMatch &&
                          universalSearch &&
                          (universalSearch.selectedDocId === projMatch.doc.id ||
                            (!universalSearch.selectedDocId && isActive))
                      );
                      const isProjDropTarget =
                        hierarchyDropTarget?.kind === 'project' &&
                        hierarchyDropTarget.entityId === proj.entityId;

                      return (
                        <div key={projKey} className="select-none">
                          {projMatch && universalSearch ? (
                            renderOccurrenceCard({
                              res: projMatch,
                              isSelected: isProjCardSelected,
                              positiveTerms: hierarchyPositiveTerms,
                              indentPx: depth * 12,
                              hasChildren: hasTasks,
                              isExpanded,
                              onToggleExpand: () => handleToggleProj(proj.entityId),
                              onClick: () => universalSearch.onSelectResult(projMatch.doc.id),
                            })
                          ) : (
                            <div
                              data-testid={
                                proj.note
                                  ? `note-list-item-${proj.note.id}`
                                  : `notes-hierarchy-project-${proj.entityId}`
                              }
                              data-notes-nav-item="true"
                              tabIndex={0}
                              data-entity-color={projColor}
                              draggable={
                                 Boolean(hierarchyActions?.onAssignProjectToRelease) &&
                                 !(renamingEntity?.kind === 'project' && renamingEntity.id === proj.entityId)
                               }
                               data-multi-selected={selProjectIds.has(proj.entityId) ? 'true' : undefined}
                               onDragStart={(e) => {
                                 e.stopPropagation();
                                 setDraggingHierarchyItem({
                                   kind: 'project',
                                  entityId: proj.entityId,
                                });
                                e.dataTransfer.effectAllowed = 'move';
                              }}
                              onDragEnd={() => {
                                setDraggingHierarchyItem(null);
                                setHierarchyDropTarget(null);
                              }}
                              onDragOver={(e) => {
                                if (draggingHierarchyItem?.kind === 'task') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setHierarchyDropTarget({
                                    kind: 'project',
                                    entityId: proj.entityId,
                                  });
                                }
                              }}
                              onDragLeave={() => {
                                setHierarchyDropTarget((prev) =>
                                  prev?.kind === 'project' && prev.entityId === proj.entityId
                                    ? null
                                    : prev
                                );
                              }}
                              onDrop={(e) => {
                                if (draggingHierarchyItem?.kind === 'task') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  hierarchyActions?.onMoveItem?.(
                                    draggingHierarchyItem.entityId,
                                    proj.entityId
                                  );
                                  setDraggingHierarchyItem(null);
                                  setHierarchyDropTarget(null);
                                }
                              }}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setHierarchyContextMenu({
                                  type: 'project',
                                  entityId: proj.entityId,
                                  label: proj.label,
                                  noteId: proj.note?.id,
                                  color: projColor,
                                  locked: proj.locked,
                                  isCollapsed,
                                   url: hierarchyProjectMeta.get(proj.entityId)?.url,
                                   x: e.clientX,
                                   y: e.clientY,
                                 });
                               }}
                               onClick={(e) =>
                                 withSelectionClick(e, 'project', proj.entityId, () => {
                                   if (proj.note) onSelectNote(proj.note.id);
                                   else handleToggleProj(proj.entityId);
                                 })
                               }
                               data-hierarchy-nav-row="true"
                               data-hierarchy-active={isActive ? 'true' : undefined}
                              style={
                                isPlanStyle
                                  ? {
                                      height: `${sizeCfg.rowHeightPx}px`,
                                      boxShadow: `inset 3px 0 0 rgba(${projAccent.rgb}, 0.9)`,
                                      backgroundColor: isActive
                                        ? `rgba(${projAccent.rgb}, 0.16)`
                                        : `rgba(${projAccent.rgb}, 0.08)`,
                                    }
                                  : {
                                      height: `${sizeCfg.rowHeightPx}px`,
                                      paddingLeft: `${6 + depth * 10}px`,
                                    }
                              }
                              className={`group ${sizeCfg.textCls} pr-2 flex items-center gap-2 transition-colors cursor-pointer ${
                                isPlanStyle
                                  ? `px-1 border-b border-[#0C0C09] dark:border-zinc-700 ${
                                      isActive
                                        ? 'ring-1 ring-inset ring-indigo-500 font-bold text-[#0C0C09] dark:text-white'
                                        : 'font-bold text-[#0C0C09] dark:text-zinc-100 hover:brightness-[0.97]'
                                    }`
                                  : `rounded-[6px] ${
                                      isActive
                                        ? 'bg-white dark:bg-[#2A2A28] border border-indigo-400 dark:border-indigo-600 text-[#191918] dark:text-[#F2F2EF] font-semibold shadow-xs'
                                        : isContextOnlyParent
                                        ? 'text-[#8A8A84] dark:text-[#7D7C78] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                                        : 'text-[#37352F] dark:text-[#E5E5E0] hover:bg-black/[0.04] dark:hover:bg-white/[0.055] font-medium'
                                    }`
                              } ${isProjDropTarget ? 'ring-2 ring-indigo-500' : ''} ${
                                 selProjectIds.has(proj.entityId) ? 'outline outline-1 -outline-offset-1 outline-indigo-500 bg-indigo-500/10' : ''
                               } ${!isPlanStyle && showRowSeparators ? 'border-b border-[#E2E2DC] dark:border-zinc-800' : ''}`}
                            >
                              {isPlanStyle ? (
                                (() => {
                                  const projMeta = hierarchyProjectMeta.get(proj.entityId);
                                  const tasksCount = proj.tasks.filter((t) => !t.isMilestone).length;
                                  const milestonesCount = proj.tasks.filter((t) => t.isMilestone).length;
                                  return (
                                <ProjectRowHeader
                                  showDragHandle={Boolean(
                                    hierarchyActions?.onAssignProjectToRelease
                                  )}
                                  showCollapseToggle={hasTasks}
                                  isCollapsed={isCollapsed}
                                  collapseTestId={`notes-hierarchy-project-toggle-${proj.entityId}`}
                                  collapseColorHex={projAccent.hex}
                                  onToggleCollapse={() => handleToggleProj(proj.entityId)}
                                  idBadge={{
                                    variant: 'project',
                                    label: proj.code || 'PROY',
                                    badgeBgClass: projAccent.badgeBg,
                                    testId: proj.note
                                      ? `note-linked-entity-badge-${proj.note.id}`
                                      : undefined,
                                  }}
                                  nameSlot={renderHierarchyName('project', proj.entityId, proj.label, proj.locked)}
                                  trailingSlot={
                                    <ProjectInlineTrailingBadges
                                      projectId={proj.entityId}
                                      locked={Boolean(proj.locked)}
                                      alertLevel={(projMeta?.alertLevel ?? 0) as ProjectAlertLevel}
                                      commentsCount={projMeta?.commentsCount ?? 0}
                                      itemsCount={proj.tasks.length}
                                      tasksCount={tasksCount}
                                      milestonesCount={milestonesCount}
                                      groupBadgeBgClass={`${projAccent.badgeBg} text-white border border-black/15`}
                                      extraAfterCount={
                                        <>
                                          {projMeta?.duplicateWarningTitle && (
                                            <span
                                              data-testid={`project-duplicate-warning-${proj.entityId}`}
                                              title={projMeta.duplicateWarningTitle}
                                              className="p-0.5 rounded text-amber-600 dark:text-amber-400 shrink-0 inline-flex items-center"
                                            >
                                              <AlertTriangle className="w-3.5 h-3.5" />
                                            </span>
                                          )}
                                          {hierarchyActions?.onCreateTaskInProject &&
                                            renderQuickAddButton(
                                              `notes-hierarchy-add-task-${proj.entityId}`,
                                              'Nueva tarea',
                                              () => hierarchyActions.onCreateTaskInProject!(proj.entityId)
                                            )}
                                          {renderRowCheckbox('project', proj.entityId)}
                                        </>
                                      }
                                    />
                                  }
                                  className="flex-1"
                                />
                                  );
                                })()
                              ) : (
                                <>
                                  {hasTasks ? (
                                    <RowCollapseChevron
                                      testId={`notes-hierarchy-project-toggle-${proj.entityId}`}
                                      isCollapsed={isCollapsed}
                                      variant="project"
                                      style={{ color: projAccent.hex }}
                                      onClick={() => handleToggleProj(proj.entityId)}
                                    />
                                  ) : (
                                    <span className="w-6 shrink-0" aria-hidden="true" />
                                  )}

                                  <span className="shrink-0 inline-flex items-center">
                                    <EntityIdBadge
                                      variant="project"
                                      label={proj.code || 'PROY'}
                                      badgeBgClass={projAccent.badgeBg}
                                      testId={
                                        proj.note
                                          ? `note-linked-entity-badge-${proj.note.id}`
                                          : undefined
                                      }
                                    />
                                  </span>

                                  {renderHierarchyName('project', proj.entityId, proj.label, proj.locked)}
                                   {proj.locked && (
                                     <Lock
                                       className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0"
                                       aria-label="Proyecto bloqueado"
                                     />
                                   )}
                                   {hierarchyActions?.onCreateTaskInProject &&
                                     renderQuickAddButton(
                                       `notes-hierarchy-add-task-${proj.entityId}`,
                                       'Nueva tarea',
                                       () => hierarchyActions.onCreateTaskInProject!(proj.entityId)
                                     )}
                                   {renderRowCheckbox('project', proj.entityId)}
                                </>
                              )}
                            </div>
                          )}

                          {isExpanded && hasTasks && (
                            <div className={isPlanStyle ? '' : 'space-y-0.5 mt-0.5'}>
                              {proj.tasks.map((task, taskIdx) => {
                                const taskActive = activeNote?.id === task.note.id;
                                const isLastInProject = taskIdx === proj.tasks.length - 1;
                                const taskColor = resolveTaskColorKey(task.color || projColor);
                                const taskAccent = getProjectAccent(taskColor);
                                const taskMatch = isHierarchyBooleanSearch
                                  ? searchResultByNoteId.get(task.note.id)
                                  : undefined;
                                if (taskMatch && universalSearch) {
                                  const isTaskCardSelected =
                                    universalSearch.selectedDocId === taskMatch.doc.id ||
                                    (!universalSearch.selectedDocId && taskActive);
                                  return (
                                    <React.Fragment key={task.note.id}>
                                      {renderOccurrenceCard({
                                        res: taskMatch,
                                        isSelected: isTaskCardSelected,
                                        positiveTerms: hierarchyPositiveTerms,
                                        indentPx: (depth + 1) * 12,
                                        onClick: () =>
                                          universalSearch.onSelectResult(taskMatch.doc.id),
                                      })}
                                    </React.Fragment>
                                  );
                                }
                                const isTaskDropBefore =
                                  hierarchyDropTarget?.kind === 'task' &&
                                  hierarchyDropTarget.entityId === task.entityId &&
                                  hierarchyDropTarget.position === 'before';
                                const isTaskDropAfter =
                                  hierarchyDropTarget?.kind === 'task' &&
                                  hierarchyDropTarget.entityId === task.entityId &&
                                  hierarchyDropTarget.position === 'after';

                                return (
                                  <div
                                    key={task.note.id}
                                    data-testid={`note-list-item-${task.note.id}`}
                                    data-notes-nav-item="true"
                                    tabIndex={0}
                                    data-hierarchy-nav-row="true"
                                    data-hierarchy-active={activeNote?.id === task.note.id ? 'true' : undefined}
                                    data-entity-color={taskColor}
                                    draggable={
                                      Boolean(hierarchyActions?.onMoveItem) &&
                                      !(renamingEntity?.kind === 'task' && renamingEntity.id === task.entityId)
                                    }
                                    data-multi-selected={selItemIds.has(task.entityId) ? 'true' : undefined}
                                    data-hidden-item={hierarchyItemMeta.get(task.entityId)?.hidden ? 'true' : undefined}
                                    onDragStart={(e) => {
                                      e.stopPropagation();
                                      setDraggingHierarchyItem({
                                        kind: 'task',
                                        entityId: task.entityId,
                                        projectId: proj.entityId,
                                      });
                                      e.dataTransfer.effectAllowed = 'move';
                                    }}
                                    onDragEnd={() => {
                                      setDraggingHierarchyItem(null);
                                      setHierarchyDropTarget(null);
                                    }}
                                    onDragOver={(e) => {
                                      if (
                                        draggingHierarchyItem?.kind === 'task' &&
                                        draggingHierarchyItem.entityId !== task.entityId
                                      ) {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        const rect = e.currentTarget.getBoundingClientRect();
                                        const position =
                                          e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                                        setHierarchyDropTarget({
                                          kind: 'task',
                                          entityId: task.entityId,
                                          position,
                                        });
                                      }
                                    }}
                                    onDragLeave={() => {
                                      setHierarchyDropTarget((prev) =>
                                        prev?.kind === 'task' && prev.entityId === task.entityId
                                          ? null
                                          : prev
                                      );
                                    }}
                                    onDrop={(e) => {
                                      if (
                                        draggingHierarchyItem?.kind === 'task' &&
                                        draggingHierarchyItem.entityId !== task.entityId
                                      ) {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        const pos =
                                          hierarchyDropTarget?.kind === 'task' &&
                                          hierarchyDropTarget.entityId === task.entityId
                                            ? hierarchyDropTarget.position || 'after'
                                            : 'after';
                                        hierarchyActions?.onMoveItem?.(
                                          draggingHierarchyItem.entityId,
                                          proj.entityId,
                                          task.entityId,
                                          pos
                                        );
                                        setDraggingHierarchyItem(null);
                                        setHierarchyDropTarget(null);
                                      }
                                    }}
                                    onContextMenu={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setHierarchyContextMenu({
                                        type: 'task',
                                        entityId: task.entityId,
                                        label: task.label,
                                        noteId: task.note.id,
                                        color: taskColor,
                                        url: hierarchyItemMeta.get(task.entityId)?.url,
                                        hidden: hierarchyItemMeta.get(task.entityId)?.hidden,
                                        x: e.clientX,
                                        y: e.clientY,
                                      });
                                    }}
                                    onClick={(e) =>
                                      withSelectionClick(e, 'task', task.entityId, () =>
                                        onSelectNote(task.note.id)
                                      )
                                    }
                                    style={
                                      isPlanStyle
                                        ? {
                                            height: `${sizeCfg.rowHeightPx}px`,
                                            boxShadow: `inset 3px 0 0 rgba(${projAccent.rgb}, 0.65)`,
                                            backgroundColor: taskActive
                                              ? `rgba(${projAccent.rgb}, 0.14)`
                                              : `rgba(${projAccent.rgb}, 0.045)`,
                                          }
                                        : {
                                            height: `${sizeCfg.rowHeightPx}px`,
                                            paddingLeft: `${18 + (depth + 1) * 10}px`,
                                          }
                                    }
                                    className={`group relative ${sizeCfg.textCls} pr-2 flex items-center gap-2 transition-colors cursor-pointer ${
                                      isPlanStyle
                                        ? `${
  isLastInProject
    ? 'border-b-2'
    : showRowSeparators
    ? 'border-b border-[#EAEAE5] dark:border-zinc-800/80'
    : 'border-b border-transparent'
} ${
                                            taskActive
                                              ? 'ring-1 ring-inset ring-indigo-500 font-semibold text-[#0C0C09] dark:text-white'
                                              : 'text-[#0C0C09] dark:text-zinc-200 hover:brightness-[0.97]'
                                          }`
                                        : `rounded-[6px] ${
                                            taskActive
                                              ? 'bg-white dark:bg-[#2A2A28] border border-indigo-400 dark:border-indigo-600 text-[#191918] dark:text-[#F2F2EF] font-semibold shadow-xs'
                                              : 'text-[#55544E] dark:text-[#A5A4A0] hover:bg-black/[0.04] dark:hover:bg-white/[0.055] hover:text-[#191918] dark:hover:text-[#ECECE9]'
                                          }`
                                    } ${selItemIds.has(task.entityId) ? 'outline outline-1 -outline-offset-1 outline-indigo-500 bg-indigo-500/10' : ''} ${
  hierarchyItemMeta.get(task.entityId)?.hidden ? 'opacity-50' : ''
} ${!isPlanStyle && showRowSeparators ? 'border-b border-[#E2E2DC] dark:border-zinc-800' : ''} ${isTaskDropBefore ? 'border-t-2 border-t-indigo-500' : ''} ${
                                      isTaskDropAfter ? 'border-b-2 border-b-indigo-500' : ''
                                    }`}
                                  >
                                    {isPlanStyle ? (
                                      (() => {
                                        const taskMeta = hierarchyItemMeta.get(task.entityId);
                                        return (
                                      <TaskRowHeader
                                        treeRail={{
                                          testId: `notes-hierarchy-tree-rail-${task.entityId}`,
                                          isLastInProject,
                                          accentRgb: projAccent.rgb,
                                        }}
                                        showDragHandle={Boolean(hierarchyActions?.onMoveItem)}
                                        idBadge={{
                                          variant: 'task',
                                          label:
                                            task.code || (task.isMilestone ? 'HITO' : 'TAREA'),
                                          badgeBgClass: taskAccent.badgeBg,
                                          dataTaskColor: taskColor,
                                          progress: taskMeta?.progress,
                                          isMilestone: task.isMilestone,
                                          isExternal: task.isExternal,
                                          testId: `note-linked-entity-badge-${task.note.id}`,
                                        }}
                                        nameSlot={renderHierarchyName('task', task.entityId, task.label)}
                                        trailingSlot={
                                          <TaskInlineTrailingBadges
                                            itemId={task.entityId}
                                            alertLevel={(taskMeta?.alertLevel ?? 0) as ProjectAlertLevel}
                                            commentsCount={taskMeta?.commentsCount ?? 0}
                                            hidden={Boolean(taskMeta?.hidden)}
                                            releaseCode={taskMeta?.releaseCode}
                                            isCritical={Boolean(taskMeta?.isCritical)}
                                            hasConflict={Boolean(taskMeta?.hasConflict)}
                                            conflictMessage={taskMeta?.conflictMessage}
                                            duplicateWarningTitle={taskMeta?.duplicateWarningTitle}
                                            releaseViolationBadge={taskMeta?.releaseViolationBadge}
                                            assignee={taskMeta?.assignee}
                                            assigneeColorKey={taskColor}
                                            extraTrailing={renderRowCheckbox('task', task.entityId)}
                                          />
                                        }
                                        className="flex-1"
                                      />
                                        );
                                      })()
                                    ) : (
                                      <>
                                        <span className="shrink-0 inline-flex items-center">
                                          <EntityIdBadge
                                            variant="task"
                                            label={
                                              task.code || (task.isMilestone ? 'HITO' : 'TAREA')
                                            }
                                            badgeBgClass={taskAccent.badgeBg}
                                            dataTaskColor={taskColor}
                                            isMilestone={task.isMilestone}
                                            isExternal={task.isExternal}
                                            testId={`note-linked-entity-badge-${task.note.id}`}
                                          />
                                        </span>
                                        {renderHierarchyName('task', task.entityId, task.label)}
{hierarchyItemMeta.get(task.entityId)?.hidden && (
  <EyeOff className="w-3 h-3 text-zinc-500 shrink-0" aria-label="Oculta en el diagrama" />
)}
{renderRowCheckbox('task', task.entityId)}
</>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    };

                    const showPlanningCat = activeCategorySet.has('planning');
                    const showNotesCat = activeCategorySet.has('notes');
                    const showCalendarCat = activeCategorySet.has('calendar');
                    const isPlanningSectionOpen =
                      !collapsiblePlanningSection ||
                      (isFiltering
                        ? (filterSectionOverrides.planning ?? true)
                        : planningSectionExpanded);
                    const planningGroupsCount =
                      hierarchicalGroups.releaseGroups.length +
                      hierarchicalGroups.unassignedProjects.length;

                    const planningSectionBlock =
                      showPlanningCat && planningGroupsCount > 0 ? (
                          <div className={isSyncedWithTimeline || isPlanningHierarchyActive ? 'space-y-0' : 'space-y-1.5'}>
                            {collapsiblePlanningSection ? (
                              <button
                                type="button"
                                data-testid="notes-planning-section-toggle"
                                data-notes-nav-item="true"
                                data-notes-nav-section="true"
                                aria-expanded={isPlanningSectionOpen}
                                onClick={() => {
                                  if (isFiltering) {
                                    setFilterSectionOverrides((prev) => ({
                                      ...prev,
                                      planning: !(prev.planning ?? true),
                                    }));
                                  } else {
                                    setPlanningSectionExpanded((v) => !v);
                                  }
                                }}
                                title={
                                  isPlanningSectionOpen
                                    ? 'Contraer notas de seguimiento'
                                    : 'Desplegar notas de seguimiento'
                                }
                                className="w-full px-1.5 py-1 rounded-[5px] flex items-center justify-between text-[11px] font-medium text-[#8A8A84] dark:text-[#7D7C78] hover:text-[#37352F] dark:hover:text-[#C8C8C3] hover:bg-black/[0.03] dark:hover:bg-white/[0.03] transition cursor-pointer"
                              >
                                <span className="inline-flex items-center gap-1">
                                  <ChevronRight
                                    className={`w-3 h-3 shrink-0 transition-transform duration-150 ${
                                      isPlanningSectionOpen ? 'rotate-90' : ''
                                    }`}
                                  />
                                  <span>Seguimiento</span>
                                </span>
                                <span className="text-[10px] opacity-70">
                                  {planningGroupsCount}
                                </span>
                              </button>
                            ) : !isSyncedWithTimeline && !isPlanningHierarchyActive && (
                            <div className="px-1.5 py-1 flex flex-wrap items-center justify-between gap-1.5">
                              <span className="text-[11px] font-medium text-[#8A8A84] dark:text-[#7D7C78]">
                                Cronograma
                              </span>
                              <div className="flex items-center gap-1">
                                {!hideTopModeControls && (
                                  <>
                                    {/* Configurable Style Toggle (Planificación vs Compacto) */}
                                    <div
                                      className="inline-flex items-center rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white/80 dark:bg-zinc-900 p-0.5 text-[9.5px] font-mono"
                                      title="Estilo visual de la jerarquía"
                                    >
                                      <button
                                        type="button"
                                        data-testid="notes-hierarchy-style-plan"
                                        onClick={() => setHierarchyStyle('plan')}
                                        className={`px-1.5 py-0.5 rounded-[3px] transition cursor-pointer ${
                                          hierarchyStyle === 'plan'
                                            ? 'bg-[#0C0C09] text-white dark:bg-zinc-100 dark:text-[#0C0C09] font-bold'
                                            : 'text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-100'
                                        }`}
                                      >
                                        Plan
                                      </button>
                                      <button
                                        type="button"
                                        data-testid="notes-hierarchy-style-compact"
                                        onClick={() => setHierarchyStyle('compact')}
                                        className={`px-1.5 py-0.5 rounded-[3px] transition cursor-pointer ${
                                          hierarchyStyle === 'compact'
                                            ? 'bg-[#0C0C09] text-white dark:bg-zinc-100 dark:text-[#0C0C09] font-bold'
                                            : 'text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-100'
                                        }`}
                                      >
                                        Compacto
                                      </button>
                                    </div>

                                    {/* Configurable Size Toggle (S / M / L) */}
                                    <div
                                      className="inline-flex items-center rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white/80 dark:bg-zinc-900 p-0.5 text-[9.5px] font-mono"
                                      title="Tamaño de los elementos en la jerarquía"
                                    >
                                      {(['sm', 'md', 'lg'] as const).map((sz) => (
                                        <button
                                          key={sz}
                                          type="button"
                                          data-testid={`notes-hierarchy-size-${sz}`}
                                          onClick={() => setHierarchySize(sz)}
                                          className={`px-1.5 py-0.5 rounded-[3px] uppercase transition cursor-pointer ${
                                            hierarchySize === sz
                                              ? 'bg-indigo-600 text-white font-bold'
                                              : 'text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-100'
                                          }`}
                                        >
                                          {sz === 'sm' ? 'S' : sz === 'md' ? 'M' : 'L'}
                                        </button>
                                      ))}
                                    </div>
                                  </>
                                )}
                                {renderDisplayToggles()}
                              </div>
                            </div>
                            )}

                            {isPlanningSectionOpen && (
                            <>
                            {hierarchicalGroups.releaseGroups.map((rel) => {
                              const relKey = `rel:${rel.entityId}`;
                              const isCollapsed = isFiltering
                                ? filterCollapsedHierarchyKeys.has(relKey)
                                : hierarchyActions?.onToggleReleaseCollapse
                                ? Boolean(rel.collapsed)
                                : collapsedHierarchyKeys.has(relKey);
                              const isExpanded = !isCollapsed;
                              const isActive = Boolean(rel.note && activeNote?.id === rel.note.id);
                              const hasProjects = rel.projects.length > 0;
                              const relMatch =
                                isHierarchyBooleanSearch && rel.note
                                  ? searchResultByNoteId.get(rel.note.id)
                                  : undefined;
                              const isContextOnlyRel = isHierarchyBooleanSearch && !relMatch;
                              const isRelCardSelected = Boolean(
                                relMatch &&
                                  universalSearch &&
                                  (universalSearch.selectedDocId === relMatch.doc.id ||
                                    (!universalSearch.selectedDocId && isActive))
                              );
                              const isRelDropTarget =
                                hierarchyDropTarget?.kind === 'release' &&
                                hierarchyDropTarget.entityId === rel.entityId;
                              const relDisplayName =
                                rel.label && rel.label !== rel.code ? rel.label : '';

                              return (
                                <div
                                  key={relKey}
                                  className={
                                    isSyncedWithTimeline || isPlanningHierarchyActive
                                      ? 'select-none'
                                      : isPlanStyle
                                      ? 'rounded-[6px] overflow-hidden border border-[#E2E2DC] dark:border-zinc-800 select-none shadow-[0_1px_2px_rgba(0,0,0,0.04)]'
                                      : 'space-y-0.5 select-none'
                                  }
                                >
                                  {relMatch && universalSearch ? (
                                    renderOccurrenceCard({
                                      res: relMatch,
                                      isSelected: isRelCardSelected,
                                      positiveTerms: hierarchyPositiveTerms,
                                      hasChildren: hasProjects,
                                      isExpanded,
                                      onToggleExpand: () => handleToggleRel(rel.entityId),
                                      onClick: () =>
                                        universalSearch.onSelectResult(relMatch.doc.id),
                                    })
                                  ) : (
                                    <div
                                      data-testid={
                                        rel.note
                                          ? `note-list-item-${rel.note.id}`
                                          : `notes-hierarchy-release-${rel.entityId}`
                                      }
                                      data-notes-nav-item="true"
                                      tabIndex={0}
                                      onDragOver={(e) => {
                                        if (draggingHierarchyItem?.kind === 'project') {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          setHierarchyDropTarget({
                                            kind: 'release',
                                            entityId: rel.entityId,
                                          });
                                        }
                                      }}
                                      onDragLeave={() => {
                                        setHierarchyDropTarget((prev) =>
                                          prev?.kind === 'release' && prev.entityId === rel.entityId
                                            ? null
                                            : prev
                                        );
                                      }}
                                      onDrop={(e) => {
                                        if (draggingHierarchyItem?.kind === 'project') {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          hierarchyActions?.onAssignProjectToRelease?.(
                                            draggingHierarchyItem.entityId,
                                            rel.entityId
                                          );
                                          setDraggingHierarchyItem(null);
                                          setHierarchyDropTarget(null);
                                        }
                                      }}
                                      onContextMenu={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        setHierarchyContextMenu({
                                          type: 'release',
                                          entityId: rel.entityId,
                                          label: rel.label || rel.code,
                                          noteId: rel.note?.id,
                                          color: rel.color,
                                          isCollapsed,
                                          x: e.clientX,
                                          y: e.clientY,
                                        });
                                      }}
                                      onClick={() => {
                                        if (rel.note) onSelectNote(rel.note.id);
                                        else handleToggleRel(rel.entityId);
                                      }}
                                      style={{ height: `${sizeCfg.rowHeightPx}px` }}
                                      className={`group/release ${sizeCfg.textCls} flex items-center gap-2 font-bold transition-colors cursor-pointer ${
                                        isPlanStyle
                                          ? isPlanningHierarchyActive
                                            ? `py-[3px] px-1 bg-transparent`
                                            : `px-1 bg-[#0C0C09] text-white dark:bg-zinc-100 dark:text-[#0C0C09] ${
                                                isActive ? 'ring-2 ring-inset ring-indigo-400' : ''
                                              }`
                                          : `px-2.5 rounded-[6px] border border-[#E2E2DC] dark:border-zinc-800 ${
                                              isActive
                                                ? 'bg-indigo-50 text-indigo-950 dark:bg-indigo-950/60 dark:text-indigo-100'
                                                : isContextOnlyRel
                                                ? 'text-[#8A8A84] dark:text-[#7D7C78] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                                                : 'bg-[#F4F4F1] text-[#0C0C09] dark:bg-zinc-900 dark:text-zinc-100'
                                            }`
                                      } ${isRelDropTarget ? 'ring-2 ring-emerald-400' : ''}`}
                                    >
                                      {isPlanStyle ? (
                                        <div
                                          className={
                                            isPlanningHierarchyActive
                                              ? `flex items-center flex-1 h-full min-w-0 px-2 rounded-[6px] overflow-hidden border shadow-[0_1px_2px_rgba(0,0,0,0.05)] ${
                                                  isActive
                                                    ? 'bg-[#1E1B4B] text-white border-[#312C85] dark:bg-indigo-200 dark:text-[#0C0C09] dark:border-indigo-300'
                                                    : 'bg-[#0C0C09] text-white border-[#0C0C09] dark:bg-zinc-100 dark:text-[#0C0C09] dark:border-zinc-200'
                                                }`
                                              : 'flex items-center flex-1 h-full min-w-0'
                                          }
                                        >
                                        <ReleaseRowHeader
                                          releaseId={rel.entityId}
                                          releaseCode={rel.code}
                                          releaseName={relDisplayName}
                                          isCollapsed={isCollapsed}
                                          showToggle={hasProjects}
                                          onToggleCollapse={() => handleToggleRel(rel.entityId)}
                                          toggleTestId={`notes-hierarchy-release-toggle-${rel.entityId}`}
                                          codeBadgeTestId={
                                            rel.note
                                              ? `note-linked-entity-badge-${rel.note.id}`
                                              : undefined
                                          }
                                          violationsCount={0}
                                          violationsTestId={`notes-hierarchy-release-violations-${rel.entityId}`}
                                          projectsCount={rel.projects.length}
                                          tasksCount={rel.projects.reduce(
                                            (acc, p) => acc + p.tasks.length,
                                            0
                                          )}
                                          projCountTestId={`notes-hierarchy-release-count-${rel.entityId}`}
                                          className="flex-1 h-full pr-1"
                                        />
                                        </div>
                                      ) : (
                                        <>
                                          {hasProjects ? (
                                            <RowCollapseChevron
                                              testId={`notes-hierarchy-release-toggle-${rel.entityId}`}
                                              isCollapsed={isCollapsed}
                                              variant="project"
                                              onClick={() => handleToggleRel(rel.entityId)}
                                            />
                                          ) : (
                                            <span className="w-6 shrink-0" aria-hidden="true" />
                                          )}
                                          <span
                                            data-testid={
                                              rel.note
                                                ? `note-linked-entity-badge-${rel.note.id}`
                                                : undefined
                                            }
                                            className="inline-flex items-center gap-1 font-mono text-[10.5px] font-bold px-1.5 py-0.5 rounded shrink-0 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                                          >
                                            <Rocket
                                              className="w-3 h-3 shrink-0 text-emerald-600 dark:text-emerald-400"
                                              aria-hidden="true"
                                            />
                                            {rel.code}
                                          </span>
                                          {relDisplayName && (
                                            <span className="flex-1 min-w-0 truncate font-bold">
                                              {relDisplayName}
                                            </span>
                                          )}
                                          {rel.projects.length > 0 && (
                                            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono shrink-0 bg-black/5 text-[#55544E] dark:bg-white/10 dark:text-zinc-300">
                                              {rel.projects.length} proj
</span>
)}
</>
)}
{hierarchyActions?.onCreateProjectInRelease &&
  renderQuickAddButton(
    `notes-hierarchy-add-project-${rel.entityId}`,
    'Nuevo proyecto',
    () => hierarchyActions.onCreateProjectInRelease!(rel.entityId)
  )}
</div>
                                  )}
                                  {isExpanded && hasProjects && (
                                    <div className={isPlanStyle ? '' : 'space-y-1 pl-1'}>
                                      {rel.projects.map((p) => renderProjectGroup(p, 1))}
                                    </div>
                                  )}
                                </div>
                              );
                            })}

                            {hierarchicalGroups.unassignedProjects.length > 0 && (
                              <div className={isSyncedWithTimeline ? 'space-y-0' : 'space-y-1 pt-1'}>
                                {!isSyncedWithTimeline && (
                                  <div className="px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider text-[#8A8A84] dark:text-[#7D7C78]">
                                    Sin Release
                                  </div>
                                )}
                                {hierarchicalGroups.unassignedProjects.map((p) =>
                                  renderProjectGroup(p, 0)
                                )}
                              </div>
                            )}
                            </>
                            )}
                          </div>
                        ) : null;

                    const isFreeNotesOpen = isFiltering
                      ? (filterSectionOverrides.freeNotes ?? true)
                      : pagesExpanded;
                    const freeNotesSectionBlock =
                      showNotesCat &&
                      (!isHierarchyBooleanSearch ||
                        hierarchicalGroups.freeNotesTree.length > 0) ? (
                          <div className="space-y-1 pt-1">
                            <div className="px-1.5 py-0.5 flex items-center justify-between gap-1">
                              <button
                                type="button"
                                data-testid="notes-free-section-toggle"
                                data-notes-nav-item="true"
                                data-notes-nav-section="true"
                                aria-expanded={isFreeNotesOpen}
                                onClick={() => {
                                  if (isFiltering) {
                                    setFilterSectionOverrides((prev) => ({
                                      ...prev,
                                      freeNotes: !(prev.freeNotes ?? true),
                                    }));
                                  } else {
                                    setPagesExpanded((v) => !v);
                                  }
                                }}
                                title={
                                  isFreeNotesOpen
                                    ? 'Contraer notas libres'
                                    : 'Desplegar notas libres'
                                }
                                className="flex-1 min-w-0 py-0.5 px-0.5 rounded-[5px] flex items-center justify-between text-[11px] font-medium text-[#8A8A84] dark:text-[#7D7C78] hover:text-[#37352F] dark:hover:text-[#C8C8C3] hover:bg-black/[0.03] dark:hover:bg-white/[0.03] transition cursor-pointer"
                              >
                                <span className="inline-flex items-center gap-1">
                                  <ChevronRight
                                    className={`w-3 h-3 shrink-0 transition-transform duration-150 ${
                                      isFreeNotesOpen ? 'rotate-90' : ''
                                    }`}
                                  />
                                  <span>Notas libres</span>
                                </span>
                                <span className="text-[10px] opacity-70 mr-1">
                                  {hierarchicalGroups.freeNotesTree.length}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onCreateNote(undefined, {
                                    folder: selectedFolder !== 'all' ? selectedFolder : 'General',
                                  })
                                }
                                className="w-4 h-4 rounded-[4px] text-[#8A8A84] hover:text-[#191918] dark:hover:text-white hover:bg-black/[0.06] dark:hover:bg-white/[0.08] flex items-center justify-center transition cursor-pointer shrink-0"
                                title="Nueva nota libre"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                            {isFreeNotesOpen && (
                              <>
                                {hierarchicalGroups.freeNotesTree.length > 0 && (
                                  <div className="space-y-1">
                                    {hierarchicalGroups.freeNotesTree.map((node) => renderTreeRow(node))}
                                  </div>
                                )}
                                {!isHierarchyBooleanSearch && (
                                  <button
                                    type="button"
                                    data-testid="notes-tree-new-page-btn"
                                    onClick={() =>
                                      onCreateNote(undefined, {
                                        folder: selectedFolder !== 'all' ? selectedFolder : 'General',
                                      })
                                    }
                                    className="w-full h-[28px] pl-7 pr-2 mt-1 flex items-center gap-2 rounded-[6px] text-[13px] text-[#8A8A84] dark:text-[#7D7C78] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] hover:text-[#37352F] dark:hover:text-[#D4D4D1] transition cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>Nueva página</span>
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        ) : null;

                    return (
                      <>
                        {noCategoriesActive && universalSearch && (
                          <div
                            data-testid="universal-search-empty-categories"
                            className="px-3 py-8 text-center space-y-2.5"
                          >
                            <p className="text-xs font-medium text-[#6B6B66] dark:text-zinc-400">
                              Ninguna categoría activa
                            </p>
                            <p className="text-[11px] text-[#8A8A84] dark:text-zinc-500">
                              Activa Planif., Notas, Calend. o pulsa Todos para ver elementos.
                            </p>
                            <button
                              type="button"
                              data-testid="universal-search-reactivate-all-btn"
                              onClick={() =>
                                universalSearch.onToggleCategory
                                  ? universalSearch.onToggleCategory('all')
                                  : universalSearch.onChangeCategory('all')
                              }
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[5px] bg-[#191918] dark:bg-[#ECECE9] text-white dark:text-[#191918] text-[11px] font-medium cursor-pointer transition hover:opacity-90"
                            >
                              <span>Activar todas</span>
                            </button>
                          </div>
                        )}
                        {collapsiblePlanningSection ? (
                          <>
                            {freeNotesSectionBlock}
                            {planningSectionBlock}
                          </>
                        ) : (
                          <>
                            {planningSectionBlock}
                            {freeNotesSectionBlock}
                          </>
                        )}

                        {/* Matched Calendar entries inside Jerarquía search (exact same occurrence card) */}
                        {showCalendarCat &&
                          isHierarchyBooleanSearch &&
                          matchedCalendarResults.length > 0 &&
                          universalSearch && (
                          <div
                            data-testid="notes-hierarchy-calendar-matches"
                            className="space-y-1 pt-1 border-t border-[#E8E8E4] dark:border-white/[0.06]"
                          >
                            <div className="px-2 py-1 flex items-center justify-between text-[11px] font-medium text-violet-700 dark:text-violet-300">
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="w-3 h-3" />
                                <span>Calendario</span>
                              </span>
                              <span className="font-mono text-[10px] opacity-80">
                                {matchedCalendarResults.length}
                              </span>
                            </div>
                            <div className="space-y-1">
                              {matchedCalendarResults.map((res) => (
                                <React.Fragment key={res.doc.id}>
                                  {renderOccurrenceCard({
                                    res,
                                    isSelected: universalSearch.selectedDocId === res.doc.id,
                                    positiveTerms: hierarchyPositiveTerms,
                                    onClick: () => universalSearch.onSelectResult(res.doc.id),
                                  })}
                                </React.Fragment>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              ) : noCategoriesActive && universalSearch ? (
                <div
                  data-testid="universal-search-empty-categories"
                  className="px-3 py-8 text-center space-y-2.5"
                >
                  <p className="text-xs font-medium text-[#6B6B66] dark:text-zinc-400">
                    Ninguna categoría activa
                  </p>
                  <p className="text-[11px] text-[#8A8A84] dark:text-zinc-500">
                    Activa Planif., Notas, Calend. o pulsa Todos para ver elementos.
                  </p>
                  <button
                    type="button"
                    data-testid="universal-search-reactivate-all-btn"
                    onClick={() =>
                      universalSearch.onToggleCategory
                        ? universalSearch.onToggleCategory('all')
                        : universalSearch.onChangeCategory('all')
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[5px] bg-[#191918] dark:bg-[#ECECE9] text-white dark:text-[#191918] text-[11px] font-medium cursor-pointer transition hover:opacity-90"
                  >
                    <span>Activar todas</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-0.5">
                  <div
                    onDragOver={(e) => {
                      if (!draggingNoteId) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dropTargetId !== 'root') setDropTargetId('root');
                    }}
                    onDragLeave={() => {
                      if (dropTargetId === 'root') setDropTargetId(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const sourceId = draggingNoteId || e.dataTransfer.getData('text/plain');
                      setDraggingNoteId(null);
                      setDropTargetId(null);
                      if (sourceId) onReparentNote(sourceId, null);
                    }}
                    className={`group px-2 py-1 rounded-[5px] flex items-center justify-between transition ${
                      dropTargetId === 'root' ? 'ring-1 ring-indigo-500/80 bg-indigo-500/10' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setPagesExpanded((v) => !v)}
                      className="flex-1 text-left text-[11px] font-medium text-[#8A8A84] dark:text-[#7D7C78] hover:text-[#37352F] dark:hover:text-[#C8C8C3] cursor-pointer"
                    >
                      {isFiltering ? 'Resultados' : 'Privadas'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onCreateNote(undefined, {
                          folder: selectedFolder !== 'all' ? selectedFolder : 'General',
                        })
                      }
                      className="opacity-0 group-hover:opacity-100 w-4 h-4 rounded-[4px] flex items-center justify-center text-[#8A8A84] hover:text-[#191918] dark:hover:text-white hover:bg-black/[0.06] dark:hover:bg-white/[0.08] transition cursor-pointer"
                      title="Nueva página en Privadas"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>

                  {(pagesExpanded || isFiltering) && (
                    <div className="space-y-0.5">
                      {noteTree.map((node) => renderTreeRow(node))}

                      <button
                        type="button"
                        data-testid="notes-tree-new-page-btn"
                        onClick={() =>
                          onCreateNote(undefined, {
                            folder: selectedFolder !== 'all' ? selectedFolder : 'General',
                          })
                        }
                        className="w-full h-[28px] pl-7 pr-2 mt-1 flex items-center gap-2 rounded-[6px] text-[13px] text-[#8A8A84] dark:text-[#7D7C78] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] hover:text-[#37352F] dark:hover:text-[#D4D4D1] transition cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Nueva página</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
          </>
        )}

        {organizationMode === 'hierarchy' && renderMultiSelectBar()}
        {organizationMode === 'hierarchy' && renderHierarchyStatusBar()}

        {/* Quiet Bottom Footer (hidden in unified strip mode where Cronograma toggle is pinned above) */}
        {!hideTopModeControls && (
          <div className="px-2 py-2 border-t border-[#E8E8E4] dark:border-white/[0.06] shrink-0">
            <button
              type="button"
              onClick={onBackToGantt}
              className="w-full h-[30px] px-2 rounded-[6px] flex items-center gap-2 text-[12.5px] font-medium text-[#6B6B66] dark:text-[#8E8E8B] hover:bg-black/[0.045] dark:hover:bg-white/[0.055] hover:text-[#191918] dark:hover:text-[#ECECE9] transition cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Volver al Cronograma</span>
            </button>
          </div>
        )}
      </aside>

      {/* Drag Resize Edge */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Redimensionar barra lateral"
        onMouseDown={handleStartResize}
        className="w-[3px] -ml-[2px] h-full cursor-col-resize hover:bg-indigo-500/40 dark:hover:bg-indigo-400/40 transition-colors z-10"
      />

      {/* Page Context Action Popover (⋯) */}
      {openRowMenu && menuNote && (
        <div
          ref={rowMenuRef}
          data-testid="notes-sidebar-row-menu"
          style={{ top: `${openRowMenu.top}px`, left: `${openRowMenu.left}px` }}
          className="fixed z-50 w-52 p-1 rounded-[10px] border border-[#E2E2DC] dark:border-[#343432] bg-white dark:bg-[#252524] shadow-2xl text-[12.5px] text-[#37352F] dark:text-[#E5E5E2] space-y-0.5"
        >
          <button
            type="button"
            onClick={() => {
              setExpandedIds((prev) => new Set(prev).add(menuNote.id));
              onCreateSubpage(menuNote.id);
              setOpenRowMenu(null);
            }}
            className="w-full px-2.5 py-1.5 rounded-[6px] flex items-center gap-2 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition cursor-pointer text-left"
          >
            <Plus className="w-3.5 h-3.5 text-[#8A8A84]" />
            <span>Añadir subpágina</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onTogglePinNote(menuNote.id);
              setOpenRowMenu(null);
            }}
            className="w-full px-2.5 py-1.5 rounded-[6px] flex items-center gap-2 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition cursor-pointer text-left"
          >
            {menuNote.pinned ? (
              <PinOff className="w-3.5 h-3.5 text-indigo-500" />
            ) : (
              <Pin className="w-3.5 h-3.5 text-[#8A8A84]" />
            )}
            <span>{menuNote.pinned ? 'Quitar de Fijadas' : 'Fijar en Fijadas'}</span>
          </button>

          {menuNote.parentId && (
            <button
              type="button"
              onClick={() => {
                onReparentNote(menuNote.id, null);
                setOpenRowMenu(null);
              }}
              className="w-full px-2.5 py-1.5 rounded-[6px] flex items-center gap-2 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition cursor-pointer text-left"
            >
              <CornerUpLeft className="w-3.5 h-3.5 text-[#8A8A84]" />
              <span>Mover a nivel raíz</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onDuplicateNote(menuNote.id);
              setOpenRowMenu(null);
            }}
            className="w-full px-2.5 py-1.5 rounded-[6px] flex items-center gap-2 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition cursor-pointer text-left"
          >
            <Copy className="w-3.5 h-3.5 text-[#8A8A84]" />
            <span>Duplicar</span>
          </button>

          <div className="my-1 border-t border-[#EAEAE5] dark:border-white/[0.08]" />

          <button
            type="button"
            onClick={() => {
              onDeleteNote(menuNote);
              setOpenRowMenu(null);
            }}
            className="w-full px-2.5 py-1.5 rounded-[6px] flex items-center gap-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer text-left"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Eliminar</span>
          </button>
        </div>
      )}

      {/* Right-click Context Menu for Calendar items (in Jerarquía & Lista) */}
      {calendarContextMenu && (() => {
        const maxLeft = typeof window !== 'undefined' ? Math.max(8, window.innerWidth - 230) : 960;
        const maxTop = typeof window !== 'undefined' ? Math.max(8, window.innerHeight - 180) : 500;
        const menuLeft = Math.max(8, Math.min(calendarContextMenu.x, maxLeft));
        const menuTop = Math.max(8, Math.min(calendarContextMenu.y, maxTop));
        return (
          <div
            data-testid="notes-calendar-context-menu"
            style={{ left: menuLeft, top: menuTop }}
            onClick={(e) => e.stopPropagation()}
            className="fixed z-[120] w-56 bg-white dark:bg-zinc-900 border border-[#0C0C09] dark:border-zinc-700 rounded-[6px] shadow-2xl py-1.5 text-xs text-[#0C0C09] dark:text-zinc-100 select-none"
          >
            <div className="px-3 py-1.5 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-2">
              <span className="font-bold truncate">{calendarContextMenu.title}</span>
              <span className="text-[10px] font-mono text-violet-500 uppercase shrink-0">
                Calend.
              </span>
            </div>
            {universalSearch && (
              <button
                type="button"
                data-testid="notes-cal-ctx-open"
                onClick={() => {
                  universalSearch.onSelectResult(calendarContextMenu.docId);
                  setCalendarContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
              >
                <Calendar className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
                <span>Abrir elemento</span>
              </button>
            )}
            {calendarContextMenu.linkedNoteId && (
              <button
                type="button"
                data-testid="notes-cal-ctx-open-note"
                onClick={() => {
                  onSelectNote(calendarContextMenu.linkedNoteId!);
                  setCalendarContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>Abrir nota vinculada</span>
              </button>
            )}
            <button
              type="button"
              data-testid="notes-cal-ctx-copy"
              onClick={() => {
                const text = calendarContextMenu.code
                  ? `${calendarContextMenu.code} · ${calendarContextMenu.title}`
                  : calendarContextMenu.title;
                navigator.clipboard?.writeText(text).catch(() => {});
                setCalendarContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>Copiar referencia</span>
            </button>
          </div>
        );
      })()}

      {/* Right-click Context Menu for Cronograma Hierarchy items (Release / Project / Task) */}
      {hierarchyContextMenu && (() => {
        const maxLeft = typeof window !== 'undefined' ? Math.max(8, window.innerWidth - 240) : 960;
        const maxTop = typeof window !== 'undefined' ? Math.max(8, window.innerHeight - 300) : 500;
        const menuLeft = Math.max(8, Math.min(hierarchyContextMenu.x, maxLeft));
        const menuTop = Math.max(8, Math.min(hierarchyContextMenu.y, maxTop));

        return (
          <div
            data-testid="notes-hierarchy-context-menu"
            data-context-type={hierarchyContextMenu.type}
            style={{ left: menuLeft, top: menuTop }}
            onClick={(e) => e.stopPropagation()}
            className="fixed z-[120] w-56 bg-white dark:bg-zinc-900 border border-[#0C0C09] dark:border-zinc-700 rounded-[6px] shadow-2xl py-1.5 text-xs text-[#0C0C09] dark:text-zinc-100 select-none"
          >
            <div className="px-3 py-1.5 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-2">
              <span className="font-bold truncate">{hierarchyContextMenu.label}</span>
              <span className="text-[10px] font-mono text-slate-400 uppercase shrink-0">
                {hierarchyContextMenu.type === 'release'
                  ? 'Release'
                  : hierarchyContextMenu.type === 'project'
                  ? 'Proyecto'
                  : 'Ítem'}
              </span>
            </div>

            {onNavigateToPlanning && (
              <button
                type="button"
                data-testid="notes-ctx-go-to-planning"
                onClick={() => {
                  onNavigateToPlanning({
                    type: hierarchyContextMenu.type,
                    id: hierarchyContextMenu.entityId,
                    label: hierarchyContextMenu.label,
                  });
                  setHierarchyContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-semibold flex items-center gap-2 cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>Ir a Planificación</span>
              </button>
            )}

            {hierarchyContextMenu.noteId && (
              <button
                type="button"
                onClick={() => {
                  onSelectNote(hierarchyContextMenu.noteId!);
                  setHierarchyContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>Abrir nota de seguimiento</span>
              </button>
            )}

            {hierarchyContextMenu.url && (
  <button
    type="button"
    data-testid="notes-ctx-open-url"
    onClick={() => {
      window.open(hierarchyContextMenu.url, '_blank', 'noopener,noreferrer');
      setHierarchyContextMenu(null);
    }}
    className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
  >
    <Link2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
    <span>Abrir URL</span>
  </button>
)}

{hierarchyActions?.onOpenDetails && (
  <button
    type="button"
    data-testid="notes-ctx-details"
    onClick={() => {
      hierarchyActions.onOpenDetails!(
        hierarchyContextMenu.type,
        hierarchyContextMenu.entityId,
        hierarchyContextMenu.label
      );
      setHierarchyContextMenu(null);
    }}
    className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
  >
    <SquarePen className="w-3.5 h-3.5 text-slate-500 shrink-0" />
    <span>Detalles / Editar</span>
  </button>
)}

{hierarchyContextMenu.type !== 'release' &&
  (hierarchyActions?.onRenameProject || hierarchyActions?.onRenameItem) && (
    <button
      type="button"
      data-testid="notes-ctx-rename"
      onClick={() => {
        const m = hierarchyContextMenu;
        setHierarchyContextMenu(null);
        startRename(m.type === 'project' ? 'project' : 'task', m.entityId, m.locked, m.label);
      }}
      className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
    >
      <Pencil className="w-3.5 h-3.5 text-slate-500 shrink-0" />
      <span>Renombrar</span>
    </button>
  )}

{hierarchyActions?.onFocusEntity && (
  <button
    type="button"
    data-testid="notes-ctx-focus"
    onClick={() => {
      hierarchyActions.onFocusEntity!(
        hierarchyContextMenu.type,
        hierarchyContextMenu.entityId,
        hierarchyContextMenu.label
      );
      setHierarchyContextMenu(null);
    }}
    className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
  >
    <Target className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
    <span>Modo Enfoque</span>
  </button>
)}

{hierarchyContextMenu.type === 'task' && hierarchyActions?.onToggleItemHidden && (
  <button
    type="button"
    data-testid="notes-ctx-toggle-hidden"
    onClick={() => {
      hierarchyActions.onToggleItemHidden!(hierarchyContextMenu.entityId);
      setHierarchyContextMenu(null);
    }}
    className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
  >
    {hierarchyContextMenu.hidden ? (
      <Eye className="w-3.5 h-3.5 text-slate-500 shrink-0" />
    ) : (
      <EyeOff className="w-3.5 h-3.5 text-slate-500 shrink-0" />
    )}
    <span>{hierarchyContextMenu.hidden ? 'Mostrar tarea' : 'Ocultar tarea'}</span>
  </button>
)}

{hierarchyContextMenu.type === 'release' && hierarchyActions?.onToggleReleaseHidden && (
  <button
    type="button"
    data-testid="notes-ctx-hide-release"
    onClick={() => {
      hierarchyActions.onToggleReleaseHidden!(hierarchyContextMenu.entityId);
      setHierarchyContextMenu(null);
    }}
    className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
  >
    <EyeOff className="w-3.5 h-3.5 text-slate-500 shrink-0" />
    <span>Ocultar release</span>
  </button>
)}

{hierarchyContextMenu.type === 'release' && hierarchyActions?.onCreateProjectInRelease && (
  <button
    type="button"
    data-testid="notes-ctx-new-project"
    onClick={() => {
      hierarchyActions.onCreateProjectInRelease!(hierarchyContextMenu.entityId);
      setHierarchyContextMenu(null);
    }}
    className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
  >
    <Plus className="w-3.5 h-3.5 text-slate-500 shrink-0" />
    <span>Nuevo proyecto</span>
  </button>
)}

{hierarchyContextMenu.type === 'project' && hierarchyActions?.onCreateTaskInProject && (
  <button
    type="button"
    data-testid="notes-ctx-new-task"
    onClick={() => {
      hierarchyActions.onCreateTaskInProject!(hierarchyContextMenu.entityId);
      setHierarchyContextMenu(null);
    }}
    className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
  >
    <Plus className="w-3.5 h-3.5 text-slate-500 shrink-0" />
    <span>Nueva tarea</span>
  </button>
)}

{hierarchyContextMenu.type === 'project' && hierarchyActions?.onAutoColorTasks && (
  <button
    type="button"
    data-testid="notes-ctx-autocolor"
    onClick={() => {
      hierarchyActions.onAutoColorTasks!(hierarchyContextMenu.entityId);
      setHierarchyContextMenu(null);
    }}
    className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
  >
    <Sparkles className="w-3.5 h-3.5 text-slate-500 shrink-0" />
    <span>Autocolorear tareas</span>
  </button>
)}

{hierarchyActions?.onOpenInGantt && (
<button
                type="button"
                onClick={() => {
                  hierarchyActions.onOpenInGantt!(
                    hierarchyContextMenu.type,
                    hierarchyContextMenu.entityId,
                    hierarchyContextMenu.label
                  );
                  setHierarchyContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Abrir en Cronograma</span>
              </button>
            )}

            {hierarchyContextMenu.type === 'release' && hierarchyActions?.onToggleReleaseCollapse && (
              <button
                type="button"
                onClick={() => {
                  hierarchyActions.onToggleReleaseCollapse!(hierarchyContextMenu.entityId);
                  setHierarchyContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
              >
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>{hierarchyContextMenu.isCollapsed ? 'Expandir release' : 'Colapsar release'}</span>
              </button>
            )}

            {hierarchyContextMenu.type === 'project' && hierarchyActions?.onToggleProjectLock && (
              <button
                type="button"
                onClick={() => {
                  hierarchyActions.onToggleProjectLock!(hierarchyContextMenu.entityId);
                  setHierarchyContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
              >
                {hierarchyContextMenu.locked ? (
                  <>
                    <Unlock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>Desbloquear proyecto</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>Bloquear proyecto</span>
                  </>
                )}
              </button>
            )}

            {hierarchyContextMenu.type === 'task' && hierarchyActions?.onDuplicateItem && (
              <button
                type="button"
                onClick={() => {
                  hierarchyActions.onDuplicateItem!(hierarchyContextMenu.entityId);
                  setHierarchyContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-zinc-800 flex items-center gap-2 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>Duplicar ítem</span>
              </button>
            )}

            {((hierarchyContextMenu.type === 'project' && hierarchyActions?.onChangeProjectColor) ||
              (hierarchyContextMenu.type === 'task' && hierarchyActions?.onChangeItemColor)) && (
              <>
                <div className="my-1 border-t border-slate-200 dark:border-zinc-800" />
                <div className="px-3 py-1.5">
                  <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400 mb-1.5 flex items-center gap-1.5">
                    <Palette className="w-3 h-3" />
                    <span>Color</span>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {PROJECT_COLORS.map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        onClick={() => {
                          if (hierarchyContextMenu.type === 'project') {
                            hierarchyActions?.onChangeProjectColor?.(
                              hierarchyContextMenu.entityId,
                              c.value
                            );
                          } else {
                            hierarchyActions?.onChangeItemColor?.(
                              hierarchyContextMenu.entityId,
                              c.value
                            );
                          }
                          setHierarchyContextMenu(null);
                        }}
                        title={c.value}
                        className={`w-5 h-5 rounded-full ${c.bg} flex items-center justify-center transition cursor-pointer hover:scale-110 ${
                          hierarchyContextMenu.color === c.value
                            ? 'ring-2 ring-black dark:ring-white ring-offset-1'
                            : ''
                        }`}
                      >
                        {hierarchyContextMenu.color === c.value && (
                          <Check className="w-2.5 h-2.5 text-white" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {((hierarchyContextMenu.type === 'project' && hierarchyActions?.onDeleteProject) ||
              (hierarchyContextMenu.type === 'task' && hierarchyActions?.onDeleteItem)) && (
              <>
                <div className="my-1 border-t border-slate-200 dark:border-zinc-800" />
                <button
                  type="button"
                  onClick={() => {
                    if (hierarchyContextMenu.type === 'project') {
                      hierarchyActions?.onDeleteProject?.(hierarchyContextMenu.entityId);
                    } else {
                      hierarchyActions?.onDeleteItem?.(hierarchyContextMenu.entityId);
                    }
                    setHierarchyContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center gap-2 cursor-pointer font-medium"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {hierarchyContextMenu.type === 'project'
                      ? 'Eliminar proyecto'
                      : 'Eliminar ítem'}
                  </span>
                </button>
              </>
            )}
          </div>
        );
      })()}
    </div>
  );
};
