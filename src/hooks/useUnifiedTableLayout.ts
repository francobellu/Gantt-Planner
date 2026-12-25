import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ALL_UNIFIED_COL_KEYS,
  DEFAULT_UNIFIED_COLUMN_PRESETS,
  GANTT_DEFAULT_VISIBLE_COLS,
  TABLE_DEFAULT_VISIBLE_COLS,
  UNIFIED_COLUMNS,
  UNIFIED_COLUMN_MAP,
  UnifiedColumnDef,
  UnifiedColumnKey,
  UnifiedColumnPreset,
  UnifiedViewFormat,
  computeAutoFitUnifiedColumnWidth,
  createUnifiedColumnPreset,
  isValidUnifiedColumnKey,
  normalizeUnifiedColumnOrder,
  sanitizeUnifiedColumnKeys,
} from '../components/UnifiedTableColumns';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export const UNIFIED_VISIBLE_COLS_KEY = 'ganttflow_unified_visible_cols_v1';
export const UNIFIED_COL_ORDER_KEY = 'ganttflow_unified_col_order_v1';
export const UNIFIED_COL_WIDTHS_KEY = 'ganttflow_unified_col_widths_v1';
export const UNIFIED_CUSTOM_PRESETS_KEY = 'gantt_report_column_presets_v1';

// Legacy storage keys read once for seamless migration of existing user preferences
const LEGACY_GANTT_COLS_KEY = 'ganttflow_visible_cols';
const LEGACY_REPORT_HIDDEN_COLS_KEY = 'ganttflow_report_hidden_cols_v1';
const LEGACY_REPORT_COL_WIDTHS_KEY = 'ganttflow_report_col_widths_v1';
const LEGACY_REPORT_COL_ORDER_KEY = 'ganttflow_report_col_order_v1';

function readJsonStorage<T>(key: string): T | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJsonStorage(key: string, value: unknown): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

function loadInitialVisibleCols(initialLegacyGanttCols?: {
  team?: boolean;
  dates?: boolean;
  dur?: boolean;
  slack?: boolean;
  deps?: boolean;
}): Record<UnifiedViewFormat, UnifiedColumnKey[]> {
  const stored = readJsonStorage<Partial<Record<UnifiedViewFormat, string[]>>>(
    UNIFIED_VISIBLE_COLS_KEY
  );

  // Build Gantt defaults (respecting initial prop or legacy localStorage key)
  let ganttCols: UnifiedColumnKey[];
  if (initialLegacyGanttCols) {
    const merged = {
      team: true,
      deps: true,
      dates: false,
      dur: false,
      slack: false,
      ...initialLegacyGanttCols,
    };
    ganttCols = ['name'];
    if (merged.team) ganttCols.push('team');
    if (merged.dates) ganttCols.push('dates');
    if (merged.dur) ganttCols.push('duration');
    if (merged.slack) ganttCols.push('slack');
    if (merged.deps) ganttCols.push('dependency');
  } else if (stored?.gantt && Array.isArray(stored.gantt)) {
    ganttCols = sanitizeUnifiedColumnKeys(stored.gantt, GANTT_DEFAULT_VISIBLE_COLS);
  } else {
    const legacyGantt = readJsonStorage<Record<string, boolean>>(LEGACY_GANTT_COLS_KEY);
    if (legacyGantt && typeof legacyGantt === 'object') {
      const derived: UnifiedColumnKey[] = ['name'];
      if (legacyGantt.team) derived.push('team');
      if (legacyGantt.dates) derived.push('dates');
      if (legacyGantt.dur) derived.push('duration');
      if (legacyGantt.slack) derived.push('slack');
      if (legacyGantt.deps) derived.push('dependency');
      ganttCols = sanitizeUnifiedColumnKeys(derived, GANTT_DEFAULT_VISIBLE_COLS);
    } else {
      ganttCols = [...GANTT_DEFAULT_VISIBLE_COLS];
    }
  }

  // Build Tabla defaults (migrating legacy ReportsView hidden columns if present)
  let tableCols: UnifiedColumnKey[];
  if (stored?.table && Array.isArray(stored.table)) {
    tableCols = sanitizeUnifiedColumnKeys(stored.table, TABLE_DEFAULT_VISIBLE_COLS);
  } else {
    const legacyHidden = readJsonStorage<Record<string, Record<string, boolean>>>(
      LEGACY_REPORT_HIDDEN_COLS_KEY
    );
    const cronoHidden = legacyHidden?.cronograma;
    if (cronoHidden && typeof cronoHidden === 'object') {
      const migrated = TABLE_DEFAULT_VISIBLE_COLS.filter((k) => k === 'name' || !cronoHidden[k]);
      tableCols = sanitizeUnifiedColumnKeys(migrated, TABLE_DEFAULT_VISIBLE_COLS);
    } else {
      tableCols = [...TABLE_DEFAULT_VISIBLE_COLS];
    }
  }

  return { gantt: ganttCols, table: tableCols, notes: [...ganttCols] };
}

