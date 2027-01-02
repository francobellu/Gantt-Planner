import {
  ComputedGanttItem,
  Developer,
  GanttProject,
  ProjectAlertLevel,
  ProjectPlatform,
  Release,
} from '../types/gantt';
import {
  collectProjectRollupTags,
  getEffectiveItemTags,
  getEffectiveProjectTags,
  getEffectiveReleaseTags,
  groupItemsByProject,
  normalizePlatform,
  normalizeTag,
} from './ganttEngine';
import { checkTaskReleaseCompliance } from './releaseEngine';
import {
  getUnifiedEntityTags,
  matchesTagFilters,
  mergeTagsPreservingCase,
  splitQueryHashtags,
} from './tagEngine';
import type { GanttSearchFieldsConfig, UnifiedRowTypeFilter } from '../components/SearchFilterBar';
import type { FreeNote } from '../types/notes';
import {
  buildLinkedNoteLookupMap,
  extractPlainTextFromNoteHtml,
  resolveLinkedNoteForEntity,
} from './notesEngine';
import { matchesBooleanSearchQuery } from './universalSearchEngine';

/**
 * Collects unique, trimmed, locale-sorted team/assignee names from items.
 * Shared across Cronograma (GanttWorkspace) and Planificación (ReportsView).
 */
export function collectAvailableTeams(items: ComputedGanttItem[]): string[] {
  const set = new Set<string>();
  for (const it of items) {
    const t = it.assignee?.trim();
    if (t) set.add(t);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
}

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
 * across Cronograma & Planificación. Uses the unified boolean + accent-insensitive
 * search engine shared with Notas (`matchesBooleanSearchQuery`).
 */
export function matchesProjectTextQuery(
  proj: GanttProject,
  projectIndex: number | undefined,
  rawQuery: string,
  searchFields: GanttSearchFieldsConfig,
  linkedNotesMap?: Map<string, FreeNote>
): boolean {
  const q = rawQuery.trim();
  if (!q) return false;

  const parts: string[] = [];
  if (searchFields.name && proj.name) parts.push(proj.name);
  if (searchFields.description && proj.description) parts.push(proj.description);
  if (searchFields.statusComments || searchFields.description) {
    const linked = resolveLinkedNoteForEntity(linkedNotesMap, 'project', proj.id, proj.linkedNoteId);
    if (linked) {
      const plain = extractPlainTextFromNoteHtml(linked.contentHtml);
      if (plain) parts.push(plain);
      if (linked.tags?.length) {
        parts.push(linked.tags.map((t) => `#${t} ${t}`).join(' '));
      }
    }
    if (proj.statusComments?.length) {
      for (const c of proj.statusComments) {
        if (c.text) parts.push(c.text);
      }
    }
  }
  if (searchFields.platform && proj.platform) parts.push(proj.platform);
  if (searchFields.displayId && projectIndex !== undefined) {
    parts.push(`p${projectIndex}`);
    parts.push(String(projectIndex));
  }
  if (proj.tags?.length) {
    parts.push(proj.tags.map((t) => `#${t} ${t}`).join(' '));
  }
  if (proj.ticketType) parts.push(proj.ticketType);

  if (parts.length === 0) return false;
  return matchesBooleanSearchQuery(parts.join('\n'), q);
}

/**
 * Shared task/milestone text matcher for both include (query) and exclude (excludeQuery)
 * across Cronograma & Planificación. Uses the unified boolean + accent-insensitive
 * search engine shared with Notas (`matchesBooleanSearchQuery`).
 */
export function matchesItemTextQuery(
  item: ComputedGanttItem,
  rawQuery: string,
  searchFields: GanttSearchFieldsConfig,
  allItemsById?: Map<string, ComputedGanttItem>,
  linkedNotesMap?: Map<string, FreeNote>
): boolean {
  const q = rawQuery.trim();
  if (!q) return false;

  const parts: string[] = [];
  if (searchFields.name && item.name) parts.push(item.name);
  if (searchFields.description && item.notes) parts.push(item.notes);
  if (searchFields.statusComments || searchFields.description) {
    const linked = resolveLinkedNoteForEntity(linkedNotesMap, 'task', item.id, item.linkedNoteId);
    if (linked) {
      const plain = extractPlainTextFromNoteHtml(linked.contentHtml);
      if (plain) parts.push(plain);
      if (linked.tags?.length) {
        parts.push(linked.tags.map((t) => `#${t} ${t}`).join(' '));
      }
    }
    if (item.statusComments?.length) {
      for (const c of item.statusComments) {
        if (c.text) parts.push(c.text);
      }
    }
  }
  if (searchFields.assignee && item.assignee) parts.push(item.assignee);
  if (searchFields.platform && item.platform) parts.push(item.platform);
  if (searchFields.displayId) {
    if (item.displayId) parts.push(item.displayId);
    if (item.wbsCode) parts.push(item.wbsCode);
  }
  if (searchFields.predecessors && item.dependencies?.length) {
    for (const depId of item.dependencies) {
      parts.push(depId);
      const pred = allItemsById?.get(depId);
      if (pred) {
        if (pred.name) parts.push(pred.name);
        if (pred.displayId) parts.push(pred.displayId);
        if (pred.wbsCode || pred.wbs != null) parts.push(pred.wbsCode || String(pred.wbs));
        parts.push(item.dependencyTypes?.[depId] || 'FS');
      }
    }
  }
  if (item.tags?.length) {
    parts.push(item.tags.map((t) => `#${t} ${t}`).join(' '));
  }
  if (item.ticketType) parts.push(item.ticketType);

  if (parts.length === 0) return false;
  return matchesBooleanSearchQuery(parts.join('\n'), q);
}

export interface TableHierarchyFilterCriteria {
  typeFilter: UnifiedRowTypeFilter;
  releaseCode: string; // 'all' or release.code
  team: string; // 'all' or team name
  tag: string; // 'all' or legacy single tag string
  /** Optional multi-tag exact filter chips (combined with legacy `tag` and inline `#tag` tokens) */
  tags?: string[];
  /** Combine mode for multiple selected tags: 'and' (default) or 'or' */
  tagMatchMode?: 'and' | 'or';
  alertLevel: 'all' | ProjectAlertLevel;
  platform: 'all' | ProjectPlatform;
  searchQuery: string;
  excludeQuery: string;
  searchFields: GanttSearchFieldsConfig;
  showSubtasksOnFilter: boolean;
  showParentsOnFilter: boolean;
}

export interface TableHierarchyFilterInput {
  releases: Release[];
  projects: GanttProject[];
  items: ComputedGanttItem[];
  criteria: TableHierarchyFilterCriteria;
  hiddenReleaseIds?: string[];
  allowedProjectIds?: Set<string> | null;
  allowedItemIds?: Set<string> | null;
  allowedReleaseIds?: Set<string> | null;
  freeNotes?: readonly FreeNote[];
  developers?: readonly Developer[];
}

export interface FilteredReleaseMetrics {
  releaseId: string;
  projectsCount: number;
  tasksCount: number;
  milestonesCount: number;
  violationsCount: number;
}

export interface TableHierarchyFilterResult {
  hasActiveFilters: boolean;
  matchedReleaseIds: Set<string>;
  matchedReleaseCodes: Set<string>;
  matchedProjectIds: Set<string>;
  directlyMatchedProjectIds: Set<string>;
  matchedItemIds: Set<string>;
  releaseMetricsById: Map<string, FilteredReleaseMetrics>;
  statusCounts: {
    matchedReleases: number;
    totalReleases: number;
    matchedProjects: number;
    totalProjects: number;
    matchedTasks: number;
    totalTasks: number;
    matchedMilestones: number;
    totalMilestones: number;
  };
}

/**
 * Single unified filtering, hierarchy-propagation, release-metrics, and status-bar
 * counting engine shared by both Cronograma (GanttWorkspace) and Planificación (ReportsView).
 * Guarantees 100% parity across both views for identical filter criteria.
 */
export function evaluateTableHierarchyFilter(
  input: TableHierarchyFilterInput
): TableHierarchyFilterResult {
  const {
    releases,
    projects,
    items,
    criteria,
    hiddenReleaseIds,
    allowedProjectIds = null,
    allowedItemIds = null,
    allowedReleaseIds = null,
    freeNotes,
    developers,
  } = input;
  const linkedNotesMap = freeNotes ? buildLinkedNoteLookupMap(freeNotes) : undefined;

  const hiddenReleaseSet =
    hiddenReleaseIds && hiddenReleaseIds.length > 0 ? new Set(hiddenReleaseIds) : null;
  const releaseById = new Map(releases.map((r) => [r.id, r]));
  const targetRelease =
    criteria.releaseCode !== 'all'
      ? releases.find((r) => r.code === criteria.releaseCode)
      : undefined;

  const allProjectGroups = groupItemsByProject(items, projects);
  const enrichedItemById = new Map<string, ComputedGanttItem>();
  for (const it of items) {
    enrichedItemById.set(it.id, it);
  }
  for (const pg of allProjectGroups) {
    for (const it of pg.items) {
      enrichedItemById.set(it.id, it);
    }
  }

  const scopedProjectGroups = allProjectGroups.filter((pg) => {
    if (allowedProjectIds && !allowedProjectIds.has(pg.project.id)) return false;
    if (hiddenReleaseSet && pg.project.releaseId && hiddenReleaseSet.has(pg.project.releaseId)) {
      return false;
    }
    if (allowedReleaseIds && pg.project.releaseId && !allowedReleaseIds.has(pg.project.releaseId)) {
      return false;
    }
    return true;
  });

  const externalMilestones = items.filter((it) => {
    if (!(it.type === 'milestone' && Boolean(it.isExternal))) return false;
    if (allowedItemIds && !allowedItemIds.has(it.id)) return false;
    return true;
  });

  const rawQuery = criteria.searchQuery.trim();
  const {
    tagTokens: queryTagTokens,
    textQuery: query,
    queryTagMode,
  } = splitQueryHashtags(rawQuery);
  const effectiveTags = mergeTagsPreservingCase(
    criteria.tag && criteria.tag !== 'all' ? [criteria.tag] : undefined,
    criteria.tags,
    queryTagTokens
  );
  const hasExplicitChips = Boolean(criteria.tags && criteria.tags.length > 0);
  const tagMatchMode: 'and' | 'or' =
    queryTagTokens.length >= 2 && queryTagMode === 'or' && !hasExplicitChips
      ? 'or'
      : criteria.tagMatchMode === 'or'
      ? 'or'
      : 'and';
  const excludeQ = criteria.excludeQuery.trim();

  const hasActiveFilters =
    criteria.typeFilter !== 'all' ||
    criteria.releaseCode !== 'all' ||
    criteria.team !== 'all' ||
    effectiveTags.length > 0 ||
    criteria.alertLevel !== 'all' ||
    criteria.platform !== 'all' ||
    Boolean(query) ||
    Boolean(excludeQ);

  const totalReleaseIds = new Set<string>();
  for (const pg of allProjectGroups) {
    totalReleaseIds.add(pg.project.releaseId || '__unassigned__');
  }
  const totalTasks = items.filter((it) => it.type !== 'milestone').length;
  const totalMilestones = items.filter((it) => it.type === 'milestone').length;

  const doesReleaseTextMatch = (rel: Release, q: string): boolean => {
    if (!q) return false;
    const parts: string[] = [];
    if (criteria.searchFields.name && rel.name) parts.push(rel.name);
    if ((criteria.searchFields.displayId || criteria.searchFields.name) && rel.code) {
      parts.push(rel.code);
    }
    if (criteria.searchFields.statusComments) {
      const linked = resolveLinkedNoteForEntity(linkedNotesMap, 'release', rel.id, rel.linkedNoteId);
      if (linked) {
        const plain = extractPlainTextFromNoteHtml(linked.contentHtml);
        if (plain) parts.push(plain);
        if (linked.tags?.length) {
          parts.push(linked.tags.map((t) => `#${t} ${t}`).join(' '));
        }
      }
    }
    if (parts.length === 0) return false;
    return matchesBooleanSearchQuery(parts.join('\n'), q);
  };

  const doesProjectDirectMatch = (pg: (typeof allProjectGroups)[number]): boolean => {
    if (criteria.releaseCode !== 'all') {
      if (!targetRelease || pg.project.releaseId !== targetRelease.id) return false;
    }
    if (!matchesPlatformFilter(pg.project.platform, criteria.platform)) return false;
    if (!matchesAlertFilter(pg.project.alertLevel, criteria.alertLevel)) return false;
    if (criteria.team !== 'all') {
      const hasMatchingTeam = pg.items.some((it) => matchesTeamFilter(it.assignee, criteria.team));
      if (!hasMatchingTeam) return false;
    }
    if (effectiveTags.length > 0) {
      const linkedProjNote = resolveLinkedNoteForEntity(
        linkedNotesMap,
        'project',
        pg.project.id,
        pg.project.linkedNoteId
      );
      const projTags = getUnifiedEntityTags({
        entityType: 'project',
        structuredTags: pg.project.tags,
        descriptionOrNotes: pg.project.description,
        linkedNote: linkedProjNote,
        developerIds: pg.project.developerIds,
        developers,
        releaseCode: pg.project.releaseId ? releaseById.get(pg.project.releaseId)?.code : undefined,
      });
      const tagList =
        criteria.typeFilter === 'PROYECTO'
          ? [
              ...projTags,
              ...collectProjectRollupTags(pg.project, pg.items),
              ...pg.items.flatMap((it) => {
                const itRelId = it.releaseId || pg.project.releaseId;
                return getUnifiedEntityTags({
                  entityType: 'task',
                  structuredTags: it.tags,
                  descriptionOrNotes: it.notes,
                  linkedNote: resolveLinkedNoteForEntity(linkedNotesMap, 'task', it.id, it.linkedNoteId),
                  releaseCode: itRelId ? releaseById.get(itRelId)?.code : undefined,
                });
              }),
            ]
          : projTags;
      if (!matchesTagFilters(tagList, effectiveTags, tagMatchMode)) return false;
    }
    if (
      excludeQ &&
      matchesProjectTextQuery(pg.project, pg.projectIndex, excludeQ, criteria.searchFields, linkedNotesMap)
    ) {
      return false;
    }
    if (
      query &&
      !matchesProjectTextQuery(pg.project, pg.projectIndex, query, criteria.searchFields, linkedNotesMap)
    ) {
      return false;
    }
    return true;
  };

  const doesItemDirectMatch = (
    it: ComputedGanttItem,
    pg: (typeof allProjectGroups)[number] | undefined
  ): boolean => {
    if (criteria.typeFilter === 'TAREA' && it.type !== 'task') return false;
    if (criteria.typeFilter === 'HITO' && it.type !== 'milestone') return false;
    if (criteria.releaseCode !== 'all') {
      const relId = targetRelease?.id;
      if (!relId || (it.releaseId !== relId && pg?.project.releaseId !== relId)) return false;
    }
    if (!matchesPlatformFilter(it.platform || pg?.project.platform, criteria.platform)) {
      return false;
    }
    if (!matchesAlertFilter(it.alertLevel, criteria.alertLevel)) return false;
    if (!matchesTeamFilter(it.assignee, criteria.team)) return false;
    if (
      !matchesTagFilters(
        getUnifiedEntityTags({
          entityType: 'task',
          structuredTags: it.tags,
          descriptionOrNotes: it.notes,
          linkedNote: resolveLinkedNoteForEntity(linkedNotesMap, 'task', it.id, it.linkedNoteId),
          releaseCode: (it.releaseId || pg?.project.releaseId)
            ? releaseById.get((it.releaseId || pg?.project.releaseId)!)?.code
            : undefined,
        }),
        effectiveTags,
        tagMatchMode
      )
    )
      return false;
    if (excludeQ) {
      if (matchesItemTextQuery(it, excludeQ, criteria.searchFields, enrichedItemById, linkedNotesMap)) return false;
      if (
        pg &&
        matchesProjectTextQuery(pg.project, pg.projectIndex, excludeQ, criteria.searchFields, linkedNotesMap)
      ) {
        return false;
      }
    }
    if (query && !matchesItemTextQuery(it, query, criteria.searchFields, enrichedItemById, linkedNotesMap)) {
      return false;
    }
    return true;
  };

  const directlyMatchedProjectIds = new Set<string>();
  const matchedProjectIds = new Set<string>();
  const matchedItemIds = new Set<string>();
  const matchedReleaseIds = new Set<string>();

  if (!hasActiveFilters) {
    for (const pg of scopedProjectGroups) {
      directlyMatchedProjectIds.add(pg.project.id);
      matchedProjectIds.add(pg.project.id);
      const relId = pg.project.releaseId || '__unassigned__';
      if (!hiddenReleaseSet?.has(relId) && (!allowedReleaseIds || allowedReleaseIds.has(relId))) {
        matchedReleaseIds.add(relId);
      }
      for (const it of pg.items) {
        if (it.type === 'milestone' && Boolean(it.isExternal)) continue;
        if (allowedItemIds && !allowedItemIds.has(it.id)) continue;
        matchedItemIds.add(it.id);
      }
    }
    for (const it of externalMilestones) {
      matchedItemIds.add(it.id);
    }
  } else {
    for (const pg of scopedProjectGroups) {
      if (doesProjectDirectMatch(pg)) {
        directlyMatchedProjectIds.add(pg.project.id);
      }
    }

    const itemsMatchedPerProject = new Map<string, number>();
    if (criteria.typeFilter !== 'RELEASE' && criteria.typeFilter !== 'PROYECTO') {
      for (const pg of scopedProjectGroups) {
        const isProjDirect = directlyMatchedProjectIds.has(pg.project.id);
        for (const it of pg.items) {
          if (it.type === 'milestone' && Boolean(it.isExternal)) continue;
          if (allowedItemIds && !allowedItemIds.has(it.id)) continue;

          let matched = doesItemDirectMatch(it, pg);
          if (!matched && criteria.showSubtasksOnFilter && isProjDirect) {
            const typeOk =
              criteria.typeFilter === 'all' ||
              (criteria.typeFilter === 'TAREA' && it.type === 'task') ||
              (criteria.typeFilter === 'HITO' && it.type === 'milestone');
            const notExcluded =
              !excludeQ ||
              (!matchesItemTextQuery(it, excludeQ, criteria.searchFields, enrichedItemById, linkedNotesMap) &&
                !matchesProjectTextQuery(pg.project, pg.projectIndex, excludeQ, criteria.searchFields, linkedNotesMap));
            if (typeOk && notExcluded) {
              matched = true;
            }
          }

          if (matched) {
            matchedItemIds.add(it.id);
            itemsMatchedPerProject.set(
              pg.project.id,
              (itemsMatchedPerProject.get(pg.project.id) || 0) + 1
            );
          }
        }
      }

      for (const it of externalMilestones) {
        if (doesItemDirectMatch(it, undefined)) {
          matchedItemIds.add(it.id);
        }
      }
    }

    if (criteria.typeFilter === 'RELEASE') {
      const hasSubEntityFilters =
        criteria.platform !== 'all' ||
        criteria.alertLevel !== 'all' ||
        criteria.team !== 'all';

      const releaseIdsWithMatchingSub = new Set<string>();
      if (hasSubEntityFilters) {
        for (const pg of scopedProjectGroups) {
          const relId = pg.project.releaseId || '__unassigned__';
          if (directlyMatchedProjectIds.has(pg.project.id)) {
            releaseIdsWithMatchingSub.add(relId);
            continue;
          }
          for (const it of pg.items) {
            if (allowedItemIds && !allowedItemIds.has(it.id)) continue;
            const platOk = matchesPlatformFilter(it.platform || pg.project.platform, criteria.platform);
            const alertOk = matchesAlertFilter(it.alertLevel, criteria.alertLevel);
            const teamOk = matchesTeamFilter(it.assignee, criteria.team);
            const tagOk = matchesTagFilters(
              getUnifiedEntityTags({
                entityType: 'task',
                structuredTags: it.tags,
                descriptionOrNotes: it.notes,
                linkedNote: resolveLinkedNoteForEntity(linkedNotesMap, 'task', it.id, it.linkedNoteId),
                releaseCode: (it.releaseId || pg.project.releaseId)
                  ? releaseById.get((it.releaseId || pg.project.releaseId)!)?.code
                  : undefined,
              }),
              effectiveTags,
              tagMatchMode
            );
            if (platOk && alertOk && teamOk && tagOk) {
              releaseIdsWithMatchingSub.add(relId);
              break;
            }
          }
        }
      }

      const candidateReleaseIds = new Set<string>();
      for (const rel of releases) {
        candidateReleaseIds.add(rel.id);
      }
      for (const pg of scopedProjectGroups) {
        candidateReleaseIds.add(pg.project.releaseId || '__unassigned__');
      }
      for (const relId of candidateReleaseIds) {
        if (hiddenReleaseSet?.has(relId)) continue;
        if (allowedReleaseIds && !allowedReleaseIds.has(relId)) continue;
        const rel = releaseById.get(relId);
        if (criteria.releaseCode !== 'all') {
          if (!rel || rel.code !== criteria.releaseCode) continue;
        }
        if (hasSubEntityFilters && !releaseIdsWithMatchingSub.has(relId)) continue;
        if (effectiveTags.length > 0) {
          const linked = rel ? resolveLinkedNoteForEntity(linkedNotesMap, 'release', rel.id, rel.linkedNoteId) : undefined;
          const relTags = rel
            ? getUnifiedEntityTags({
                entityType: 'release',
                structuredTags: rel.tags,
                linkedNote: linked,
              })
            : [];
          if (!matchesTagFilters(relTags, effectiveTags, tagMatchMode)) continue;
        }
        if (query && (!rel || !doesReleaseTextMatch(rel, query))) continue;
        if (excludeQ && rel && doesReleaseTextMatch(rel, excludeQ)) continue;
        matchedReleaseIds.add(relId);
      }
    } else if (criteria.typeFilter === 'PROYECTO') {
      for (const pid of directlyMatchedProjectIds) {
        matchedProjectIds.add(pid);
      }
      if (criteria.showParentsOnFilter) {
        for (const pg of scopedProjectGroups) {
          if (!matchedProjectIds.has(pg.project.id)) continue;
          const relId = pg.project.releaseId || '__unassigned__';
          if (hiddenReleaseSet?.has(relId)) continue;
          if (allowedReleaseIds && !allowedReleaseIds.has(relId)) continue;
          matchedReleaseIds.add(relId);
        }
      }
    } else if (criteria.typeFilter === 'TAREA' || criteria.typeFilter === 'HITO') {
      if (criteria.showParentsOnFilter) {
        for (const pg of scopedProjectGroups) {
          if ((itemsMatchedPerProject.get(pg.project.id) || 0) > 0) {
            matchedProjectIds.add(pg.project.id);
            const relId = pg.project.releaseId || '__unassigned__';
            if (!hiddenReleaseSet?.has(relId) && (!allowedReleaseIds || allowedReleaseIds.has(relId))) {
              matchedReleaseIds.add(relId);
            }
          }
        }
      }
    } else {
      if (criteria.showParentsOnFilter) {
        for (const pg of scopedProjectGroups) {
          const hasMatchedChild = (itemsMatchedPerProject.get(pg.project.id) || 0) > 0;
          if (directlyMatchedProjectIds.has(pg.project.id) || hasMatchedChild) {
            matchedProjectIds.add(pg.project.id);
            const relId = pg.project.releaseId || '__unassigned__';
            if (!hiddenReleaseSet?.has(relId) && (!allowedReleaseIds || allowedReleaseIds.has(relId))) {
              matchedReleaseIds.add(relId);
            }
          }
        }
      } else {
        // Without "Mostrar padres", include ONLY projects and releases that directly match the filters
        for (const pg of scopedProjectGroups) {
          if (directlyMatchedProjectIds.has(pg.project.id)) {
            matchedProjectIds.add(pg.project.id);
          }
        }
      }
      // In both modes, include releases that directly match the release-level text/code/tag filters
      const hasSubEntityOnlyFilters =
        criteria.platform !== 'all' ||
        criteria.alertLevel !== 'all' ||
        criteria.team !== 'all';
      if (!hasSubEntityOnlyFilters) {
        const candidateReleaseIds = new Set<string>();
        for (const rel of releases) {
          candidateReleaseIds.add(rel.id);
        }
        for (const pg of scopedProjectGroups) {
          candidateReleaseIds.add(pg.project.releaseId || '__unassigned__');
        }
        for (const relId of candidateReleaseIds) {
          if (hiddenReleaseSet?.has(relId)) continue;
          if (allowedReleaseIds && !allowedReleaseIds.has(relId)) continue;
          const rel = releaseById.get(relId);
          if (!rel) continue;
          if (criteria.releaseCode !== 'all' && rel.code !== criteria.releaseCode) continue;
          if (effectiveTags.length > 0) {
            const linked = resolveLinkedNoteForEntity(linkedNotesMap, 'release', rel.id, rel.linkedNoteId);
            const relTags = getUnifiedEntityTags({
              entityType: 'release',
              structuredTags: rel.tags,
              linkedNote: linked,
              releaseCode: rel.code,
            });
            if (!matchesTagFilters(relTags, effectiveTags, tagMatchMode)) continue;
          }
          if (query && !doesReleaseTextMatch(rel, query)) continue;
          if (excludeQ && doesReleaseTextMatch(rel, excludeQ)) continue;
          matchedReleaseIds.add(relId);
        }
      }
    }
  }

  const matchedReleaseCodes = new Set<string>();
  for (const relId of matchedReleaseIds) {
    const rel = releaseById.get(relId);
    if (rel?.code) matchedReleaseCodes.add(rel.code);
  }

  const releaseMetricsById = new Map<string, FilteredReleaseMetrics>();
  const ensureRelMetrics = (relId: string): FilteredReleaseMetrics => {
    let m = releaseMetricsById.get(relId);
    if (!m) {
      m = { releaseId: relId, projectsCount: 0, tasksCount: 0, milestonesCount: 0, violationsCount: 0 };
      releaseMetricsById.set(relId, m);
    }
    return m;
  };

  for (const pg of scopedProjectGroups) {
    if (!matchedProjectIds.has(pg.project.id)) continue;
    const relId = pg.project.releaseId || '__unassigned__';
    const rel = releaseById.get(relId);
    const metrics = ensureRelMetrics(relId);
    metrics.projectsCount += 1;

    for (const it of pg.items) {
      if (!matchedItemIds.has(it.id)) continue;
      if (it.type === 'milestone') {
        metrics.milestonesCount += 1;
      } else {
        metrics.tasksCount += 1;
      }
      if (rel) {
        const violations = checkTaskReleaseCompliance(it, pg.project, rel);
        if (violations.length > 0) {
          metrics.violationsCount += 1;
        }
      }
    }
  }

  let matchedTasks = 0;
  let matchedMilestones = 0;
  for (const itId of matchedItemIds) {
    const it = enrichedItemById.get(itId);
    if (!it) continue;
    if (it.type === 'milestone') matchedMilestones += 1;
    else matchedTasks += 1;
  }

  return {
    hasActiveFilters,
    matchedReleaseIds,
    matchedReleaseCodes,
    matchedProjectIds,
    directlyMatchedProjectIds,
    matchedItemIds,
    releaseMetricsById,
    statusCounts: {
      matchedReleases: matchedReleaseIds.size,
      totalReleases: totalReleaseIds.size,
      matchedProjects: matchedProjectIds.size,
      totalProjects: allProjectGroups.length,
      matchedTasks,
      totalTasks,
      matchedMilestones,
      totalMilestones,
    },
  };
}
