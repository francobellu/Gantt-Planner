import React, { useEffect, useRef } from 'react';
import { ChevronsDownUp, ChevronsUpDown, Crosshair, Edit2, Eye, Flag, FolderPlus, Palette, Plus } from 'lucide-react';

export interface TableRowContextMenuState {
  x: number;
  y: number;
  level: 'RELEASE' | 'PROYECTO' | 'TAREA' | 'HITO';
  label: string;
  projectId?: string;
  releaseId?: string;
  itemId?: string;
}

interface TableRowContextMenuProps {
  state: TableRowContextMenuState | null;
  testIdPrefix: 'report' | 'gantt';
  onClose: () => void;
  onCreateTask?: (projectId: string) => void;
  onCreateMilestone?: (projectId?: string) => void;
  onCreateProject?: (releaseId?: string) => void;
  onAutoColorProjects?: (releaseId?: string) => void;
  areReleaseProjectsCollapsed?: boolean;
  onToggleReleaseProjectsCollapse?: (releaseId?: string) => void;
  areAllReleasesCollapsed?: boolean;
  onToggleAllReleasesCollapse?: () => void;
  onToggleFocus?: (state: TableRowContextMenuState) => void;
  focusLabel?: string;
  onEditItem?: (state: TableRowContextMenuState) => void;
  onViewDetails?: (state: TableRowContextMenuState) => void;
}

/**
 * Shared right-click (and keyboard `O` / `.`) context menu used identically
 * on Release, Project, Task, and Milestone rows in both Cronograma and Planificación.
 */
