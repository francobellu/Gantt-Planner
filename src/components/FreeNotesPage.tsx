import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  Download,
  FileText,
  Folder,
  Maximize2,
  Minimize2,
  MoveHorizontal,
  PanelLeft,
  Pencil,
  Pin,
  Plus,
  RotateCcw,
  Sparkles,
  StretchHorizontal,
  Tag,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type {
  FreeNote,
  FreeNoteMentionCandidate,
  FreeNoteMentionEntityType,
  FreeNotePageWidthConfig,
  FreeNotesHierarchyActions,
  FreeNotesHierarchyDisplay,
  FreeNotesHierarchyData,
  FreeNotesHierarchySize,
  FreeNotesHierarchyStyle,
  FreeNotesOrganizationMode,
  FreeNotesViewStateSnapshot,
  FreeNoteTemplate,
  NotesStructuredFilters,
} from '../types/notes';
import {
  countWordsAndChars,
  clampFreeNotePageWidthPx,
  DEFAULT_NOTE_FOLDERS,
  ensureUniqueNoteTitle,
  extractPlainTextFromNoteHtml,
  filterFreeNotes,
  FREE_NOTE_EMOJI_OPTIONS,
  FREE_NOTE_PAGE_WIDTH_DEFAULT_PX,
  FREE_NOTE_PAGE_WIDTH_MIN_PX,
  FREE_NOTE_PAGE_WIDTH_PRESETS,
  FREE_NOTE_TEMPLATES,
  loadFreeNotesOrgMode,
  loadFreeNotePageWidthConfig,
  normalizeFreeNotesOrgMode,
  normalizeFreeNotePageWidthConfig,
  noteHtmlToMarkdown,
  noteHtmlToTeamsFriendlyHtml,
  resolveFreeNotePageWidthPx,
  saveFreeNotesOrgMode,
  saveFreeNotePageWidthConfig,
} from '../utils/notesEngine';
import { NotionLiteEditor } from './NotionLiteEditor';
import { NotionNotesSidebar } from './notes/NotionNotesSidebar';
import { SubElementNotesSection } from './notes/LinkedNoteSeguimientoEditor';
import { SearchContextBanner } from './notes/SearchContextBanner';
import { computeIndentCollapseLayout } from './notes/tiptapExtensions';
import { detectHashtagsInText } from '../utils/dateDetector';
import {
  ALL_UNIVERSAL_SEARCH_CATEGORIES,
  executeUniversalSearch,
  toggleUniversalSearchCategory,
  type SearchPositiveTerm,
  type UniversalSearchCategory,
  type UniversalSearchDocument,
  type UniversalSearchSourceCategory,
} from '../utils/universalSearchEngine';

const EMPTY_POSITIVE_TERMS: readonly SearchPositiveTerm[] = [];

