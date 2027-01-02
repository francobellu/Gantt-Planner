import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  ChevronRight,
  Filter,
  Pencil,
  Plus,
  SlidersHorizontal,
  Smartphone,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { ProjectAlertLevel, ProjectPlatform, Release } from '../types/gantt';
import { AndroidIcon, AppleIosIcon } from './PlatformIcons';
import { SAVED_FILTERS_STORAGE_KEY, useSavedFilters } from '../hooks/useSavedFilters';
import { BooleanSearchInput } from './BooleanSearchInput';
import type { ParsedBooleanQuery } from '../utils/universalSearchEngine';
import {
  type TagOrigin,
  extractTrailingTagToken,
  filterTagSuggestionsForToken,
} from '../utils/tagEngine';

export interface SearchTagSuggestion {
  tag: string;
  isSystem?: boolean;
  isDeveloperTag?: boolean;
  origins?: TagOrigin[];
  usageCount?: number;
}

export interface GanttSearchFieldsConfig {
  name: boolean;
  description: boolean;
  statusComments: boolean;
  assignee: boolean;
  platform: boolean;
  predecessors: boolean;
  displayId: boolean;
}

export const DEFAULT_GANTT_SEARCH_FIELDS: GanttSearchFieldsConfig = {
  name: true,
  description: false,
  statusComments: false,
  assignee: false,
  platform: false,
  predecessors: false,
  displayId: false,
};

export const ALL_GANTT_SEARCH_FIELDS: GanttSearchFieldsConfig = {
  name: true,
  description: true,
  statusComments: true,
  assignee: true,
  platform: true,
  predecessors: true,
  displayId: true,
};

export const SEARCH_FIELD_LABELS: Record<keyof GanttSearchFieldsConfig, string> = {
  name: 'Nombre',
  description: 'Descripción / Notas',
  statusComments: 'Seguimiento',
  assignee: 'Equipo / Responsable',
  platform: 'Plataforma',
  predecessors: 'Predecesoras',
  displayId: 'ID / Código',
};

export type UnifiedRowTypeFilter = 'all' | 'RELEASE' | 'PROYECTO' | 'TAREA' | 'HITO';

export function areSearchFieldsEqual(
  a: GanttSearchFieldsConfig,
  b: GanttSearchFieldsConfig
): boolean {
  return (
    a.name === b.name &&
    a.description === b.description &&
    a.statusComments === b.statusComments &&
    a.assignee === b.assignee &&
    a.platform === b.platform &&
    a.predecessors === b.predecessors &&
    a.displayId === b.displayId
  );
}

export function isDefaultSearchFields(fields: GanttSearchFieldsConfig): boolean {
  return areSearchFieldsEqual(fields, DEFAULT_GANTT_SEARCH_FIELDS);
}

export interface SearchFilterColumnOption {
  key: string;
  label: string;
  visible: boolean;
}

export interface StoredSavedFilter {
  id: string;
  name: string;
  searchQuery: string;
  excludeQuery?: string;
  searchFields?: GanttSearchFieldsConfig;
  selectedType: UnifiedRowTypeFilter;
  selectedPlatform: 'all' | ProjectPlatform;
  selectedAlert: 'all' | ProjectAlertLevel;
  selectedRelease: string;
  selectedTeam?: string;
  selectedTag?: string;
  showSubtasksOnFilter?: boolean;
  showParentsOnFilter?: boolean;
  visibleColKeys?: string[];
  colOrder?: string[];
  formatPresetId?: string;
  formatLabel?: string;
  ganttVisibleColumns?: Record<string, boolean>;
}

export const SHARED_SAVED_FILTERS_KEY = SAVED_FILTERS_STORAGE_KEY;

export interface SearchFilterBarProps {
  testIdPrefix: 'table' | 'reports' | 'notes';
  searchQuery: string;
  onChangeSearchQuery: (value: string) => void;
  /** Optional ref to focus the underlying BooleanSearchInput (e.g. ⌘⇧F in Notas) */
  inputRef?: React.RefObject<HTMLInputElement>;
  /** Optional override for the input data-testid (e.g. universal-search-input in Notas) */
  searchInputTestId?: string;
  /** Optional override for BooleanSearchInput visual variant */
  searchInputVariant?: 'toolbar' | 'sidebar';
  /** Optional shortcut hint badge rendered inside BooleanSearchInput */
  shortcutHint?: string;
  shortcutTitle?: string;
  parsedQuery?: ParsedBooleanQuery;
  excludeQuery?: string;
  onChangeExcludeQuery?: (value: string) => void;
  searchFields: GanttSearchFieldsConfig;
  defaultSearchFields?: GanttSearchFieldsConfig;
  onChangeSearchFields: (next: GanttSearchFieldsConfig) => void;
  selectedType: UnifiedRowTypeFilter;
  onChangeSelectedType: (next: UnifiedRowTypeFilter) => void;
  showTypeFilter?: boolean;
  selectedPlatform: 'all' | ProjectPlatform;
  onChangeSelectedPlatform: (next: 'all' | ProjectPlatform) => void;
  selectedAlert: 'all' | ProjectAlertLevel;
  onChangeSelectedAlert: (next: 'all' | ProjectAlertLevel) => void;
  releases: Array<Pick<Release, 'id' | 'code'>>;
  selectedRelease: string;
  onChangeSelectedRelease: (next: string) => void;
  teams?: string[];
  selectedTeam?: string;
  onChangeSelectedTeam?: (next: string) => void;
  tags?: string[];
  tagSuggestions?: SearchTagSuggestion[];
  selectedTag?: string;
  onChangeSelectedTag?: (next: string) => void;
  /** Multi-tag exact chips (shared between Planificación and Notas) */
  selectedTags?: string[];
  onChangeSelectedTags?: (next: string[]) => void;
  tagMatchMode?: 'and' | 'or';
  onChangeTagMatchMode?: (next: 'and' | 'or') => void;
  showSubtasksOnFilter: boolean;
  onChangeShowSubtasksOnFilter: (next: boolean) => void;
  showSubtasksToggle?: boolean;
  showParentsOnFilter?: boolean;
  onChangeShowParentsOnFilter?: (next: boolean) => void;
  showParentsToggle?: boolean;
  showParentsReadOnly?: boolean;
  onClearFilters: () => void;
  searchPlaceholder?: string;
  searchInputClassName?: string;
  initialShowSearchFieldsMenu?: boolean;
  initialShowAdvancedPanel?: boolean;
  /** Optional column picker inside the Gmail-style advanced panel (Planificación) */
  columns?: SearchFilterColumnOption[];
  onToggleColumn?: (key: string) => void;
  onResetColumns?: () => void;
  /** Optional external saved filters slot (kept for backwards compatibility) */
  savedFiltersSlot?: React.ReactNode;
  /** Enables built-in Gmail-style saved filter pills + full create/edit inside panel */
  enableBuiltInSavedFilters?: boolean;
  /** Optional initial & change callback for built-in active saved filter id */
  initialBuiltInActiveFilterId?: string | null;
  onBuiltInActiveFilterIdChange?: (id: string | null) => void;
  /** Optional callback when a saved filter with visibleColKeys is applied */
  onApplySavedColumns?: (visibleColKeys: string[], colOrder?: string[]) => void;
  /** Optional Cronograma visible columns map to persist & auto-sync with the active saved filter */
  ganttVisibleColumns?: Record<string, boolean>;
  /** Optional callback when a saved filter with ganttVisibleColumns is applied */
  onApplyGanttVisibleColumns?: (cols: Record<string, boolean>) => void;
  /** Optional external saved filters list (syncs with ReportsView) */
  externalSavedFilters?: StoredSavedFilter[];
  externalActiveSavedFilterId?: string | null;
  onSelectExternalSavedFilter?: (filter: StoredSavedFilter) => void;
  onSaveExternalSavedFilter?: (name: string, existingId?: string) => void;
  onDeleteExternalSavedFilter?: (id: string) => void;
  /** Optional callback to open a saved filter directly in a new workspace tab */
  onOpenSavedFilterInNewTab?: (filter: StoredSavedFilter) => void;
  /** Hide inline active filter chips when rendered elsewhere (e.g., sticky status bar) */
  hideActiveChips?: boolean;
}

