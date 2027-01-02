import React from 'react';
import {
  AlertTriangle,
  CheckSquare,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Diamond,
  EyeOff,
  FolderKanban,
  GripVertical,
  Lock,
  MessageSquare,
  Rocket,
  Sparkles,
} from 'lucide-react';
import type { ProjectAlertLevel, TaskColor } from '../types/gantt';
import type { SearchPositiveTerm } from '../utils/universalSearchEngine';
import { ALERT_LEVEL_CONFIG, TEAM_BADGE_STYLES } from '../utils/themeTokens';
import { SearchHighlightText } from './PlanSearchMatchOverlay';

const TASK_ICON_TEXT_COLORS: Record<TaskColor, string> = {
  indigo: 'text-indigo-600 dark:text-indigo-400',
  violet: 'text-violet-600 dark:text-violet-400',
  emerald: 'text-emerald-600 dark:text-emerald-400',
  blue: 'text-blue-600 dark:text-blue-400',
  teal: 'text-teal-600 dark:text-teal-400',
  amber: 'text-amber-600 dark:text-amber-400',
  orange: 'text-orange-600 dark:text-orange-400',
  rose: 'text-rose-600 dark:text-rose-400',
  pink: 'text-pink-600 dark:text-pink-400',
  cyan: 'text-cyan-600 dark:text-cyan-400',
  sky: 'text-sky-600 dark:text-sky-400',
  lime: 'text-lime-600 dark:text-lime-400',
  slate: 'text-slate-500 dark:text-slate-400',
};

function resolveTaskIconTextClass(dataTaskColor?: string, badgeBgClass?: string): string {
  if (dataTaskColor && dataTaskColor in TASK_ICON_TEXT_COLORS) {
    return TASK_ICON_TEXT_COLORS[dataTaskColor as TaskColor];
  }
  if (badgeBgClass) {
    const match = badgeBgClass.match(/\bbg-([a-z]+)-/);
    if (match && match[1] in TASK_ICON_TEXT_COLORS) {
      return TASK_ICON_TEXT_COLORS[match[1] as TaskColor];
    }
  }
  return TASK_ICON_TEXT_COLORS.indigo;
}

export interface AlertLevelBadgeProps {
  level: ProjectAlertLevel;
  testId?: string;
  onClick?: (e: React.MouseEvent) => void;
  titleHint?: string;
}

/**
 * Shared Alert Level badge ("Nivel N" with colored dot) used identically by
 * Cronograma (interactive button) and Planificación (static span).
 */
