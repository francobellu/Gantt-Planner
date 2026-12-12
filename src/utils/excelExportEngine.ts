import * as XLSX from 'xlsx';
import type ExcelJS from 'exceljs';
import {
  ComputedGanttItem,
  GanttProject,
  Release,
} from '../types/gantt';
import type { FreeNote } from '../types/notes';
import {
  buildLinkedNoteLookupMap,
  extractPlainTextFromNoteHtml,
  parseHtmlToAst,
  resolveLinkedNoteForEntity,
} from './notesEngine';
import { checkTaskReleaseCompliance, getReleaseDateSpan } from './releaseEngine';
import {
  collectProjectRollupComments,
  collectProjectRollupTags,
  collectProjectSubtaskNotes,
  formatStatusCommentForExport,
  formatTagsForExport,
  getLatestStatusComment,
  groupItemsByProject,
  groupItemsByReleaseAndProject,
  normalizePlatform,
} from './ganttEngine';

export interface CronogramaReportRow {
  rowId: string;
  itemId?: string;
  level: 'RELEASE' | 'PROYECTO' | 'TAREA' | 'HITO';
  hierarchyLabel: string;
  displayId: string;
  wbsCode: string;
  name: string;
  releaseCode: string;
  releaseId?: string;
  projectName: string;
  projectId?: string;
  platform: string;
  team: string;
  alertLevel?: number;
  type: string;
  startDate: string;
  endDate: string;
  duration: number;
  slack: number;
  progress: string;
  dependency: string;
  dependencyPredecessorName?: string;
  isCritical: boolean;
  isExternal: boolean;
  compliance: string;
  tags?: string[];
  tagsLabel?: string;
  latestComment?: string;
  latestCommentHtml?: string;
  latestCommentDate?: string;
  commentsCount?: number;
  ticketType?: string;
  notes: string;
  isDepRow?: boolean;
}

export interface ProjectSummaryReportRow {
  projectId?: string;
  code: string;
  projectName: string;
  platform: string;
  team: string;
  alertLevel: number;
  alertLevelLabel: string;
  releaseCode: string;
  startDate: string;
  endDate: string;
  duration: number;
  progress: number;
  tasksCount: number;
  milestonesCount: number;
  description: string;
}

export interface ReleaseSummaryReportRow {
  code: string;
  name: string;
  month: string;
  startDate: string;
  endDate: string;
  duration: number;
  assignedProjects: string;
  keyMilestones: string;
  releaseId?: string;
  projectIds?: string[];
  platforms?: string[];
  alertLevels?: number[];
}

export const CRONOGRAMA_HEADER = [
  'Jerarquía',
  'Nombre',
  'Release Asignada',
  'Proyecto',
  'Plataforma',
  'Equipo',
  'Nivel de Alerta',
  'Tipo',
  'Fecha Inicio',
  'Fecha Fin',
  'Duración (Días)',
  'Holgura / Slack (Días)',
  'Progreso (%)',
  'Dependencia (Predecesora)',
  'Ruta Crítica',
  'Hito Externo',
  'Cumplimiento Release',
  'Etiquetas',
  'Seguimiento',
  'Notas / Descripción',
];

export const PROJECT_SUMMARY_HEADER = [
  'Código',
  'Proyecto',
  'Plataforma',
  'Equipo',
  'Nivel de Alerta',
  'Release Asignada',
  'Fecha Inicio',
  'Fecha Fin',
  'Duración (Días)',
  'Progreso (%)',
  'Total Tareas',
  'Total Hitos',
  'Descripción',
];

export const RELEASE_SUMMARY_HEADER = [
  'Código',
  'Nombre',
  'Mes',
  'Fecha Inicio',
  'Fecha Fin',
  'Duración (Días)',
  'Proyectos Asignados',
  'Hitos Clave',
];

/**
 * Resolves a dependency ID to the predecessor element's human-readable name,
 * replacing raw code identifiers with descriptive element names.
 */
export function resolveDependencyName(
  depId: string,
  allItems: ComputedGanttItem[],
  item: ComputedGanttItem
): string {
  const target = allItems.find(
    (it) => it.id === depId || String(it.wbs ?? '') === depId
  );
  const depType = item.dependencyTypes?.[depId] || 'FS';
  if (target) {
    return `${target.name} (${depType})`;
  }
  return `${depId} (${depType})`;
}

export function collectProjectTeams(items: ComputedGanttItem[]): string {
  const uniqueTeams = Array.from(
    new Set(items.map((it) => (it.assignee ? it.assignee.trim() : '')).filter(Boolean))
  );
  return uniqueTeams.length > 0 ? uniqueTeams.join(', ') : '—';
}

/**
 * Generates structured rows for the full hierarchical schedule (Sheet 1).
 * Each task/item produces exactly 1 row. When an element has multiple dependencies,
 * they are grouped in the dependency cell displaying predecessor names.
 */
