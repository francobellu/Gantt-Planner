import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  Download,
  FileText,
  Folder,
  Maximize2,
  Minimize2,
  PanelLeft,
  Pin,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type {
  FreeNote,
  FreeNoteMentionCandidate,
  FreeNoteMentionEntityType,
  FreeNotesViewStateSnapshot,
  FreeNoteTemplate,
} from '../types/notes';
import {
  countWordsAndChars,
  DEFAULT_NOTE_FOLDERS,
  extractPlainTextFromNoteHtml,
  filterFreeNotes,
  FREE_NOTE_EMOJI_OPTIONS,
  FREE_NOTE_TEMPLATES,
  noteHtmlToMarkdown,
  noteHtmlToTeamsFriendlyHtml,
} from '../utils/notesEngine';
import { NotionLiteEditor } from './NotionLiteEditor';

export interface FreeNotesPageProps {
  notes: FreeNote[];
  activeNoteId: string | null;
  onSelectNote: (id: string) => void;
  onCreateNote: (template?: FreeNoteTemplate) => FreeNote;
  onUpdateNote: (id: string, patch: Partial<FreeNote>) => void;
  onDuplicateNote: (id: string) => void;
  onDeleteNote: (id: string) => void;
  onRestoreNote: (note: FreeNote) => void;
  onTogglePinNote: (id: string) => void;
  mentionCandidates: FreeNoteMentionCandidate[];
  liveEntityIds: Set<string>;
  onClickMention: (mention: {
    id: string;
    entityType: FreeNoteMentionEntityType;
    label: string;
  }) => void;
  onBackToGantt: () => void;
  storageError?: string | null;
  persistedState?: Partial<FreeNotesViewStateSnapshot>;
  onPersistState?: (snapshot: FreeNotesViewStateSnapshot) => void;
}