function isEditingInRightPane(target: EventTarget | null, searchInput: HTMLInputElement | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (searchInput && target === searchInput) return false;
  if (target.closest('.notion-lite-prosemirror')) return true;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export interface FreeNotesPageProps {
  notes: FreeNote[];
  activeNoteId: string | null;
  onSelectNote: (id: string) => void;
  onCreateNote: (
    template?: FreeNoteTemplate,
    options?: { parentId?: string | null; folder?: string; icon?: string; title?: string }
  ) => FreeNote;
  onUpdateNote: (id: string, patch: Partial<FreeNote>) => void;
  onDuplicateNote: (id: string) => void;
  onDeleteNote: (id: string) => void;
  onRestoreNote: (note: FreeNote) => void;
  onUndoNotes?: () => string | null;
  onRedoNotes?: () => string | null;
  onTogglePinNote: (id: string) => void;
  mentionCandidates: FreeNoteMentionCandidate[];
  liveEntityIds: Set<string>;
  onClickMention: (mention: {
    id: string;
    entityType: FreeNoteMentionEntityType;
    label: string;
  }) => void;
  onBackToGantt: () => void;
  planHierarchy?: FreeNotesHierarchyData;
  hierarchyActions?: FreeNotesHierarchyActions;
  hierarchyDisplay?: FreeNotesHierarchyDisplay;
  hierarchyStyle?: FreeNotesHierarchyStyle;
  onChangeHierarchyStyle?: (style: FreeNotesHierarchyStyle) => void;
  hierarchySize?: FreeNotesHierarchySize;
  onChangeHierarchySize?: (size: FreeNotesHierarchySize) => void;
  noteTemplates?: FreeNoteTemplate[];
  showQuickNoteTemplates?: boolean;
  universalSearchDocs?: UniversalSearchDocument[];
  universalSearchActive?: boolean;
  universalSearchFocusSeq?: number;
  sharedSearchQuery?: string;
  onChangeSharedSearchQuery?: (query: string) => void;
  structuredFilters?: NotesStructuredFilters;
  onChangeStructuredFilters?: (next: NotesStructuredFilters) => void;
  renderGanttTimeline?: (
    externalVerticalScrollRef?: React.MutableRefObject<HTMLDivElement | null>
  ) => React.ReactNode;
  /** Renders the full unified GanttWorkspace (left WBS panel + timeline + shared scroll/zoom) when Notas is in Jerarquía + Planif. mode */
  renderFullGanttWorkspace?: () => React.ReactNode;
  onSelectPlanningEntity?: (
    entity: { type: 'release' | 'project' | 'task'; id: string } | null
  ) => void;
  /** When true, renders a clean Free Notes only workspace without the legacy Jerarquía|Lista|Planif.|Calend. strip */
  freeNotesOnly?: boolean;
  initialDetailPaneMode?: 'note' | 'timeline';
  initialEnabledCategories?: UniversalSearchSourceCategory[];
  onOpenUniversalSearch?: () => void;
  onCloseUniversalSearch?: (returnToPrevious?: boolean) => void;
  onCreateLinkedNoteForEntity?: (doc: UniversalSearchDocument) => FreeNote;
  onOpenCalendar?: () => void;
  storageError?: string | null;
  persistedState?: Partial<FreeNotesViewStateSnapshot>;
  onPersistState?: (snapshot: FreeNotesViewStateSnapshot) => void;
}

export const FreeNotesPage: React.FC<FreeNotesPageProps> = ({
  notes,
  activeNoteId,
  onSelectNote,
  onCreateNote,
  onUpdateNote,
  onDuplicateNote,
  onDeleteNote,
  onRestoreNote,
  onUndoNotes,
  onRedoNotes,
  onTogglePinNote,
  mentionCandidates,
  liveEntityIds,
  onClickMention,
  onBackToGantt,
  planHierarchy,
  hierarchyActions,
  hierarchyDisplay,
  hierarchyStyle,
  onChangeHierarchyStyle,
  hierarchySize,
  onChangeHierarchySize,
  noteTemplates = FREE_NOTE_TEMPLATES,
  showQuickNoteTemplates = true,
  universalSearchDocs,
  universalSearchActive = false,
  universalSearchFocusSeq = 0,
  sharedSearchQuery,
  onChangeSharedSearchQuery,
  structuredFilters,
  onChangeStructuredFilters,
  renderGanttTimeline,
  renderFullGanttWorkspace,
  freeNotesOnly = false,
  onSelectPlanningEntity,
  initialDetailPaneMode,
  initialEnabledCategories,
  onOpenUniversalSearch,
  onCloseUniversalSearch,
  onCreateLinkedNoteForEntity,
  onOpenCalendar,
  storageError,
  persistedState,
  onPersistState,
}) => {
  const [localSearchQuery, setLocalSearchQuery] = useState(persistedState?.searchQuery ?? '');
  const searchQuery = sharedSearchQuery !== undefined ? sharedSearchQuery : localSearchQuery;
  const setSearchQuery = useCallback(
    (next: React.SetStateAction<string>) => {
      const resolved = typeof next === 'function' ? next(searchQuery) : next;
      setLocalSearchQuery(resolved);
      onChangeSharedSearchQuery?.(resolved);
    },
    [searchQuery, onChangeSharedSearchQuery]
  );
  const [selectedFolder, setSelectedFolder] = useState(() => {
    const raw = persistedState?.selectedFolder;
    return !raw || raw === 'Todas' ? 'all' : raw;
  });
  const [focusMode, setFocusMode] = useState<boolean>(Boolean(persistedState?.focusMode));
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(
    Boolean(persistedState?.sidebarCollapsed)
  );
  const [sidebarWidth, setSidebarWidth] = useState<number>(persistedState?.sidebarWidth ?? 252);
  const [pageWidthConfig, setPageWidthConfig] = useState<FreeNotePageWidthConfig>(() => {
    if (persistedState?.pageWidthMode) {
      return normalizeFreeNotePageWidthConfig({
        mode: persistedState.pageWidthMode,
        customWidthPx: persistedState.pageWidthPx ?? FREE_NOTE_PAGE_WIDTH_DEFAULT_PX,
      });
    }
    return loadFreeNotePageWidthConfig();
  });
  const [organizationMode, setOrganizationMode] = useState<FreeNotesOrganizationMode>(() =>
    normalizeFreeNotesOrgMode(persistedState?.organizationMode ?? loadFreeNotesOrgMode())
  );
  const [widthMenuOpen, setWidthMenuOpen] = useState(false);
  const [isResizingPage, setIsResizingPage] = useState(false);
  const [canvasViewportWidth, setCanvasViewportWidth] = useState<number>(1440);
  const [emojiMenuOpen, setEmojiMenuOpen] = useState(false);
  const [editingLinkedTitle, setEditingLinkedTitle] = useState(false);
  const [allIndentsCollapsed, setAllIndentsCollapsed] = useState(false);
  const [tagDraft, setTagDraft] = useState('');
  const [addingTag, setAddingTag] = useState(false);
  const [copyToast, setCopyToast] = useState<string | null>(null);
  const [deletedUndoNote, setDeletedUndoNote] = useState<FreeNote | null>(null);
  const [pendingDeleteNote, setPendingDeleteNote] = useState<FreeNote | null>(null);
  const [enabledCategories, setEnabledCategories] = useState<UniversalSearchSourceCategory[]>(() => {
    if (freeNotesOnly) {
      return ['notes'];
    }
    if (Array.isArray(initialEnabledCategories)) {
      return [...initialEnabledCategories];
    }
    if (Array.isArray(persistedState?.enabledCategories)) {
      return [...persistedState.enabledCategories];
    }
    return [...ALL_UNIVERSAL_SEARCH_CATEGORIES];
  });
  const universalCategory: UniversalSearchCategory =
    enabledCategories.length === 1 ? enabledCategories[0] : 'all';
  const isPlanningOnlyInHierarchy =
    organizationMode === 'hierarchy' &&
    enabledCategories.length === 1 &&
    enabledCategories[0] === 'planning';
  const handleToggleUniversalCategory = useCallback((cat: UniversalSearchCategory) => {
    setEnabledCategories((prev) => toggleUniversalSearchCategory(prev, cat));
  }, []);
  const [selectedUniversalDocId, setSelectedUniversalDocId] = useState<string | null>(null);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [searchScrollSeq, setSearchScrollSeq] = useState(0);
  const [detailPaneMode, setDetailPaneMode] = useState<'note' | 'timeline'>(() => {
    if (initialDetailPaneMode) return initialDetailPaneMode;
    if (persistedState?.detailPaneMode) return persistedState.detailPaneMode;
    return isPlanningOnlyInHierarchy && Boolean(renderGanttTimeline) ? 'timeline' : 'note';
  });
  const prevIsPlanningOnlyRef = useRef<boolean>(isPlanningOnlyInHierarchy);

  useEffect(() => {
    if (!renderGanttTimeline) return;
    if (prevIsPlanningOnlyRef.current === isPlanningOnlyInHierarchy) return;
    prevIsPlanningOnlyRef.current = isPlanningOnlyInHierarchy;
    setDetailPaneMode(isPlanningOnlyInHierarchy ? 'timeline' : 'note');
  }, [isPlanningOnlyInHierarchy, renderGanttTimeline]);
  const [renderedMatchCount, setRenderedMatchCount] = useState(0);

  const editorRef = useRef<Editor | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const widthMenuRef = useRef<HTMLDivElement | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const notesHierarchyScrollRef = useRef<HTMLDivElement>(null);
  const notesListScrollRef = useRef<HTMLDivElement>(null);
  const embeddedGanttScrollRef = useRef<HTMLDivElement | null>(null);
  const [syncedLeftTopSpacerPx, setSyncedLeftTopSpacerPx] = useState(0);
  const [syncedRightTopOffsetPx, setSyncedRightTopOffsetPx] = useState(0);
  const pageResizeCleanupRef = useRef<(() => void) | null>(null);
  const restoredNoteRef = useRef(false);
  const onPersistStateRef = useRef(onPersistState);
  onPersistStateRef.current = onPersistState;

  const hasRestoredScrollRef = useRef<boolean>(false);
  const isRestoringScrollRef = useRef<boolean>(false);
  const lastScrollSnapshotRef = useRef<{
    hierarchyScrollTop: number;
    listScrollTop: number;
    editorScrollTop: number;
    embeddedTimelineScrollLeft: number;
    embeddedTimelineScrollTop: number;
  }>({
    hierarchyScrollTop: persistedState?.hierarchyScrollTop ?? 0,
    listScrollTop: persistedState?.listScrollTop ?? 0,
    editorScrollTop: persistedState?.editorScrollTop ?? 0,
    embeddedTimelineScrollLeft: persistedState?.embeddedTimelineScrollLeft ?? 0,
    embeddedTimelineScrollTop: persistedState?.embeddedTimelineScrollTop ?? 0,
  });

  const currentViewStateRef = useRef<FreeNotesViewStateSnapshot>({
    activeNoteId,
    searchQuery,
    selectedFolder,
    focusMode,
    sidebarCollapsed,
    sidebarWidth,
    pageWidthMode: pageWidthConfig.mode,
    pageWidthPx: pageWidthConfig.customWidthPx,
    organizationMode,
    enabledCategories,
    detailPaneMode,
    hierarchyScrollTop: lastScrollSnapshotRef.current.hierarchyScrollTop,
    listScrollTop: lastScrollSnapshotRef.current.listScrollTop,
    editorScrollTop: lastScrollSnapshotRef.current.editorScrollTop,
    embeddedTimelineScrollLeft: lastScrollSnapshotRef.current.embeddedTimelineScrollLeft,
    embeddedTimelineScrollTop: lastScrollSnapshotRef.current.embeddedTimelineScrollTop,
  });

  useEffect(() => {
    if (restoredNoteRef.current) return;
    restoredNoteRef.current = true;
    const savedId = persistedState?.activeNoteId;
    if (savedId && notes.some((n) => n.id === savedId)) {
      onSelectNote(savedId);
    }
  }, [persistedState?.activeNoteId, notes, onSelectNote]);

  useEffect(() => {
    setEditingLinkedTitle(false);
    setAllIndentsCollapsed(false);
  }, [activeNoteId]);

  useEffect(() => {
    saveFreeNotePageWidthConfig(pageWidthConfig);
  }, [pageWidthConfig]);

  useEffect(() => {
    saveFreeNotesOrgMode(organizationMode);
  }, [organizationMode]);

  useEffect(() => {
    const canReadDomScroll = hasRestoredScrollRef.current && !isRestoringScrollRef.current;
    const nextHierarchyTop =
      canReadDomScroll && notesHierarchyScrollRef.current
        ? notesHierarchyScrollRef.current.scrollTop
        : lastScrollSnapshotRef.current.hierarchyScrollTop;
    const nextListTop =
      canReadDomScroll && notesListScrollRef.current
        ? notesListScrollRef.current.scrollTop
        : lastScrollSnapshotRef.current.listScrollTop;
    const nextEditorTop =
      canReadDomScroll && scrollAreaRef.current
        ? scrollAreaRef.current.scrollTop
        : lastScrollSnapshotRef.current.editorScrollTop;
    const nextEmbeddedTop =
      canReadDomScroll && embeddedGanttScrollRef.current
        ? embeddedGanttScrollRef.current.scrollTop
        : lastScrollSnapshotRef.current.embeddedTimelineScrollTop;

    const snapshot: FreeNotesViewStateSnapshot = {
      activeNoteId,
      searchQuery,
      selectedFolder,
      focusMode,
      sidebarCollapsed,
      sidebarWidth,
      pageWidthMode: pageWidthConfig.mode,
      pageWidthPx: pageWidthConfig.customWidthPx,
      organizationMode,
      enabledCategories,
      detailPaneMode,
      hierarchyScrollTop: nextHierarchyTop,
      listScrollTop: nextListTop,
      editorScrollTop: nextEditorTop,
      embeddedTimelineScrollTop: nextEmbeddedTop,
    };
    currentViewStateRef.current = snapshot;
    onPersistStateRef.current?.(snapshot);
  }, [
    activeNoteId,
    searchQuery,
    selectedFolder,
    focusMode,
    sidebarCollapsed,
    sidebarWidth,
    pageWidthConfig,
    organizationMode,
    enabledCategories,
    detailPaneMode,
  ]);

  const useIsomorphicLayoutEffect =
    typeof window !== 'undefined' ? useLayoutEffect : useEffect;

  // Restore saved scroll positions synchronously before paint + one rAF fallback after layout
  useIsomorphicLayoutEffect(() => {
    if (typeof window === 'undefined') return;
    const savedHierarchyTop = lastScrollSnapshotRef.current.hierarchyScrollTop;
    const savedListTop = lastScrollSnapshotRef.current.listScrollTop;
    const savedEditorTop = lastScrollSnapshotRef.current.editorScrollTop;

    const applySavedScroll = () => {
      isRestoringScrollRef.current = true;
      if (notesHierarchyScrollRef.current && savedHierarchyTop > 0) {
        notesHierarchyScrollRef.current.scrollTop = savedHierarchyTop;
      }
      if (notesListScrollRef.current && savedListTop > 0) {
        notesListScrollRef.current.scrollTop = savedListTop;
      }
      if (scrollAreaRef.current && savedEditorTop > 0) {
        scrollAreaRef.current.scrollTop = savedEditorTop;
      }
      isRestoringScrollRef.current = false;
    };

    applySavedScroll();
    const rafId = window.requestAnimationFrame(() => {
      applySavedScroll();
      hasRestoredScrollRef.current = true;
    });

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  // Continuously capture scroll positions across sidebar (hierarchy/list) & editor (debounced + unmount flush)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hierarchyEl = notesHierarchyScrollRef.current;
    const listEl = notesListScrollRef.current;
    const editorEl = scrollAreaRef.current;

    let persistTimer: number | null = null;

    const flushPersist = () => {
      if (persistTimer !== null) {
        window.clearTimeout(persistTimer);
        persistTimer = null;
      }
      const nextSnap: FreeNotesViewStateSnapshot = {
        ...currentViewStateRef.current,
        hierarchyScrollTop: lastScrollSnapshotRef.current.hierarchyScrollTop,
        listScrollTop: lastScrollSnapshotRef.current.listScrollTop,
        editorScrollTop: lastScrollSnapshotRef.current.editorScrollTop,
        embeddedTimelineScrollTop: lastScrollSnapshotRef.current.embeddedTimelineScrollTop,
      };
      currentViewStateRef.current = nextSnap;
      onPersistStateRef.current?.(nextSnap);
    };

    const handleScrollCapture = () => {
      if (isRestoringScrollRef.current) return;
      hasRestoredScrollRef.current = true;
      if (hierarchyEl) {
        lastScrollSnapshotRef.current.hierarchyScrollTop = hierarchyEl.scrollTop;
      }
      if (listEl) {
        lastScrollSnapshotRef.current.listScrollTop = listEl.scrollTop;
      }
      if (editorEl) {
        lastScrollSnapshotRef.current.editorScrollTop = editorEl.scrollTop;
      }
      if (embeddedGanttScrollRef.current) {
        lastScrollSnapshotRef.current.embeddedTimelineScrollTop =
          embeddedGanttScrollRef.current.scrollTop;
      }
      if (persistTimer !== null) {
        window.clearTimeout(persistTimer);
      }
      persistTimer = window.setTimeout(flushPersist, 100);
    };

    hierarchyEl?.addEventListener('scroll', handleScrollCapture, { passive: true });
    listEl?.addEventListener('scroll', handleScrollCapture, { passive: true });
    editorEl?.addEventListener('scroll', handleScrollCapture, { passive: true });

    return () => {
      hierarchyEl?.removeEventListener('scroll', handleScrollCapture);
      listEl?.removeEventListener('scroll', handleScrollCapture);
      editorEl?.removeEventListener('scroll', handleScrollCapture);
      if (hasRestoredScrollRef.current) {
        if (hierarchyEl && hierarchyEl.isConnected) {
          lastScrollSnapshotRef.current.hierarchyScrollTop = hierarchyEl.scrollTop;
        }
        if (listEl && listEl.isConnected) {
          lastScrollSnapshotRef.current.listScrollTop = listEl.scrollTop;
        }
        if (editorEl && editorEl.isConnected) {
          lastScrollSnapshotRef.current.editorScrollTop = editorEl.scrollTop;
        }
        if (embeddedGanttScrollRef.current && embeddedGanttScrollRef.current.isConnected) {
          lastScrollSnapshotRef.current.embeddedTimelineScrollTop =
            embeddedGanttScrollRef.current.scrollTop;
        }
      }
      flushPersist();
    };
  }, [organizationMode, sidebarCollapsed, detailPaneMode, activeNoteId]);

  useEffect(() => {
    if (!widthMenuOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (widthMenuRef.current && !widthMenuRef.current.contains(e.target as Node)) {
        setWidthMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setWidthMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [widthMenuOpen]);

  useEffect(() => {
    const el = scrollAreaRef.current;
    if (!el) return;
    const measure = () => {
      if (el.clientWidth > 0) setCanvasViewportWidth(el.clientWidth);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      pageResizeCleanupRef.current?.();
    };
  }, []);

  useEffect(() => {
    const handleShortcuts = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const lower = e.key.toLowerCase();
      if (lower === 'k' && !e.shiftKey) {
        e.preventDefault();
        setFocusMode(false);
        setSidebarCollapsed(false);
        window.requestAnimationFrame(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        });
      } else if (e.key === '\\') {
        e.preventDefault();
        setFocusMode(false);
        setSidebarCollapsed((prev) => !prev);
      } else if (e.key.toLowerCase() === 'z' && !isEditingInRightPane(e.target, searchInputRef.current)) {
        e.preventDefault();
        if (e.shiftKey) {
          const label = onRedoNotes?.();
          if (label) setCopyToast(`Rehecho: ${label}`);
        } else if (onUndoNotes) {
          const label = onUndoNotes();
          if (label) {
            setDeletedUndoNote(null);
            setCopyToast(`Deshecho: ${label}`);
          }
        } else if (deletedUndoNote) {
          onRestoreNote(deletedUndoNote);
          setDeletedUndoNote(null);
          setCopyToast('Nota restaurada');
        }
      } else if (e.key.toLowerCase() === 'y' && !e.shiftKey && !isEditingInRightPane(e.target, searchInputRef.current)) {
        e.preventDefault();
        const label = onRedoNotes?.();
        if (label) setCopyToast(`Rehecho: ${label}`);
      }
    };
    window.addEventListener('keydown', handleShortcuts);
    return () => window.removeEventListener('keydown', handleShortcuts);
  }, [onUndoNotes, onRedoNotes, deletedUndoNote, onRestoreNote]);

  useEffect(() => {
    if (!deletedUndoNote) return;
    const timer = window.setTimeout(() => setDeletedUndoNote(null), 6000);
    return () => window.clearTimeout(timer);
  }, [deletedUndoNote]);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) ?? notes[0] ?? null,
    [notes, activeNoteId]
  );

  const foldersList = useMemo(() => {
    const set = new Set<string>(DEFAULT_NOTE_FOLDERS);
    for (const n of notes) {
      if (n.folder) set.add(n.folder);
    }
    return Array.from(set);
  }, [notes]);

  const filteredNotes = useMemo(
    () => filterFreeNotes(notes, searchQuery, selectedFolder),
    [notes, searchQuery, selectedFolder]
  );

  const activePlainText = useMemo(
    () => (activeNote ? extractPlainTextFromNoteHtml(activeNote.contentHtml) : ''),
    [activeNote]
  );
  const inlineBodyTags = useMemo(() => {
    if (!activeNote || !activePlainText) return [];
    const manualLower = new Set(activeNote.tags.map((t) => t.toLowerCase()));
    const seen = new Set<string>();
    const out: string[] = [];
    for (const m of detectHashtagsInText(activePlainText)) {
      const lower = m.tag.toLowerCase();
      if (manualLower.has(lower) || seen.has(lower)) continue;
      seen.add(lower);
      out.push(m.tag);
    }
    return out;
  }, [activeNote, activePlainText]);
  const stats = useMemo(
    () => (activeNote ? countWordsAndChars(activeNote.contentHtml) : { words: 0, chars: 0 }),
    [activeNote]
  );
  const isEmptyNoteBody = activeNote ? activePlainText.length === 0 : false;

  const handleSoftDelete = (note: FreeNote) => {
    setPendingDeleteNote(note);
  };

  const confirmDeleteNote = () => {
    if (!pendingDeleteNote) return;
    setDeletedUndoNote(pendingDeleteNote);
    onDeleteNote(pendingDeleteNote.id);
    setPendingDeleteNote(null);
  };

  const handleApplyTemplate = (tpl: FreeNoteTemplate) => {
    if (!activeNote) {
      onCreateNote(tpl);
      return;
    }
    onUpdateNote(activeNote.id, {
      title: activeNote.title.trim() ? activeNote.title : tpl.title,
      icon: tpl.icon,
      folder: tpl.folder,
      tags: Array.from(new Set([...activeNote.tags, ...tpl.tags])),
      contentHtml: tpl.contentHtml,
    });
  };

  const handleCopyFormatted = async () => {
    if (!activeNote) return;
    const html = noteHtmlToTeamsFriendlyHtml(activeNote.title, activeNote.contentHtml);
    const plain = noteHtmlToMarkdown(activeNote.title, activeNote.contentHtml);
    try {
      if (
        typeof navigator !== 'undefined' &&
        navigator.clipboard &&
        typeof ClipboardItem !== 'undefined' &&
        typeof navigator.clipboard.write === 'function'
      ) {
        const item = new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([plain], { type: 'text/plain' }),
        });
        await navigator.clipboard.write([item]);
      } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(plain);
      }
      setCopyToast('Copiado (compatible con Teams / OneNote)');
      window.setTimeout(() => setCopyToast(null), 2600);
    } catch {
      try {
        await navigator.clipboard.writeText(plain);
        setCopyToast('Copiado como texto Markdown');
        window.setTimeout(() => setCopyToast(null), 2400);
      } catch {
        setCopyToast('No se pudo acceder al portapapeles');
        window.setTimeout(() => setCopyToast(null), 2400);
      }
    }
  };

  const handleExportMarkdown = () => {
    if (!activeNote) return;
    const md = noteHtmlToMarkdown(activeNote.title, activeNote.contentHtml);
    const slug = (activeNote.title || 'nota-libre')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug || 'nota-libre'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddTag = () => {
    if (!activeNote) return;
    const clean = tagDraft.trim().replace(/^#/, '');
    if (clean && !activeNote.tags.includes(clean)) {
      onUpdateNote(activeNote.id, { tags: [...activeNote.tags, clean] });
    }
    setTagDraft('');
    setAddingTag(false);
  };

  const handleCreateSubpage = (parentId: string) => {
    const parent = notes.find((n) => n.id === parentId);
    onCreateNote(undefined, {
      parentId,
      folder: parent?.folder || 'General',
    });
  };

  const resolvedPageWidthPx = resolveFreeNotePageWidthPx(pageWidthConfig);
  const isFullPageWidth = resolvedPageWidthPx === null;
  const sliderMaxPx = Math.max(
    1600,
    Math.min(2400, Math.round(canvasViewportWidth || 1600))
  );
  const sliderCurrentPx = isFullPageWidth
    ? sliderMaxPx
    : Math.min(sliderMaxPx, resolvedPageWidthPx);

  const toggleFullPageWidth = () => {
    setPageWidthConfig((prev) => {
      if (prev.mode === 'full') {
        const fallbackPx = clampFreeNotePageWidthPx(prev.customWidthPx);
        return {
          mode: fallbackPx === FREE_NOTE_PAGE_WIDTH_DEFAULT_PX ? 'standard' : 'custom',
          customWidthPx: fallbackPx,
        };
      }
      return {
        mode: 'full',
        customWidthPx:
          resolveFreeNotePageWidthPx(prev) ??
          prev.customWidthPx ??
          FREE_NOTE_PAGE_WIDTH_DEFAULT_PX,
      };
    });
  };

  const handlePageResizePointerDown = (
    side: 'left' | 'right',
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (e.button !== 0 || typeof window === 'undefined') return;
    e.preventDefault();
    pageResizeCleanupRef.current?.();

    const availableW = Math.max(
      FREE_NOTE_PAGE_WIDTH_MIN_PX,
      scrollAreaRef.current?.clientWidth || window.innerWidth || 1200
    );
    const startWidth = isFullPageWidth
      ? availableW
      : Math.min(resolvedPageWidthPx ?? FREE_NOTE_PAGE_WIDTH_DEFAULT_PX, availableW);
    const startX = e.clientX;
    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    setIsResizingPage(true);

    const handleMove = (ev: PointerEvent) => {
      const delta = (ev.clientX - startX) * (side === 'right' ? 2 : -2);
      const rawCandidate = startWidth + delta;
      if (rawCandidate >= availableW - 24) {
        setPageWidthConfig({
          mode: 'full',
          customWidthPx: clampFreeNotePageWidthPx(availableW),
        });
        return;
      }
      const snapped = Math.round(rawCandidate / 10) * 10;
      const bounded = clampFreeNotePageWidthPx(Math.min(snapped, availableW));
      setPageWidthConfig({
        mode: 'custom',
        customWidthPx: bounded,
      });
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect;
      setIsResizingPage(false);
      pageResizeCleanupRef.current = null;
    };

    pageResizeCleanupRef.current = cleanup;
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  };

  const isFlatListMode = Boolean(
    universalSearchDocs &&
      (organizationMode === 'list' || universalSearchActive || searchQuery.trim().length > 0)
  );

  const universalSearchState = useMemo(() => {
    if (!universalSearchDocs) return null;
    return executeUniversalSearch(universalSearchDocs, searchQuery, enabledCategories);
  }, [universalSearchDocs, searchQuery, enabledCategories]);

  const activeUniversalResult = useMemo(() => {
    if (!universalSearchState || universalSearchState.results.length === 0) return null;
    return (
      universalSearchState.results.find((r) => r.doc.id === selectedUniversalDocId) ??
      universalSearchState.results.find(
        (r) => r.doc.linkedNoteId && r.doc.linkedNoteId === activeNoteId
      ) ??
      universalSearchState.results[0]
    );
  }, [universalSearchState, selectedUniversalDocId, activeNoteId]);

  const activePositiveTerms = useMemo(
    () =>
      universalSearchState && searchQuery.trim().length > 0
        ? universalSearchState.parsed.positiveTerms
        : EMPTY_POSITIVE_TERMS,
    [universalSearchState, searchQuery]
  );

  // When Cmd/Ctrl+Shift+F is triggered globally, focus the unified search bar while preserving the user's mode (Jerarquía or Lista)
  useEffect(() => {
    if (!universalSearchActive) return;
    setFocusMode(false);
    setSidebarCollapsed(false);
    requestAnimationFrame(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    });
  }, [universalSearchActive, universalSearchFocusSeq]);

  // Keep the unified right-hand editable note in sync when searching or navigating Lista
  useEffect(() => {
    if (!isFlatListMode || !activeUniversalResult) return;
    if (!searchQuery.trim() && !selectedUniversalDocId) return;
    const targetNoteId = activeUniversalResult.doc.linkedNoteId;
    if (targetNoteId && targetNoteId !== activeNoteId && notes.some((n) => n.id === targetNoteId)) {
      onSelectNote(targetNoteId);
    }
  }, [
    isFlatListMode,
    activeUniversalResult,
    searchQuery,
    selectedUniversalDocId,
    activeNoteId,
    notes,
    onSelectNote,
  ]);

  // Reset occurrence index whenever query or selected item changes
  useEffect(() => {
    setActiveMatchIdx(0);
  }, [searchQuery, activeUniversalResult?.doc.id]);

  // Focus-scoped Notational Velocity keyboard navigation inside unified sidebar + Live Editor
  useEffect(() => {
    if (!isFlatListMode || !universalSearchState) return;
    const handleKey = (e: KeyboardEvent) => {
      const isMod = e.metaKey || e.ctrlKey;
      const keyLower = e.key.toLowerCase();
      const results = universalSearchState.results;
      const currentIdx = activeUniversalResult
        ? results.findIndex((r) => r.doc.id === activeUniversalResult.doc.id)
        : -1;
      const editingRight = isEditingInRightPane(e.target, searchInputRef.current);

      if (e.key === 'F3' || (isMod && keyLower === 'g')) {
        if (renderedMatchCount <= 0) return;
        e.preventDefault();
        setActiveMatchIdx((prev) =>
          e.shiftKey
            ? (prev - 1 + renderedMatchCount) % renderedMatchCount
            : (prev + 1) % renderedMatchCount
        );
        setSearchScrollSeq((n) => n + 1);
        return;
      }

      if (e.key === 'Escape') {
        if (editingRight) {
          if (searchQuery.trim() || universalSearchActive) {
            e.preventDefault();
            searchInputRef.current?.focus();
            searchInputRef.current?.select();
          }
          return;
        }
        if (searchQuery.trim()) {
          e.preventDefault();
          setSearchQuery('');
          searchInputRef.current?.focus();
        } else if (universalSearchActive) {
          e.preventDefault();
          onCloseUniversalSearch?.(true);
        }
        return;
      }

      if (
        (!editingRight && e.key === 'ArrowDown') ||
        (isMod && !e.shiftKey && keyLower === 'j')
      ) {
        if (results.length === 0) return;
        e.preventDefault();
        const nextIdx = currentIdx < results.length - 1 ? currentIdx + 1 : 0;
        const nextDoc = results[nextIdx].doc;
        setSelectedUniversalDocId(nextDoc.id);
        setActiveMatchIdx(0);
        if (nextDoc.linkedNoteId) onSelectNote(nextDoc.linkedNoteId);
        return;
      }

      if (!editingRight && e.key === 'ArrowUp') {
        if (results.length === 0) return;
        e.preventDefault();
        const prevIdx = currentIdx > 0 ? currentIdx - 1 : results.length - 1;
        const prevDoc = results[prevIdx].doc;
        setSelectedUniversalDocId(prevDoc.id);
        setActiveMatchIdx(0);
        if (prevDoc.linkedNoteId) onSelectNote(prevDoc.linkedNoteId);
        return;
      }

      if (e.key === 'Enter' && isMod && activeUniversalResult) {
        e.preventDefault();
        const doc = activeUniversalResult.doc;
        if (doc.source === 'calendar' && onOpenCalendar) {
          onCloseUniversalSearch?.(false);
          onOpenCalendar();
        } else if (doc.source !== 'note') {
          onCloseUniversalSearch?.(false);
          onClickMention({
            id: doc.entityId,
            entityType:
              doc.source === 'release' || doc.source === 'project' || doc.source === 'milestone'
                ? doc.source
                : 'task',
            label: doc.title,
          });
        }
        return;
      }

      if (
        e.key === 'Enter' &&
        !isMod &&
        !e.altKey &&
        document.activeElement === searchInputRef.current
      ) {
        if (results.length === 0 && searchQuery.trim()) {
          e.preventDefault();
          const created = onCreateNote(undefined, {
            title: searchQuery.trim().replace(/^"+|"+$/g, ''),
          });
          onSelectNote(created.id);
          setSearchQuery('');
          onCloseUniversalSearch?.(false);
          window.requestAnimationFrame(() => editorRef.current?.commands.focus('start'));
          return;
        }
        if (results.length > 0) {
          e.preventDefault();
          editorRef.current?.commands.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [
    isFlatListMode,
    universalSearchState,
    activeUniversalResult,
    searchQuery,
    universalSearchActive,
    renderedMatchCount,
    onCloseUniversalSearch,
    onCreateNote,
    onSelectNote,
    onClickMention,
    onOpenCalendar,
  ]);

  const handleSelectUniversalDoc = (docId: string) => {
    setSelectedUniversalDocId(docId);
    setActiveMatchIdx(0);
    setSearchScrollSeq((n) => n + 1);
    const matchDoc = universalSearchState?.results.find((r) => r.doc.id === docId)?.doc;
    if (!matchDoc) return;
    if (matchDoc.category === 'planning') {
      const entityType: 'release' | 'project' | 'task' =
        matchDoc.source === 'release'
          ? 'release'
          : matchDoc.source === 'project'
          ? 'project'
          : 'task';
      onSelectPlanningEntity?.({ type: entityType, id: matchDoc.entityId });
      if (isPlanningOnlyInHierarchy && renderGanttTimeline) {
        setDetailPaneMode('timeline');
      } else {
        setDetailPaneMode('note');
      }
    } else {
      setDetailPaneMode('note');
    }
    if (matchDoc.linkedNoteId) {
      onSelectNote(matchDoc.linkedNoteId);
    } else if (matchDoc.category === 'planning' && onCreateLinkedNoteForEntity) {
      const created = onCreateLinkedNoteForEntity(matchDoc);
      onSelectNote(created.id);
    }
  };

  const isCurrentSelectionPlanning = Boolean(
    activeNote?.linkedEntity || activeUniversalResult?.doc.category === 'planning'
  );
  const isPlanningCategoryEnabled = enabledCategories.includes('planning');
  const isUnifiedPlanningWorkspace = Boolean(
    renderFullGanttWorkspace &&
      isPlanningOnlyInHierarchy &&
      detailPaneMode === 'timeline'
  );
  const showEmbeddedTimeline = Boolean(
    !isUnifiedPlanningWorkspace &&
      isPlanningCategoryEnabled &&
      renderGanttTimeline &&
      detailPaneMode === 'timeline' &&
      (isPlanningOnlyInHierarchy || isCurrentSelectionPlanning)
  );

  // Bidirectional vertical scroll + exact Y-alignment between Notes hierarchy sidebar and embedded Gantt timeline
  useEffect(() => {
    if (!showEmbeddedTimeline) {
      setSyncedLeftTopSpacerPx(0);
      setSyncedRightTopOffsetPx(0);
      return;
    }

    let rafId = 0;
    let cleanupListeners: (() => void) | null = null;
    let ro: ResizeObserver | null = null;

    const attach = () => {
      const leftEl = notesHierarchyScrollRef.current;
      const rightEl = embeddedGanttScrollRef.current;
      if (!leftEl || !rightEl) return;

      const recomputeOffset = () => {
        const leftRect = leftEl.getBoundingClientRect();
        const rightRect = rightEl.getBoundingClientRect();
        const calHeader = rightEl.querySelector<HTMLElement>(
          '[data-testid="timeline-calendar-header"]'
        );
        const calHeaderHeight = calHeader ? calHeader.getBoundingClientRect().height : 60;
        const rightPaneEl = rightEl.closest<HTMLElement>('[data-testid="notes-embedded-gantt-pane"]');
        const currentRightPad = rightPaneEl
          ? parseFloat(window.getComputedStyle(rightPaneEl).paddingTop) || 0
          : 0;
        const rawRightRowsTop = rightRect.top - currentRightPad + calHeaderHeight;
        const delta = Math.round(rawRightRowsTop - leftRect.top);
        if (delta > 0) {
          setSyncedLeftTopSpacerPx(delta);
          setSyncedRightTopOffsetPx(0);
        } else if (delta < 0) {
          setSyncedLeftTopSpacerPx(0);
          setSyncedRightTopOffsetPx(-delta);
        } else {
          setSyncedLeftTopSpacerPx(0);
          setSyncedRightTopOffsetPx(0);
        }
      };

      recomputeOffset();

      let syncingFrom: 'left' | 'right' | null = null;
      let clearSyncRaf = 0;

      const onLeftScroll = () => {
        if (syncingFrom === 'right') return;
        syncingFrom = 'left';
        if (Math.abs(rightEl.scrollTop - leftEl.scrollTop) > 0.5) {
          rightEl.scrollTop = leftEl.scrollTop;
        }
        if (clearSyncRaf) window.cancelAnimationFrame(clearSyncRaf);
        clearSyncRaf = window.requestAnimationFrame(() => {
          syncingFrom = null;
        });
      };

      const onRightScroll = () => {
        if (syncingFrom === 'left') return;
        syncingFrom = 'right';
        if (Math.abs(leftEl.scrollTop - rightEl.scrollTop) > 0.5) {
          leftEl.scrollTop = rightEl.scrollTop;
        }
        if (clearSyncRaf) window.cancelAnimationFrame(clearSyncRaf);
        clearSyncRaf = window.requestAnimationFrame(() => {
          syncingFrom = null;
        });
      };

      leftEl.addEventListener('scroll', onLeftScroll, { passive: true });
      rightEl.addEventListener('scroll', onRightScroll, { passive: true });
      window.addEventListener('resize', recomputeOffset);

      if (typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(recomputeOffset);
        ro.observe(leftEl);
        ro.observe(rightEl);
      }

      // Align initial scroll position immediately (respecting restored scroll)
      const savedSyncTop =
        lastScrollSnapshotRef.current.hierarchyScrollTop ||
        lastScrollSnapshotRef.current.embeddedTimelineScrollTop;
      if (savedSyncTop > 0 && leftEl.scrollTop === 0) {
        leftEl.scrollTop = savedSyncTop;
      }
      rightEl.scrollTop = leftEl.scrollTop;

      cleanupListeners = () => {
        leftEl.removeEventListener('scroll', onLeftScroll);
        rightEl.removeEventListener('scroll', onRightScroll);
        window.removeEventListener('resize', recomputeOffset);
        if (clearSyncRaf) window.cancelAnimationFrame(clearSyncRaf);
        ro?.disconnect();
      };
    };

    rafId = window.requestAnimationFrame(attach);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      cleanupListeners?.();
    };
  }, [showEmbeddedTimeline, sidebarWidth, hierarchySize, searchQuery, structuredFilters]);

  const showSearchBanner = Boolean(
    universalSearchState &&
      (searchQuery.trim().length > 0 ||
        universalSearchActive ||
        activeUniversalResult?.doc.source === 'calendar')
  );

  const showSharedTopModeStrip = Boolean(
    !freeNotesOnly &&
      (planHierarchy || universalSearchState || renderFullGanttWorkspace || renderGanttTimeline)
  );
  const canToggleTimelinePane = Boolean(
    isPlanningCategoryEnabled &&
      (renderFullGanttWorkspace || (renderGanttTimeline && isCurrentSelectionPlanning))
  );
  const isTimelinePaneActive = isUnifiedPlanningWorkspace || showEmbeddedTimeline;

  return (
    <div
      data-testid="free-notes-page"
      className="flex flex-col h-full w-full overflow-hidden bg-[#F7F7F5] dark:bg-[#191919] text-[#191918] dark:text-[#ECECE9]"
    >
      {/* Persistent Fixed Top Mode Strip — identical button positions across ALL Notas & Planificación modes */}
      {showSharedTopModeStrip && (
        <div
          data-testid="notes-unified-planning-header"
          className="shrink-0 h-9 px-3 bg-[#F4F4F1] dark:bg-[#1E1E1D] border-b border-[#E2E2DC] dark:border-zinc-800 flex items-center justify-between gap-2 text-xs overflow-hidden"
        >
          <div className="flex items-center gap-2 min-w-0 flex-nowrap overflow-x-auto no-scrollbar">
            {/* Jerarquía | Lista */}
            <div
              data-testid="notes-org-mode-toggle"
              className="inline-flex items-center p-0.5 rounded-[5px] bg-black/[0.045] dark:bg-[#262625] border border-black/[0.06] dark:border-white/[0.06] text-[11px] shrink-0"
            >
              <button
                type="button"
                data-testid="notes-org-mode-hierarchy"
                aria-pressed={organizationMode === 'hierarchy'}
                onClick={() => setOrganizationMode('hierarchy')}
                className={`px-2 py-0.5 rounded-[4px] transition cursor-pointer whitespace-nowrap ${
                  organizationMode === 'hierarchy'
                    ? 'bg-white dark:bg-[#343432] text-[#191918] dark:text-[#F2F2EF] font-semibold shadow-2xs'
                    : 'text-[#6B6B66] dark:text-[#989792] hover:text-[#191918] dark:hover:text-[#ECECE9]'
                }`}
              >
                Jerarquía
              </button>
              <button
                type="button"
                data-testid="notes-org-mode-list"
                aria-pressed={organizationMode === 'list'}
                onClick={() => setOrganizationMode('list')}
                className={`px-2 py-0.5 rounded-[4px] transition cursor-pointer whitespace-nowrap ${
                  organizationMode === 'list'
                    ? 'bg-white dark:bg-[#343432] text-[#191918] dark:text-[#F2F2EF] font-semibold shadow-2xs'
                    : 'text-[#6B6B66] dark:text-[#989792] hover:text-[#191918] dark:hover:text-[#ECECE9]'
                }`}
              >
                Lista
              </button>
            </div>

            {/* Category Toggle Pills (Todos + Planif. / Notas / Calend.) */}
            {universalSearchState && (
              <div
                data-testid="universal-search-category-pills"
                className="inline-flex items-center gap-1 shrink-0"
              >
                {(
                  [
                    { id: 'all', label: 'Todos' },
                    { id: 'planning', label: 'Planif.' },
                    { id: 'notes', label: 'Notas' },
                    { id: 'calendar', label: 'Calend.' },
                  ] as Array<{ id: UniversalSearchCategory; label: string }>
                ).map((cat) => {
                  const activeSet = new Set<UniversalSearchSourceCategory>(enabledCategories);
                  const allEnabled = ALL_UNIVERSAL_SEARCH_CATEGORIES.every((c) => activeSet.has(c));
                  const active = cat.id === 'all' ? allEnabled : activeSet.has(cat.id);
                  const count = universalSearchState.countsByCategory[cat.id];
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      aria-pressed={active}
                      data-testid={`universal-search-cat-${cat.id}`}
                      onClick={() => handleToggleUniversalCategory(cat.id)}
                      className={`px-2 py-0.5 rounded-[5px] text-[10.5px] font-medium inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#191918] dark:bg-[#ECECE9] text-white dark:text-[#191918] font-semibold'
                          : 'bg-black/[0.045] dark:bg-white/[0.05] text-[#55544E] dark:text-[#A5A4A0] hover:bg-black/[0.08] dark:hover:bg-white/[0.09]'
                      }`}
                    >
                      <span>{cat.label}</span>
                      <span className="font-mono text-[9.5px] opacity-75">{count}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Fixed Right-Edge Display Controls (Plan/Compacto · S/M/L) + Cronograma | Nota toggle */}
          <div className="flex items-center gap-1.5 shrink-0">
            {!isUnifiedPlanningWorkspace &&
              organizationMode === 'hierarchy' &&
              Boolean(planHierarchy) &&
              onChangeHierarchyStyle &&
              onChangeHierarchySize && (
                <>
                  <div
                    className="inline-flex items-center rounded-[5px] border border-[#E2E2DC] dark:border-zinc-700 bg-white/80 dark:bg-zinc-900 p-0.5 text-[10px] font-mono shrink-0"
                    title="Estilo visual de la jerarquía"
                  >
                    <button
                      type="button"
                      data-testid="notes-hierarchy-style-plan"
                      onClick={() => onChangeHierarchyStyle('plan')}
                      className={`px-1.5 py-0.5 rounded-[3px] transition cursor-pointer ${
                        (hierarchyStyle ?? 'plan') === 'plan'
                          ? 'bg-[#0C0C09] text-white dark:bg-zinc-100 dark:text-[#0C0C09] font-bold'
                          : 'text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-100'
                      }`}
                    >
                      Plan
                    </button>
                    <button
                      type="button"
                      data-testid="notes-hierarchy-style-compact"
                      onClick={() => onChangeHierarchyStyle('compact')}
                      className={`px-1.5 py-0.5 rounded-[3px] transition cursor-pointer ${
                        hierarchyStyle === 'compact'
                          ? 'bg-[#0C0C09] text-white dark:bg-zinc-100 dark:text-[#0C0C09] font-bold'
                          : 'text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-100'
                      }`}
                    >
                      Compacto
                    </button>
                  </div>
                  <div
                    className="inline-flex items-center rounded-[5px] border border-[#E2E2DC] dark:border-zinc-700 bg-white/80 dark:bg-zinc-900 p-0.5 text-[10px] font-mono shrink-0"
                    title="Tamaño de los elementos en la jerarquía"
                  >
                    {(['sm', 'md', 'lg'] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        data-testid={`notes-hierarchy-size-${sz}`}
                        onClick={() => onChangeHierarchySize(sz)}
                        className={`px-1.5 py-0.5 rounded-[3px] uppercase transition cursor-pointer ${
                          (hierarchySize ?? 'md') === sz
                            ? 'bg-indigo-600 text-white font-bold'
                            : 'text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-100'
                        }`}
                      >
                        {sz === 'sm' ? 'S' : sz === 'md' ? 'M' : 'L'}
                      </button>
                    ))}
                  </div>
                </>
              )}
            {(renderGanttTimeline || renderFullGanttWorkspace) && (
              <div
                data-testid="notes-detail-mode-toggle"
                className="inline-flex items-center p-0.5 rounded-[6px] bg-black/[0.045] dark:bg-[#262625] border border-black/[0.05] dark:border-white/[0.06] text-[11px] shrink-0"
              >
                <button
                  type="button"
                  data-testid="notes-detail-mode-timeline"
                  aria-pressed={isTimelinePaneActive}
                  disabled={!canToggleTimelinePane}
                  onClick={() => setDetailPaneMode('timeline')}
                  title={
                    canToggleTimelinePane
                      ? 'Mostrar cronograma Gantt'
                      : 'Selecciona un elemento de planificación para ver su cronograma'
                  }
                  className={`px-2 py-0.5 rounded-[4px] transition whitespace-nowrap ${
                    !canToggleTimelinePane
                      ? 'text-[#A1A19A] dark:text-zinc-600 cursor-not-allowed'
                      : isTimelinePaneActive
                      ? 'bg-white dark:bg-[#343432] text-[#191918] dark:text-[#F2F2EF] font-semibold shadow-2xs cursor-pointer'
                      : 'text-[#6B6B66] dark:text-[#989792] hover:text-[#191918] dark:hover:text-[#ECECE9] cursor-pointer'
                  }`}
                >
                  Cronograma
                </button>
                <button
                  type="button"
                  data-testid="notes-detail-mode-note"
                  aria-pressed={!isTimelinePaneActive}
                  onClick={() => setDetailPaneMode('note')}
                  className={`px-2 py-0.5 rounded-[4px] transition cursor-pointer whitespace-nowrap ${
                    !isTimelinePaneActive
                      ? 'bg-white dark:bg-[#343432] text-[#191918] dark:text-[#F2F2EF] font-semibold shadow-2xs'
                      : 'text-[#6B6B66] dark:text-[#989792] hover:text-[#191918] dark:hover:text-[#ECECE9]'
                  }`}
                >
                  Nota
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="flex-1 min-h-0 flex w-full overflow-hidden">
      {isUnifiedPlanningWorkspace && renderFullGanttWorkspace ? (
        <>
          {/* 100% Unified GanttWorkspace (identical left WBS table, context menu, left checkboxes, multi-select, zoom, scroll & RightSidePanel) */}
          <div
            data-testid="notes-embedded-gantt-pane"
            data-unified-planning="true"
            className="flex-1 min-h-0 flex flex-col overflow-hidden"
          >
            {renderFullGanttWorkspace()}
          </div>
        </>
      ) : (
      <>
      {/* Single Unified Left Sidebar: 2 clear modes (Jerarquía | Lista) + persistent Boolean Search */}
      {!focusMode && !sidebarCollapsed && (
        <NotionNotesSidebar
          hideTopModeControls={freeNotesOnly || showSharedTopModeStrip}
          showPlanningNotesToggle={freeNotesOnly && Boolean(planHierarchy)}
          isPlanningNotesIncluded={enabledCategories.includes('planning')}
          onTogglePlanningNotes={() =>
            setEnabledCategories((prev) =>
              prev.includes('planning') ? ['notes'] : ['notes', 'planning']
            )
          }
          notes={notes}
          filteredNotes={filteredNotes}
          activeNote={activeNote}
          searchQuery={searchQuery}
          onChangeSearchQuery={setSearchQuery}
          selectedFolder={selectedFolder}
          onChangeSelectedFolder={setSelectedFolder}
          foldersList={foldersList}
          onSelectNote={(id) => {
            setSelectedUniversalDocId(null);
            if (searchQuery.trim().length > 0) {
              setActiveMatchIdx(0);
              setSearchScrollSeq((n) => n + 1);
            }
            const clickedNote = notes.find((n) => n.id === id);
            if (clickedNote?.linkedEntity) {
              onSelectPlanningEntity?.({
                type: clickedNote.linkedEntity.entityType,
                id: clickedNote.linkedEntity.entityId,
              });
              if (isPlanningOnlyInHierarchy && renderGanttTimeline) {
                setDetailPaneMode('timeline');
              } else {
                setDetailPaneMode('note');
              }
            } else {
              setDetailPaneMode('note');
            }
            onSelectNote(id);
          }}
          onCreateNote={onCreateNote}
          onCreateSubpage={handleCreateSubpage}
          onReparentNote={(noteId, nextParentId) =>
            onUpdateNote(noteId, { parentId: nextParentId })
          }
          onTogglePinNote={onTogglePinNote}
          onDuplicateNote={onDuplicateNote}
          onDeleteNote={handleSoftDelete}
          onCollapseSidebar={() => setSidebarCollapsed(true)}
          onBackToGantt={onBackToGantt}
          planHierarchy={planHierarchy}
          hierarchyActions={hierarchyActions}
          hierarchyDisplay={hierarchyDisplay}
          hierarchyStyle={hierarchyStyle}
          onChangeHierarchyStyle={onChangeHierarchyStyle}
          hierarchySize={hierarchySize}
          onChangeHierarchySize={onChangeHierarchySize}
          noteTemplates={noteTemplates}
          organizationMode={organizationMode}
          onChangeOrganizationMode={(nextMode) => {
            setOrganizationMode(nextMode);
          }}
          width={sidebarWidth}
          onChangeWidth={setSidebarWidth}
          searchInputRef={searchInputRef}
          structuredFilters={structuredFilters}
          onChangeStructuredFilters={onChangeStructuredFilters}
          isSyncedWithTimeline={showEmbeddedTimeline}
          hierarchyScrollRef={notesHierarchyScrollRef}
          listScrollRef={notesListScrollRef}
          syncedTopSpacerPx={syncedLeftTopSpacerPx}
          universalSearch={
            universalSearchState
              ? {
                  parsed: universalSearchState.parsed,
                  category: universalCategory,
                  enabledCategories,
                  onChangeCategory: handleToggleUniversalCategory,
                  onToggleCategory: handleToggleUniversalCategory,
                  countsByCategory: universalSearchState.countsByCategory,
                  results: universalSearchState.results,
                  totalOccurrences: universalSearchState.totalOccurrences,
                  selectedDocId: activeUniversalResult?.doc.id ?? null,
                  onSelectResult: handleSelectUniversalDoc,
                  onCreateNoteFromQuery: (title) => {
                    const created = onCreateNote(undefined, { title });
                    onSelectNote(created.id);
                    setSearchQuery('');
                    onCloseUniversalSearch?.(false);
                  },
                }
              : null
          }
        />
      )}

      {/* Unified Live Editable Writing Canvas (always editable, even during Universal Search) */}
      <section className="flex-1 min-w-0 h-full flex flex-col bg-white dark:bg-[#191919]">
        {/* Top Note Utility Bar */}
        <div className="shrink-0 h-11 px-4 border-b border-[#EAEAE5] dark:border-white/[0.06] flex items-center justify-between gap-3 text-xs overflow-hidden">
          <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
            {(sidebarCollapsed || focusMode) && (
              <button
                type="button"
                data-testid="notes-sidebar-open-btn"
                onClick={() => {
                  setFocusMode(false);
                  setSidebarCollapsed(false);
                }}
                className="w-7 h-7 rounded-[6px] flex items-center justify-center text-[#787774] dark:text-[#8E8E8B] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] hover:text-[#191918] dark:hover:text-[#F0F0ED] transition cursor-pointer"
                title="Mostrar barra lateral (⌘\)"
              >
                <PanelLeft className="w-[17px] h-[17px]" />
              </button>
            )}

            <button
              type="button"
              data-testid="notes-focus-mode-btn"
              onClick={() => setFocusMode((f) => !f)}
              className={`shrink-0 whitespace-nowrap flex items-center gap-1.5 px-2 py-1 rounded-[4px] border transition cursor-pointer ${
                focusMode
                  ? 'bg-indigo-600 border-indigo-600 text-white'
                  : 'border-[#E2E2DC] dark:border-zinc-800 text-[#0C0C09] dark:text-zinc-200 hover:bg-[#F4F4F1] dark:hover:bg-zinc-900'
              }`}
              title={focusMode ? 'Salir de Modo Foco' : 'Modo Foco (ocultar barra lateral)'}
            >
              {focusMode ? (
                <>
                  <Minimize2 className="w-3 h-3 shrink-0" />
                  <span className="hidden sm:inline">Salir Modo Foco</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Modo Foco</span>
                </>
              )}
            </button>

            {activeNote && (
              <>
                <div className="hidden sm:flex items-center gap-1 shrink-0 text-[#6B6B66] dark:text-zinc-400">
                  <Folder className="w-3.5 h-3.5 shrink-0" />
                  <select
                    aria-label="Carpeta de la nota"
                    value={activeNote.folder}
                    onChange={(e) => onUpdateNote(activeNote.id, { folder: e.target.value })}
                    className="bg-transparent font-medium text-[#0C0C09] dark:text-zinc-200 focus:outline-none cursor-pointer max-w-[130px] truncate"
                  >
                    {foldersList.map((f) => (
                      <option key={f} value={f} className="bg-white dark:bg-zinc-900">
                        {f}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Tags (manual + auto-detected inline #tags) */}
                <div className="hidden md:flex items-center gap-1 min-w-0 flex-1 overflow-x-auto no-scrollbar flex-nowrap">
                  {activeNote.tags.map((tag) => {
                    const isActiveTagFilter = searchQuery.trim().toLowerCase() === `#${tag.toLowerCase()}`;
                    return (
                      <span
                        key={tag}
                        className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] text-[10px] font-mono transition ${
                          isActiveTagFilter
                            ? 'bg-violet-600 text-white'
                            : 'bg-[#F4F4F1] dark:bg-zinc-800 text-[#555550] dark:text-zinc-300'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSidebarCollapsed(false);
                            setSearchQuery((prev) =>
                              prev.trim().toLowerCase() === `#${tag.toLowerCase()}` ? '' : `#${tag}`
                            );
                          }}
                          className="hover:underline cursor-pointer"
                          title={`Filtrar notas por #${tag}`}
                        >
                          #{tag}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateNote(activeNote.id, {
                              tags: activeNote.tags.filter((t) => t !== tag),
                            })
                          }
                          className="hover:text-rose-500 cursor-pointer"
                          aria-label={`Quitar etiqueta ${tag}`}
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      </span>
                    );
                  })}
                  {inlineBodyTags.map((tag) => {
                    const isActiveTagFilter = searchQuery.trim().toLowerCase() === `#${tag.toLowerCase()}`;
                    return (
                      <button
                        key={`inline-${tag}`}
                        type="button"
                        data-testid="note-inline-tag-chip"
                        data-note-inline-tag={tag}
                        onClick={() => {
                          setSidebarCollapsed(false);
                          setSearchQuery((prev) =>
                            prev.trim().toLowerCase() === `#${tag.toLowerCase()}` ? '' : `#${tag}`
                          );
                        }}
                        title={`Etiqueta detectada en el texto · Clic para filtrar notas por #${tag}`}
                        className={`shrink-0 whitespace-nowrap inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[3px] border text-[10px] font-mono font-semibold cursor-pointer transition ${
                          isActiveTagFilter
                            ? 'bg-violet-600 border-violet-600 text-white'
                            : 'bg-violet-50 dark:bg-violet-950/50 border-violet-300/80 dark:border-violet-700/80 text-violet-800 dark:text-violet-200 hover:bg-violet-100 dark:hover:bg-violet-900/60'
                        }`}
                      >
                        #{tag}
                      </button>
                    );
                  })}
                  {addingTag ? (
                    <input
                      type="text"
                      value={tagDraft}
                      onChange={(e) => setTagDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddTag();
                        } else if (e.key === 'Escape') {
                          setAddingTag(false);
                          setTagDraft('');
                        }
                      }}
                      onBlur={handleAddTag}
                      placeholder="etiqueta"
                      autoFocus
                      className="w-20 px-1.5 py-0.5 text-[10px] font-mono rounded-[3px] border border-indigo-400 bg-white dark:bg-zinc-900 focus:outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAddingTag(true)}
                      className="shrink-0 whitespace-nowrap inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[3px] text-[10px] text-[#8A8A84] hover:text-[#0C0C09] dark:hover:text-zinc-200 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      <Tag className="w-2.5 h-2.5 shrink-0" /> + tag
                    </button>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Right Actions */}
          {activeNote && (
            <div className="flex items-center gap-1.5 shrink-0">
              {copyToast ? (
                <span className="shrink-0 whitespace-nowrap px-2 py-0.5 rounded-[4px] bg-emerald-600 text-white text-[11px] font-semibold flex items-center gap-1 animate-fade-in">
                  <Check className="w-3 h-3 shrink-0" /> {copyToast}
                </span>
              ) : (
                <span className="hidden lg:inline-flex shrink-0 whitespace-nowrap items-center gap-1 text-[11px] font-mono text-[#8A8A84] dark:text-zinc-500 mr-1">
                  <Check className="w-3 h-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  Guardado · {stats.words} pal.
                </span>
              )}

              {/* Page Width Selector Popover */}
              <div ref={widthMenuRef} className="relative">
                <button
                  type="button"
                  data-testid="notes-page-width-btn"
                  onClick={() => setWidthMenuOpen((o) => !o)}
                  aria-expanded={widthMenuOpen}
                  className={`flex items-center gap-1 px-2 py-1 rounded-[4px] border transition font-medium cursor-pointer ${
                    widthMenuOpen || isFullPageWidth
                      ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-400 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                      : 'border-[#D8D8D2] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 text-[#0C0C09] dark:text-zinc-200'
                  }`}
                  title="Configurar ancho de la página editable (hasta el borde máximo)"
                >
                  {isFullPageWidth ? (
                    <StretchHorizontal className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  ) : (
                    <MoveHorizontal className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  )}
                  <span className="hidden sm:inline font-mono text-[11px]">
                    {isFullPageWidth ? 'Borde máx.' : `${resolvedPageWidthPx}px`}
                  </span>
                </button>

                {widthMenuOpen && (
                  <div
                    data-testid="notes-page-width-popover"
                    className="absolute right-0 top-full mt-1.5 z-40 w-72 p-3 rounded-[8px] border border-[#D8D8D2] dark:border-zinc-700 bg-white dark:bg-[#222221] shadow-2xl space-y-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#0C0C09] dark:text-zinc-100">
                        Ancho de página
                      </span>
                      {pageWidthConfig.mode !== 'standard' && (
                        <button
                          type="button"
                          onClick={() =>
                            setPageWidthConfig({
                              mode: 'standard',
                              customWidthPx: FREE_NOTE_PAGE_WIDTH_DEFAULT_PX,
                            })
                          }
                          className="inline-flex items-center gap-1 text-[10px] font-medium text-[#6B6B66] dark:text-zinc-400 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                          title="Restablecer al ancho estándar (820 px)"
                        >
                          <RotateCcw className="w-3 h-3" /> Restablecer
                        </button>
                      )}
                    </div>

                    {/* 1-click Full edge-to-edge button */}
                    <button
                      type="button"
                      data-testid="notes-width-full-switch"
                      onClick={toggleFullPageWidth}
                      className={`w-full flex items-center justify-between px-2.5 py-2 rounded-[6px] border transition cursor-pointer ${
                        isFullPageWidth
                          ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                          : 'border-[#E2E2DC] dark:border-zinc-700 bg-[#F9F9F7] dark:bg-zinc-900 text-[#0C0C09] dark:text-zinc-200 hover:border-indigo-400'
                      }`}
                    >
                      <span className="flex items-center gap-2 font-semibold">
                        <StretchHorizontal className="w-3.5 h-3.5" />
                        <span>Hasta el borde máximo (100%)</span>
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                          isFullPageWidth
                            ? 'bg-white/20 text-white'
                            : 'bg-[#EAEAE5] dark:bg-zinc-800 text-[#6B6B66] dark:text-zinc-400'
                        }`}
                      >
                        {isFullPageWidth ? 'ON' : 'OFF'}
                      </span>
                    </button>

                    {/* 2x2 Presets Grid */}
                    <div className="grid grid-cols-2 gap-1.5">
                      {FREE_NOTE_PAGE_WIDTH_PRESETS.map((preset) => {
                        const isActive = pageWidthConfig.mode === preset.mode;
                        return (
                          <button
                            key={preset.mode}
                            type="button"
                            data-testid={`notes-width-preset-${preset.mode}`}
                            onClick={() => {
                              if (preset.mode === 'full') {
                                setPageWidthConfig((prev) => ({
                                  mode: 'full',
                                  customWidthPx:
                                    resolveFreeNotePageWidthPx(prev) ??
                                    prev.customWidthPx ??
                                    FREE_NOTE_PAGE_WIDTH_DEFAULT_PX,
                                }));
                              } else {
                                setPageWidthConfig({
                                  mode: preset.mode,
                                  customWidthPx:
                                    preset.widthPx ?? FREE_NOTE_PAGE_WIDTH_DEFAULT_PX,
                                });
                              }
                            }}
                            className={`px-2.5 py-1.5 rounded-[5px] border text-left transition cursor-pointer ${
                              isActive
                                ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-500 text-indigo-800 dark:text-indigo-200'
                                : 'border-[#E2E2DC] dark:border-zinc-700 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 text-[#0C0C09] dark:text-zinc-200'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 font-semibold text-[11px]">
                              <span>{preset.label}</span>
                              <span className="font-mono text-[10px] opacity-75">
                                {preset.shortLabel}
                              </span>
                            </div>
                            <div className="text-[10px] text-[#6B6B66] dark:text-zinc-400 truncate">
                              {preset.description}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Fine-grained width slider */}
                    <div className="space-y-1.5 pt-1 border-t border-[#EAEAE5] dark:border-zinc-800">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#6B6B66] dark:text-zinc-400">Ajuste preciso</span>
                        <span
                          data-testid="notes-width-value-label"
                          className="font-mono font-semibold text-[#0C0C09] dark:text-zinc-100"
                        >
                          {isFullPageWidth ? '100% · Borde máximo' : `${resolvedPageWidthPx} px`}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const base = isFullPageWidth
                              ? sliderMaxPx - 40
                              : (resolvedPageWidthPx ?? FREE_NOTE_PAGE_WIDTH_DEFAULT_PX) - 40;
                            setPageWidthConfig({
                              mode: 'custom',
                              customWidthPx: clampFreeNotePageWidthPx(base),
                            });
                          }}
                          className="w-6 h-6 rounded-[4px] border border-[#D8D8D2] dark:border-zinc-700 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 flex items-center justify-center font-mono text-xs cursor-pointer"
                          title="Reducir ancho (-40 px)"
                          aria-label="Reducir ancho"
                        >
                          -
                        </button>
                        <input
                          type="range"
                          data-testid="notes-width-slider"
                          min={FREE_NOTE_PAGE_WIDTH_MIN_PX}
                          max={sliderMaxPx}
                          step={10}
                          value={sliderCurrentPx}
                          onChange={(e) => {
                            const nextVal = Number(e.target.value);
                            if (nextVal >= sliderMaxPx - 10) {
                              setPageWidthConfig({
                                mode: 'full',
                                customWidthPx: clampFreeNotePageWidthPx(sliderMaxPx),
                              });
                            } else {
                              setPageWidthConfig({
                                mode: 'custom',
                                customWidthPx: clampFreeNotePageWidthPx(nextVal),
                              });
                            }
                          }}
                          className="flex-1 accent-indigo-600 cursor-pointer"
                          aria-label="Deslizador de ancho de página"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const base =
                              (resolvedPageWidthPx ?? sliderMaxPx) + 40;
                            if (base >= sliderMaxPx) {
                              setPageWidthConfig({
                                mode: 'full',
                                customWidthPx: clampFreeNotePageWidthPx(sliderMaxPx),
                              });
                            } else {
                              setPageWidthConfig({
                                mode: 'custom',
                                customWidthPx: clampFreeNotePageWidthPx(base),
                              });
                            }
                          }}
                          className="w-6 h-6 rounded-[4px] border border-[#D8D8D2] dark:border-zinc-700 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 flex items-center justify-center font-mono text-xs cursor-pointer"
                          title="Ampliar ancho (+40 px)"
                          aria-label="Ampliar ancho"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    {/* Quick sidebar toggle so full width truly spans edge-to-edge on screen */}
                    <div className="pt-1.5 border-t border-[#EAEAE5] dark:border-zinc-800 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setFocusMode(false);
                          setSidebarCollapsed((prev) => !prev);
                        }}
                        className="flex-1 px-2 py-1.5 rounded-[5px] border border-[#E2E2DC] dark:border-zinc-700 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 text-[11px] font-medium text-[#0C0C09] dark:text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <PanelLeft className="w-3.5 h-3.5 text-[#6B6B66] dark:text-zinc-400" />
                        <span>
                          {focusMode || sidebarCollapsed
                            ? 'Mostrar barra lateral'
                            : 'Ocultar barra lateral (pantalla completa)'}
                        </span>
                      </button>
                    </div>

                    <p className="text-[10px] text-[#8A8A84] dark:text-zinc-500 leading-snug">
                      Arrastra los bordes laterales de la hoja o haz doble clic en ellos para
                      alternar 100%.
                    </p>
                  </div>
                )}
              </div>

              <button
                type="button"
                data-testid="notes-toggle-all-collapse-btn"
                onClick={() => {
                  const ed = editorRef.current;
                  if (!ed) return;
                  const layout = computeIndentCollapseLayout(ed.state.doc);
                  if (layout.parents.length === 0) return;
                  const nextCollapsed = !layout.parents.every((p) => p.collapsed);
                  ed.commands.setAllIndentCollapsed(nextCollapsed);
                  setAllIndentsCollapsed(nextCollapsed);
                }}
                className={`p-1.5 rounded-[4px] border transition cursor-pointer ${
                  allIndentsCollapsed
                    ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700 text-indigo-600 dark:text-indigo-400'
                    : 'border-[#D8D8D2] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 text-[#6B6B66] dark:text-zinc-300'
                }`}
                title={
                  allIndentsCollapsed
                    ? 'Expandir todos los bloques indentados'
                    : 'Colapsar todos los bloques indentados'
                }
                aria-label="Colapsar o expandir bloques indentados"
              >
                {allIndentsCollapsed ? (
                  <ChevronsUpDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronsDownUp className="w-3.5 h-3.5" />
                )}
              </button>

              <button
                type="button"
                data-testid="notes-copy-formatted-btn"
                onClick={handleCopyFormatted}
                className="flex items-center gap-1 px-2 py-1 rounded-[4px] border border-[#D8D8D2] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 font-medium cursor-pointer"
                title="Copiar nota manteniendo formato para Microsoft Teams, OneNote o Seguimiento"
              >
                <Copy className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span className="hidden sm:inline">Copiar formato</span>
              </button>

              <button
                type="button"
                data-testid="notes-export-md-btn"
                onClick={handleExportMarkdown}
                className="flex items-center gap-1 px-2 py-1 rounded-[4px] border border-[#D8D8D2] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 font-medium cursor-pointer"
                title="Exportar nota como archivo Markdown (.md)"
              >
                <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span className="hidden sm:inline">.md</span>
              </button>

              <button
                type="button"
                onClick={() => onTogglePinNote(activeNote.id)}
                className={`p-1.5 rounded-[4px] border transition cursor-pointer ${
                  activeNote.pinned
                    ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-700 text-indigo-600 dark:text-indigo-400'
                    : 'border-[#D8D8D2] dark:border-zinc-700 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 text-[#6B6B66]'
                }`}
                title={activeNote.pinned ? 'Desfijar nota' : 'Fijar arriba'}
              >
                <Pin className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => handleSoftDelete(activeNote)}
                className="p-1.5 rounded-[4px] border border-[#D8D8D2] dark:border-zinc-700 text-[#6B6B66] hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                title="Eliminar nota"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Embedded Gantt Timeline (reuses GanttWorkspace 100%) vs Live Note Editor */}
        {showEmbeddedTimeline && renderGanttTimeline ? (
          <div
            data-testid="notes-embedded-gantt-pane"
            style={
              syncedRightTopOffsetPx > 0
                ? { paddingTop: `${syncedRightTopOffsetPx}px` }
                : undefined
            }
            className="flex-1 min-h-0 flex flex-col overflow-hidden"
          >
            {renderGanttTimeline(embeddedGanttScrollRef)}
          </div>
        ) : (
        <>
        {/* Contextual Universal Search Occurrence Navigator + Metadata + Calendar Card */}
        {showSearchBanner && universalSearchState && (
          <SearchContextBanner
            result={activeUniversalResult}
            positiveTerms={activePositiveTerms}
            activeMatchIdx={activeMatchIdx}
            matchCount={renderedMatchCount}
            onChangeActiveMatchIdx={(nextIdx) => {
              setActiveMatchIdx(nextIdx);
              setSearchScrollSeq((n) => n + 1);
            }}
            onCreateLinkedNoteForDoc={
              onCreateLinkedNoteForEntity
                ? (doc) => {
                    const created = onCreateLinkedNoteForEntity(doc);
                    onSelectNote(created.id);
                  }
                : undefined
            }
            onNavigateToEntity={(doc) => {
              onCloseUniversalSearch?.(false);
              onClickMention({
                id: doc.entityId,
                entityType:
                  doc.source === 'release' ||
                  doc.source === 'project' ||
                  doc.source === 'milestone'
                    ? doc.source
                    : 'task',
                label: doc.title,
              });
            }}
            onOpenCalendar={
              onOpenCalendar
                ? () => {
                    onCloseUniversalSearch?.(false);
                    onOpenCalendar();
                  }
                : undefined
            }
          />
        )}

        {/* Scrollable Document Area */}
        <div
          ref={scrollAreaRef}
          data-testid="notes-editor-scroll-container"
          className="relative flex-1 overflow-y-auto overflow-x-hidden"
        >
          {isResizingPage && (
            <div
              data-testid="notes-page-resize-hud"
              className="sticky top-2 z-30 mx-auto w-fit px-2.5 py-1 rounded-full bg-[#0C0C09]/90 dark:bg-zinc-100/95 text-white dark:text-[#0C0C09] text-[11px] font-mono font-semibold shadow-lg pointer-events-none"
            >
              {isFullPageWidth
                ? 'Ancho: 100% (Borde máximo)'
                : `Ancho: ${resolvedPageWidthPx} px`}
            </div>
          )}

          {storageError && (
            <div
              style={
                isFullPageWidth
                  ? { maxWidth: '100%' }
                  : { maxWidth: `${resolvedPageWidthPx}px` }
              }
              className={`mt-4 py-2 rounded-[6px] bg-amber-50 dark:bg-amber-950/40 border border-amber-400 text-amber-900 dark:text-amber-200 text-xs flex items-center gap-2 ${
                isFullPageWidth ? 'w-full max-w-none px-4' : 'mx-auto w-full px-4'
              }`}
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{storageError}</span>
            </div>
          )}

          {!activeNote ? (
            <div className="mx-auto max-w-[760px] px-8 py-16 text-center space-y-6">
              <div className="space-y-2">
                <h2 className="font-display text-2xl font-bold">No tienes notas todavía</h2>
                <p className="text-sm text-[#6B6B66] dark:text-zinc-400">
                  Crea una nota en blanco o arranca directamente desde una plantilla rápida.
                </p>
              </div>
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => onCreateNote()}
                  className="flex items-center gap-2 px-4 py-2 rounded-[5px] bg-[#0C0C09] dark:bg-zinc-100 text-white dark:text-[#0C0C09] font-semibold text-xs hover:bg-[#312C85] cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> Nueva nota en blanco
                </button>
              </div>
              {showQuickNoteTemplates && noteTemplates.length > 0 && (
                <div
                  data-testid="notes-empty-templates"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left pt-2"
                >
                  {noteTemplates.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      data-testid={`note-template-btn-${tpl.id}`}
                      onClick={() => onCreateNote(tpl)}
                      className="p-3.5 rounded-[6px] border border-[#E2E2DC] dark:border-zinc-800 bg-[#F9F9F7] dark:bg-zinc-900/60 hover:border-indigo-500 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20 transition cursor-pointer"
                    >
                      <div className="flex items-center gap-2 font-semibold text-xs">
                        <span>{tpl.icon}</span>
                        <span>{tpl.name}</span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#6B6B66] dark:text-zinc-400">
                        {tpl.description}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div
              data-testid="notes-editable-page"
              data-page-width-mode={pageWidthConfig.mode}
              data-page-width-px={isFullPageWidth ? 'full' : String(resolvedPageWidthPx)}
              style={
                isFullPageWidth
                  ? { maxWidth: '100%' }
                  : { maxWidth: `${resolvedPageWidthPx}px` }
              }
              className={`relative w-full py-8 ${
                isFullPageWidth
                  ? 'max-w-none px-2 sm:px-3'
                  : `mx-auto px-6 sm:px-10 ${isResizingPage ? '' : 'transition-[max-width] duration-150'}`
              }`}
            >
              {/* Left & Right Interactive Edge Resize Handles */}
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Redimensionar ancho desde el borde izquierdo"
                data-testid="notes-page-resize-handle-left"
                onPointerDown={(e) => handlePageResizePointerDown('left', e)}
                onDoubleClick={toggleFullPageWidth}
                title="Arrastra para ajustar el ancho · Doble clic para alternar borde máximo (100%)"
                className="hidden sm:flex absolute inset-y-4 left-0 w-3 z-20 cursor-col-resize items-center justify-center group select-none"
              >
                <div
                  className={`w-[3px] h-14 rounded-full transition-all ${
                    isResizingPage
                      ? 'bg-indigo-500 h-28 opacity-100'
                      : 'bg-[#D8D8D2]/80 dark:bg-zinc-700/80 opacity-0 group-hover:opacity-100 group-hover:bg-indigo-500 group-hover:h-24'
                  }`}
                />
              </div>
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Redimensionar ancho desde el borde derecho"
                data-testid="notes-page-resize-handle-right"
                onPointerDown={(e) => handlePageResizePointerDown('right', e)}
                onDoubleClick={toggleFullPageWidth}
                title="Arrastra para ajustar el ancho · Doble clic para alternar borde máximo (100%)"
                className="hidden sm:flex absolute inset-y-4 right-0 w-3 z-20 cursor-col-resize items-center justify-center group select-none"
              >
                <div
                  className={`w-[3px] h-14 rounded-full transition-all ${
                    isResizingPage
                      ? 'bg-indigo-500 h-28 opacity-100'
                      : 'bg-[#D8D8D2]/80 dark:bg-zinc-700/80 opacity-0 group-hover:opacity-100 group-hover:bg-indigo-500 group-hover:h-24'
                  }`}
                />
              </div>

              {/* Document Header: Emoji + Notion Borderless Title (clickable link when linked to Cronograma) */}
              <div className="pl-14 mb-5">
                <div className="flex items-start gap-3">
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setEmojiMenuOpen((o) => !o)}
                      className="w-11 h-11 rounded-[6px] hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 flex items-center justify-center text-3xl transition cursor-pointer shrink-0"
                      title="Cambiar icono"
                    >
                      {!activeNote.icon || activeNote.icon === '📄' ? (
                        <FileText className="w-7 h-7 text-[#8A8A84] dark:text-[#7D7C78]" />
                      ) : (
                        activeNote.icon
                      )}
                    </button>
                    {emojiMenuOpen && (
                      <div className="absolute left-0 top-full mt-1 z-30 w-52 p-2 rounded-[8px] border border-[#DFDFDA] dark:border-[#353533] bg-white dark:bg-[#252524] shadow-xl space-y-2">
                        <div className="grid grid-cols-6 gap-1">
                          {FREE_NOTE_EMOJI_OPTIONS.map((emoji) => (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => {
                                onUpdateNote(activeNote.id, { icon: emoji });
                                setEmojiMenuOpen(false);
                              }}
                              className="w-7 h-7 rounded-[4px] hover:bg-[#F4F4F1] dark:hover:bg-white/[0.08] flex items-center justify-center text-base cursor-pointer"
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateNote(activeNote.id, { icon: '📄' });
                            setEmojiMenuOpen(false);
                          }}
                          className="w-full py-1 px-2 rounded-[5px] text-[11px] text-[#6B6B66] dark:text-[#989792] hover:bg-[#F4F4F1] dark:hover:bg-white/[0.06] flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Icono de página estándar</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {activeNote.linkedEntity && !editingLinkedTitle ? (
                    <div className="flex-1 min-w-0 flex items-center gap-2 group py-1">
                      <button
                        type="button"
                        data-testid="note-linked-title-link"
                        onClick={() =>
                          onClickMention({
                            id: activeNote.linkedEntity!.entityId,
                            entityType:
                              activeNote.linkedEntity!.entityType === 'task'
                                ? 'task'
                                : activeNote.linkedEntity!.entityType,
                            label: activeNote.title,
                          })
                        }
                        title={`Ir a ${
                          activeNote.linkedEntity.entityType === 'release'
                            ? 'la Release'
                            : activeNote.linkedEntity.entityType === 'project'
                            ? 'el Proyecto'
                            : 'la Tarea'
                        } en el Cronograma`}
                        className="text-left font-display text-3xl font-bold tracking-tight text-[#0C0C09] dark:text-zinc-50 hover:text-indigo-600 dark:hover:text-indigo-400 hover:underline decoration-indigo-400/70 underline-offset-4 transition cursor-pointer inline-flex items-center gap-2 max-w-full"
                      >
                        <span className="truncate">{activeNote.title || 'Nota sin título'}</span>
                        <ArrowUpRight className="w-5 h-5 shrink-0 text-indigo-500 dark:text-indigo-400 opacity-70 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition" />
                      </button>
                      <button
                        type="button"
                        data-testid="note-title-edit-btn"
                        onClick={() => setEditingLinkedTitle(true)}
                        title="Renombrar título de la nota"
                        aria-label="Renombrar título"
                        className="p-1.5 rounded-[5px] text-[#8A8A84] hover:text-[#0C0C09] dark:hover:text-zinc-100 hover:bg-[#EFEFEA] dark:hover:bg-zinc-800 opacity-0 group-hover:opacity-100 focus:opacity-100 transition cursor-pointer shrink-0"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      data-testid="note-title-input"
                      autoFocus={editingLinkedTitle}
                      value={activeNote.title}
                      onChange={(e) => onUpdateNote(activeNote.id, { title: e.target.value })}
                      onBlur={() => {
                        if (editingLinkedTitle) setEditingLinkedTitle(false);
                        const unique = ensureUniqueNoteTitle(activeNote.title, notes, activeNote.id);
                        if (unique !== activeNote.title) {
                          onUpdateNote(activeNote.id, { title: unique });
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          if (editingLinkedTitle) setEditingLinkedTitle(false);
                          const unique = ensureUniqueNoteTitle(activeNote.title, notes, activeNote.id);
                          if (unique !== activeNote.title) {
                            onUpdateNote(activeNote.id, { title: unique });
                          }
                          editorRef.current?.commands.focus('start');
                        } else if (e.key === 'Escape' && editingLinkedTitle) {
                          setEditingLinkedTitle(false);
                        }
                      }}
                      placeholder="Nota sin título"
                      className="flex-1 bg-transparent font-display text-3xl font-bold tracking-tight text-[#0C0C09] dark:text-zinc-50 placeholder-[#C5C5BE] dark:placeholder-zinc-700 focus:outline-none py-1"
                    />
                  )}
                </div>

                {/* Quick 1-click templates on empty note body (configurable in Settings) */}
                {isEmptyNoteBody && showQuickNoteTemplates && noteTemplates.length > 0 && (
                  <div
                    data-testid="notes-empty-templates"
                    className="mt-4 mb-2 p-3 rounded-[6px] border border-dashed border-[#D8D8D2] dark:border-zinc-800 bg-[#F9F9F7]/80 dark:bg-zinc-900/40"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#6B6B66] dark:text-zinc-400 mb-2">
                      <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                      <span>Plantillas rápidas de 1 clic (desaparecen al empezar a escribir)</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {noteTemplates.map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          data-testid={`note-template-btn-${tpl.id}`}
                          onClick={() => handleApplyTemplate(tpl)}
                          className="p-2.5 rounded-[5px] border border-[#E2E2DC] dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-indigo-500 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/30 text-left transition cursor-pointer"
                        >
                          <div className="flex items-center gap-1.5 font-semibold text-xs text-[#0C0C09] dark:text-zinc-100">
                            <span>{tpl.icon}</span>
                            <span>{tpl.name}</span>
                          </div>
                          <p className="mt-0.5 text-[10px] text-[#6B6B66] dark:text-zinc-400">
                            {tpl.description}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Tiptap Notion-Lite Rich Text Editor (with live Universal Search match highlights) */}
              <NotionLiteEditor
                key={activeNote.id}
                contentHtml={activeNote.contentHtml}
                onChangeHtml={(nextHtml) =>
                  onUpdateNote(activeNote.id, { contentHtml: nextHtml })
                }
                mentionCandidates={mentionCandidates}
                liveEntityIds={liveEntityIds}
                onClickMention={onClickMention}
                editorRef={editorRef}
                searchHighlightTerms={activePositiveTerms}
                activeSearchMatchIdx={activeMatchIdx}
                searchScrollSeq={searchScrollSeq}
                onSearchMatchCountChange={setRenderedMatchCount}
                compactHeight={Boolean(activeNote.linkedEntity && planHierarchy)}
              />

              {/* Live descendant sub-element notes for linked Releases and Projects */}
              {activeNote.linkedEntity && planHierarchy && (
                <div className="pl-14 pr-7">
                  <SubElementNotesSection
                    entityType={activeNote.linkedEntity.entityType}
                    entityId={activeNote.linkedEntity.entityId}
                    notes={notes}
                    hierarchy={planHierarchy}
                    onOpenNote={onSelectNote}
                  />
                </div>
              )}
            </div>
          )}
        </div>
        </>
        )}
      </section>

      {/* Soft-delete Undo Toast */}
      </>
      )}
      </div>

      {pendingDeleteNote && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="notes-delete-confirm-modal"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-fade-in"
          onClick={() => setPendingDeleteNote(null)}
        >
          <div
            className="w-full max-w-sm rounded-[8px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xl p-5 text-[#0C0C09] dark:text-zinc-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-display font-bold text-sm">
                  ¿Eliminar nota?
                </h3>
                <p className="mt-1 text-xs text-[#6B6B66] dark:text-zinc-400">
                  Vas a eliminar{' '}
                  <strong className="text-[#0C0C09] dark:text-zinc-100">
                    «{pendingDeleteNote.title || 'Sin título'}»
                  </strong>
                  . Podrás deshacerlo con <span className="font-mono font-semibold">⌘Z / Ctrl+Z</span>.
                </p>
                {notes.some((n) => n.parentId === pendingDeleteNote.id) && (
                  <p className="mt-2 text-[11px] px-2.5 py-1.5 rounded-[4px] bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300">
                    Esta nota tiene subpáginas hijas que subirán un nivel en la jerarquía.
                  </p>
                )}
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-[#E2E2DC] dark:border-zinc-800 flex items-center justify-end gap-2">
              <button
                type="button"
                data-testid="notes-delete-cancel-btn"
                onClick={() => setPendingDeleteNote(null)}
                className="px-3 py-1.5 text-xs rounded-[4px] border border-[#D8D8D2] dark:border-zinc-700 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                data-testid="notes-delete-confirm-btn"
                onClick={confirmDeleteNote}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-[4px] bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
              >
                Eliminar nota
              </button>
            </div>
          </div>
        </div>
      )}

      {deletedUndoNote && (
        <div
          data-testid="notes-undo-delete-toast"
          className="fixed bottom-4 right-4 z-50 flex items-center gap-3 px-3.5 py-2.5 rounded-[6px] bg-[#0C0C09] dark:bg-zinc-100 text-white dark:text-[#0C0C09] shadow-2xl text-xs"
        >
          <span>
            Nota <strong>&ldquo;{deletedUndoNote.title || 'Sin título'}&rdquo;</strong> eliminada
          </span>
          <button
            type="button"
            onClick={() => {
              onRestoreNote(deletedUndoNote);
              setDeletedUndoNote(null);
            }}
            className="flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-indigo-500 text-white font-semibold hover:bg-indigo-600 cursor-pointer"
          >
            <Undo2 className="w-3 h-3" /> Deshacer
          </button>
          <button
            type="button"
            onClick={() => setDeletedUndoNote(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