export const AlertLevelBadge: React.FC<AlertLevelBadgeProps> = ({
  level,
  testId,
  onClick,
  titleHint,
}) => {
  const cfg = ALERT_LEVEL_CONFIG[level] ?? ALERT_LEVEL_CONFIG[0];
  const title = titleHint ? `${cfg.title} (${titleHint})` : cfg.title;
  const baseClass = `inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-mono font-bold shrink-0 border ${cfg.className}`;
  const inner = (
    <>
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${cfg.dotColor}`} />
      <span>{cfg.label}</span>
    </>
  );
  if (onClick) {
    return (
      <button
        type="button"
        data-testid={testId}
        data-alert-level={level}
        onClick={onClick}
        className={`${baseClass} cursor-pointer hover:opacity-85 transition`}
        title={title}
        aria-label={cfg.title}
      >
        {inner}
      </button>
    );
  }
  return (
    <span
      data-testid={testId}
      data-alert-level={level}
      className={baseClass}
      title={title}
      aria-label={cfg.title}
    >
      {inner}
    </span>
  );
};

export interface CommentsCountBadgeProps {
  count: number;
  testId?: string;
  onClick?: (e: React.MouseEvent) => void;
  ariaLabel?: string;
}

/**
 * Shared follow-up comments pill (💬 N). With count 0 it only appears on row hover
 * (requires the parent row to have the `group` class). Interactive when onClick is set,
 * static otherwise (e.g. when nested inside another button in Planificación).
 */
export const CommentsCountBadge: React.FC<CommentsCountBadgeProps> = ({
  count,
  testId,
  onClick,
  ariaLabel = 'Seguimiento',
}) => {
  const baseClass = `inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-mono font-bold shrink-0 border transition ${
    count > 0
      ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100'
      : 'opacity-0 group-hover:opacity-75 hover:!opacity-100 bg-white/80 dark:bg-zinc-900 border-[#E2E2DC] dark:border-zinc-700 text-[#6B6B66] dark:text-zinc-400 hover:text-indigo-700 hover:border-indigo-300'
  }`;
  const title =
    count > 0
      ? `${count} comentarios de seguimiento (clic para abrir)`
      : 'Añadir comentario de seguimiento';
  const inner = (
    <>
      <MessageSquare className="w-2.5 h-2.5 shrink-0" />
      {count > 0 && <span>{count}</span>}
    </>
  );
  if (onClick) {
    return (
      <button
        type="button"
        data-testid={testId}
        onClick={onClick}
        className={`${baseClass} cursor-pointer`}
        title={title}
        aria-label={ariaLabel}
      >
        {inner}
      </button>
    );
  }
  return (
    <span data-testid={testId} className={baseClass} title={title} aria-label={ariaLabel}>
      {inner}
    </span>
  );
};

interface RowDragHandleProps {
  testId?: string;
  dataRowDragHandle?: string;
  title?: string;
  draggable?: boolean;
  onMouseDown?: (e: React.MouseEvent) => void;
  onDragStart?: (e: React.DragEvent) => void;
  onDragEnd?: (e: React.DragEvent) => void;
}

/**
 * Shared drag handle grip icon with unified subtle slate color and sizing
 * across Cronograma and Planificación rows.
 */
export const RowDragHandle: React.FC<RowDragHandleProps> = ({
  testId,
  dataRowDragHandle,
  title = 'Arrastrar para reordenar',
  draggable,
  onMouseDown,
  onDragStart,
  onDragEnd,
}) => (
  <span
    data-testid={testId}
    data-row-drag-handle={dataRowDragHandle}
    title={title}
    draggable={draggable}
    onMouseDown={onMouseDown}
    onDragStart={onDragStart}
    onDragEnd={onDragEnd}
    style={draggable ? ({ WebkitUserDrag: 'element' } as React.CSSProperties) : undefined}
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
  style?: React.CSSProperties;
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
  style,
  onClick,
  title,
}) => (
  <button
    type="button"
    data-testid={testId}
    data-collapsed={isCollapsed ? 'true' : 'false'}
    onClick={(e) => {
      e.stopPropagation();
      onClick(e);
    }}
    style={style}
    title={title || (isCollapsed ? 'Expandir' : 'Colapsar')}
    className={`p-1 rounded transition cursor-pointer shrink-0 flex items-center justify-center ${
      variant === 'release'
        ? 'hover:bg-white/10 dark:hover:bg-black/10'
        : 'hover:bg-black/5 dark:hover:bg-white/10'
    } ${colorClassName || ''}`}
  >
    <ChevronRight
      className={`w-4 h-4 transition-transform duration-100 ease-out ${
        isCollapsed ? 'rotate-0' : 'rotate-90'
      }`}
    />
  </button>
);

export interface TreeBranchRailProps {
  testId: string;
  isLastInProject: boolean;
  accentRgb: string;
  /** 'inline' for flex rows (Cronograma), 'overlay' for table cells (Planificación) */
  mode: 'inline' | 'overlay';
}

/**
 * Shared L-shaped / T-shaped tree branch connector centered vertically (top-1/2)
 * so task/milestone rows align identically in Cronograma and Planificación.
 */
export const TreeBranchRail: React.FC<TreeBranchRailProps> = ({
  testId,
  isLastInProject,
  accentRgb,
  mode,
}) => (
  <div
    data-testid={testId}
    data-last-in-project={isLastInProject ? 'true' : 'false'}
    aria-hidden="true"
    className={
      mode === 'overlay'
        ? 'pointer-events-none absolute inset-y-0 left-0 w-9'
        : 'relative self-stretch w-5 shrink-0'
    }
  >
    <span
      className={`absolute top-0 ${isLastInProject ? 'h-1/2' : 'bottom-0'} ${
        mode === 'overlay' ? 'left-[24px]' : 'left-2'
      } w-[2px]`}
      style={{ backgroundColor: `rgba(${accentRgb}, 0.45)` }}
    />
    <span
      className={`absolute top-1/2 ${
        mode === 'overlay' ? 'left-[24px] w-3' : 'left-2 w-2.5'
      } h-[2px]`}
      style={{ backgroundColor: `rgba(${accentRgb}, 0.45)` }}
    />
  </div>
);

export interface EntityIdBadgeProps {
  label: string;
  badgeBgClass: string;
  progress?: number;
  variant?: 'project' | 'task';
  isMilestone?: boolean;
  isExternal?: boolean;
  externalTestId?: string;
  testId?: string;
  dataTaskColor?: string;
  title?: string;
  onClick?: (e: React.MouseEvent) => void;
  highlightTerms?: readonly SearchPositiveTerm[];
}

/**
 * Shared Project / Task / Milestone ID badge with milestone diamond icon
 * and optional EXT chip across Tabla and Cronograma.
 */
export const EntityIdBadge: React.FC<EntityIdBadgeProps> = ({
  label,
  badgeBgClass,
  variant = 'project',
  isMilestone = false,
  isExternal = false,
  externalTestId,
  testId,
  dataTaskColor,
  title,
  onClick,
  highlightTerms,
}) => {
  const isTaskVariant = variant === 'task';
  const taskIconColorCls = resolveTaskIconTextClass(dataTaskColor, badgeBgClass);
  const baseClass = isTaskVariant
    ? 'relative h-6 min-w-[48px] px-1.5 rounded-[4px] overflow-hidden text-[10px] font-mono font-semibold bg-[#F4F4F1] dark:bg-zinc-800/90 text-[#0C0C09] dark:text-zinc-200 border border-[#D4D4CE] dark:border-zinc-700 shrink-0 inline-flex items-center justify-center gap-1'
    : `relative h-7 min-w-[56px] px-2 rounded-[4px] overflow-hidden text-[10.5px] font-mono font-bold text-white shrink-0 inline-flex items-center justify-center gap-1.5 ${badgeBgClass}`;
  const inner = (
    <>
      {!isTaskVariant && !isMilestone && (
        <FolderKanban className="w-3 h-3 shrink-0 opacity-95" aria-hidden="true" />
      )}
      {isTaskVariant && !isMilestone && (
        <CheckSquare className={`w-3 h-3 shrink-0 ${taskIconColorCls}`} aria-hidden="true" />
      )}
      {isMilestone && (
        <Diamond
          className={`w-2.5 h-2.5 fill-current shrink-0 relative z-10 ${
            isTaskVariant ? taskIconColorCls : ''
          }`}
          aria-hidden="true"
        />
      )}
      {highlightTerms && highlightTerms.length > 0 ? (
        <SearchHighlightText
          text={label}
          terms={highlightTerms}
          markClassName={
            isTaskVariant
              ? 'bg-amber-200/95 dark:bg-amber-500/45 text-inherit rounded-[2px] px-0.5 font-bold'
              : 'bg-amber-300 text-[#0C0C09] rounded-[2px] px-0.5 font-bold'
          }
        />
      ) : (
        label
      )}
    </>
  );

  const badgeEl = onClick ? (
    <button
      type="button"
      data-testid={testId}
      data-task-color={dataTaskColor}
      onClick={onClick}
      className={`${baseClass} hover:opacity-85 transition cursor-pointer`}
      title={title}
    >
      {inner}
    </button>
  ) : (
    <span
      data-testid={testId}
      data-task-color={dataTaskColor}
      className={baseClass}
      title={title}
    >
      {inner}
    </span>
  );

  if (isMilestone && isExternal) {
    return (
      <div className="flex items-center gap-1 shrink-0">
        {badgeEl}
        <span
          data-testid={externalTestId}
          title="Hito externo (no pertenece a la release)"
          className="px-1 py-0.5 rounded text-[8.5px] font-mono font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30 shrink-0"
        >
          EXT
        </span>
      </div>
    );
  }

  return badgeEl;
};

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

export interface ReleaseRowHeaderProps {
  releaseId: string;
  releaseCode: string;
  releaseName?: string;
  isCollapsed: boolean;
  showToggle?: boolean;
  onToggleCollapse: () => void;
  toggleTestId: string;
  codeBadgeTestId?: string;
  nameTestId?: string;
  violationsCount: number;
  violationsTestId: string;
  projectsCount: number;
  tasksCount: number;
  projCountTestId: string;
  hiddenChildrenCount?: number;
  isShowingHiddenKids?: boolean;
  expandHiddenTestId?: string;
  onToggleExpandHidden?: () => void;
  areProjectsCollapsed?: boolean;
  onToggleProjectsCollapse?: () => void;
  projectsCollapseTestId?: string;
  onToggleHideRelease?: (releaseId: string) => void;
  hideTestId?: string;
  isFocused?: boolean;
  onToggleFocusRelease?: () => void;
  focusTestId?: string;
  allowWrapName?: boolean;
  highlightTerms?: readonly SearchPositiveTerm[];
  searchMatchSlot?: React.ReactNode;
  style?: React.CSSProperties;
  className?: string;
}

/**
 * Unified Release header bar rendered identically in Cronograma (GanttWorkspace)
 * and Planificación (ReportsView):
 * [Chevron] [Code] [Truncated Name] [SearchMatch] [Violations] [Proj Count] [+N Proyectos] [Hover Hide/Focus]
 */
export const ReleaseRowHeader: React.FC<ReleaseRowHeaderProps> = ({
  releaseId,
  releaseCode,
  releaseName,
  isCollapsed,
  showToggle = true,
  onToggleCollapse,
  toggleTestId,
  codeBadgeTestId,
  nameTestId,
  violationsCount,
  violationsTestId,
  projectsCount,
  tasksCount,
  projCountTestId,
  hiddenChildrenCount = 0,
  isShowingHiddenKids = false,
  expandHiddenTestId,
  onToggleExpandHidden,
  areProjectsCollapsed = false,
  onToggleProjectsCollapse,
  projectsCollapseTestId,
  onToggleHideRelease,
  hideTestId,
  isFocused = false,
  onToggleFocusRelease,
  focusTestId,
  allowWrapName = false,
  highlightTerms,
  searchMatchSlot,
  style,
  className = '',
}) => {
  const showName = Boolean(releaseName && releaseName !== releaseCode);

  return (
    <div
      style={style}
      className={`flex items-center gap-2 pl-1 min-w-0 ${allowWrapName ? 'py-1' : 'overflow-hidden'} ${className}`}
    >
      {showToggle && (
        <RowCollapseChevron
          testId={toggleTestId}
          isCollapsed={isCollapsed}
          variant="release"
          onClick={onToggleCollapse}
        />
      )}
      <span
        data-testid={codeBadgeTestId}
        className="inline-flex items-center gap-1 font-mono text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-white/20 dark:bg-black/10 shrink-0"
      >
        <Rocket className="w-3 h-3 text-emerald-400 dark:text-emerald-600 shrink-0" aria-hidden="true" />
        <SearchHighlightText
          text={releaseCode}
          terms={highlightTerms}
          markClassName="bg-amber-300 text-[#0C0C09] rounded-[2px] px-0.5 font-bold"
        />
      </span>
      {showName ? (
        <span
          data-testid={nameTestId}
          className={`flex-1 min-w-0 font-bold text-xs select-none ${
            allowWrapName ? 'whitespace-normal break-words leading-snug' : 'truncate'
          }`}
          title={releaseName}
        >
          <SearchHighlightText
            text={releaseName || ''}
            terms={highlightTerms}
            markClassName="bg-amber-300 text-[#0C0C09] rounded-[2px] px-0.5 font-bold"
          />
        </span>
      ) : (
        <span className="flex-1 min-w-0" />
      )}

      {searchMatchSlot}

      <ReleaseHeaderBadges
        violationsCount={violationsCount}
        violationsTestId={violationsTestId}
        projectsCount={projectsCount}
        tasksCount={tasksCount}
        projCountTestId={projCountTestId}
      />

      {expandHiddenTestId && onToggleExpandHidden && hiddenChildrenCount > 0 && (
        <FilteredContextExpandPill
          testId={expandHiddenTestId}
          hiddenCount={hiddenChildrenCount}
          isShowingHidden={isShowingHiddenKids}
          childKind="project"
          variant="release"
          onToggle={onToggleExpandHidden}
        />
      )}

      {onToggleProjectsCollapse && projectsCount > 0 && (
        <button
          type="button"
          data-testid={projectsCollapseTestId}
          onClick={(e) => {
            e.stopPropagation();
            onToggleProjectsCollapse();
          }}
          className={`p-1 rounded-[2px] flex items-center justify-center bg-white/20 hover:bg-white/30 text-white dark:bg-black/10 dark:hover:bg-black/20 dark:text-black transition-opacity cursor-pointer shrink-0 ${
            areProjectsCollapsed
              ? 'opacity-100 ring-1 ring-white/40 dark:ring-black/30'
              : 'opacity-0 group-hover/release:opacity-100 focus-visible:opacity-100'
          }`}
          title={
            areProjectsCollapsed
              ? `Expandir tareas de los proyectos de ${releaseCode} (Shift + →)`
              : `Colapsar tareas de los proyectos de ${releaseCode} (Shift + →)`
          }
          aria-label={
            areProjectsCollapsed
              ? `Expandir tareas de los proyectos de ${releaseCode}`
              : `Colapsar tareas de los proyectos de ${releaseCode}`
          }
        >
          {areProjectsCollapsed ? (
            <ChevronsUpDown className="w-3.5 h-3.5" />
          ) : (
            <ChevronsDownUp className="w-3.5 h-3.5" />
          )}
        </button>
      )}

      {onToggleHideRelease && (
        <button
          type="button"
          data-testid={hideTestId}
          onClick={(e) => {
            e.stopPropagation();
            onToggleHideRelease(releaseId);
          }}
          className="p-1 rounded-[2px] flex items-center justify-center bg-white/20 hover:bg-white/30 text-white dark:bg-black/10 dark:hover:bg-black/20 dark:text-black transition-opacity opacity-0 group-hover/release:opacity-100 focus-visible:opacity-100 cursor-pointer shrink-0"
          title={`Ocultar release ${releaseCode} y todos sus proyectos asociados`}
          aria-label={`Ocultar release ${releaseCode}`}
        >
          <EyeOff className="w-3.5 h-3.5" />
        </button>
      )}

      {onToggleFocusRelease && (
        <button
          type="button"
          data-testid={focusTestId}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFocusRelease();
          }}
          className={`p-1 rounded-[2px] flex items-center justify-center transition-opacity cursor-pointer shrink-0 ${
            isFocused
              ? 'opacity-100 bg-amber-400 text-black font-bold ring-2 ring-amber-300 shadow-xs'
              : 'opacity-0 group-hover/release:opacity-100 focus-visible:opacity-100 bg-white/20 hover:bg-white/30 text-white dark:bg-black/10 dark:hover:bg-black/20 dark:text-black'
          }`}
          title={
            isFocused
              ? `Salir de la modalidad enfoque de ${releaseCode} (clic o tecla ESC)`
              : `Enfocar release ${releaseCode} y sus proyectos`
          }
          aria-label={
            isFocused
              ? `Salir de enfoque ${releaseCode}`
              : `Enfocar release ${releaseCode}`
          }
        >
          <Sparkles className={`w-3.5 h-3.5 ${isFocused ? 'text-black fill-current' : 'text-amber-300'}`} />
        </button>
      )}
    </div>
  );
};

export interface ProjectRowHeaderProps {
  multiSelectSlot?: React.ReactNode;
  showDragHandle?: boolean;
  dragTestId?: string;
  dragTitle?: string;
  onDragMouseDown?: (e: React.MouseEvent) => void;
  showCollapseToggle?: boolean;
  isCollapsed: boolean;
  collapseTestId?: string;
  collapseColorHex?: string;
  collapseTitle?: string;
  onToggleCollapse?: () => void;
  idBadge: EntityIdBadgeProps;
  nameSlot: React.ReactNode;
  trailingSlot?: React.ReactNode;
  hiddenChildrenCount?: number;
  isShowingHiddenKids?: boolean;
  expandHiddenTestId?: string;
  onToggleExpandHidden?: () => void;
  isContext?: boolean;
  contextBadgeTestId?: string;
  style?: React.CSSProperties;
  className?: string;
}

/**
 * Single unified Project row header component shared by Cronograma (GanttWorkspace)
 * and Planificación (ReportsView). Guarantees identical left-to-right alignment:
 * [DragHandle] [CollapseChevron (or 24px spacer)] [EntityIdBadge] [Name] [Trailing] [+N subtareas]
 */
export const ProjectRowHeader: React.FC<ProjectRowHeaderProps> = ({
  multiSelectSlot,
  showDragHandle = true,
  dragTestId,
  dragTitle = 'Arrastra para mover o reordenar el proyecto',
  onDragMouseDown,
  showCollapseToggle = true,
  isCollapsed,
  collapseTestId,
  collapseColorHex,
  collapseTitle,
  onToggleCollapse,
  idBadge,
  nameSlot,
  trailingSlot,
  hiddenChildrenCount = 0,
  isShowingHiddenKids = false,
  expandHiddenTestId,
  onToggleExpandHidden,
  isContext = false,
  contextBadgeTestId,
  style,
  className = '',
}) => (
  <div
    style={style}
    className={`h-full min-h-0 flex items-center gap-2 pl-1 min-w-0 ${className}`}
  >
    {multiSelectSlot}

    {showDragHandle ? (
      <RowDragHandle
        testId={dragTestId}
        title={dragTitle}
        onMouseDown={onDragMouseDown}
      />
    ) : (
      <span className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
    )}

    {showCollapseToggle && onToggleCollapse ? (
      <RowCollapseChevron
        testId={collapseTestId}
        isCollapsed={isCollapsed}
        variant="project"
        style={collapseColorHex ? { color: collapseColorHex } : undefined}
        onClick={onToggleCollapse}
        title={collapseTitle}
      />
    ) : (
      <span className="w-6 h-6 shrink-0" aria-hidden="true" />
    )}

    <EntityIdBadge {...idBadge} />

    {nameSlot}

    {trailingSlot}

    {expandHiddenTestId && onToggleExpandHidden && hiddenChildrenCount > 0 && (
      <FilteredContextExpandPill
        testId={expandHiddenTestId}
        hiddenCount={hiddenChildrenCount}
        isShowingHidden={isShowingHiddenKids}
        childKind="subtask"
        variant="project"
        onToggle={onToggleExpandHidden}
      />
    )}

    {isContext && (
      <span
        data-testid={contextBadgeTestId}
        className="px-1.5 py-0 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 font-mono text-[9px] font-semibold shrink-0"
      >
        contexto
      </span>
    )}
  </div>
);

export interface TaskRowHeaderProps {
  treeRail?: {
    testId: string;
    isLastInProject: boolean;
    accentRgb: string;
  };
  multiSelectSlot?: React.ReactNode;
  showDragHandle?: boolean;
  dragTestId?: string;
  dataRowDragHandle?: string;
  dragTitle?: string;
  draggable?: boolean;
  onDragMouseDown?: (e: React.MouseEvent) => void;
  onDragStart?: (e: React.DragEvent) => void;
  onDragEnd?: (e: React.DragEvent) => void;
  idBadge?: EntityIdBadgeProps;
  nameSlot: React.ReactNode;
  trailingSlot?: React.ReactNode;
  isContext?: boolean;
  contextBadgeTestId?: string;
  style?: React.CSSProperties;
  className?: string;
}

/**
 * Single unified Task / Milestone row header component shared by Cronograma (GanttWorkspace)
 * and Planificación (ReportsView). Uses inline TreeBranchRail in both views so the rail,
 * drag handle, ID badge, and task name sit at identical X coordinates across both pages.
 */
export const TaskRowHeader: React.FC<TaskRowHeaderProps> = ({
  treeRail,
  multiSelectSlot,
  showDragHandle = true,
  dragTestId,
  dataRowDragHandle,
  dragTitle = 'Arrastra para mover o reordenar la tarea',
  draggable,
  onDragMouseDown,
  onDragStart,
  onDragEnd,
  idBadge,
  nameSlot,
  trailingSlot,
  isContext = false,
  contextBadgeTestId,
  style,
  className = '',
}) => (
  <div
    style={style}
    className={`h-full min-h-0 flex items-center gap-2 ${
      treeRail ? 'pl-7' : 'pl-1'
    } min-w-0 ${className}`}
  >
    {treeRail && (
      <TreeBranchRail
        testId={treeRail.testId}
        isLastInProject={treeRail.isLastInProject}
        accentRgb={treeRail.accentRgb}
        mode="inline"
      />
    )}

    {multiSelectSlot}

    {showDragHandle ? (
      <RowDragHandle
        testId={dragTestId}
        dataRowDragHandle={dataRowDragHandle}
        title={dragTitle}
        draggable={draggable}
        onMouseDown={onDragMouseDown}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
      />
    ) : (
      <span className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
    )}

    {idBadge && <EntityIdBadge {...idBadge} variant={idBadge.variant ?? 'task'} />}

    {nameSlot}

    {trailingSlot}

    {isContext && (
      <span
        data-testid={contextBadgeTestId}
        className="px-1.5 py-0 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 font-mono text-[9px] font-semibold shrink-0"
      >
        contexto
      </span>
    )}
  </div>
);

export interface ProjectItemsCountBadgeProps {
  itemsCount: number;
  tasksCount?: number;
  milestonesCount?: number;
  groupBadgeBgClass: string;
  testId?: string;
}

export const ProjectItemsCountBadge: React.FC<ProjectItemsCountBadgeProps> = ({
  itemsCount,
  tasksCount,
  milestonesCount,
  groupBadgeBgClass,
  testId,
}) => (
  <span
    data-testid={testId}
    className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono border shrink-0 ${groupBadgeBgClass}`}
    title={
      tasksCount !== undefined && milestonesCount !== undefined
        ? `${tasksCount} tarea(s) y ${milestonesCount} hito(s)`
        : `${itemsCount} ítem(s)`
    }
  >
    {itemsCount} ítems
  </span>
);

