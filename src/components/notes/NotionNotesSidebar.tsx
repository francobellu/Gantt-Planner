import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Copy,
  CornerUpLeft,
  Ellipsis,
  FileText,
  Folder,
  Home,
  LayoutTemplate,
  PanelLeft,
  Pin,
  PinOff,
  Plus,
  SquarePen,
  Trash2,
  X,
} from 'lucide-react';
import type { FreeNote, FreeNoteTemplate } from '../../types/notes';
import {
  buildFreeNoteTree,
  FREE_NOTE_TEMPLATES,
  FreeNoteTreeNode,
  wouldCreateNoteCycle,
} from '../../utils/notesEngine';

type QuickTab = 'all' | 'pinned';

export interface NotionNotesSidebarProps {
  notes: FreeNote[];
  filteredNotes: FreeNote[];
  activeNote: FreeNote | null;
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  selectedFolder: string;
  onChangeSelectedFolder: (folder: string) => void;
  foldersList: string[];
  onSelectNote: (id: string) => void;
  onCreateNote: (
    template?: FreeNoteTemplate,
    options?: { parentId?: string | null; folder?: string }
  ) => FreeNote;
  onCreateSubpage: (parentId: string) => void;
  onReparentNote: (noteId: string, nextParentId: string | null) => void;
  onTogglePinNote: (id: string) => void;
  onDuplicateNote: (id: string) => void;
  onDeleteNote: (note: FreeNote) => void;
  onCollapseSidebar: () => void;
  onBackToGantt: () => void;
  width: number;
  onChangeWidth: (width: number) => void;
  searchInputRef: React.RefObject<HTMLInputElement>;
}

const MIN_SIDEBAR_WIDTH = 216;
const MAX_SIDEBAR_WIDTH = 380;

function renderPageIcon(icon?: string) {
  if (!icon || icon === '📄') {
    return (
      <FileText className="w-[15px] h-[15px] shrink-0 text-[#8A8A84] dark:text-[#7D7C78]" />
    );
  }
  return <span className="text-[14px] leading-none shrink-0">{icon}</span>;
}

