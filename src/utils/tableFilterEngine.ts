import {
  ComputedGanttItem,
  GanttProject,
  ProjectAlertLevel,
  ProjectPlatform,
} from '../types/gantt';
import { normalizePlatform, normalizeTag } from './ganttEngine';
import type { GanttSearchFieldsConfig } from '../components/SearchFilterBar';

/**
 * Shared platform matcher for Cronograma & Planificación.
 * Treats 'iOS/Android' and 'Multiplataforma' identically and matches iOS/Android
 * against multi-platform entities when appropriate.
 */
export function matchesPlatformFilter(
  entityPlatform: string | undefined,
  selectedPlatform: 'all' | ProjectPlatform
): boolean {
  if (selectedPlatform === 'all') return true;
  const plat = normalizePlatform(entityPlatform);
  if (selectedPlatform === 'iOS/Android') {
    return plat === 'iOS/Android';
  }
  return plat === selectedPlatform || plat === 'iOS/Android';
}

/**
 * Shared alert level matcher (0-3) for Cronograma & Planificación.
 */
export function matchesAlertFilter(
  entityAlertLevel: number | undefined,
  selectedAlert: 'all' | ProjectAlertLevel
): boolean {
  if (selectedAlert === 'all') return true;
  return (entityAlertLevel ?? 0) === selectedAlert;
}

/**
 * Shared team/assignee matcher (case-insensitive, trimmed).
 */
export function matchesTeamFilter(
  entityTeam: string | undefined,
  selectedTeam: string
): boolean {
  if (!selectedTeam || selectedTeam === 'all') return true;
  return (entityTeam || '').trim().toLowerCase() === selectedTeam.trim().toLowerCase();
}

/**
 * Shared tag matcher using normalizeTag.
 */
export function matchesTagFilter(
  entityTags: string[] | undefined,
  selectedTag: string
): boolean {
  if (!selectedTag || selectedTag === 'all') return true;
  const target = normalizeTag(selectedTag).toLowerCase();
  return (entityTags || []).some((t) => normalizeTag(t).toLowerCase() === target);
}

/**
 * Shared project text matcher for both include (query) and exclude (excludeQuery)
 * across Cronograma & Planificación.
 */
export function matchesProjectTextQuery(
  proj: GanttProject,
  projectIndex: number | undefined,
  rawQuery: string,
  searchFields: GanttSearchFieldsConfig
): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return false;

  if (searchFields.name && proj.name.toLowerCase().includes(q)) return true;
  if (searchFields.description) {
    if (proj.description && proj.description.toLowerCase().includes(q)) return true;
    if (proj.statusComments?.some((c) => c.text.toLowerCase().includes(q))) return true;
  }
  if (searchFields.platform && proj.platform && proj.platform.toLowerCase().includes(q)) {
    return true;
  }
  if (
    searchFields.displayId &&
    projectIndex !== undefined &&
    (`p${projectIndex}`.includes(q) || String(projectIndex) === q)
  ) {
    return true;
  }
  return false;
}

/**
 * Shared task/milestone text matcher for both include (query) and exclude (excludeQuery)
 * across Cronograma & Planificación.
 */
export function matchesItemTextQuery(
  item: ComputedGanttItem,
  rawQuery: string,
  searchFields: GanttSearchFieldsConfig,
  allItemsById?: Map<string, ComputedGanttItem>
): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return false;

  if (searchFields.name && item.name.toLowerCase().includes(q)) return true;
  if (searchFields.description) {
    if (item.notes && item.notes.toLowerCase().includes(q)) return true;
    if (item.statusComments?.some((c) => c.text.toLowerCase().includes(q))) return true;
  }
  if (searchFields.assignee && item.assignee && item.assignee.toLowerCase().includes(q)) {
    return true;
  }
  if (searchFields.platform && item.platform && item.platform.toLowerCase().includes(q)) {
    return true;
  }
  if (
    searchFields.displayId &&
    ((item.displayId && item.displayId.toLowerCase().includes(q)) ||
      (item.wbsCode && item.wbsCode.toLowerCase().includes(q)))
  ) {
    return true;
  }
  if (searchFields.predecessors && item.dependencies?.length) {
    for (const depId of item.dependencies) {
      if (depId.toLowerCase().includes(q)) return true;
      const pred = allItemsById?.get(depId);
      if (pred) {
        const predDisplayId = pred.displayId || '';
        const predWbs = pred.wbsCode || String(pred.wbs ?? '');
        const depType = item.dependencyTypes?.[depId] || 'FS';
        if (
          pred.name.toLowerCase().includes(q) ||
          predDisplayId.toLowerCase().includes(q) ||
          predWbs.toLowerCase().includes(q) ||
          depType.toLowerCase().includes(q)
        ) {
          return true;
        }
      }
    }
  }
  return false;
}