export function generateCronogramaCompletoRows(
  releases: Release[],
  projects: GanttProject[],
  items: ComputedGanttItem[],
  options?: { rollupProjectSubtasks?: boolean; freeNotes?: readonly FreeNote[] }
): CronogramaReportRow[] {
  const rows: CronogramaReportRow[] = [];
  const rollupProjectSubtasks = Boolean(options?.rollupProjectSubtasks);
  const linkedNoteMap = options?.freeNotes ? buildLinkedNoteLookupMap(options.freeNotes) : undefined;

  const resolveEntityNoteComment = (
    entityType: 'release' | 'project' | 'task',
    entityId: string,
    linkedNoteId?: string
  ): { text: string; html?: string; updatedAt?: string } | null => {
    const note = resolveLinkedNoteForEntity(linkedNoteMap, entityType, entityId, linkedNoteId);
    if (!note) return null;
    const plain = extractPlainTextFromNoteHtml(note.contentHtml);
    if (!plain) return null;
    return { text: plain, html: note.contentHtml, updatedAt: note.updatedAt };
  };

  const buildProjectNotesForRow = (
    proj: GanttProject,
    pgItems: ComputedGanttItem[],
    projectIndex: number
  ): string => {
    const base = proj.description?.trim() || '';
    if (!rollupProjectSubtasks) return base || '—';
    const subNotes = collectProjectSubtaskNotes(pgItems, projectIndex);
    if (subNotes.length === 0) return base || '—';
    const subBlock = subNotes.map((s) => `${s.code}: ${s.notes}`).join('\n');
    return base ? `${base}\n\n${subBlock}` : subBlock;
  };

  const buildProjectLatestComment = (
    proj: GanttProject,
    pgItems: ComputedGanttItem[],
    projectIndex: number
  ) => {
    const linked = resolveEntityNoteComment('project', proj.id, proj.linkedNoteId);
    if (linked) {
      return {
        latest: { id: proj.linkedNoteId || 'note', text: linked.text, createdAt: linked.updatedAt || '' },
        html: linked.html,
        count: 1,
      };
    }
    if (rollupProjectSubtasks) {
      for (const it of pgItems) {
        const subLinked = resolveEntityNoteComment('task', it.id, it.linkedNoteId);
        if (subLinked) {
          return {
            latest: { id: it.linkedNoteId || 'note', text: subLinked.text, createdAt: subLinked.updatedAt || '' },
            html: subLinked.html,
            count: 1,
          };
        }
      }
      const rollup = collectProjectRollupComments(proj, pgItems, projectIndex);
      return {
        latest: rollup[0],
        html: undefined as string | undefined,
        count: rollup.length,
      };
    }
    return {
      latest: getLatestStatusComment(proj.statusComments),
      html: undefined as string | undefined,
      count: proj.statusComments?.length ?? 0,
    };
  };

  if (releases && releases.length > 0) {
    const releaseGroups = groupItemsByReleaseAndProject(items, projects, releases);

    for (const rg of releaseGroups) {
      const relNote = resolveEntityNoteComment('release', rg.release.id, rg.release.linkedNoteId);
      // Release Row
      rows.push({
        rowId: `rel-${rg.release.id}`,
        level: 'RELEASE',
        hierarchyLabel: 'RELEASE',
        displayId: rg.release.code,
        wbsCode: rg.release.code,
        name: rg.release.name,
        releaseCode: rg.release.code,
        releaseId: rg.release.id,
        projectName: '—',
        platform: '—',
        team: '—',
        alertLevel: undefined,
        type: 'Release',
        startDate: rg.startDate,
        endDate: rg.endDate,
        duration: rg.duration,
        slack: 0,
        progress: `${rg.progress}%`,
        dependency: '—',
        dependencyPredecessorName: '—',
        isCritical: false,
        isExternal: false,
        compliance: 'Conforme',
        tags: [],
        tagsLabel: '—',
        latestComment: relNote?.text || '—',
        latestCommentHtml: relNote?.html,
        latestCommentDate: relNote?.updatedAt,
        commentsCount: relNote ? 1 : 0,
        notes: '—',
      });

      for (const pg of rg.projectGroups) {
        const platformLabel = normalizePlatform(pg.project.platform) || 'iOS/Android';
        const projCommentInfo = buildProjectLatestComment(pg.project, pg.items, pg.projectIndex);
        // Project Row
        rows.push({
          rowId: `proj-${pg.project.id}`,
          level: 'PROYECTO',
          hierarchyLabel: '  └─ PROYECTO',
          displayId: `P${pg.projectIndex}`,
          wbsCode: `P${pg.projectIndex}`,
          name: pg.project.name,
          releaseCode: rg.release.code,
          releaseId: rg.release.id,
          projectName: pg.project.name,
          projectId: pg.project.id,
          platform: platformLabel,
          team: collectProjectTeams(pg.items),
          alertLevel: pg.project.alertLevel ?? 0,
          type: 'Proyecto',
          startDate: pg.startDate,
          endDate: pg.endDate,
          duration: pg.duration,
          slack: 0,
          progress: `${pg.progress}%`,
          dependency: '—',
          dependencyPredecessorName: '—',
          isCritical: false,
          isExternal: false,
          compliance: 'Conforme',
          tags: rollupProjectSubtasks
            ? collectProjectRollupTags(pg.project, pg.items)
            : pg.project.tags || [],
          tagsLabel: formatTagsForExport(
            rollupProjectSubtasks
              ? collectProjectRollupTags(pg.project, pg.items)
              : pg.project.tags
          ),
          latestComment: formatStatusCommentForExport(projCommentInfo.latest),
          latestCommentHtml: projCommentInfo.html,
          latestCommentDate: projCommentInfo.latest?.createdAt,
          commentsCount: projCommentInfo.count,
          notes: buildProjectNotesForRow(pg.project, pg.items, pg.projectIndex),
        });

        for (const item of pg.items) {
          const isMilestone = item.type === 'milestone';
          const typeLabel = isMilestone ? 'Hito' : 'Tarea';
          const levelLabel = isMilestone ? '      └─ HITO' : '      └─ TAREA';
          const wbsCode = String(item.wbs ?? item.id);
          const isCritical = Boolean(item.isCritical);
          const isExternal = Boolean(item.isExternal);

          const effectiveRel = item.releaseId
            ? releases.find((r) => r.id === item.releaseId) || rg.release
            : rg.release;
          const effectiveReleaseCode = effectiveRel?.code || rg.release.code;
          const effectiveReleaseId = effectiveRel?.id || rg.release.id;

          const violations = checkTaskReleaseCompliance(item, pg.project, effectiveRel);
          const complianceLabel =
            violations.length === 0
              ? 'Conforme'
              : `Alerta: ${violations[0].milestoneCode} (+${violations[0].daysLate}d)`;

          const deps = item.dependencies || [];
          const depNames = deps.map((depId) => resolveDependencyName(depId, items, item));
          const depTargetNames = deps.map((depId) => {
            const targetItem = items.find(
              (it) => it.id === depId || String(it.wbs ?? '') === depId
            );
            return targetItem ? targetItem.name : depId;
          });

          rows.push({
            rowId: `${item.id}-0`,
            itemId: item.id,
            level: isMilestone ? 'HITO' : 'TAREA',
            hierarchyLabel: levelLabel,
            displayId: item.displayId || (item.projectId ? `P${pg.projectIndex}-T${item.taskIndex || item.wbs}` : `T${item.taskIndex || item.wbs}`),
            wbsCode,
            name: item.name,
            releaseCode: effectiveReleaseCode,
            releaseId: effectiveReleaseId,
            projectName: pg.project.name,
            projectId: pg.project.id,
            platform: normalizePlatform(item.platform) || platformLabel,
            team: item.assignee?.trim() || '—',
            alertLevel: item.alertLevel ?? pg.project.alertLevel ?? 0,
            type: typeLabel,
            startDate: item.startDate,
            endDate: item.endDate,
            duration: item.duration,
            slack: item.slack || 0,
            progress: `${item.progress || 0}%`,
            dependency: depNames.length > 0 ? depNames.join(', ') : '—',
            dependencyPredecessorName: depTargetNames.length > 0 ? depTargetNames.join(', ') : '—',
            isCritical,
            isExternal,
            compliance: complianceLabel,
            tags: item.tags || [],
            tagsLabel: formatTagsForExport(item.tags),
            ...(() => {
              const itemLinked = resolveEntityNoteComment('task', item.id, item.linkedNoteId);
              if (itemLinked) {
                return {
                  latestComment: itemLinked.text,
                  latestCommentHtml: itemLinked.html,
                  latestCommentDate: itemLinked.updatedAt,
                  commentsCount: 1,
                };
              }
              return {
                latestComment: formatStatusCommentForExport(getLatestStatusComment(item.statusComments)),
                latestCommentDate: getLatestStatusComment(item.statusComments)?.createdAt,
                commentsCount: item.statusComments?.length ?? 0,
              };
            })(),
            notes: item.notes?.trim() || '—',
            isDepRow: false,
          });
        }
      }
    }
  } else {
    // Fallback: group by projects only
    const projectGroups = groupItemsByProject(items, projects);
    for (const pg of projectGroups) {
      const platformLabel = normalizePlatform(pg.project.platform) || 'iOS/Android';
      const projCommentInfo = buildProjectLatestComment(pg.project, pg.items, pg.projectIndex);
      rows.push({
        rowId: `proj-${pg.project.id}`,
        level: 'PROYECTO',
        hierarchyLabel: 'PROYECTO',
        displayId: `P${pg.projectIndex}`,
        wbsCode: `P${pg.projectIndex}`,
        name: pg.project.name,
        releaseCode: '—',
        projectName: pg.project.name,
        projectId: pg.project.id,
        platform: platformLabel,
        team: collectProjectTeams(pg.items),
        alertLevel: pg.project.alertLevel ?? 0,
        type: 'Proyecto',
        startDate: pg.startDate,
        endDate: pg.endDate,
        duration: pg.duration,
        slack: 0,
        progress: `${pg.progress}%`,
        dependency: '—',
        dependencyPredecessorName: '—',
        isCritical: false,
        isExternal: false,
        compliance: 'Conforme',
        latestComment: formatStatusCommentForExport(projCommentInfo.latest),
        latestCommentHtml: projCommentInfo.html,
        latestCommentDate: projCommentInfo.latest?.createdAt,
        commentsCount: projCommentInfo.count,
        notes: pg.project.description?.trim() || '—',
      });

      for (const item of pg.items) {
        const isMilestone = item.type === 'milestone';
        const typeLabel = isMilestone ? 'Hito' : 'Tarea';
        const levelLabel = isMilestone ? '  └─ HITO' : '  └─ TAREA';
        const wbsCode = String(item.wbs ?? item.id);
        const isCritical = Boolean(item.isCritical);
        const isExternal = Boolean(item.isExternal);

        const deps = item.dependencies || [];
        const depNames = deps.map((depId) => resolveDependencyName(depId, items, item));
        const depTargetNames = deps.map((depId) => {
          const targetItem = items.find(
            (it) => it.id === depId || String(it.wbs ?? '') === depId
          );
          return targetItem ? targetItem.name : depId;
        });

        rows.push({
          rowId: `${item.id}-0`,
          itemId: item.id,
          level: isMilestone ? 'HITO' : 'TAREA',
          hierarchyLabel: levelLabel,
          displayId: item.displayId || (item.projectId ? `P${pg.projectIndex}-T${item.taskIndex || item.wbs}` : `T${item.taskIndex || item.wbs}`),
          wbsCode,
          name: item.name,
          releaseCode: '—',
          projectName: pg.project.name,
          projectId: pg.project.id,
          platform: normalizePlatform(item.platform) || platformLabel,
          team: item.assignee?.trim() || '—',
          alertLevel: item.alertLevel ?? pg.project.alertLevel ?? 0,
          type: typeLabel,
          startDate: item.startDate,
          endDate: item.endDate,
          duration: item.duration,
          slack:
            item.slack > 0
              ? item.slack
              : typeof (item as any).freeSlack === 'number'
              ? (item as any).freeSlack
              : item.slack || 0,
          progress: `${item.progress || 0}%`,
          dependency: depNames.length > 0 ? depNames.join(', ') : '—',
          dependencyPredecessorName: depTargetNames.length > 0 ? depTargetNames.join(', ') : '—',
          isCritical,
          isExternal,
          compliance: 'Conforme',
          ...(() => {
            const itemLinked = resolveEntityNoteComment('task', item.id, item.linkedNoteId);
            if (itemLinked) {
              return {
                latestComment: itemLinked.text,
                latestCommentHtml: itemLinked.html,
                latestCommentDate: itemLinked.updatedAt,
                commentsCount: 1,
              };
            }
            return {
              latestComment: formatStatusCommentForExport(getLatestStatusComment(item.statusComments)),
              latestCommentDate: getLatestStatusComment(item.statusComments)?.createdAt,
              commentsCount: item.statusComments?.length ?? 0,
            };
          })(),
          notes: item.notes?.trim() || '—',
          isDepRow: false,
        });
      }
    }
  }

  return rows;
}

