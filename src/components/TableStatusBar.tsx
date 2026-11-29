import React from 'react';
import { X } from 'lucide-react';
import {
  DEFAULT_GANTT_SEARCH_FIELDS,
  GanttSearchFieldsConfig,
  SEARCH_FIELD_LABELS,
  isDefaultSearchFields,
} from './SearchFilterBar';

export interface TableStatusCounts {
  matchedReleases: number;
  totalReleases: number;
  matchedProjects: number;
  totalProjects: number;
  matchedTasks: number;
  totalTasks: number;
  matchedMilestones: number;
  totalMilestones: number;
}

export interface TableStatusFilterChip {
  key: string;
  label: string;
  onClear: () => void;
}

export interface TableStatusFilterControls {
  searchQuery: string;
  onClearSearchQuery: () => void;
  excludeQuery: string;
  onClearExcludeQuery: () => void;
  searchFields: GanttSearchFieldsConfig;
  onResetSearchFields: () => void;
  selectedType?: string;
  onClearType?: () => void;
  selectedPlatform: string;
  onClearPlatform: () => void;
  selectedAlert: string | number;
  onClearAlert: () => void;
  selectedRelease: string;
  onClearRelease: () => void;
  selectedTeam: string;
  onClearTeam: () => void;
  selectedTag: string;
  onClearTag: () => void;
  showParentsOnFilter?: boolean;
  onClearShowParents?: () => void;
  showSubtasksOnFilter?: boolean;
  onClearShowSubtasks?: () => void;
  onClearAll: () => void;
}

export function buildActiveStatusFilterChips(
  controls: TableStatusFilterControls
): TableStatusFilterChip[] {
  const chips: TableStatusFilterChip[] = [];

  if (controls.searchQuery.trim()) {
    chips.push({
      key: 'query',
      label: `Contiene: "${controls.searchQuery.trim()}"`,
      onClear: controls.onClearSearchQuery,
    });
  }
  if (controls.excludeQuery.trim()) {
    chips.push({
      key: 'exclude',
      label: `No contiene: "${controls.excludeQuery.trim()}"`,
      onClear: controls.onClearExcludeQuery,
    });
  }
  if (controls.selectedTeam !== 'all') {
    chips.push({
      key: 'team',
      label: `Equipo: ${controls.selectedTeam}`,
      onClear: controls.onClearTeam,
    });
  }
  if (controls.selectedTag !== 'all') {
    chips.push({
      key: 'tag',
      label: `Etiqueta: #${controls.selectedTag}`,
      onClear: controls.onClearTag,
    });
  }
  if (!isDefaultSearchFields(controls.searchFields)) {
    const activeFields = (
      Object.keys(controls.searchFields) as (keyof GanttSearchFieldsConfig)[]
    )
      .filter((k) => controls.searchFields[k])
      .map((k) => SEARCH_FIELD_LABELS[k]);
    chips.push({
      key: 'fields',
      label: `En: ${activeFields.join(', ')}`,
      onClear: controls.onResetSearchFields,
    });
  }
  if (controls.selectedType && controls.selectedType !== 'all' && controls.onClearType) {
    chips.push({
      key: 'type',
      label: `Tipo: ${controls.selectedType}`,
      onClear: controls.onClearType,
    });
  }
  if (controls.selectedPlatform !== 'all') {
    chips.push({
      key: 'platform',
      label: `Plataforma: ${controls.selectedPlatform}`,
      onClear: controls.onClearPlatform,
    });
  }
  if (controls.selectedAlert !== 'all') {
    chips.push({
      key: 'alert',
      label: `Alerta: Nivel ${controls.selectedAlert}`,
      onClear: controls.onClearAlert,
    });
  }
  if (controls.selectedRelease !== 'all') {
    chips.push({
      key: 'release',
      label: `Release: ${controls.selectedRelease}`,
      onClear: controls.onClearRelease,
    });
  }
  if (controls.showParentsOnFilter && controls.onClearShowParents) {
    chips.push({
      key: 'parents',
      label: '+ Padres',
      onClear: controls.onClearShowParents,
    });
  }
  if (controls.showSubtasksOnFilter && controls.onClearShowSubtasks) {
    chips.push({
      key: 'subtasks',
      label: '+ Subtareas',
      onClear: controls.onClearShowSubtasks,
    });
  }

  return chips;
}

interface TableStatusBarProps {
  testId: string;
  countsTestId: string;
  filtersTestId: string;
  counts?: TableStatusCounts;
  simpleCountLabel?: { label: string; value: string };
  contextExpandedCount?: number;
  contextCountTestId?: string;
  filterControls: TableStatusFilterControls;
  switchViewHint: string;
}

