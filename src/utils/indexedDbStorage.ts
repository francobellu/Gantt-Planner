export const IDB_DB_NAME = 'ganttflow_pro_idb_v1';
export const IDB_DB_VERSION = 1;
export const IDB_STORE_NAME = 'kv';
export const IDB_SYNC_CHANNEL = 'ganttflow_idb_sync_v1';
const IDB_TAB_SENDER_ID =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export const LOCAL_STORAGE_QUOTA_BYTES = 5 * 1024 * 1024;
export const IDB_KEY_FREE_NOTES = 'ganttflow_free_notes_v1';
export const IDB_KEY_HISTORY = 'ganttflow_pro_history_v1';
export const IDB_KEY_SCENARIOS = 'ganttflow_pro_scenarios_v2';
export const IDB_KEY_COMMITS = 'ganttflow_commits_v1';
export const IDB_KEY_COMMIT_BASELINE = 'ganttflow_commit_baseline_v1';

export interface StorageBreakdownEntry {
  key: string;
  label: string;
  engine: 'indexedDB' | 'localStorage';
  bytes: number;
}

export interface StorageDiagnosticsSnapshot {
  indexedDbAvailable: boolean;
  localStorageBytes: number;
  localStorageQuotaBytes: number;
  localStoragePercent: number;
  indexedDbBytes: number;
  browserUsageBytes: number | null;
  browserQuotaBytes: number | null;
  breakdown: StorageBreakdownEntry[];
}

let cachedDbPromise: Promise<IDBDatabase | null> | null = null;

export function isIndexedDbAvailable(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
  } catch {
    return false;
  }
}

function resetDbPromise() {
  cachedDbPromise = null;
}

const IDB_OP_TIMEOUT_MS = 2500;

function openIdbDatabase(): Promise<IDBDatabase | null> {
  if (!isIndexedDbAvailable()) return Promise.resolve(null);
  if (cachedDbPromise) return cachedDbPromise;

  cachedDbPromise = new Promise((resolve) => {
    let settled = false;
    const finish = (db: IDBDatabase | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!db) resetDbPromise();
      resolve(db);
    };
    const timer = setTimeout(() => finish(null), IDB_OP_TIMEOUT_MS);

    try {
      const request = window.indexedDB.open(IDB_DB_NAME, IDB_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME);
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          resetDbPromise();
        };
        db.onclose = () => {
          resetDbPromise();
        };
        finish(db);
      };
      request.onerror = () => finish(null);
      request.onblocked = () => finish(null);
    } catch {
      finish(null);
    }
  });

  return cachedDbPromise;
}

export async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openIdbDatabase();
  if (!db) return null;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (val: T | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(val);
    };
    const timer = setTimeout(() => finish(null), IDB_OP_TIMEOUT_MS);
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        finish(req.result === undefined ? null : (req.result as T));
      };
      req.onerror = () => finish(null);
      tx.onabort = () => finish(null);
    } catch {
      finish(null);
    }
  });
}

export async function idbSet<T>(key: string, value: T): Promise<boolean> {
  const db = await openIdbDatabase();
  if (!db) return false;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), IDB_OP_TIMEOUT_MS);
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.put(value, key);
      req.onerror = () => finish(false);
      tx.oncomplete = () => finish(true);
      tx.onerror = () => finish(false);
      tx.onabort = () => finish(false);
    } catch {
      finish(false);
    }
  });
}

export async function idbDelete(key: string): Promise<boolean> {
  const db = await openIdbDatabase();
  if (!db) return false;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.delete(key);
      req.onerror = () => resolve(false);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

function estimateSerializedUtf16Bytes(key: string, value: unknown): number {
  try {
    const serialized = typeof value === 'string' ? value : JSON.stringify(value) ?? '';
    return (key.length + serialized.length) * 2;
  } catch {
    return key.length * 2;
  }
}

export async function idbGetAllEntries(): Promise<Array<{ key: string; bytes: number }>> {
  const db = await openIdbDatabase();
  if (!db) return [];

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const store = tx.objectStore(IDB_STORE_NAME);
      const entries: Array<{ key: string; bytes: number }> = [];
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          resolve(entries);
          return;
        }
        const keyStr = String(cursor.key);
        entries.push({
          key: keyStr,
          bytes: estimateSerializedUtf16Bytes(keyStr, cursor.value),
        });
        cursor.continue();
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function migrateKeyFromLocalStorageToIdb<T>(
  key: string,
  sanitize?: (raw: unknown) => T | null
): Promise<{ value: T | null; migrated: boolean; source: 'idb' | 'localStorage' | 'none' }> {
  if (!isIndexedDbAvailable()) {
    return { value: null, migrated: false, source: 'none' };
  }

  const existingIdb = await idbGet<unknown>(key);
  if (existingIdb !== null) {
    const clean = sanitize ? sanitize(existingIdb) : (existingIdb as T);
    try {
      if (window.localStorage?.getItem(key) !== null) {
        window.localStorage.removeItem(key);
      }
    } catch {
      // ignore localStorage cleanup errors
    }
    return { value: clean, migrated: false, source: 'idb' };
  }

  try {
    const rawLs = window.localStorage?.getItem(key);
    if (rawLs === null || rawLs === undefined) {
      return { value: null, migrated: false, source: 'none' };
    }
    const parsed = JSON.parse(rawLs) as unknown;
    const clean = sanitize ? sanitize(parsed) : (parsed as T);
    if (clean === null || clean === undefined) {
      return { value: null, migrated: false, source: 'none' };
    }
    const saved = await idbSet(key, clean);
    if (saved) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // ignore cleanup error
      }
      return { value: clean, migrated: true, source: 'localStorage' };
    }
    return { value: clean, migrated: false, source: 'localStorage' };
  } catch {
    return { value: null, migrated: false, source: 'none' };
  }
}

