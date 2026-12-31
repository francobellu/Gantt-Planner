import React, { useState } from 'react';
import { GitMerge, X } from 'lucide-react';
import {
  GanttProject,
  ProjectAlertLevel,
  ProjectPlatform,
  Release,
} from '../types/gantt';
import {
  MergeProjectsOverrides,
  normalizePlatform,
  ProjectMergeConflicts,
} from '../utils/ganttEngine';

interface MergeProjectModalProps {
  sourceProject: GanttProject;
  targetProject: GanttProject;
  conflicts: ProjectMergeConflicts;
  releases: Release[];
  onConfirm: (overrides: MergeProjectsOverrides) => void;
  onCancel: () => void;
}

const ALERT_LABELS: Record<ProjectAlertLevel, string> = {
  0: '0 — Normal',
  1: '1 — Baja',
  2: '2 — Media',
  3: '3 — Alta',
};

export const MergeProjectModal: React.FC<MergeProjectModalProps> = ({
  sourceProject,
  targetProject,
  conflicts,
  releases,
  onConfirm,
  onCancel,
}) => {
  const [releaseId, setReleaseId] = useState<string | undefined>(targetProject.releaseId);
  const [platform, setPlatform] = useState<ProjectPlatform>(
    normalizePlatform(targetProject.platform) || 'iOS/Android'
  );
  const [alertLevel, setAlertLevel] = useState<ProjectAlertLevel>(
    (targetProject.alertLevel ?? 0) as ProjectAlertLevel
  );
  const [skipDuplicateGenericTasks, setSkipDuplicateGenericTasks] = useState<boolean>(true);

  const srcRelLabel =
    releases.find((r) => r.id === sourceProject.releaseId)?.code || 'Sin release';
  const tgtRelLabel =
    releases.find((r) => r.id === targetProject.releaseId)?.code || 'Sin release';
  const srcPlatform = normalizePlatform(sourceProject.platform) || 'iOS/Android';
  const tgtPlatform = normalizePlatform(targetProject.platform) || 'iOS/Android';
  const srcAlert = (sourceProject.alertLevel ?? 0) as ProjectAlertLevel;
  const tgtAlert = (targetProject.alertLevel ?? 0) as ProjectAlertLevel;

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="merge-project-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="w-full max-w-md rounded-[8px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden text-xs">
        <div className="px-4 py-3 border-b border-[#E2E2DC] dark:border-zinc-800 flex items-center justify-between gap-2 bg-[#FAFAF8] dark:bg-zinc-950/60">
          <div className="flex items-center gap-2 min-w-0">
            <GitMerge className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <h3 className="font-bold text-sm text-[#0C0C09] dark:text-zinc-100 truncate">
              Fusionar «{sourceProject.name}» → «{targetProject.name}»
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 text-[#6B6B66] dark:text-zinc-400 cursor-pointer"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5">
          <div className="p-2.5 rounded-[4px] bg-amber-50/80 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 text-[11px] text-amber-950 dark:text-amber-200">
            Estás a punto de fusionar <strong>«{sourceProject.name}»</strong> dentro de{' '}
            <strong>«{targetProject.name}»</strong>. El proyecto origen se eliminará y todo su contenido pasará al proyecto destino.
          </div>

          <div className="p-2.5 rounded-[4px] bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-[11px] text-emerald-900 dark:text-emerald-200 space-y-1.5">
            <div className="font-semibold">¿En qué consiste la fusión?</div>
            <ul className="list-disc pl-4 space-y-0.5 text-[10.5px] leading-snug">
              <li>
                <strong>Tareas e hitos:</strong> pasan todos de «{sourceProject.name}» a «{targetProject.name}», conservando fechas, progreso y dependencias.
              </li>
              <li>
                <strong>Seguimiento y descripción:</strong> los comentarios se combinan sin duplicados (los más recientes primero) y la descripción del origen se añade debajo de la del destino.
              </li>
              <li>
                <strong>Etiquetas y enlace:</strong> se unifican las etiquetas sin repetir y se mantiene la URL del destino (o la del origen si el destino no tiene).
              </li>
              <li>
                <strong>Proyecto origen e historial:</strong> «{sourceProject.name}» se elimina y queda registrado en el historial como fusionado en «{targetProject.name}» (deshacible con <kbd className="font-mono">⌘Z</kbd>).
              </li>
            </ul>
          </div>

          {!conflicts.releaseDiffers &&
            !conflicts.platformDiffers &&
            !conflicts.alertDiffers &&
            !conflicts.hasDuplicateGenericTasks && (
              <div className="p-2.5 rounded-[4px] bg-[#FAFAF8] dark:bg-zinc-950/40 border border-[#E2E2DC] dark:border-zinc-700 text-[11px] text-[#6B6B66] dark:text-zinc-300">
                No se detectaron conflictos de release, plataforma ni alerta entre ambos proyectos. Confirma para continuar con la fusión.
              </div>
            )}

          {conflicts.releaseDiffers && (
            <div className="space-y-1">
              <div className="text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400">
                Release final
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { label: `Destino: ${tgtRelLabel}`, val: targetProject.releaseId },
                  { label: `Origen: ${srcRelLabel}`, val: sourceProject.releaseId },
                ].map((opt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setReleaseId(opt.val)}
                    className={`px-2.5 py-1.5 rounded-[4px] border text-left font-medium transition cursor-pointer ${
                      (releaseId || '') === (opt.val || '')
                        ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-200 font-semibold'
                        : 'border-[#E2E2DC] dark:border-zinc-700 hover:bg-black/5 dark:hover:bg-white/5'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {conflicts.platformDiffers && (
            <div className="space-y-1">
              <div className="text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400">
                Plataforma final
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { label: `Destino: ${tgtPlatform}`, val: tgtPlatform },
                  { label: `Origen: ${srcPlatform}`, val: srcPlatform },
                ].map((opt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setPlatform(opt.val)}
                    className={`px-2.5 py-1.5 rounded-[4px] border text-left font-medium transition cursor-pointer ${
                      platform === opt.val
                        ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-200 font-semibold'
                        : 'border-[#E2E2DC] dark:border-zinc-700 hover:bg-black/5 dark:hover:bg-white/5'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {conflicts.alertDiffers && (
            <div className="space-y-1">
              <div className="text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400">
                Nivel de alerta final
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { label: `Destino: ${ALERT_LABELS[tgtAlert]}`, val: tgtAlert },
                  { label: `Origen: ${ALERT_LABELS[srcAlert]}`, val: srcAlert },
                ].map((opt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setAlertLevel(opt.val)}
                    className={`px-2.5 py-1.5 rounded-[4px] border text-left font-medium transition cursor-pointer ${
                      alertLevel === opt.val
                        ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-200 font-semibold'
                        : 'border-[#E2E2DC] dark:border-zinc-700 hover:bg-black/5 dark:hover:bg-white/5'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {conflicts.hasDuplicateGenericTasks && (
            <label className="flex items-start gap-2 p-2.5 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-[#FAFAF8] dark:bg-zinc-950/40 cursor-pointer">
              <input
                type="checkbox"
                checked={skipDuplicateGenericTasks}
                onChange={(e) => setSkipDuplicateGenericTasks(e.target.checked)}
                className="mt-0.5 accent-indigo-600"
              />
              <span className="text-[11px] text-[#0C0C09] dark:text-zinc-200">
                Omitir tarea automática duplicada (<code className="font-mono">DIGI</code> /{' '}
                <code className="font-mono">SCR</code>) del proyecto origen si no tiene comentarios ni dependencias.
              </span>
            </label>
          )}
        </div>

        <div className="px-4 py-3 border-t border-[#E2E2DC] dark:border-zinc-800 flex items-center justify-end gap-2 bg-[#FAFAF8] dark:bg-zinc-950/60">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 text-[#6B6B66] dark:text-zinc-300 hover:bg-black/5 dark:hover:bg-white/10 font-medium cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            data-testid="confirm-merge-projects-btn"
            onClick={() =>
              onConfirm({
                releaseId,
                platform,
                alertLevel,
                skipDuplicateGenericTasks,
              })
            }
            className="px-3 py-1.5 rounded-[4px] bg-amber-600 hover:bg-amber-500 text-white font-semibold flex items-center gap-1.5 cursor-pointer transition"
          >
            <GitMerge className="w-3.5 h-3.5" />
            <span>Fusionar proyectos</span>
          </button>
        </div>
      </div>
    </div>
  );
};