export const SearchFilterBar: React.FC<SearchFilterBarProps> = ({
  testIdPrefix,
  searchQuery,
  onChangeSearchQuery,
  inputRef,
  searchInputTestId,
  searchInputVariant = 'toolbar',
  shortcutHint,
  shortcutTitle,
  parsedQuery,
  excludeQuery = '',
  onChangeExcludeQuery,
  searchFields,
  defaultSearchFields = DEFAULT_GANTT_SEARCH_FIELDS,
  onChangeSearchFields,
  selectedType,
  onChangeSelectedType,
  showTypeFilter = true,
  selectedPlatform,
  onChangeSelectedPlatform,
  selectedAlert,
  onChangeSelectedAlert,
  releases,
  selectedRelease,
  onChangeSelectedRelease,
  teams = [],
  selectedTeam = 'all',
  onChangeSelectedTeam,
  tags = [],
  tagSuggestions,
  selectedTag = 'all',
  onChangeSelectedTag,
  selectedTags = [],
  onChangeSelectedTags,
  tagMatchMode = 'and',
  onChangeTagMatchMode,
  showSubtasksOnFilter,
  onChangeShowSubtasksOnFilter,
  showSubtasksToggle = true,
  showParentsOnFilter = false,
  onChangeShowParentsOnFilter,
  showParentsToggle = true,
  showParentsReadOnly = false,
  onClearFilters,
  searchPlaceholder = 'Buscar… "exacta", AND, OR, -excluir',
  searchInputClassName,
  initialShowSearchFieldsMenu = false,
  initialShowAdvancedPanel = false,
  columns,
  onToggleColumn,
  onResetColumns,
  savedFiltersSlot,
  enableBuiltInSavedFilters = false,
  initialBuiltInActiveFilterId = null,
  onBuiltInActiveFilterIdChange,
  onApplySavedColumns,
  ganttVisibleColumns,
  onApplyGanttVisibleColumns,
  externalSavedFilters,
  externalActiveSavedFilterId,
  onSelectExternalSavedFilter,
  onSaveExternalSavedFilter,
  onDeleteExternalSavedFilter,
  onOpenSavedFilterInNewTab,
  hideActiveChips = false,
}) => {
  const [panelOpen, setPanelOpen] = useState<boolean>(
    initialShowAdvancedPanel || initialShowSearchFieldsMenu
  );
  const [searchFieldsExpanded, setSearchFieldsExpanded] = useState<boolean>(
    initialShowSearchFieldsMenu
  );
  const [columnsExpanded, setColumnsExpanded] = useState<boolean>(false);
  const [showSaveRow, setShowSaveRow] = useState<boolean>(false);
  const [newFilterName, setNewFilterName] = useState<string>('');
  const [builtInActiveId, setBuiltInActiveIdState] = useState<string | null>(
    initialBuiltInActiveFilterId
  );
  const setBuiltInActiveId = (nextId: string | null) => {
    setBuiltInActiveIdState(nextId);
    onBuiltInActiveFilterIdChange?.(nextId);
  };
  const {
    filters: builtInFilters,
    upsertFilter: upsertBuiltInFilter,
    patchFilter: patchBuiltInFilter,
    removeFilter: removeBuiltInFilter,
    reload: refreshBuiltInFilters,
  } = useSavedFilters<StoredSavedFilter>({
    enabled: enableBuiltInSavedFilters && !externalSavedFilters,
  });

  const panelContainerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const tagMenuRef = useRef<HTMLDivElement>(null);
  const [panelMaxHeight, setPanelMaxHeight] = useState<number | undefined>(undefined);
  const [tagMenuPos, setTagMenuPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const [tagActiveIdx, setTagActiveIdx] = useState<number>(0);
  const [tagMenuDismissedQuery, setTagMenuDismissedQuery] = useState<string | null>(null);

  const normalizedTagSuggestions = useMemo<SearchTagSuggestion[]>(() => {
    if (tagSuggestions && tagSuggestions.length > 0) return tagSuggestions;
    return tags.map((t) => ({ tag: t }));
  }, [tagSuggestions, tags]);

  const activeTagToken = useMemo(() => {
    if (tagMenuDismissedQuery === searchQuery) return null;
    return extractTrailingTagToken(searchQuery, 3);
  }, [searchQuery, tagMenuDismissedQuery]);

  useEffect(() => {
    if (tagMenuDismissedQuery !== null && searchQuery !== tagMenuDismissedQuery) {
      setTagMenuDismissedQuery(null);
    }
  }, [searchQuery, tagMenuDismissedQuery]);

  const selectedTagSet = useMemo(
    () =>
      new Set([
        ...selectedTags.map((t) => t.trim().replace(/^#+/, '').toLowerCase()),
        ...(selectedTag && selectedTag !== 'all'
          ? [selectedTag.trim().replace(/^#+/, '').toLowerCase()]
          : []),
      ]),
    [selectedTags, selectedTag]
  );

  const filteredTagSuggestions = useMemo(
    () => filterTagSuggestionsForToken(normalizedTagSuggestions, activeTagToken, selectedTagSet, 8),
    [normalizedTagSuggestions, activeTagToken, selectedTagSet]
  );

  const tagMenuOpen = filteredTagSuggestions.length > 0;
  const tagHasHash = Boolean(activeTagToken?.hasHash);

  useEffect(() => {
    // With `#`, pre-select first item so Enter accepts immediately;
    // without `#`, keep -1 so plain Enter runs normal search unless user hits Tab or ArrowDown.
    setTagActiveIdx(tagHasHash ? 0 : -1);
  }, [activeTagToken?.query, tagHasHash, filteredTagSuggestions.length]);

  useEffect(() => {
    if (!tagMenuOpen) {
      setTagMenuPos(null);
      return;
    }
    const updateTagMenuPos = () => {
      const targetEl =
        panelContainerRef.current?.querySelector<HTMLElement>(
          '[data-testid="boolean-search-input-container"]'
        ) || panelContainerRef.current;
      const rect = targetEl?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.max(160, Math.min(Math.round(rect.width), window.innerWidth - 16));
      setTagMenuPos({
        top: Math.round(rect.bottom + 4),
        left: Math.max(8, Math.min(Math.round(rect.left), window.innerWidth - width - 8)),
        width,
      });
    };
    updateTagMenuPos();
    const targetEl =
      panelContainerRef.current?.querySelector<HTMLElement>(
        '[data-testid="boolean-search-input-container"]'
      ) || panelContainerRef.current;
    const ro =
      typeof ResizeObserver !== 'undefined' && targetEl
        ? new ResizeObserver(() => updateTagMenuPos())
        : null;
    if (ro && targetEl) ro.observe(targetEl);
    window.addEventListener('resize', updateTagMenuPos);
    window.addEventListener('scroll', updateTagMenuPos, true);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateTagMenuPos);
      window.removeEventListener('scroll', updateTagMenuPos, true);
    };
  }, [tagMenuOpen, searchQuery]);

  const applyTagChipSuggestion = (tag: string) => {
    const clean = tag.trim().replace(/^#+/, '');
    if (!clean) return;
    const tokenRe = activeTagToken?.hasHash
      ? /(^|[\s([{"'«,:;])#[A-Za-zÀ-ÿ0-9_./-]*$/
      : /(^|[\s([{"'«,:;])(?:[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9_./-]*|\d+(?:[./]\d+)+)$/;
    // If the user is writing a boolean expression (e.g. `#a OR #b`), complete the hashtag in-place
    // instead of ripping half the boolean expression out into a separate chip.
    const hasBooleanExpr = /\b(OR|AND|NOT)\b|[()]/i.test(searchQuery);
    if (hasBooleanExpr) {
      const next = searchQuery.replace(tokenRe, `$1#${clean}`);
      onChangeSearchQuery(next);
      setTagMenuDismissedQuery(next);
      inputRef?.current?.focus();
      return;
    }
    const strippedQuery = searchQuery
      .replace(tokenRe, '$1')
      .replace(/\s{2,}/g, ' ')
      .trim();
    if (onChangeSelectedTags) {
      const exists = selectedTags.some((t) => t.toLowerCase() === clean.toLowerCase());
      if (!exists) {
        onChangeSelectedTags([...selectedTags, clean]);
      }
      onChangeSearchQuery(strippedQuery);
    } else if (onChangeSelectedTag) {
      onChangeSelectedTag(clean);
      onChangeSearchQuery(strippedQuery);
    } else {
      const next = searchQuery.replace(tokenRe, `$1#${clean} `);
      onChangeSearchQuery(next);
    }
    setTagMenuDismissedQuery(null);
    inputRef?.current?.focus();
  };

  const removeSelectedTagChip = (tag: string) => {
    if (!onChangeSelectedTags) return;
    onChangeSelectedTags(selectedTags.filter((t) => t.toLowerCase() !== tag.toLowerCase()));
  };
  const [panelPos, setPanelPos] = useState<{ top: number; left: number; maxHeight: number } | null>(
    null
  );

  useEffect(() => {
    if (!panelOpen) return;
    const updatePanelPosition = () => {
      if (!panelContainerRef.current || typeof window === 'undefined') return;
      const rect = panelContainerRef.current.getBoundingClientRect();
      const panelWidth = Math.min(450, window.innerWidth - 24);
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - panelWidth - 12));
      const top = Math.max(12, rect.bottom + 6);
      const available = Math.floor(window.innerHeight - top - 16);
      const maxHeight = Math.max(200, available);
      setPanelMaxHeight(maxHeight);
      setPanelPos({ top, left, maxHeight });
    };
    updatePanelPosition();
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        panelContainerRef.current &&
        !panelContainerRef.current.contains(target) &&
        (!panelRef.current || !panelRef.current.contains(target))
      ) {
        setPanelOpen(false);
        setShowSaveRow(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPanelOpen(false);
        setShowSaveRow(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', updatePanelPosition);
    window.addEventListener('scroll', updatePanelPosition, true);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updatePanelPosition);
      window.removeEventListener('scroll', updatePanelPosition, true);
    };
  }, [panelOpen]);

  const optPrefix = testIdPrefix === 'reports' ? 'reports-' : '';

  const effectiveSavedFilters = externalSavedFilters ?? builtInFilters;
  const effectiveActiveFilterId =
    externalActiveSavedFilterId !== undefined ? externalActiveSavedFilterId : builtInActiveId;
  const activeSavedFilterObj = effectiveSavedFilters.find(
    (f) => f.id === effectiveActiveFilterId
  );

  const activeSearchFieldKeys = (
    Object.keys(searchFields) as (keyof GanttSearchFieldsConfig)[]
  ).filter((k) => searchFields[k]);

  const searchFieldsSummaryLabel =
    activeSearchFieldKeys.length === 1
      ? SEARCH_FIELD_LABELS[activeSearchFieldKeys[0]].split(' / ')[0]
      : activeSearchFieldKeys.length === Object.keys(SEARCH_FIELD_LABELS).length
      ? 'Todos'
      : `${activeSearchFieldKeys.length} campos`;

  const toggleSearchField = (field: keyof GanttSearchFieldsConfig) => {
    const next = { ...searchFields, [field]: !searchFields[field] };
    const anyActive = (Object.values(next) as boolean[]).some(Boolean);
    if (!anyActive) return;
    onChangeSearchFields(next);
  };

  const visibleColsCount = columns ? columns.filter((c) => c.visible).length : 0;
  const hasHiddenCols = Boolean(columns && visibleColsCount < columns.length);

  // Count non-query active criteria for the Gmail sliders badge
  let activeCriteriaCount = 0;
  if (!areSearchFieldsEqual(searchFields, defaultSearchFields)) activeCriteriaCount += 1;
  if (showTypeFilter && selectedType !== 'all') activeCriteriaCount += 1;
  if (selectedPlatform !== 'all') activeCriteriaCount += 1;
  if (selectedAlert !== 'all') activeCriteriaCount += 1;
  if (selectedRelease !== 'all') activeCriteriaCount += 1;
  if (selectedTeam && selectedTeam !== 'all') activeCriteriaCount += 1;
  if (selectedTag && selectedTag !== 'all') activeCriteriaCount += 1;
  if (showSubtasksToggle && showSubtasksOnFilter) activeCriteriaCount += 1;
  if (showParentsToggle && !showParentsReadOnly && !showParentsOnFilter) activeCriteriaCount += 1;

  const hasActiveFilters =
    Boolean(searchQuery.trim()) || activeCriteriaCount > 0 || selectedTags.length > 0;

  const applyFilter = (f: StoredSavedFilter) => {
    if (onSelectExternalSavedFilter) {
      onSelectExternalSavedFilter(f);
      return;
    }
    onChangeSearchQuery(f.searchQuery || '');
    onChangeExcludeQuery?.(f.excludeQuery || '');
    onChangeSearchFields(
      f.searchFields
        ? { ...DEFAULT_GANTT_SEARCH_FIELDS, ...f.searchFields }
        : { ...DEFAULT_GANTT_SEARCH_FIELDS }
    );
    onChangeSelectedType(f.selectedType || 'all');
    onChangeSelectedPlatform(f.selectedPlatform || 'all');
    onChangeSelectedAlert(f.selectedAlert ?? 'all');
    onChangeSelectedRelease(f.selectedRelease || 'all');
    onChangeSelectedTeam?.(f.selectedTeam || 'all');
    onChangeSelectedTag?.(f.selectedTag || 'all');
    onChangeShowSubtasksOnFilter(Boolean(f.showSubtasksOnFilter));
    if (f.visibleColKeys && f.visibleColKeys.length > 0 && onApplySavedColumns) {
      onApplySavedColumns(f.visibleColKeys, f.colOrder);
    }
    if (f.ganttVisibleColumns && onApplyGanttVisibleColumns) {
      skipNextGanttColsSyncRef.current = true;
      onApplyGanttVisibleColumns(f.ganttVisibleColumns);
    }
    setBuiltInActiveId(f.id);
  };

  // Auto-sync Cronograma visible column toggles into the active saved filter (both state & localStorage)
  const prevGanttColsJsonRef = useRef<string | null>(
    ganttVisibleColumns ? JSON.stringify(ganttVisibleColumns) : null
  );
  const skipNextGanttColsSyncRef = useRef(false);
  useEffect(() => {
    if (!ganttVisibleColumns) return;
    const nextJson = JSON.stringify(ganttVisibleColumns);
    if (prevGanttColsJsonRef.current === nextJson) return;
    prevGanttColsJsonRef.current = nextJson;
    if (skipNextGanttColsSyncRef.current) {
      skipNextGanttColsSyncRef.current = false;
      return;
    }
    if (!builtInActiveId || onSaveExternalSavedFilter) return;
    patchBuiltInFilter(builtInActiveId, { ganttVisibleColumns: { ...ganttVisibleColumns } });
  }, [ganttVisibleColumns, builtInActiveId, onSaveExternalSavedFilter, patchBuiltInFilter]);

  const saveCurrentAsFilter = (name: string, existingId?: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (onSaveExternalSavedFilter) {
      onSaveExternalSavedFilter(trimmed, existingId);
      setShowSaveRow(false);
      setNewFilterName('');
      setPanelOpen(false);
      return;
    }
    const visibleColKeys = columns ? columns.filter((c) => c.visible).map((c) => c.key) : undefined;
    const baseFields = {
      searchQuery,
      excludeQuery: excludeQuery || undefined,
      searchFields: { ...searchFields },
      selectedType,
      selectedPlatform,
      selectedAlert,
      selectedRelease,
      selectedTeam,
      selectedTag,
      showSubtasksOnFilter,
      ...(visibleColKeys ? { visibleColKeys } : {}),
      ...(ganttVisibleColumns ? { ganttVisibleColumns: { ...ganttVisibleColumns } } : {}),
    };
    const savedId = upsertBuiltInFilter({
      name: trimmed,
      existingId,
      buildUpdate: (existing, cleanName) => ({
        ...existing,
        name: cleanName,
        ...baseFields,
      }),
      buildCreate: (cleanName) => ({
        id: `filter-custom-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        name: cleanName,
        ...baseFields,
      }),
    });
    if (savedId) setBuiltInActiveId(savedId);
    setShowSaveRow(false);
    setNewFilterName('');
    setPanelOpen(false);
  };

  const deleteFilter = (id: string) => {
    if (onDeleteExternalSavedFilter) {
      onDeleteExternalSavedFilter(id);
      return;
    }
    removeBuiltInFilter(id);
    if (builtInActiveId === id) setBuiltInActiveId(null);
  };

  // Active chips summary
  const activeChips: { key: string; label: string; onRemove: () => void }[] = [];
  if (!areSearchFieldsEqual(searchFields, defaultSearchFields)) {
    const label =
      activeSearchFieldKeys.length === Object.keys(SEARCH_FIELD_LABELS).length
        ? 'en:Todos'
        : `en:${activeSearchFieldKeys.map((k) => SEARCH_FIELD_LABELS[k].split(' ')[0]).join(',')}`;
    activeChips.push({
      key: 'fields',
      label,
      onRemove: () => onChangeSearchFields({ ...defaultSearchFields }),
    });
  }
  if (showTypeFilter && selectedType !== 'all') {
    activeChips.push({
      key: 'type',
      label: `tipo:${selectedType}`,
      onRemove: () => onChangeSelectedType('all'),
    });
  }
  if (selectedPlatform !== 'all') {
    activeChips.push({
      key: 'platform',
      label: `plat:${selectedPlatform}`,
      onRemove: () => onChangeSelectedPlatform('all'),
    });
  }
  if (selectedAlert !== 'all') {
    activeChips.push({
      key: 'alert',
      label: `alerta:Nivel ${selectedAlert}`,
      onRemove: () => onChangeSelectedAlert('all'),
    });
  }
  if (selectedRelease !== 'all') {
    activeChips.push({
      key: 'release',
      label: `release:${selectedRelease}`,
      onRemove: () => onChangeSelectedRelease('all'),
    });
  }
  if (selectedTeam && selectedTeam !== 'all' && onChangeSelectedTeam) {
    activeChips.push({
      key: 'team',
      label: `equipo:${selectedTeam}`,
      onRemove: () => onChangeSelectedTeam('all'),
    });
  }
  if (selectedTag && selectedTag !== 'all' && onChangeSelectedTag) {
    activeChips.push({
      key: 'tag',
      label: `#${selectedTag}`,
      onRemove: () => onChangeSelectedTag('all'),
    });
  }
  if (showSubtasksToggle && showSubtasksOnFilter) {
    activeChips.push({
      key: 'subtasks',
      label: '+ subtareas',
      onRemove: () => onChangeShowSubtasksOnFilter(false),
    });
  }
  if (hasHiddenCols && columns && onResetColumns) {
    activeChips.push({
      key: 'cols',
      label: `cols:${visibleColsCount}/${columns.length}`,
      onRemove: onResetColumns,
    });
  }

  return (
    <div
      data-testid={`${testIdPrefix}-unified-filter-bar`}
      className="flex items-center gap-1.5 min-w-0 flex-wrap"
    >
      {/* Unified Boolean Search Input + Gmail-style Advanced Filter Panel */}
      <div
        ref={panelContainerRef}
        className={`relative flex items-center min-w-0 max-w-full ${
          searchInputVariant === 'sidebar' ? 'w-full' : 'shrink-0'
        }`}
      >
        <BooleanSearchInput
          variant={searchInputVariant}
          inputRef={inputRef}
          value={searchQuery}
          onChange={onChangeSearchQuery}
          showClear={hasActiveFilters}
          onClear={() => {
            setBuiltInActiveId(null);
            onClearFilters();
          }}
          clearTitle="Limpiar búsqueda y filtros"
          inputTestId={searchInputTestId || `${testIdPrefix}-search-input`}
          clearTestId={`${testIdPrefix}-search-clear-btn`}
          placeholder={searchPlaceholder}
          title='Búsqueda booleana unificada (igual que Notas): soporta AND, OR, -excluir, "frase exacta" y paréntesis (sin acentos)'
          shortcutHint={shortcutHint}
          shortcutTitle={shortcutTitle}
          parsedQuery={parsedQuery}
          onKeyDown={(e) => {
            if (tagMenuOpen) {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setTagActiveIdx((idx) =>
                  idx < 0 ? 0 : (idx + 1) % filteredTagSuggestions.length
                );
                return;
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setTagActiveIdx((idx) =>
                  idx < 0
                    ? filteredTagSuggestions.length - 1
                    : (idx - 1 + filteredTagSuggestions.length) % filteredTagSuggestions.length
                );
                return;
              }
              if (e.key === 'Tab') {
                e.preventDefault();
                if (e.shiftKey) {
                  setTagActiveIdx((idx) =>
                    idx < 0
                      ? filteredTagSuggestions.length - 1
                      : (idx - 1 + filteredTagSuggestions.length) % filteredTagSuggestions.length
                  );
                } else {
                  setTagActiveIdx((idx) =>
                    idx < 0 ? 0 : (idx + 1) % filteredTagSuggestions.length
                  );
                }
                return;
              }
              if (e.key === 'Enter' && (tagHasHash || tagActiveIdx >= 0)) {
                e.preventDefault();
                const chosen =
                  filteredTagSuggestions[tagActiveIdx >= 0 ? tagActiveIdx : 0] ||
                  filteredTagSuggestions[0];
                if (chosen) applyTagChipSuggestion(chosen.tag);
                return;
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                setTagMenuDismissedQuery(searchQuery);
                return;
              }
              if (e.key === ' ') {
                setTagMenuDismissedQuery(searchQuery);
              }
            }
            if (e.key === 'Enter') setPanelOpen(false);
          }}
          showInlineSyntaxBadges
          active={panelOpen || hasActiveFilters}
          containerClassName={
            searchInputVariant === 'sidebar'
              ? 'w-full'
              : `h-7 max-w-full ${
                  searchInputClassName || (testIdPrefix === 'reports' ? 'w-56 sm:w-76' : 'w-48 sm:w-68')
                }`
          }
          rightSlot={
            <button
              type="button"
              data-testid={`${testIdPrefix}-advanced-filters-btn`}
              onClick={() => {
                if (!panelOpen) refreshBuiltInFilters();
                setPanelOpen((prev) => !prev);
                setShowSaveRow(false);
              }}
              className={`h-5 px-1.5 rounded-[5px] flex items-center justify-center gap-1 transition cursor-pointer shrink-0 ${
                panelOpen || activeCriteriaCount > 0
                  ? 'bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300'
                  : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-700 hover:text-zinc-800 dark:hover:text-zinc-100'
              }`}
              title="Mostrar opciones de búsqueda, filtros y columnas"
              aria-label="Opciones de búsqueda y filtros"
            >
              <SlidersHorizontal className="w-3 h-3 shrink-0" />
              {activeCriteriaCount > 0 && (
                <span
                  data-testid={`${testIdPrefix}-active-filters-count`}
                  className="min-w-[14px] h-[14px] px-1 rounded-full bg-indigo-600 text-white text-[9px] font-mono font-bold flex items-center justify-center leading-none"
                >
                  {activeCriteriaCount}
                </span>
              )}
            </button>
          }
        />

        {/* Hidden fallback select for backward compatibility with existing ReportsView tests */}
        {testIdPrefix === 'reports' && (
          <select
            data-testid="reports-platform-select"
            value={selectedPlatform}
            onChange={(e) => onChangeSelectedPlatform(e.target.value as 'all' | ProjectPlatform)}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
          >
            <option value="all">Plat.</option>
            <option value="iOS">iOS</option>
            <option value="Android">Android</option>
            <option value="iOS/Android">iOS/Android</option>
          </select>
        )}

        {/* Gmail-Style Unified Advanced Search & Filter Popover (portaled to body so sidebar overflow never clips it) */}
        {(() => {
          const isPortaled = panelOpen && typeof document !== 'undefined';
          const advancedPanelNode = (
            <div
              ref={panelRef}
              data-testid={`${testIdPrefix}-advanced-filters-panel`}
              style={
                isPortaled && panelPos
                  ? {
                      position: 'fixed',
                      top: `${panelPos.top}px`,
                      left: `${panelPos.left}px`,
                      maxHeight: `${panelPos.maxHeight}px`,
                      zIndex: 80,
                    }
                  : panelMaxHeight
                  ? { maxHeight: `${panelMaxHeight}px` }
                  : undefined
              }
              className={`${
                isPortaled ? 'fixed z-[80]' : 'absolute left-0 top-full mt-1.5 z-50'
              } w-[450px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-120px)] overflow-hidden rounded-[8px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xl text-[11px] font-sans normal-case ${
                panelOpen ? 'flex flex-col' : 'hidden'
              }`}
            >
          {/* Panel Header (always visible) */}
          <div className="shrink-0 flex items-center justify-between px-4 py-2.5 border-b border-[#E2E2DC] dark:border-zinc-800 bg-[#FAFAF8] dark:bg-zinc-900">
            <span className="font-bold text-xs text-[#0C0C09] dark:text-zinc-100 flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>
                {activeSavedFilterObj
                  ? `Editando filtro: "${activeSavedFilterObj.name}"`
                  : 'Búsqueda avanzada y filtros'}
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                setPanelOpen(false);
                setShowSaveRow(false);
              }}
              className="p-0.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Scrollable Criteria Body */}
          <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-2.5">
          {/* Row 1: Contiene */}
          <div className="grid grid-cols-12 items-center gap-2">
            <label className="col-span-4 text-[11px] font-medium text-[#6B6B66] dark:text-zinc-400">
              Contiene
            </label>
            <input
              type="text"
              data-testid={`${testIdPrefix}-panel-query-input`}
              value={searchQuery}
              onChange={(e) => onChangeSearchQuery(e.target.value)}
              placeholder="Nombre, código, equipo..."
              className="col-span-8 px-2 py-1 bg-transparent border-b border-zinc-300 dark:border-zinc-700 focus:border-[#0C0C09] dark:focus:border-indigo-400 outline-none text-xs text-zinc-800 dark:text-zinc-100"
            />
          </div>

          {/* Row 2: Jerarquía (Mostrar padres / Mostrar hijos) */}
          {(showParentsToggle || showSubtasksToggle) && (
            <div className="grid grid-cols-12 items-center gap-2">
              <span className="col-span-4 text-[11px] font-medium text-[#6B6B66] dark:text-zinc-400">
                Jerarquía
              </span>
              <div className="col-span-8 flex items-center gap-4 flex-wrap">
                {showParentsToggle && (
                  <label
                    data-testid={`${testIdPrefix}-show-parents-label`}
                    className={`inline-flex items-center gap-1.5 text-[11px] select-none ${
                      showParentsReadOnly
                        ? 'text-zinc-400 dark:text-zinc-500 cursor-not-allowed'
                        : 'text-zinc-700 dark:text-zinc-200 cursor-pointer'
                    }`}
                    title={
                      showParentsReadOnly
                        ? 'En Cronograma los padres (Releases y Proyectos) se muestran siempre para mantener la estructura del diagrama'
                        : 'Al filtrar por tipo, incluir también sus Releases y Proyectos padre'
                    }
                  >
                    <input
                      type="checkbox"
                      data-testid={`${testIdPrefix}-show-parents-checkbox`}
                      checked={Boolean(showParentsOnFilter)}
                      disabled={Boolean(showParentsReadOnly)}
                      onChange={(e) => {
                        if (!showParentsReadOnly) onChangeShowParentsOnFilter?.(e.target.checked);
                      }}
                      className="w-3.5 h-3.5 rounded border-zinc-300 accent-indigo-600 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                    />
                    <span>Mostrar padres</span>
                  </label>
                )}
                {showSubtasksToggle && (
                  <label
                    data-testid={`${testIdPrefix}-show-subtasks-label`}
                    className="inline-flex items-center gap-1.5 text-[11px] text-zinc-700 dark:text-zinc-200 cursor-pointer select-none"
                    title="Al buscar o filtrar proyectos, mostrar automáticamente todas sus tareas e hitos hijos"
                  >
                    <input
                      type="checkbox"
                      data-testid={`${testIdPrefix}-show-subtasks-checkbox`}
                      checked={showSubtasksOnFilter}
                      onChange={(e) => onChangeShowSubtasksOnFilter(e.target.checked)}
                      className="w-3.5 h-3.5 rounded border-zinc-300 accent-indigo-600 cursor-pointer"
                    />
                    <span>Mostrar hijos</span>
                  </label>
                )}
              </div>
            </div>
          )}

          {/* Row 3: Buscar en campos (collapsible, collapsed by default) */}
          <div
            data-testid={`${testIdPrefix}-search-fields-section`}
            className="pt-1 border-t border-[#E2E2DC]/70 dark:border-zinc-800/70"
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                data-testid={`${testIdPrefix}-search-fields-btn`}
                data-expanded={searchFieldsExpanded ? 'true' : 'false'}
                onClick={() => setSearchFieldsExpanded((prev) => !prev)}
                className="flex items-center gap-1.5 text-[11px] font-medium text-[#6B6B66] dark:text-zinc-300 hover:text-[#0C0C09] dark:hover:text-white cursor-pointer select-none"
                title="Elegir en qué campos buscar el texto introducido"
              >
                <ChevronRight
                  className={`w-3.5 h-3.5 transition-transform duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    searchFieldsExpanded ? 'rotate-90' : 'rotate-0'
                  }`}
                />
                <span>{`En: ${searchFieldsSummaryLabel}`}</span>
              </button>
              {searchFieldsExpanded && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid={`${testIdPrefix}-search-fields-reset-btn`}
                    onClick={() => onChangeSearchFields({ ...DEFAULT_GANTT_SEARCH_FIELDS })}
                    className="text-[9.5px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    Solo Nombre
                  </button>
                  <button
                    type="button"
                    data-testid={`${testIdPrefix}-search-fields-all-btn`}
                    onClick={() =>
                      onChangeSearchFields({
                        name: true,
                        description: true,
                        statusComments: true,
                        assignee: true,
                        platform: true,
                        predecessors: true,
                        displayId: true,
                      })
                    }
                    className="text-[9.5px] font-semibold text-zinc-500 hover:underline cursor-pointer"
                  >
                    Todos
                  </button>
                </div>
              )}
            </div>
            <div
              className={`grid transition-[grid-template-rows,opacity] duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                searchFieldsExpanded
                  ? 'grid-rows-[1fr] opacity-100 mt-2'
                  : 'grid-rows-[0fr] opacity-0'
              }`}
            >
              <div className="overflow-hidden">
                <div
                  data-testid={`${testIdPrefix}-search-fields-menu`}
                  className="grid grid-cols-2 gap-1.5 pl-5 pb-1"
                >
                  {(Object.keys(SEARCH_FIELD_LABELS) as (keyof GanttSearchFieldsConfig)[]).map(
                    (fieldKey) => {
                      const isChecked = searchFields[fieldKey];
                      const isOnlyActive = isChecked && activeSearchFieldKeys.length <= 1;
                      return (
                        <label
                          key={fieldKey}
                          className={`flex items-center gap-1.5 text-[10px] font-medium ${
                            isOnlyActive
                              ? 'text-zinc-400 cursor-not-allowed'
                              : 'text-zinc-700 dark:text-zinc-200 cursor-pointer'
                          }`}
                        >
                          <input
                            type="checkbox"
                            data-testid={`${testIdPrefix}-search-field-checkbox-${fieldKey}`}
                            checked={isChecked}
                            disabled={isOnlyActive}
                            onChange={() => toggleSearchField(fieldKey)}
                            className="w-3 h-3 rounded border-zinc-300 accent-indigo-600 cursor-pointer disabled:cursor-not-allowed"
                          />
                          <span className="truncate">{SEARCH_FIELD_LABELS[fieldKey]}</span>
                        </label>
                      );
                    }
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Row 4: Tipo */}
          {showTypeFilter && (
            <div className="grid grid-cols-12 items-center gap-2">
              <span
                data-testid={`${testIdPrefix}-type-filter`}
                data-selected-type={selectedType}
                className="col-span-4 text-[11px] font-medium text-[#6B6B66] dark:text-zinc-400 flex items-center gap-1"
              >
                <Filter className="w-3 h-3" />
                <span>Tipo</span>
              </span>
              <div
                data-testid={`${testIdPrefix}-type-filter-menu`}
                className="col-span-8 flex flex-wrap gap-1"
              >
                {(
                  [
                    { value: 'all', label: 'Todos' },
                    { value: 'RELEASE', label: 'Release' },
                    { value: 'PROYECTO', label: 'Proyecto' },
                    { value: 'TAREA', label: 'Tarea' },
                    { value: 'HITO', label: 'Hito' },
                  ] as { value: UnifiedRowTypeFilter; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    data-testid={`${testIdPrefix}-type-filter-option-${opt.value}`}
                    onClick={() => onChangeSelectedType(opt.value)}
                    className={`px-2 py-0.5 rounded-full border text-[10px] font-medium cursor-pointer transition ${
                      selectedType === opt.value
                        ? 'border-[#0C0C09] bg-[#0C0C09] text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-[#0C0C09]'
                        : 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Row 5: Plataforma */}
          <div className="grid grid-cols-12 items-center gap-2">
            <span
              data-testid={`${testIdPrefix}-platform-filter`}
              data-selected-platform={selectedPlatform}
              className="col-span-4 text-[11px] font-medium text-[#6B6B66] dark:text-zinc-400 flex items-center gap-1"
            >
              {selectedPlatform === 'all' ? (
                <>
                  <Smartphone className="w-3 h-3" />
                  <span>Plat.</span>
                </>
              ) : selectedPlatform === 'iOS' ? (
                <>
                  <AppleIosIcon
                    testId={`${optPrefix}active-filter-icon-ios`}
                    className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400"
                  />
                  <span>Plat.</span>
                </>
              ) : selectedPlatform === 'Android' ? (
                <>
                  <AndroidIcon
                    testId={`${optPrefix}active-filter-icon-android`}
                    className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"
                  />
                  <span>Plat.</span>
                </>
              ) : (
                <>
                  <AppleIosIcon
                    testId={`${optPrefix}active-filter-icon-both-ios`}
                    className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400"
                  />
                  <AndroidIcon
                    testId={`${optPrefix}active-filter-icon-both-android`}
                    className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"
                  />
                  <span>Plat.</span>
                </>
              )}
            </span>
            <div
              data-testid={`${testIdPrefix}-platform-filter-menu`}
              className="col-span-8 flex items-center gap-1.5"
            >
              <button
                type="button"
                data-testid={`${optPrefix}platform-filter-option-iOS`}
                onClick={() => onChangeSelectedPlatform(selectedPlatform === 'iOS' ? 'all' : 'iOS')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-full border text-[10px] font-medium cursor-pointer transition ${
                  selectedPlatform === 'iOS'
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                    : 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100'
                }`}
                title="iOS"
              >
                <AppleIosIcon
                  testId={`${optPrefix}filter-option-icon-ios`}
                  className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400"
                />
              </button>
              <button
                type="button"
                data-testid={`${optPrefix}platform-filter-option-Android`}
                onClick={() =>
                  onChangeSelectedPlatform(selectedPlatform === 'Android' ? 'all' : 'Android')
                }
                className={`flex items-center gap-1 px-2.5 py-1 rounded-full border text-[10px] font-medium cursor-pointer transition ${
                  selectedPlatform === 'Android'
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                    : 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100'
                }`}
                title="Android"
              >
                <AndroidIcon
                  testId={`${optPrefix}filter-option-icon-android`}
                  className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"
                />
              </button>
              <button
                type="button"
                data-testid={`${optPrefix}platform-filter-option-iOS/Android`}
                onClick={() =>
                  onChangeSelectedPlatform(
                    selectedPlatform === 'iOS/Android' ? 'all' : 'iOS/Android'
                  )
                }
                className={`flex items-center gap-1 px-2.5 py-1 rounded-full border text-[10px] font-medium cursor-pointer transition ${
                  selectedPlatform === 'iOS/Android'
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                    : 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100'
                }`}
                title="iOS/Android"
              >
                <AppleIosIcon
                  testId={`${optPrefix}filter-option-icon-both-ios`}
                  className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400"
                />
                <AndroidIcon
                  testId={`${optPrefix}filter-option-icon-both-android`}
                  className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"
                />
              </button>
            </div>
          </div>

          {/* Row 6: Nivel de Alerta */}
          <div className="grid grid-cols-12 items-center gap-2">
            <span
              data-testid={`${testIdPrefix}-alert-filter`}
              data-selected-alert={selectedAlert}
              className="col-span-4 text-[11px] font-medium text-[#6B6B66] dark:text-zinc-400 flex items-center gap-1"
            >
              <AlertTriangle className="w-3 h-3" />
              <span>Alerta</span>
            </span>
            <div
              data-testid={`${testIdPrefix}-alert-filter-menu`}
              className="col-span-8 flex flex-wrap gap-1"
            >
              <button
                type="button"
                data-testid={`${optPrefix}alert-filter-option-all`}
                onClick={() => onChangeSelectedAlert('all')}
                className={`px-2 py-0.5 rounded-full border text-[10px] font-medium cursor-pointer transition ${
                  selectedAlert === 'all'
                    ? 'border-[#0C0C09] bg-[#0C0C09] text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-[#0C0C09]'
                    : 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                }`}
              >
                Todas
              </button>
              {(
                [
                  { value: 0 as ProjectAlertLevel, label: '0', dot: 'bg-zinc-400' },
                  { value: 1 as ProjectAlertLevel, label: '1', dot: 'bg-amber-500' },
                  { value: 2 as ProjectAlertLevel, label: '2', dot: 'bg-orange-500' },
                  { value: 3 as ProjectAlertLevel, label: '3', dot: 'bg-rose-500' },
                ]
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  data-testid={`${optPrefix}alert-filter-option-${opt.value}`}
                  onClick={() => onChangeSelectedAlert(opt.value)}
                  className={`flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-medium cursor-pointer transition ${
                    selectedAlert === opt.value
                      ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                      : 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${opt.dot}`} />
                  <span>{`Nivel ${opt.label}`}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Row 7: Release */}
          {releases.length > 0 && (
            <div className="grid grid-cols-12 items-center gap-2">
              <label className="col-span-4 text-[11px] font-medium text-[#6B6B66] dark:text-zinc-400">
                Release
              </label>
              <select
                data-testid={`${testIdPrefix}-release-select`}
                value={selectedRelease}
                onChange={(e) => onChangeSelectedRelease(e.target.value)}
                aria-label="Filtrar por release"
                className="col-span-8 px-2 py-1 rounded-[4px] border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs text-zinc-800 dark:text-zinc-200 outline-none cursor-pointer"
              >
                <option value="all">Todas las releases</option>
                {releases.map((r) => (
                  <option key={r.id} value={r.code}>
                    {r.code}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Row 7b: Equipo */}
          {onChangeSelectedTeam && (
            <div className="grid grid-cols-12 items-center gap-2">
              <label className="col-span-4 text-[11px] font-medium text-[#6B6B66] dark:text-zinc-400 flex items-center gap-1">
                <Users className="w-3 h-3" />
                <span>Equipo</span>
              </label>
              <select
                data-testid={`${testIdPrefix}-team-select`}
                value={selectedTeam}
                onChange={(e) => onChangeSelectedTeam(e.target.value)}
                aria-label="Filtrar por equipo"
                className="col-span-8 px-2 py-1 rounded-[4px] border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs text-zinc-800 dark:text-zinc-200 outline-none cursor-pointer"
              >
                <option value="all">Todos los equipos</option>
                {teams.map((team) => (
                  <option key={team} value={team}>
                    {team}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Row 7c: Etiqueta */}
          {onChangeSelectedTag && (
            <div className="grid grid-cols-12 items-center gap-2">
              <label className="col-span-4 text-[11px] font-medium text-[#6B6B66] dark:text-zinc-400 flex items-center gap-1">
                <Tag className="w-3 h-3" />
                <span>Etiqueta</span>
              </label>
              <select
                data-testid={`${testIdPrefix}-tag-select`}
                value={selectedTag}
                onChange={(e) => onChangeSelectedTag(e.target.value)}
                aria-label="Filtrar por etiqueta"
                className="col-span-8 px-2 py-1 rounded-[4px] border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs text-zinc-800 dark:text-zinc-200 outline-none cursor-pointer"
              >
                <option value="all">Todas las etiquetas</option>
                {tags.map((tag) => (
                  <option key={tag} value={tag}>
                    {`#${tag}`}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Row 9: Columnas visibles (collapsible, collapsed by default) */}
          {columns && columns.length > 0 && onToggleColumn && (
            <div
              data-testid={`${testIdPrefix}-panel-columns-section`}
              className="pt-2 border-t border-[#E2E2DC] dark:border-zinc-800"
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  data-testid={`${testIdPrefix}-panel-columns-toggle`}
                  data-expanded={columnsExpanded ? 'true' : 'false'}
                  onClick={() => setColumnsExpanded((prev) => !prev)}
                  className="flex items-center gap-1.5 text-[11px] font-medium text-[#6B6B66] dark:text-zinc-300 hover:text-[#0C0C09] dark:hover:text-white cursor-pointer select-none"
                >
                  <ChevronRight
                    className={`w-3.5 h-3.5 transition-transform duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      columnsExpanded ? 'rotate-90' : 'rotate-0'
                    }`}
                  />
                  <span>{`Columnas (${visibleColsCount}/${columns.length})`}</span>
                </button>
                {onResetColumns && (
                  <button
                    type="button"
                    onClick={onResetColumns}
                    className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    Seleccionar todas
                  </button>
                )}
              </div>
              <div
                className={`grid transition-[grid-template-rows,opacity] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  columnsExpanded ? 'grid-rows-[1fr] opacity-100 mt-2' : 'grid-rows-[0fr] opacity-0'
                }`}
              >
                <div className="overflow-hidden">
                  <div className="flex flex-wrap gap-1 max-h-32 overflow-y-auto pb-0.5">
                    {columns.map((col) => (
                      <button
                        key={col.key}
                        type="button"
                        data-testid={`${testIdPrefix}-panel-col-pill-${col.key}`}
                        onClick={() => onToggleColumn(col.key)}
                        className={`px-2 py-0.5 rounded-full border text-[10px] font-medium cursor-pointer transition ${
                          col.visible
                            ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                            : 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        {col.visible ? '✓ ' : ''}
                        {col.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
          </div>

          {/* Sticky Footer: Inline Save Filter Row + Gmail-style Actions */}
          <div className="shrink-0 px-4 py-2.5 border-t border-[#E2E2DC] dark:border-zinc-800 bg-[#FAFAF8] dark:bg-zinc-900/95 space-y-2">
          {/* Inline Save Filter Row */}
          {showSaveRow && (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                data-testid={`${testIdPrefix}-panel-save-filter-input`}
                value={newFilterName}
                onChange={(e) => setNewFilterName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newFilterName.trim()) {
                    e.preventDefault();
                    saveCurrentAsFilter(newFilterName);
                  }
                }}
                placeholder="Nombre del filtro guardado..."
                className="flex-1 px-2.5 py-1 rounded-[4px] border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs outline-none focus:border-indigo-500"
              />
              <button
                type="button"
                data-testid={`${testIdPrefix}-panel-save-filter-confirm`}
                onClick={() => saveCurrentAsFilter(newFilterName)}
                disabled={!newFilterName.trim()}
                className="px-2.5 py-1 rounded-[4px] bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold disabled:opacity-40 cursor-pointer"
              >
                Guardar
              </button>
              <button
                type="button"
                onClick={() => setShowSaveRow(false)}
                className="px-2 py-1 rounded-[4px] border border-zinc-300 dark:border-zinc-700 text-[11px] cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          )}

          {/* Gmail-style Footer Actions */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <button
              type="button"
              data-testid={`${testIdPrefix}-clear-filters-btn`}
              onClick={() => {
                setBuiltInActiveId(null);
                onClearFilters();
              }}
              className="text-[11px] font-medium text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-white cursor-pointer"
            >
              Restablecer
            </button>
            <div className="flex items-center gap-1.5 flex-wrap">
              {activeSavedFilterObj && (
                <button
                  type="button"
                  data-testid={`${testIdPrefix}-panel-update-filter-btn`}
                  onClick={() =>
                    saveCurrentAsFilter(activeSavedFilterObj.name, activeSavedFilterObj.id)
                  }
                  className="px-2.5 py-1 rounded-[4px] border border-indigo-500 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-[11px] font-semibold cursor-pointer"
                >
                  {`Actualizar "${activeSavedFilterObj.name}"`}
                </button>
              )}
              {(enableBuiltInSavedFilters || onSaveExternalSavedFilter) && (
                <button
                  type="button"
                  data-testid={`${testIdPrefix}-panel-create-filter-btn`}
                  onClick={() => setShowSaveRow(true)}
                  className="px-2.5 py-1 rounded-[4px] border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-[#0C0C09] dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-[11px] font-semibold cursor-pointer flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>Crear filtro</span>
                </button>
              )}
              <button
                type="button"
                data-testid={`${testIdPrefix}-panel-apply-btn`}
                onClick={() => {
                  setPanelOpen(false);
                  setShowSaveRow(false);
                }}
                className="px-3.5 py-1 rounded-full bg-[#0C0C09] dark:bg-zinc-100 text-white dark:text-[#0C0C09] text-[11px] font-semibold cursor-pointer"
              >
                Buscar
              </button>
            </div>
          </div>
          </div>
            </div>
          );
          return isPortaled ? createPortal(advancedPanelNode, document.body) : advancedPanelNode;
        })()}
      </div>

      {/* Optional external slot + Quick Saved Filter Pills (1-click apply + ✏️ full edit in Gmail panel) */}
      {savedFiltersSlot}

      {/* Quick Saved Filter Pills (1-click apply + ✏️ full edit in Gmail panel) */}
      {effectiveSavedFilters.length > 0 && (
        <div className="flex items-center gap-1 flex-wrap">
          {effectiveSavedFilters.map((f) => {
            const isAct = f.id === effectiveActiveFilterId;
            return (
              <div
                key={f.id}
                data-testid={`${testIdPrefix}-saved-pill-${f.id}`}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] h-6 transition ${
                  isAct
                    ? 'border-indigo-600 bg-indigo-600 text-white font-semibold'
                    : 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700'
                }`}
              >
                <button
                  type="button"
                  onClick={() => applyFilter(f)}
                  className="cursor-pointer truncate max-w-[120px] flex items-center gap-1"
                  title={`Aplicar filtro "${f.name}"`}
                >
                  {isAct && <Check className="w-2.5 h-2.5 shrink-0" />}
                  <span className="truncate">{f.name}</span>
                </button>
                {onOpenSavedFilterInNewTab && (
                  <button
                    type="button"
                    data-testid={`${testIdPrefix}-saved-pill-newtab-${f.id}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenSavedFilterInNewTab(f);
                    }}
                    className="opacity-75 hover:opacity-100 cursor-pointer p-0.5"
                    title={`Abrir "${f.name}" en una pestaña nueva`}
                    aria-label={`Abrir filtro ${f.name} en nueva pestaña`}
                  >
                    <ArrowUpRight className="w-2.5 h-2.5" />
                  </button>
                )}
                <button
                  type="button"
                  data-testid={`${testIdPrefix}-saved-pill-edit-${f.id}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    applyFilter(f);
                    setPanelOpen(true);
                    setShowSaveRow(false);
                  }}
                  className="opacity-75 hover:opacity-100 cursor-pointer p-0.5"
                  title="Editar todos los criterios de este filtro"
                >
                  <Pencil className="w-2.5 h-2.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteFilter(f.id);
                  }}
                  className="opacity-75 hover:opacity-100 cursor-pointer p-0.5"
                  title="Eliminar filtro guardado"
                >
                  <Trash2 className="w-2.5 h-2.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Portaled #tag Autocomplete Dropdown (shared across Planificación and Notas) */}
      {tagMenuOpen &&
        tagMenuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={tagMenuRef}
            data-testid={`${testIdPrefix}-search-tag-autocomplete`}
            style={{
              position: 'fixed',
              top: `${tagMenuPos.top}px`,
              left: `${tagMenuPos.left}px`,
              width: `${tagMenuPos.width}px`,
              zIndex: 90,
            }}
            className="rounded-[8px] border border-[#DFDFDA] dark:border-zinc-700 bg-white dark:bg-[#252524] shadow-xl py-1 text-xs overflow-hidden"
            onMouseDown={(e) => e.preventDefault()}
          >
            <div className="px-2.5 py-1 text-[10px] font-medium text-[#8A8A84] dark:text-zinc-400 flex items-center justify-between border-b border-[#EFEFEB] dark:border-zinc-800">
              <span>{tagHasHash ? 'Etiquetas' : 'Etiqueta sugerida'}</span>
              <span className="font-mono text-[9px] opacity-80">
                {tagHasHash ? '↑↓ / Tab · Enter' : 'Tab / ↓ + Enter · Esc'}
              </span>
            </div>
            <div className="max-h-56 overflow-y-auto py-0.5">
              {filteredTagSuggestions.map((item, idx) => {
                const isActive = idx === tagActiveIdx;
                const originBadge = item.isSystem
                  ? {
                      label: item.isDeveloperTag ? 'Sistema · Dev' : 'Sistema',
                      cls: item.isDeveloperTag
                        ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800'
                        : 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800',
                    }
                  : item.origins?.includes('inline') && !item.origins?.includes('structured')
                  ? { label: 'Inline', cls: 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800' }
                  : item.origins?.includes('structured')
                  ? { label: 'Estructurada', cls: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800' }
                  : null;
                return (
                  <button
                    key={item.tag.toLowerCase()}
                    type="button"
                    data-testid={`${testIdPrefix}-tag-suggestion-${item.tag}`}
                    onMouseEnter={() => setTagActiveIdx(idx)}
                    onClick={() => applyTagChipSuggestion(item.tag)}
                    className={`w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-100'
                        : 'text-[#0C0C09] dark:text-zinc-200 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800'
                    }`}
                  >
                    <span className="font-mono font-semibold text-[11px] truncate">#{item.tag}</span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      {originBadge && (
                        <span className={`px-1 py-0 rounded border text-[9px] font-medium ${originBadge.cls}`}>
                          {originBadge.label}
                        </span>
                      )}
                      {typeof item.usageCount === 'number' && (
                        <span className="text-[10px] font-mono text-[#8A8A84] dark:text-zinc-400">
                          {item.usageCount}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}

      {/* Selected Multi-Tag Chips with AND / OR toggle */}
      {selectedTags.length > 0 && (
        <div
          data-testid={`${testIdPrefix}-selected-tag-chips`}
          className="flex items-center gap-1 flex-wrap w-full pt-0.5"
        >
          {selectedTags.length >= 2 && onChangeTagMatchMode && (
            <button
              type="button"
              data-testid={`${testIdPrefix}-tag-match-mode-toggle`}
              onClick={() => onChangeTagMatchMode(tagMatchMode === 'and' ? 'or' : 'and')}
              className="px-1.5 h-5 rounded-[4px] border border-indigo-300 dark:border-indigo-700 bg-indigo-100 dark:bg-indigo-950/80 text-indigo-800 dark:text-indigo-200 font-mono text-[9.5px] font-bold cursor-pointer hover:bg-indigo-200 dark:hover:bg-indigo-900/70"
              title={
                tagMatchMode === 'and'
                  ? 'Coincidir TODAS las etiquetas (Y / AND). Clic para cambiar a O (OR).'
                  : 'Coincidir AL MENOS UNA etiqueta (O / OR). Clic para cambiar a Y (AND).'
              }
            >
              {tagMatchMode === 'and' ? 'Y' : 'O'}
            </button>
          )}
          {selectedTags.map((tag) => (
            <span
              key={tag.toLowerCase()}
              data-testid={`${testIdPrefix}-selected-tag-chip-${tag}`}
              className="inline-flex items-center gap-1 px-1.5 h-5 rounded-full bg-teal-50 dark:bg-teal-950/60 border border-teal-300 dark:border-teal-800 text-teal-800 dark:text-teal-200 font-mono text-[10px] font-semibold"
            >
              <span>#{tag}</span>
              <button
                type="button"
                onClick={() => removeSelectedTagChip(tag)}
                className="hover:text-rose-600 cursor-pointer"
                title={`Quitar etiqueta #${tag}`}
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Active Filter Chips (removable in 1 click) */}
      {!hideActiveChips && activeChips.length > 0 && (
        <div
          data-testid={`${testIdPrefix}-active-filter-chips`}
          className="flex items-center gap-1 flex-wrap max-w-full min-w-0"
        >
          {activeChips.map((chip) => (
            <span
              key={chip.key}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 font-mono text-[10px] h-6 max-w-full min-w-0"
              title={chip.label}
            >
              <span className="truncate">{chip.label}</span>
              <button
                type="button"
                onClick={chip.onRemove}
                className="hover:text-rose-600 cursor-pointer shrink-0"
                title="Quitar criterio"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
