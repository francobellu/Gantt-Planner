import {
  APP_VERSION,
  DEVELOPERS_STORAGE_KEY,
  Developer,
  GanttItem,
  GanttProject,
  PlanCommit,
  PlanHistoryEntry,
  Release,
} from '../types/gantt';
import type { FreeNote } from '../types/notes';
import {
  ExportModuleId,
  IDB_KEY_COMMITS,
  IDB_KEY_COMMIT_BASELINE,
  IDB_KEY_FREE_NOTES,
  IDB_KEY_HISTORY,
  IDB_KEY_SCENARIOS,
  LEGACY_KEY_STATE_V1,
  utf8ByteLength,
} from './indexedDbStorage';

export const EXPORT_OPTIONS_STORAGE_KEY = 'ganttflow_export_options_v1';
export const LAST_BACKUP_AT_STORAGE_KEY = 'ganttflow_last_backup_at_v1';

export interface ExportBackupOptions {
  modules: Record<ExportModuleId, boolean>;
  pretty: boolean;
}

export interface ExportModuleMeta {
  id: ExportModuleId;
  label: string;
  description: string;
}

export const EXPORT_MODULE_META: ExportModuleMeta[] = [
  {
    id: 'plan',
    label: 'Plan Gantt actual',
    description: 'Proyectos, tareas, desarrolladores, fechas y dependencias',
  },
  {
    id: 'releases',
    label: 'Releases',
    description: 'Versiones, hitos y fechas de entrega',
  },
  {
    id: 'freeNotes',
    label: 'Notas Libres',
    description: 'Documentos, carpetas y enlaces',
  },
  {
    id: 'commits',
    label: 'Commits / Baseline',
    description: 'Línea base e instantáneas de commits',
  },
  {
    id: 'history',
    label: 'Historial de cambios',
    description: 'Registro de deshacer / rehacer',
  },
  {
    id: 'preferences',
    label: 'Preferencias y filtros',
    description: 'Calendario laboral, tema, columnas y filtros guardados',
  },
];

export const DEFAULT_EXPORT_MODULES: Record<ExportModuleId, boolean> = {
  plan: true,
  releases: true,
  freeNotes: true,
  commits: false,
  history: false,
  preferences: false,
};

export const FULL_BACKUP_MODULES: Record<ExportModuleId, boolean> = {
  plan: true,
  releases: true,
  freeNotes: true,
  commits: true,
  history: true,
  preferences: true,
};

export const DEFAULT_EXPORT_OPTIONS: ExportBackupOptions = {
  modules: { ...DEFAULT_EXPORT_MODULES },
  pretty: false,
};

const NON_PREFERENCE_STORAGE_KEYS = new Set<string>([
  'ganttflow_pro_state_v2',
  LEGACY_KEY_STATE_V1,
  IDB_KEY_SCENARIOS,
  'ganttflow_pro_releases_v1',
  IDB_KEY_FREE_NOTES,
  IDB_KEY_HISTORY,
  'ganttflow_pro_history_index_v1',
  IDB_KEY_COMMITS,
  IDB_KEY_COMMIT_BASELINE,
  DEVELOPERS_STORAGE_KEY,
]);

export function sanitizeExportBackupOptions(raw: unknown): ExportBackupOptions {
  if (!raw || typeof raw !== 'object') {
    return {
      modules: { ...DEFAULT_EXPORT_MODULES },
      pretty: false,
    };
  }
  const obj = raw as Record<string, unknown>;
  const rawModules =
    obj.modules && typeof obj.modules === 'object'
      ? (obj.modules as Record<string, unknown>)
      : {};
  const modules: Record<ExportModuleId, boolean> = {
    plan: typeof rawModules.plan === 'boolean' ? rawModules.plan : DEFAULT_EXPORT_MODULES.plan,
    releases:
      typeof rawModules.releases === 'boolean'
        ? rawModules.releases
        : DEFAULT_EXPORT_MODULES.releases,
    freeNotes:
      typeof rawModules.freeNotes === 'boolean'
        ? rawModules.freeNotes
        : DEFAULT_EXPORT_MODULES.freeNotes,
    commits:
      typeof rawModules.commits === 'boolean'
        ? rawModules.commits
        : DEFAULT_EXPORT_MODULES.commits,
    history:
      typeof rawModules.history === 'boolean'
        ? rawModules.history
        : DEFAULT_EXPORT_MODULES.history,
    preferences:
      typeof rawModules.preferences === 'boolean'
        ? rawModules.preferences
        : DEFAULT_EXPORT_MODULES.preferences,
  };

  // Ensure at least one module is enabled
  const anySelected = Object.values(modules).some(Boolean);
  if (!anySelected) {
    modules.plan = true;
  }

  return {
    modules,
    pretty: typeof obj.pretty === 'boolean' ? obj.pretty : false,
  };
}

export function loadExportBackupOptions(): ExportBackupOptions {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(EXPORT_OPTIONS_STORAGE_KEY);
      if (raw) {
        return sanitizeExportBackupOptions(JSON.parse(raw));
      }
    }
  } catch {
    // ignore storage errors
  }
  return {
    modules: { ...DEFAULT_EXPORT_MODULES },
    pretty: false,
  };
}

export function saveExportBackupOptions(options: ExportBackupOptions): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        EXPORT_OPTIONS_STORAGE_KEY,
        JSON.stringify(sanitizeExportBackupOptions(options))
      );
    }
  } catch {
    // ignore storage errors
  }
}

export function loadLastBackupAt(): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(LAST_BACKUP_AT_STORAGE_KEY);
      if (raw && !Number.isNaN(Date.parse(raw))) {
        return raw;
      }
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function saveLastBackupAt(iso = new Date().toISOString()): string {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LAST_BACKUP_AT_STORAGE_KEY, iso);
    }
  } catch {
    // ignore storage errors
  }
  return iso;
}

