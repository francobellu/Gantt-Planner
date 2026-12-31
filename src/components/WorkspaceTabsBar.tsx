import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Copy, FileText, Pencil, Plus, X } from 'lucide-react';
import { WorkspaceLayoutMode, WorkspaceTab } from '../types/gantt';
import { getTabLayoutMode, hasTabActiveFilter } from '../hooks/useWorkspaceTabs';

const TAB_DRAG_MIME = 'text/x-gantt-tab-id';

interface WorkspaceTabsBarProps {
  tabs: WorkspaceTab[];
  activeTabId: string;
  onSelectTab: (tabId: string) => void;
  onCreateTab: () => void;
  onDuplicateTab: (tabId: string) => void;
  onRenameTab: (tabId: string, nextTitle: string) => void;
  onCloseTab: (tabId: string) => void;
  onCloseOtherTabs: (tabId: string) => void;
  onReorderTabs?: (sourceTabId: string, targetTabId: string, position: 'before' | 'after') => void;
}

function LayoutModeMiniIcon({ mode }: { mode: WorkspaceLayoutMode }) {
  if (mode === 'notes') {
    return <FileText className="w-3 h-3 shrink-0 opacity-80" aria-hidden="true" />;
  }
  if (mode === 'timeline') {
    return (
      <svg
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="w-3 h-3 shrink-0 opacity-80"
        aria-hidden="true"
      >
        <rect x="1.75" y="2.25" width="12.5" height="11.5" rx="1.5" />
        <path d="M4 5.5h5M6.5 8.25h5.5M4.5 11h4.5" />
      </svg>
    );
  }
  if (mode === 'split') {
    return (
      <svg
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="w-3 h-3 shrink-0 opacity-80"
        aria-hidden="true"
      >
        <rect x="1.75" y="2.25" width="12.5" height="11.5" rx="1.5" />
        <path d="M6.75 2.5v11" />
        <path d="M3.75 5.75h1.25M3.75 8.25h1.25M3.75 10.75h1.25" />
        <path d="M8.75 5.75h3M9.75 8.25h2.5M8.75 10.75h2" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="w-3 h-3 shrink-0 opacity-80"
      aria-hidden="true"
    >
      <rect x="1.75" y="2.25" width="12.5" height="11.5" rx="1.5" />
      <path d="M2 5.75h12M6.25 5.75v7.75M10.5 5.75v7.75M2 9.5h12" />
    </svg>
  );
}

export const WorkspaceTabsBar: React.FC<WorkspaceTabsBarProps> = ({
  tabs,
  activeTabId,
  onSelectTab,
  onCreateTab,
  onDuplicateTab,
  onRenameTab,
  onCloseTab,
  onCloseOtherTabs,
  onReorderTabs,
}) => {
  const [renamingTabId, setRenamingTabId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [draggingTabId, setDraggingTabId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    tabId: string;
    position: 'before' | 'after';
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    tabId: string;
    x: number;
    y: number;
  } | null>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (renamingTabId && renameInputRef.current) {
      renameInputRef.current.focus();
      renameInputRef.current.select();
    }
  }, [renamingTabId]);

  useEffect(() => {
    if (!contextMenu) return;
    const handleClose = () => setContextMenu(null);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('click', handleClose);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('click', handleClose);
      window.removeEventListener('keydown', handleKey);
    };
  }, [contextMenu]);

  const startRename = (tab: WorkspaceTab) => {
    setRenamingTabId(tab.id);
    setRenameDraft(tab.title);
  };

  const commitRename = (tabId: string) => {
    if (renameDraft.trim()) {
      onRenameTab(tabId, renameDraft.trim());
    }
    setRenamingTabId(null);
  };

  return (
    <div
      data-testid="workspace-tabs-bar"
      className="flex-1 min-w-0 flex items-center overflow-x-auto no-scrollbar"
    >
      <div className="inline-flex items-center gap-0.5 p-0.5 rounded-[5px] bg-[#E8E8E2]/80 dark:bg-zinc-900/90 border border-[#D4D4CC] dark:border-zinc-800 max-w-full">
        {tabs.map((tab, idx) => {
          const isActive = tab.id === activeTabId;
          const mode = getTabLayoutMode(tab);
          const hasFilter = hasTabActiveFilter(tab);
          const modeLabel =
            mode === 'notes'
              ? 'Notas'
              : mode === 'timeline'
              ? 'Solo Cronograma'
              : mode === 'split'
              ? 'Dividida'
              : 'Vista Tabla';
          const querySummary = tab.viewState?.tableSearchQuery?.trim()
            ? ` · Filtro: "${tab.viewState.tableSearchQuery.trim()}"`
            : '';
          const canDrag = Boolean(onReorderTabs) && tabs.length > 1 && renamingTabId !== tab.id;
          const isDraggingThis = draggingTabId === tab.id;
          const isDropBefore =
            dropTarget?.tabId === tab.id && dropTarget.position === 'before' && draggingTabId !== tab.id;
          const isDropAfter =
            dropTarget?.tabId === tab.id && dropTarget.position === 'after' && draggingTabId !== tab.id;

          return (
            <div
              key={tab.id}
              data-testid={`workspace-tab-${tab.id}`}
              data-active={isActive ? 'true' : 'false'}
              data-tab-layout={mode}
              draggable={canDrag}
              onDragStart={(e) => {
                if (!canDrag) return;
                setDraggingTabId(tab.id);
                setDropTarget(null);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData(TAB_DRAG_MIME, tab.id);
                e.dataTransfer.setData('text/plain', tab.id);
              }}
              onDragOver={(e) => {
                if (!onReorderTabs) return;
                const isTabDrag =
                  Boolean(draggingTabId) ||
                  Array.from(e.dataTransfer.types || []).includes(TAB_DRAG_MIME);
                if (!isTabDrag) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (draggingTabId === tab.id) {
                  if (dropTarget) setDropTarget(null);
                  return;
                }
                const rect = e.currentTarget.getBoundingClientRect();
                const pos: 'before' | 'after' =
                  e.clientX < rect.left + rect.width / 2 ? 'before' : 'after';
                if (!dropTarget || dropTarget.tabId !== tab.id || dropTarget.position !== pos) {
                  setDropTarget({ tabId: tab.id, position: pos });
                }
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  setDropTarget((prev) => (prev?.tabId === tab.id ? null : prev));
                }
              }}
              onDrop={(e) => {
                if (!onReorderTabs) return;
                const sourceId = draggingTabId || e.dataTransfer.getData(TAB_DRAG_MIME);
                if (!sourceId) return;
                e.preventDefault();
                e.stopPropagation();
                const rect = e.currentTarget.getBoundingClientRect();
                const pos: 'before' | 'after' =
                  e.clientX < rect.left + rect.width / 2 ? 'before' : 'after';
                if (sourceId !== tab.id) {
                  onReorderTabs(sourceId, tab.id, pos);
                }
                setDraggingTabId(null);
                setDropTarget(null);
              }}
              onDragEnd={() => {
                setDraggingTabId(null);
                setDropTarget(null);
              }}
              onClick={() => {
                if (renamingTabId !== tab.id) onSelectTab(tab.id);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                startRename(tab);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setContextMenu({
                  tabId: tab.id,
                  x: Math.min(e.clientX, typeof window !== 'undefined' ? window.innerWidth - 190 : e.clientX),
                  y: Math.min(e.clientY, typeof window !== 'undefined' ? window.innerHeight - 190 : e.clientY),
                });
              }}
              title={`${tab.title} (${modeLabel})${querySummary} · ⌥Tab / ⇧⌥Tab · ⌥${idx + 1} · Arrastra para reordenar · Doble clic para renombrar · Clic derecho para más opciones`}
              className={`relative group inline-flex items-center gap-1.5 h-7 px-2 rounded-[4px] text-xs transition cursor-pointer select-none shrink-0 ${
                isActive
                  ? 'bg-white dark:bg-zinc-800 text-[#0C0C09] dark:text-white font-semibold shadow-xs border border-[#0C0C09]/15 dark:border-zinc-700'
                  : 'text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-200 hover:bg-white/50 dark:hover:bg-zinc-800/50 border border-transparent'
              } ${isDraggingThis ? 'opacity-45' : ''}`}
            >
              {isDropBefore && (
                <span
                  data-testid="workspace-tab-drop-indicator"
                  className="pointer-events-none absolute -left-[2px] top-1 bottom-1 w-0.5 rounded-full bg-indigo-500 dark:bg-indigo-400 z-10"
                />
              )}
              {isDropAfter && (
                <span
                  data-testid="workspace-tab-drop-indicator"
                  className="pointer-events-none absolute -right-[2px] top-1 bottom-1 w-0.5 rounded-full bg-indigo-500 dark:bg-indigo-400 z-10"
                />
              )}
              <LayoutModeMiniIcon mode={mode} />

              {renamingTabId === tab.id ? (
                <input
                  ref={renameInputRef}
                  type="text"
                  data-testid={`workspace-tab-rename-input-${tab.id}`}
                  value={renameDraft}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  onBlur={() => commitRename(tab.id)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitRename(tab.id);
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setRenamingTabId(null);
                    }
                  }}
                  onClick={(e) => e.stopPropagation()}
                  className="w-24 px-1 py-0 text-xs rounded-[3px] border border-indigo-500 bg-white dark:bg-zinc-950 text-[#0C0C09] dark:text-white outline-none"
                />
              ) : (
                <span className="max-w-[120px] truncate font-display">{tab.title}</span>
              )}

              {hasFilter && (
                <span
                  data-testid={`workspace-tab-filter-dot-${tab.id}`}
                  className="w-1.5 h-1.5 rounded-full bg-indigo-600 dark:bg-indigo-400 shrink-0"
                  title="Esta pestaña tiene filtros activos"
                />
              )}

              {tabs.length > 1 && renamingTabId !== tab.id && (
                <button
                  type="button"
                  data-testid={`workspace-tab-close-${tab.id}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.id);
                  }}
                  className="w-4 h-4 rounded-[3px] inline-flex items-center justify-center opacity-50 group-hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/15 transition cursor-pointer shrink-0"
                  title={`Cerrar pestaña "${tab.title}"`}
                  aria-label={`Cerrar pestaña ${tab.title}`}
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              )}
            </div>
          );
        })}

        <button
          type="button"
          data-testid="workspace-tab-add-btn"
          onClick={(e) => {
            if (e.shiftKey) onDuplicateTab(activeTabId);
            else onCreateTab();
          }}
          className="w-6 h-6 rounded-[4px] inline-flex items-center justify-center text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-white hover:bg-white/70 dark:hover:bg-zinc-800 transition cursor-pointer shrink-0 ml-0.5"
          title="Nueva pestaña independiente (Shift+Clic para duplicar la pestaña actual)"
          aria-label="Nueva pestaña"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Context Menu on Right-Click */}
      {contextMenu && (
        <div
          data-testid="workspace-tab-context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-[100] min-w-[175px] rounded-[6px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-xl py-1 text-xs text-[#0C0C09] dark:text-zinc-100"
        >
          <button
            type="button"
            data-testid="workspace-tab-ctx-duplicate"
            onClick={() => {
              onDuplicateTab(contextMenu.tabId);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 opacity-75" />
            <span>Duplicar pestaña</span>
          </button>
          <button
            type="button"
            data-testid="workspace-tab-ctx-rename"
            onClick={() => {
              const target = tabs.find((t) => t.id === contextMenu.tabId);
              if (target) startRename(target);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5 opacity-75" />
            <span>Renombrar</span>
          </button>
          {tabs.length > 1 && (
            <>
              {onReorderTabs && (() => {
                const ctxIdx = tabs.findIndex((t) => t.id === contextMenu.tabId);
                const canMoveLeft = ctxIdx > 0;
                const canMoveRight = ctxIdx >= 0 && ctxIdx < tabs.length - 1;
                if (!canMoveLeft && !canMoveRight) return null;
                return (
                  <>
                    <div className="my-1 border-t border-[#E2E2DC] dark:border-zinc-800" />
                    {canMoveLeft && (
                      <button
                        type="button"
                        data-testid="workspace-tab-ctx-move-left"
                        onClick={() => {
                          onReorderTabs(contextMenu.tabId, tabs[ctxIdx - 1].id, 'before');
                          setContextMenu(null);
                        }}
                        className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5 opacity-75" />
                        <span>Mover a la izquierda</span>
                      </button>
                    )}
                    {canMoveRight && (
                      <button
                        type="button"
                        data-testid="workspace-tab-ctx-move-right"
                        onClick={() => {
                          onReorderTabs(contextMenu.tabId, tabs[ctxIdx + 1].id, 'after');
                          setContextMenu(null);
                        }}
                        className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer"
                      >
                        <ArrowRight className="w-3.5 h-3.5 opacity-75" />
                        <span>Mover a la derecha</span>
                      </button>
                    )}
                  </>
                );
              })()}
              <div className="my-1 border-t border-[#E2E2DC] dark:border-zinc-800" />
              <button
                type="button"
                data-testid="workspace-tab-ctx-close-others"
                onClick={() => {
                  onCloseOtherTabs(contextMenu.tabId);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer"
              >
                Cerrar otras pestañas
              </button>
              <button
                type="button"
                data-testid="workspace-tab-ctx-close"
                onClick={() => {
                  onCloseTab(contextMenu.tabId);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
              >
                Cerrar pestaña
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};
