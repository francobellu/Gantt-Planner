import { useCallback, useEffect, useRef, useState } from 'react';
import {
  GanttViewStateSnapshot,
  WORKSPACE_TABS_STORAGE_KEY,
  WorkspaceLayoutMode,
  WorkspaceTab,
} from '../types/gantt';
import type { StoredSavedFilter } from '../components/SearchFilterBar';

export interface PersistedWorkspaceTabsPayload {
  activeTabId: string;
  tabs: WorkspaceTab[];
}

export function getTabLayoutMode(
  tab: Pick<WorkspaceTab, 'viewFormat' | 'showTable' | 'pageView'>
): WorkspaceLayoutMode {
  if (tab.pageView === 'notes' || tab.viewFormat === 'notes') return 'notes';
  if (tab.viewFormat === 'table') return 'table';
  return tab.showTable ? 'split' : 'timeline';
}

export function resolveRelativeTabIndex(
  totalTabs: number,
  currentIndex: number,
  delta: 1 | -1
): number {
  if (totalTabs <= 1) return 0;
  const safeIdx = currentIndex >= 0 && currentIndex < totalTabs ? currentIndex : 0;
  return (safeIdx + delta + totalTabs) % totalTabs;
}

export function reorderTabsList<T extends { id: string }>(
  tabs: T[],
  sourceTabId: string,
  targetTabId: string,
  position: 'before' | 'after' = 'before'
): T[] {
  if (!sourceTabId || !targetTabId || sourceTabId === targetTabId) return tabs;
  const sourceIdx = tabs.findIndex((t) => t.id === sourceTabId);
  const targetIdxOriginal = tabs.findIndex((t) => t.id === targetTabId);
  if (sourceIdx === -1 || targetIdxOriginal === -1) return tabs;

  const movingTab = tabs[sourceIdx];
  const remaining = tabs.filter((_, idx) => idx !== sourceIdx);
  const targetIdx = remaining.findIndex((t) => t.id === targetTabId);
  if (targetIdx === -1) return tabs;

  const insertIdx = position === 'after' ? targetIdx + 1 : targetIdx;
  const next = [...remaining];
  next.splice(insertIdx, 0, movingTab);

  if (next.every((t, idx) => t.id === tabs[idx].id)) {
    return tabs;
  }
  return next;
}

export function resolveTabSearchQuery(
  tab: Pick<WorkspaceTab, 'pageView' | 'viewState' | 'notesViewState'>
): string {
  if (tab.pageView === 'notes') {
    return tab.notesViewState?.searchQuery ?? tab.viewState?.tableSearchQuery ?? '';
  }
  return tab.viewState?.tableSearchQuery ?? tab.notesViewState?.searchQuery ?? '';
}

export function hasTabActiveFilter(
  tab: Pick<WorkspaceTab, 'viewState' | 'notesViewState' | 'pageView'>
): boolean {
  const ns = tab.notesViewState;
  if (ns) {
    if (ns.searchQuery && ns.searchQuery.trim().length > 0) return true;
    if (
      ns.selectedFolder &&
      ns.selectedFolder !== 'all' &&
      ns.selectedFolder !== 'Todas' &&
      ns.selectedFolder !== 'Todos'
    ) {
      return true;
    }
    const sf = ns.structuredFilters;
    if (
      sf &&
      (sf.type !== 'all' ||
        sf.releaseId !== 'all' ||
        sf.platform !== 'all' ||
        sf.alertLevel !== 'all' ||
        sf.team !== 'all')
    ) {
      return true;
    }
  }
  const vs = tab.viewState;
  if (!vs) return false;
  if (vs.tableSearchQuery && vs.tableSearchQuery.trim().length > 0) return true;
  if (vs.tableExcludeQuery && vs.tableExcludeQuery.trim().length > 0) return true;
  if (vs.tableTypeFilter && vs.tableTypeFilter !== 'all') return true;
  if (vs.tablePlatformFilter && vs.tablePlatformFilter !== 'all') return true;
  if (vs.tableAlertFilter !== undefined && vs.tableAlertFilter !== 'all') return true;
  if (vs.tableReleaseFilter && vs.tableReleaseFilter !== 'all') return true;
  if (vs.tableTeamFilter && vs.tableTeamFilter !== 'all') return true;
  if (vs.tableTagFilter && vs.tableTagFilter !== 'all') return true;
  if (vs.showSubtasksOnFilter) return true;
  if (vs.showParentsOnFilter === false) return true;
  return false;
}