export const TableRowContextMenu: React.FC<TableRowContextMenuProps> = ({
  state,
  testIdPrefix,
  onClose,
  onCreateTask,
  onCreateMilestone,
  onCreateProject,
  onAutoColorProjects,
  areReleaseProjectsCollapsed = false,
  onToggleReleaseProjectsCollapse,
  areAllReleasesCollapsed = false,
  onToggleAllReleasesCollapse,
  onToggleFocus,
  focusLabel,
  onEditItem,
  onViewDetails,
}) => {
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!state) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [state, onClose]);

  if (!state) return null;

  return (
    <div
      ref={menuRef}
      data-testid={`${testIdPrefix}-row-context-menu`}
      style={{ left: state.x, top: state.y }}
      className="fixed z-50 w-60 rounded-[6px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-xl py-1.5 text-xs select-none"
    >
      <div className="px-3 py-1.5 border-b border-[#E2E2DC] dark:border-zinc-800 flex items-center gap-1.5">
        <span className="px-1.5 py-0.2 rounded-[2px] text-[9px] font-mono font-bold uppercase bg-[#F4F4F1] dark:bg-zinc-800 text-[#6B6B66] dark:text-zinc-300 border border-[#E2E2DC] dark:border-zinc-700 shrink-0">
          {state.level}
        </span>
        <span className="truncate font-semibold text-[11px] text-[#0C0C09] dark:text-zinc-100">
          {state.label}
        </span>
      </div>

      <div className="py-1 flex flex-col">
        {onCreateTask && state.projectId && (
          <button
            type="button"
            data-testid={`${testIdPrefix}-ctx-create-task`}
            onClick={() => {
              onCreateTask(state.projectId!);
              onClose();
            }}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-[#0C0C09] dark:text-zinc-100 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 hover:text-indigo-700 dark:hover:text-indigo-300 cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>Nueva tarea en este proyecto</span>
          </button>
        )}

        {onCreateMilestone && state.projectId && (
          <button
            type="button"
            data-testid={`${testIdPrefix}-ctx-create-milestone`}
            onClick={() => {
              onCreateMilestone(state.projectId);
              onClose();
            }}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-[#0C0C09] dark:text-zinc-100 hover:bg-amber-50 dark:hover:bg-amber-950/40 hover:text-amber-700 dark:hover:text-amber-300 cursor-pointer transition-colors"
          >
            <Flag className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>Nuevo hito en este proyecto</span>
          </button>
        )}

        {onCreateProject && (
          <button
            type="button"
            data-testid={`${testIdPrefix}-ctx-create-project`}
            onClick={() => {
              onCreateProject(state.releaseId);
              onClose();
            }}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-[#0C0C09] dark:text-zinc-100 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 hover:text-emerald-700 dark:hover:text-emerald-300 cursor-pointer transition-colors"
          >
            <FolderPlus className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              {state.releaseId ? 'Nuevo proyecto en esta release' : 'Nuevo proyecto'}
            </span>
          </button>
        )}

        {onAutoColorProjects && state.level === 'RELEASE' && (
          <button
            type="button"
            data-testid={`${testIdPrefix}-ctx-auto-color-projects`}
            onClick={() => {
              onAutoColorProjects(state.releaseId);
              onClose();
            }}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-[#0C0C09] dark:text-zinc-100 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 hover:text-indigo-700 dark:hover:text-indigo-300 cursor-pointer transition-colors"
          >
            <Palette className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>Colorear proyectos de la release</span>
          </button>
        )}

        {onToggleReleaseProjectsCollapse && state.level === 'RELEASE' && (
          <button
            type="button"
            data-testid={`${testIdPrefix}-ctx-toggle-release-projects-collapse`}
            onClick={() => {
              onToggleReleaseProjectsCollapse(state.releaseId);
              onClose();
            }}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-[#0C0C09] dark:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer transition-colors"
          >
            {areReleaseProjectsCollapsed ? (
              <ChevronsUpDown className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            ) : (
              <ChevronsDownUp className="w-3.5 h-3.5 text-slate-600 dark:text-zinc-400 shrink-0" />
            )}
            <span>
              {areReleaseProjectsCollapsed
                ? 'Expandir tareas de proyectos'
                : 'Colapsar tareas de proyectos'}
            </span>
          </button>
        )}

        {onToggleAllReleasesCollapse && state.level === 'RELEASE' && (
          <button
            type="button"
            data-testid={`${testIdPrefix}-ctx-toggle-all-releases-collapse`}
            onClick={() => {
              onToggleAllReleasesCollapse();
              onClose();
            }}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-[#0C0C09] dark:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer transition-colors"
          >
            {areAllReleasesCollapsed ? (
              <ChevronsUpDown className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            ) : (
              <ChevronsDownUp className="w-3.5 h-3.5 text-slate-600 dark:text-zinc-400 shrink-0" />
            )}
            <span>
              {areAllReleasesCollapsed
                ? 'Expandir todas las releases'
                : 'Colapsar todas las releases'}
            </span>
          </button>
        )}

        {onCreateMilestone && (
          <button
            type="button"
            data-testid={`${testIdPrefix}-ctx-create-external-milestone`}
            onClick={() => {
              onCreateMilestone(undefined);
              onClose();
            }}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-[#0C0C09] dark:text-zinc-100 hover:bg-amber-50 dark:hover:bg-amber-950/40 hover:text-amber-700 dark:hover:text-amber-300 cursor-pointer transition-colors"
          >
            <Flag className="w-3.5 h-3.5 text-orange-500 shrink-0" />
            <span>Nuevo hito externo</span>
          </button>
        )}

        {onToggleFocus && (state.projectId || state.releaseId) && (
          <button
            type="button"
            data-testid={`${testIdPrefix}-ctx-focus-project`}
            onClick={() => {
              onToggleFocus(state);
              onClose();
            }}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-[#0C0C09] dark:text-zinc-100 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 hover:text-indigo-700 dark:hover:text-indigo-300 cursor-pointer transition-colors"
          >
            <Crosshair className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>{focusLabel || 'Enfocar este elemento'}</span>
          </button>
        )}

        {onEditItem && state.itemId && (
          <button
            type="button"
            data-testid={`${testIdPrefix}-ctx-edit-item`}
            onClick={() => {
              onEditItem(state);
              onClose();
            }}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-[#0C0C09] dark:text-zinc-100 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer transition-colors"
          >
            <Edit2 className="w-3.5 h-3.5 text-[#6B6B66] dark:text-zinc-400 shrink-0" />
            <span>Editar elemento</span>
          </button>
        )}
      </div>

      {onViewDetails && (
        <div className="pt-1 border-t border-[#E2E2DC] dark:border-zinc-800">
          <button
            type="button"
            data-testid={`${testIdPrefix}-ctx-view-details`}
            onClick={() => {
              onViewDetails(state);
              onClose();
            }}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-[#6B6B66] dark:text-zinc-400 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 hover:text-[#0C0C09] dark:hover:text-zinc-100 cursor-pointer transition-colors"
          >
            <Eye className="w-3.5 h-3.5 shrink-0" />
            <span>Ver detalles</span>
          </button>
        </div>
      )}
    </div>
  );
};