function formatRelativeDateEs(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'ahora';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `hace ${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `hace ${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `hace ${diffDay}d`;
  return new Date(ts).toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });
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
  onTogglePinNote,
  mentionCandidates,
  liveEntityIds,
  onClickMention,
  onBackToGantt,
  storageError,
  persistedState,
  onPersistState,
}) => {
  const [searchQuery, setSearchQuery] = useState(persistedState?.searchQuery ?? '');
  const [selectedFolder, setSelectedFolder] = useState(persistedState?.selectedFolder ?? 'all');
  const [focusMode, setFocusMode] = useState<boolean>(Boolean(persistedState?.focusMode));
  const [emojiMenuOpen, setEmojiMenuOpen] = useState(false);
  const [tagDraft, setTagDraft] = useState('');
  const [addingTag, setAddingTag] = useState(false);
  const [copyToast, setCopyToast] = useState<string | null>(null);
  const [deletedUndoNote, setDeletedUndoNote] = useState<FreeNote | null>(null);

  const editorRef = useRef<Editor | null>(null);
  const restoredNoteRef = useRef(false);
  const onPersistStateRef = useRef(onPersistState);
  onPersistStateRef.current = onPersistState;

  useEffect(() => {
    if (restoredNoteRef.current) return;
    restoredNoteRef.current = true;
    const savedId = persistedState?.activeNoteId;
    if (savedId && notes.some((n) => n.id === savedId)) {
      onSelectNote(savedId);
    }
  }, [persistedState?.activeNoteId, notes, onSelectNote]);

  useEffect(() => {
    onPersistStateRef.current?.({
      activeNoteId,
      searchQuery,
      selectedFolder,
      focusMode,
    });
  }, [activeNoteId, searchQuery, selectedFolder, focusMode]);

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

  const pinnedNotes = useMemo(
    () => filteredNotes.filter((n) => Boolean(n.pinned)),
    [filteredNotes]
  );
  const regularNotes = useMemo(
    () => filteredNotes.filter((n) => !n.pinned),
    [filteredNotes]
  );

  const activePlainText = useMemo(
    () => (activeNote ? extractPlainTextFromNoteHtml(activeNote.contentHtml) : ''),
    [activeNote]
  );
  const stats = useMemo(
    () => (activeNote ? countWordsAndChars(activeNote.contentHtml) : { words: 0, chars: 0 }),
    [activeNote]
  );
  const isEmptyNoteBody = activeNote ? activePlainText.length === 0 : false;

  const handleSoftDelete = (note: FreeNote) => {
    setDeletedUndoNote(note);
    onDeleteNote(note.id);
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

  const renderNoteSidebarItem = (note: FreeNote) => {
    const isActive = activeNote?.id === note.id;
    const excerpt = extractPlainTextFromNoteHtml(note.contentHtml).split('\n')[0] || 'Nota vacía...';
    return (
      <div
        key={note.id}
        data-testid={`note-list-item-${note.id}`}
        onClick={() => onSelectNote(note.id)}
        className={`group relative px-2.5 py-2 rounded-[5px] border transition cursor-pointer ${
          isActive
            ? 'bg-white dark:bg-zinc-900 border-[#0C0C09] dark:border-zinc-500 shadow-xs'
            : 'border-transparent hover:bg-white/70 dark:hover:bg-zinc-900/60 hover:border-[#E2E2DC] dark:hover:border-zinc-800'
        }`}
      >
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-sm shrink-0">{note.icon || '📝'}</span>
            <span className="font-semibold text-xs truncate text-[#0C0C09] dark:text-zinc-100">
              {note.title.trim() || 'Nota sin título'}
            </span>
          </div>
          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTogglePinNote(note.id);
              }}
              className={`p-1 rounded-[3px] hover:bg-[#EAEAE5] dark:hover:bg-zinc-800 cursor-pointer ${
                note.pinned ? 'text-indigo-600 dark:text-indigo-400' : 'text-[#6B6B66]'
              }`}
              title={note.pinned ? 'Desfijar nota' : 'Fijar arriba'}
            >
              <Pin className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDuplicateNote(note.id);
              }}
              className="p-1 rounded-[3px] text-[#6B6B66] hover:text-[#0C0C09] dark:hover:text-white hover:bg-[#EAEAE5] dark:hover:bg-zinc-800 cursor-pointer"
              title="Duplicar nota"
            >
              <Copy className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleSoftDelete(note);
              }}
              className="p-1 rounded-[3px] text-[#6B6B66] hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
              title="Eliminar nota"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>
        <p className="mt-1 text-[11px] text-[#6B6B66] dark:text-zinc-400 truncate">
          {excerpt}
        </p>
        <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] font-mono text-[#8A8A84] dark:text-zinc-500">
          <span className="px-1.5 py-0.5 rounded bg-[#F4F4F1] dark:bg-zinc-800/80 text-[#555550] dark:text-zinc-300 truncate max-w-[110px]">
            {note.folder}
          </span>
          <span>{formatRelativeDateEs(note.updatedAt)}</span>
        </div>
      </div>
    );
  };

  return (
    <div
      data-testid="free-notes-page"
      className="flex h-full w-full overflow-hidden bg-[#F4F4F1] dark:bg-[#0C0C09] text-[#0C0C09] dark:text-zinc-100"
    >
      {/* Left Sidebar (Hidden in Focus Mode) */}
      {!focusMode && (
        <aside
          data-testid="notes-sidebar"
          className="w-72 shrink-0 h-full border-r border-[#D8D8D2] dark:border-zinc-800 bg-[#EFEFEA] dark:bg-zinc-950 flex flex-col"
        >
          <div className="p-3 border-b border-[#D8D8D2] dark:border-zinc-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <h2 className="font-display font-bold text-sm tracking-tight truncate">
                  Notas Libres
                </h2>
                <span className="px-1.5 py-0.5 rounded-[3px] bg-white dark:bg-zinc-900 border border-[#D8D8D2] dark:border-zinc-800 font-mono text-[10px] font-bold">
                  {notes.length}
                </span>
              </div>
              <button
                type="button"
                data-testid="notes-create-btn"
                onClick={() => onCreateNote()}
                className="flex items-center gap-1 px-2.5 py-1 rounded-[4px] bg-[#0C0C09] dark:bg-zinc-100 text-white dark:text-[#0C0C09] hover:bg-[#312C85] dark:hover:bg-white text-xs font-semibold transition cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nueva</span>
              </button>
            </div>

            {/* Search */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#8A8A84] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                data-testid="notes-search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por título, texto o etiqueta..."
                className="w-full pl-8 pr-7 py-1.5 rounded-[4px] border border-[#D8D8D2] dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs focus:outline-none focus:border-indigo-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8A8A84] hover:text-[#0C0C09] dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* Folder Pills */}
            <div className="flex items-center gap-1 overflow-x-auto pb-0.5 no-scrollbar">
              <button
                type="button"
                onClick={() => setSelectedFolder('all')}
                className={`px-2 py-0.5 rounded-[4px] text-[11px] font-medium shrink-0 transition cursor-pointer ${
                  selectedFolder === 'all'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white/80 dark:bg-zinc-900 text-[#555550] dark:text-zinc-400 hover:bg-white dark:hover:bg-zinc-800'
                }`}
              >
                Todas
              </button>
              {foldersList.map((folder) => (
                <button
                  key={folder}
                  type="button"
                  onClick={() => setSelectedFolder(folder)}
                  className={`px-2 py-0.5 rounded-[4px] text-[11px] font-medium shrink-0 transition cursor-pointer ${
                    selectedFolder === folder
                      ? 'bg-indigo-600 text-white'
                      : 'bg-white/80 dark:bg-zinc-900 text-[#555550] dark:text-zinc-400 hover:bg-white dark:hover:bg-zinc-800'
                  }`}
                >
                  {folder}
                </button>
              ))}
            </div>
          </div>

          {/* Notes List */}
          <div className="flex-1 overflow-y-auto p-2 space-y-3">
            {filteredNotes.length === 0 ? (
              <div className="px-3 py-8 text-center text-xs text-[#6B6B66] dark:text-zinc-400 space-y-2">
                <p>No hay notas que coincidan con el filtro.</p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedFolder('all');
                  }}
                  className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline cursor-pointer"
                >
                  Limpiar filtros
                </button>
              </div>
            ) : (
              <>
                {pinnedNotes.length > 0 && (
                  <div className="space-y-1">
                    <div className="px-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-[#8A8A84] dark:text-zinc-500 flex items-center gap-1">
                      <Pin className="w-2.5 h-2.5" /> Fijadas
                    </div>
                    <div className="space-y-1">{pinnedNotes.map(renderNoteSidebarItem)}</div>
                  </div>
                )}

                {regularNotes.length > 0 && (
                  <div className="space-y-1">
                    {pinnedNotes.length > 0 && (
                      <div className="px-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-[#8A8A84] dark:text-zinc-500">
                        Recientes
                      </div>
                    )}
                    <div className="space-y-1">{regularNotes.map(renderNoteSidebarItem)}</div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Footer Back to Gantt */}
          <div className="p-2.5 border-t border-[#D8D8D2] dark:border-zinc-800">
            <button
              type="button"
              onClick={onBackToGantt}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-[4px] border border-[#0C0C09]/30 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 text-xs font-semibold transition cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Volver al Cronograma</span>
            </button>
          </div>
        </aside>
      )}

      {/* Main Writing Canvas */}
      <section className="flex-1 min-w-0 h-full flex flex-col bg-white dark:bg-[#111110]">
        {/* Top Note Utility Bar */}
        <div className="shrink-0 h-11 px-4 border-b border-[#EAEAE5] dark:border-zinc-800/80 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              data-testid="notes-focus-mode-btn"
              onClick={() => setFocusMode((f) => !f)}
              className={`flex items-center gap-1.5 px-2 py-1 rounded-[4px] border transition cursor-pointer ${
                focusMode
                  ? 'bg-indigo-600 border-indigo-600 text-white'
                  : 'border-[#E2E2DC] dark:border-zinc-800 text-[#0C0C09] dark:text-zinc-200 hover:bg-[#F4F4F1] dark:hover:bg-zinc-900'
              }`}
              title={focusMode ? 'Mostrar lista de notas' : 'Modo Foco (ocultar barra lateral)'}
            >
              {focusMode ? (
                <>
                  <PanelLeft className="w-3.5 h-3.5" />
                  <Minimize2 className="w-3 h-3" />
                  <span className="hidden sm:inline">Salir Modo Foco</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Modo Foco</span>
                </>
              )}
            </button>

            {activeNote && (
              <>
                <div className="hidden sm:flex items-center gap-1 text-[#6B6B66] dark:text-zinc-400">
                  <Folder className="w-3.5 h-3.5" />
                  <select
                    aria-label="Carpeta de la nota"
                    value={activeNote.folder}
                    onChange={(e) => onUpdateNote(activeNote.id, { folder: e.target.value })}
                    className="bg-transparent font-medium text-[#0C0C09] dark:text-zinc-200 focus:outline-none cursor-pointer"
                  >
                    {foldersList.map((f) => (
                      <option key={f} value={f} className="bg-white dark:bg-zinc-900">
                        {f}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Tags */}
                <div className="hidden md:flex items-center gap-1 flex-wrap">
                  {activeNote.tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] bg-[#F4F4F1] dark:bg-zinc-800 text-[10px] font-mono text-[#555550] dark:text-zinc-300"
                    >
                      #{tag}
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
                  ))}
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
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[3px] text-[10px] text-[#8A8A84] hover:text-[#0C0C09] dark:hover:text-zinc-200 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      <Tag className="w-2.5 h-2.5" /> + tag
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
                <span className="px-2 py-0.5 rounded-[4px] bg-emerald-600 text-white text-[11px] font-semibold flex items-center gap-1 animate-fade-in">
                  <Check className="w-3 h-3" /> {copyToast}
                </span>
              ) : (
                <span className="hidden lg:inline-flex items-center gap-1 text-[11px] font-mono text-[#8A8A84] dark:text-zinc-500 mr-1">
                  <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  Guardado · {stats.words} pal.
                </span>
              )}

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

        {/* Scrollable Document Area */}
        <div className="flex-1 overflow-y-auto">
          {storageError && (
            <div className="mx-auto max-w-[820px] mt-4 px-4 py-2 rounded-[6px] bg-amber-50 dark:bg-amber-950/40 border border-amber-400 text-amber-900 dark:text-amber-200 text-xs flex items-center gap-2">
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
              <div
                data-testid="notes-empty-templates"
                className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left pt-2"
              >
                {FREE_NOTE_TEMPLATES.map((tpl) => (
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
            </div>
          ) : (
            <div className="mx-auto max-w-[820px] px-6 sm:px-12 py-8">
              {/* Document Header: Emoji + Notion Borderless Title */}
              <div className="pl-12 mb-5">
                <div className="flex items-start gap-3">
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setEmojiMenuOpen((o) => !o)}
                      className="w-11 h-11 rounded-[6px] hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 flex items-center justify-center text-3xl transition cursor-pointer shrink-0"
                      title="Cambiar icono"
                    >
                      {activeNote.icon || '📝'}
                    </button>
                    {emojiMenuOpen && (
                      <div className="absolute left-0 top-full mt-1 z-30 w-48 p-2 rounded-[6px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-xl grid grid-cols-6 gap-1">
                        {FREE_NOTE_EMOJI_OPTIONS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => {
                              onUpdateNote(activeNote.id, { icon: emoji });
                              setEmojiMenuOpen(false);
                            }}
                            className="w-7 h-7 rounded-[4px] hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 flex items-center justify-center text-base cursor-pointer"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <input
                    type="text"
                    data-testid="note-title-input"
                    value={activeNote.title}
                    onChange={(e) => onUpdateNote(activeNote.id, { title: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        editorRef.current?.commands.focus('start');
                      }
                    }}
                    placeholder="Nota sin título"
                    className="flex-1 bg-transparent font-display text-3xl font-bold tracking-tight text-[#0C0C09] dark:text-zinc-50 placeholder-[#C5C5BE] dark:placeholder-zinc-700 focus:outline-none py-1"
                  />
                </div>

                {/* Quick 1-click templates on empty note body */}
                {isEmptyNoteBody && (
                  <div
                    data-testid="notes-empty-templates"
                    className="mt-4 mb-2 p-3 rounded-[6px] border border-dashed border-[#D8D8D2] dark:border-zinc-800 bg-[#F9F9F7]/80 dark:bg-zinc-900/40"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#6B6B66] dark:text-zinc-400 mb-2">
                      <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                      <span>Plantillas rápidas de 1 clic (desaparecen al empezar a escribir)</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {FREE_NOTE_TEMPLATES.map((tpl) => (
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

              {/* Tiptap Notion-Lite Rich Text Editor */}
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
              />
            </div>
          )}
        </div>
      </section>

      {/* Soft-delete Undo Toast */}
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