export function createViewStateFromSavedFilter(
  filter: StoredSavedFilter
): Partial<GanttViewStateSnapshot> {
  return {
    tableSearchQuery: filter.searchQuery ?? '',
    tableExcludeQuery: filter.excludeQuery ?? '',
    searchFields: filter.searchFields ? { ...filter.searchFields } : undefined,
    tableTypeFilter:
      (filter.selectedType as GanttViewStateSnapshot['tableTypeFilter']) ?? 'all',
    tablePlatformFilter: filter.selectedPlatform ?? 'all',
    tableAlertFilter: filter.selectedAlert ?? 'all',
    tableReleaseFilter: filter.selectedRelease ?? 'all',
    tableTeamFilter: filter.selectedTeam ?? 'all',
    tableTagFilter: filter.selectedTag ?? 'all',
    showSubtasksOnFilter: Boolean(filter.showSubtasksOnFilter),
    showParentsOnFilter: filter.showParentsOnFilter ?? true,
    activeSavedFilterId: filter.id,
  };
}

function sanitizeLoadedTabs(
  raw: unknown,
  fallbackTab: WorkspaceTab
): PersistedWorkspaceTabsPayload {
  if (!raw || typeof raw !== 'object') {
    return { activeTabId: fallbackTab.id, tabs: [fallbackTab] };
  }
  const obj = raw as Record<string, unknown>;
  const rawTabs = Array.isArray(obj.tabs) ? obj.tabs : [];
  const cleanTabs: WorkspaceTab[] = [];
  const seenIds = new Set<string>();
  for (const entry of rawTabs) {
    if (!entry || typeof entry !== 'object') continue;
    const t = entry as Record<string, unknown>;
    const id = typeof t.id === 'string' && t.id.trim() ? t.id.trim() : '';
    if (!id || seenIds.has(id)) continue;
    seenIds.add(id);
    const title =
      typeof t.title === 'string' && t.title.trim() ? t.title.trim() : `Vista ${cleanTabs.length + 1}`;
    const pageView: 'gantt' | 'notes' = t.pageView === 'notes' ? 'notes' : 'gantt';
    const viewFormat: 'gantt' | 'table' | 'notes' =
      t.viewFormat === 'table' ? 'table' : t.viewFormat === 'notes' ? 'notes' : 'gantt';
    const showTable = typeof t.showTable === 'boolean' ? t.showTable : true;
    const viewState =
      t.viewState && typeof t.viewState === 'object'
        ? { ...(t.viewState as Partial<GanttViewStateSnapshot>) }
        : {};
    const notesViewState =
      t.notesViewState && typeof t.notesViewState === 'object'
        ? { ...(t.notesViewState as WorkspaceTab['notesViewState']) }
        : undefined;
    cleanTabs.push({
      id,
      title,
      pageView,
      viewFormat,
      showTable,
      viewState,
      ...(notesViewState ? { notesViewState } : {}),
    });
  }
  if (cleanTabs.length === 0) {
    return { activeTabId: fallbackTab.id, tabs: [fallbackTab] };
  }
  const activeTabId =
    typeof obj.activeTabId === 'string' && seenIds.has(obj.activeTabId)
      ? obj.activeTabId
      : cleanTabs[0].id;
  return { activeTabId, tabs: cleanTabs };
}

