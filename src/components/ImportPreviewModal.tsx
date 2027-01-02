import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  FileUp,
  GitMerge,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import type {
  ImportEntityDiff,
  ImportMode,
  ImportPreviewAnalysis,
} from '../utils/importPreviewEngine';

export interface ImportPreviewModalProps {
  analysis: ImportPreviewAnalysis;
  initialMode?: ImportMode;
  onConfirm: (mode: ImportMode) => void;
  onCancel: () => void;
}

const ENTITY_BADGE_MAP: Record<
  ImportEntityDiff['entityType'],
  { label: string; cls: string }
> = {
  release: {
    label: 'RELEASE',
    cls: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  },
  project: {
    label: 'PROYECTO',
    cls: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800',
  },
  task: {
    label: 'TAREA',
    cls: 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800',
  },
  milestone: {
    label: 'HITO',
    cls: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  },
  note: {
    label: 'NOTA',
    cls: 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700',
  },
  developer: {
    label: 'DEV',
    cls: 'bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800',
  },
};

export const ImportPreviewModal: React.FC<ImportPreviewModalProps> = ({
  analysis,
  initialMode = 'merge',
  onConfirm,
  onCancel,
}) => {
  const [mode, setMode] = useState<ImportMode>(initialMode);
  const [showNewList, setShowNewList] = useState<boolean>(analysis.diffs.length === 0);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onCancel]);

  const { counts, totals, diffs, newEntities, payload } = analysis;

  const categoryRows = [
    { key: 'projects', label: 'Proyectos', data: counts.projects },
    { key: 'items', label: 'Tareas / Hitos', data: counts.items },
    { key: 'developers', label: 'Desarrolladores', data: counts.developers },
    { key: 'notes', label: 'Notas', data: counts.notes },
    { key: 'releases', label: 'Releases', data: counts.releases },
  ].filter((row) => row.data.incoming > 0);

  const extraModules: string[] = [];
  if (counts.commits.incoming > 0) extraModules.push(`${counts.commits.incoming} commits`);
  if (counts.history.incoming > 0) extraModules.push(`${counts.history.incoming} entradas de historial`);
  if (counts.preferences.incomingKeys > 0) {
    extraModules.push(`${counts.preferences.incomingKeys} preferencias`);
  }

  return (
    <div
      data-testid="import-preview-modal"
      className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-[8px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-[#161615] text-[#0C0C09] dark:text-zinc-100 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-3 border-b border-[#E2E2DC] dark:border-zinc-800 bg-[#FAFAF8] dark:bg-[#1B1B19]">
          <div className="flex items-center gap-2 min-w-0">
            <FileUp className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold truncate">
                Previsualización de importación
              </h2>
              <p className="text-[11px] text-[#6B6B66] dark:text-zinc-400 truncate font-mono">
                {payload.fileName} · {payload.format.toUpperCase()}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cerrar previsualización de importación"
            className="p-1 rounded-[5px] text-[#787774] hover:text-[#0C0C09] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {/* Import Mode Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              data-testid="import-mode-merge"
              onClick={() => setMode('merge')}
              className={`p-3 rounded-[7px] border text-left transition cursor-pointer ${
                mode === 'merge'
                  ? 'border-indigo-600 dark:border-indigo-400 bg-indigo-50/70 dark:bg-indigo-950/40 ring-1 ring-indigo-500/40'
                  : 'border-[#DFDFDA] dark:border-zinc-800 bg-white dark:bg-zinc-900/50 hover:border-zinc-400 dark:hover:border-zinc-600'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                  <GitMerge className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  Fusionar con existentes
                </span>
                {mode === 'merge' && (
                  <Check className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                )}
              </div>
              <p className="mt-1 text-[11px] text-[#55544E] dark:text-zinc-400 leading-snug">
                Conserva tus datos actuales, añade los elementos nuevos y actualiza los preexistentes tras validar las diferencias.
              </p>
            </button>

            <button
              type="button"
              data-testid="import-mode-clean"
              onClick={() => setMode('clean')}
              className={`p-3 rounded-[7px] border text-left transition cursor-pointer ${
                mode === 'clean'
                  ? 'border-rose-600 dark:border-rose-400 bg-rose-50/70 dark:bg-rose-950/35 ring-1 ring-rose-500/40'
                  : 'border-[#DFDFDA] dark:border-zinc-800 bg-white dark:bg-zinc-900/50 hover:border-zinc-400 dark:hover:border-zinc-600'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                  <RefreshCw className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                  Importación limpia (Clean)
                </span>
                {mode === 'clean' && (
                  <Check className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                )}
              </div>
              <p className="mt-1 text-[11px] text-[#55544E] dark:text-zinc-400 leading-snug">
                Reemplaza por completo los datos actuales por los del archivo importado sin mezclar ni duplicar.
              </p>
            </button>
          </div>

          {/* Summary KPI Cards */}
          <div
            data-testid="import-summary-counts"
            className="grid grid-cols-3 gap-2.5"
          >
            <div className="rounded-[6px] border border-[#E2E2DC] dark:border-zinc-800 bg-[#FAFAF8] dark:bg-zinc-900/60 px-3 py-2">
              <div className="text-[10px] font-mono uppercase tracking-wider text-[#787774] dark:text-zinc-400">
                A importar
              </div>
              <div
                data-testid="import-count-incoming"
                className="text-lg font-mono font-bold text-[#0C0C09] dark:text-zinc-100"
              >
                {totals.incoming}
              </div>
              <div className="text-[10px] text-[#787774] dark:text-zinc-500">
                elementos en el archivo
              </div>
            </div>

            <div className="rounded-[6px] border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/25 px-3 py-2">
              <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                Nuevos
              </div>
              <div
                data-testid="import-count-added"
                className="text-lg font-mono font-bold text-emerald-700 dark:text-emerald-300"
              >
                {totals.added}
              </div>
              <div className="text-[10px] text-emerald-700/80 dark:text-emerald-400/80">
                no existen aún
              </div>
            </div>

            <div className="rounded-[6px] border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/25 px-3 py-2">
              <div className="text-[10px] font-mono uppercase tracking-wider text-amber-800 dark:text-amber-400">
                Preexistentes
              </div>
              <div
                data-testid="import-count-preexisting"
                className="text-lg font-mono font-bold text-amber-800 dark:text-amber-300"
              >
                {totals.preexisting}
              </div>
              <div className="text-[10px] text-amber-800/80 dark:text-amber-400/80">
                {totals.modified} con cambios · {totals.unchanged} iguales
              </div>
            </div>
          </div>

          {/* Breakdown per category */}
          {categoryRows.length > 0 && (
            <div className="rounded-[6px] border border-[#E2E2DC] dark:border-zinc-800 overflow-hidden text-xs">
              <div className="grid grid-cols-5 px-3 py-1.5 bg-[#F4F4F1] dark:bg-zinc-900 text-[10px] font-mono uppercase tracking-wider text-[#6B6B66] dark:text-zinc-400">
                <span className="col-span-2">Categoría</span>
                <span className="text-right">Archivo</span>
                <span className="text-right">Nuevos</span>
                <span className="text-right">Preexist.</span>
              </div>
              {categoryRows.map((row) => (
                <div
                  key={row.key}
                  className="grid grid-cols-5 px-3 py-1.5 border-t border-[#EAEAE5] dark:border-zinc-800/80 items-center"
                >
                  <span className="col-span-2 font-medium">{row.label}</span>
                  <span className="text-right font-mono">{row.data.incoming}</span>
                  <span className="text-right font-mono text-emerald-700 dark:text-emerald-400">
                    +{row.data.added}
                  </span>
                  <span className="text-right font-mono text-amber-700 dark:text-amber-400">
                    {row.data.preexisting}
                    {row.data.modified > 0 ? ` (${row.data.modified} Δ)` : ''}
                  </span>
                </div>
              ))}
            </div>
          )}

          {extraModules.length > 0 && (
            <div className="text-[11px] text-[#6B6B66] dark:text-zinc-400 px-1">
              También incluye: <span className="font-medium text-[#0C0C09] dark:text-zinc-200">{extraModules.join(' · ')}</span>
            </div>
          )}

          {/* Mode-specific details: Clean Warning OR Merge Diff Viewer */}
          {mode === 'clean' ? (
            <div
              data-testid="import-clean-warning"
              className="rounded-[6px] border border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 p-3 flex items-start gap-2.5 text-xs"
            >
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold text-rose-800 dark:text-rose-200">
                  Se reemplazarán los datos actuales del workspace
                </div>
                <p className="text-[11.5px] text-rose-700 dark:text-rose-300/90 leading-snug">
                  Tus <strong>{totals.currentTotal}</strong> elementos actuales (proyectos, tareas y notas incluidas en el archivo) serán sustituidos por los <strong>{totals.incoming}</strong> elementos de <code>{payload.fileName}</code>.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Diffs list for preexisting modified elements */}
              <div
                data-testid="import-merge-diffs-section"
                className="rounded-[6px] border border-[#E2E2DC] dark:border-zinc-800 overflow-hidden"
              >
                <div className="px-3 py-2 bg-[#FAFAF8] dark:bg-zinc-900 border-b border-[#E2E2DC] dark:border-zinc-800 flex items-center justify-between gap-2">
                  <span className="text-xs font-bold flex items-center gap-1.5">
                    <GitMerge className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>Diferencias en elementos preexistentes ({diffs.length})</span>
                  </span>
                  {diffs.length > 0 && (
                    <span className="text-[10px] font-mono text-amber-700 dark:text-amber-400">
                      Revisa antes de validar
                    </span>
                  )}
                </div>

                {diffs.length === 0 ? (
                  <div className="px-3 py-3 text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50/30 dark:bg-emerald-950/15">
                    No hay diferencias en los elementos preexistentes.
                  </div>
                ) : (
                  <div className="divide-y divide-[#EAEAE5] dark:divide-zinc-800 max-h-60 overflow-y-auto">
                    {diffs.map((diff) => {
                      const badge = ENTITY_BADGE_MAP[diff.entityType];
                      return (
                        <div
                          key={`${diff.entityType}-${diff.id}`}
                          data-testid={`import-diff-item-${diff.entityType}-${diff.id}`}
                          className="px-3 py-2 space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <span
                              className={`px-1 py-0 rounded-[3px] text-[9px] font-mono font-bold border shrink-0 ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                            <span className="text-xs font-semibold break-words">
                              {diff.name}
                            </span>
                            {diff.parentName && (
                              <span className="text-[10.5px] text-[#787774] dark:text-zinc-500 break-words">
                                · {diff.parentName}
                              </span>
                            )}
                          </div>
                          <div className="space-y-1 pl-1">
                            {diff.fields.map((f, idx) => (
                              <div
                                key={`${f.field}-${idx}`}
                                className="flex flex-wrap items-start gap-1.5 text-[11px]"
                              >
                                <span className="font-mono text-[10px] text-[#6B6B66] dark:text-zinc-400 min-w-[66px] pt-0.5 shrink-0">
                                  {f.field}:
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 line-through whitespace-pre-wrap break-words">
                                  {f.before}
                                </span>
                                <ArrowRight className="w-3 h-3 text-[#8A8A84] shrink-0 mt-1" />
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-medium whitespace-pre-wrap break-words">
                                  {f.after}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* New entities collapsible summary */}
              {newEntities.length > 0 && (
                <div className="rounded-[6px] border border-[#E2E2DC] dark:border-zinc-800 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowNewList((prev) => !prev)}
                    className="w-full px-3 py-2 bg-[#FAFAF8] dark:bg-zinc-900 flex items-center justify-between text-xs font-bold cursor-pointer hover:bg-[#F4F4F1] dark:hover:bg-zinc-800/80 transition"
                  >
                    <span className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                      <Plus className="w-3.5 h-3.5" />
                      <span>Elementos nuevos a añadir ({newEntities.length})</span>
                    </span>
                    {showNewList ? (
                      <ChevronDown className="w-3.5 h-3.5 text-[#787774]" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-[#787774]" />
                    )}
                  </button>
                  {showNewList && (
                    <div className="divide-y divide-[#EAEAE5] dark:divide-zinc-800 max-h-44 overflow-y-auto">
                      {newEntities.map((item, idx) => {
                        const badge = ENTITY_BADGE_MAP[item.entityType];
                        return (
                          <div
                            key={`${item.entityType}-${idx}`}
                            className="px-3 py-1.5 flex items-center gap-1.5 text-[11.5px] min-w-0"
                          >
                            <span
                              className={`px-1 py-0 rounded-[3px] text-[9px] font-mono font-bold border shrink-0 ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                            <span className="truncate font-medium">{item.name}</span>
                            {item.parentName && (
                              <span className="text-[10.5px] text-[#787774] dark:text-zinc-500 truncate">
                                · {item.parentName}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="shrink-0 flex items-center justify-end gap-2 px-4 py-3 border-t border-[#E2E2DC] dark:border-zinc-800 bg-[#FAFAF8] dark:bg-[#1B1B19]">
          <button
            type="button"
            data-testid="import-cancel-btn"
            onClick={onCancel}
            className="px-3 py-1.5 rounded-[6px] border border-[#D8D8D2] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 text-xs font-medium cursor-pointer transition"
          >
            Cancelar
          </button>
          <button
            type="button"
            data-testid="import-confirm-btn"
            onClick={() => onConfirm(mode)}
            className={`px-3.5 py-1.5 rounded-[6px] text-xs font-bold text-white cursor-pointer transition shadow-xs inline-flex items-center gap-1.5 ${
              mode === 'clean'
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-indigo-600 hover:bg-indigo-700'
            }`}
          >
            {mode === 'clean' ? (
              <>
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Validar importación limpia</span>
              </>
            ) : (
              <>
                <GitMerge className="w-3.5 h-3.5" />
                <span>
                  {diffs.length > 0
                    ? `Validar y fusionar (${diffs.length} Δ)`
                    : 'Validar y fusionar'}
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