/**
 * Generates project summary report rows (Sheet 2).
 */
export function generateProjectSummaryRows(
  releases: Release[],
  projects: GanttProject[],
  items: ComputedGanttItem[]
): ProjectSummaryReportRow[] {
  const pGroups = groupItemsByProject(items, projects);
  const rows: ProjectSummaryReportRow[] = [];

  for (const pg of pGroups) {
    const assignedRelease = releases.find((r) => r.id === pg.project.releaseId);
    const taskCount = pg.items.filter((it) => it.type !== 'milestone').length;
    const milestoneCount = pg.items.filter((it) => it.type === 'milestone').length;
    const alertLevel = pg.project.alertLevel ?? 0;

    const projDesc = (pg.project.description || '').trim();
    const taskLines: string[] = [];
    for (const it of pg.items) {
      const itDesc = (it.notes || (it as any).description || '').trim().replace(/\r?\n+/g, ' ');
      if (itDesc) {
        taskLines.push(`* ${it.name} ${itDesc}`);
      } else {
        taskLines.push(`* ${it.name}`);
      }
    }

    let description = '';
    if (projDesc && taskLines.length > 0) {
      description = `${projDesc}\n\n${taskLines.join('\n')}`;
    } else if (projDesc) {
      description = projDesc;
    } else if (taskLines.length > 0) {
      description = taskLines.join('\n');
    }

    rows.push({
      projectId: pg.project.id,
      code: `P${pg.projectIndex}`,
      projectName: pg.project.name,
      platform: normalizePlatform(pg.project.platform) || 'iOS/Android',
      team: collectProjectTeams(pg.items),
      alertLevel,
      alertLevelLabel: `Nivel ${alertLevel}`,
      releaseCode: assignedRelease ? assignedRelease.code : 'Sin asignar',
      startDate: pg.startDate,
      endDate: pg.endDate,
      duration: pg.duration,
      progress: pg.progress,
      tasksCount: taskCount,
      milestonesCount: milestoneCount,
      description,
    });
  }

  return rows;
}

