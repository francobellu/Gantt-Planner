import React from 'react';
import { AlertTriangle, ChevronRight, GripVertical } from 'lucide-react';

interface RowDragHandleProps {
  testId?: string;
  title?: string;
  onMouseDown?: (e: React.MouseEvent) => void;
}

/**
 * Shared drag handle grip icon with unified subtle slate color and sizing
 * across Cronograma and Planificación rows.
 */
export const RowDragHandle: React.FC<RowDragHandleProps> = ({
  testId,
  title = 'Arrastrar para reordenar',
  onMouseDown,
}) => (
  <span
    data-testid={testId}
    title={title}
    onMouseDown={onMouseDown}
    className="text-slate-400/80 dark:text-zinc-500 hover:text-[#0C0C09] dark:hover:text-zinc-200 cursor-grab active:cursor-grabbing shrink-0 inline-flex items-center justify-center transition-colors"
  >
    <GripVertical className="w-3.5 h-3.5" />
  </span>
);

interface RowCollapseChevronProps {
  testId?: string;
  isCollapsed: boolean;
  variant: 'release' | 'project';
  colorClassName?: string;
  onClick: (e: React.MouseEvent) => void;
  title?: string;
}

/**
 * Shared collapse/expand chevron button with identical sizing, rotation,
 * and hit area in Cronograma and Planificación.
 */
export const RowCollapseChevron: React.FC<RowCollapseChevronProps> = ({
  testId,
  isCollapsed,
  variant,
  colorClassName,
  onClick,
  title,
}) => (
  <button
    type="button"
    data-testid={testId}
    onClick={(e) => {
      e.stopPropagation();
      onClick(e);
    }}
    title={title || (isCollapsed ? 'Expandir' : 'Colapsar')}
    className={`p-1 rounded transition cursor-pointer shrink-0 flex items-center justify-center ${
      variant === 'release'
        ? 'hover:bg-white/10 dark:hover:bg-black/10'
        : 'hover:bg-black/5 dark:hover:bg-white/10'
    } ${colorClassName || ''}`}
  >
    <ChevronRight
      className={`w-3.5 h-3.5 transition-transform duration-100 ease-out ${
        isCollapsed ? 'rotate-0' : 'rotate-90'
      }`}
    />
  </button>
);

interface FilteredContextExpandPillProps {
  testId: string;
  hiddenCount: number;
  isShowingHidden: boolean;
  childKind: 'project' | 'subtask';
  variant: 'release' | 'project';
  onToggle: () => void;
}

/**
 * Shared "+N proyectos" / "+N subtareas" / "▾ Ocultar N" pill used identically
 * in both Cronograma (GanttWorkspace) and Planificación (ReportsView).
 */
export const FilteredContextExpandPill: React.FC<FilteredContextExpandPillProps> = ({
  testId,
  hiddenCount,
  isShowingHidden,
  childKind,
  variant,
  onToggle,
}) => {
  if (hiddenCount <= 0) return null;

  const singular = childKind === 'project' ? 'proyecto' : 'subtarea';
  const plural = childKind === 'project' ? 'proyectos' : 'subtareas';
  const label = isShowingHidden
    ? `▾ Ocultar ${hiddenCount}`
    : `▸ +${hiddenCount} ${hiddenCount === 1 ? singular : plural}`;

  const colorClasses = isShowingHidden
    ? variant === 'release'
      ? 'bg-indigo-500 text-white border border-indigo-400'
      : 'bg-indigo-600 text-white border border-indigo-600'
    : variant === 'release'
    ? 'bg-white/15 text-white dark:bg-black/10 dark:text-[#0C0C09] border border-dashed border-white/50 dark:border-black/30 hover:bg-indigo-500 hover:text-white hover:border-solid'
    : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-dashed border-indigo-400 dark:border-indigo-700 hover:bg-indigo-600 hover:text-white hover:border-solid';

  const title = isShowingHidden
    ? childKind === 'project'
      ? 'Ocultar proyectos fuera del filtro'
      : 'Ocultar subtareas fuera del filtro'
    : childKind === 'project'
    ? 'Expandir proyectos ocultos por el filtro como contexto'
    : 'Expandir subtareas ocultas por el filtro como contexto';

  return (
    <button
      type="button"
      data-testid={testId}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full font-mono text-[9.5px] font-semibold shrink-0 cursor-pointer transition ${colorClasses}`}
      title={title}
    >
      {label}
    </button>
  );
};

interface ReleaseHeaderBadgesProps {
  violationsCount: number;
  violationsTestId: string;
  projectsCount: number;
  tasksCount: number;
  projCountTestId: string;
}

/**
 * Shared release-level indicators (alignment violations badge + project count pill)
 * rendered identically in Cronograma and Planificación release rows.
 */
export const ReleaseHeaderBadges: React.FC<ReleaseHeaderBadgesProps> = ({
  violationsCount,
  violationsTestId,
  projectsCount,
  tasksCount,
  projCountTestId,
}) => (
  <>
    {violationsCount > 0 && (
      <span
        data-testid={violationsTestId}
        className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500 text-black text-[10px] font-mono font-bold shrink-0"
        title={`${violationsCount} desalineaciones respecto a los hitos de la release`}
      >
        <AlertTriangle className="w-3 h-3" />
        <span>{violationsCount}</span>
      </span>
    )}
    <span
      data-testid={projCountTestId}
      className="px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-white/15 dark:bg-black/10 opacity-80 shrink-0"
      title={`${projectsCount} proyectos y ${tasksCount} tareas asociadas`}
    >
      {`${projectsCount} proj`}
    </span>
  </>
);
