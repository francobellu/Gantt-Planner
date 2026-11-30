import { useCallback, useRef, useState } from 'react';

/** Single localStorage key shared by Cronograma and Planificación saved filters. */
export const SAVED_FILTERS_STORAGE_KEY = 'gantt_report_saved_filters_v1';

export function readSavedFiltersFromStorage<T>(key: string = SAVED_FILTERS_STORAGE_KEY): T[] {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as T[];
    }
  } catch {}
  return [];
}

export function writeSavedFiltersToStorage<T>(
  next: T[],
  key: string = SAVED_FILTERS_STORAGE_KEY
): void {
  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch {}
}

interface UseSavedFiltersOptions<T> {
  /** Explicit initial list (e.g. tests / persisted app state); skips reading localStorage. */
  initial?: T[];
  /** When false the hook is inert: empty list and nothing is read or written. */
  enabled?: boolean;
  storageKey?: string;
}

export interface UseSavedFiltersResult<T extends { id: string; name: string }> {
  filters: T[];
  /** Replaces the list (value or updater) and persists it to localStorage. */
  setFilters: (updater: T[] | ((prev: T[]) => T[])) => T[];
  /** Updates an existing filter (by existingId or case-insensitive name) or appends a newly created one, persisting to localStorage. Returns the saved filter id. */
  upsertFilter: (params: {
    name: string;
    existingId?: string;
    buildUpdate: (existing: T, trimmedName: string) => T;
    buildCreate: (trimmedName: string) => T;
  }) => string | null;
  /** Updates an existing filter by id (shallow merge) and persists. */
  patchFilter: (id: string, patch: Partial<T>) => void;
  /** Removes a filter by id and persists. */
  removeFilter: (id: string) => void;
  /** Re-reads the list from localStorage (picks up changes made from the other view). */
  reload: () => void;
}

/**
 * Single CRUD + persistence implementation for saved filters, shared by
 * Cronograma (via SearchFilterBar built-in filters) and Planificación (ReportsView).
 */
export function useSavedFilters<T extends { id: string; name: string }>(
  options: UseSavedFiltersOptions<T> = {}
): UseSavedFiltersResult<T> {
  const { initial, enabled = true, storageKey = SAVED_FILTERS_STORAGE_KEY } = options;

  const [filters, setFiltersState] = useState<T[]>(() => {
    if (!enabled) return [];
    if (initial && Array.isArray(initial)) return initial;
    return readSavedFiltersFromStorage<T>(storageKey);
  });
  const filtersRef = useRef<T[]>(filters);
  filtersRef.current = filters;

  const setFilters = useCallback(
    (updater: T[] | ((prev: T[]) => T[])): T[] => {
      if (!enabled) return filtersRef.current;
      const next =
        typeof updater === 'function'
          ? (updater as (prev: T[]) => T[])(filtersRef.current)
          : updater;
      filtersRef.current = next;
      setFiltersState(next);
      writeSavedFiltersToStorage(next, storageKey);
      return next;
    },
    [enabled, storageKey]
  );

  const upsertFilter = useCallback(
    ({
      name,
      existingId,
      buildUpdate,
      buildCreate,
    }: {
      name: string;
      existingId?: string;
      buildUpdate: (existing: T, trimmedName: string) => T;
      buildCreate: (trimmedName: string) => T;
    }): string | null => {
      const trimmed = name.trim();
      if (!trimmed || !enabled) return null;
      const current = filtersRef.current;
      const targetIdx = existingId
        ? current.findIndex((f) => f.id === existingId)
        : current.findIndex((f) => f.name.toLowerCase() === trimmed.toLowerCase());
      if (targetIdx >= 0) {
        const target = current[targetIdx];
        const updatedItem = buildUpdate(target, trimmed);
        setFilters((prev) => prev.map((f, idx) => (idx === targetIdx ? updatedItem : f)));
        return target.id;
      }
      const created = buildCreate(trimmed);
      setFilters((prev) => [...prev, created]);
      return created.id;
    },
    [enabled, setFilters]
  );

  const patchFilter = useCallback(
    (id: string, patch: Partial<T>) => {
      if (!filtersRef.current.some((f) => f.id === id)) return;
      setFilters((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));
    },
    [setFilters]
  );

  const removeFilter = useCallback(
    (id: string) => {
      setFilters((prev) => prev.filter((f) => f.id !== id));
    },
    [setFilters]
  );

  const reload = useCallback(() => {
    if (!enabled) return;
    const fresh = readSavedFiltersFromStorage<T>(storageKey);
    filtersRef.current = fresh;
    setFiltersState(fresh);
  }, [enabled, storageKey]);

  return { filters, setFilters, upsertFilter, patchFilter, removeFilter, reload };
}
