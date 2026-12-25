export type UnifiedViewFormat = 'gantt' | 'table' | 'notes';

export type UnifiedColumnKey =
  | 'name'
  | 'displayId'
  | 'releaseCode'
  | 'projectName'
  | 'platform'
  | 'team'
  | 'alertLevel'
  | 'type'
  | 'ticketType'
  | 'dates'
  | 'startDate'
  | 'endDate'
  | 'duration'
  | 'slack'
  | 'progress'
  | 'dependency'
  | 'isCritical'
  | 'isExternal'
  | 'compliance'
  | 'updated'
  | 'tags'
  | 'statusComments';

export interface UnifiedColumnDef {
  key: UnifiedColumnKey;
  label: string;
  shortLabel?: string;
  defaultWidth: number;
  minWidth: number;
  maxWidth: number;
  align?: 'left' | 'center' | 'right';
  locked?: boolean;
}

export const UNIFIED_COLUMNS: UnifiedColumnDef[] = [
  { key: 'name', label: 'Elemento', defaultWidth: 340, minWidth: 180, maxWidth: 680, locked: true },
  { key: 'displayId', label: 'ID', defaultWidth: 76, minWidth: 60, maxWidth: 120, align: 'center' },
  { key: 'releaseCode', label: 'Release', defaultWidth: 112, minWidth: 80, maxWidth: 180 },
  { key: 'projectName', label: 'Proyecto', defaultWidth: 175, minWidth: 110, maxWidth: 300 },
  { key: 'platform', label: 'Plataforma', defaultWidth: 112, minWidth: 84, maxWidth: 160 },
  { key: 'team', label: 'Equipo', defaultWidth: 124, minWidth: 76, maxWidth: 220 },
  { key: 'alertLevel', label: 'Nivel de Alerta', shortLabel: 'Alerta', defaultWidth: 108, minWidth: 80, maxWidth: 160 },
  { key: 'type', label: 'Tipo', defaultWidth: 86, minWidth: 68, maxWidth: 130 },
  { key: 'ticketType', label: 'Tipo Ticket', shortLabel: 'Ticket', defaultWidth: 92, minWidth: 72, maxWidth: 130, align: 'center' },
  { key: 'dates', label: 'Fechas', defaultWidth: 168, minWidth: 132, maxWidth: 220, align: 'center' },
  { key: 'startDate', label: 'Inicio', defaultWidth: 118, minWidth: 96, maxWidth: 160 },
  { key: 'endDate', label: 'Fin', defaultWidth: 118, minWidth: 96, maxWidth: 160 },
  { key: 'duration', label: 'Duración', shortLabel: 'Dur.', defaultWidth: 78, minWidth: 58, maxWidth: 130, align: 'right' },
  { key: 'slack', label: 'Holgura', shortLabel: 'Slack', defaultWidth: 70, minWidth: 56, maxWidth: 110, align: 'right' },
  { key: 'progress', label: 'Progreso', defaultWidth: 108, minWidth: 82, maxWidth: 150, align: 'center' },
  { key: 'dependency', label: 'Dependencias', shortLabel: 'Deps', defaultWidth: 176, minWidth: 84, maxWidth: 320 },
  { key: 'isCritical', label: 'Ruta Crítica', shortLabel: 'Crítica', defaultWidth: 88, minWidth: 72, maxWidth: 130, align: 'center' },
  { key: 'isExternal', label: 'Hito Ext.', defaultWidth: 78, minWidth: 64, maxWidth: 120, align: 'center' },
  { key: 'compliance', label: 'Cumplimiento', defaultWidth: 136, minWidth: 88, maxWidth: 220 },
  { key: 'updated', label: 'Actualizado', shortLabel: 'Act.', defaultWidth: 100, minWidth: 74, maxWidth: 140, align: 'center' },
  { key: 'tags', label: 'Etiquetas', defaultWidth: 168, minWidth: 96, maxWidth: 300 },
  { key: 'statusComments', label: 'Seguimiento / Notas', shortLabel: 'Seguimiento', defaultWidth: 320, minWidth: 180, maxWidth: 640 },
];