function loadInitialColOrder(): Record<UnifiedViewFormat, UnifiedColumnKey[]> {
  const stored = readJsonStorage<Partial<Record<UnifiedViewFormat, string[]>>>(
    UNIFIED_COL_ORDER_KEY
  );
  if (stored) {
    return {
      gantt: normalizeUnifiedColumnOrder(stored.gantt),
      table: normalizeUnifiedColumnOrder(stored.table),
      notes: normalizeUnifiedColumnOrder(stored.notes ?? stored.gantt),
    };
  }
  const legacyOrder = readJsonStorage<Record<string, string[]>>(LEGACY_REPORT_COL_ORDER_KEY);
  return {
    gantt: normalizeUnifiedColumnOrder(ALL_UNIFIED_COL_KEYS),
    table: normalizeUnifiedColumnOrder(legacyOrder?.cronograma),
    notes: normalizeUnifiedColumnOrder(ALL_UNIFIED_COL_KEYS),
  };
}

function loadInitialColWidths(): Record<UnifiedColumnKey, number> {
  const base = {} as Record<UnifiedColumnKey, number>;
  for (const col of UNIFIED_COLUMNS) {
    base[col.key] = col.defaultWidth;
  }
  const stored = readJsonStorage<Record<string, number>>(UNIFIED_COL_WIDTHS_KEY);
  if (stored && typeof stored === 'object') {
    for (const [k, v] of Object.entries(stored)) {
      if (isValidUnifiedColumnKey(k) && typeof v === 'number' && Number.isFinite(v)) {
        const def = UNIFIED_COLUMN_MAP[k];
        base[k] = Math.max(def.minWidth, Math.min(960, Math.round(v)));
      }
    }
    return base;
  }
  const legacyWidths = readJsonStorage<Record<string, Record<string, number>>>(
    LEGACY_REPORT_COL_WIDTHS_KEY
  );
  const cronoWidths = legacyWidths?.cronograma;
  if (cronoWidths && typeof cronoWidths === 'object') {
    for (const [k, v] of Object.entries(cronoWidths)) {
      if (isValidUnifiedColumnKey(k) && typeof v === 'number' && Number.isFinite(v)) {
        const def = UNIFIED_COLUMN_MAP[k];
        base[k] = Math.max(def.minWidth, Math.min(960, Math.round(v)));
      }
    }
  }
  return base;
}

function loadInitialCustomPresets(): UnifiedColumnPreset[] {
  const stored = readJsonStorage<Array<Record<string, unknown>>>(UNIFIED_CUSTOM_PRESETS_KEY);
  if (!Array.isArray(stored)) return [];
  const result: UnifiedColumnPreset[] = [];
  for (const raw of stored) {
    if (!raw || typeof raw !== 'object') continue;
    const id = typeof raw.id === 'string' ? raw.id : '';
    const name = typeof raw.name === 'string' ? raw.name : '';
    if (!id || !name) continue;
    // Migrate legacy ReportsView custom presets (tab: 'cronograma' -> format: 'table')
    const rawFormat = raw.format;
    const rawTab = raw.tab;
    if (rawTab === 'releases' || rawTab === 'projects') continue;
    const format: UnifiedViewFormat =
      rawFormat === 'gantt' ? 'gantt' : 'table';
    const visibleColKeys = sanitizeUnifiedColumnKeys(
      Array.isArray(raw.visibleColKeys) ? (raw.visibleColKeys as string[]) : undefined,
      format === 'gantt' ? GANTT_DEFAULT_VISIBLE_COLS : TABLE_DEFAULT_VISIBLE_COLS
    );
    const colOrder = Array.isArray(raw.colOrder)
      ? normalizeUnifiedColumnOrder(raw.colOrder as string[])
      : undefined;
    result.push({ id, name, format, visibleColKeys, colOrder, isCustom: true });
  }
  return result;
}

