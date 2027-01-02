import {
  DEVELOPERS_STORAGE_KEY,
  type Developer,
  type GanttImportResult,
  type GanttItem,
  type GanttProject,
  type PlanCommit,
  type PlanHistoryEntry,
  type Release,
} from '../types/gantt';
import type { FreeNote } from '../types/notes';
import {
  importGanttData,
  parseCSVToGanttData,
  sanitizeDevelopersList,
  sanitizeGanttItem,
  sanitizeProject,
} from './ganttEngine';
import { extractPlainTextFromNoteHtml, mergeImportedFreeNotes } from './notesEngine';

export type ImportMode = 'merge' | 'clean';

export interface ImportFieldDiff {
  field: string;
  before: string;
  after: string;
}

export interface ImportEntityDiff {
  entityType: 'release' | 'project' | 'task' | 'milestone' | 'note' | 'developer';
  id: string;
  name: string;
  parentName?: string;
  fields: ImportFieldDiff[];
}

export interface ImportNewEntitySummary {
  entityType: 'release' | 'project' | 'task' | 'milestone' | 'note' | 'developer';
  name: string;
  parentName?: string;
}

export interface ImportCategoryCounts {
  incoming: number;
  added: number;
  preexisting: number;
  modified: number;
  unchanged: number;
}

export interface StagedImportPayload {
  fileName: string;
  format: 'json' | 'csv';
  ganttResult: GanttImportResult | null;
  incomingDevelopers: Developer[];
  hasExplicitDevelopersField: boolean;
  incomingReleases: Release[];
  incomingNotesRaw: unknown[] | null;
  incomingNotes: FreeNote[];
  incomingCommits: PlanCommit[];
  incomingCommitBaseline: { projects: GanttProject[]; items: GanttItem[] } | null;
  incomingPlanHistory: PlanHistoryEntry[];
  incomingHistoryIndex: number | null;
  incomingPreferences: Record<string, unknown> | null;
}

export interface ImportPreviewAnalysis {
  payload: StagedImportPayload;
  counts: {
    releases: ImportCategoryCounts;
    projects: ImportCategoryCounts;
    items: ImportCategoryCounts;
    developers: ImportCategoryCounts;
    notes: ImportCategoryCounts;
    commits: { incoming: number; current: number };
    history: { incoming: number; current: number };
    preferences: { incomingKeys: number };
  };
  totals: {
    incoming: number;
    added: number;
    preexisting: number;
    modified: number;
    unchanged: number;
    currentTotal: number;
  };
  diffs: ImportEntityDiff[];
  newEntities: ImportNewEntitySummary[];
}

function fmtVal(val: unknown): string {
  if (val === undefined || val === null || val === '') return '—';
  if (typeof val === 'boolean') return val ? 'Sí' : 'No';
  if (Array.isArray(val)) return val.length ? val.join(', ') : '—';
  return String(val);
}

function formatFullDiffText(text: string): string {
  const clean = text.replace(/\r\n/g, '\n').trim();
  return clean || '—';
}

function emptyCounts(): ImportCategoryCounts {
  return { incoming: 0, added: 0, preexisting: 0, modified: 0, unchanged: 0 };
}

/**
 * Parses raw JSON or CSV file text into a StagedImportPayload without mutating any app state.
 */