/**
 * Generates releases catalog report rows (Sheet 3).
 */
export function generateReleaseSummaryRows(
  releases: Release[],
  projects: GanttProject[]
): ReleaseSummaryReportRow[] {
  const rows: ReleaseSummaryReportRow[] = [];

  for (const rel of releases) {
    const relProjects = projects.filter((p) => p.releaseId === rel.id);
    const assignedProjs = relProjects
      .map((p) => p.name)
      .join(', ');
    const keyMilestones = rel.milestones
      .map((m) => `${m.code} (${m.date})`)
      .join('; ');

    const span = getReleaseDateSpan(rel);
    rows.push({
      code: rel.code,
      name: rel.name,
      month: rel.month || '—',
      startDate: span.startDate,
      endDate: span.endDate,
      duration: span.duration || 0,
      assignedProjects: assignedProjs || 'Ninguno',
      keyMilestones: keyMilestones || 'Sin hitos',
      releaseId: rel.id,
      projectIds: relProjects.map((p) => p.id),
      platforms: relProjects.map((p) => normalizePlatform(p.platform) || 'iOS/Android'),
      alertLevels: relProjects.map((p) => p.alertLevel ?? 0),
    });
  }

  return rows;
}

/**
 * Builds a comprehensive, well-structured Excel workbook presenting releases,
 * projects, and tasks in a clean, easily readable hierarchy.
 */
export function exportFullGanttToWorkbook(
  releases: Release[],
  projects: GanttProject[],
  items: ComputedGanttItem[],
  options?: { rollupProjectSubtasks?: boolean }
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();

  // 1. SHEET 1: Cronograma Completo
  const cronoRows = generateCronogramaCompletoRows(releases, projects, items, options);
  const cronoAoa: (string | number)[][] = [
    CRONOGRAMA_HEADER,
    ...cronoRows.map((r) => [
      r.hierarchyLabel,
      r.name,
      r.releaseCode,
      r.projectName,
      r.platform,
      r.team,
      r.alertLevel !== undefined ? `Nivel ${r.alertLevel}` : '—',
      r.type,
      r.startDate,
      r.endDate,
      r.duration,
      r.slack,
      r.progress,
      r.dependency,
      r.isCritical ? 'SÍ' : 'NO',
      r.isExternal ? 'SÍ' : 'NO',
      r.compliance,
      r.tagsLabel || '—',
      r.latestComment || '—',
      r.notes,
    ]),
  ];
  const wsHierarchy = XLSX.utils.aoa_to_sheet(cronoAoa);
  wsHierarchy['!cols'] = [
    { wch: 18 }, // Jerarquía
    { wch: 38 }, // Nombre
    { wch: 16 }, // Release Asignada
    { wch: 28 }, // Proyecto
    { wch: 18 }, // Plataforma
    { wch: 18 }, // Equipo
    { wch: 14 }, // Nivel de Alerta
    { wch: 12 }, // Tipo
    { wch: 14 }, // Fecha Inicio
    { wch: 14 }, // Fecha Fin
    { wch: 14 }, // Duración
    { wch: 18 }, // Holgura
    { wch: 14 }, // Progreso
    { wch: 36 }, // Dependencia (Predecesora)
    { wch: 12 }, // Ruta Crítica
    { wch: 12 }, // Hito Externo
    { wch: 30 }, // Cumplimiento Release
    { wch: 26 }, // Etiquetas
    { wch: 44 }, // Seguimiento
    { wch: 42 }, // Notas / Descripción
  ];
  XLSX.utils.book_append_sheet(wb, wsHierarchy, 'Informe Planificación');

  // 2. SHEET 2: Catálogo Releases
  if (releases && releases.length > 0) {
    const relRows = generateReleaseSummaryRows(releases, projects);
    const relAoa: (string | number)[][] = [
      RELEASE_SUMMARY_HEADER,
      ...relRows.map((r) => [
        r.code,
        r.name,
        r.month,
        r.startDate,
        r.endDate,
        r.duration,
        r.assignedProjects,
        r.keyMilestones,
      ]),
    ];
    const wsReleases = XLSX.utils.aoa_to_sheet(relAoa);
    wsReleases['!cols'] = [
      { wch: 16 },
      { wch: 30 },
      { wch: 12 },
      { wch: 14 },
      { wch: 14 },
      { wch: 16 },
      { wch: 40 },
      { wch: 50 },
    ];
    XLSX.utils.book_append_sheet(wb, wsReleases, 'Catálogo Releases');
  }

  return wb;
}

