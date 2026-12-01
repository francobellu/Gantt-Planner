import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { addDays, differenceInCalendarDays, format } from 'date-fns';
import { es } from 'date-fns/locale';
import {
  CalendarDays,
  Columns,
  Diamond,
  FlaskConical,
  MessageSquare,
  Minus,
  Plus,
  Table2,
  Target,
  WrapText,
  X,
} from 'lucide-react';
import {
  ComputedGanttItem,
  FocusEntity,
  GanttItem,
  GanttProject,
  ProjectAlertLevel,
  ProjectPlatform,
  Release,
} from '../types/gantt';
import {
  calculateDurationFromDates,
  calculateEndDateFromDuration,
  collectAllTags,
  collectProjectRollupComments,
  formatDateDisplay,
  formatDateISO,
  getItemEffectiveColor,
  getLatestStatusComment,
  groupItemsByReleaseAndProject,
  normalizePlatform,
  parseDateSafe,
} from '../utils/ganttEngine';
import { checkTaskReleaseCompliance, getReleaseDateSpan } from '../utils/releaseEngine';
import {
  collectAvailableTeams,
  evaluateTableHierarchyFilter,
} from '../utils/tableFilterEngine';
import { getProjectAccent } from '../utils/themeTokens';
import {
  ROW_SELECTED_BG_CLASS,
  ROW_SELECTED_COLORS,
  getChildBandShadow,
  getProjectBandShadow,
  getSelectedFrameShadow,
} from '../utils/rowStyleTokens';
import {
  DEFAULT_GANTT_SEARCH_FIELDS,
  GanttSearchFieldsConfig,
  SearchFilterBar,
  UnifiedRowTypeFilter,
} from './SearchFilterBar';
import { TableStatusBar } from './TableStatusBar';
import {
  AlertLevelBadge,
  CommentsCountBadge,
  ProjectRowHeader,
  ReleaseRowHeader,
  TaskRowHeader,
} from './TableRowPrimitives';
import {
  EntityCommentsDrawer,
  EntityCommentsDrawerTarget,
  formatCommentShortDate,
} from './StatusCommentsPanel';

export type UnifiedViewFormat = 'table' | 'gantt';

type UnifiedColumnKey =
  | 'name'
  | 'release'
  | 'alert'
  | 'platform'
  | 'team'
  | 'startDate'
  | 'endDate'
  | 'duration'
  | 'progress'
  | 'dependencies'
  | 'tags'
  | 'comments'
  | 'notes';

interface UnifiedColumnDef {
  key: UnifiedColumnKey;
  label: string;
  defaultWidth: number;
  minWidth: number;
  locked?: boolean;
}

const UNIFIED_COLUMNS: UnifiedColumnDef[] = [
  { key: 'name', label: 'Elemento', defaultWidth: 340, minWidth: 200, locked: true },
  { key: 'release', label: 'Release', defaultWidth: 108, minWidth: 84 },
  { key: 'alert', label: 'Alerta', defaultWidth: 92, minWidth: 76 },
  { key: 'platform', label: 'Plataforma', defaultWidth: 108, minWidth: 84 },
  { key: 'team', label: 'Equipo', defaultWidth: 118, minWidth: 80 },
  { key: 'startDate', label: 'Inicio', defaultWidth: 104, minWidth: 88 },
  { key: 'endDate', label: 'Fin', defaultWidth: 104, minWidth: 88 },
  { key: 'duration', label: 'Dur.', defaultWidth: 64, minWidth: 52 },
  { key: 'progress', label: 'Progreso', defaultWidth: 102, minWidth: 82 },
  { key: 'dependencies', label: 'Dependencias', defaultWidth: 150, minWidth: 100 },
  { key: 'tags', label: 'Etiquetas', defaultWidth: 150, minWidth: 90 },
  { key: 'comments', label: 'Seguimiento', defaultWidth: 260, minWidth: 180 },
  { key: 'notes', label: 'Notas', defaultWidth: 220, minWidth: 140 },
];

const TABLE_DEFAULT_COLS: UnifiedColumnKey[] = UNIFIED_COLUMNS.map((c) => c.key);
const GANTT_DEFAULT_COLS: UnifiedColumnKey[] = ['name', 'team', 'duration'];

const ROW_HEIGHT = 50;
const HEADER_HEIGHT = 40;
const ROW_HEIGHT_TRANSITION_MS = 180;

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

interface RowTransitionSnapshot {
  anchorRowId: string | null;
  anchorOffsetFromTop: number;
  prevHeights: Map<string, number>;
}

type UnifiedRow =
  | {
      kind: 'release';
      rowId: string;
      nodeKey: string;
      release: Release;
      startDate: string;
      endDate: string;
      violationsCount: number;
      projectsCount: number;
      tasksCount: number;
      hiddenChildrenCount: number;
      isShowingHiddenKids: boolean;
    }
  | {
      kind: 'project';
      rowId: string;
      nodeKey: string;
      project: GanttProject;
      projectIndex: number;
      startDate: string;
      endDate: string;
      duration: number;
      progress: number;
      tasksCount: number;
      milestonesCount: number;
      itemsCount: number;
      hiddenChildrenCount: number;
      isShowingHiddenKids: boolean;
      isContext: boolean;
    }
  | {
      kind: 'item';
      rowId: string;
      item: ComputedGanttItem;
      project: GanttProject;
      projectIndex: number;
      isLastInProject: boolean;
      isContext: boolean;
    };

export interface UnifiedTablePrototypeProps {
  releases: Release[];
  projects: GanttProject[];
  items: ComputedGanttItem[];
  selectedEntity?: FocusEntity | null;
  onSelectEntity?: (entity: FocusEntity) => void;
  onUpdateItem?: (item: GanttItem, autoCascade: boolean) => void;
  onUpdateProject?: (project: GanttProject) => void;
  onExitPrototype?: () => void;
  initialFormat?: UnifiedViewFormat;
}

const InlineClickTextCell: React.FC<{
  value: string;
  placeholder?: string;
  className?: string;
  multiline?: boolean;
  onCommit: (next: string) => void;
}> = ({ value, placeholder = '—', className = '', multiline = false, onCommit }) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const commit = () => {
    const trimmed = draft.trim();
    if (trimmed !== value.trim()) {
      onCommit(trimmed);
    }
    setEditing(false);
  };

  if (editing) {
    return (
      <input
        type="text"
        autoFocus
        value={draft}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          } else if (e.key === 'Escape') {
            setDraft(value);
            setEditing(false);
          }
        }}
        className={`w-full px-1.5 py-0.5 text-xs bg-white dark:bg-zinc-900 border border-indigo-500 rounded-[2px] outline-none ${className}`}
      />
    );
  }

  return (
    <div
      role="textbox"
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation();
        setEditing(true);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setEditing(true);
        }
      }}
      title={value || placeholder}
      className={`w-full px-1.5 py-0.5 rounded-[2px] border border-transparent hover:border-slate-300 dark:hover:border-zinc-700 cursor-text ${
        multiline ? 'whitespace-normal break-words leading-snug' : 'truncate'
      } ${className}`}
    >
      {value || <span className="opacity-45 font-normal">{placeholder}</span>}
    </div>
  );
};

interface StatusCommentsInlineEntry {
  text: string;
  createdAt: string;
  progressBefore?: number;
  progressAfter?: number;
  alertLevelBefore?: ProjectAlertLevel;
  alertLevelAfter?: ProjectAlertLevel;
  sourceCode?: string;
  sourceName?: string;
}