export function broadcastIdbUpdate(key: string): void {
  try {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(IDB_SYNC_CHANNEL);
    ch.postMessage({ key, senderId: IDB_TAB_SENDER_ID, ts: Date.now() });
    ch.close();
  } catch {
    // ignore BroadcastChannel failures
  }
}

export function subscribeIdbUpdates(onUpdate: (key: string) => void): () => void {
  try {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
      return () => {};
    }
    const ch = new BroadcastChannel(IDB_SYNC_CHANNEL);
    const handler = (event: MessageEvent<{ key?: string; senderId?: string }>) => {
      if (event.data?.senderId === IDB_TAB_SENDER_ID) return;
      if (event.data && typeof event.data.key === 'string') {
        onUpdate(event.data.key);
      }
    };
    ch.addEventListener('message', handler);
    return () => {
      ch.removeEventListener('message', handler);
      ch.close();
    };
  } catch {
    return () => {};
  }
}

export function compactLocalStorageHistoryFallback<T>(
  entries: T[],
  maxBytes = 512 * 1024
): string | null {
  if (!Array.isArray(entries) || entries.length === 0) return '[]';
  let startIdx = 0;
  while (startIdx < entries.length) {
    const slice = entries.slice(startIdx);
    const serialized = JSON.stringify(slice);
    if (serialized.length * 2 <= maxBytes || slice.length <= 1) {
      return serialized;
    }
    const step = Math.max(1, Math.ceil(slice.length / 4));
    startIdx = Math.min(entries.length - 1, startIdx + step);
  }
  return JSON.stringify(entries.slice(-1));
}

export function formatBytesEs(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

function classifyStorageKeyLabel(key: string): string {
  if (key === 'ganttflow_pro_state_v2' || key === 'ganttflow_pro_state_v1') {
    return 'Plan Gantt actual';
  }
  if (key === IDB_KEY_FREE_NOTES) return 'Notas Libres';
  if (key === IDB_KEY_HISTORY || key === 'ganttflow_pro_history_index_v1') {
    return 'Historial de cambios';
  }
  if (key === IDB_KEY_SCENARIOS) return 'Escenarios guardados';
  if (key === IDB_KEY_COMMITS || key === IDB_KEY_COMMIT_BASELINE) {
    return 'Commits / Baseline';
  }
  if (key === 'ganttflow_pro_releases_v1') return 'Releases';
  return 'Preferencias y filtros';
}

export function computeStorageDiagnosticsFromEntries(
  lsEntries: Array<{ key: string; bytes: number }>,
  idbEntries: Array<{ key: string; bytes: number }>,
  options: {
    indexedDbAvailable?: boolean;
    browserUsageBytes?: number | null;
    browserQuotaBytes?: number | null;
  } = {}
): StorageDiagnosticsSnapshot {
  let localStorageBytes = 0;
  let indexedDbBytes = 0;

  const grouped = new Map<string, StorageBreakdownEntry>();
  const addEntry = (key: string, bytes: number, engine: 'indexedDB' | 'localStorage') => {
    const label = classifyStorageKeyLabel(key);
    const mapKey = `${engine}::${label}`;
    const existing = grouped.get(mapKey);
    if (existing) {
      existing.bytes += bytes;
    } else {
      grouped.set(mapKey, { key, label, engine, bytes });
    }
  };

  for (const item of lsEntries) {
    localStorageBytes += item.bytes;
    addEntry(item.key, item.bytes, 'localStorage');
  }

  for (const item of idbEntries) {
    indexedDbBytes += item.bytes;
    addEntry(item.key, item.bytes, 'indexedDB');
  }

  const breakdown = Array.from(grouped.values()).sort((a, b) => b.bytes - a.bytes);
  const localStoragePercent = Math.min(
    100,
    Math.round((localStorageBytes / LOCAL_STORAGE_QUOTA_BYTES) * 1000) / 10
  );

  return {
    indexedDbAvailable: options.indexedDbAvailable ?? true,
    localStorageBytes,
    localStorageQuotaBytes: LOCAL_STORAGE_QUOTA_BYTES,
    localStoragePercent,
    indexedDbBytes,
    browserUsageBytes: options.browserUsageBytes ?? null,
    browserQuotaBytes: options.browserQuotaBytes ?? null,
    breakdown,
  };
}

export async function collectStorageDiagnostics(): Promise<StorageDiagnosticsSnapshot> {
  const lsEntries: Array<{ key: string; bytes: number }> = [];
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const key = window.localStorage.key(i);
        if (!key) continue;
        const val = window.localStorage.getItem(key) ?? '';
        lsEntries.push({
          key,
          bytes: (key.length + val.length) * 2,
        });
      }
    }
  } catch {
    // ignore storage read error
  }

  const idbEntries = await idbGetAllEntries();

  let browserUsageBytes: number | null = null;
  let browserQuotaBytes: number | null = null;
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.storage &&
      typeof navigator.storage.estimate === 'function'
    ) {
      const estimate = await navigator.storage.estimate();
      if (typeof estimate.usage === 'number') browserUsageBytes = estimate.usage;
      if (typeof estimate.quota === 'number') browserQuotaBytes = estimate.quota;
    }
  } catch {
    // ignore quota API errors
  }

  return computeStorageDiagnosticsFromEntries(lsEntries, idbEntries, {
    indexedDbAvailable: isIndexedDbAvailable(),
    browserUsageBytes,
    browserQuotaBytes,
  });
}