/**
 * Parses a status comment string (optionally prefixed with `[YYYY-MM-DD] ` and `P1T1: `)
 * containing Markdown subset (**bold**, *italic*, ~~strike~~, `code`, `- ` / `1. ` lists)
 * into ExcelJS RichText runs.
 */
export function parseStatusMarkdownToExcelRichText(raw: string): ExcelJS.RichText[] {
  if (!raw || raw === '—') {
    return [{ text: raw || '—', font: { name: 'Calibri', size: 10 } }];
  }

  const runs: ExcelJS.RichText[] = [];
  const baseFont: Partial<ExcelJS.Font> = { name: 'Calibri', size: 10 };

  // Preserve leading `[YYYY-MM-DD] ` if present on first line
  let body = raw;
  const dateMatch = body.match(/^(\[\d{4}-\d{2}-\d{2}\]\s+)/);
  if (dateMatch) {
    runs.push({
      text: dateMatch[1],
      font: { ...baseFont, bold: true, color: { argb: 'FF4B5563' } },
    });
    body = body.slice(dateMatch[1].length);
  }

  const pushInlineRuns = (line: string, inheritedFont: Partial<ExcelJS.Font> = baseFont) => {
    const tokenRe = /(\{c:#[0-9a-fA-F]{6}\}[\s\S]*?\{\/c\}|\*\*[^*\n]+?\*\*|\*[^*\n]+?\*|~~[^~\n]+?~~|`[^`\n]+?`)/g;
    let lastIdx = 0;
    let match: RegExpExecArray | null;
    while ((match = tokenRe.exec(line)) !== null) {
      if (match.index > lastIdx) {
        runs.push({ text: line.slice(lastIdx, match.index), font: { ...inheritedFont } });
      }
      const token = match[0];
      if (token.startsWith('{c:') && token.endsWith('{/c}')) {
        const closeBrace = token.indexOf('}');
        const hex = token.slice(3, closeBrace).slice(1).toUpperCase();
        const inner = token.slice(closeBrace + 1, -4);
        pushInlineRuns(inner, { ...inheritedFont, color: { argb: `FF${hex}` } });
      } else if (token.startsWith('**') && token.endsWith('**')) {
        pushInlineRuns(token.slice(2, -2), { ...inheritedFont, bold: true });
      } else if (token.startsWith('~~') && token.endsWith('~~')) {
        pushInlineRuns(token.slice(2, -2), {
          ...inheritedFont,
          strike: true,
          color: inheritedFont.color || { argb: 'FF6B7280' },
        });
      } else if (token.startsWith('`') && token.endsWith('`')) {
        runs.push({
          text: token.slice(1, -1),
          font: {
            ...inheritedFont,
            name: 'Consolas',
            size: 10,
            color: inheritedFont.color || { argb: 'FF1F2937' },
          },
        });
      } else if (token.startsWith('*') && token.endsWith('*')) {
        pushInlineRuns(token.slice(1, -1), { ...inheritedFont, italic: true });
      } else {
        runs.push({ text: token, font: { ...inheritedFont } });
      }
      lastIdx = match.index + token.length;
    }
    if (lastIdx < line.length) {
      runs.push({ text: line.slice(lastIdx), font: { ...inheritedFont } });
    }
  };

  const lines = body.split(/\r?\n/);
  lines.forEach((line, idx) => {
    if (idx > 0) {
      runs.push({ text: '\n', font: { ...baseFont } });
    }
    const leadingSpaces = line.match(/^(\s*)/)?.[1] ?? '';
    const indentPrefix = leadingSpaces.length >= 2 ? '  '.repeat(Math.floor(leadingSpaces.length / 2)) : '';
    const ulMatch = line.match(/^\s*[-•*]\s+(.*)$/);
    if (ulMatch) {
      if (indentPrefix) runs.push({ text: indentPrefix, font: { ...baseFont } });
      runs.push({
        text: '• ',
        font: { ...baseFont, bold: true, color: { argb: 'FF4F46E5' } },
      });
      pushInlineRuns(ulMatch[1]);
      return;
    }
    const olMatch = line.match(/^\s*(\d+\.)\s+(.*)$/);
    if (olMatch) {
      if (indentPrefix) runs.push({ text: indentPrefix, font: { ...baseFont } });
      runs.push({
        text: `${olMatch[1]} `,
        font: { ...baseFont, bold: true, color: { argb: 'FF4F46E5' } },
      });
      pushInlineRuns(olMatch[2]);
      return;
    }
    pushInlineRuns(line);
  });

  return runs.length > 0 ? runs : [{ text: raw, font: { ...baseFont } }];
}

function parseHexToExcelArgb(rawColor?: string): { argb: string } | undefined {
  if (!rawColor) return undefined;
  const trimmed = rawColor.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(trimmed)) return { argb: `FF${trimmed.slice(1).toUpperCase()}` };
  if (/^#[0-9a-f]{3}$/.test(trimmed)) {
    const hex = trimmed.slice(1).split('').map((c) => c + c).join('').toUpperCase();
    return { argb: `FF${hex}` };
  }
  const rgb = trimmed.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgb) {
    const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0').toUpperCase();
    return { argb: `FF${toHex(Number(rgb[1]))}${toHex(Number(rgb[2]))}${toHex(Number(rgb[3]))}` };
  }
  return undefined;
}

/**
 * Converts a FreeNote HTML document into ExcelJS RichText runs preserving headings,
 * bold, italic, underline, strike, inline colors, lists/checklists, and indentation.
 */