export interface UseUnifiedTableLayoutOptions {
  viewFormat: UnifiedViewFormat;
  initialLegacyGanttCols?: {
    team?: boolean;
    dates?: boolean;
    dur?: boolean;
    slack?: boolean;
    deps?: boolean;
  };
  /** Optional container ref used for FLIP column-reorder animation. */
  tableRootRef?: React.RefObject<HTMLDivElement | null>;
  /** Callback fired whenever visible columns or order change (e.g. to sync active saved filter). */
  onLayoutChanged?: (payload: {
    format: UnifiedViewFormat;
    visibleColKeys: UnifiedColumnKey[];
    colOrder: UnifiedColumnKey[];
  }) => void;
}

export function useUnifiedTableLayout({
  viewFormat,
  initialLegacyGanttCols,
  tableRootRef,
  onLayoutChanged,
}: UseUnifiedTableLayoutOptions) {
  const [visibleColsByFormat, setVisibleColsByFormat] = useState<
    Record<UnifiedViewFormat, UnifiedColumnKey[]>
  >(() => loadInitialVisibleCols(initialLegacyGanttCols));

  const [colOrderByFormat, setColOrderByFormat] = useState<
    Record<UnifiedViewFormat, UnifiedColumnKey[]>
  >(() => loadInitialColOrder());

  const [colWidths, setColWidths] = useState<Record<UnifiedColumnKey, number>>(
    () => loadInitialColWidths()
  );

  const [customPresets, setCustomPresets] = useState<UnifiedColumnPreset[]>(
    () => loadInitialCustomPresets()
  );

  const [dragColKey, setDragColKey] = useState<UnifiedColumnKey | null>(null);
  const [dragOverColKey, setDragOverColKey] = useState<UnifiedColumnKey | null>(null);

  const pendingColFlipRef = useRef<{
    movedKey: string;
    prevLeftByKey: Map<string, number>;
  } | null>(null);

  const onLayoutChangedRef = useRef(onLayoutChanged);
  onLayoutChangedRef.current = onLayoutChanged;

  // Persist visible cols, order, widths, and legacy ganttflow_visible_cols compatibility
  useEffect(() => {
    writeJsonStorage(UNIFIED_VISIBLE_COLS_KEY, visibleColsByFormat);
    const ganttSet = new Set(visibleColsByFormat.gantt);
    writeJsonStorage(LEGACY_GANTT_COLS_KEY, {
      team: ganttSet.has('team'),
      dates: ganttSet.has('dates'),
      dur: ganttSet.has('duration'),
      slack: ganttSet.has('slack'),
      deps: ganttSet.has('dependency'),
    });
  }, [visibleColsByFormat]);

  useEffect(() => {
    writeJsonStorage(UNIFIED_COL_ORDER_KEY, colOrderByFormat);
  }, [colOrderByFormat]);

  useEffect(() => {
    writeJsonStorage(UNIFIED_COL_WIDTHS_KEY, colWidths);
  }, [colWidths]);

  useEffect(() => {
    writeJsonStorage(UNIFIED_CUSTOM_PRESETS_KEY, customPresets);
  }, [customPresets]);

  // FLIP lateral animation after reordering columns
  useIsomorphicLayoutEffect(() => {
    const flip = pendingColFlipRef.current;
    if (!flip) return;
    pendingColFlipRef.current = null;
    const root = tableRootRef?.current;
    if (!root) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const headerCells = Array.from(
      root.querySelectorAll<HTMLElement>('[data-unified-col-header]')
    );
    const deltas = new Map<string, number>();
    for (const el of headerCells) {
      const k = el.dataset.unifiedColHeader;
      if (!k) continue;
      const prevLeft = flip.prevLeftByKey.get(k);
      if (prevLeft === undefined) continue;
      const dx = prevLeft - el.getBoundingClientRect().left;
      if (Math.abs(dx) > 1) deltas.set(k, dx);
    }
    if (deltas.size === 0) return;

    const affected: HTMLElement[] = [];
    for (const [k, dx] of deltas.entries()) {
      const cells = root.querySelectorAll<HTMLElement>(
        `[data-unified-col-header="${k}"], [data-unified-col-cell="${k}"]`
      );
      const isMoved = k === flip.movedKey;
      cells.forEach((cell) => {
        cell.style.transition = 'none';
        cell.style.transform = `translateX(${dx}px)`;
        cell.classList.add(isMoved ? 'report-col-flip-moving' : 'report-col-flip-shifted');
        affected.push(cell);
      });
    }

    void root.offsetWidth;

    for (const cell of affected) {
      cell.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
      cell.style.transform = 'translateX(0)';
    }

    const timer = window.setTimeout(() => {
      for (const cell of affected) {
        cell.style.transition = '';
        cell.style.transform = '';
        cell.classList.remove('report-col-flip-moving', 'report-col-flip-shifted');
      }
    }, 240);

    return () => window.clearTimeout(timer);
  }, [colOrderByFormat, tableRootRef]);

  const orderedAllCols: UnifiedColumnDef[] = useMemo(() => {
    const order = colOrderByFormat[viewFormat] || ALL_UNIFIED_COL_KEYS;
    return order.map((k) => UNIFIED_COLUMN_MAP[k]).filter(Boolean);
  }, [colOrderByFormat, viewFormat]);

  const activeVisibleKeySet = useMemo(
    () => new Set(visibleColsByFormat[viewFormat] || []),
    [visibleColsByFormat, viewFormat]
  );

  const visibleCols: UnifiedColumnDef[] = useMemo(
    () => orderedAllCols.filter((c) => c.key === 'name' || activeVisibleKeySet.has(c.key)),
    [orderedAllCols, activeVisibleKeySet]
  );

  const totalColumnsWidth = useMemo(
    () => visibleCols.reduce((sum, c) => sum + (colWidths[c.key] ?? c.defaultWidth), 0),
    [visibleCols, colWidths]
  );

  /** Legacy compatibility shape used by SearchFilterBar ganttVisibleColumns sync & tests. */
  const legacyGanttVisibleColumns = useMemo(() => {
    const set = new Set(visibleColsByFormat.gantt);
    return {
      team: set.has('team'),
      dates: set.has('dates'),
      dur: set.has('duration'),
      slack: set.has('slack'),
      deps: set.has('dependency'),
    };
  }, [visibleColsByFormat.gantt]);

  const toggleColumn = useCallback(
    (key: UnifiedColumnKey) => {
      if (key === 'name') return;
      setVisibleColsByFormat((prev) => {
        const cur = prev[viewFormat];
        const next = cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key];
        const nextState = { ...prev, [viewFormat]: next };
        onLayoutChangedRef.current?.({
          format: viewFormat,
          visibleColKeys: next,
          colOrder: colOrderByFormat[viewFormat],
        });
        return nextState;
      });
    },
    [viewFormat, colOrderByFormat]
  );

  const hideColumn = useCallback(
    (key: UnifiedColumnKey) => {
      if (key === 'name') return;
      setVisibleColsByFormat((prev) => {
        const cur = prev[viewFormat];
        if (!cur.includes(key)) return prev;
        const next = cur.filter((k) => k !== key);
        onLayoutChangedRef.current?.({
          format: viewFormat,
          visibleColKeys: next,
          colOrder: colOrderByFormat[viewFormat],
        });
        return { ...prev, [viewFormat]: next };
      });
    },
    [viewFormat, colOrderByFormat]
  );

  const showAllColumns = useCallback(() => {
    const all = [...TABLE_DEFAULT_VISIBLE_COLS];
    setVisibleColsByFormat((prev) => {
      onLayoutChangedRef.current?.({
        format: viewFormat,
        visibleColKeys: all,
        colOrder: colOrderByFormat[viewFormat],
      });
      return { ...prev, [viewFormat]: all };
    });
  }, [viewFormat, colOrderByFormat]);

  const resetColumnsForFormat = useCallback(() => {
    const defaults =
      viewFormat === 'gantt' ? [...GANTT_DEFAULT_VISIBLE_COLS] : [...TABLE_DEFAULT_VISIBLE_COLS];
    const defaultOrder = [...ALL_UNIFIED_COL_KEYS];
    setVisibleColsByFormat((prev) => ({ ...prev, [viewFormat]: defaults }));
    setColOrderByFormat((prev) => ({ ...prev, [viewFormat]: defaultOrder }));
    onLayoutChangedRef.current?.({
      format: viewFormat,
      visibleColKeys: defaults,
      colOrder: defaultOrder,
    });
  }, [viewFormat]);

  const captureHeaderPositions = useCallback((movedKey: string) => {
    const root = tableRootRef?.current;
    if (!root) return;
    const prevLeftByKey = new Map<string, number>();
    root.querySelectorAll<HTMLElement>('[data-unified-col-header]').forEach((el) => {
      const k = el.dataset.unifiedColHeader;
      if (k) prevLeftByKey.set(k, el.getBoundingClientRect().left);
    });
    pendingColFlipRef.current = { movedKey, prevLeftByKey };
  }, [tableRootRef]);

  const reorderColumns = useCallback(
    (fromKey: UnifiedColumnKey, toKey: UnifiedColumnKey) => {
      if (fromKey === toKey || fromKey === 'name' || toKey === 'name') return;
      captureHeaderPositions(fromKey);
      setColOrderByFormat((prev) => {
        const cur = [...(prev[viewFormat] || ALL_UNIFIED_COL_KEYS)];
        const fromIdx = cur.indexOf(fromKey);
        const toIdx = cur.indexOf(toKey);
        if (fromIdx < 1 || toIdx < 1) return prev;
        cur.splice(fromIdx, 1);
        cur.splice(toIdx, 0, fromKey);
        onLayoutChangedRef.current?.({
          format: viewFormat,
          visibleColKeys: visibleColsByFormat[viewFormat],
          colOrder: cur,
        });
        return { ...prev, [viewFormat]: cur };
      });
    },
    [viewFormat, captureHeaderPositions, visibleColsByFormat]
  );

  const setColumnWidth = useCallback((key: UnifiedColumnKey, width: number) => {
    const def = UNIFIED_COLUMN_MAP[key];
    const clamped = Math.max(def.minWidth, Math.min(960, Math.round(width)));
    setColWidths((prev) => (prev[key] === clamped ? prev : { ...prev, [key]: clamped }));
  }, []);

  const autoFitColumn = useCallback((key: UnifiedColumnKey, sampleTexts: string[]) => {
    const ideal = computeAutoFitUnifiedColumnWidth(key, sampleTexts);
    setColWidths((prev) => ({ ...prev, [key]: ideal }));
  }, []);

  const applyPreset = useCallback(
    (preset: UnifiedColumnPreset) => {
      captureHeaderPositions('');
      const nextCols = sanitizeUnifiedColumnKeys(
        preset.visibleColKeys,
        viewFormat === 'gantt' ? GANTT_DEFAULT_VISIBLE_COLS : TABLE_DEFAULT_VISIBLE_COLS
      );
      const nextOrder = preset.colOrder
        ? normalizeUnifiedColumnOrder(preset.colOrder)
        : colOrderByFormat[viewFormat];
      setVisibleColsByFormat((prev) => ({ ...prev, [viewFormat]: nextCols }));
      if (preset.colOrder) {
        setColOrderByFormat((prev) => ({ ...prev, [viewFormat]: nextOrder }));
      }
      onLayoutChangedRef.current?.({
        format: viewFormat,
        visibleColKeys: nextCols,
        colOrder: nextOrder,
      });
    },
    [viewFormat, captureHeaderPositions, colOrderByFormat]
  );

  const saveCustomPreset = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return null;
      const curCols = visibleColsByFormat[viewFormat];
      const curOrder = colOrderByFormat[viewFormat];
      const created = createUnifiedColumnPreset(trimmed, viewFormat, curCols, curOrder);
      setCustomPresets((prev) => {
        const idx = prev.findIndex(
          (p) => p.format === viewFormat && p.name.toLowerCase() === trimmed.toLowerCase()
        );
        if (idx >= 0) {
          return prev.map((p, i) =>
            i === idx ? { ...p, visibleColKeys: created.visibleColKeys, colOrder: created.colOrder } : p
          );
        }
        return [...prev, created];
      });
      return created;
    },
    [viewFormat, visibleColsByFormat, colOrderByFormat]
  );

  const deleteCustomPreset = useCallback((presetId: string) => {
    setCustomPresets((prev) => prev.filter((p) => p.id !== presetId));
  }, []);

  /** Apply saved filter column visibility/order (compatible with both ReportsView and Gantt formats). */
  const applySavedFilterColumns = useCallback(
    (params: {
      ganttVisibleColumns?: Record<string, boolean>;
      columnVisibility?: Record<string, boolean>;
      columnOrder?: string[];
    }) => {
      if (params.columnVisibility && Object.keys(params.columnVisibility).length > 0) {
        const tableVisible: UnifiedColumnKey[] = ['name'];
        for (const col of ALL_UNIFIED_COL_KEYS) {
          if (col === 'name') continue;
          const flag = params.columnVisibility[col];
          if (flag === true || (flag === undefined && TABLE_DEFAULT_VISIBLE_COLS.includes(col))) {
            tableVisible.push(col);
          }
        }
        setVisibleColsByFormat((prev) => ({
          ...prev,
          table: sanitizeUnifiedColumnKeys(tableVisible, TABLE_DEFAULT_VISIBLE_COLS),
        }));
      }
      if (params.columnOrder && params.columnOrder.length > 0) {
        setColOrderByFormat((prev) => ({
          ...prev,
          table: normalizeUnifiedColumnOrder(params.columnOrder),
        }));
      }
      if (params.ganttVisibleColumns) {
        const nextGantt: UnifiedColumnKey[] = ['name'];
        for (const [k, v] of Object.entries(params.ganttVisibleColumns)) {
          if (!v) continue;
          const mapped = k === 'dur' ? 'duration' : k === 'deps' ? 'dependency' : k;
          if (isValidUnifiedColumnKey(mapped) && mapped !== 'name' && !nextGantt.includes(mapped)) {
            nextGantt.push(mapped);
          }
        }
        setVisibleColsByFormat((prev) => ({
          ...prev,
          gantt: sanitizeUnifiedColumnKeys(nextGantt, GANTT_DEFAULT_VISIBLE_COLS),
        }));
      }
    },
    []
  );

  const presetsForFormat = useMemo(
    () => [
      ...DEFAULT_UNIFIED_COLUMN_PRESETS.filter((p) => p.format === viewFormat),
      ...customPresets.filter((p) => p.format === viewFormat),
    ],
    [viewFormat, customPresets]
  );

  return {
    visibleColsByFormat,
    colOrderByFormat,
    colWidths,
    orderedAllCols,
    visibleCols,
    activeVisibleKeySet,
    totalColumnsWidth,
    legacyGanttVisibleColumns,
    presetsForFormat,
    dragColKey,
    setDragColKey,
    dragOverColKey,
    setDragOverColKey,
    toggleColumn,
    hideColumn,
    showAllColumns,
    resetColumnsForFormat,
    reorderColumns,
    setColumnWidth,
    autoFitColumn,
    applyPreset,
    saveCustomPreset,
    deleteCustomPreset,
    applySavedFilterColumns,
  };
}