const StatusCommentsInlineCell: React.FC<{
  latest: StatusCommentsInlineEntry | undefined;
  count: number;
  compact: boolean;
  openTestId?: string;
  countTestId?: string;
  rollupOriginTestId?: string;
  onOpen: () => void;
}> = ({ latest, count, compact, openTestId, countTestId, rollupOriginTestId, onOpen }) => {
  if (!latest) {
    return (
      <button
        type="button"
        data-testid={openTestId}
        onClick={(e) => {
          e.stopPropagation();
          onOpen();
        }}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] border border-dashed border-[#E2E2DC] dark:border-zinc-700 text-[11px] text-[#6B6B66] dark:text-zinc-400 hover:text-indigo-700 dark:hover:text-indigo-300 hover:border-indigo-300 dark:hover:border-indigo-700 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/30 transition cursor-pointer"
      >
        <MessageSquare className="w-3 h-3 shrink-0" />
        <span>+ Comentar</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      data-testid={openTestId}
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      className={`w-full text-left flex ${
        compact ? 'items-center' : 'items-start'
      } justify-between gap-2 px-1.5 py-1 rounded-[4px] border border-transparent hover:border-indigo-200 dark:hover:border-indigo-800 hover:bg-indigo-50/70 dark:hover:bg-indigo-950/30 transition cursor-pointer min-w-0`}
      title={latest.text}
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        {!compact && latest.sourceCode && (
          <div
            data-testid={rollupOriginTestId}
            className="inline-flex items-center px-1 py-0 rounded-[2px] bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-[9px] font-mono font-bold text-indigo-700 dark:text-indigo-300 max-w-full truncate"
          >
            {`↳ ${latest.sourceCode}${latest.sourceName ? ` · ${latest.sourceName}` : ''}`}
          </div>
        )}
        <div
          className={`text-[11.5px] text-[#0C0C09] dark:text-zinc-200 leading-snug ${
            compact ? 'truncate' : 'whitespace-pre-wrap break-words'
          }`}
        >
          {latest.text}
        </div>
        {!compact && (
          <div className="flex items-center gap-1.5 flex-wrap font-mono text-[9.5px] text-[#6B6B66] dark:text-zinc-400">
            <span>{formatCommentShortDate(latest.createdAt)}</span>
            {latest.progressAfter !== undefined && (
              <span className="px-1 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-bold">
                {`${latest.progressBefore ?? 0}%→${latest.progressAfter}%`}
              </span>
            )}
            {latest.alertLevelAfter !== undefined && (
              <span className="px-1 rounded bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 font-bold">
                {`N${latest.alertLevelBefore ?? 0}→N${latest.alertLevelAfter}`}
              </span>
            )}
          </div>
        )}
      </div>
      <CommentsCountBadge count={count} testId={countTestId} />
    </button>
  );
};

/**
 * Isolated prototype demonstrating a single unified table that switches format
 * instantaneously between full spreadsheet ("Tabla") and split Timeline ("Cronograma")
 * without unmounting rows, losing filters, or duplicating state.
 */
export const UnifiedTablePrototype: React.FC<UnifiedTablePrototypeProps> = ({
  releases,
  projects,
  items,
  selectedEntity = null,
  onSelectEntity,
  onUpdateItem,
  onUpdateProject,
  onExitPrototype,
  initialFormat = 'gantt',
}) => {
  const [viewFormat, setViewFormat] = useState<UnifiedViewFormat>(initialFormat);
  const [multilineInTable, setMultilineInTable] = useState<boolean>(true);
  const [dayWidth, setDayWidth] = useState<number>(20);
  const [splitPaneWidth, setSplitPaneWidth] = useState<number>(540);
  const [showColumnsMenu, setShowColumnsMenu] = useState<boolean>(false);

  // Per-format visible column sets (single shared catalog of 12 columns!)
  const [visibleColsByFormat, setVisibleColsByFormat] = useState<
    Record<UnifiedViewFormat, UnifiedColumnKey[]>
  >({
    table: TABLE_DEFAULT_COLS,
    gantt: GANTT_DEFAULT_COLS,
  });

  const [colWidths, setColWidths] = useState<Record<UnifiedColumnKey, number>>(() => {
    const map = {} as Record<UnifiedColumnKey, number>;
    for (const c of UNIFIED_COLUMNS) map[c.key] = c.defaultWidth;
    return map;
  });

  // Single unified filter state (shared across both formats with 0 sync layer!)
  const [searchQuery, setSearchQuery] = useState('');
  const [excludeQuery, setExcludeQuery] = useState('');
  const [searchFields, setSearchFields] = useState<GanttSearchFieldsConfig>({
    ...DEFAULT_GANTT_SEARCH_FIELDS,
  });
  const [selectedType, setSelectedType] = useState<UnifiedRowTypeFilter>('all');
  const [selectedPlatform, setSelectedPlatform] = useState<'all' | ProjectPlatform>('all');
  const [selectedAlert, setSelectedAlert] = useState<'all' | ProjectAlertLevel>('all');
  const [selectedRelease, setSelectedRelease] = useState<string>('all');
  const [selectedTeam, setSelectedTeam] = useState<string>('all');
  const [selectedTag, setSelectedTag] = useState<string>('all');
  const [showSubtasksOnFilter, setShowSubtasksOnFilter] = useState<boolean>(false);
  const [activeSavedFilterId, setActiveSavedFilterId] = useState<string | null>(null);

  // Tree collapse & +N filtered context expansion
  const [collapsedNodes, setCollapsedNodes] = useState<Set<string>>(() => new Set());
  const [expandedFilteredNodes, setExpandedFilteredNodes] = useState<Set<string>>(() => new Set());
  const [commentsDrawerTarget, setCommentsDrawerTarget] =
    useState<EntityCommentsDrawerTarget | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const timelineScrollRef = useRef<HTMLDivElement>(null);
  const columnsMenuRef = useRef<HTMLDivElement>(null);
  const pendingRowTransitionRef = useRef<RowTransitionSnapshot | null>(null);
  const rowAnimTimerRef = useRef<number | null>(null);
  const animatedElsRef = useRef<HTMLElement[]>([]);

  const isFixedRowHeight = viewFormat === 'gantt' || !multilineInTable;

  const captureRowTransitionSnapshot = useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const containerRect = container.getBoundingClientRect();
    const visibleTopEdge = containerRect.top + HEADER_HEIGHT;
    const rowEls = Array.from(container.querySelectorAll<HTMLElement>('[data-proto-row]'));

    let anchorRowId: string | null = null;
    let anchorOffsetFromTop = HEADER_HEIGHT;
    let anchorIndex = -1;
    const prevHeights = new Map<string, number>();

    for (let i = 0; i < rowEls.length; i++) {
      const el = rowEls[i];
      const rowId = el.dataset.protoRow;
      if (!rowId) continue;
      const rect = el.getBoundingClientRect();
      if (anchorIndex === -1 && rect.bottom > visibleTopEdge + 2) {
        anchorIndex = i;
        anchorRowId = rowId;
        anchorOffsetFromTop = rect.top - containerRect.top;
      }
      // Capture heights only from the anchor row downward within the viewport
      // so rows above the anchor snap silently under scroll-anchor compensation
      if (anchorIndex !== -1 && rect.top <= containerRect.bottom + ROW_HEIGHT) {
        prevHeights.set(rowId, rect.height);
      }
    }

    pendingRowTransitionRef.current = {
      anchorRowId,
      anchorOffsetFromTop,
      prevHeights,
    };
  }, []);

  const switchViewFormat = useCallback(
    (next: UnifiedViewFormat) => {
      if (next === viewFormat) return;
      captureRowTransitionSnapshot();
      setViewFormat(next);
    },
    [viewFormat, captureRowTransitionSnapshot]
  );

  const toggleMultiline = useCallback(() => {
    captureRowTransitionSnapshot();
    setMultilineInTable((v) => !v);
  }, [captureRowTransitionSnapshot]);

  // Keep the visible anchor row pinned (0px vertical jump) and smoothly FLIP-animate
  // height transitions (180ms) for visible rows when toggling Tabla <-> Cronograma or Multilínea.
  useIsomorphicLayoutEffect(() => {
    const snapshot = pendingRowTransitionRef.current;
    if (!snapshot) return;
    pendingRowTransitionRef.current = null;

    if (rowAnimTimerRef.current !== null) {
      window.clearTimeout(rowAnimTimerRef.current);
      rowAnimTimerRef.current = null;
    }

    // Reset any in-flight inline animation styles so the DOM reflects true post-render heights
    if (animatedElsRef.current.length > 0) {
      for (const el of animatedElsRef.current) {
        el.style.transition = '';
        el.style.overflow = '';
        el.style.height = isFixedRowHeight ? `${ROW_HEIGHT}px` : '';
      }
      animatedElsRef.current = [];
    }

    const container = scrollContainerRef.current;
    if (!container) return;

    const rowEls = Array.from(container.querySelectorAll<HTMLElement>('[data-proto-row]'));
    const rowById = new Map<string, HTMLElement>();
    for (const el of rowEls) {
      if (el.dataset.protoRow) rowById.set(el.dataset.protoRow, el);
    }

    // 1. Scroll-anchor compensation: pin the first visible row to the exact same Y pixel
    if (snapshot.anchorRowId) {
      const anchorEl = rowById.get(snapshot.anchorRowId);
      if (anchorEl) {
        const containerRect = container.getBoundingClientRect();
        const newOffsetFromTop = anchorEl.getBoundingClientRect().top - containerRect.top;
        const delta = newOffsetFromTop - snapshot.anchorOffsetFromTop;
        if (Math.abs(delta) > 0.5) {
          container.scrollTop += delta;
        }
      }
    }

    // Respect prefers-reduced-motion (keep scroll anchor, skip height animation)
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    // 2. Measure target heights and collect visible rows whose height actually changed
    const animating: { el: HTMLElement; prevHeight: number; nextHeight: number }[] = [];
    for (const [rowId, prevHeight] of snapshot.prevHeights.entries()) {
      const el = rowById.get(rowId);
      if (!el) continue;
      const nextHeight = el.getBoundingClientRect().height;
      if (Math.abs(prevHeight - nextHeight) > 0.75) {
        animating.push({ el, prevHeight, nextHeight });
      }
    }

    if (animating.length === 0) return;

    // 3. Batch-write start state, force one reflow, then transition to target heights
    for (const { el, prevHeight } of animating) {
      el.style.transition = 'none';
      el.style.overflow = 'hidden';
      el.style.height = `${prevHeight}px`;
    }
    void container.offsetHeight;

    for (const { el, nextHeight } of animating) {
      el.style.transition = `height ${ROW_HEIGHT_TRANSITION_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`;
      el.style.height = `${nextHeight}px`;
    }

    animatedElsRef.current = animating.map((a) => a.el);
    rowAnimTimerRef.current = window.setTimeout(() => {
      for (const el of animatedElsRef.current) {
        el.style.transition = '';
        el.style.overflow = '';
        el.style.height = isFixedRowHeight ? `${ROW_HEIGHT}px` : '';
      }
      animatedElsRef.current = [];
      rowAnimTimerRef.current = null;
    }, ROW_HEIGHT_TRANSITION_MS + 25);
  }, [viewFormat, multilineInTable, isFixedRowHeight]);

  useEffect(() => {
    return () => {
      if (rowAnimTimerRef.current !== null) {
        window.clearTimeout(rowAnimTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!showColumnsMenu) return;
    const onOutside = (e: MouseEvent) => {
      if (columnsMenuRef.current && !columnsMenuRef.current.contains(e.target as Node)) {
        setShowColumnsMenu(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [showColumnsMenu]);

  // Press T to flip format instantaneously without unmounting!
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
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
      if (!e.metaKey && !e.ctrlKey && !e.altKey && (e.key === 't' || e.key === 'T')) {
        e.preventDefault();
        switchViewFormat(viewFormat === 'gantt' ? 'table' : 'gantt');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [viewFormat, switchViewFormat]);

  const availableTeams = useMemo(() => collectAvailableTeams(items), [items]);
  const availableTags = useMemo(() => collectAllTags(projects, items), [projects, items]);
  const itemById = useMemo(() => new Map(items.map((it) => [it.id, it])), [items]);
  const releaseById = useMemo(() => new Map(releases.map((r) => [r.id, r])), [releases]);
  const itemsByProjectId = useMemo(() => {
    const map = new Map<string, ComputedGanttItem[]>();
    for (const it of items) {
      if (!it.projectId) continue;
      const list = map.get(it.projectId);
      if (list) list.push(it);
      else map.set(it.projectId, [it]);
    }
    return map;
  }, [items]);

  // Single unified filtering & counting engine!
  const hierarchyFilter = useMemo(
    () =>
      evaluateTableHierarchyFilter({
        releases,
        projects,
        items,
        criteria: {
          typeFilter: selectedType,
          releaseCode: selectedRelease,
          team: selectedTeam,
          tag: selectedTag,
          alertLevel: selectedAlert,
          platform: selectedPlatform,
          searchQuery,
          excludeQuery,
          searchFields,
          showSubtasksOnFilter,
          showParentsOnFilter: true,
        },
      }),
    [
      releases,
      projects,
      items,
      selectedType,
      selectedRelease,
      selectedTeam,
      selectedTag,
      selectedAlert,
      selectedPlatform,
      searchQuery,
      excludeQuery,
      searchFields,
      showSubtasksOnFilter,
    ]
  );

  const allReleaseGroups = useMemo(
    () => groupItemsByReleaseAndProject(items, projects, releases),
    [items, projects, releases]
  );

  // Build ONE unified row list consumed by BOTH left table columns and right Timeline!
  const unifiedRows = useMemo<UnifiedRow[]>(() => {
    const rows: UnifiedRow[] = [];
    const hasFilters = hierarchyFilter.hasActiveFilters;

    for (const rg of allReleaseGroups) {
      const relId = rg.release.id;
      if (hasFilters && !hierarchyFilter.matchedReleaseIds.has(relId)) continue;

      const relNodeKey = `rel:${relId}`;
      const isRelCollapsed = collapsedNodes.has(relNodeKey);
      const matchedProjects = rg.projectGroups.filter((pg) =>
        hierarchyFilter.matchedProjectIds.has(pg.project.id)
      );
      const hiddenProjects = hasFilters
        ? rg.projectGroups.filter((pg) => !hierarchyFilter.matchedProjectIds.has(pg.project.id))
        : [];
      const isShowingHiddenRelKids =
        hasFilters && expandedFilteredNodes.has(relNodeKey) && !isRelCollapsed;

      const relMetrics = hierarchyFilter.releaseMetricsById.get(relId);
      rows.push({
        kind: 'release',
        rowId: `release:${relId}`,
        nodeKey: relNodeKey,
        release: rg.release,
        startDate: rg.startDate,
        endDate: rg.endDate,
        violationsCount: hasFilters ? relMetrics?.violationsCount ?? 0 : rg.violationsCount,
        projectsCount: hasFilters ? relMetrics?.projectsCount ?? 0 : rg.projectGroups.length,
        tasksCount: hasFilters ? relMetrics?.tasksCount ?? 0 : rg.tasksCount,
        hiddenChildrenCount: hiddenProjects.length,
        isShowingHiddenKids: isShowingHiddenRelKids,
      });

      if (isRelCollapsed) continue;
      if (selectedType === 'RELEASE' && !isShowingHiddenRelKids) continue;

      const projectsToRender = [
        ...(selectedType === 'RELEASE'
          ? []
          : matchedProjects.map((pg) => ({ pg, isContext: false }))),
        ...(isShowingHiddenRelKids ? hiddenProjects.map((pg) => ({ pg, isContext: true })) : []),
      ];

      for (const { pg, isContext: isProjContext } of projectsToRender) {
        const projNodeKey = `proj:${pg.project.id}`;
        const isProjCollapsed = collapsedNodes.has(projNodeKey);
        const matchedItems =
          selectedType === 'PROYECTO' || isProjContext
            ? []
            : pg.items.filter((it) => hierarchyFilter.matchedItemIds.has(it.id));
        const matchedItemIdSet = new Set(matchedItems.map((it) => it.id));
        const hiddenItems = hasFilters
          ? pg.items.filter((it) => !matchedItemIdSet.has(it.id))
          : [];
        const isShowingHiddenProjKids =
          hasFilters && expandedFilteredNodes.has(projNodeKey) && !isProjCollapsed;

        rows.push({
          kind: 'project',
          rowId: `proj:${pg.project.id}`,
          nodeKey: projNodeKey,
          project: pg.project,
          projectIndex: pg.projectIndex,
          startDate: pg.startDate,
          endDate: pg.endDate,
          duration: pg.duration,
          progress: pg.progress,
          tasksCount: pg.tasksCount,
          milestonesCount: pg.milestonesCount,
          itemsCount: pg.items.length,
          hiddenChildrenCount: hiddenItems.length,
          isShowingHiddenKids: isShowingHiddenProjKids,
          isContext: isProjContext,
        });

        if (isProjCollapsed) continue;
        if (selectedType === 'PROYECTO' && !isShowingHiddenProjKids) continue;

        const itemsToRender = pg.items.filter(
          (it) => matchedItemIdSet.has(it.id) || isShowingHiddenProjKids
        );
        itemsToRender.forEach((it, idx) => {
          rows.push({
            kind: 'item',
            rowId: it.id,
            item: it,
            project: pg.project,
            projectIndex: pg.projectIndex,
            isLastInProject: idx === itemsToRender.length - 1,
            isContext: !matchedItemIdSet.has(it.id),
          });
        });
      }
    }

    return rows;
  }, [
    allReleaseGroups,
    hierarchyFilter,
    collapsedNodes,
    expandedFilteredNodes,
    selectedType,
  ]);

  const activeColKeys = visibleColsByFormat[viewFormat];
  const hasAlertCol = activeColKeys.includes('alert');
  const hasCommentsCol = activeColKeys.includes('comments');
  const visibleCols = useMemo(
    () => UNIFIED_COLUMNS.filter((c) => activeColKeys.includes(c.key)),
    [activeColKeys]
  );
  const totalTableWidth = useMemo(
    () => visibleCols.reduce((sum, c) => sum + colWidths[c.key], 0),
    [visibleCols, colWidths]
  );

  // Timeline date range calculation
  const timelineRange = useMemo(() => {
    let minD: Date | null = null;
    let maxD: Date | null = null;
    const consider = (s?: string) => {
      if (!s) return;
      const d = parseDateSafe(s);
      if (isNaN(d.getTime())) return;
      if (!minD || d < minD) minD = d;
      if (!maxD || d > maxD) maxD = d;
    };
    for (const r of unifiedRows) {
      if (r.kind === 'release' || r.kind === 'project') {
        consider(r.startDate);
        consider(r.endDate);
      } else {
        consider(r.item.startDate);
        consider(r.item.endDate);
      }
    }
    const today = new Date();
    const start = addDays(minD || today, -14);
    const end = addDays(maxD || addDays(today, 90), 30);
    const totalDays = Math.max(45, differenceInCalendarDays(end, start) + 1);
    return { start, end, totalDays };
  }, [unifiedRows]);

  const timelineWidth = timelineRange.totalDays * dayWidth;
  const dateToX = (dateStr: string) =>
    differenceInCalendarDays(parseDateSafe(dateStr), timelineRange.start) * dayWidth;

  const monthSegments = useMemo(() => {
    const segs: { key: string; label: string; left: number; width: number }[] = [];
    let cur = new Date(timelineRange.start.getFullYear(), timelineRange.start.getMonth(), 1);
    while (cur <= timelineRange.end) {
      const nextMonth = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
      const segStart = cur < timelineRange.start ? timelineRange.start : cur;
      const segEnd = nextMonth > timelineRange.end ? addDays(timelineRange.end, 1) : nextMonth;
      const days = Math.max(0, differenceInCalendarDays(segEnd, segStart));
      if (days > 0) {
        segs.push({
          key: `${cur.getFullYear()}-${cur.getMonth()}`,
          label: format(cur, 'MMM yyyy', { locale: es }).toUpperCase(),
          left: differenceInCalendarDays(segStart, timelineRange.start) * dayWidth,
          width: days * dayWidth,
        });
      }
      cur = nextMonth;
    }
    return segs;
  }, [timelineRange, dayWidth]);

  const todayX = useMemo(() => {
    const todayIso = formatDateISO(new Date());
    const x = dateToX(todayIso);
    return x >= 0 && x <= timelineWidth ? x : null;
  }, [timelineRange, dayWidth, timelineWidth]);

  // Precompute item row indices for SVG dependency arrows
  const itemRowIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    unifiedRows.forEach((r, idx) => {
      if (r.kind === 'item') map.set(r.item.id, idx);
    });
    return map;
  }, [unifiedRows]);

  const toggleCollapseNode = (nodeKey: string) => {
    setCollapsedNodes((prev) => {
      const next = new Set(prev);
      if (next.has(nodeKey)) next.delete(nodeKey);
      else next.add(nodeKey);
      return next;
    });
  };

  const toggleExpandFilteredNode = (nodeKey: string) => {
    setExpandedFilteredNodes((prev) => {
      const next = new Set(prev);
      if (next.has(nodeKey)) next.delete(nodeKey);
      else next.add(nodeKey);
      return next;
    });
  };

  const toggleColumn = (key: UnifiedColumnKey) => {
    if (key === 'name') return;
    setVisibleColsByFormat((prev) => {
      const current = prev[viewFormat];
      const next = current.includes(key)
        ? current.filter((k) => k !== key)
        : [...current, key];
      return { ...prev, [viewFormat]: next };
    });
  };

  const startResizeColumn = (key: UnifiedColumnKey, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startW = colWidths[key];
    const minW = UNIFIED_COLUMNS.find((c) => c.key === key)?.minWidth || 60;
    const onMove = (ev: MouseEvent) => {
      setColWidths((prev) => ({
        ...prev,
        [key]: Math.max(minW, Math.round(startW + (ev.clientX - startX))),
      }));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startResizeSplitPane = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = splitPaneWidth;
    const onMove = (ev: MouseEvent) => {
      setSplitPaneWidth(Math.max(280, Math.min(960, Math.round(startW + (ev.clientX - startX)))));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const scrollToToday = () => {
    if (todayX === null || !timelineScrollRef.current) return;
    timelineScrollRef.current.scrollTo({
      left: Math.max(0, todayX - 240),
      behavior: 'smooth',
    });
  };

  return (
    <div
      data-testid="unified-table-prototype"
      data-view-format={viewFormat}
      className="flex flex-col flex-1 min-h-0 bg-white dark:bg-[#0C0C09] select-none"
    >
      {/* Top Prototype Toolbar — fixed single-line height so format switches never shift the grid */}
      <div
        data-testid="prototype-toolbar"
        className="h-[42px] px-3 border-b border-[#E2E2DC] dark:border-zinc-800 bg-[#F4F4F1]/80 dark:bg-zinc-900/90 flex items-center justify-between gap-2 flex-nowrap shrink-0"
      >
        <div className="flex items-center gap-2 min-w-0 flex-1 flex-nowrap">
          {/* Prototype badge */}
          <span
            data-testid="prototype-lab-badge"
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] bg-indigo-600 text-white text-[10px] font-mono font-bold tracking-tight shrink-0"
            title="Prototipo aislado (LAB · Tabla Única): usa una única tabla que cambia de formato sin desmontar el componente ni duplicar estado"
          >
            <FlaskConical className="w-3 h-3 shrink-0" />
            <span>LAB</span>
          </span>

          {/* Instant Format Toggle: Tabla <-> Cronograma (NO unmount!) */}
          <div
            data-testid="prototype-format-toggle"
            className="inline-flex items-center rounded-[4px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-900 overflow-hidden shrink-0"
          >
            <button
              type="button"
              data-testid="prototype-mode-table-btn"
              onClick={() => switchViewFormat('table')}
              className={`px-2 py-1 text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer ${
                viewFormat === 'table'
                  ? 'bg-[#0C0C09] text-white dark:bg-zinc-100 dark:text-[#0C0C09]'
                  : 'text-[#0C0C09] dark:text-zinc-300 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800'
              }`}
              title="Formato Tabla completa (atajo: T)"
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>Tabla</span>
            </button>
            <div className="w-px h-4 bg-[#E2E2DC] dark:bg-zinc-700" />
            <button
              type="button"
              data-testid="prototype-mode-gantt-btn"
              onClick={() => switchViewFormat('gantt')}
              className={`px-2 py-1 text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer ${
                viewFormat === 'gantt'
                  ? 'bg-[#0C0C09] text-white dark:bg-zinc-100 dark:text-[#0C0C09]'
                  : 'text-[#0C0C09] dark:text-zinc-300 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800'
              }`}
              title="Formato Tabla + Timeline (atajo: T)"
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Cronograma</span>
            </button>
          </div>

          <div className="h-4 w-px bg-[#E2E2DC] dark:bg-zinc-800 shrink-0 hidden sm:block" />

          {/* Exact same shared SearchFilterBar */}
          <SearchFilterBar
            testIdPrefix="table"
            searchQuery={searchQuery}
            onChangeSearchQuery={setSearchQuery}
            excludeQuery={excludeQuery}
            onChangeExcludeQuery={setExcludeQuery}
            searchFields={searchFields}
            onChangeSearchFields={setSearchFields}
            selectedType={selectedType}
            onChangeSelectedType={setSelectedType}
            selectedPlatform={selectedPlatform}
            onChangeSelectedPlatform={setSelectedPlatform}
            selectedAlert={selectedAlert}
            onChangeSelectedAlert={setSelectedAlert}
            releases={releases}
            selectedRelease={selectedRelease}
            onChangeSelectedRelease={setSelectedRelease}
            teams={availableTeams}
            selectedTeam={selectedTeam}
            onChangeSelectedTeam={setSelectedTeam}
            tags={availableTags}
            selectedTag={selectedTag}
            onChangeSelectedTag={setSelectedTag}
            showSubtasksOnFilter={showSubtasksOnFilter}
            onChangeShowSubtasksOnFilter={setShowSubtasksOnFilter}
            showParentsOnFilter={true}
            showParentsReadOnly={true}
            enableBuiltInSavedFilters={true}
            initialBuiltInActiveFilterId={activeSavedFilterId}
            onBuiltInActiveFilterIdChange={setActiveSavedFilterId}
            hideActiveChips={true}
            onClearFilters={() => {
              setSearchQuery('');
              setExcludeQuery('');
              setSelectedType('all');
              setSelectedPlatform('all');
              setSelectedAlert('all');
              setSelectedRelease('all');
              setSelectedTeam('all');
              setSelectedTag('all');
              setShowSubtasksOnFilter(false);
              setSearchFields({ ...DEFAULT_GANTT_SEARCH_FIELDS });
              setActiveSavedFilterId(null);
            }}
          />
        </div>

        {/* Right Controls: Column Picker + Mode-specific Controls + Exit Lab */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Unified Column Picker (works identically in BOTH Tabla and Cronograma!) */}
          <div ref={columnsMenuRef} className="relative">
            <button
              type="button"
              data-testid="prototype-columns-btn"
              onClick={() => setShowColumnsMenu((v) => !v)}
              className="h-7 px-2 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[#0C0C09] dark:text-zinc-200 hover:border-[#0C0C09] dark:hover:border-zinc-500 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
              title="Elegir columnas visibles en este formato"
            >
              <Columns className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>{`${visibleCols.length}/${UNIFIED_COLUMNS.length} cols`}</span>
            </button>
            {showColumnsMenu && (
              <div className="absolute right-0 top-full mt-1.5 w-56 rounded-[6px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-xl z-50 p-2 space-y-1.5">
                <div className="flex items-center justify-between px-1 pb-1 border-b border-[#E2E2DC] dark:border-zinc-800">
                  <span className="text-[10px] font-mono font-bold uppercase text-[#6B6B66] dark:text-zinc-400">
                    Columnas ({viewFormat === 'gantt' ? 'Crono' : 'Tabla'})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setVisibleColsByFormat((prev) => ({
                        ...prev,
                        [viewFormat]:
                          viewFormat === 'gantt' ? GANTT_DEFAULT_COLS : TABLE_DEFAULT_COLS,
                      }))
                    }
                    className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    Restablecer
                  </button>
                </div>
                <div className="max-h-64 overflow-y-auto space-y-0.5">
                  {UNIFIED_COLUMNS.map((col) => {
                    const checked = activeColKeys.includes(col.key);
                    return (
                      <label
                        key={col.key}
                        className={`flex items-center gap-2 px-1.5 py-1 rounded text-xs ${
                          col.locked
                            ? 'opacity-60 cursor-not-allowed'
                            : 'hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={col.locked}
                          onChange={() => toggleColumn(col.key)}
                          className="rounded accent-indigo-600"
                        />
                        <span className="text-[#0C0C09] dark:text-zinc-200">{col.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {viewFormat === 'table' ? (
            <button
              type="button"
              data-testid="prototype-multiline-toggle"
              onClick={toggleMultiline}
              className={`h-7 px-2 rounded-[4px] border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition ${
                multilineInTable
                  ? 'bg-[#0C0C09] text-white border-[#0C0C09] dark:bg-zinc-100 dark:text-[#0C0C09]'
                  : 'bg-white dark:bg-zinc-900 text-[#6B6B66] dark:text-zinc-400 border-[#E2E2DC] dark:border-zinc-700'
              }`}
              title="En modo Tabla las filas pueden crecer en multilínea; al cambiar a Cronograma vuelven a 50px fijos con animación"
            >
              <WrapText className="w-3.5 h-3.5" />
              <span className="hidden md:inline">
                {multilineInTable ? 'Multilínea' : '50px fijo'}
              </span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-1">
              <div className="inline-flex items-center rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 overflow-hidden h-7">
                <button
                  type="button"
                  onClick={() => setDayWidth((w) => Math.max(8, w - 4))}
                  className="px-1.5 h-full hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer"
                  title="Alejar zoom"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="px-1.5 text-[10px] font-mono text-[#6B6B66] dark:text-zinc-400">
                  {dayWidth}px
                </span>
                <button
                  type="button"
                  onClick={() => setDayWidth((w) => Math.min(48, w + 4))}
                  className="px-1.5 h-full hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer"
                  title="Acercar zoom"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
              <button
                type="button"
                onClick={scrollToToday}
                className="h-7 px-2 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:border-[#0C0C09] dark:hover:border-zinc-500 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                title="Ir a hoy en el Timeline"
              >
                <Target className="w-3.5 h-3.5 text-rose-600" />
                <span className="hidden md:inline">Hoy</span>
              </button>
            </div>
          )}

          {onExitPrototype && (
            <button
              type="button"
              data-testid="prototype-exit-btn"
              onClick={onExitPrototype}
              className="h-7 px-2 rounded-[4px] border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition"
              title="Volver a la vista clásica"
            >
              <X className="w-3.5 h-3.5" />
              <span>Salir</span>
            </button>
          )}
        </div>
      </div>

      {/* SINGLE SHARED VERTICAL SCROLL CONTAINER — Left Table + Optional Right Timeline stay 100% synced natively */}
      <div
        ref={scrollContainerRef}
        data-testid="prototype-scroll-container"
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden flex items-start bg-white dark:bg-[#0C0C09]"
      >
        {/* LEFT PANE: Unified Flex-Grid Data Table (100% width in Tabla mode, resizable split pane in Cronograma mode) */}
        <div
          style={viewFormat === 'gantt' ? { width: splitPaneWidth, flexShrink: 0 } : undefined}
          className={`${viewFormat === 'table' ? 'flex-1 min-w-0' : 'shrink-0'} overflow-x-auto`}
        >
          <div style={{ minWidth: totalTableWidth }}>
            {/* Sticky 40px Column Header */}
            <div
              style={{ height: HEADER_HEIGHT }}
              className="sticky top-0 z-30 flex items-stretch bg-[#F4F4F1] dark:bg-zinc-900 border-b border-[#0C0C09]/20 dark:border-zinc-700 text-[10px] font-mono font-bold uppercase tracking-wider text-[#6B6B66] dark:text-zinc-400"
            >
              {visibleCols.map((col) => (
                <div
                  key={col.key}
                  style={{ width: colWidths[col.key] }}
                  className="relative shrink-0 flex items-center px-3 border-r border-[#E2E2DC] dark:border-zinc-800 truncate"
                >
                  <span className="truncate">{col.label}</span>
                  <div
                    onMouseDown={(e) => startResizeColumn(col.key, e)}
                    className="absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-indigo-500/60 transition-colors"
                    title="Arrastra para redimensionar columna"
                  />
                </div>
              ))}
            </div>

            {/* Unified Rows */}
            {unifiedRows.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#6B6B66] dark:text-zinc-400">
                No hay elementos que coincidan con los filtros actuales.
              </div>
            ) : (
              unifiedRows.map((row) => {
                if (row.kind === 'release') {
                  const isSelected =
                    selectedEntity?.type === 'release' && selectedEntity.id === row.release.id;
                  return (
                    <div
                      key={row.rowId}
                      data-proto-row={row.rowId}
                      onClick={() =>
                        onSelectEntity?.({
                          type: 'release',
                          id: row.release.id,
                          name: row.release.name || row.release.code,
                        })
                      }
                      style={{
                        height: ROW_HEIGHT,
                        ...(isSelected
                          ? { boxShadow: getSelectedFrameShadow(ROW_SELECTED_COLORS.release) }
                          : {}),
                      }}
                      className={`group/release flex items-stretch border-b border-[#0C0C09] dark:border-zinc-700 cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[#1E1B4B] text-white dark:bg-indigo-200 dark:text-[#0C0C09]'
                          : 'bg-[#0C0C09] text-white dark:bg-zinc-100 dark:text-[#0C0C09] hover:bg-[#1C1C18] dark:hover:bg-zinc-200'
                      }`}
                    >
                      {visibleCols.map((col) => {
                        if (col.key === 'name') {
                          return (
                            <div
                              key={col.key}
                              style={{ width: colWidths[col.key] }}
                              className="shrink-0 px-3 flex items-center border-r border-white/15 dark:border-zinc-300 min-w-0"
                            >
                              <ReleaseRowHeader
                                releaseId={row.release.id}
                                releaseCode={row.release.code}
                                releaseName={row.release.name}
                                isCollapsed={collapsedNodes.has(row.nodeKey)}
                                onToggleCollapse={() => toggleCollapseNode(row.nodeKey)}
                                toggleTestId={`proto-toggle-${row.nodeKey}`}
                                violationsCount={row.violationsCount}
                                violationsTestId={`proto-viol-${row.release.code}`}
                                projectsCount={row.projectsCount}
                                tasksCount={row.tasksCount}
                                projCountTestId={`proto-proj-count-${row.release.id}`}
                                hiddenChildrenCount={row.hiddenChildrenCount}
                                isShowingHiddenKids={row.isShowingHiddenKids}
                                expandHiddenTestId={`proto-expand-${row.nodeKey}`}
                                onToggleExpandHidden={() => toggleExpandFilteredNode(row.nodeKey)}
                                className="flex-1"
                              />
                            </div>
                          );
                        }
                        if (col.key === 'release') {
                          return (
                            <div
                              key={col.key}
                              style={{ width: colWidths[col.key] }}
                              className="shrink-0 px-3 flex items-center font-mono text-[10.5px] font-bold border-r border-white/15 dark:border-zinc-300"
                            >
                              {row.release.code}
                            </div>
                          );
                        }
                        if (col.key === 'startDate') {
                          return (
                            <div
                              key={col.key}
                              style={{ width: colWidths[col.key] }}
                              className="shrink-0 px-3 flex items-center font-mono text-[10.5px] opacity-85 border-r border-white/15 dark:border-zinc-300"
                            >
                              {formatDateDisplay(row.startDate, 'dd/MM/yy')}
                            </div>
                          );
                        }
                        if (col.key === 'endDate') {
                          return (
                            <div
                              key={col.key}
                              style={{ width: colWidths[col.key] }}
                              className="shrink-0 px-3 flex items-center font-mono text-[10.5px] opacity-85 border-r border-white/15 dark:border-zinc-300"
                            >
                              {formatDateDisplay(row.endDate, 'dd/MM/yy')}
                            </div>
                          );
                        }
                        return (
                          <div
                            key={col.key}
                            style={{ width: colWidths[col.key] }}
                            className="shrink-0 px-3 flex items-center text-[10px] opacity-40 border-r border-white/15 dark:border-zinc-300"
                          >
                            —
                          </div>
                        );
                      })}
                    </div>
                  );
                }

                if (row.kind === 'project') {
                  const isSelected =
                    selectedEntity?.type === 'project' && selectedEntity.id === row.project.id;
                  const accent = getProjectAccent(row.project.color);
                  const projRel = row.project.releaseId
                    ? releaseById.get(row.project.releaseId)
                    : undefined;
                  const projAlert = (row.project.alertLevel ?? 0) as ProjectAlertLevel;
                  const projCommentsCount = row.project.statusComments?.length ?? 0;

                  return (
                    <div
                      key={row.rowId}
                      data-proto-row={row.rowId}
                      onClick={() =>
                        onSelectEntity?.({
                          type: 'project',
                          id: row.project.id,
                          name: row.project.name,
                        })
                      }
                      style={{
                        ...(isFixedRowHeight ? { height: ROW_HEIGHT } : { minHeight: ROW_HEIGHT }),
                        boxShadow: isSelected
                          ? getSelectedFrameShadow(ROW_SELECTED_COLORS.item)
                          : getProjectBandShadow(accent.hex),
                        ...(!isSelected ? { backgroundColor: `rgba(${accent.rgb}, 0.07)` } : {}),
                      }}
                      className={`group flex items-stretch border-b border-[#E2E2DC] dark:border-zinc-800 cursor-pointer transition-colors ${
                        isSelected
                          ? ROW_SELECTED_BG_CLASS
                          : 'hover:bg-indigo-50/70 dark:hover:bg-indigo-950/30'
                      }`}
                    >
                      {visibleCols.map((col) => {
                        if (col.key === 'name') {
                          return (
                            <div
                              key={col.key}
                              style={{ width: colWidths[col.key] }}
                              className="shrink-0 px-3 flex items-center border-r border-[#E2E2DC] dark:border-zinc-800 min-w-0"
                            >
                              <ProjectRowHeader
                                showDragHandle={true}
                                showCollapseToggle={row.itemsCount > 0}
                                isCollapsed={collapsedNodes.has(row.nodeKey)}
                                collapseColorHex={accent.hex}
                                onToggleCollapse={() => toggleCollapseNode(row.nodeKey)}
                                idBadge={{
                                  label: `P${row.projectIndex}`,
                                  badgeBgClass: accent.badgeBg,
                                  progress: row.progress,
                                }}
                                nameSlot={
                                  <div className="flex-1 min-w-0">
                                    <InlineClickTextCell
                                      value={row.project.name}
                                      className="font-bold text-xs text-[#0C0C09] dark:text-zinc-100"
                                      multiline={!isFixedRowHeight}
                                      onCommit={(next) =>
                                        onUpdateProject?.({
                                          ...row.project,
                                          name: next || row.project.name,
                                        })
                                      }
                                    />
                                  </div>
                                }
                                hiddenChildrenCount={row.hiddenChildrenCount}
                                isShowingHiddenKids={row.isShowingHiddenKids}
                                expandHiddenTestId={`proto-expand-${row.nodeKey}`}
                                onToggleExpandHidden={() => toggleExpandFilteredNode(row.nodeKey)}
                                trailingSlot={
                                  !hasAlertCol || !hasCommentsCol ? (
                                    <div className="flex items-center gap-1 shrink-0">
                                      {!hasAlertCol && (
                                        <AlertLevelBadge
                                          level={projAlert}
                                          titleHint="clic para cambiar nivel"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            const next = ((projAlert + 1) % 4) as ProjectAlertLevel;
                                            onUpdateProject?.({ ...row.project, alertLevel: next });
                                          }}
                                        />
                                      )}
                                      {!hasCommentsCol && (
                                        <CommentsCountBadge
                                          count={projCommentsCount}
                                          ariaLabel="Seguimiento del proyecto"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setCommentsDrawerTarget({
                                              entityType: 'project',
                                              id: row.project.id,
                                              code: `P${row.projectIndex}`,
                                              defaultScope:
                                                collapsedNodes.has(row.nodeKey) ||
                                                selectedType === 'PROYECTO'
                                                  ? 'all'
                                                  : 'own',
                                            });
                                          }}
                                        />
                                      )}
                                    </div>
                                  ) : undefined
                                }
                                isContext={row.isContext}
                                className="flex-1"
                              />
                            </div>
                          );
                        }
                        if (col.key === 'release') {
                          return (
                            <div
                              key={col.key}
                              style={{ width: colWidths[col.key] }}
                              className="shrink-0 px-2 flex items-center border-r border-[#E2E2DC] dark:border-zinc-800"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <select
                                value={row.project.releaseId || ''}
                                onChange={(e) =>
                                  onUpdateProject?.({
                                    ...row.project,
                                    releaseId: e.target.value || undefined,
                                  })
                                }
                                className="w-full text-[11px] font-mono bg-transparent text-[#0C0C09] dark:text-zinc-200 border border-transparent hover:border-slate-300 dark:hover:border-zinc-700 rounded px-1 py-0.5 cursor-pointer"
                              >
                                <option value="">—</option>
                                {releases.map((r) => (
                                  <option key={r.id} value={r.id}>
                                    {r.code}
                                  </option>
                                ))}
                              </select>
                            </div>
                          );
                        }
                        if (col.key === 'alert') {
                          return (
                            <div
                              key={col.key}
                              style={{ width: colWidths[col.key] }}
                              className="shrink-0 px-2.5 flex items-center border-r border-[#E2E2DC] dark:border-zinc-800"
                            >
                              <AlertLevelBadge
                                level={projAlert}
                                titleHint="clic para cambiar nivel"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const next = ((projAlert + 1) % 4) as ProjectAlertLevel;
                                  onUpdateProject?.({ ...row.project, alertLevel: next });
                                }}
                              />
                            </div>
                          );
                        }
                        if (col.key === 'platform') {
                          return (
                            <div
                              key={col.key}
                              style={{ width: colWidths[col.key] }}
                              className="shrink-0 px-2 flex items-center border-r border-[#E2E2DC] dark:border-zinc-800"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <select
                                value={normalizePlatform(row.project.platform) || 'iOS/Android'}
                                onChange={(e) =>
                                  onUpdateProject?.({
                                    ...row.project,
                                    platform: e.target.value as ProjectPlatform,
                                  })
                                }
                                className="w-full text-[11px] bg-transparent text-[#0C0C09] dark:text-zinc-200 border border-transparent hover:border-slate-300 dark:hover:border-zinc-700 rounded px-1 py-0.5 cursor-pointer"
                              >
                                <option value="iOS/Android">iOS/Android</option>
                                <option value="iOS">iOS</option>
                                <option value="Android">Android</option>
                              </select>
                            </div>
                          );
                        }
                        if (col.key === 'startDate' || col.key === 'endDate') {
                          const d = col.key === 'startDate' ? row.startDate : row.endDate;
                          return (
                            <div
                              key={col.key}
                              style={{ width: colWidths[col.key] }}
                              className="shrink-0 px-3 flex items-center font-mono text-[11px] text-[#6B6B66] dark:text-zinc-400 border-r border-[#E2E2DC] dark:border-zinc-800"
                            >
                              {row.itemsCount > 0 ? formatDateDisplay(d, 'dd/MM/yy') : '—'}
                            </div>
                          );
                        }
                        if (col.key === 'duration') {
                          return (
                            <div
                              key={col.key}
                              style={{ width: colWidths[col.key] }}
                              className="shrink-0 px-2 flex items-center justify-center font-mono text-[11px] text-[#6B6B66] dark:text-zinc-400 border-r border-[#E2E2DC] dark:border-zinc-800"
                            >
                              {row.itemsCount > 0 ? `${row.duration}d` : '—'}
                            </div>
                          );
                        }
                        if (col.key === 'progress') {
                          return (
                            <div
                              key={col.key}
                              style={{ width: colWidths[col.key] }}
                              className="shrink-0 px-2.5 flex items-center gap-1.5 border-r border-[#E2E2DC] dark:border-zinc-800"
                            >
                              <div className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-zinc-800 overflow-hidden">
                                <div
                                  className={`h-full ${accent.badgeBg}`}
                                  style={{ width: `${row.progress}%` }}
                                />
                              </div>
                              <span className="font-mono text-[10px] font-semibold text-[#6B6B66] dark:text-zinc-400">
                                {row.progress}%
                              </span>
                            </div>
                          );
                        }
                        if (col.key === 'tags') {
                          const projTags = row.project.tags || [];
                          const shownTags = isFixedRowHeight ? projTags.slice(0, 2) : projTags;
                          return (
                            <div
                              key={col.key}
                              style={{ width: colWidths[col.key] }}
                              className={`shrink-0 px-2 flex ${
                                isFixedRowHeight ? 'items-center overflow-hidden' : 'items-start py-1.5'
                              } gap-1 flex-wrap border-r border-[#E2E2DC] dark:border-zinc-800`}
                            >
                              {shownTags.map((t) => (
                                <span
                                  key={t}
                                  className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-mono text-[9.5px] truncate max-w-[120px]"
                                >
                                  {t}
                                </span>
                              ))}
                            </div>
                          );
                        }
                        if (col.key === 'comments') {
                          const isProjectRollupMode =
                            collapsedNodes.has(row.nodeKey) || selectedType === 'PROYECTO';
                          const projItems = itemsByProjectId.get(row.project.id) || [];
                          const rollupComments = isProjectRollupMode
                            ? collectProjectRollupComments(row.project, projItems, row.projectIndex)
                            : (row.project.statusComments || []).map((c) => ({
                                ...c,
                                sourceCode: undefined as string | undefined,
                                sourceName: undefined as string | undefined,
                              }));
                          const latest = rollupComments[0];
                          const count = rollupComments.length;
                          return (
                            <div
                              key={col.key}
                              data-testid={`proto-comments-proj-${row.project.id}`}
                              style={{ width: colWidths[col.key] }}
                              className={`shrink-0 px-2 flex ${
                                isFixedRowHeight ? 'items-center overflow-hidden' : 'items-start py-1.5'
                              } border-r border-[#E2E2DC] dark:border-zinc-800 min-w-0`}
                            >
                              <StatusCommentsInlineCell
                                latest={latest}
                                count={count}
                                compact={isFixedRowHeight}
                                openTestId={`proto-open-comments-proj-${row.project.id}`}
                                countTestId={`proto-comments-count-proj-${row.project.id}`}
                                rollupOriginTestId={`proto-rollup-origin-proj-${row.project.id}`}
                                onOpen={() =>
                                  setCommentsDrawerTarget({
                                    entityType: 'project',
                                    id: row.project.id,
                                    code: `P${row.projectIndex}`,
                                    defaultScope: isProjectRollupMode ? 'all' : 'own',
                                  })
                                }
                              />
                            </div>
                          );
                        }
                        if (col.key === 'notes') {
                          return (
                            <div
                              key={col.key}
                              style={{ width: colWidths[col.key] }}
                              className={`shrink-0 px-2 flex ${
                                isFixedRowHeight ? 'items-center overflow-hidden' : 'items-start py-1.5'
                              } border-r border-[#E2E2DC] dark:border-zinc-800 min-w-0`}
                            >
                              <InlineClickTextCell
                                value={row.project.description || ''}
                                placeholder="Sin notas"
                                className="text-[11.5px] text-[#6B6B66] dark:text-zinc-300"
                                multiline={!isFixedRowHeight}
                                onCommit={(next) =>
                                  onUpdateProject?.({ ...row.project, description: next })
                                }
                              />
                            </div>
                          );
                        }
                        return (
                          <div
                            key={col.key}
                            style={{ width: colWidths[col.key] }}
                            className="shrink-0 px-3 flex items-center text-[11px] text-[#6B6B66]/60 dark:text-zinc-500 border-r border-[#E2E2DC] dark:border-zinc-800"
                          >
                            {col.key === 'team' ? (projRel ? '' : '—') : '—'}
                          </div>
                        );
                      })}
                    </div>
                  );
                }

                // Standard Task / Milestone Row (ALWAYS 1 task = 1 row!)
                const { item, project, projectIndex } = row;
                const isSelected =
                  selectedEntity?.type === 'task' && selectedEntity.id === item.id;
                const projAccent = getProjectAccent(project.color);
                const itemColor = getItemEffectiveColor(item);
                const itemAccent = getProjectAccent(itemColor);
                const displayId =
                  item.displayId || `P${projectIndex}T${item.taskIndex || item.wbs}`;
                const effRelId = item.releaseId || project.releaseId;
                const effRel = effRelId ? releaseById.get(effRelId) : undefined;
                const violations = effRel ? checkTaskReleaseCompliance(item, project, effRel) : [];
                const itemAlert = (item.alertLevel ?? 0) as ProjectAlertLevel;
                const itemCommentsCount = item.statusComments?.length ?? 0;

                return (
                  <div
                    key={row.rowId}
                    data-proto-row={row.rowId}
                    onClick={() =>
                      onSelectEntity?.({
                        type: 'task',
                        id: item.id,
                        name: item.name,
                      })
                    }
                    style={{
                      ...(isFixedRowHeight ? { height: ROW_HEIGHT } : { minHeight: ROW_HEIGHT }),
                      boxShadow: isSelected
                        ? getSelectedFrameShadow(
                            item.hasConflict
                              ? ROW_SELECTED_COLORS.conflict
                              : ROW_SELECTED_COLORS.item,
                            item.hasConflict
                              ? ROW_SELECTED_COLORS.conflictRing
                              : ROW_SELECTED_COLORS.item
                          )
                        : getChildBandShadow(projAccent.rgb),
                      ...(!isSelected ? { backgroundColor: `rgba(${projAccent.rgb}, 0.035)` } : {}),
                    }}
                    className={`group flex items-stretch border-b border-[#E2E2DC] dark:border-zinc-800 cursor-pointer transition-colors ${
                      isSelected
                        ? ROW_SELECTED_BG_CLASS
                        : row.isContext
                        ? 'opacity-75 bg-indigo-50/30 dark:bg-indigo-950/20'
                        : 'bg-white dark:bg-[#0C0C09] hover:bg-[#F4F4F1] dark:hover:bg-zinc-900/50'
                    }`}
                  >
                    {visibleCols.map((col) => {
                      if (col.key === 'name') {
                        return (
                          <div
                            key={col.key}
                            style={{ width: colWidths[col.key] }}
                            className="shrink-0 px-3 flex items-center border-r border-[#E2E2DC] dark:border-zinc-800 min-w-0"
                          >
                            <TaskRowHeader
                              treeRail={{
                                testId: `proto-tree-rail-${item.id}`,
                                isLastInProject: row.isLastInProject,
                                accentRgb: projAccent.rgb,
                              }}
                              showDragHandle={true}
                              idBadge={{
                                label: displayId,
                                badgeBgClass: itemAccent.badgeBg,
                                progress: item.progress,
                                isMilestone: item.type === 'milestone',
                                isExternal: Boolean(item.isExternal),
                              }}
                              nameSlot={
                                <div className="flex-1 min-w-0">
                                  <InlineClickTextCell
                                    value={item.name}
                                    className="font-medium text-xs text-[#0C0C09] dark:text-zinc-100"
                                    multiline={!isFixedRowHeight}
                                    onCommit={(next) =>
                                      onUpdateItem?.({ ...item, name: next || item.name }, false)
                                    }
                                  />
                                </div>
                              }
                              trailingSlot={
                                violations.length > 0 || !hasAlertCol || !hasCommentsCol ? (
                                  <div className="flex items-center gap-1 shrink-0">
                                    {!hasAlertCol && (
                                      <AlertLevelBadge
                                        level={itemAlert}
                                        titleHint="clic para cambiar nivel"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          const next = ((itemAlert + 1) % 4) as ProjectAlertLevel;
                                          onUpdateItem?.({ ...item, alertLevel: next }, false);
                                        }}
                                      />
                                    )}
                                    {!hasCommentsCol && (
                                      <CommentsCountBadge
                                        count={itemCommentsCount}
                                        ariaLabel="Seguimiento de la tarea"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setCommentsDrawerTarget({
                                            entityType: 'item',
                                            id: item.id,
                                            code: displayId,
                                          });
                                        }}
                                      />
                                    )}
                                    {violations.length > 0 && (
                                      <span
                                        title={`Excede hito: ${violations.map((v) => `${v.milestoneCode} +${v.daysLate}d`).join(', ')}`}
                                        className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300 font-mono text-[9px] font-bold shrink-0"
                                      >
                                        +{violations[0].daysLate}d
                                      </span>
                                    )}
                                  </div>
                                ) : undefined
                              }
                              isContext={row.isContext}
                              className="flex-1"
                            />
                          </div>
                        );
                      }
                      if (col.key === 'release') {
                        return (
                          <div
                            key={col.key}
                            style={{ width: colWidths[col.key] }}
                            className="shrink-0 px-2 flex items-center border-r border-[#E2E2DC] dark:border-zinc-800"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <select
                              value={item.releaseId || project.releaseId || ''}
                              onChange={(e) =>
                                onUpdateItem?.(
                                  { ...item, releaseId: e.target.value || undefined },
                                  false
                                )
                              }
                              className="w-full text-[11px] font-mono bg-transparent text-[#0C0C09] dark:text-zinc-200 border border-transparent hover:border-slate-300 dark:hover:border-zinc-700 rounded px-1 py-0.5 cursor-pointer"
                            >
                              <option value="">—</option>
                              {releases.map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.code}
                                </option>
                              ))}
                            </select>
                          </div>
                        );
                      }
                      if (col.key === 'alert') {
                        return (
                          <div
                            key={col.key}
                            style={{ width: colWidths[col.key] }}
                            className="shrink-0 px-2.5 flex items-center border-r border-[#E2E2DC] dark:border-zinc-800"
                          >
                            <AlertLevelBadge
                              level={itemAlert}
                              titleHint="clic para cambiar nivel"
                              onClick={(e) => {
                                e.stopPropagation();
                                const next = ((itemAlert + 1) % 4) as ProjectAlertLevel;
                                onUpdateItem?.({ ...item, alertLevel: next }, false);
                              }}
                            />
                          </div>
                        );
                      }
                      if (col.key === 'platform') {
                        return (
                          <div
                            key={col.key}
                            style={{ width: colWidths[col.key] }}
                            className="shrink-0 px-2 flex items-center border-r border-[#E2E2DC] dark:border-zinc-800"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <select
                              value={normalizePlatform(item.platform || project.platform) || 'iOS/Android'}
                              onChange={(e) =>
                                onUpdateItem?.(
                                  { ...item, platform: e.target.value as ProjectPlatform },
                                  false
                                )
                              }
                              className="w-full text-[11px] bg-transparent text-[#0C0C09] dark:text-zinc-200 border border-transparent hover:border-slate-300 dark:hover:border-zinc-700 rounded px-1 py-0.5 cursor-pointer"
                            >
                              <option value="iOS/Android">iOS/Android</option>
                              <option value="iOS">iOS</option>
                              <option value="Android">Android</option>
                            </select>
                          </div>
                        );
                      }
                      if (col.key === 'team') {
                        return (
                          <div
                            key={col.key}
                            style={{ width: colWidths[col.key] }}
                            className="shrink-0 px-2 flex items-center border-r border-[#E2E2DC] dark:border-zinc-800 min-w-0"
                          >
                            <InlineClickTextCell
                              value={item.assignee || ''}
                              placeholder="Sin asignar"
                              className="font-mono text-[11px] text-[#0C0C09] dark:text-zinc-200"
                              onCommit={(next) =>
                                onUpdateItem?.({ ...item, assignee: next }, false)
                              }
                            />
                          </div>
                        );
                      }
                      if (col.key === 'startDate') {
                        return (
                          <div
                            key={col.key}
                            style={{ width: colWidths[col.key] }}
                            className="shrink-0 px-1.5 flex items-center border-r border-[#E2E2DC] dark:border-zinc-800"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="date"
                              value={item.startDate}
                              onChange={(e) => {
                                const nextStart = e.target.value;
                                if (!nextStart) return;
                                const nextEnd =
                                  item.type === 'milestone'
                                    ? nextStart
                                    : calculateEndDateFromDuration(nextStart, item.duration, 'task');
                                onUpdateItem?.(
                                  { ...item, startDate: nextStart, endDate: nextEnd },
                                  true
                                );
                              }}
                              className="w-full text-[10.5px] font-mono bg-transparent text-[#0C0C09] dark:text-zinc-200 border border-transparent hover:border-slate-300 dark:hover:border-zinc-700 rounded px-1 py-0.5"
                            />
                          </div>
                        );
                      }
                      if (col.key === 'endDate') {
                        return (
                          <div
                            key={col.key}
                            style={{ width: colWidths[col.key] }}
                            className="shrink-0 px-1.5 flex items-center border-r border-[#E2E2DC] dark:border-zinc-800"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="date"
                              value={item.endDate}
                              disabled={item.type === 'milestone'}
                              onChange={(e) => {
                                const nextEnd = e.target.value;
                                if (!nextEnd || nextEnd < item.startDate) return;
                                const nextDur = calculateDurationFromDates(
                                  item.startDate,
                                  nextEnd,
                                  'task'
                                );
                                onUpdateItem?.(
                                  { ...item, endDate: nextEnd, duration: nextDur },
                                  true
                                );
                              }}
                              className="w-full text-[10.5px] font-mono bg-transparent text-[#0C0C09] dark:text-zinc-200 border border-transparent hover:border-slate-300 dark:hover:border-zinc-700 rounded px-1 py-0.5 disabled:opacity-50"
                            />
                          </div>
                        );
                      }
                      if (col.key === 'duration') {
                        return (
                          <div
                            key={col.key}
                            style={{ width: colWidths[col.key] }}
                            className="shrink-0 px-2 flex items-center justify-center font-mono text-[11px] text-[#0C0C09] dark:text-zinc-200 border-r border-[#E2E2DC] dark:border-zinc-800"
                          >
                            {item.type === 'milestone' ? '◆' : `${item.duration}d`}
                          </div>
                        );
                      }
                      if (col.key === 'progress') {
                        return (
                          <div
                            key={col.key}
                            style={{ width: colWidths[col.key] }}
                            className="shrink-0 px-2.5 flex items-center gap-1.5 border-r border-[#E2E2DC] dark:border-zinc-800"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={10}
                              value={item.progress || 0}
                              onChange={(e) =>
                                onUpdateItem?.(
                                  { ...item, progress: Number(e.target.value) },
                                  false
                                )
                              }
                              className="w-12 accent-indigo-600 cursor-pointer"
                            />
                            <span className="font-mono text-[10px] text-[#6B6B66] dark:text-zinc-400">
                              {item.progress || 0}%
                            </span>
                          </div>
                        );
                      }
                      if (col.key === 'dependencies') {
                        return (
                          <div
                            key={col.key}
                            style={{ width: colWidths[col.key] }}
                            className="shrink-0 px-2 flex items-center gap-1 flex-wrap overflow-hidden border-r border-[#E2E2DC] dark:border-zinc-800"
                          >
                            {item.dependencies.length === 0 ? (
                              <span className="text-[11px] opacity-40">—</span>
                            ) : (
                              item.dependencies.map((depId) => {
                                const pred = itemById.get(depId);
                                const depType = item.dependencyTypes?.[depId] || 'FS';
                                return (
                                  <span
                                    key={depId}
                                    title={pred ? `${pred.name} (${depType})` : depId}
                                    className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-zinc-800 border border-[#E2E2DC] dark:border-zinc-700 font-mono text-[9.5px] font-semibold text-[#0C0C09] dark:text-zinc-200 shrink-0"
                                  >
                                    {pred?.displayId || pred?.wbsCode || depId} · {depType}
                                  </span>
                                );
                              })
                            )}
                          </div>
                        );
                      }
                      if (col.key === 'tags') {
                        const itemTags = item.tags || [];
                        const shownTags = isFixedRowHeight ? itemTags.slice(0, 2) : itemTags;
                        return (
                          <div
                            key={col.key}
                            style={{ width: colWidths[col.key] }}
                            className={`shrink-0 px-2 flex ${
                              isFixedRowHeight ? 'items-center overflow-hidden' : 'items-start py-1.5'
                            } gap-1 flex-wrap border-r border-[#E2E2DC] dark:border-zinc-800`}
                          >
                            {shownTags.map((t) => (
                              <span
                                key={t}
                                className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-mono text-[9.5px] truncate max-w-[120px]"
                              >
                                {t}
                              </span>
                            ))}
                          </div>
                        );
                      }
                      if (col.key === 'comments') {
                        const latest = getLatestStatusComment(item.statusComments);
                        return (
                          <div
                            key={col.key}
                            data-testid={`proto-comments-item-${item.id}`}
                            style={{ width: colWidths[col.key] }}
                            className={`shrink-0 px-2 flex ${
                              isFixedRowHeight ? 'items-center overflow-hidden' : 'items-start py-1.5'
                            } border-r border-[#E2E2DC] dark:border-zinc-800 min-w-0`}
                          >
                            <StatusCommentsInlineCell
                              latest={latest}
                              count={itemCommentsCount}
                              compact={isFixedRowHeight}
                              openTestId={`proto-open-comments-item-${item.id}`}
                              countTestId={`proto-comments-count-item-${item.id}`}
                              onOpen={() =>
                                setCommentsDrawerTarget({
                                  entityType: 'item',
                                  id: item.id,
                                  code: displayId,
                                })
                              }
                            />
                          </div>
                        );
                      }
                      if (col.key === 'notes') {
                        return (
                          <div
                            key={col.key}
                            style={{ width: colWidths[col.key] }}
                            className={`shrink-0 px-2 flex ${
                              isFixedRowHeight ? 'items-center overflow-hidden' : 'items-start py-1.5'
                            } border-r border-[#E2E2DC] dark:border-zinc-800 min-w-0`}
                          >
                            <InlineClickTextCell
                              value={item.notes || ''}
                              placeholder="Sin notas"
                              className="text-[11.5px] text-[#6B6B66] dark:text-zinc-300"
                              multiline={!isFixedRowHeight}
                              onCommit={(next) =>
                                onUpdateItem?.({ ...item, notes: next }, false)
                              }
                            />
                          </div>
                        );
                      }
                      return null;
                    })}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* DRAGGABLE SPLIT DIVIDER + RIGHT TIMELINE PANE (mounted ONLY in Cronograma format!) */}
        {viewFormat === 'gantt' && (
          <>
            <div
              onMouseDown={startResizeSplitPane}
              data-testid="prototype-split-divider"
              title="Arrastra para ajustar el ancho de la tabla respecto al Timeline"
              className="w-1.5 self-stretch shrink-0 cursor-col-resize bg-[#E2E2DC] dark:bg-zinc-800 hover:bg-indigo-500 active:bg-indigo-600 transition-colors animate-proto-timeline-enter"
            />
            <div
              ref={timelineScrollRef}
              data-testid="prototype-timeline-pane"
              className="flex-1 min-w-0 overflow-x-auto bg-[#FAFAF8] dark:bg-[#09090B] animate-proto-timeline-enter"
            >
              <div style={{ width: timelineWidth }} className="relative">
                {/* Sticky 40px Timeline Month Header */}
                <div
                  style={{ height: HEADER_HEIGHT }}
                  className="sticky top-0 z-20 relative bg-[#F4F4F1] dark:bg-zinc-900 border-b border-[#0C0C09]/20 dark:border-zinc-700"
                >
                  {monthSegments.map((seg) => (
                    <div
                      key={seg.key}
                      style={{ left: seg.left, width: seg.width }}
                      className="absolute inset-y-0 flex items-center px-2 border-r border-[#E2E2DC] dark:border-zinc-800 font-mono text-[10px] font-bold text-[#6B6B66] dark:text-zinc-400 truncate"
                    >
                      {seg.label}
                    </div>
                  ))}
                </div>

                {/* Timeline Body — exact row-for-row 50px alignment with left table */}
                <div
                  style={{ height: Math.max(ROW_HEIGHT, unifiedRows.length * ROW_HEIGHT) }}
                  className="relative"
                >
                  {/* Month grid lines */}
                  {monthSegments.map((seg) => (
                    <div
                      key={`grid-${seg.key}`}
                      style={{ left: seg.left }}
                      className="pointer-events-none absolute top-0 bottom-0 w-px bg-[#E2E2DC]/70 dark:bg-zinc-800/70"
                    />
                  ))}

                  {/* Today vertical guide */}
                  {todayX !== null && (
                    <div
                      style={{ left: todayX }}
                      className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-rose-500/80 z-20"
                    />
                  )}

                  {/* SVG Dependency Arrows */}
                  <svg
                    width={timelineWidth}
                    height={Math.max(ROW_HEIGHT, unifiedRows.length * ROW_HEIGHT)}
                    className="pointer-events-none absolute inset-0 z-10 overflow-visible"
                  >
                    {unifiedRows.map((row, targetIdx) => {
                      if (row.kind !== 'item') return null;
                      return row.item.dependencies.map((depId) => {
                        const srcIdx = itemRowIndexMap.get(depId);
                        const pred = itemById.get(depId);
                        if (srcIdx === undefined || !pred) return null;
                        const x1 = dateToX(pred.endDate) + dayWidth;
                        const y1 = srcIdx * ROW_HEIGHT + ROW_HEIGHT / 2;
                        const x2 = dateToX(row.item.startDate);
                        const y2 = targetIdx * ROW_HEIGHT + ROW_HEIGHT / 2;
                        const midX = x2 >= x1 + 12 ? (x1 + x2) / 2 : x1 + 12;
                        const d =
                          x2 >= x1 + 12
                            ? `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`
                            : `M ${x1} ${y1} L ${x1 + 10} ${y1} L ${x1 + 10} ${(y1 + y2) / 2} L ${x2 - 10} ${(y1 + y2) / 2} L ${x2 - 10} ${y2} L ${x2} ${y2}`;
                        return (
                          <path
                            key={`${depId}->${row.item.id}`}
                            d={d}
                            fill="none"
                            stroke="#6366F1"
                            strokeWidth="1.5"
                            strokeOpacity="0.55"
                          />
                        );
                      });
                    })}
                  </svg>

                  {/* Row Bars */}
                  {unifiedRows.map((row, idx) => {
                    const top = idx * ROW_HEIGHT;
                    if (row.kind === 'release') {
                      const span = getReleaseDateSpan(row.release);
                      const x = dateToX(row.startDate || span.startDate);
                      const w = Math.max(
                        dayWidth,
                        (differenceInCalendarDays(
                          parseDateSafe(row.endDate || span.endDate),
                          parseDateSafe(row.startDate || span.startDate)
                        ) +
                          1) *
                          dayWidth
                      );
                      return (
                        <div
                          key={`tl-${row.rowId}`}
                          style={{ top, height: ROW_HEIGHT }}
                          className="absolute left-0 right-0 border-b border-[#0C0C09]/25 dark:border-zinc-800 bg-[#0C0C09]/[0.04] dark:bg-zinc-900/40"
                        >
                          <div
                            style={{ left: x, width: w }}
                            className="absolute top-[19px] h-[12px] rounded-full bg-[#0C0C09] dark:bg-zinc-200 flex items-center px-2"
                          >
                            <span className="text-[9px] font-mono font-bold text-white dark:text-[#0C0C09] truncate">
                              {row.release.code}
                            </span>
                          </div>
                        </div>
                      );
                    }

                    if (row.kind === 'project') {
                      const accent = getProjectAccent(row.project.color);
                      const x = dateToX(row.startDate);
                      const w = Math.max(dayWidth, row.duration * dayWidth);
                      return (
                        <div
                          key={`tl-${row.rowId}`}
                          style={{
                            top,
                            height: ROW_HEIGHT,
                            backgroundColor: `rgba(${accent.rgb}, 0.05)`,
                          }}
                          className="absolute left-0 right-0 border-b border-[#E2E2DC] dark:border-zinc-800"
                        >
                          {row.itemsCount > 0 && (
                            <div
                              style={{ left: x, width: w, backgroundColor: accent.hex }}
                              className="absolute top-[20px] h-[10px] rounded-[3px] opacity-85"
                              title={`${row.project.name} (${row.duration}d · ${row.progress}%)`}
                            />
                          )}
                        </div>
                      );
                    }

                    const { item, project } = row;
                    const itemAccent = getProjectAccent(getItemEffectiveColor(item));
                    const projAccent = getProjectAccent(project.color);
                    const x = dateToX(item.startDate);
                    const w = Math.max(dayWidth, item.duration * dayWidth);
                    const isSelected =
                      selectedEntity?.type === 'task' && selectedEntity.id === item.id;

                    return (
                      <div
                        key={`tl-${row.rowId}`}
                        style={{
                          top,
                          height: ROW_HEIGHT,
                          backgroundColor: isSelected
                            ? 'rgba(79, 70, 229, 0.12)'
                            : `rgba(${projAccent.rgb}, 0.025)`,
                        }}
                        className="absolute left-0 right-0 border-b border-[#E2E2DC] dark:border-zinc-800"
                      >
                        {item.type === 'milestone' ? (
                          <button
                            type="button"
                            onClick={() =>
                              onSelectEntity?.({ type: 'task', id: item.id, name: item.name })
                            }
                            style={{ left: x + dayWidth / 2 - 9 }}
                            className="absolute top-[16px] flex items-center gap-1.5 cursor-pointer z-10"
                            title={`${item.name} (${item.startDate})`}
                          >
                            <Diamond
                              className="w-[18px] h-[18px] fill-current shrink-0"
                              style={{ color: itemAccent.hex }}
                            />
                            <span className="text-[10.5px] font-medium text-[#0C0C09] dark:text-zinc-200 whitespace-nowrap">
                              {item.name}
                            </span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              onSelectEntity?.({ type: 'task', id: item.id, name: item.name })
                            }
                            style={{ left: x, width: w, backgroundColor: itemAccent.hex }}
                            className={`absolute top-[11px] h-[28px] rounded-[4px] overflow-hidden flex items-center px-2 text-left text-white shadow-xs cursor-pointer z-10 transition hover:brightness-110 ${
                              isSelected ? 'ring-2 ring-indigo-500 ring-offset-1' : ''
                            }`}
                            title={`${item.name} (${item.startDate} → ${item.endDate} · ${item.progress || 0}%)`}
                          >
                            {(item.progress || 0) > 0 && (
                              <span
                                aria-hidden="true"
                                className="absolute left-0 top-0 bottom-0 bg-black/20 pointer-events-none"
                                style={{ width: `${Math.min(100, item.progress || 0)}%` }}
                              />
                            )}
                            <span className="relative z-10 text-[10.5px] font-semibold truncate">
                              {item.name}
                            </span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Shared Sticky Bottom Status Bar */}
      <TableStatusBar
        testId="prototype-status-bar"
        countsTestId="prototype-status-counts"
        filtersTestId="prototype-status-filters"
        counts={hierarchyFilter.statusCounts}
        filterControls={{
          searchQuery,
          onClearSearchQuery: () => setSearchQuery(''),
          excludeQuery,
          onClearExcludeQuery: () => setExcludeQuery(''),
          searchFields,
          onResetSearchFields: () => setSearchFields({ ...DEFAULT_GANTT_SEARCH_FIELDS }),
          selectedType,
          onClearType: () => setSelectedType('all'),
          selectedPlatform,
          onClearPlatform: () => setSelectedPlatform('all'),
          selectedAlert,
          onClearAlert: () => setSelectedAlert('all'),
          selectedRelease,
          onClearRelease: () => setSelectedRelease('all'),
          selectedTeam,
          onClearTeam: () => setSelectedTeam('all'),
          selectedTag,
          onClearTag: () => setSelectedTag('all'),
          showSubtasksOnFilter,
          onClearShowSubtasks: () => setShowSubtasksOnFilter(false),
          onClearAll: () => {
            setSearchQuery('');
            setExcludeQuery('');
            setSelectedType('all');
            setSelectedPlatform('all');
            setSelectedAlert('all');
            setSelectedRelease('all');
            setSelectedTeam('all');
            setSelectedTag('all');
            setShowSubtasksOnFilter(false);
            setActiveSavedFilterId(null);
          },
        }}
        switchViewHint={viewFormat === 'gantt' ? 'T: Tabla' : 'T: Cronograma'}
      />

      {/* Shared Comments Drawer */}
      <EntityCommentsDrawer
        target={commentsDrawerTarget}
        projects={projects}
        items={items}
        defaultProjectScope="all"
        onClose={() => setCommentsDrawerTarget(null)}
        onUpdateProject={onUpdateProject}
        onUpdateItem={onUpdateItem}
      />
    </div>
  );
};