export function parseStagedImportFile(params: {
  rawText: string;
  fileName: string;
  mimeType?: string;
}): StagedImportPayload {
  const { rawText, fileName, mimeType = '' } = params;
  const text = rawText.replace(/^\uFEFF/, '').trim();
  if (!text) {
    throw new Error('El archivo está vacío.');
  }

  const lowerName = (fileName || 'archivo').toLowerCase();
  const isJson = lowerName.endsWith('.json') || mimeType === 'application/json';
  const isCsv =
    lowerName.endsWith('.csv') ||
    lowerName.endsWith('.tsv') ||
    mimeType === 'text/csv' ||
    mimeType === 'text/tab-separated-values' ||
    mimeType === 'application/vnd.ms-excel';

  let ganttResult: GanttImportResult | null = null;
  let format: 'json' | 'csv' = 'json';
  let incomingDevelopers: Developer[] = [];
  let hasExplicitDevelopersField = false;
  let incomingReleases: Release[] = [];
  let incomingNotesRaw: unknown[] | null = null;
  let incomingNotes: FreeNote[] = [];
  let incomingCommits: PlanCommit[] = [];
  let incomingCommitBaseline: { projects: GanttProject[]; items: GanttItem[] } | null = null;
  let incomingPlanHistory: PlanHistoryEntry[] = [];
  let incomingHistoryIndex: number | null = null;
  let incomingPreferences: Record<string, unknown> | null = null;

  if (isJson || (!isCsv && (text.startsWith('{') || text.startsWith('[')))) {
    try {
      const parsed = JSON.parse(text);
      const parsedObj =
        parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>)
          : null;

      if (parsedObj && Array.isArray(parsedObj.developers)) {
        hasExplicitDevelopersField = true;
        incomingDevelopers = sanitizeDevelopersList(parsedObj.developers);
      }
      if (parsedObj && Array.isArray(parsedObj.freeNotes)) {
        incomingNotesRaw = parsedObj.freeNotes;
        incomingNotes = mergeImportedFreeNotes([], parsedObj.freeNotes).notes;
      }
      if (parsedObj && Array.isArray(parsedObj.releases)) {
        const rawRels = parsedObj.releases as Release[];
        if (rawRels.length > 0 && rawRels[0]?.id && rawRels[0]?.code) {
          incomingReleases = rawRels;
        }
      }
      if (parsedObj && Array.isArray(parsedObj.commits)) {
        incomingCommits = parsedObj.commits as PlanCommit[];
      }
      if (
        parsedObj &&
        parsedObj.commitBaseline &&
        typeof parsedObj.commitBaseline === 'object'
      ) {
        const bl = parsedObj.commitBaseline as Record<string, unknown>;
        if (Array.isArray(bl.projects) && Array.isArray(bl.items)) {
          incomingCommitBaseline = {
            projects: bl.projects as GanttProject[],
            items: bl.items as GanttItem[],
          };
        }
      }
      if (
        parsedObj &&
        Array.isArray(parsedObj.planHistory) &&
        parsedObj.planHistory.length > 0
      ) {
        incomingPlanHistory = (parsedObj.planHistory as PlanHistoryEntry[]).slice(-80);
        incomingHistoryIndex =
          typeof parsedObj.historyIndex === 'number'
            ? Math.max(0, Math.min(parsedObj.historyIndex, incomingPlanHistory.length - 1))
            : incomingPlanHistory.length - 1;
      }
      if (
        parsedObj &&
        parsedObj.preferences &&
        typeof parsedObj.preferences === 'object' &&
        !Array.isArray(parsedObj.preferences)
      ) {
        incomingPreferences = parsedObj.preferences as Record<string, unknown>;
        // Backward compatibility: older backups with Preferences enabled stored developers under ganttflow_developers_v1
        if (!hasExplicitDevelopersField && Array.isArray(incomingPreferences[DEVELOPERS_STORAGE_KEY])) {
          incomingDevelopers = sanitizeDevelopersList(incomingPreferences[DEVELOPERS_STORAGE_KEY]);
        }
      }

      const hasGanttData =
        Array.isArray(parsed) ||
        (parsedObj !== null &&
          (Array.isArray(parsedObj.items) ||
            Array.isArray(parsedObj.tasks) ||
            Array.isArray(parsedObj.projects) ||
            Array.isArray(parsedObj.savedScenarios) ||
            Array.isArray(parsedObj.scenarios)));

      if (hasGanttData) {
        ganttResult = importGanttData(parsed);
      }
    } catch (jsonErr) {
      if (isJson && !isCsv) {
        const msg = jsonErr instanceof Error ? jsonErr.message : 'JSON inválido';
        throw new Error(`Error al leer JSON: ${msg}`);
      }
      format = 'csv';
      ganttResult = parseCSVToGanttData(text, fileName);
    }
  } else {
    format = 'csv';
    ganttResult = parseCSVToGanttData(text, fileName);
  }

  return {
    fileName,
    format,
    ganttResult,
    incomingDevelopers,
    hasExplicitDevelopersField,
    incomingReleases,
    incomingNotesRaw,
    incomingNotes,
    incomingCommits,
    incomingCommitBaseline,
    incomingPlanHistory,
    incomingHistoryIndex,
    incomingPreferences,
  };
}