export interface ProjectInlineTrailingBadgesProps {
  projectId: string;
  locked?: boolean;
  alertLevel?: ProjectAlertLevel;
  showAlertBadge?: boolean;
  onClickAlert?: (e: React.MouseEvent) => void;
  alertTitleHint?: string;
  commentsCount?: number;
  showCommentsBadge?: boolean;
  onClickComments?: (e: React.MouseEvent) => void;
  itemsCount: number;
  tasksCount?: number;
  milestonesCount?: number;
  groupBadgeBgClass: string;
  extraBeforeCount?: React.ReactNode;
  extraAfterCount?: React.ReactNode;
}

/**
 * Shared Project inline trailing badges (lock, alert level, comments count, items count)
 * reused identically by Cronograma (GanttWorkspace) and Notas hierarchy (NotionNotesSidebar).
 */
export const ProjectInlineTrailingBadges: React.FC<ProjectInlineTrailingBadgesProps> = ({
  projectId,
  locked = false,
  alertLevel = 0,
  showAlertBadge = true,
  onClickAlert,
  alertTitleHint,
  commentsCount = 0,
  showCommentsBadge = true,
  onClickComments,
  itemsCount,
  tasksCount,
  milestonesCount,
  groupBadgeBgClass,
  extraBeforeCount,
  extraAfterCount,
}) => (
  <>
    {locked && (
      <span
        data-project-locked="true"
        title="Proyecto bloqueado en el cronograma (clic derecho para desbloquear)"
        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[3px] text-[9px] font-semibold bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/40 shrink-0"
      >
        <Lock className="w-2.5 h-2.5 shrink-0" />
      </span>
    )}

    {showAlertBadge && (
      <AlertLevelBadge
        level={alertLevel}
        testId={`project-alert-badge-${projectId}`}
        titleHint={alertTitleHint}
        onClick={onClickAlert}
      />
    )}

    {showCommentsBadge && (
      <CommentsCountBadge
        count={commentsCount}
        testId={`project-comments-badge-${projectId}`}
        ariaLabel="Seguimiento del proyecto"
        onClick={onClickComments}
      />
    )}

    {extraBeforeCount}

    <ProjectItemsCountBadge
      itemsCount={itemsCount}
      tasksCount={tasksCount}
      milestonesCount={milestonesCount}
      groupBadgeBgClass={groupBadgeBgClass}
      testId={`project-items-count-badge-${projectId}`}
    />

    {extraAfterCount}
  </>
);

