import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FREE_NOTES_STORAGE_KEY,
  FreeNote,
  FreeNoteLinkedEntityType,
  FreeNoteTemplate,
} from '../types/notes';
import {
  buildDefaultLinkedNoteId,
  createDefaultWelcomeNote,
  ensureUniqueNoteTitle,
  mergeImportedFreeNotes,
  reorderFreeNotesList,
  resolveLinkedNoteForEntity,
  sanitizeFreeNotesList,
  sortFreeNotes,
  wouldCreateNoteCycle,
} from '../utils/notesEngine';
import {
  broadcastIdbUpdate,
  idbGet,
  idbSet,
  isIndexedDbAvailable,
  subscribeIdbUpdates,
} from '../utils/indexedDbStorage';

function createNoteId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `note-${crypto.randomUUID().slice(0, 12)}`;
  }
  return `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

const LOCAL_MIRROR_MAX_CHARS = 750_000; // ~1.5 MB UTF-16 safety cap for synchronous localStorage mirror

function getMaxNoteUpdatedMs(list: readonly FreeNote[]): number {
  let max = 0;
  for (const n of list) {
    const t = Date.parse(n.updatedAt || n.createdAt || '') || 0;
    if (t > max) max = t;
  }
  return max;
}

function readLocalStorageMirrorNotes(): FreeNote[] | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(FREE_NOTES_STORAGE_KEY);
      if (raw === null) return null;
      const parsed = JSON.parse(raw);
      return sortFreeNotes(sanitizeFreeNotesList(parsed));
    }
  } catch {
    // ignore malformed localStorage mirror
  }
  return null;
}

function writeLocalStorageMirror(nextNotes: FreeNote[]): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    const serialized = JSON.stringify(nextNotes);
    if (serialized.length > LOCAL_MIRROR_MAX_CHARS) {
      // Notes exceed safe localStorage mirror cap (e.g. embedded images): rely on IndexedDB
      window.localStorage.removeItem(FREE_NOTES_STORAGE_KEY);
      return false;
    }
    window.localStorage.setItem(FREE_NOTES_STORAGE_KEY, serialized);
    return true;
  } catch {
    return false;
  }
}

function loadInitialFreeNotes(): FreeNote[] {
  const fromLocal = readLocalStorageMirrorNotes();
  if (fromLocal !== null && fromLocal.length > 0) {
    return fromLocal;
  }
  return [createDefaultWelcomeNote()];
}

export function useFreeNotes() {
  const [notes, setNotes] = useState<FreeNote[]>(() => loadInitialFreeNotes());
  const [activeNoteId, setActiveNoteId] = useState<string | null>(() => notes[0]?.id ?? null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [isHydrated, setIsHydrated] = useState<boolean>(() => !isIndexedDbAvailable());
  const isFirstRenderRef = useRef(true);
  const hasLocalEditRef = useRef(false);
  const idbReadyRef = useRef(!isIndexedDbAvailable());
  const lastHydratedNotesRef = useRef<FreeNote[] | null>(null);
  const pendingPersistNotesRef = useRef<FreeNote[] | null>(null);
  const pendingPersistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const persistSeqRef = useRef(0);
  const notesRef = useRef<FreeNote[]>(notes);
  notesRef.current = notes;
  const activeNoteIdRef = useRef<string | null>(activeNoteId);
  activeNoteIdRef.current = activeNoteId;
  const undoStackRef = useRef<Array<{ notes: FreeNote[]; activeNoteId: string | null; label: string }>>([]);
  const redoStackRef = useRef<Array<{ notes: FreeNote[]; activeNoteId: string | null; label: string }>>([]);
  const [, setHistoryTick] = useState(0);

  const pushUndoSnapshot = useCallback((label: string) => {
    const snap = {
      notes: notesRef.current.map((n) => ({ ...n, tags: [...(n.tags || [])] })),
      activeNoteId: activeNoteIdRef.current,
      label,
    };
    undoStackRef.current = [...undoStackRef.current.slice(-49), snap];
    redoStackRef.current = [];
    setHistoryTick((t) => t + 1);
  }, []);

  const undoNotes = useCallback((): string | null => {
    const prevSnap = undoStackRef.current.pop();
    if (!prevSnap) return null;
    redoStackRef.current = [
      ...redoStackRef.current.slice(-49),
      {
        notes: notesRef.current.map((n) => ({ ...n, tags: [...(n.tags || [])] })),
        activeNoteId: activeNoteIdRef.current,
        label: prevSnap.label,
      },
    ];
    hasLocalEditRef.current = true;
    setNotes(prevSnap.notes);
    setActiveNoteId(prevSnap.activeNoteId);
    setHistoryTick((t) => t + 1);
    return prevSnap.label;
  }, []);

  const redoNotes = useCallback((): string | null => {
    const nextSnap = redoStackRef.current.pop();
    if (!nextSnap) return null;
    undoStackRef.current = [
      ...undoStackRef.current.slice(-49),
      {
        notes: notesRef.current.map((n) => ({ ...n, tags: [...(n.tags || [])] })),
        activeNoteId: activeNoteIdRef.current,
        label: nextSnap.label,
      },
    ];
    hasLocalEditRef.current = true;
    setNotes(nextSnap.notes);
    setActiveNoteId(nextSnap.activeNoteId);
    setHistoryTick((t) => t + 1);
    return nextSnap.label;
  }, []);

  const persistToLocalStorageFallback = useCallback((nextNotes: FreeNote[]) => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(FREE_NOTES_STORAGE_KEY, JSON.stringify(nextNotes));
        setStorageError(null);
        setLastSavedAt(new Date().toISOString());
      }
    } catch (err) {
      const message =
        err instanceof Error && err.name === 'QuotaExceededError'
          ? 'Se ha alcanzado el límite de almacenamiento del navegador (localStorage). Exporta un backup JSON.'
          : 'No se pudieron guardar las notas en el almacenamiento local.';
      setStorageError(message);
    }
  }, []);

  const persistNotes = useCallback(
    (nextNotes: FreeNote[]) => {
      const seq = ++persistSeqRef.current;
      // Synchronous safety mirror in localStorage (<1.5 MB) so immediate F5/Cmd+R reload
      // or a hung/blocked browser IndexedDB NEVER loses notes.
      const mirroredLocally = writeLocalStorageMirror(nextNotes);
      if (isIndexedDbAvailable()) {
        void idbSet(FREE_NOTES_STORAGE_KEY, nextNotes).then((ok) => {
          // Only broadcast/update savedAt for the latest queued write
          if (seq !== persistSeqRef.current) return;
          if (ok) {
            broadcastIdbUpdate(FREE_NOTES_STORAGE_KEY);
            setStorageError(null);
            setLastSavedAt(new Date().toISOString());
          } else if (mirroredLocally) {
            setStorageError(null);
            setLastSavedAt(new Date().toISOString());
          } else {
            persistToLocalStorageFallback(nextNotes);
          }
        });
        return;
      }
      if (mirroredLocally) {
        setStorageError(null);
        setLastSavedAt(new Date().toISOString());
      } else {
        persistToLocalStorageFallback(nextNotes);
      }
    },
    [persistToLocalStorageFallback]
  );

  const flushPendingPersist = useCallback(() => {
    if (pendingPersistTimerRef.current !== null) {
      clearTimeout(pendingPersistTimerRef.current);
      pendingPersistTimerRef.current = null;
    }
    if (pendingPersistNotesRef.current !== null) {
      const toSave = pendingPersistNotesRef.current;
      pendingPersistNotesRef.current = null;
      persistNotes(toSave);
    }
  }, [persistNotes]);

  // Hydrate from IndexedDB on mount, reconciling with the synchronous localStorage mirror
  useEffect(() => {
    if (!isIndexedDbAvailable()) return;
    let cancelled = false;
    const localMirror = readLocalStorageMirrorNotes();
    void idbGet<unknown>(FREE_NOTES_STORAGE_KEY).then((rawIdb) => {
      if (cancelled) return;
      idbReadyRef.current = true;
      const idbNotes =
        rawIdb !== null ? sortFreeNotes(sanitizeFreeNotesList(rawIdb)) : null;

      if (!hasLocalEditRef.current) {
        const idbHasNotes = Boolean(idbNotes && idbNotes.length > 0);
        const localHasNotes = Boolean(localMirror && localMirror.length > 0);

        if (idbHasNotes && localHasNotes) {
          // Pick whichever snapshot is newer (or has more notes if timestamps tie)
          const idbMax = getMaxNoteUpdatedMs(idbNotes!);
          const localMax = getMaxNoteUpdatedMs(localMirror!);
          const useIdb =
            idbMax > localMax || (idbMax === localMax && idbNotes!.length >= localMirror!.length);
          if (useIdb) {
            lastHydratedNotesRef.current = idbNotes!;
            setNotes(idbNotes!);
            writeLocalStorageMirror(idbNotes!);
          } else {
            lastHydratedNotesRef.current = localMirror!;
            setNotes(localMirror!);
            void idbSet(FREE_NOTES_STORAGE_KEY, localMirror!);
          }
          setStorageError(null);
        } else if (idbHasNotes) {
          lastHydratedNotesRef.current = idbNotes!;
          setNotes(idbNotes!);
          writeLocalStorageMirror(idbNotes!);
          setStorageError(null);
        } else if (localHasNotes) {
          lastHydratedNotesRef.current = localMirror!;
          setNotes(localMirror!);
          void idbSet(FREE_NOTES_STORAGE_KEY, localMirror!);
          setStorageError(null);
        } else {
          void idbSet(FREE_NOTES_STORAGE_KEY, notes);
        }
      }
      setIsHydrated(true);
    });
    return () => {
      cancelled = true;
    };
    // Run once on mount to avoid overwriting pre-existing notes before hydration resolves
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      if (!isIndexedDbAvailable()) {
        try {
          if (
            typeof window !== 'undefined' &&
            window.localStorage &&
            window.localStorage.getItem(FREE_NOTES_STORAGE_KEY) === null
          ) {
            persistToLocalStorageFallback(notes);
          }
        } catch {
          // ignore
        }
      }
      return;
    }
    if (notes === lastHydratedNotesRef.current) {
      return;
    }
    if (!idbReadyRef.current && !hasLocalEditRef.current) {
      return;
    }
    pendingPersistNotesRef.current = notes;
    if (pendingPersistTimerRef.current !== null) {
      clearTimeout(pendingPersistTimerRef.current);
    }
    pendingPersistTimerRef.current = setTimeout(() => {
      pendingPersistTimerRef.current = null;
      if (pendingPersistNotesRef.current !== null) {
        const toSave = pendingPersistNotesRef.current;
        pendingPersistNotesRef.current = null;
        persistNotes(toSave);
      }
    }, 200);
  }, [notes, persistNotes, persistToLocalStorageFallback]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleFlush = () => flushPendingPersist();
    window.addEventListener('beforeunload', handleFlush);
    window.addEventListener('pagehide', handleFlush);
    return () => {
      window.removeEventListener('beforeunload', handleFlush);
      window.removeEventListener('pagehide', handleFlush);
      flushPendingPersist();
    };
  }, [flushPendingPersist]);

  // Cross-tab synchronization (BroadcastChannel for IndexedDB + storage event fallback)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const applyRemoteIfNewer = (remoteList: FreeNote[]) => {
      // Never let a delayed/cross-tab snapshot overwrite unpersisted local edits or newer in-memory notes
      if (pendingPersistNotesRef.current !== null) return;
      const localMax = getMaxNoteUpdatedMs(notesRef.current);
      const remoteMax = getMaxNoteUpdatedMs(remoteList);
      if (localMax > remoteMax) return;
      lastHydratedNotesRef.current = remoteList;
      setNotes(remoteList);
    };
    const unsubscribeIdb = subscribeIdbUpdates((changedKey) => {
      if (changedKey !== FREE_NOTES_STORAGE_KEY) return;
      void idbGet<FreeNote[]>(FREE_NOTES_STORAGE_KEY).then((remote) => {
        if (!remote) return;
        applyRemoteIfNewer(sortFreeNotes(sanitizeFreeNotesList(remote)));
      });
    });
    const handleStorage = (e: StorageEvent) => {
      if (e.key !== FREE_NOTES_STORAGE_KEY) return;
      try {
        if (e.newValue === null) return;
        const parsed = JSON.parse(e.newValue);
        applyRemoteIfNewer(sortFreeNotes(sanitizeFreeNotesList(parsed)));
      } catch {
        // ignore malformed cross-tab payloads
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => {
      unsubscribeIdb();
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  // Ensure activeNoteId always points to an existing note when available
  useEffect(() => {
    if (notes.length === 0) {
      if (activeNoteId !== null) setActiveNoteId(null);
      return;
    }
    if (!activeNoteId || !notes.some((n) => n.id === activeNoteId)) {
      setActiveNoteId(notes[0].id);
    }
  }, [notes, activeNoteId]);

  const createNote = useCallback(
    (
      template?: FreeNoteTemplate,
      options?: { parentId?: string | null; folder?: string; icon?: string; title?: string }
    ): FreeNote => {
      pushUndoSnapshot('Crear nota');
      hasLocalEditRef.current = true;
      const nowIso = new Date().toISOString();
      const parentId = options?.parentId?.trim() ? options.parentId.trim() : null;
      const rawTitle = options?.title ?? (template ? template.title : '');
      const uniqueTitle = ensureUniqueNoteTitle(rawTitle, notesRef.current);
      const newNote: FreeNote = {
        id: createNoteId(),
        title: uniqueTitle,
        icon: options?.icon ?? (template ? template.icon : '📄'),
        ...(parentId ? { parentId } : {}),
        contentHtml: template ? template.contentHtml : '<p></p>',
        folder: options?.folder ?? (template ? template.folder : 'General'),
        tags: template ? [...template.tags] : [],
        pinned: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setNotes((prev) => sortFreeNotes([newNote, ...prev]));
      setActiveNoteId(newNote.id);
      return newNote;
    },
    [pushUndoSnapshot]
  );

  const updateNote = useCallback((id: string, patch: Partial<FreeNote>) => {
    const isStructural =
      Object.prototype.hasOwnProperty.call(patch, 'parentId') ||
      Object.prototype.hasOwnProperty.call(patch, 'folder') ||
      Object.prototype.hasOwnProperty.call(patch, 'pinned');
    if (isStructural) {
      pushUndoSnapshot('Actualizar nota');
    }
    hasLocalEditRef.current = true;
    const nowIso = new Date().toISOString();
    setNotes((prev) =>
      sortFreeNotes(
        prev.map((note) => {
          if (note.id !== id) return note;
          const nextNote: FreeNote = {
            ...note,
            ...patch,
            id: note.id,
            updatedAt: patch.updatedAt ?? nowIso,
          };
          if (Object.prototype.hasOwnProperty.call(patch, 'parentId')) {
            const requestedParent = patch.parentId?.trim() ? patch.parentId.trim() : null;
            if (!requestedParent) {
              delete nextNote.parentId;
            } else if (wouldCreateNoteCycle(prev, id, requestedParent)) {
              // Preserve existing valid parentId instead of forming a cycle
              if (note.parentId) nextNote.parentId = note.parentId;
              else delete nextNote.parentId;
            } else {
              nextNote.parentId = requestedParent;
            }
          }
          return nextNote;
        })
      )
    );
  }, [pushUndoSnapshot]);

  const duplicateNote = useCallback((id: string): FreeNote | null => {
    pushUndoSnapshot('Duplicar nota');
    hasLocalEditRef.current = true;
    let created: FreeNote | null = null;
    const nowIso = new Date().toISOString();
    setNotes((prev) => {
      const source = prev.find((n) => n.id === id);
      if (!source) return prev;
      const baseTitle = source.title ? `${source.title} (copia)` : 'Sin título';
      created = {
        ...source,
        id: createNoteId(),
        title: ensureUniqueNoteTitle(baseTitle, prev),
        pinned: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      return sortFreeNotes([created, ...prev]);
    });
    if (created) {
      setActiveNoteId((created as FreeNote).id);
    }
    return created;
  }, [pushUndoSnapshot]);

  const deleteNote = useCallback((id: string) => {
    pushUndoSnapshot('Eliminar nota');
    hasLocalEditRef.current = true;
    setNotes((prev) => {
      const target = prev.find((n) => n.id === id);
      const fallbackParentId = target?.parentId ?? null;
      return prev
        .filter((n) => n.id !== id)
        .map((n) => {
          if (n.parentId !== id) return n;
          if (!fallbackParentId) {
            const copy = { ...n };
            delete copy.parentId;
            return copy;
          }
          return { ...n, parentId: fallbackParentId };
        });
    });
  }, [pushUndoSnapshot]);

  const reorderNote = useCallback(
    (sourceId: string, targetId: string, position: 'before' | 'after' | 'inside') => {
      if (!sourceId || !targetId || sourceId === targetId) return;
      pushUndoSnapshot('Reordenar nota');
      hasLocalEditRef.current = true;
      setNotes((prev) => reorderFreeNotesList(prev, sourceId, targetId, position));
    },
    [pushUndoSnapshot]
  );

  const restoreNote = useCallback((note: FreeNote) => {
    hasLocalEditRef.current = true;
    setNotes((prev) => {
      if (prev.some((n) => n.id === note.id)) return prev;
      return sortFreeNotes([note, ...prev]);
    });
    setActiveNoteId(note.id);
  }, []);

  const togglePinNote = useCallback((id: string) => {
    pushUndoSnapshot('Fijar/desfijar nota');
    hasLocalEditRef.current = true;
    setNotes((prev) =>
      sortFreeNotes(
        prev.map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n))
      )
    );
  }, [pushUndoSnapshot]);

  const ensureLinkedNote = useCallback(
    (params: {
      entityType: FreeNoteLinkedEntityType;
      entityId: string;
      title: string;
      code?: string;
      icon?: string;
      linkedNoteId?: string;
      initialHtml?: string;
    }): FreeNote => {
      const existing = resolveLinkedNoteForEntity(
        notes,
        params.entityType,
        params.entityId,
        params.linkedNoteId
      );
      if (existing) return existing;

      hasLocalEditRef.current = true;
      const nowIso = new Date().toISOString();
      const noteId = params.linkedNoteId?.trim() || buildDefaultLinkedNoteId(params.entityType, params.entityId);
      const created: FreeNote = {
        id: noteId,
        title: params.title.trim() || 'Seguimiento',
        icon:
          params.icon ??
          (params.entityType === 'release' ? '🚀' : params.entityType === 'project' ? '📁' : '✅'),
        contentHtml: params.initialHtml?.trim() ? params.initialHtml : '<p></p>',
        folder: 'Seguimiento',
        tags: ['Seguimiento'],
        pinned: false,
        linkedEntity: {
          entityType: params.entityType,
          entityId: params.entityId,
          ...(params.code ? { code: params.code } : {}),
        },
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setNotes((prev) => {
        if (prev.some((n) => n.id === created.id)) return prev;
        return sortFreeNotes([created, ...prev]);
      });
      return created;
    },
    [notes]
  );

  const bulkUpsertNotes = useCallback((incoming: FreeNote[]) => {
    if (incoming.length === 0) return;
    hasLocalEditRef.current = true;
    setNotes((prev) => {
      const byId = new Map<string, FreeNote>();
      for (const n of prev) byId.set(n.id, n);
      let changed = false;
      for (const n of incoming) {
        const existing = byId.get(n.id);
        if (
          !existing ||
          existing.title !== n.title ||
          existing.contentHtml !== n.contentHtml ||
          existing.linkedEntity?.code !== n.linkedEntity?.code ||
          existing.linkedEntity?.entityId !== n.linkedEntity?.entityId ||
          existing.linkedEntity?.entityType !== n.linkedEntity?.entityType
        ) {
          byId.set(n.id, existing ? { ...existing, ...n } : n);
          changed = true;
        }
      }
      if (!changed) return prev;
      return sortFreeNotes(Array.from(byId.values()));
    });
  }, []);

  const importNotes = useCallback(
    (incomingRaw: unknown): { addedCount: number; updatedCount: number } => {
      hasLocalEditRef.current = true;
      let stats = { addedCount: 0, updatedCount: 0 };
      setNotes((prev) => {
        const merged = mergeImportedFreeNotes(prev, incomingRaw);
        stats = { addedCount: merged.addedCount, updatedCount: merged.updatedCount };
        return merged.notes;
      });
      return stats;
    },
    []
  );

  const replaceAllNotes = useCallback((incomingRaw: unknown): number => {
    hasLocalEditRef.current = true;
    const sanitized = mergeImportedFreeNotes([], incomingRaw);
    setNotes(sanitized.notes);
    setActiveNoteId(sanitized.notes[0]?.id ?? null);
    return sanitized.notes.length;
  }, []);

  return {
    notes,
    activeNoteId,
    setActiveNoteId,
    createNote,
    ensureLinkedNote,
    bulkUpsertNotes,
    updateNote,
    reorderNote,
    duplicateNote,
    deleteNote,
    restoreNote,
    togglePinNote,
    undoNotes,
    redoNotes,
    canUndoNotes: undoStackRef.current.length > 0,
    canRedoNotes: redoStackRef.current.length > 0,
    importNotes,
    replaceAllNotes,
    isHydrated,
    storageError,
    lastSavedAt,
    storageBackend: isIndexedDbAvailable() ? ('indexedDB' as const) : ('localStorage' as const),
  };
}