/**
 * Extracts flattened clean (non-merged) projects and items from a GanttImportResult
 * for Clean / Replace import mode.
 */
export function buildCleanGanttWorkspaceFromImport(importResult: GanttImportResult): {
  projects: GanttProject[];
  items: GanttItem[];
} {
  const sourceScenarios =
    importResult.allScenarios && importResult.allScenarios.length > 0
      ? importResult.allScenarios
      : [importResult.primaryScenario];

  const projects: GanttProject[] = [];
  const items: GanttItem[] = [];
  const seenProjIds = new Set<string>();
  const seenItemIds = new Set<string>();

  const importTimestamp = new Date().toISOString();
  for (const sc of sourceScenarios) {
    const incomingProjects = Array.isArray(sc.projects) ? sc.projects : [];
    const incomingItems = Array.isArray(sc.items) ? sc.items : [];
    for (let i = 0; i < incomingProjects.length; i++) {
      const clean = sanitizeProject(
        {
          ...incomingProjects[i],
          createdAt: incomingProjects[i]?.createdAt || importTimestamp,
        },
        projects.length + i
      );
      if (!seenProjIds.has(clean.id)) {
        seenProjIds.add(clean.id);
        projects.push(clean);
      }
    }
    for (let i = 0; i < incomingItems.length; i++) {
      const clean = sanitizeGanttItem(
        {
          ...incomingItems[i],
          createdAt: incomingItems[i]?.createdAt || importTimestamp,
        },
        items.length + i
      );
      if (!seenItemIds.has(clean.id)) {
        seenItemIds.add(clean.id);
        items.push(clean);
      }
    }
  }

  return { projects, items };
}

/**
 * Computes pre-import counts (incoming, added, preexisting, modified, unchanged)
 * and field-by-field diffs between the incoming file and the current workspace.
 */