export interface TeamAssigneeBadgeProps {
  assignee: string;
  colorKey: TaskColor;
  testId?: string;
}

export const TeamAssigneeBadge: React.FC<TeamAssigneeBadgeProps> = ({
  assignee,
  colorKey,
  testId,
}) => {
  const style = TEAM_BADGE_STYLES[colorKey] || TEAM_BADGE_STYLES.indigo;
  return (
    <span
      data-testid={testId}
      data-assignee-badge={assignee}
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[2px] text-[10px] font-mono font-medium truncate max-w-[120px] shrink-0 border ${style.container}`}
      title={`Equipo / Responsable: ${assignee}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.dot}`} />
      <span className="truncate">{assignee}</span>
    </span>
  );
};

export interface TaskInlineTrailingBadgesProps {
  itemId: string;
  alertLevel?: ProjectAlertLevel;
  showAlertBadge?: boolean;
  onClickAlert?: (e: React.MouseEvent) => void;
  alertTitleHint?: string;
  commentsCount?: number;
  showCommentsBadge?: boolean;
  onClickComments?: (e: React.MouseEvent) => void;
  hidden?: boolean;
  releaseCode?: string;
  showReleaseBadge?: boolean;
  isCritical?: boolean;
  showCriticalBadge?: boolean;
  hasConflict?: boolean;
  conflictMessage?: string;
  onClickConflict?: (e: React.MouseEvent) => void;
  duplicateWarningTitle?: string;
  onClickDuplicate?: (e: React.MouseEvent) => void;
  releaseViolationBadge?: {
    daysLate: number;
    milestoneCode: string;
    title: string;
  };
  assignee?: string;
  assigneeColorKey?: TaskColor;
  showAssigneeBadge?: boolean;
  extraTrailing?: React.ReactNode;
}

/**
 * Shared Task / Milestone inline trailing badges (alert level, comments, hidden,
 * release code, critical, conflict/duplicate/violation warnings, team assignee)
 * reused identically by Cronograma (GanttWorkspace) and Notas hierarchy (NotionNotesSidebar).
 */
export const TaskInlineTrailingBadges: React.FC<TaskInlineTrailingBadgesProps> = ({
  itemId,
  alertLevel = 0,
  showAlertBadge = true,
  onClickAlert,
  alertTitleHint,
  commentsCount = 0,
  showCommentsBadge = true,
  onClickComments,
  hidden = false,
  releaseCode,
  showReleaseBadge = true,
  isCritical = false,
  showCriticalBadge = true,
  hasConflict = false,
  conflictMessage,
  onClickConflict,
  duplicateWarningTitle,
  onClickDuplicate,
  releaseViolationBadge,
  assignee,
  assigneeColorKey = 'indigo',
  showAssigneeBadge = true,
  extraTrailing,
}) => (
  <>
    {showAlertBadge && alertLevel > 0 && (
      <AlertLevelBadge
        level={alertLevel}
        testId={`task-alert-badge-${itemId}`}
        titleHint={alertTitleHint}
        onClick={onClickAlert}
      />
    )}
    {showCommentsBadge && (
      <CommentsCountBadge
        count={commentsCount}
        testId={`task-comments-badge-${itemId}`}
        ariaLabel="Seguimiento del elemento"
        onClick={onClickComments}
      />
    )}
    {hidden && (
      <span
        data-testid={`task-hidden-badge-${itemId}`}
        title="Oculta del diagrama de cronograma"
        className="px-1 py-0.5 rounded-[2px] bg-zinc-200/80 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 text-[9px] font-mono shrink-0 border border-zinc-300 dark:border-zinc-700"
      >
        Oculta
      </span>
    )}
    {showReleaseBadge && releaseCode && (
      <span
        data-testid={`task-release-badge-${itemId}`}
        title={`Release asociada: ${releaseCode}`}
        className="px-1.5 py-0.5 rounded-[2px] text-[9px] font-mono font-semibold shrink-0 border bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700"
      >
        {releaseCode}
      </span>
    )}
    {showCriticalBadge && isCritical && (
      <span
        title="En Ruta Crítica (Slack = 0)"
        className="px-1 py-0.5 rounded-[2px] bg-[#DC2626]/10 text-[#DC2626] text-[9px] font-mono font-bold shrink-0 border border-[#DC2626]/20"
      >
        CRÍT
      </span>
    )}
    {hasConflict &&
      (onClickConflict ? (
        <button
          type="button"
          draggable={false}
          data-testid={`task-conflict-warning-${itemId}`}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={onClickConflict}
          title={conflictMessage}
          className="text-[#DC2626] hover:bg-rose-500/10 rounded p-0.5 transition cursor-pointer shrink-0"
        >
          <AlertTriangle className="w-3.5 h-3.5" />
        </button>
      ) : (
        <span
          data-testid={`task-conflict-warning-${itemId}`}
          title={conflictMessage}
          className="text-[#DC2626] rounded p-0.5 shrink-0 inline-flex items-center"
        >
          <AlertTriangle className="w-3.5 h-3.5" />
        </span>
      ))}
    {duplicateWarningTitle &&
      (onClickDuplicate ? (
        <button
          type="button"
          draggable={false}
          data-testid={`task-duplicate-warning-${itemId}`}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={onClickDuplicate}
          title={duplicateWarningTitle}
          aria-label="Ver warning de posible duplicado"
          className="p-0.5 rounded text-amber-600 dark:text-amber-400 hover:bg-amber-500/15 transition cursor-pointer shrink-0"
        >
          <AlertTriangle className="w-3.5 h-3.5" />
        </button>
      ) : (
        <span
          data-testid={`task-duplicate-warning-${itemId}`}
          title={duplicateWarningTitle}
          aria-label="Posible duplicado"
          className="p-0.5 rounded text-amber-600 dark:text-amber-400 shrink-0 inline-flex items-center"
        >
          <AlertTriangle className="w-3.5 h-3.5" />
        </span>
      ))}
    {releaseViolationBadge && (
      <span
        data-testid={`task-release-violation-${itemId}`}
        title={releaseViolationBadge.title}
        className="px-1.5 py-0.5 rounded-[2px] bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-700 text-[9px] font-mono font-bold flex items-center gap-1 shrink-0"
      >
        <AlertTriangle className="w-2.5 h-2.5 text-amber-600" />
        <span>
          +{releaseViolationBadge.daysLate}d {releaseViolationBadge.milestoneCode}
        </span>
      </span>
    )}
    {showAssigneeBadge && assignee && (
      <TeamAssigneeBadge
        assignee={assignee}
        colorKey={assigneeColorKey}
        testId={`task-assignee-badge-${itemId}`}
      />
    )}
    {extraTrailing}
  </>
);