export function parseNoteHtmlToExcelRichText(html: string): ExcelJS.RichText[] {
  const baseFont: Partial<ExcelJS.Font> = { name: 'Calibri', size: 10 };
  if (!html || !html.trim()) return [{ text: '—', font: { ...baseFont } }];

  const ast = parseHtmlToAst(html);
  const runs: ExcelJS.RichText[] = [];
  let hasOutput = false;

  const pushNewline = () => {
    if (hasOutput) {
      runs.push({ text: '\n', font: { ...baseFont } });
    }
  };

  const pushText = (text: string, font: Partial<ExcelJS.Font>) => {
    if (!text) return;
    runs.push({ text, font: { ...font } });
    hasOutput = true;
  };

  const extractColorFromStyle = (styleStr?: string): { argb: string } | undefined => {
    if (!styleStr) return undefined;
    const m = styleStr.match(/(?:^|;)\s*color\s*:\s*([^;]+)/i);
    return m ? parseHexToExcelArgb(m[1]) : undefined;
  };

  const walkInline = (node: ReturnType<typeof parseHtmlToAst>, font: Partial<ExcelJS.Font>) => {
    if (node.kind === 'text') {
      pushText(node.text, font);
      return;
    }
    if (node.tag === 'br') {
      runs.push({ text: '\n', font: { ...baseFont } });
      return;
    }
    if (node.tag === 'label' || node.tag === 'input') return;
    if (node.tag === 'span' && node.attrs['data-type'] === 'gantt-mention') {
      const code = (node.attrs['data-code'] || '').trim();
      const label = (node.attrs['data-label'] || '').trim();
      pushText(code ? `@${code} · ${label}` : `@${label}`, {
        ...font,
        bold: true,
        color: { argb: 'FF3730A3' },
      });
      return;
    }
    const nextFont: Partial<ExcelJS.Font> = { ...font };
    if (node.tag === 'strong' || node.tag === 'b') nextFont.bold = true;
    if (node.tag === 'em' || node.tag === 'i') nextFont.italic = true;
    if (node.tag === 'u') nextFont.underline = true;
    if (node.tag === 's' || node.tag === 'del' || node.tag === 'strike') nextFont.strike = true;
    if (node.tag === 'code') {
      nextFont.name = 'Consolas';
      nextFont.color = nextFont.color || { argb: 'FF1F2937' };
    }
    const color = extractColorFromStyle(node.attrs.style);
    if (color) nextFont.color = color;

    for (const child of node.children) {
      walkInline(child, nextFont);
    }
  };

  const walkList = (
    listNode: ReturnType<typeof parseHtmlToAst>,
    depth: number,
    ordered: boolean,
    isTask: boolean
  ) => {
    let idx = 1;
    for (const li of listNode.children) {
      if (li.kind !== 'element' || li.tag !== 'li') continue;
      const itemIsTask = isTask || li.attrs['data-type'] === 'taskitem' || 'data-checked' in li.attrs;
      const checked = li.attrs['data-checked'] === 'true';
      const prefix = itemIsTask ? (checked ? '☑ ' : '☐ ') : ordered ? `${idx}. ` : '• ';
      if (ordered) idx += 1;
      const indentStr = '  '.repeat(depth);

      const inlineNodes: Array<ReturnType<typeof parseHtmlToAst>> = [];
      const nestedLists: Array<ReturnType<typeof parseHtmlToAst>> = [];
      const splitLiChildren = (node: ReturnType<typeof parseHtmlToAst>) => {
        for (const c of node.children) {
          if (c.kind === 'element' && (c.tag === 'label' || c.tag === 'input')) continue;
          if (c.kind === 'element' && (c.tag === 'ul' || c.tag === 'ol')) {
            nestedLists.push(c);
          } else if (c.kind === 'element' && c.tag === 'div') {
            splitLiChildren(c);
          } else {
            inlineNodes.push(c);
          }
        }
      };
      splitLiChildren(li);

      pushNewline();
      if (indentStr) pushText(indentStr, baseFont);
      pushText(prefix, { ...baseFont, bold: true, color: { argb: 'FF4F46E5' } });
      const itemFont: Partial<ExcelJS.Font> = checked
        ? { ...baseFont, strike: true, color: { argb: 'FF6B7280' } }
        : { ...baseFont };
      for (const child of inlineNodes) {
        if (child.kind === 'element' && /^h[1-4]$/.test(child.tag)) {
          walkInline(child, { ...itemFont, bold: true, size: child.tag === 'h1' ? 12 : 11 });
        } else {
          walkInline(child, itemFont);
        }
      }
      for (const sub of nestedLists) {
        walkList(sub, depth + 1, sub.tag === 'ol', sub.attrs['data-type'] === 'tasklist');
      }
    }
  };

  const walkBlocks = (nodes: Array<ReturnType<typeof parseHtmlToAst>>) => {
    for (const node of nodes) {
      if (node.kind === 'text') {
        if (node.text.trim()) {
          pushNewline();
          pushText(node.text.trim(), baseFont);
        }
        continue;
      }
      const indentLevel = Math.max(0, Math.min(6, parseInt(node.attrs['data-indent'] || '0', 10) || 0));
      const indentStr = indentLevel > 0 ? '  '.repeat(indentLevel) : '';

      switch (node.tag) {
        case 'h1':
        case 'h2':
        case 'h3':
        case 'h4': {
          const size = node.tag === 'h1' ? 12 : node.tag === 'h2' ? 11 : 10.5;
          pushNewline();
          if (indentStr) pushText(indentStr, baseFont);
          walkInline(node, { ...baseFont, bold: true, size });
          break;
        }
        case 'p': {
          const plain = node.children.map((c) => (c.kind === 'text' ? c.text : 'x')).join('').trim();
          if (!plain && node.children.length === 0) break;
          pushNewline();
          if (indentStr) pushText(indentStr, baseFont);
          walkInline(node, baseFont);
          break;
        }
        case 'ul':
          walkList(node, indentLevel, false, node.attrs['data-type'] === 'tasklist');
          break;
        case 'ol':
          walkList(node, indentLevel, true, false);
          break;
        case 'blockquote':
          pushNewline();
          pushText('│ ', { ...baseFont, bold: true, color: { argb: 'FF6366F1' } });
          walkInline(node, { ...baseFont, italic: true, color: { argb: 'FF4B5563' } });
          break;
        case 'details':
        case 'div':
          walkBlocks(node.children);
          break;
        case 'summary':
          pushNewline();
          pushText('▾ ', { ...baseFont, bold: true, color: { argb: 'FF4F46E5' } });
          walkInline(node, { ...baseFont, bold: true });
          break;
        default:
          walkBlocks(node.children);
      }
    }
  };

  walkBlocks(ast.children);
  return runs.length > 0 ? runs : [{ text: '—', font: { ...baseFont } }];
}