function cloneViewState(vs: Partial<GanttViewStateSnapshot>): Partial<GanttViewStateSnapshot> {
  return {
    ...vs,
    searchFields: vs.searchFields ? { ...vs.searchFields } : undefined,
    collapsedReleaseIds: vs.collapsedReleaseIds ? [...vs.collapsedReleaseIds] : undefined,
    expandedFilteredNodes: vs.expandedFilteredNodes ? [...vs.expandedFilteredNodes] : undefined,
    multiSelectedItemIds: vs.multiSelectedItemIds ? [...vs.multiSelectedItemIds] : undefined,
    multiSelectedProjectIds: vs.multiSelectedProjectIds ? [...vs.multiSelectedProjectIds] : undefined,
  };
}

function cloneNotesViewState(
  ns: WorkspaceTab['notesViewState']
): WorkspaceTab['notesViewState'] {
  if (!ns) return undefined;
  return {
    ...ns,
    enabledCategories: ns.enabledCategories ? [...ns.enabledCategories] : undefined,
    structuredFilters: ns.structuredFilters ? { ...ns.structuredFilters } : undefined,
    filterCollapsedHierarchyKeys: ns.filterCollapsedHierarchyKeys
      ? [...ns.filterCollapsedHierarchyKeys]
      : undefined,
    expandedNoteIds: ns.expandedNoteIds ? [...ns.expandedNoteIds] : undefined,
    filterSectionOverrides: ns.filterSectionOverrides
      ? { ...ns.filterSectionOverrides }
      : undefined,
  };
}

