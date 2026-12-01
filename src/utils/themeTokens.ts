import { ProjectAlertLevel, TaskColor } from '../types/gantt';

export interface ProjectAccentToken {
  hex: string;
  rgb: string;
  badgeBg: string;
}

/**
 * Single source of truth for project/task accent colors (hex, RGB, and ID badge background)
 * shared across Cronograma (GanttWorkspace) and Planificación (ReportsView).
 */
export const PROJECT_ACCENT_COLORS: Record<TaskColor, ProjectAccentToken> = {
  indigo: { hex: '#4F46E5', rgb: '79, 70, 229', badgeBg: 'bg-indigo-600' },
  violet: { hex: '#7C3AED', rgb: '124, 58, 237', badgeBg: 'bg-violet-600' },
  emerald: { hex: '#16A34A', rgb: '22, 163, 74', badgeBg: 'bg-emerald-600' },
  blue: { hex: '#2563EB', rgb: '37, 99, 235', badgeBg: 'bg-blue-600' },
  teal: { hex: '#0D9488', rgb: '13, 148, 136', badgeBg: 'bg-teal-600' },
  amber: { hex: '#D97706', rgb: '217, 119, 6', badgeBg: 'bg-amber-600' },
  orange: { hex: '#EA580C', rgb: '234, 88, 12', badgeBg: 'bg-orange-600' },
  rose: { hex: '#DC2626', rgb: '220, 38, 38', badgeBg: 'bg-rose-600' },
  pink: { hex: '#DB2777', rgb: '219, 39, 119', badgeBg: 'bg-pink-600' },
  cyan: { hex: '#0891B2', rgb: '8, 145, 178', badgeBg: 'bg-cyan-600' },
  sky: { hex: '#0284C7', rgb: '2, 132, 199', badgeBg: 'bg-sky-600' },
  lime: { hex: '#65A30D', rgb: '101, 163, 13', badgeBg: 'bg-lime-600' },
  slate: { hex: '#475569', rgb: '71, 85, 105', badgeBg: 'bg-slate-600' },
};

export function getProjectAccent(color?: string): ProjectAccentToken {
  if (color && color in PROJECT_ACCENT_COLORS) {
    return PROJECT_ACCENT_COLORS[color as TaskColor];
  }
  return PROJECT_ACCENT_COLORS.indigo;
}

export interface AlertLevelToken {
  label: string;
  title: string;
  className: string;
  dotColor: string;
}

/**
 * Single source of truth for Alert Level (0-3) visual badges across the app.
 */
export const ALERT_LEVEL_CONFIG: Record<ProjectAlertLevel, AlertLevelToken> = {
  0: {
    label: 'Nivel 0',
    title: 'Nivel de Alerta 0: Normal / Sin alerta',
    className:
      'bg-zinc-100 text-zinc-600 border-zinc-300 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700',
    dotColor: 'bg-zinc-400',
  },
  1: {
    label: 'Nivel 1',
    title: 'Nivel de Alerta 1: Baja / Leve',
    className:
      'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
    dotColor: 'bg-amber-500',
  },
  2: {
    label: 'Nivel 2',
    title: 'Nivel de Alerta 2: Media / Moderada',
    className:
      'bg-orange-50 text-orange-800 border-orange-300 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800',
    dotColor: 'bg-orange-500',
  },
  3: {
    label: 'Nivel 3',
    title: 'Nivel de Alerta 3: Alta / Crítica',
    className:
      'bg-rose-50 text-rose-800 border-rose-300 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
    dotColor: 'bg-rose-500',
  },
};

export const TEAM_BADGE_STYLES: Record<
  TaskColor,
  {
    container: string;
    dot: string;
  }
> = {
  cyan: {
    container: 'bg-cyan-50 dark:bg-cyan-950/60 border-cyan-400/80 dark:border-cyan-700 text-cyan-800 dark:text-cyan-200',
    dot: 'bg-[#0891B2] dark:bg-[#06B6D4]',
  },
  teal: {
    container: 'bg-teal-50 dark:bg-teal-950/60 border-teal-400/80 dark:border-teal-700 text-teal-800 dark:text-teal-200',
    dot: 'bg-[#0D9488] dark:bg-[#14B8A6]',
  },
  sky: {
    container: 'bg-sky-50 dark:bg-sky-950/60 border-sky-400/80 dark:border-sky-700 text-sky-800 dark:text-sky-200',
    dot: 'bg-[#0284C7] dark:bg-[#38BDF8]',
  },
  violet: {
    container: 'bg-violet-50 dark:bg-violet-950/60 border-violet-400/80 dark:border-violet-700 text-violet-800 dark:text-violet-200',
    dot: 'bg-[#7C3AED] dark:bg-[#8B5CF6]',
  },
  blue: {
    container: 'bg-blue-50 dark:bg-blue-950/60 border-blue-400/80 dark:border-blue-700 text-blue-800 dark:text-blue-200',
    dot: 'bg-[#2563EB] dark:bg-[#3B82F6]',
  },
  emerald: {
    container: 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-400/80 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200',
    dot: 'bg-[#16A34A] dark:bg-[#22C55E]',
  },
  lime: {
    container: 'bg-lime-50 dark:bg-lime-950/60 border-lime-400/80 dark:border-lime-700 text-lime-800 dark:text-lime-200',
    dot: 'bg-[#65A30D] dark:bg-[#84CC16]',
  },
  amber: {
    container: 'bg-amber-50 dark:bg-amber-950/60 border-amber-400/80 dark:border-amber-700 text-amber-800 dark:text-amber-200',
    dot: 'bg-[#D97706] dark:bg-[#F59E0B]',
  },
  orange: {
    container: 'bg-orange-50 dark:bg-orange-950/60 border-orange-400/80 dark:border-orange-700 text-orange-800 dark:text-orange-200',
    dot: 'bg-[#EA580C] dark:bg-[#F97316]',
  },
  rose: {
    container: 'bg-rose-50 dark:bg-rose-950/60 border-rose-400/80 dark:border-rose-700 text-rose-800 dark:text-rose-200',
    dot: 'bg-[#DC2626] dark:bg-[#EF4444]',
  },
  pink: {
    container: 'bg-pink-50 dark:bg-pink-950/60 border-pink-400/80 dark:border-pink-700 text-pink-800 dark:text-pink-200',
    dot: 'bg-[#DB2777] dark:bg-[#EC4899]',
  },
  indigo: {
    container: 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-400/80 dark:border-indigo-700 text-indigo-800 dark:text-indigo-200',
    dot: 'bg-[#4F46E5] dark:bg-[#6366F1]',
  },
  slate: {
    container: 'bg-slate-100 dark:bg-slate-900/60 border-slate-400/80 dark:border-slate-700 text-slate-800 dark:text-slate-200',
    dot: 'bg-[#475569] dark:bg-[#64748B]',
  },
};