export function analyzeStagedImport(params: {
  payload: StagedImportPayload;
  currentReleases: readonly Release[];
  currentProjects: readonly GanttProject[];
  currentItems: readonly GanttItem[];
  currentDevelopers?: readonly Developer[];
  currentNotes: readonly FreeNote[];
  currentCommitsCount: number;
  currentHistoryCount: number;
}): ImportPreviewAnalysis {
  const {
    payload,
    currentReleases,
    currentProjects,
    currentItems,
    currentDevelopers = [],
    currentNotes,
    currentCommitsCount,
    currentHistoryCount,
  } = params;

  const relCounts = emptyCounts();
  const projCounts = emptyCounts();
  const itemCounts = emptyCounts();
  const devCounts = emptyCounts();
  const noteCounts = emptyCounts();
  const diffs: ImportEntityDiff[] = [];
  const newEntities: ImportNewEntitySummary[] = [];

  // 0. Developers (matched by id or normalized name)
  const curDevById = new Map(currentDevelopers.map((d) => [d.id, d]));
  const curDevByName = new Map(
    currentDevelopers.map((d) => [d.name.trim().toLowerCase(), d])
  );
  const incomingDevById = new Map(payload.incomingDevelopers.map((d) => [d.id, d]));
  for (const dev of payload.incomingDevelopers) {
    devCounts.incoming += 1;
    const existing =
      curDevById.get(dev.id) ?? curDevByName.get(dev.name.trim().toLowerCase());
    if (!existing) {
      devCounts.added += 1;
      newEntities.push({
        entityType: 'developer',
        name: dev.name,
        parentName: dev.team || dev.role || undefined,
      });
    } else {
      devCounts.preexisting += 1;
      const fields: ImportFieldDiff[] = [];
      if ((existing.role || '') !== (dev.role || '') && dev.role) {
        fields.push({ field: 'Rol', before: fmtVal(existing.role), after: fmtVal(dev.role) });
      }
      if ((existing.team || '') !== (dev.team || '') && dev.team) {
        fields.push({ field: 'Equipo', before: fmtVal(existing.team), after: fmtVal(dev.team) });
      }
      if ((existing.email || '') !== (dev.email || '') && dev.email) {
        fields.push({ field: 'Email', before: fmtVal(existing.email), after: fmtVal(dev.email) });
      }
      if (fields.length > 0) {
        devCounts.modified += 1;
        diffs.push({
          entityType: 'developer',
          id: existing.id,
          name: existing.name,
          fields,
        });
      } else {
        devCounts.unchanged += 1;
      }
    }
  }

  const resolveDevNames = (ids?: readonly string[]): string[] =>
    (ids || [])
      .map((id) => curDevById.get(id)?.name || incomingDevById.get(id)?.name || id)
      .filter(Boolean);

  // 1. Releases
  const curRelById = new Map(currentReleases.map((r) => [r.id, r]));
  const curRelByCode = new Map(
    currentReleases.map((r) => [r.code.trim().toLowerCase(), r])
  );
  for (const rel of payload.incomingReleases) {
    relCounts.incoming += 1;
    const existing =
      curRelById.get(rel.id) ?? curRelByCode.get(rel.code.trim().toLowerCase());
    if (!existing) {
      relCounts.added += 1;
      newEntities.push({
        entityType: 'release',
        name: rel.name && rel.name !== rel.code ? `${rel.code} · ${rel.name}` : rel.code,
      });
    } else {
      relCounts.preexisting += 1;
      const fields: ImportFieldDiff[] = [];
      if ((existing.name || '') !== (rel.name || '')) {
        fields.push({ field: 'Nombre', before: fmtVal(existing.name), after: fmtVal(rel.name) });
      }
      if ((existing.code || '') !== (rel.code || '')) {
        fields.push({ field: 'Código', before: fmtVal(existing.code), after: fmtVal(rel.code) });
      }
      const prevMs = existing.milestones?.length ?? 0;
      const nextMs = rel.milestones?.length ?? 0;
      if (prevMs !== nextMs) {
        fields.push({
          field: 'Hitos',
          before: `${prevMs} hitos`,
          after: `${nextMs} hitos`,
        });
      }
      if (fields.length > 0) {
        relCounts.modified += 1;
        diffs.push({
          entityType: 'release',
          id: existing.id,
          name: `${existing.code}${existing.name && existing.name !== existing.code ? ` · ${existing.name}` : ''}`,
          fields,
        });
      } else {
        relCounts.unchanged += 1;
      }
    }
  }

  // 2. Projects & Items (aligned with mergeImportedGanttData matching rules)
  if (payload.ganttResult) {
    const clean = buildCleanGanttWorkspaceFromImport(payload.ganttResult);
    const curProjByNormName = new Map<string, GanttProject>();
    for (const p of currentProjects) {
      curProjByNormName.set(p.name.trim().toLowerCase(), p);
    }

    const incomingProjIdToExistingProj = new Map<string, GanttProject>();
    const incomingProjIdToName = new Map<string, string>();
    for (const p of clean.projects) {
      incomingProjIdToName.set(p.id, p.name);
      projCounts.incoming += 1;
      const existing = curProjByNormName.get(p.name.trim().toLowerCase());
      if (!existing) {
        projCounts.added += 1;
        newEntities.push({ entityType: 'project', name: p.name });
      } else {
        projCounts.preexisting += 1;
        incomingProjIdToExistingProj.set(p.id, existing);
        const fields: ImportFieldDiff[] = [];
        if (p.color && existing.color !== p.color) {
          fields.push({ field: 'Color', before: fmtVal(existing.color), after: fmtVal(p.color) });
        }
        if ((existing.releaseId || '') !== (p.releaseId || '') && p.releaseId) {
          fields.push({
            field: 'Release',
            before: fmtVal(existing.releaseId),
            after: fmtVal(p.releaseId),
          });
        }
        if ((existing.platform || '') !== (p.platform || '') && p.platform) {
          fields.push({
            field: 'Plataforma',
            before: fmtVal(existing.platform),
            after: fmtVal(p.platform),
          });
        }
        if ((existing.alertLevel ?? 0) !== (p.alertLevel ?? 0)) {
          fields.push({
            field: 'Alerta',
            before: `N${existing.alertLevel ?? 0}`,
            after: `N${p.alertLevel ?? 0}`,
          });
        }
        const prevDevNames = resolveDevNames(existing.developerIds).sort((a, b) => a.localeCompare(b, 'es'));
        const nextDevNames = resolveDevNames(p.developerIds).sort((a, b) => a.localeCompare(b, 'es'));
        if (nextDevNames.length > 0 && prevDevNames.join(', ') !== nextDevNames.join(', ')) {
          fields.push({
            field: 'Desarrolladores',
            before: fmtVal(prevDevNames),
            after: fmtVal(nextDevNames),
          });
        }
        if (fields.length > 0) {
          projCounts.modified += 1;
          diffs.push({
            entityType: 'project',
            id: existing.id,
            name: existing.name,
            fields,
          });
        } else {
          projCounts.unchanged += 1;
        }
      }
    }

    const curItemsByProjAndName = new Map<string, GanttItem>();
    for (const it of currentItems) {
      const key = `${it.projectId || ''}::${it.name.trim().toLowerCase()}`;
      curItemsByProjAndName.set(key, it);
    }

    for (const it of clean.items) {
      itemCounts.incoming += 1;
      const matchedProj = it.projectId
        ? incomingProjIdToExistingProj.get(it.projectId) ??
          currentProjects.find((p) => p.id === it.projectId)
        : undefined;
      const parentName =
        matchedProj?.name || (it.projectId ? incomingProjIdToName.get(it.projectId) : undefined);
      const lookupKey = `${matchedProj?.id || ''}::${it.name.trim().toLowerCase()}`;
      const existing = matchedProj ? curItemsByProjAndName.get(lookupKey) : undefined;

      if (!existing) {
        itemCounts.added += 1;
        newEntities.push({
          entityType: it.type === 'milestone' ? 'milestone' : 'task',
          name: it.name,
          parentName,
        });
      } else {
        itemCounts.preexisting += 1;
        const fields: ImportFieldDiff[] = [];
        if (existing.startDate !== it.startDate) {
          fields.push({
            field: 'Inicio',
            before: fmtVal(existing.startDate),
            after: fmtVal(it.startDate),
          });
        }
        if (existing.endDate !== it.endDate) {
          fields.push({
            field: 'Fin',
            before: fmtVal(existing.endDate),
            after: fmtVal(it.endDate),
          });
        }
        if ((existing.duration ?? 0) !== (it.duration ?? 0)) {
          fields.push({
            field: 'Duración',
            before: `${existing.duration ?? 0}d`,
            after: `${it.duration ?? 0}d`,
          });
        }
        if ((existing.progress ?? 0) !== (it.progress ?? 0)) {
          fields.push({
            field: 'Progreso',
            before: `${existing.progress ?? 0}%`,
            after: `${it.progress ?? 0}%`,
          });
        }
        if ((existing.assignee || '').trim() !== (it.assignee || '').trim()) {
          fields.push({
            field: 'Equipo',
            before: fmtVal(existing.assignee),
            after: fmtVal(it.assignee),
          });
        }
        if ((existing.platform || '') !== (it.platform || '')) {
          fields.push({
            field: 'Plataforma',
            before: fmtVal(existing.platform),
            after: fmtVal(it.platform),
          });
        }
        if ((existing.color || 'indigo') !== (it.color || 'indigo')) {
          fields.push({
            field: 'Color',
            before: fmtVal(existing.color),
            after: fmtVal(it.color),
          });
        }
        if (existing.type !== it.type) {
          fields.push({
            field: 'Tipo',
            before: existing.type === 'milestone' ? 'Hito' : 'Tarea',
            after: it.type === 'milestone' ? 'Hito' : 'Tarea',
          });
        }
        if (fields.length > 0) {
          itemCounts.modified += 1;
          diffs.push({
            entityType: it.type === 'milestone' ? 'milestone' : 'task',
            id: existing.id,
            name: existing.name,
            parentName,
            fields,
          });
        } else {
          itemCounts.unchanged += 1;
        }
      }
    }
  }

  // 3. Free Notes (matched by id, matching mergeImportedFreeNotes)
  const curNoteById = new Map(currentNotes.map((n) => [n.id, n]));
  for (const note of payload.incomingNotes) {
    noteCounts.incoming += 1;
    const existing = curNoteById.get(note.id);
    if (!existing) {
      noteCounts.added += 1;
      newEntities.push({
        entityType: 'note',
        name: note.title || 'Nota sin título',
        parentName: note.folder || undefined,
      });
    } else {
      noteCounts.preexisting += 1;
      const fields: ImportFieldDiff[] = [];
      if ((existing.title || '').trim() !== (note.title || '').trim()) {
        fields.push({
          field: 'Título',
          before: formatFullDiffText(existing.title || ''),
          after: formatFullDiffText(note.title || ''),
        });
      }
      const prevPlain = extractPlainTextFromNoteHtml(existing.contentHtml || '');
      const nextPlain = extractPlainTextFromNoteHtml(note.contentHtml || '');
      if (prevPlain !== nextPlain) {
        fields.push({
          field: 'Contenido',
          before: formatFullDiffText(prevPlain),
          after: formatFullDiffText(nextPlain),
        });
      }
      if ((existing.folder || '') !== (note.folder || '')) {
        fields.push({
          field: 'Carpeta',
          before: fmtVal(existing.folder),
          after: fmtVal(note.folder),
        });
      }
      if (Boolean(existing.pinned) !== Boolean(note.pinned)) {
        fields.push({
          field: 'Fijada',
          before: fmtVal(Boolean(existing.pinned)),
          after: fmtVal(Boolean(note.pinned)),
        });
      }
      if (fields.length > 0) {
        noteCounts.modified += 1;
        diffs.push({
          entityType: 'note',
          id: existing.id,
          name: existing.title || note.title || 'Nota sin título',
          parentName: existing.folder || undefined,
          fields,
        });
      } else {
        noteCounts.unchanged += 1;
      }
    }
  }

  const incoming =
    relCounts.incoming +
    projCounts.incoming +
    itemCounts.incoming +
    devCounts.incoming +
    noteCounts.incoming;
  const added =
    relCounts.added +
    projCounts.added +
    itemCounts.added +
    devCounts.added +
    noteCounts.added;
  const preexisting =
    relCounts.preexisting +
    projCounts.preexisting +
    itemCounts.preexisting +
    devCounts.preexisting +
    noteCounts.preexisting;
  const modified =
    relCounts.modified +
    projCounts.modified +
    itemCounts.modified +
    devCounts.modified +
    noteCounts.modified;
  const unchanged =
    relCounts.unchanged +
    projCounts.unchanged +
    itemCounts.unchanged +
    devCounts.unchanged +
    noteCounts.unchanged;
  const currentTotal =
    currentReleases.length +
    currentProjects.length +
    currentItems.length +
    currentDevelopers.length +
    currentNotes.length;

  return {
    payload,
    counts: {
      releases: relCounts,
      projects: projCounts,
      items: itemCounts,
      developers: devCounts,
      notes: noteCounts,
      commits: { incoming: payload.incomingCommits.length, current: currentCommitsCount },
      history: { incoming: payload.incomingPlanHistory.length, current: currentHistoryCount },
      preferences: {
        incomingKeys: payload.incomingPreferences
          ? Object.keys(payload.incomingPreferences).length
          : 0,
      },
    },
    totals: {
      incoming,
      added,
      preexisting,
      modified,
      unchanged,
      currentTotal,
    },
    diffs,
    newEntities,
  };
}