export const UNIFIED_COLUMN_MAP: Record<UnifiedColumnKey, UnifiedColumnDef> = UNIFIED_COLUMNS.reduce(
  (acc, col) => {
    acc[col.key] = col;
    return acc;
  },
  {} as Record<UnifiedColumnKey, UnifiedColumnDef>
);

export const ALL_UNIFIED_COL_KEYS: UnifiedColumnKey[] = UNIFIED_COLUMNS.map((c) => c.key);

/** Default visible columns in full spreadsheet ("Tabla") format. */
export const TABLE_DEFAULT_VISIBLE_COLS: UnifiedColumnKey[] = [
  'name',
  'releaseCode',
  'platform',
  'team',
  'alertLevel',
  'type',
  'ticketType',
  'startDate',
  'endDate',
  'duration',
  'slack',
  'progress',
  'dependency',
  'isCritical',
  'isExternal',
  'compliance',
  'updated',
  'tags',
  'statusComments',
];

/** Default visible columns in split Timeline ("Cronograma") format (matches legacy GanttWorkspace defaults). */
export const GANTT_DEFAULT_VISIBLE_COLS: UnifiedColumnKey[] = ['name', 'team', 'dependency'];

export interface UnifiedColumnPreset {
  id: string;
  name: string;
  format: UnifiedViewFormat;
  visibleColKeys: UnifiedColumnKey[];
  colOrder?: UnifiedColumnKey[];
  isCustom?: boolean;
}

export const DEFAULT_UNIFIED_COLUMN_PRESETS: UnifiedColumnPreset[] = [
  {
    id: 'preset-all',
    name: 'Completo (Tabla)',
    format: 'table',
    visibleColKeys: [...TABLE_DEFAULT_VISIBLE_COLS],
    colOrder: [...ALL_UNIFIED_COL_KEYS],
    isCustom: false,
  },
  {
    id: 'preset-seguimiento',
    name: 'Seguimiento y Alertas',
    format: 'table',
    visibleColKeys: [
      'name',
      'releaseCode',
      'platform',
      'team',
      'alertLevel',
      'progress',
      'compliance',
      'statusComments',
    ],
    colOrder: [
      'name',
      'alertLevel',
      'statusComments',
      'progress',
      'compliance',
      'releaseCode',
      'team',
      'platform',
    ],
    isCustom: false,
  },
  {
    id: 'preset-fechas-deps',
    name: 'Fechas y Dependencias',
    format: 'table',
    visibleColKeys: [
      'name',
      'releaseCode',
      'team',
      'startDate',
      'endDate',
      'duration',
      'slack',
      'dependency',
      'isCritical',
      'compliance',
    ],
    colOrder: [
      'name',
      'releaseCode',
      'team',
      'startDate',
      'endDate',
      'duration',
      'slack',
      'dependency',
      'isCritical',
      'compliance',
    ],
    isCustom: false,
  },
  {
    id: 'preset-gantt-compact',
    name: 'Compacto (Cronograma)',
    format: 'gantt',
    visibleColKeys: ['name', 'team', 'dependency'],
    colOrder: [...ALL_UNIFIED_COL_KEYS],
    isCustom: false,
  },
  {
    id: 'preset-gantt-seguimiento',
    name: 'Cronograma + Seguimiento',
    format: 'gantt',
    visibleColKeys: ['name', 'team', 'alertLevel', 'progress', 'statusComments'],
    colOrder: [...ALL_UNIFIED_COL_KEYS],
    isCustom: false,
  },
];

export function isValidUnifiedColumnKey(key: string): key is UnifiedColumnKey {
  return Object.prototype.hasOwnProperty.call(UNIFIED_COLUMN_MAP, key);
}