export function formatRelativeBackupDateEs(iso: string | null, nowMs = Date.now()): string {
  if (!iso) return 'Nunca';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return 'Nunca';
  const diffMs = Math.max(0, nowMs - ts);
  const diffMins = Math.floor(diffMs / 60_000);
  if (diffMins < 1) return 'hace un momento';
  if (diffMins < 60) return `hace ${diffMins} min`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `hace ${diffHours} h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'ayer';
  return `hace ${diffDays} días`;
}

export function collectExportablePreferences(): Record<string, unknown> {
  const prefs: Record<string, unknown> = {};
  try {
    if (typeof window === 'undefined' || !window.localStorage) return prefs;
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key) continue;
      if (!key.startsWith('ganttflow')) continue;
      if (NON_PREFERENCE_STORAGE_KEYS.has(key)) continue;
      keys.push(key);
    }
    keys.sort();
    for (const key of keys) {
      const raw = window.localStorage.getItem(key);
      if (raw === null) continue;
      try {
        prefs[key] = JSON.parse(raw);
      } catch {
        prefs[key] = raw;
      }
    }
  } catch {
    // ignore storage errors
  }
  return prefs;
}

export function applyImportedPreferences(prefs: unknown): number {
  if (!prefs || typeof prefs !== 'object' || Array.isArray(prefs)) return 0;
  let restoredCount = 0;
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 0;
    for (const [key, value] of Object.entries(prefs as Record<string, unknown>)) {
      if (!key.startsWith('ganttflow')) continue;
      if (NON_PREFERENCE_STORAGE_KEYS.has(key)) continue;
      if (value === undefined) continue;
      const serialized = typeof value === 'string' ? value : JSON.stringify(value);
      window.localStorage.setItem(key, serialized);
      restoredCount += 1;
    }
  } catch {
    // ignore storage errors
  }
  return restoredCount;
}

export interface CommitBaselineSnapshot {
  projects: GanttProject[];
  items: GanttItem[];
}

export interface BackupDataSources {
  projectName: string;
  projects: GanttProject[];
  items: GanttItem[];
  developers?: Developer[];
  releases: Release[];
  freeNotes: FreeNote[];
  commits: PlanCommit[];
  commitBaseline: CommitBaselineSnapshot;
  planHistory: PlanHistoryEntry[];
  historyIndex: number;
  preferences?: Record<string, unknown>;
}

export interface BackupExportPayload {
  backupVersion: 2;
  appVersion: string;
  exportedAt: string;
  includedModules: ExportModuleId[];
  id: 'workspace';
  name: string;
  projectName: string;
  projects?: GanttProject[];
  items?: GanttItem[];
  developers?: Developer[];
  releases?: Release[];
  freeNotes?: FreeNote[];
  commits?: PlanCommit[];
  commitBaseline?: CommitBaselineSnapshot;
  planHistory?: PlanHistoryEntry[];
  historyIndex?: number;
  preferences?: Record<string, unknown>;
}

export function buildBackupPayload(
  sources: BackupDataSources,
  options: ExportBackupOptions,
  exportedAt = new Date().toISOString()
): BackupExportPayload {
  const cleanOptions = sanitizeExportBackupOptions(options);
  const includedModules = EXPORT_MODULE_META.map((m) => m.id).filter(
    (id) => cleanOptions.modules[id]
  );

  const payload: BackupExportPayload = {
    backupVersion: 2,
    appVersion: APP_VERSION,
    exportedAt,
    includedModules,
    id: 'workspace',
    name: sources.projectName,
    projectName: sources.projectName,
  };

  if (cleanOptions.modules.plan) {
    payload.projects = sources.projects;
    payload.items = sources.items;
    if (sources.developers !== undefined) {
      payload.developers = sources.developers;
    }
  }
  if (cleanOptions.modules.releases) {
    payload.releases = sources.releases;
  }
  if (cleanOptions.modules.freeNotes) {
    payload.freeNotes = sources.freeNotes;
  }
  if (cleanOptions.modules.commits) {
    payload.commits = sources.commits;
    payload.commitBaseline = sources.commitBaseline;
  }
  if (cleanOptions.modules.history) {
    payload.planHistory = sources.planHistory;
    payload.historyIndex = sources.historyIndex;
  }
  if (cleanOptions.modules.preferences) {
    payload.preferences = sources.preferences ?? collectExportablePreferences();
  }

  return payload;
}

export function serializeBackupPayload(
  payload: BackupExportPayload,
  pretty: boolean
): { json: string; bytesUtf8: number } {
  const json = pretty ? JSON.stringify(payload, null, 2) : JSON.stringify(payload);
  return {
    json,
    bytesUtf8: utf8ByteLength(json),
  };
}

export function computeExportModuleSizes(
  sources: BackupDataSources
): Record<ExportModuleId, number> {
  const prefs = sources.preferences ?? collectExportablePreferences();
  return {
    plan: utf8ByteLength(
      JSON.stringify({
        projectName: sources.projectName,
        projects: sources.projects,
        items: sources.items,
        ...(sources.developers !== undefined ? { developers: sources.developers } : {}),
      })
    ),
    releases: utf8ByteLength(JSON.stringify(sources.releases)),
    freeNotes: utf8ByteLength(JSON.stringify(sources.freeNotes)),
    commits:
      utf8ByteLength(JSON.stringify(sources.commits)) +
      utf8ByteLength(JSON.stringify(sources.commitBaseline)),
    history: utf8ByteLength(JSON.stringify(sources.planHistory)),
    preferences: utf8ByteLength(JSON.stringify(prefs)),
  };
}
