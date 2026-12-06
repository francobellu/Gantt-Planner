import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FREE_NOTES_STORAGE_KEY,
  FreeNote,
  FreeNoteTemplate,
} from '../types/notes';
import {
  createDefaultWelcomeNote,
  mergeImportedFreeNotes,
  sanitizeFreeNotesList,
  sortFreeNotes,
  wouldCreateNoteCycle,
} from '../utils/notesEngine';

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
  const isFirstRenderRef = useRef(true);

  const persistNotes = useCallback((nextNotes: FreeNote[]) => {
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

  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      try {
        if (
          typeof window !== 'undefined' &&
          window.localStorage &&
          window.localStorage.getItem(FREE_NOTES_STORAGE_KEY) === null
        ) {
          persistNotes(notes);
        }
      } catch {
        // ignore
      }
      return;
    }
    persistNotes(notes);
  }, [notes, persistNotes]);

  // Cross-tab synchronization
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleStorage = (e: StorageEvent) => {
      if (e.key !== FREE_NOTES_STORAGE_KEY) return;
      try {
        if (e.newValue === null) return;
        const parsed = JSON.parse(e.newValue);
        const cleaned = sortFreeNotes(sanitizeFreeNotesList(parsed));
        setNotes(cleaned);
      } catch {
        // ignore malformed cross-tab payloads
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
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
    setNotes((prev) => {
      if (prev.some((n) => n.id === note.id)) return prev;
      return sortFreeNotes([note, ...prev]);
    });
    setActiveNoteId(note.id);
  }, []);

  const togglePinNote = useCallback((id: string) => {
    setNotes((prev) =>
      sortFreeNotes(
        prev.map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n))
      )
    );
  }, []);

  const importNotes = useCallback(
    (incomingRaw: unknown): { addedCount: number; updatedCount: number } => {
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
    updateNote,
    duplicateNote,
    deleteNote,
    restoreNote,
    togglePinNote,
    importNotes,
    storageError,
    lastSavedAt,
  };
}