/** Ensures 'name' is always present and deduplicates unknown keys. */
export function sanitizeUnifiedColumnKeys(
  keys: string[] | undefined,
  fallback: UnifiedColumnKey[]
): UnifiedColumnKey[] {
  if (!Array.isArray(keys) || keys.length === 0) return [...fallback];
  const valid: UnifiedColumnKey[] = [];
  const seen = new Set<UnifiedColumnKey>();
  for (const k of keys) {
    // Map legacy Gantt/merged column keys if encountered
    const mapped =
      k === 'dur'
        ? 'duration'
        : k === 'deps'
        ? 'dependency'
        : k === 'notes'
        ? 'statusComments'
        : k;
    if (isValidUnifiedColumnKey(mapped) && !seen.has(mapped)) {
      seen.add(mapped);
      valid.push(mapped);
    }
  }
  if (!seen.has('name')) {
    valid.unshift('name');
  }
  return valid;
}

/** Normalizes column order ensuring all catalog keys exist and 'name' stays first. */
export function normalizeUnifiedColumnOrder(order?: string[]): UnifiedColumnKey[] {
  const result: UnifiedColumnKey[] = ['name'];
  const seen = new Set<UnifiedColumnKey>(['name']);
  if (Array.isArray(order)) {
    for (const k of order) {
      const mapped =
        k === 'dur'
          ? 'duration'
          : k === 'deps'
          ? 'dependency'
          : k === 'notes'
          ? 'statusComments'
          : k;
      if (isValidUnifiedColumnKey(mapped) && !seen.has(mapped)) {
        seen.add(mapped);
        result.push(mapped);
      }
    }
  }
  for (const col of ALL_UNIFIED_COL_KEYS) {
    if (!seen.has(col)) {
      seen.add(col);
      result.push(col);
    }
  }
  return result;
}

export function createUnifiedColumnPreset(
  name: string,
  format: UnifiedViewFormat,
  visibleColKeys: UnifiedColumnKey[],
  colOrder?: UnifiedColumnKey[]
): UnifiedColumnPreset {
  return {
    id: `preset-custom-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    name: name.trim(),
    format,
    visibleColKeys: sanitizeUnifiedColumnKeys(
      visibleColKeys,
      format === 'table' ? TABLE_DEFAULT_VISIBLE_COLS : GANTT_DEFAULT_VISIBLE_COLS
    ),
    colOrder: colOrder ? normalizeUnifiedColumnOrder(colOrder) : undefined,
    isCustom: true,
  };
}

/**
 * Estimates optimal width in pixels for a column based on sample display strings
 * (used for double-click auto-fit on column resize handles).
 */
export function computeAutoFitUnifiedColumnWidth(
  key: UnifiedColumnKey,
  sampleTexts: string[]
): number {
  const def = UNIFIED_COLUMN_MAP[key];
  let measurePx = (t: string) => Math.ceil(t.length * 7.1);
  if (typeof document !== 'undefined') {
    try {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.font = '600 12px -apple-system, BlinkMacSystemFont, Inter, sans-serif';
        measurePx = (t: string) => Math.ceil(ctx.measureText(t).width);
      }
    } catch {}
  }

  const headerPx = Math.ceil((def.label.length + 2) * 7.2 + 28);
  const extraByKey: Partial<Record<UnifiedColumnKey, number>> = {
    name: 132,
    statusComments: 72,
    tags: 56,
    dependency: 40,
  };
  const extraPx = extraByKey[key] ?? 28;

  let maxLinePx = 0;
  for (const raw of sampleTexts) {
    const trimmed = (raw || '').trim();
    if (!trimmed || trimmed === '—') continue;
    for (const line of trimmed.split(/\r?\n/)) {
      const l = line.trim();
      if (!l) continue;
      const px = measurePx(l);
      if (px > maxLinePx) maxLinePx = px;
    }
  }

  const ideal = Math.max(def.minWidth, headerPx, maxLinePx + extraPx);
  return Math.min(Math.max(def.maxWidth, 640), ideal);
}
