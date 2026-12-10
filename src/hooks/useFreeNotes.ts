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
  mergeImportedFreeNotes,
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
  migrateKeyFromLocalStorageToIdb,
  subscribeIdbUpdates,
} from '../utils/indexedDbStorage';

function createNoteId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `note-${crypto.randomUUID().slice(0, 12)}`;
  }
  return `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function loadInitialFreeNotes(): FreeNote[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(FREE_NOTES_STORAGE_KEY);
      if (raw === null) {
        return [createDefaultWelcomeNote()];
      }
      const parsed = JSON.parse(raw);
      return sortFreeNotes(sanitizeFreeNotesList(parsed));
    }
  } catch {
    // Fallback below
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
      if (isIndexedDbAvailable()) {
        void idbSet(FREE_NOTES_STORAGE_KEY, nextNotes).then((ok) => {
          if (ok) {
            broadcastIdbUpdate(FREE_NOTES_STORAGE_KEY);
            try {
              if (
                typeof window !== 'undefined' &&
                window.localStorage &&
                window.localStorage.getItem(FREE_NOTES_STORAGE_KEY) !== null
              ) {
                window.localStorage.removeItem(FREE_NOTES_STORAGE_KEY);
              }
            } catch {
              // ignore cleanup errors
            }
            setStorageError(null);
            setLastSavedAt(new Date().toISOString());
          } else {
            persistToLocalStorageFallback(nextNotes);
          }
        });
        return;
      }
      persistToLocalStorageFallback(nextNotes);
    },
    [persistToLocalStorageFallback]
  );

  // Hydrate / migrate existing notes from localStorage into IndexedDB on mount
  useEffect(() => {
    if (!isIndexedDbAvailable()) return;
    let cancelled = false;
    void migrateKeyFromLocalStorageToIdb<FreeNote[]>(
      FREE_NOTES_STORAGE_KEY,
      sanitizeFreeNotesList
    ).then((res) => {
      if (cancelled) return;
      idbReadyRef.current = true;
      if (res.value && res.value.length > 0 && !hasLocalEditRef.current) {
        const sorted = sortFreeNotes(res.value);
        lastHydratedNotesRef.current = sorted;
        setNotes(sorted);
        setStorageError(null);
      } else if (res.source === 'none') {
        void idbSet(FREE_NOTES_STORAGE_KEY, notes);
      }
      setIsHydrated(true);
    });
    return () => {
      cancelled = true;
    };
    // Run once on mount to avoid overwriting pre-existing IDB notes before migration resolves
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
    persistNotes(notes);
  }, [notes, persistNotes, persistToLocalStorageFallback]);

  // Cross-tab synchronization (BroadcastChannel for IndexedDB + storage event fallback)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const unsubscribeIdb = subscribeIdbUpdates((changedKey) => {
      if (changedKey !== FREE_NOTES_STORAGE_KEY) return;
      void idbGet<FreeNote[]>(FREE_NOTES_STORAGE_KEY).then((remote) => {
        if (!remote) return;
        const sorted = sortFreeNotes(sanitizeFreeNotesList(remote));
        lastHydratedNotesRef.current = sorted;
        setNotes(sorted);
      });
    });
    const handleStorage = (e: StorageEvent) => {
      if (e.key !== FREE_NOTES_STORAGE_KEY) return;
      try {
        if (e.newValue === null) return;
        const parsed = JSON.parse(e.newValue);
        const cleaned = sortFreeNotes(sanitizeFreeNotesList(parsed));
        lastHydratedNotesRef.current = cleaned;
        setNotes(cleaned);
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
      hasLocalEditRef.current = true;
      const nowIso = new Date().toISOString();
      const parentId = options?.parentId?.trim() ? options.parentId.trim() : null;
      const newNote: FreeNote = {
        id: createNoteId(),
        title: options?.title ?? (template ? template.title : ''),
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
    []
  );

  const updateNote = useCallback((id: string, patch: Partial<FreeNote>) => {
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
  }, []);

  const duplicateNote = useCallback((id: string): FreeNote | null => {
    hasLocalEditRef.current = true;
    let created: FreeNote | null = null;
    const nowIso = new Date().toISOString();
    setNotes((prev) => {
      const source = prev.find((n) => n.id === id);
      if (!source) return prev;
      created = {
        ...source,
        id: createNoteId(),
        title: source.title ? `${source.title} (copia)` : 'Nota sin título (copia)',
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
  }, []);

  const deleteNote = useCallback((id: string) => {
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
  }, []);

  const restoreNote = useCallback((note: FreeNote) => {
    hasLocalEditRef.current = true;
    setNotes((prev) => {
      if (prev.some((n) => n.id === note.id)) return prev;
      return sortFreeNotes([note, ...prev]);
    });
    setActiveNoteId(note.id);
  }, []);

  const togglePinNote = useCallback((id: string) => {
    hasLocalEditRef.current = true;
    setNotes((prev) =>
      sortFreeNotes(
        prev.map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n))
      )
    );
  }, []);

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
        tags: [],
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

  return {
    notes,
    activeNoteId,
    setActiveNoteId,
    createNote,
    ensureLinkedNote,
    bulkUpsertNotes,
    updateNote,
    duplicateNote,
    deleteNote,
    restoreNote,
    togglePinNote,
    importNotes,
    isHydrated,
    storageError,
    lastSavedAt,
    storageBackend: isIndexedDbAvailable() ? ('indexedDB' as const) : ('localStorage' as const),
  };
}