function triggerExcelBufferDownload(buffer: ArrayBuffer | Uint8Array, filename: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function loadExcelJS(): Promise<typeof ExcelJS> {
  if (typeof window !== 'undefined') {
    // @ts-expect-error Browser bundle does not ship a dedicated .d.ts
    const mod = await import('exceljs/dist/exceljs.min.js');
    return (
      (mod as unknown as { default?: typeof ExcelJS }).default ||
      (window as unknown as { ExcelJS: typeof ExcelJS }).ExcelJS
    );
  }
  const nodePkg = 'exceljs';
  const mod = await import(/* @vite-ignore */ nodePkg);
  return (mod as unknown as { default?: typeof ExcelJS }).default || (mod as unknown as typeof ExcelJS);
}

/**
 * Exports full Gantt report to an ExcelJS Workbook with real RichText formatting
 * on the Seguimiento column (bold, italic, strike, monospace code, bullets).
 */
export async function exportFullGanttToExcelJSWorkbook(
  releases: Release[],
  projects: GanttProject[],
  items: ComputedGanttItem[],
  options?: { rollupProjectSubtasks?: boolean }
): Promise<ExcelJS.Workbook> {
  const ExcelJSRuntime = await loadExcelJS();
  const wb = new ExcelJSRuntime.Workbook();
  const cronoRows = generateCronogramaCompletoRows(releases, projects, items, options);

  const wsHierarchy = wb.addWorksheet('Informe Planificación');
  wsHierarchy.columns = [
    { width: 18 },
    { width: 38 },
    { width: 16 },
    { width: 28 },
    { width: 18 },
    { width: 18 },
    { width: 14 },
    { width: 12 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 18 },
    { width: 14 },
    { width: 36 },
    { width: 12 },
    { width: 12 },
    { width: 30 },
    { width: 26 },
    { width: 44 }, // Seguimiento (col 19, 1-based)
    { width: 42 },
  ];

  const headerRow = wsHierarchy.addRow(CRONOGRAMA_HEADER);
  headerRow.font = { name: 'Calibri', size: 10, bold: true };

  const commentColIndex = CRONOGRAMA_HEADER.indexOf('Seguimiento') + 1;
  for (const r of cronoRows) {
    const commentStr = r.latestComment || '—';
    const row = wsHierarchy.addRow([
      r.hierarchyLabel,
      r.name,
      r.releaseCode,
      r.projectName,
      r.platform,
      r.team,
      r.alertLevel !== undefined ? `Nivel ${r.alertLevel}` : '—',
      r.type,
      r.startDate,
      r.endDate,
      r.duration,
      r.slack,
      r.progress,
      r.dependency,
      r.isCritical ? 'SÍ' : 'NO',
      r.isExternal ? 'SÍ' : 'NO',
      r.compliance,
      r.tagsLabel || '—',
      commentStr,
      r.notes,
    ]);
    if (commentColIndex > 0 && commentStr !== '—') {
      const cell = row.getCell(commentColIndex);
      cell.value = { richText: parseStatusMarkdownToExcelRichText(commentStr) };
      cell.alignment = { wrapText: true, vertical: 'top' };
    }
  }

  if (releases && releases.length > 0) {
    const relRows = generateReleaseSummaryRows(releases, projects);
    const wsReleases = wb.addWorksheet('Catálogo Releases');
    wsReleases.columns = [
      { width: 16 },
      { width: 30 },
      { width: 12 },
      { width: 14 },
      { width: 14 },
      { width: 16 },
      { width: 40 },
      { width: 50 },
    ];
    const relHeader = wsReleases.addRow(RELEASE_SUMMARY_HEADER);
    relHeader.font = { name: 'Calibri', size: 10, bold: true };
    for (const r of relRows) {
      wsReleases.addRow([
        r.code,
        r.name,
        r.month,
        r.startDate,
        r.endDate,
        r.duration,
        r.assignedProjects,
        r.keyMilestones,
      ]);
    }
  }

  return wb;
}

/**
 * Downloads the full Gantt Excel workbook in the browser (with RichText Seguimiento cells).
 */
export async function downloadGanttExcelFile(
  releases: Release[],
  projects: GanttProject[],
  items: ComputedGanttItem[],
  filename = 'GanttFlow_Cronograma_Completo.xlsx',
  options?: { rollupProjectSubtasks?: boolean }
): Promise<void> {
  const wb = await exportFullGanttToExcelJSWorkbook(releases, projects, items, options);
  const buffer = await wb.xlsx.writeBuffer();
  triggerExcelBufferDownload(buffer as ArrayBuffer, filename);
}

export interface FilteredExcelColumnSpec {
  key: string;
  label: string;
}

export interface FilteredExcelExportPayload {
  visibleReleaseIds: Set<string>;
  visibleProjectIds: Set<string>;
  visibleItemIds: Set<string>;
  columns: FilteredExcelColumnSpec[];
  rollupProjectSubtasks?: boolean;
  freeNotes?: readonly FreeNote[];
}

const EXCEL_COL_VALUE_EXTRACTOR: Record<string, (r: CronogramaReportRow) => string | number> = {
  displayId: (r) => r.displayId || r.wbsCode || '',
  name: (r) => r.name,
  releaseCode: (r) => r.releaseCode,
  projectName: (r) => r.projectName,
  platform: (r) => r.platform,
  team: (r) => r.team,
  alertLevel: (r) =>
    r.alertLevel !== undefined ? (r.alertLevel === 0 ? 'Normal' : `Nivel ${r.alertLevel}`) : '—',
  type: (r) => r.type,
  ticketType: (r) => r.ticketType || '—',
  dates: (r) =>
    r.startDate && r.endDate ? `${r.startDate} → ${r.endDate}` : r.startDate || '—',
  startDate: (r) => r.startDate,
  endDate: (r) => r.endDate,
  duration: (r) => r.duration,
  slack: (r) => r.slack,
  progress: (r) => r.progress,
  dependency: (r) => r.dependencyPredecessorName || r.dependency,
  isCritical: (r) => (r.isCritical ? 'Sí' : 'No'),
  isExternal: (r) => (r.isExternal ? 'Sí' : 'No'),
  compliance: (r) => r.compliance,
  tags: (r) => r.tagsLabel || '—',
  statusComments: (r) => r.latestComment || '—',
  notes: (r) => r.notes,
};

/**
 * Exports an Excel workbook filtered to the currently visible rows and columns in the Unified Table.
 */
export function exportFilteredViewToWorkbook(
  releases: Release[],
  projects: GanttProject[],
  items: ComputedGanttItem[],
  payload: FilteredExcelExportPayload
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const allRows = generateCronogramaCompletoRows(releases, projects, items, {
    rollupProjectSubtasks: payload.rollupProjectSubtasks,
    freeNotes: payload.freeNotes,
  });

  const filteredRows = allRows.filter((r) => {
    if (r.level === 'RELEASE') {
      return !r.releaseId || payload.visibleReleaseIds.has(r.releaseId);
    }
    if (r.level === 'PROYECTO') {
      return Boolean(r.projectId && payload.visibleProjectIds.has(r.projectId));
    }
    return Boolean(r.itemId && payload.visibleItemIds.has(r.itemId));
  });

  const cols = payload.columns.length > 0 ? payload.columns : [{ key: 'name', label: 'Elemento' }];
  const header = ['Jerarquía', ...cols.map((c) => c.label)];
  const aoa: (string | number)[][] = [
    header,
    ...filteredRows.map((row) => [
      row.hierarchyLabel,
      ...cols.map((c) => {
        const extractor = EXCEL_COL_VALUE_EXTRACTOR[c.key];
        return extractor ? extractor(row) : '—';
      }),
    ]),
  ];

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [
    { wch: 16 },
    ...cols.map((c) => ({
      wch:
        c.key === 'statusComments' || c.key === 'notes'
          ? 44
          : c.key === 'name'
          ? 38
          : c.key === 'dependency'
          ? 32
          : 18,
    })),
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Vista Filtrada');
  return wb;
}

/**
 * Exports a filtered ExcelJS workbook with real RichText formatting on statusComments cells.
 */
export async function exportFilteredViewToExcelJSWorkbook(
  releases: Release[],
  projects: GanttProject[],
  items: ComputedGanttItem[],
  payload: FilteredExcelExportPayload
): Promise<ExcelJS.Workbook> {
  const ExcelJSRuntime = await loadExcelJS();
  const wb = new ExcelJSRuntime.Workbook();
  const allRows = generateCronogramaCompletoRows(releases, projects, items, {
    rollupProjectSubtasks: payload.rollupProjectSubtasks,
    freeNotes: payload.freeNotes,
  });

  const filteredRows = allRows.filter((r) => {
    if (r.level === 'RELEASE') {
      return !r.releaseId || payload.visibleReleaseIds.has(r.releaseId);
    }
    if (r.level === 'PROYECTO') {
      return Boolean(r.projectId && payload.visibleProjectIds.has(r.projectId));
    }
    return Boolean(r.itemId && payload.visibleItemIds.has(r.itemId));
  });

  const cols = payload.columns.length > 0 ? payload.columns : [{ key: 'name', label: 'Elemento' }];
  const ws = wb.addWorksheet('Vista Filtrada');
  ws.columns = [
    { width: 16 },
    ...cols.map((c) => ({
      width:
        c.key === 'statusComments' || c.key === 'notes'
          ? 44
          : c.key === 'name'
          ? 38
          : c.key === 'dependency'
          ? 32
          : 18,
    })),
  ];

  const headerRow = ws.addRow(['Jerarquía', ...cols.map((c) => c.label)]);
  headerRow.font = { name: 'Calibri', size: 10, bold: true };

  for (const row of filteredRows) {
    const excelRow = ws.addRow([
      row.hierarchyLabel,
      ...cols.map((c) => {
        const extractor = EXCEL_COL_VALUE_EXTRACTOR[c.key];
        return extractor ? extractor(row) : '—';
      }),
    ]);
    cols.forEach((c, idx) => {
      if (c.key === 'statusComments') {
        const rawComment = row.latestComment || '—';
        if (row.latestCommentHtml || rawComment !== '—') {
          const cell = excelRow.getCell(idx + 2);
          cell.value = {
            richText: row.latestCommentHtml
              ? parseNoteHtmlToExcelRichText(row.latestCommentHtml)
              : parseStatusMarkdownToExcelRichText(rawComment),
          };
          cell.alignment = { wrapText: true, vertical: 'top' };
        }
      }
    });
  }

  return wb;
}

export async function downloadFilteredExcelFile(
  releases: Release[],
  projects: GanttProject[],
  items: ComputedGanttItem[],
  payload: FilteredExcelExportPayload,
  filename = 'GanttFlow_Vista_Actual.xlsx'
): Promise<void> {
  const wb = await exportFilteredViewToExcelJSWorkbook(releases, projects, items, payload);
  const buffer = await wb.xlsx.writeBuffer();
  triggerExcelBufferDownload(buffer as ArrayBuffer, filename);
}