export const NotionNotesSidebar: React.FC<NotionNotesSidebarProps> = ({
  notes,
  filteredNotes,
  activeNote,
  searchQuery,
  onChangeSearchQuery,
  selectedFolder,
  onChangeSelectedFolder,
  foldersList,
  onSelectNote,
  onCreateNote,
  onCreateSubpage,
  onReparentNote,
  onTogglePinNote,
  onDuplicateNote,
  onDeleteNote,
  onCollapseSidebar,
  onBackToGantt,
  width,
  onChangeWidth,
  searchInputRef,
}) => {
  const [quickTab, setQuickTab] = useState<QuickTab>('all');
  const [showFolderStrip, setShowFolderStrip] = useState<boolean>(selectedFolder !== 'all');
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [favoritesExpanded, setFavoritesExpanded] = useState(true);
  const [pagesExpanded, setPagesExpanded] = useState(true);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    const parents = new Set<string>();
    for (const n of notes) {
      if (n.parentId) parents.add(n.parentId);
    }
    return parents;
  });
  const [openRowMenu, setOpenRowMenu] = useState<{
    noteId: string;
    top: number;
    left: number;
  } | null>(null);
  const [draggingNoteId, setDraggingNoteId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | 'root' | null>(null);

  const templatesPopoverRef = useRef<HTMLDivElement | null>(null);
  const rowMenuRef = useRef<HTMLDivElement | null>(null);

  // Auto-reveal ancestor chain whenever active note changes or new sub-page is added
  useEffect(() => {
    if (!activeNote?.parentId) return;
    const parentById = new Map(notes.map((n) => [n.id, n.parentId]));
    setExpandedIds((prev) => {
      const next = new Set(prev);
      let cursor: string | null | undefined = activeNote.parentId;
      const visited = new Set<string>();
      let changed = false;
      while (cursor && !visited.has(cursor)) {
        visited.add(cursor);
        if (!next.has(cursor)) {
          next.add(cursor);
          changed = true;
        }
        cursor = parentById.get(cursor);
      }
      return changed ? next : prev;
    });
  }, [activeNote?.id, activeNote?.parentId, notes]);

  useEffect(() => {
    if (selectedFolder !== 'all') {
      setShowFolderStrip(true);
    }
  }, [selectedFolder]);

  // Dismiss popovers on outside click / Escape
  useEffect(() => {
    if (!templatesOpen && !openRowMenu) return;
    const handlePointer = (e: MouseEvent) => {
      const target = e.target as Node;
      if (templatesOpen && templatesPopoverRef.current && !templatesPopoverRef.current.contains(target)) {
        setTemplatesOpen(false);
      }
      if (openRowMenu && rowMenuRef.current && !rowMenuRef.current.contains(target)) {
        setOpenRowMenu(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setTemplatesOpen(false);
        setOpenRowMenu(null);
      }
    };
    window.addEventListener('mousedown', handlePointer);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handlePointer);
      window.removeEventListener('keydown', handleKey);
    };
  }, [templatesOpen, openRowMenu]);

  const isFiltering = Boolean(searchQuery.trim()) || selectedFolder !== 'all' || quickTab === 'pinned';

  const displayedNotes = useMemo(() => {
    if (quickTab === 'pinned') {
      return filteredNotes.filter((n) => Boolean(n.pinned));
    }
    return filteredNotes;
  }, [filteredNotes, quickTab]);

  const pinnedShortcuts = useMemo(
    () => notes.filter((n) => Boolean(n.pinned)),
    [notes]
  );

  const noteTree = useMemo(
    () => buildFreeNoteTree(displayedNotes),
    [displayedNotes]
  );

  const childrenExistSet = useMemo(() => {
    const s = new Set<string>();
    for (const n of notes) {
      if (n.parentId) s.add(n.parentId);
    }
    return s;
  }, [notes]);

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleStartResize = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = width;
    const handleMove = (moveEvent: MouseEvent) => {
      const next = Math.max(
        MIN_SIDEBAR_WIDTH,
        Math.min(MAX_SIDEBAR_WIDTH, startWidth + (moveEvent.clientX - startX))
      );
      onChangeWidth(next);
    };
    const handleUp = () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
  };

  const handleOpenRowMenu = (e: React.MouseEvent<HTMLButtonElement>, noteId: string) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    setOpenRowMenu((prev) =>
      prev?.noteId === noteId
        ? null
        : {
            noteId,
            top: Math.min(window.innerHeight - 230, Math.max(12, rect.bottom + 4)),
            left: Math.min(window.innerWidth - 220, Math.max(12, rect.left)),
          }
    );
  };

  const renderTreeRow = (node: FreeNoteTreeNode): React.ReactNode => {
    const { note, children, depth } = node;
    const isActive = activeNote?.id === note.id;
    const hasChildren = children.length > 0;
    const isExpanded = isFiltering ? hasChildren : expandedIds.has(note.id);
    const isDropHere = dropTargetId === note.id && draggingNoteId !== note.id;
    const isMenuOpen = openRowMenu?.noteId === note.id;

    return (
      <div key={note.id} className="select-none">
        <div
          data-testid={`note-list-item-${note.id}`}
          draggable
          onDragStart={(e) => {
            setDraggingNoteId(note.id);
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', note.id);
          }}
          onDragEnd={() => {
            setDraggingNoteId(null);
            setDropTargetId(null);
          }}
          onDragOver={(e) => {
            if (!draggingNoteId || draggingNoteId === note.id) return;
            if (wouldCreateNoteCycle(notes, draggingNoteId, note.id)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            if (dropTargetId !== note.id) setDropTargetId(note.id);
          }}
          onDragLeave={() => {
            if (dropTargetId === note.id) setDropTargetId(null);
          }}
          onDrop={(e) => {
            e.preventDefault();
            const sourceId = draggingNoteId || e.dataTransfer.getData('text/plain');
            setDraggingNoteId(null);
            setDropTargetId(null);
            if (!sourceId || sourceId === note.id) return;
            if (wouldCreateNoteCycle(notes, sourceId, note.id)) return;
            setExpandedIds((prev) => new Set(prev).add(note.id));
            onReparentNote(sourceId, note.id);
          }}
          onClick={() => onSelectNote(note.id)}
          style={{ paddingLeft: `${6 + depth * 14}px` }}
          className={`group relative h-[30px] pr-1 flex items-center gap-1 rounded-[6px] text-[13.5px] transition-colors cursor-pointer ${
            isDropHere
              ? 'ring-1 ring-indigo-500/80 bg-indigo-500/10'
              : isActive
              ? 'bg-black/[0.065] dark:bg-[#2C2C2B] text-[#191918] dark:text-[#F2F2EF] font-medium'
              : 'text-[#55544E] dark:text-[#A5A4A0] hover:bg-black/[0.04] dark:hover:bg-white/[0.055] hover:text-[#191918] dark:hover:text-[#ECECE9]'
          }`}
        >
          {/* Disclosure chevron */}
          <button
            type="button"
            aria-label={isExpanded ? 'Contraer subpáginas' : 'Expandir subpáginas'}
            data-testid={`note-toggle-children-${note.id}`}
            onClick={(e) => {
              e.stopPropagation();
              toggleExpanded(note.id);
            }}
            className={`w-[18px] h-[18px] rounded-[4px] flex items-center justify-center shrink-0 hover:bg-black/[0.07] dark:hover:bg-white/[0.08] transition-opacity cursor-pointer ${
              hasChildren || childrenExistSet.has(note.id)
                ? 'opacity-75'
                : 'opacity-0 group-hover:opacity-55'
            }`}
          >
            {isExpanded ? (
              <ChevronDown className="w-3 h-3" />
            ) : (
              <ChevronRight className="w-3 h-3" />
            )}
          </button>

          {/* Notion-style page icon */}
          {renderPageIcon(note.icon)}

          {/* Single-line title + linked Gantt entity badge */}
          <span className="flex-1 min-w-0 truncate leading-snug">
            {note.title.trim() || 'Sin título'}
          </span>
          {note.linkedEntity && (
            <span
              data-testid={`note-linked-entity-badge-${note.id}`}
              title={`Seguimiento vinculado (${note.linkedEntity.entityType})`}
              className="shrink-0 px-1 py-0 rounded-[3px] bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 font-mono text-[9px] font-bold group-hover:hidden"
            >
              {note.linkedEntity.code ||
                (note.linkedEntity.entityType === 'release'
                  ? 'REL'
                  : note.linkedEntity.entityType === 'project'
                  ? 'PROY'
                  : 'TAREA')}
            </span>
          )}

          {/* Hover actions: More (⋯) & Add subpage (+) */}
          <div
            className={`items-center gap-0.5 shrink-0 ${
              isMenuOpen ? 'flex' : 'hidden group-hover:flex'
            }`}
          >
            <button
              type="button"
              data-testid={`note-row-menu-btn-${note.id}`}
              onClick={(e) => handleOpenRowMenu(e, note.id)}
              className="w-5 h-5 rounded-[4px] flex items-center justify-center text-[#787774] dark:text-[#8E8E8B] hover:bg-black/[0.07] dark:hover:bg-white/[0.1] hover:text-[#191918] dark:hover:text-white cursor-pointer"
              title="Acciones de página"
            >
              <Ellipsis className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid={`note-add-subpage-${note.id}`}
              onClick={(e) => {
                e.stopPropagation();
                setExpandedIds((prev) => new Set(prev).add(note.id));
                onCreateSubpage(note.id);
              }}
              className="w-5 h-5 rounded-[4px] flex items-center justify-center text-[#787774] dark:text-[#8E8E8B] hover:bg-black/[0.07] dark:hover:bg-white/[0.1] hover:text-[#191918] dark:hover:text-white cursor-pointer"
              title="Añadir una página dentro"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Children / Empty expansion hint */}
        {isExpanded && hasChildren && (
          <div className="mt-0.5 space-y-0.5">
            {children.map((child) => renderTreeRow(child))}
          </div>
        )}
        {isExpanded && !hasChildren && !isFiltering && (
          <button
            type="button"
            onClick={() => onCreateSubpage(note.id)}
            style={{ paddingLeft: `${28 + depth * 14}px` }}
            className="w-full h-[26px] pr-2 flex items-center gap-1.5 text-[12px] text-[#9A9A94] dark:text-[#6B6B68] hover:text-[#55544E] dark:hover:text-[#A5A4A0] hover:bg-black/[0.03] dark:hover:bg-white/[0.03] rounded-[5px] transition cursor-pointer"
          >
            <Plus className="w-3 h-3 opacity-70" />
            <span className="truncate">Añadir subpágina</span>
          </button>
        )}
      </div>
    );
  };

  const menuNote = openRowMenu ? notes.find((n) => n.id === openRowMenu.noteId) ?? null : null;

  return (
    <div className="relative flex h-full shrink-0">
      <aside
        data-testid="notes-sidebar"
        style={{ width: `${width}px` }}
        className="h-full shrink-0 border-r border-[#E8E8E4] dark:border-white/[0.07] bg-[#F7F7F5] dark:bg-[#202020] text-[#37352F] dark:text-[#D4D4D1] flex flex-col select-none"
      >
        {/* Top Notion Header Bar: Collapse left, Quick Templates + Compose right */}
        <div className="h-11 px-2.5 flex items-center justify-between gap-1 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              data-testid="notes-sidebar-collapse-btn"
              onClick={onCollapseSidebar}
              className="w-7 h-7 rounded-[6px] flex items-center justify-center text-[#787774] dark:text-[#8E8E8B] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] hover:text-[#191918] dark:hover:text-[#F0F0ED] transition cursor-pointer"
              title="Ocultar barra lateral (⌘\\)"
            >
              <PanelLeft className="w-[17px] h-[17px]" />
            </button>
            <span className="text-[13px] font-medium text-[#787774] dark:text-[#989792] truncate">
              Notas
            </span>
          </div>

          <div className="relative flex items-center gap-0.5 shrink-0" ref={templatesPopoverRef}>
            <button
              type="button"
              data-testid="notes-templates-menu-btn"
              onClick={() => setTemplatesOpen((o) => !o)}
              className={`w-7 h-7 rounded-[6px] flex items-center justify-center transition cursor-pointer ${
                templatesOpen
                  ? 'bg-black/[0.07] dark:bg-white/[0.09] text-[#191918] dark:text-white'
                  : 'text-[#787774] dark:text-[#8E8E8B] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] hover:text-[#191918] dark:hover:text-[#F0F0ED]'
              }`}
              title="Nueva página desde plantilla"
            >
              <LayoutTemplate className="w-[16px] h-[16px]" />
            </button>

            <button
              type="button"
              data-testid="notes-create-btn"
              onClick={() =>
                onCreateNote(undefined, {
                  folder: selectedFolder !== 'all' ? selectedFolder : 'General',
                })
              }
              className="w-7 h-7 rounded-[6px] flex items-center justify-center text-[#787774] dark:text-[#8E8E8B] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] hover:text-[#191918] dark:hover:text-[#F0F0ED] transition cursor-pointer"
              title="Nueva página"
            >
              <SquarePen className="w-[16px] h-[16px]" />
            </button>

            {templatesOpen && (
              <div
                data-testid="notes-sidebar-templates-popover"
                className="absolute right-0 top-full mt-1 z-50 w-60 p-1.5 rounded-[10px] border border-[#E2E2DC] dark:border-[#343432] bg-white dark:bg-[#252524] shadow-xl space-y-0.5"
              >
                <div className="px-2 py-1 text-[11px] font-medium text-[#8A8A84] dark:text-[#8E8E8B]">
                  Plantillas rápidas
                </div>
                {FREE_NOTE_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      onCreateNote(tpl);
                      setTemplatesOpen(false);
                    }}
                    className="w-full px-2 py-1.5 rounded-[6px] text-left hover:bg-black/[0.05] dark:hover:bg-white/[0.06] flex items-center gap-2 transition cursor-pointer"
                  >
                    <span className="text-sm shrink-0">{tpl.icon}</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] font-medium text-[#191918] dark:text-[#ECECE9] truncate">
                        {tpl.name}
                      </div>
                      <div className="text-[11px] text-[#8A8A84] dark:text-[#8E8E8B] truncate">
                        {tpl.folder}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Search Input Bar matching Notion "Search or ask  ⌘K" */}
        <div className="px-2.5 pb-2 shrink-0">
          <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-[8px] border border-[#DFDFDA] dark:border-[#353533] bg-white/80 dark:bg-[#191918] focus-within:border-[#9E9E98] dark:focus-within:border-[#555552] transition-colors">
            <input
              ref={searchInputRef}
              type="text"
              data-testid="notes-search-input"
              value={searchQuery}
              onChange={(e) => onChangeSearchQuery(e.target.value)}
              placeholder="Buscar en notas..."
              className="flex-1 min-w-0 bg-transparent text-[13px] text-[#191918] dark:text-[#ECECE9] placeholder-[#8A8A84] dark:placeholder-[#7A7A75] focus:outline-none"
            />
            {searchQuery ? (
              <button
                type="button"
                aria-label="Limpiar búsqueda"
                onClick={() => onChangeSearchQuery('')}
                className="text-[#8A8A84] hover:text-[#191918] dark:hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                tabIndex={-1}
                onClick={() => searchInputRef.current?.focus()}
                className="px-1.5 py-0.5 rounded-[4px] bg-[#EFEFEA] dark:bg-[#2F2F2D] text-[10px] font-medium text-[#787774] dark:text-[#969590] leading-none shrink-0 cursor-pointer"
                title="Enfocar búsqueda (⌘K)"
              >
                ⌘K
              </button>
            )}
          </div>
        </div>

        {/* Notion Pill Tabs Row: Inicio / Fijadas / Carpetas */}
        <div className="px-2.5 pb-2 flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-testid="notes-tab-all"
            onClick={() => {
              setQuickTab('all');
              onChangeSelectedFolder('all');
            }}
            className={`flex items-center gap-1.5 rounded-[8px] text-[13px] transition cursor-pointer ${
              quickTab === 'all' && selectedFolder === 'all'
                ? 'px-2.5 py-1 bg-black/[0.065] dark:bg-[#2E2E2C] text-[#191918] dark:text-[#F2F2EF] font-medium'
                : 'p-1.5 text-[#787774] dark:text-[#8E8E8B] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] hover:text-[#191918] dark:hover:text-[#F0F0ED]'
            }`}
            title="Todas las notas"
          >
            <Home className="w-[15px] h-[15px] shrink-0" />
            {quickTab === 'all' && selectedFolder === 'all' && <span>Inicio</span>}
          </button>

          <button
            type="button"
            data-testid="notes-tab-pinned"
            onClick={() => setQuickTab((prev) => (prev === 'pinned' ? 'all' : 'pinned'))}
            className={`flex items-center gap-1.5 rounded-[8px] text-[13px] transition cursor-pointer ${
              quickTab === 'pinned'
                ? 'px-2.5 py-1 bg-black/[0.065] dark:bg-[#2E2E2C] text-[#191918] dark:text-[#F2F2EF] font-medium'
                : 'p-1.5 text-[#787774] dark:text-[#8E8E8B] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] hover:text-[#191918] dark:hover:text-[#F0F0ED]'
            }`}
            title="Solo fijadas"
          >
            <Pin className="w-[15px] h-[15px] shrink-0" />
            {quickTab === 'pinned' && <span>Fijadas</span>}
          </button>

          <button
            type="button"
            data-testid="notes-tab-folders"
            onClick={() => setShowFolderStrip((v) => !v)}
            className={`flex items-center gap-1.5 rounded-[8px] text-[13px] transition cursor-pointer ${
              selectedFolder !== 'all' || showFolderStrip
                ? 'px-2.5 py-1 bg-black/[0.065] dark:bg-[#2E2E2C] text-[#191918] dark:text-[#F2F2EF] font-medium'
                : 'p-1.5 text-[#787774] dark:text-[#8E8E8B] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] hover:text-[#191918] dark:hover:text-[#F0F0ED]'
            }`}
            title="Filtrar por carpeta"
          >
            <Folder className="w-[15px] h-[15px] shrink-0" />
            {selectedFolder !== 'all' && (
              <span className="truncate max-w-[92px]">{selectedFolder}</span>
            )}
          </button>
        </div>

        {/* Collapsible Folder Filter Strip */}
        {showFolderStrip && (
          <div className="px-2.5 pb-2 flex items-center gap-1 flex-wrap shrink-0">
            <button
              type="button"
              onClick={() => onChangeSelectedFolder('all')}
              className={`px-2 py-0.5 rounded-[5px] text-[11px] font-medium transition cursor-pointer ${
                selectedFolder === 'all'
                  ? 'bg-[#191918] dark:bg-[#ECECE9] text-white dark:text-[#191918]'
                  : 'text-[#6B6B66] dark:text-[#989792] hover:bg-black/[0.05] dark:hover:bg-white/[0.06]'
              }`}
            >
              Todas
            </button>
            {foldersList.map((folder) => (
              <button
                key={folder}
                type="button"
                onClick={() =>
                  onChangeSelectedFolder(selectedFolder === folder ? 'all' : folder)
                }
                className={`px-2 py-0.5 rounded-[5px] text-[11px] font-medium transition cursor-pointer ${
                  selectedFolder === folder
                    ? 'bg-[#191918] dark:bg-[#ECECE9] text-white dark:text-[#191918]'
                    : 'text-[#6B6B66] dark:text-[#989792] hover:bg-black/[0.05] dark:hover:bg-white/[0.06]'
                }`}
              >
                {folder}
              </button>
            ))}
          </div>
        )}

        {/* Scrollable Hierarchical Workspace Tree */}
        <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-3">
          {noteTree.length === 0 ? (
            <div className="px-3 py-8 text-center text-[12.5px] text-[#8A8A84] dark:text-[#7D7C78] space-y-2">
              <p>Sin resultados</p>
              {isFiltering && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeSearchQuery('');
                    onChangeSelectedFolder('all');
                    setQuickTab('all');
                  }}
                  className="text-[12px] font-medium text-[#191918] dark:text-[#ECECE9] hover:underline cursor-pointer"
                >
                  Limpiar filtros
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Pinned / Favorites section */}
              {!isFiltering && pinnedShortcuts.length > 0 && (
                <div className="space-y-0.5">
                  <button
                    type="button"
                    onClick={() => setFavoritesExpanded((v) => !v)}
                    className="w-full px-2 py-1 rounded-[5px] flex items-center justify-between text-[11px] font-medium text-[#8A8A84] dark:text-[#7D7C78] hover:text-[#37352F] dark:hover:text-[#C8C8C3] hover:bg-black/[0.03] dark:hover:bg-white/[0.03] transition cursor-pointer"
                  >
                    <span>Fijadas</span>
                    <span className="text-[10px] opacity-70">{pinnedShortcuts.length}</span>
                  </button>
                  {favoritesExpanded && (
                    <div className="space-y-0.5">
                      {pinnedShortcuts.map((note) => {
                        const isActive = activeNote?.id === note.id;
                        return (
                          <div
                            key={`fav-${note.id}`}
                            data-testid={`note-fav-item-${note.id}`}
                            onClick={() => onSelectNote(note.id)}
                            className={`group h-[30px] pl-2 pr-1 flex items-center gap-2 rounded-[6px] text-[13.5px] cursor-pointer transition-colors ${
                              isActive
                                ? 'bg-black/[0.065] dark:bg-[#2C2C2B] text-[#191918] dark:text-[#F2F2EF] font-medium'
                                : 'text-[#55544E] dark:text-[#A5A4A0] hover:bg-black/[0.04] dark:hover:bg-white/[0.055] hover:text-[#191918] dark:hover:text-[#ECECE9]'
                            }`}
                          >
                            {renderPageIcon(note.icon)}
                            <span className="flex-1 min-w-0 truncate">
                              {note.title.trim() || 'Sin título'}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onTogglePinNote(note.id);
                              }}
                              className="hidden group-hover:flex w-5 h-5 rounded-[4px] items-center justify-center text-[#8A8A84] hover:text-[#191918] dark:hover:text-white hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
                              title="Quitar de Fijadas"
                            >
                              <PinOff className="w-3 h-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Private / Hierarchical Pages section (acts as root dropzone for un-nesting) */}
              <div className="space-y-0.5">
                <div
                  onDragOver={(e) => {
                    if (!draggingNoteId) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dropTargetId !== 'root') setDropTargetId('root');
                  }}
                  onDragLeave={() => {
                    if (dropTargetId === 'root') setDropTargetId(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const sourceId = draggingNoteId || e.dataTransfer.getData('text/plain');
                    setDraggingNoteId(null);
                    setDropTargetId(null);
                    if (sourceId) onReparentNote(sourceId, null);
                  }}
                  className={`group px-2 py-1 rounded-[5px] flex items-center justify-between transition ${
                    dropTargetId === 'root' ? 'ring-1 ring-indigo-500/80 bg-indigo-500/10' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setPagesExpanded((v) => !v)}
                    className="flex-1 text-left text-[11px] font-medium text-[#8A8A84] dark:text-[#7D7C78] hover:text-[#37352F] dark:hover:text-[#C8C8C3] cursor-pointer"
                  >
                    {isFiltering ? 'Resultados' : 'Privadas'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onCreateNote(undefined, {
                        folder: selectedFolder !== 'all' ? selectedFolder : 'General',
                      })
                    }
                    className="opacity-0 group-hover:opacity-100 w-4 h-4 rounded-[4px] flex items-center justify-center text-[#8A8A84] hover:text-[#191918] dark:hover:text-white hover:bg-black/[0.06] dark:hover:bg-white/[0.08] transition cursor-pointer"
                    title="Nueva página en Privadas"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>

                {(pagesExpanded || isFiltering) && (
                  <div className="space-y-0.5">
                    {noteTree.map((node) => renderTreeRow(node))}

                    <button
                      type="button"
                      data-testid="notes-tree-new-page-btn"
                      onClick={() =>
                        onCreateNote(undefined, {
                          folder: selectedFolder !== 'all' ? selectedFolder : 'General',
                        })
                      }
                      className="w-full h-[28px] pl-7 pr-2 mt-1 flex items-center gap-2 rounded-[6px] text-[13px] text-[#8A8A84] dark:text-[#7D7C78] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] hover:text-[#37352F] dark:hover:text-[#D4D4D1] transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Nueva página</span>
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Quiet Bottom Footer */}
        <div className="px-2 py-2 border-t border-[#E8E8E4] dark:border-white/[0.06] shrink-0">
          <button
            type="button"
            onClick={onBackToGantt}
            className="w-full h-[30px] px-2 rounded-[6px] flex items-center gap-2 text-[12.5px] font-medium text-[#6B6B66] dark:text-[#8E8E8B] hover:bg-black/[0.045] dark:hover:bg-white/[0.055] hover:text-[#191918] dark:hover:text-[#ECECE9] transition cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Volver al Cronograma</span>
          </button>
        </div>
      </aside>

      {/* Drag Resize Edge */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Redimensionar barra lateral"
        onMouseDown={handleStartResize}
        className="w-[3px] -ml-[2px] h-full cursor-col-resize hover:bg-indigo-500/40 dark:hover:bg-indigo-400/40 transition-colors z-10"
      />

      {/* Page Context Action Popover (⋯) */}
      {openRowMenu && menuNote && (
        <div
          ref={rowMenuRef}
          data-testid="notes-sidebar-row-menu"
          style={{ top: `${openRowMenu.top}px`, left: `${openRowMenu.left}px` }}
          className="fixed z-50 w-52 p-1 rounded-[10px] border border-[#E2E2DC] dark:border-[#343432] bg-white dark:bg-[#252524] shadow-2xl text-[12.5px] text-[#37352F] dark:text-[#E5E5E2] space-y-0.5"
        >
          <button
            type="button"
            onClick={() => {
              setExpandedIds((prev) => new Set(prev).add(menuNote.id));
              onCreateSubpage(menuNote.id);
              setOpenRowMenu(null);
            }}
            className="w-full px-2.5 py-1.5 rounded-[6px] flex items-center gap-2 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition cursor-pointer text-left"
          >
            <Plus className="w-3.5 h-3.5 text-[#8A8A84]" />
            <span>Añadir subpágina</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onTogglePinNote(menuNote.id);
              setOpenRowMenu(null);
            }}
            className="w-full px-2.5 py-1.5 rounded-[6px] flex items-center gap-2 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition cursor-pointer text-left"
          >
            {menuNote.pinned ? (
              <PinOff className="w-3.5 h-3.5 text-indigo-500" />
            ) : (
              <Pin className="w-3.5 h-3.5 text-[#8A8A84]" />
            )}
            <span>{menuNote.pinned ? 'Quitar de Fijadas' : 'Fijar en Fijadas'}</span>
          </button>

          {menuNote.parentId && (
            <button
              type="button"
              onClick={() => {
                onReparentNote(menuNote.id, null);
                setOpenRowMenu(null);
              }}
              className="w-full px-2.5 py-1.5 rounded-[6px] flex items-center gap-2 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition cursor-pointer text-left"
            >
              <CornerUpLeft className="w-3.5 h-3.5 text-[#8A8A84]" />
              <span>Mover a nivel raíz</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onDuplicateNote(menuNote.id);
              setOpenRowMenu(null);
            }}
            className="w-full px-2.5 py-1.5 rounded-[6px] flex items-center gap-2 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition cursor-pointer text-left"
          >
            <Copy className="w-3.5 h-3.5 text-[#8A8A84]" />
            <span>Duplicar</span>
          </button>

          <div className="my-1 border-t border-[#EAEAE5] dark:border-white/[0.08]" />

          <button
            type="button"
            onClick={() => {
              onDeleteNote(menuNote);
              setOpenRowMenu(null);
            }}
            className="w-full px-2.5 py-1.5 rounded-[6px] flex items-center gap-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer text-left"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Eliminar</span>
          </button>
        </div>
      )}
    </div>
  );
};