function generateTabId(): string {
  return `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

interface UseWorkspaceTabsOptions {
  initialViewFormat: 'gantt' | 'table' | 'notes';
  initialShowTable: boolean;
  initialViewState?: Partial<GanttViewStateSnapshot>;
  initialNotesViewState?: WorkspaceTab['notesViewState'];
  /** When explicit SSR test props override initialView/initialShowTable, bypass localStorage override on the active tab */
  hasExplicitInitialOverride?: boolean;
}

export function useWorkspaceTabs({
  initialViewFormat,
  initialShowTable,
  initialViewState,
  initialNotesViewState,
  hasExplicitInitialOverride = false,
}: UseWorkspaceTabsOptions) {
  const [state, setState] = useState<PersistedWorkspaceTabsPayload>(() => {
    const fallbackTab: WorkspaceTab = {
      id: 'tab-general',
      title: 'General',
      viewFormat: initialViewFormat,
      showTable: initialShowTable,
      viewState: initialViewState ? cloneViewState(initialViewState) : {},
      ...(initialNotesViewState ? { notesViewState: cloneNotesViewState(initialNotesViewState) } : {}),
    };
    if (hasExplicitInitialOverride) {
      return { activeTabId: fallbackTab.id, tabs: [fallbackTab] };
    }
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(WORKSPACE_TABS_STORAGE_KEY);
        if (raw) {
          return sanitizeLoadedTabs(JSON.parse(raw), fallbackTab);
        }
      }
    } catch {}
    return { activeTabId: fallbackTab.id, tabs: [fallbackTab] };
  });

  // Live map of each tab's freshest viewState (including scroll) so switching/duplicating
  // always reads the latest snapshot without causing extra re-renders on every scroll tick.
  const liveViewStateByTabRef = useRef<Map<string, Partial<GanttViewStateSnapshot>>>(new Map());
  const liveNotesViewStateByTabRef = useRef<Map<string, WorkspaceTab['notesViewState']>>(new Map());
  if (liveViewStateByTabRef.current.size === 0) {
    for (const t of state.tabs) {
      liveViewStateByTabRef.current.set(t.id, t.viewState);
      if (t.notesViewState) {
        liveNotesViewStateByTabRef.current.set(t.id, t.notesViewState);
      }
    }
  }

  const persistTabsToStorage = useCallback((payload: PersistedWorkspaceTabsPayload) => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const hydrated: PersistedWorkspaceTabsPayload = {
          activeTabId: payload.activeTabId,
          tabs: payload.tabs.map((t) => {
            const notesSnap = liveNotesViewStateByTabRef.current.get(t.id) ?? t.notesViewState;
            return {
              ...t,
              viewState: liveViewStateByTabRef.current.get(t.id) ?? t.viewState,
              ...(notesSnap ? { notesViewState: notesSnap } : {}),
            };
          }),
        };
        window.localStorage.setItem(WORKSPACE_TABS_STORAGE_KEY, JSON.stringify(hydrated));
      }
    } catch {}
  }, []);

  useEffect(() => {
    persistTabsToStorage(state);
  }, [state, persistTabsToStorage]);

  const rawActiveTab = state.tabs.find((t) => t.id === state.activeTabId) || state.tabs[0];
  const liveActiveViewState =
    liveViewStateByTabRef.current.get(rawActiveTab.id) ?? rawActiveTab.viewState;
  const liveActiveNotesViewState =
    liveNotesViewStateByTabRef.current.get(rawActiveTab.id) ?? rawActiveTab.notesViewState;
  const activeTab: WorkspaceTab =
    liveActiveViewState === rawActiveTab.viewState &&
    liveActiveNotesViewState === rawActiveTab.notesViewState
      ? rawActiveTab
      : {
          ...rawActiveTab,
          viewState: liveActiveViewState,
          ...(liveActiveNotesViewState ? { notesViewState: liveActiveNotesViewState } : {}),
        };

  const syncTabsWithLive = (tabs: WorkspaceTab[]): WorkspaceTab[] =>
    tabs.map((t) => {
      const notesSnap = liveNotesViewStateByTabRef.current.get(t.id) ?? t.notesViewState;
      return {
        ...t,
        viewState: liveViewStateByTabRef.current.get(t.id) ?? t.viewState,
        ...(notesSnap ? { notesViewState: notesSnap } : {}),
      };
    });

  const selectTab = useCallback((tabId: string) => {
    setState((prev) => {
      if (prev.activeTabId === tabId) return prev;
      if (!prev.tabs.some((t) => t.id === tabId)) return prev;
      return { activeTabId: tabId, tabs: syncTabsWithLive(prev.tabs) };
    });
  }, []);

  const selectTabByIndex = useCallback((index: number) => {
    setState((prev) => {
      const target = prev.tabs[index];
      if (!target || target.id === prev.activeTabId) return prev;
      return { activeTabId: target.id, tabs: syncTabsWithLive(prev.tabs) };
    });
  }, []);

  const selectRelativeTab = useCallback((delta: 1 | -1) => {
    setState((prev) => {
      if (prev.tabs.length <= 1) return prev;
      const curIdx = prev.tabs.findIndex((t) => t.id === prev.activeTabId);
      const nextIdx = resolveRelativeTabIndex(prev.tabs.length, curIdx, delta);
      const target = prev.tabs[nextIdx];
      if (!target || target.id === prev.activeTabId) return prev;
      return { activeTabId: target.id, tabs: syncTabsWithLive(prev.tabs) };
    });
  }, []);

  const createTab = useCallback(
    (opts?: {
      title?: string;
      pageView?: 'gantt' | 'notes';
      viewFormat?: 'gantt' | 'table' | 'notes';
      showTable?: boolean;
      viewState?: Partial<GanttViewStateSnapshot>;
    }) => {
      setState((prev) => {
        const syncedTabs = syncTabsWithLive(prev.tabs);
        const current = syncedTabs.find((t) => t.id === prev.activeTabId) || syncedTabs[0];
        const nextId = generateTabId();
        const nextViewState = opts?.viewState ? cloneViewState(opts.viewState) : {};
        const nextTab: WorkspaceTab = {
          id: nextId,
          title: opts?.title?.trim() || `Vista ${syncedTabs.length + 1}`,
          pageView: opts?.pageView ?? 'gantt',
          viewFormat: opts?.viewFormat ?? current?.viewFormat ?? 'gantt',
          showTable: opts?.showTable ?? (current?.viewFormat === 'table' ? true : current?.showTable ?? true),
          viewState: nextViewState,
        };
        liveViewStateByTabRef.current.set(nextId, nextViewState);
        return {
          activeTabId: nextId,
          tabs: [...syncedTabs, nextTab],
        };
      });
    },
    []
  );

  const duplicateTab = useCallback((sourceTabId: string) => {
    setState((prev) => {
      const syncedTabs = syncTabsWithLive(prev.tabs);
      const source = syncedTabs.find((t) => t.id === sourceTabId) || syncedTabs[0];
      if (!source) return prev;
      const nextId = generateTabId();
      const clonedState = cloneViewState(source.viewState);
      const clonedNotesState = cloneNotesViewState(source.notesViewState);
      const nextTab: WorkspaceTab = {
        id: nextId,
        title: `${source.title} (copia)`,
        pageView: source.pageView ?? 'gantt',
        viewFormat: source.viewFormat,
        showTable: source.showTable,
        viewState: clonedState,
        ...(clonedNotesState ? { notesViewState: clonedNotesState } : {}),
      };
      liveViewStateByTabRef.current.set(nextId, clonedState);
      if (clonedNotesState) {
        liveNotesViewStateByTabRef.current.set(nextId, clonedNotesState);
      }
      const srcIdx = syncedTabs.findIndex((t) => t.id === source.id);
      const nextTabs = [...syncedTabs];
      nextTabs.splice(srcIdx + 1, 0, nextTab);
      return {
        activeTabId: nextId,
        tabs: nextTabs,
      };
    });
  }, []);

  const renameTab = useCallback((tabId: string, nextTitle: string) => {
    const trimmed = nextTitle.trim();
    if (!trimmed) return;
    setState((prev) => ({
      ...prev,
      tabs: prev.tabs.map((t) => (t.id === tabId ? { ...t, title: trimmed } : t)),
    }));
  }, []);

  const closeTab = useCallback((tabId: string) => {
    setState((prev) => {
      if (prev.tabs.length <= 1) return prev;
      const idx = prev.tabs.findIndex((t) => t.id === tabId);
      if (idx === -1) return prev;
      liveViewStateByTabRef.current.delete(tabId);
      liveNotesViewStateByTabRef.current.delete(tabId);
      const nextTabs = syncTabsWithLive(prev.tabs.filter((t) => t.id !== tabId));
      const nextActiveId =
        prev.activeTabId === tabId
          ? nextTabs[Math.max(0, idx - 1)].id
          : prev.activeTabId;
      return { activeTabId: nextActiveId, tabs: nextTabs };
    });
  }, []);

  const closeOtherTabs = useCallback((keepTabId: string) => {
    setState((prev) => {
      const target = prev.tabs.find((t) => t.id === keepTabId);
      if (!target || prev.tabs.length <= 1) return prev;
      for (const t of prev.tabs) {
        if (t.id !== keepTabId) {
          liveViewStateByTabRef.current.delete(t.id);
          liveNotesViewStateByTabRef.current.delete(t.id);
        }
      }
      return {
        activeTabId: keepTabId,
        tabs: syncTabsWithLive([target]),
      };
    });
  }, []);

  const updateTabLayout = useCallback(
    (
      tabId: string,
      patch: {
        pageView?: 'gantt' | 'notes';
        viewFormat?: 'gantt' | 'table' | 'notes';
        showTable?: boolean;
      }
    ) => {
      setState((prev) => ({
        ...prev,
        tabs: prev.tabs.map((t) =>
          t.id === tabId
            ? {
                ...t,
                pageView: patch.pageView ?? t.pageView,
                viewFormat: patch.viewFormat ?? t.viewFormat,
                showTable: patch.showTable ?? t.showTable,
              }
            : t
        ),
      }));
    },
    []
  );

  const updateTabViewState = useCallback(
    (tabId: string, snapshot: GanttViewStateSnapshot) => {
      const prevSnap = liveViewStateByTabRef.current.get(tabId);
      liveViewStateByTabRef.current.set(tabId, snapshot);

      // Persist immediately to localStorage so scroll/filter changes survive page reloads
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          const raw = window.localStorage.getItem(WORKSPACE_TABS_STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as PersistedWorkspaceTabsPayload;
            if (Array.isArray(parsed.tabs)) {
              const updated: PersistedWorkspaceTabsPayload = {
                ...parsed,
                tabs: parsed.tabs.map((t) => (t.id === tabId ? { ...t, viewState: snapshot } : t)),
              };
              window.localStorage.setItem(WORKSPACE_TABS_STORAGE_KEY, JSON.stringify(updated));
            }
          }
        }
      } catch {}

      // Only trigger a React state update if the filter-active indicator dot would change
      const prevHadFilter = prevSnap ? hasTabActiveFilter({ viewState: prevSnap }) : false;
      const nextHadFilter = hasTabActiveFilter({ viewState: snapshot });
      if (prevHadFilter !== nextHadFilter) {
        setState((prev) => ({
          ...prev,
          tabs: prev.tabs.map((t) => (t.id === tabId ? { ...t, viewState: snapshot } : t)),
        }));
      }
    },
    []
  );

  const updateTabNotesState = useCallback(
    (tabId: string, snapshot: NonNullable<WorkspaceTab['notesViewState']>) => {
      const prevNotesSnap = liveNotesViewStateByTabRef.current.get(tabId);
      const curViewSnap = liveViewStateByTabRef.current.get(tabId) ?? {};
      liveNotesViewStateByTabRef.current.set(tabId, snapshot);
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          const raw = window.localStorage.getItem(WORKSPACE_TABS_STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as PersistedWorkspaceTabsPayload;
            if (Array.isArray(parsed.tabs)) {
              const updated: PersistedWorkspaceTabsPayload = {
                ...parsed,
                tabs: parsed.tabs.map((t) =>
                  t.id === tabId ? { ...t, notesViewState: snapshot } : t
                ),
              };
              window.localStorage.setItem(WORKSPACE_TABS_STORAGE_KEY, JSON.stringify(updated));
            }
          }
        }
      } catch {}

      const prevHadFilter = hasTabActiveFilter({
        viewState: curViewSnap,
        notesViewState: prevNotesSnap,
      });
      const nextHadFilter = hasTabActiveFilter({
        viewState: curViewSnap,
        notesViewState: snapshot,
      });
      if (prevHadFilter !== nextHadFilter) {
        setState((prev) => ({
          ...prev,
          tabs: prev.tabs.map((t) =>
            t.id === tabId ? { ...t, notesViewState: snapshot } : t
          ),
        }));
      }
    },
    []
  );

  const reorderTabs = useCallback(
    (sourceTabId: string, targetTabId: string, position: 'before' | 'after' = 'before') => {
      setState((prev) => {
        const syncedTabs = syncTabsWithLive(prev.tabs);
        const reordered = reorderTabsList(syncedTabs, sourceTabId, targetTabId, position);
        if (reordered === syncedTabs) return prev;
        return { ...prev, tabs: reordered };
      });
    },
    []
  );

  const openSavedFilterInNewTab = useCallback(
    (filter: StoredSavedFilter) => {
      createTab({
        title: filter.name,
        viewState: createViewStateFromSavedFilter(filter),
      });
    },
    [createTab]
  );

  return {
    tabs: state.tabs,
    activeTabId: activeTab.id,
    activeTab,
    selectTab,
    selectTabByIndex,
    selectRelativeTab,
    createTab,
    duplicateTab,
    renameTab,
    closeTab,
    closeOtherTabs,
    reorderTabs,
    updateTabLayout,
    updateTabViewState,
    updateTabNotesState,
    openSavedFilterInNewTab,
  };
}
