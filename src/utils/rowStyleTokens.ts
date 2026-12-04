/**
 * Single source of truth for row selection / accent-band styling shared by
 * Cronograma (GanttWorkspace) and Planificación (ReportsView), so selected and
 * tinted rows look identical in both pages.
 */

/** Width in px of the thick left bar of a selected row. */
export const ROW_SELECTED_BAR_PX = 5;
/** Width in px of the thin left accent band of a project (and its children). */
export const ROW_PROJECT_BAND_PX = 4;
/** Width in px of the thin left accent band of a project's child rows. */
export const ROW_CHILD_BAND_PX = 3;

export const ROW_SELECTED_COLORS = {
  item: '#4F46E5',
  release: '#818CF8',
  multi: '#6366F1',
  conflict: '#E11D48',
  conflictRing: '#F43F5E',
} as const;

/** Background of a selected task / project row (light & dark). */
export const ROW_SELECTED_BG_CLASS = 'bg-indigo-100/80 dark:bg-indigo-950/60';

/** Background of a multi-selected row (light & dark). */
export const ROW_MULTI_SELECTED_BG_CLASS = 'bg-indigo-100/75 dark:bg-indigo-950/45';

/**
 * Inset box-shadow producing a thick left bar plus a ring frame around a selected row.
 */
export function getSelectedFrameShadow(
  barColor: string,
  ringColor: string = barColor,
  ringPx: number = 2,
  barPx: number = ROW_SELECTED_BAR_PX
): string {
  return `inset ${barPx}px 0 0 ${barColor}, inset 0 0 0 ${ringPx}px ${ringColor}`;
}

/**
 * Inset box-shadow for a sticky left cell in Table view: draws the thick left bar
 * and top/bottom ring borders (omitting the right border so the selection frame
 * continues seamlessly across the frozen column divider), plus the sticky drop shadow.
 */
export function getStickySelectedFrameShadow(
  barColor: string,
  ringColor: string = barColor,
  ringPx: number = 2,
  barPx: number = ROW_SELECTED_BAR_PX,
  stickyShadow: string = '2px 0 6px -2px rgba(0,0,0,0.08)'
): string {
  return `inset ${barPx}px 0 0 ${barColor}, inset 0 ${ringPx}px 0 ${ringColor}, inset 0 -${ringPx}px 0 ${ringColor}, ${stickyShadow}`;
}

/** Thin left accent band using the project's hex color. */
export function getProjectBandShadow(hex: string, px: number = ROW_PROJECT_BAND_PX): string {
  return `inset ${px}px 0 0 ${hex}`;
}

/** Translucent left accent band for child rows using the project's RGB triplet. */
export function getChildBandShadow(rgb: string, alpha: number = 0.65): string {
  return `inset ${ROW_CHILD_BAND_PX}px 0 0 rgba(${rgb}, ${alpha})`;
}
