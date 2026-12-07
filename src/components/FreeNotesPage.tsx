import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import {
  AlertTriangle,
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
import { NotionNotesSidebar } from './notes/NotionNotesSidebar';
import { detectHashtagsInText } from '../utils/dateDetector';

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
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(
    Boolean(persistedState?.sidebarCollapsed)
  );
  const [sidebarWidth, setSidebarWidth] = useState<number>(persistedState?.sidebarWidth ?? 252);
  const [emojiMenuOpen, setEmojiMenuOpen] = useState(false);
  const [tagDraft, setTagDraft] = useState('');
  const [addingTag, setAddingTag] = useState(false);
  const [copyToast, setCopyToast] = useState<string | null>(null);
  const [deletedUndoNote, setDeletedUndoNote] = useState<FreeNote | null>(null);

  const editorRef = useRef<Editor | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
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
      sidebarCollapsed,
      sidebarWidth,
    });
  }, [activeNoteId, searchQuery, selectedFolder, focusMode, sidebarCollapsed, sidebarWidth]);

  useEffect(() => {
    const handleShortcuts = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const lower = e.key.toLowerCase();
      if (lower === 'k') {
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
      }
    };
    window.addEventListener('keydown', handleShortcuts);
    return () => window.removeEventListener('keydown', handleShortcuts);
  }, []);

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

  const handleCreateSubpage = (parentId: string) => {
    const parent = notes.find((n) => n.id === parentId);
    onCreateNote(undefined, {
      parentId,
      folder: parent?.folder || 'General',
    });
  };

  return (
    <div
      data-testid="free-notes-page"
      className="flex h-full w-full overflow-hidden bg-[#F7F7F5] dark:bg-[#191919] text-[#191918] dark:text-[#ECECE9]"
    >
      {/* Notion-style Hierarchical Left Sidebar */}
      {!focusMode && !sidebarCollapsed && (
        <NotionNotesSidebar
          notes={notes}
          filteredNotes={filteredNotes}
          activeNote={activeNote}
          searchQuery={searchQuery}
          onChangeSearchQuery={setSearchQuery}
          selectedFolder={selectedFolder}
          onChangeSelectedFolder={setSelectedFolder}
          foldersList={foldersList}
          onSelectNote={onSelectNote}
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
          width={sidebarWidth}
          onChangeWidth={setSidebarWidth}
          searchInputRef={searchInputRef}
        />
      )}

      {/* Main Writing Canvas */}
      <section className="flex-1 min-w-0 h-full flex flex-col bg-white dark:bg-[#191919]">
        {/* Top Note Utility Bar */}
        <div className="shrink-0 h-11 px-4 border-b border-[#EAEAE5] dark:border-white/[0.06] flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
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
              className={`flex items-center gap-1.5 px-2 py-1 rounded-[4px] border transition cursor-pointer ${
                focusMode
                  ? 'bg-indigo-600 border-indigo-600 text-white'
                  : 'border-[#E2E2DC] dark:border-zinc-800 text-[#0C0C09] dark:text-zinc-200 hover:bg-[#F4F4F1] dark:hover:bg-zinc-900'
              }`}
              title={focusMode ? 'Salir de Modo Foco' : 'Modo Foco (ocultar barra lateral)'}
            >
              {focusMode ? (
                <>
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

                {/* Tags (manual + auto-detected inline #tags) */}
                <div className="hidden md:flex items-center gap-1 flex-wrap">
                  {activeNote.tags.map((tag) => {
                    const isActiveTagFilter = searchQuery.trim().toLowerCase() === `#${tag.toLowerCase()}`;
                    return (
                      <span
                        key={tag}
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] text-[10px] font-mono transition ${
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
                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[3px] border text-[10px] font-mono font-semibold cursor-pointer transition ${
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