export const TableStatusBar: React.FC<TableStatusBarProps> = ({
  testId,
  countsTestId,
  filtersTestId,
  counts,
  simpleCountLabel,
  contextExpandedCount = 0,
  contextCountTestId,
  filterControls,
  switchViewHint,
}) => {
  const statusFilters = buildActiveStatusFilterChips(filterControls);

  const renderCounts = () => {
    if (!counts) {
      if (!simpleCountLabel) return null;
      return (
        <span className="shrink-0">
          {`${simpleCountLabel.label}: `}
          <strong className="text-[#0C0C09] dark:text-zinc-200">
            {simpleCountLabel.value}
          </strong>
        </span>
      );
    }

    const totalRecords =
      counts.totalReleases + counts.totalProjects + counts.totalTasks + counts.totalMilestones;
    const matchedRecords =
      counts.matchedReleases +
      counts.matchedProjects +
      counts.matchedTasks +
      counts.matchedMilestones;

    const isFilteredCounts =
      matchedRecords !== totalRecords ||
      counts.matchedReleases !== counts.totalReleases ||
      counts.matchedProjects !== counts.totalProjects ||
      counts.matchedTasks !== counts.totalTasks ||
      counts.matchedMilestones !== counts.totalMilestones;

    const fmt = (m: number, t: number, singular: string, plural: string) => {
      const label = (isFilteredCounts ? m : t) === 1 ? singular : plural;
      const changed = isFilteredCounts && m !== t;
      return (
        <span className="shrink-0">
          <strong
            className={
              changed
                ? 'text-indigo-700 dark:text-indigo-300'
                : 'text-[#0C0C09] dark:text-zinc-200'
            }
          >
            {isFilteredCounts ? `${m}/${t}` : `${t}`}
          </strong>{' '}
          {label}
        </span>
      );
    };

    return (
      <div
        data-testid={countsTestId}
        className="flex flex-wrap items-center gap-2 shrink-0"
      >
        {fmt(counts.matchedReleases, counts.totalReleases, 'release', 'releases')}
        <span className="opacity-40">·</span>
        {fmt(counts.matchedProjects, counts.totalProjects, 'proyecto', 'proyectos')}
        <span className="opacity-40">·</span>
        {fmt(counts.matchedTasks, counts.totalTasks, 'tarea', 'tareas')}
        <span className="opacity-40">·</span>
        {fmt(counts.matchedMilestones, counts.totalMilestones, 'hito', 'hitos')}
        <span className="opacity-40">·</span>
        <span className="shrink-0">
          Total:{' '}
          <strong
            className={
              isFilteredCounts && matchedRecords !== totalRecords
                ? 'text-indigo-700 dark:text-indigo-300'
                : 'text-[#0C0C09] dark:text-zinc-200'
            }
          >
            {isFilteredCounts ? `${matchedRecords}/${totalRecords}` : `${totalRecords}`}
          </strong>
        </span>
      </div>
    );
  };

  return (
    <div
      data-testid={testId}
      className="sticky bottom-0 z-30 flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-[#F4F4F1] dark:bg-zinc-900 border-t border-[#0C0C09] dark:border-zinc-800 text-[10px] font-mono text-[#6B6B66] dark:text-zinc-400 shrink-0 select-none"
    >
      <div className="flex flex-wrap items-center gap-3 min-w-0">
        <span className="flex items-center gap-1 font-semibold text-[#0C0C09] dark:text-zinc-300 shrink-0">
          <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
          <span>Listo</span>
        </span>

        {renderCounts()}

        {contextExpandedCount > 0 && (
          <span
            data-testid={contextCountTestId}
            className="shrink-0 text-indigo-700 dark:text-indigo-300 font-semibold"
          >
            {`+${contextExpandedCount} de contexto`}
          </span>
        )}

        {statusFilters.length > 0 && (
          <div
            data-testid={filtersTestId}
            className="flex flex-wrap items-center gap-1 min-w-0"
          >
            <span className="text-[#6B6B66] dark:text-zinc-500">Filtros:</span>
            {statusFilters.map((f) => (
              <span
                key={f.key}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-[10px] leading-none"
              >
                <span>{f.label}</span>
                <button
                  type="button"
                  onClick={f.onClear}
                  className="hover:text-rose-600 cursor-pointer"
                  title={`Quitar ${f.label}`}
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={filterControls.onClearAll}
              className="ml-0.5 text-[10px] font-sans font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
            >
              Limpiar
            </button>
          </div>
        )}
      </div>

      <div className="hidden sm:flex items-center gap-3 shrink-0 text-[10px]">
        <span>{switchViewHint}</span>
        <span>/: Buscar</span>
        <span>↑↓: Navegar</span>
      </div>
    </div>
  );
};

export { DEFAULT_GANTT_SEARCH_FIELDS };
