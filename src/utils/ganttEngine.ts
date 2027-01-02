import {
  addDays,
  differenceInCalendarDays,
  format,
  isValid,
  parseISO,
  startOfDay,
} from 'date-fns';
import { es } from 'date-fns/locale';
import { normalizeReleaseTagToCanonical } from './dateDetector';
import {
  AntiDuplicateConfig,
  ComputedGanttItem,
  ComputedProjectGroup,
  ComputedReleaseGroup,
  DEFAULT_TICKET_TYPE_RULES,
  DependencyType,
  Developer,
  FitToProjectResult,
  FocusEntity,
  GanttImportResult,
  GanttItem,
  GanttProject,
  PlanCommit,
  PlanHistoryActionType,
  PlanHistoryEntry,
  ProjectAlertLevel,
  ProjectPlatform,
  ProjectTemplate,
  Release,
  SavedScenario,
  StatusComment,
  TaskColor,
  TICKET_TYPE_RULES_STORAGE_KEY,
  TicketTypeRule,
  WorkCalendarConfig,
  ZoomLevel,
} from '../types/gantt';
import {
  checkTaskReleaseCompliance,
  DEFAULT_PREDEFINED_RELEASES,
  getReleaseDateSpan,
} from './releaseEngine';

export function parseDateSafe(dateInput: unknown): Date {
  if (dateInput == null) {
    return startOfDay(new Date());
  }
  if (dateInput instanceof Date && isValid(dateInput)) {
    return startOfDay(dateInput);
  }
  if (typeof dateInput === 'number' && Number.isFinite(dateInput)) {
    const d = new Date(dateInput);
    if (isValid(d)) return startOfDay(d);
  }
  if (typeof dateInput === 'string') {
    const trimmed = dateInput.trim();
    if (!trimmed) return startOfDay(new Date());

    // Spanish & European date formats: DD/MM/YYYY or DD-MM-YYYY
    const dmyMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (dmyMatch) {
      const day = Number(dmyMatch[1]);
      const month = Number(dmyMatch[2]);
      const year = Number(dmyMatch[3]);
      const candidate = new Date(year, month - 1, day);
      if (isValid(candidate) && !isNaN(candidate.getTime())) {
        return startOfDay(candidate);
      }
    }

    // YYYY/MM/DD format
    const ymdMatch = trimmed.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
    if (ymdMatch) {
      const year = Number(ymdMatch[1]);
      const month = Number(ymdMatch[2]);
      const day = Number(ymdMatch[3]);
      const candidate = new Date(year, month - 1, day);
      if (isValid(candidate) && !isNaN(candidate.getTime())) {
        return startOfDay(candidate);
      }
    }

    try {
      const parsed = parseISO(trimmed);
      if (isValid(parsed) && !isNaN(parsed.getTime())) {
        return startOfDay(parsed);
      }
    } catch {}
    try {
      const fallback = new Date(trimmed);
      if (isValid(fallback) && !isNaN(fallback.getTime())) {
        return startOfDay(fallback);
      }
    } catch {}
  }
  return startOfDay(new Date());
}

export function formatDateISO(date: Date): string {
  return format(startOfDay(date), 'yyyy-MM-dd');
}

export function formatDateDisplay(dateStr: string, fmt = 'dd MMM yyyy'): string {
  const d = parseDateSafe(dateStr);
  return format(d, fmt, { locale: es });
}

/**
 * Formats a date for the interactive timeline cursor scrubber.
 * Example: '28 Oct 2026', '15 Ene 2027'.
 */
export function formatScrubberDate(date: Date | string | null | undefined): string {
  if (!date) return '';
  const d = typeof date === 'string' ? parseDateSafe(date) : date;
  if (!isValid(d) || isNaN(d.getTime())) return '';
  const day = format(d, 'd');
  const month = format(d, 'MMM', { locale: es }).replace('.', '');
  const monthCap = month.charAt(0).toUpperCase() + month.slice(1);
  const year = format(d, 'yyyy');
  return `${day} ${monthCap} ${year}`;
}

/**
 * Given startDate and duration (inclusive calendar days for tasks, 0 for milestones),
 * calculates endDate.
 * Convention:
 * - Milestone: duration = 0, startDate === endDate
 * - Task: duration >= 1. A 1-day task starting on 2026-10-28 ends on 2026-10-28 (occupies 1 full day cell).
 *   A 5-day task starting on 2026-10-28 ends on 2026-11-01 (28, 29, 30, 31, 1 = 5 days).
 */
export function isWorkingDay(date: Date, calendar?: WorkCalendarConfig): boolean {
  if (!calendar?.workdaysOnly) return true;
  const day = date.getDay();
  if (day === 0 || day === 6) return false;
  if (calendar.holidays && calendar.holidays.length > 0) {
    const iso = formatDateISO(date);
    if (calendar.holidays.includes(iso)) return false;
  }
  return true;
}

export function snapToNextWorkingDay(date: Date, calendar?: WorkCalendarConfig): Date {
  if (!calendar?.workdaysOnly) return date;
  let cur = date;
  let guard = 0;
  while (!isWorkingDay(cur, calendar) && guard < 366) {
    cur = addDays(cur, 1);
    guard++;
  }
  return cur;
}

export function calculateEndDateFromDuration(
  startDate: string,
  duration: number,
  type: 'task' | 'milestone' = 'task',
  calendar?: WorkCalendarConfig
): string {
  const start = parseDateSafe(startDate);
  if (type === 'milestone' || duration <= 0) {
    return formatDateISO(start);
  }
  const safeDuration = Math.max(1, Math.round(duration));
  if (!calendar?.workdaysOnly) {
    return formatDateISO(addDays(start, safeDuration - 1));
  }
  let cur = snapToNextWorkingDay(start, calendar);
  let remaining = safeDuration - 1;
  let guard = 0;
  while (remaining > 0 && guard < 3650) {
    cur = addDays(cur, 1);
    if (isWorkingDay(cur, calendar)) {
      remaining--;
    }
    guard++;
  }
  return formatDateISO(cur);
}

/**
 * Given startDate and endDate, calculates inclusive duration in days (or working days).
 */
export function calculateDurationFromDates(
  startDate: string,
  endDate: string,
  type: 'task' | 'milestone' = 'task',
  calendar?: WorkCalendarConfig
): number {
  if (type === 'milestone') return 0;
  const start = parseDateSafe(startDate);
  const end = parseDateSafe(endDate);
  if (!calendar?.workdaysOnly) {
    const diff = differenceInCalendarDays(end, start) + 1;
    return Math.max(1, diff);
  }
  if (end < start) return 1;
  let count = 0;
  let cur = start;
  let guard = 0;
  while (cur <= end && guard < 3650) {
    if (isWorkingDay(cur, calendar)) count++;
    cur = addDays(cur, 1);
    guard++;
  }
  return Math.max(1, count);
}

const VALID_COLORS = new Set<TaskColor>([
  'indigo',
  'blue',
  'emerald',
  'amber',
  'rose',
  'violet',
  'cyan',
  'teal',
  'orange',
  'pink',
  'slate',
  'sky',
  'lime',
]);

export const TEAM_COLOR_PALETTE: TaskColor[] = [
  'cyan',
  'violet',
  'blue',
  'emerald',
  'amber',
  'rose',
  'indigo',
];

/**
 * Deterministically resolves a distinct TaskColor for a team/assignee name.
 * Well-known software engineering roles receive intuitive distinct colors.
 */
export function getTeamColor(teamName?: string | null): TaskColor {
  if (!teamName || !teamName.trim()) {
    return 'indigo';
  }
  const clean = teamName.trim().toLowerCase();

  // Keyword-based matching for common software engineering disciplines
  if (/\b(qa|test|testing|calidad|pruebas|tester|qa lead)\b/.test(clean) || clean.includes('qa')) {
    return 'cyan';
  }
  if (/\b(front|frontend|front-end|ui|ux|design|diseño|web)\b/.test(clean)) {
    return 'violet';
  }
  if (/\b(back|backend|back-end|api|core|server|servicios|datos|db|database|dba)\b/.test(clean)) {
    return 'blue';
  }
  if (/\b(devops|infra|infrastructure|cloud|sre|ops|sysadmin|sistemas|plataforma)\b/.test(clean)) {
    return 'emerald';
  }
  if (/\b(pm|product|producto|lead|gestion|gestión|scrum|manager|owner|dirección|direccion)\b/.test(clean)) {
    return 'amber';
  }
  if (/\b(sec|security|seguridad|ciso|audit|legal)\b/.test(clean)) {
    return 'rose';
  }

  // Consistent hash across vivid colors so each arbitrary team gets a distinct color
  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  }
  const vividPalette: TaskColor[] = ['cyan', 'violet', 'blue', 'emerald', 'amber', 'rose'];
  return vividPalette[hash % vividPalette.length];
}

/**
 * Returns the effective color for an item, taking into account team assignment
 * when no custom non-default color is set.
 */
export function getItemEffectiveColor(item: {
  type?: 'task' | 'milestone';
  color?: TaskColor;
  assignee?: string;
  customColor?: boolean;
}): TaskColor {
  if (item.type === 'milestone') {
    return item.color || 'amber';
  }
  if (item.customColor && item.color && VALID_COLORS.has(item.color)) {
    return item.color;
  }
  if (item.color && item.color !== 'indigo' && VALID_COLORS.has(item.color)) {
    return item.color;
  }
  if (item.assignee && item.assignee.trim()) {
    return getTeamColor(item.assignee);
  }
  return item.color && VALID_COLORS.has(item.color) ? item.color : 'indigo';
}

/**
 * Palette used by the automatic coloring algorithm. Ordered so that consecutive
 * colors are visually distinct (similar hues such as blue/indigo/sky are spread apart).
 */
export const AUTO_COLOR_PALETTE: TaskColor[] = [
  'indigo',
  'emerald',
  'amber',
  'rose',
  'cyan',
  'violet',
  'orange',
  'teal',
  'pink',
  'blue',
  'lime',
  'sky',
];

/**
 * Picks the palette color that is least used among `usedColors`.
 * Ties are resolved by palette order, so colors repeat only after all have been used.
 */
export function pickLeastUsedColor(
  usedColors: Array<TaskColor | undefined>,
  palette: TaskColor[] = AUTO_COLOR_PALETTE
): TaskColor {
  const counts = new Map<TaskColor, number>(palette.map((c) => [c, 0]));
  for (const c of usedColors) {
    if (c && counts.has(c)) counts.set(c, (counts.get(c) || 0) + 1);
  }
  let best = palette[0];
  let bestCount = Infinity;
  for (const c of palette) {
    const n = counts.get(c) || 0;
    if (n < bestCount) {
      best = c;
      bestCount = n;
    }
  }
  return best;
}

/** Suggests a color for a new project, minimizing repetition among projects of the same release. */
export function suggestProjectColor(
  projects: GanttProject[],
  releaseId?: string
): TaskColor {
  const group = projects.filter((p) => (p.releaseId || undefined) === (releaseId || undefined));
  return pickLeastUsedColor(group.map((p) => p.color));
}

/** Suggests a color for a new task, minimizing repetition among the tasks of the same project. */
export function suggestTaskColor(items: GanttItem[], projectId: string): TaskColor {
  const group = items.filter((it) => it.projectId === projectId && it.type === 'task');
  return pickLeastUsedColor(group.map((it) => getItemEffectiveColor(it)));
}

/**
 * Recolors all projects of a release (or those without release when `releaseId` is undefined)
 * cycling through the palette so repetition is minimal. Locked projects keep their color.
 */
export function autoColorProjectsInRelease(
  projects: GanttProject[],
  releaseId?: string
): GanttProject[] {
  let cursor = 0;
  return projects.map((p) => {
    if ((p.releaseId || undefined) !== (releaseId || undefined)) return p;
    if (p.locked) {
      cursor++;
      return p;
    }
    const color = AUTO_COLOR_PALETTE[cursor % AUTO_COLOR_PALETTE.length];
    cursor++;
    return p.color === color ? p : { ...p, color };
  });
}

/**
 * Recolors all tasks (not milestones) of a project cycling through the palette.
 * Colors are marked as custom so they persist over team-based default colors.
 */
export function autoColorTasksInProject(
  items: GanttItem[],
  projectId: string
): GanttItem[] {
  let cursor = 0;
  return items.map((it) => {
    if (it.projectId !== projectId || it.type !== 'task') return it;
    const color = AUTO_COLOR_PALETTE[cursor % AUTO_COLOR_PALETTE.length];
    cursor++;
    return it.color === color && it.customColor ? it : { ...it, color, customColor: true };
  });
}

export const DEMO_PROJECT_IDS = new Set<string>([
  'proj-discovery',
  'proj-core',
  'proj-release',
  'proj-cloud-foundation',
  'proj-cloud-cutover',
  'proj-init',
  'proj-exec',
]);

export const DEMO_SCENARIO_IDS = new Set<string>([
  'scen-saas-v2',
  'saas-launch',
  'cloud-migration',
  'blank-project',
]);

export function isDemoProject(raw?: Partial<GanttProject> | null): boolean {
  if (!raw) return false;
  if (typeof raw.isDemo === 'boolean') return raw.isDemo;
  const rawId = raw.id != null ? String(raw.id).trim() : '';
  if (rawId && DEMO_PROJECT_IDS.has(rawId)) return true;
  return false;
}

export function isDemoScenario(raw?: Partial<SavedScenario> | null): boolean {
  if (!raw) return false;
  if (Array.isArray(raw.projects) && raw.projects.length > 0) {
    const hasExplicitFlags = raw.projects.some((p) => typeof p?.isDemo === 'boolean');
    if (hasExplicitFlags) {
      return raw.projects.every((p) => isDemoProject(p));
    }
  }
  if (typeof raw.isDemo === 'boolean') return raw.isDemo;
  const rawId = raw.id != null ? String(raw.id).trim() : '';
  if (rawId && (DEMO_SCENARIO_IDS.has(rawId) || rawId.startsWith('template:'))) {
    return true;
  }
  return false;
}

export function normalizePlatform(
  raw?: string | null
): ProjectPlatform | undefined {
  if (!raw) return undefined;
  const trimmed = String(raw).trim();
  if (trimmed === 'iOS') return 'iOS';
  if (trimmed === 'Android') return 'Android';
  if (trimmed === 'iOS/Android' || trimmed === 'Multiplataforma') return 'iOS/Android';
  return undefined;
}

export function formatTaskDisplayId(
  projectIndex: number | undefined,
  taskIndex: number,
  isStandalone = false
): string {
  const safeTaskIdx = Math.max(1, Math.round(taskIndex || 1));
  if (isStandalone || !projectIndex) {
    return `T${safeTaskIdx}`;
  }
  return `P${Math.round(projectIndex)}-T${safeTaskIdx}`;
}

export function normalizeAlertLevel(rawVal: unknown): ProjectAlertLevel | undefined {
  if (rawVal === undefined || rawVal === null || rawVal === '') return undefined;
  const parsedAlert = Number(rawVal);
  if (parsedAlert === 0 || parsedAlert === 1 || parsedAlert === 2 || parsedAlert === 3) {
    return parsedAlert as ProjectAlertLevel;
  }
  return undefined;
}

export interface ProjectRollupComment extends StatusComment {
  ownerType: 'project' | 'item';
  ownerId: string;
  sourceCode?: string;
  sourceName?: string;
}

export interface ProjectSubtaskNoteSummary {
  itemId: string;
  code: string;
  name: string;
  notes: string;
}

export function sanitizeStatusComments(raw: unknown): StatusComment[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const cleaned: StatusComment[] = [];
  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const text = typeof obj.text === 'string' ? obj.text.trim() : '';
    if (!text) continue;
    const rawDate = typeof obj.createdAt === 'string' && obj.createdAt.trim()
      ? obj.createdAt.trim()
      : new Date().toISOString();
    const id =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim()
        : `sc-${i + 1}-${Date.now()}`;
    const comment: StatusComment = {
      id,
      text,
      createdAt: rawDate,
    };
    const pBefore = typeof obj.progressBefore === 'number' && Number.isFinite(obj.progressBefore)
      ? Math.min(100, Math.max(0, Math.round(obj.progressBefore)))
      : undefined;
    const pAfter = typeof obj.progressAfter === 'number' && Number.isFinite(obj.progressAfter)
      ? Math.min(100, Math.max(0, Math.round(obj.progressAfter)))
      : undefined;
    if (pBefore !== undefined && pAfter !== undefined) {
      comment.progressBefore = pBefore;
      comment.progressAfter = pAfter;
    }
    const aBefore = normalizeAlertLevel(obj.alertLevelBefore);
    const aAfter = normalizeAlertLevel(obj.alertLevelAfter);
    if (aBefore !== undefined && aAfter !== undefined) {
      comment.alertLevelBefore = aBefore;
      comment.alertLevelAfter = aAfter;
    }
    cleaned.push(comment);
  }
  if (cleaned.length === 0) return undefined;
  cleaned.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return cleaned;
}

export function getLatestStatusComment(
  comments?: StatusComment[]
): StatusComment | undefined {
  if (!Array.isArray(comments) || comments.length === 0) return undefined;
  let latest = comments[0];
  let latestTs = new Date(latest.updatedAt || latest.createdAt).getTime();
  for (let i = 1; i < comments.length; i++) {
    const ts = new Date(comments[i].updatedAt || comments[i].createdAt).getTime();
    if (ts > latestTs) {
      latest = comments[i];
      latestTs = ts;
    }
  }
  return latest;
}

export function getUnifiedStatusNote(comments?: StatusComment[]): {
  id?: string;
  text: string;
  createdAt?: string;
  updatedAt?: string;
} {
  if (!Array.isArray(comments) || comments.length === 0) {
    return { text: '' };
  }
  if (comments.length === 1) {
    const only = comments[0];
    return {
      id: only.id,
      text: only.text || '',
      createdAt: only.createdAt,
      updatedAt: only.updatedAt || only.createdAt,
    };
  }
  const sorted = [...comments].sort(
    (a, b) =>
      new Date(b.updatedAt || b.createdAt).getTime() -
      new Date(a.updatedAt || a.createdAt).getTime()
  );
  const combined = sorted
    .map((c) => (c.text || '').trim())
    .filter(Boolean)
    .join('\n\n');
  return {
    id: sorted[0].id,
    text: combined,
    createdAt: sorted[sorted.length - 1].createdAt,
    updatedAt: sorted[0].updatedAt || sorted[0].createdAt,
  };
}

export function saveUnifiedStatusNoteForItem(
  item: GanttItem,
  payload: {
    text: string;
    nextAlertLevel?: ProjectAlertLevel;
    nextProgress?: number;
    nowIso?: string;
  }
): GanttItem {
  const trimmed = payload.text.trim();
  const nowIso = payload.nowIso || new Date().toISOString();
  const prevComments = Array.isArray(item.statusComments) ? item.statusComments : [];
  const prevAlert = (item.alertLevel ?? 0) as ProjectAlertLevel;
  const prevProgress = typeof item.progress === 'number' ? item.progress : 0;

  let resolvedAlert: ProjectAlertLevel | undefined;
  let resolvedProgress: number | undefined;

  if (payload.nextAlertLevel !== undefined && payload.nextAlertLevel !== prevAlert) {
    resolvedAlert = payload.nextAlertLevel;
  }
  if (payload.nextProgress !== undefined) {
    const clamped = Math.min(100, Math.max(0, Math.round(payload.nextProgress)));
    if (clamped !== prevProgress) {
      resolvedProgress = clamped;
    }
  }

  if (!trimmed) {
    return {
      ...item,
      ...(resolvedAlert !== undefined ? { alertLevel: resolvedAlert } : {}),
      ...(resolvedProgress !== undefined ? { progress: resolvedProgress } : {}),
      statusComments: undefined,
    };
  }

  const existingFirst = prevComments[0];
  const existingOldest = prevComments[prevComments.length - 1];
  const note: StatusComment = {
    id: existingFirst?.id || `sc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    text: trimmed,
    createdAt: existingOldest?.createdAt || nowIso,
    updatedAt: nowIso,
    ...(resolvedAlert !== undefined
      ? { alertLevelBefore: prevAlert, alertLevelAfter: resolvedAlert }
      : {}),
    ...(resolvedProgress !== undefined
      ? { progressBefore: prevProgress, progressAfter: resolvedProgress }
      : {}),
  };

  return {
    ...item,
    ...(resolvedAlert !== undefined ? { alertLevel: resolvedAlert } : {}),
    ...(resolvedProgress !== undefined ? { progress: resolvedProgress } : {}),
    statusComments: [note],
  };
}

export function saveUnifiedStatusNoteForProject(
  project: GanttProject,
  payload: {
    text: string;
    nextAlertLevel?: ProjectAlertLevel;
    nowIso?: string;
  }
): GanttProject {
  const trimmed = payload.text.trim();
  const nowIso = payload.nowIso || new Date().toISOString();
  const prevComments = Array.isArray(project.statusComments) ? project.statusComments : [];
  const prevAlert = (project.alertLevel ?? 0) as ProjectAlertLevel;

  let resolvedAlert: ProjectAlertLevel | undefined;
  if (payload.nextAlertLevel !== undefined && payload.nextAlertLevel !== prevAlert) {
    resolvedAlert = payload.nextAlertLevel;
  }

  if (!trimmed) {
    return {
      ...project,
      ...(resolvedAlert !== undefined ? { alertLevel: resolvedAlert } : {}),
      statusComments: undefined,
    };
  }

  const existingFirst = prevComments[0];
  const existingOldest = prevComments[prevComments.length - 1];
  const note: StatusComment = {
    id: existingFirst?.id || `sc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    text: trimmed,
    createdAt: existingOldest?.createdAt || nowIso,
    updatedAt: nowIso,
    ...(resolvedAlert !== undefined
      ? { alertLevelBefore: prevAlert, alertLevelAfter: resolvedAlert }
      : {}),
  };

  return {
    ...project,
    ...(resolvedAlert !== undefined ? { alertLevel: resolvedAlert } : {}),
    statusComments: [note],
  };
}

export function addStatusCommentToItem(
  item: GanttItem,
  payload: {
    text: string;
    nextProgress?: number;
    nextAlertLevel?: ProjectAlertLevel;
    now?: Date;
  }
): GanttItem {
  const trimmed = payload.text.trim();
  if (!trimmed) return item;
  const now = payload.now ?? new Date();
  const currentProgress = Math.min(100, Math.max(0, Math.round(item.progress ?? 0)));
  const currentAlert: ProjectAlertLevel = (item.alertLevel ?? 0) as ProjectAlertLevel;

  const comment: StatusComment = {
    id: `sc-${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
    text: trimmed,
    createdAt: now.toISOString(),
  };

  let resolvedProgress = currentProgress;
  if (payload.nextProgress !== undefined) {
    const clamped = Math.min(100, Math.max(0, Math.round(payload.nextProgress)));
    if (clamped !== currentProgress) {
      comment.progressBefore = currentProgress;
      comment.progressAfter = clamped;
      resolvedProgress = clamped;
    }
  }

  let resolvedAlert = item.alertLevel;
  if (payload.nextAlertLevel !== undefined && payload.nextAlertLevel !== currentAlert) {
    comment.alertLevelBefore = currentAlert;
    comment.alertLevelAfter = payload.nextAlertLevel;
    resolvedAlert = payload.nextAlertLevel;
  }

  const prevComments = Array.isArray(item.statusComments) ? item.statusComments : [];
  return {
    ...item,
    progress: resolvedProgress,
    ...(resolvedAlert !== undefined ? { alertLevel: resolvedAlert } : {}),
    statusComments: [comment, ...prevComments],
  };
}

export function addStatusCommentToProject(
  project: GanttProject,
  payload: {
    text: string;
    nextAlertLevel?: ProjectAlertLevel;
    now?: Date;
  }
): GanttProject {
  const trimmed = payload.text.trim();
  if (!trimmed) return project;
  const now = payload.now ?? new Date();
  const currentAlert: ProjectAlertLevel = (project.alertLevel ?? 0) as ProjectAlertLevel;

  const comment: StatusComment = {
    id: `sc-${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
    text: trimmed,
    createdAt: now.toISOString(),
  };

  let resolvedAlert = project.alertLevel;
  if (payload.nextAlertLevel !== undefined && payload.nextAlertLevel !== currentAlert) {
    comment.alertLevelBefore = currentAlert;
    comment.alertLevelAfter = payload.nextAlertLevel;
    resolvedAlert = payload.nextAlertLevel;
  }

  const prevComments = Array.isArray(project.statusComments) ? project.statusComments : [];
  return {
    ...project,
    ...(resolvedAlert !== undefined ? { alertLevel: resolvedAlert } : {}),
    statusComments: [comment, ...prevComments],
  };
}

export function deleteStatusCommentFromEntity<T extends { statusComments?: StatusComment[] }>(
  entity: T,
  commentId: string
): T {
  const prev = Array.isArray(entity.statusComments) ? entity.statusComments : [];
  const next = prev.filter((c) => c.id !== commentId);
  return {
    ...entity,
    statusComments: next.length > 0 ? next : undefined,
  };
}

export function updateStatusCommentInEntity<T extends { statusComments?: StatusComment[] }>(
  entity: T,
  commentId: string,
  nextText: string,
  nowIso: string = new Date().toISOString()
): T {
  const trimmed = nextText.trim();
  if (!trimmed) return entity;
  const prev = Array.isArray(entity.statusComments) ? entity.statusComments : [];
  let changed = false;
  const next = prev.map((c) => {
    if (c.id !== commentId) return c;
    changed = true;
    return {
      ...c,
      text: trimmed,
      updatedAt: nowIso,
    };
  });
  if (!changed) return entity;
  return {
    ...entity,
    statusComments: next,
  };
}

export function collectProjectRollupComments(
  project: GanttProject,
  projectItems: ComputedGanttItem[],
  projectIndex?: number
): ProjectRollupComment[] {
  const own: ProjectRollupComment[] = (project.statusComments || []).map((c) => ({
    ...c,
    ownerType: 'project',
    ownerId: project.id,
  }));

  const children: ProjectRollupComment[] = [];
  for (const it of projectItems) {
    if (!Array.isArray(it.statusComments) || it.statusComments.length === 0) continue;
    const code =
      extractTicketCode(it.name) ||
      it.displayId ||
      (projectIndex ? `P${projectIndex}-T${it.taskIndex || it.wbs}` : `T${it.taskIndex || it.wbs}`);
    for (const c of it.statusComments) {
      children.push({
        ...c,
        ownerType: 'item',
        ownerId: it.id,
        sourceCode: code,
        sourceName: it.name,
      });
    }
  }

  return [...own, ...children].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export function extractTicketCode(name?: string): string | undefined {
  if (!name) return undefined;
  const match = name.match(/\b([A-Z]{2,10})\s*-\s*(\d+)\b/);
  if (!match) return undefined;
  return `${match[1]}-${match[2]}`;
}

export const TEMP_TICKET_CODE_REGEX = /^TEMP-\d{6}$/i;
const LEGACY_TEMP_TICKET_CODE_REGEX = /^TEMP-[A-Z0-9]{6}$/i;

/** Returns true if code matches the numeric temporary ticket format TEMP-###### (6 digits). */
export function isTempTicketCode(code?: string | null): boolean {
  if (!code) return false;
  return TEMP_TICKET_CODE_REGEX.test(String(code).trim());
}

/**
 * Extracts a definitive (non-TEMP) ticket code such as HDEV-776683, DIGI-23360, SCR-12, HUAT-45.
 */
export function extractDefinitiveTicketCode(name?: string | null): string | undefined {
  const code = extractTicketCode(name ?? undefined);
  if (!code || code.toUpperCase().startsWith('TEMP-')) return undefined;
  return code;
}

/**
 * Generates a unique numeric temporary ticket code of the form TEMP-###### (6 digits, 0-9 only).
 */
export function generateTempTicketCode(existingCodes?: Iterable<string>): string {
  const used = new Set<string>();
  if (existingCodes) {
    for (const c of existingCodes) {
      if (c) used.add(String(c).trim().toUpperCase());
    }
  }
  for (let attempt = 0; attempt < 500; attempt++) {
    let suffix = '';
    for (let i = 0; i < 6; i++) {
      suffix += String(Math.floor(Math.random() * 10));
    }
    const candidate = `TEMP-${suffix}`;
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  // Extremely unlikely fallback using numeric timestamp digits
  let numeric = Number(String(Date.now()).slice(-6));
  for (let i = 0; i < 1000; i++) {
    const candidate = `TEMP-${String((numeric + i) % 1000000).padStart(6, '0')}`;
    if (!used.has(candidate)) return candidate;
  }
  return `TEMP-${String(numeric).padStart(6, '0')}`;
}

/** Collects all existing TEMP-XXXXXX codes currently assigned across projects and items. */
export function collectUsedTempCodes(
  projects?: Array<{ tempCode?: string | null }>,
  items?: Array<{ tempCode?: string | null }>
): Set<string> {
  const used = new Set<string>();
  for (const p of projects || []) {
    if (isTempTicketCode(p.tempCode)) used.add(String(p.tempCode).trim().toUpperCase());
  }
  for (const it of items || []) {
    if (isTempTicketCode(it.tempCode)) used.add(String(it.tempCode).trim().toUpperCase());
  }
  return used;
}

/**
 * Resolves the effective display/ticket code for a project or task:
 * 1. Definitive ticket code extracted from name (e.g. HDEV-776683, DIGI-23360)
 * 2. Persistent temporary code (TEMP-XXXXXX) if present
 * 3. undefined
 */
export function resolveEntityTicketCode(
  entity?: { name?: string | null; tempCode?: string | null } | null
): string | undefined {
  if (!entity) return undefined;
  const definitive = extractDefinitiveTicketCode(entity.name);
  if (definitive) return definitive;
  if (isTempTicketCode(entity.tempCode)) {
    return String(entity.tempCode).trim().toUpperCase();
  }
  return undefined;
}

/**
 * Synchronizes an entity's tempCode against its current name:
 * - If name contains a definitive ticket code (HDEV-..., DIGI-..., etc.), clears tempCode.
 * - Otherwise preserves a valid existing tempCode or assigns a new unique TEMP-XXXXXX.
 */
export function syncEntityTempCode<T extends { name: string; tempCode?: string }>(
  entity: T,
  existingCodes?: Set<string>
): { entity: T; replacedTempCode?: string; newDefinitiveCode?: string; changed: boolean } {
  const definitive = extractDefinitiveTicketCode(entity.name);
  if (definitive) {
    if (entity.tempCode) {
      const oldTemp = entity.tempCode;
      const next = { ...entity };
      delete next.tempCode;
      return {
        entity: next,
        replacedTempCode: oldTemp,
        newDefinitiveCode: definitive,
        changed: true,
      };
    }
    return { entity, changed: false };
  }
  if (isTempTicketCode(entity.tempCode)) {
    const normalized = String(entity.tempCode).trim().toUpperCase();
    existingCodes?.add(normalized);
    if (entity.tempCode !== normalized) {
      return { entity: { ...entity, tempCode: normalized }, changed: true };
    }
    return { entity, changed: false };
  }
  const generated = generateTempTicketCode(existingCodes);
  existingCodes?.add(generated);
  const oldLegacyTemp =
    entity.tempCode && LEGACY_TEMP_TICKET_CODE_REGEX.test(String(entity.tempCode).trim())
      ? String(entity.tempCode).trim().toUpperCase()
      : undefined;
  return {
    entity: { ...entity, tempCode: generated },
    ...(oldLegacyTemp ? { replacedTempCode: oldLegacyTemp, newDefinitiveCode: generated } : {}),
    changed: true,
  };
}

export interface TempCodeReplacement {
  entityType: 'project' | 'task';
  entityId: string;
  oldTempCode: string;
  newCode: string;
}

/**
 * Synchronizes TEMP-XXXXXX codes across all projects and items idempotently.
 * Returns original array references when no changes are needed.
 */
export function syncPlanTempCodes<
  P extends { id: string; name: string; tempCode?: string },
  I extends { id: string; name: string; tempCode?: string },
>(
  projects: P[],
  items: I[]
): {
  nextProjects: P[];
  nextItems: I[];
  changed: boolean;
  replacements: TempCodeReplacement[];
} {
  const used = collectUsedTempCodes(projects, items);
  const replacements: TempCodeReplacement[] = [];
  let projectsChanged = false;
  let itemsChanged = false;

  const nextProjects = projects.map((p) => {
    const res = syncEntityTempCode(p, used);
    if (res.changed) {
      projectsChanged = true;
      if (res.replacedTempCode && res.newDefinitiveCode) {
        replacements.push({
          entityType: 'project',
          entityId: p.id,
          oldTempCode: res.replacedTempCode,
          newCode: res.newDefinitiveCode,
        });
      }
      return res.entity;
    }
    return p;
  });

  const nextItems = items.map((it) => {
    const res = syncEntityTempCode(it, used);
    if (res.changed) {
      itemsChanged = true;
      if (res.replacedTempCode && res.newDefinitiveCode) {
        replacements.push({
          entityType: 'task',
          entityId: it.id,
          oldTempCode: res.replacedTempCode,
          newCode: res.newDefinitiveCode,
        });
      }
      return res.entity;
    }
    return it;
  });

  return {
    nextProjects: projectsChanged ? nextProjects : projects,
    nextItems: itemsChanged ? nextItems : items,
    changed: projectsChanged || itemsChanged,
    replacements,
  };
}

export type ElementTicketType = string;

export function normalizeTicketTypeRules(raw: unknown): TicketTypeRule[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_TICKET_TYPE_RULES.map((r) => ({ ...r, prefixes: [...r.prefixes] }));
  }
  const seen = new Set<string>();
  const out: TicketTypeRule[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rawLabel = typeof obj.label === 'string' ? obj.label.trim().toUpperCase().slice(0, 16) : '';
    const rawId =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim().toUpperCase().slice(0, 16)
        : rawLabel;
    if (!rawId || seen.has(rawId)) continue;
    seen.add(rawId);
    const prefixes = Array.isArray(obj.prefixes)
      ? Array.from(
          new Set(
            obj.prefixes
              .filter((p): p is string => typeof p === 'string')
              .map((p) => p.trim().toUpperCase())
              .filter(Boolean)
          )
        )
      : [rawId];
    const color =
      typeof obj.color === 'string' && obj.color.trim()
        ? (obj.color.trim() as TaskColor)
        : ('indigo' as TaskColor);
    const defaultMatch = DEFAULT_TICKET_TYPE_RULES.find((d) => d.id === rawId);
    const defaultEndMilestoneCode =
      'defaultEndMilestoneCode' in obj
        ? typeof obj.defaultEndMilestoneCode === 'string'
          ? obj.defaultEndMilestoneCode.trim().slice(0, 24)
          : ''
        : defaultMatch?.defaultEndMilestoneCode || '';
    out.push({
      id: rawId,
      label: rawLabel || rawId,
      prefixes,
      color,
      defaultEndMilestoneCode,
    });
  }
  return out.length > 0
    ? out
    : DEFAULT_TICKET_TYPE_RULES.map((r) => ({ ...r, prefixes: [...r.prefixes] }));
}

export function loadTicketTypeRules(): TicketTypeRule[] {
  if (typeof window === 'undefined') {
    return DEFAULT_TICKET_TYPE_RULES.map((r) => ({ ...r, prefixes: [...r.prefixes] }));
  }
  try {
    const raw = window.localStorage.getItem(TICKET_TYPE_RULES_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_TICKET_TYPE_RULES.map((r) => ({ ...r, prefixes: [...r.prefixes] }));
    }
    return normalizeTicketTypeRules(JSON.parse(raw));
  } catch {
    return DEFAULT_TICKET_TYPE_RULES.map((r) => ({ ...r, prefixes: [...r.prefixes] }));
  }
}

export function saveTicketTypeRules(rules: readonly TicketTypeRule[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TICKET_TYPE_RULES_STORAGE_KEY, JSON.stringify(rules));
  } catch {
    // ignore storage errors
  }
}

/**
 * Classifies a Project, Task, or Milestone by its name prefix using configurable rules
 * (defaults: DIGI->DIGI, SCR/HDEV->SCR, SSM->SSM).
 */
export function detectElementTicketType(
  name?: string,
  rules: readonly TicketTypeRule[] = DEFAULT_TICKET_TYPE_RULES
): ElementTicketType | null {
  if (!name) return null;
  const trimmed = name.trim();
  if (!trimmed) return null;
  for (const rule of rules) {
    for (const prefix of rule.prefixes) {
      if (!prefix) continue;
      const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`^${escaped}(?=[\\s\\-_:]|\\d|$)`, 'i');
      if (re.test(trimmed)) {
        return rule.label;
      }
    }
  }
  return null;
}

/**
 * Resolves the effective ticket type: explicit manual override wins over prefix auto-detection.
 */
export function resolveElementTicketType(
  name?: string,
  explicitType?: string,
  rules: readonly TicketTypeRule[] = DEFAULT_TICKET_TYPE_RULES
): ElementTicketType | null {
  const manual = typeof explicitType === 'string' ? explicitType.trim().toUpperCase() : '';
  if (manual) return manual;
  return detectElementTicketType(name, rules);
}

/**
 * Resolves the configured automatic end date from an associated Release milestone
 * for a given ticket type (e.g. SCR / HDEV -> IOP milestone of the associated Release).
 */
export function resolveDefaultEndDateForTicketType(
  name: string | undefined,
  explicitTicketType: string | undefined,
  release: Release | undefined,
  rules: readonly TicketTypeRule[] = DEFAULT_TICKET_TYPE_RULES
): { endDate: string; milestoneCode: string } | null {
  if (!release || !Array.isArray(release.milestones) || release.milestones.length === 0) {
    return null;
  }
  const ticketType = resolveElementTicketType(name, explicitTicketType, rules);
  if (!ticketType) return null;
  const upperType = ticketType.toUpperCase();
  const rule = rules.find(
    (r) => r.label.toUpperCase() === upperType || r.id.toUpperCase() === upperType
  );
  const milestoneCode = rule?.defaultEndMilestoneCode?.trim();
  if (!milestoneCode) return null;
  const targetNorm = milestoneCode.toUpperCase();
  const ms = release.milestones.find(
    (m) =>
      m.date &&
      (m.code.trim().toUpperCase() === targetNorm || m.id.trim().toUpperCase() === targetNorm)
  );
  if (!ms || !ms.date) return null;
  return { endDate: ms.date, milestoneCode: ms.code };
}

/**
 * Detects target platform from bracketed tags in a ticket/project/task name:
 * - `[iOS]` -> `'iOS'`
 * - `[And]` (or `[Android]`) -> `'Android'`
 * - both `[iOS]` and `[And]` -> `'iOS/Android'`
 * - neither -> `undefined`
 */
export function detectPlatformFromName(name?: string): ProjectPlatform | undefined {
  if (!name) return undefined;
  const hasIOS = /\[iOS\]/i.test(name);
  const hasAndroid = /\[And(?:roid)?\]/i.test(name);
  if (hasIOS && hasAndroid) return 'iOS/Android';
  if (hasIOS) return 'iOS';
  if (hasAndroid) return 'Android';
  return undefined;
}

/**
 * Auto-assigns platform when a user edits an element's name and adds/changes `[iOS]`/`[And]` tags,
 * while respecting explicit manual platform overrides when the tags did not change.
 */
export function resolvePlatformOnRename(
  prevName: string | undefined,
  nextName: string | undefined,
  prevPlatform: ProjectPlatform | undefined,
  nextPlatform: ProjectPlatform | undefined
): ProjectPlatform | undefined {
  if (prevPlatform !== nextPlatform) return nextPlatform;
  if (prevName === nextName) return nextPlatform;
  const prevDetected = detectPlatformFromName(prevName);
  const nextDetected = detectPlatformFromName(nextName);
  if (nextDetected && nextDetected !== prevDetected) {
    return nextDetected;
  }
  return nextPlatform;
}

export function collectProjectSubtaskNotes(
  projectItems: ComputedGanttItem[],
  projectIndex?: number
): ProjectSubtaskNoteSummary[] {
  const result: ProjectSubtaskNoteSummary[] = [];
  for (const it of projectItems) {
    const trimmed = (it.notes || '').trim();
    if (!trimmed) continue;
    const ticketCode = extractTicketCode(it.name);
    const code =
      ticketCode ||
      it.displayId ||
      (projectIndex ? `P${projectIndex}-T${it.taskIndex || it.wbs}` : `T${it.taskIndex || it.wbs}`);
    result.push({
      itemId: it.id,
      code,
      name: it.name,
      notes: trimmed,
    });
  }
  return result;
}

export function formatStatusCommentForExport(
  comment: (StatusComment & { sourceCode?: string; sourceName?: string }) | undefined
): string {
  if (!comment) return '—';
  const datePrefix = comment.createdAt ? comment.createdAt.slice(0, 10) : '';
  const sourcePrefix = comment.sourceCode ? `${comment.sourceCode}: ` : '';
  return datePrefix
    ? `[${datePrefix}] ${sourcePrefix}${comment.text}`
    : `${sourcePrefix}${comment.text}`;
}

export function normalizeTag(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^#+/, '')
    .replace(/\s+/g, ' ')
    .trim();
  return normalizeReleaseTagToCanonical(cleaned) || cleaned;
}

export function sanitizeTags(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const norm = normalizeTag(entry);
    if (!norm) continue;
    const key = norm.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(norm);
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

export function getEffectiveReleaseTags(
  release: Release,
  extraTags?: string[]
): string[] {
  const map = new Map<string, string>();
  map.set('release', 'release');
  for (const t of [...(release.tags || []), ...(extraTags || [])]) {
    const norm = normalizeTag(t);
    if (norm && !map.has(norm.toLowerCase())) {
      map.set(norm.toLowerCase(), norm);
    }
  }
  return Array.from(map.values());
}

export function getEffectiveProjectTags(project: GanttProject): string[] {
  const map = new Map<string, string>();
  map.set('proyecto', 'proyecto');
  for (const t of project.tags || []) {
    const norm = normalizeTag(t);
    if (norm && !map.has(norm.toLowerCase())) {
      map.set(norm.toLowerCase(), norm);
    }
  }
  return Array.from(map.values());
}

export function getEffectiveItemTags(item: GanttItem): string[] {
  const map = new Map<string, string>();
  if (item.type !== 'milestone') {
    map.set('tarea', 'tarea');
  }
  for (const t of item.tags || []) {
    const norm = normalizeTag(t);
    if (norm && !map.has(norm.toLowerCase())) {
      map.set(norm.toLowerCase(), norm);
    }
  }
  return Array.from(map.values());
}

export function collectAllTags(
  projects: GanttProject[],
  items: GanttItem[],
  releases: Release[] = []
): string[] {
  const map = new Map<string, string>();
  if (releases.length > 0) {
    map.set('release', 'release');
  }
  if (projects.length > 0) {
    map.set('proyecto', 'proyecto');
  }
  if (items.some((it) => it.type !== 'milestone')) {
    map.set('tarea', 'tarea');
  }
  for (const r of releases) {
    for (const t of r.tags || []) {
      const norm = normalizeTag(t);
      if (norm && !map.has(norm.toLowerCase())) {
        map.set(norm.toLowerCase(), norm);
      }
    }
  }
  for (const p of projects) {
    for (const t of p.tags || []) {
      const norm = normalizeTag(t);
      if (norm && !map.has(norm.toLowerCase())) {
        map.set(norm.toLowerCase(), norm);
      }
    }
  }
  for (const it of items) {
    for (const t of it.tags || []) {
      const norm = normalizeTag(t);
      if (norm && !map.has(norm.toLowerCase())) {
        map.set(norm.toLowerCase(), norm);
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'es'));
}

export function collectProjectRollupTags(
  project: GanttProject,
  projectItems: GanttItem[]
): string[] {
  const map = new Map<string, string>();
  for (const t of project.tags || []) {
    const norm = normalizeTag(t);
    if (norm && !map.has(norm.toLowerCase())) {
      map.set(norm.toLowerCase(), norm);
    }
  }
  for (const it of projectItems) {
    for (const t of it.tags || []) {
      const norm = normalizeTag(t);
      if (norm && !map.has(norm.toLowerCase())) {
        map.set(norm.toLowerCase(), norm);
      }
    }
  }
  return Array.from(map.values());
}

export function formatTagsForExport(tags?: string[]): string {
  if (!Array.isArray(tags) || tags.length === 0) return '—';
  return tags.map((t) => `#${normalizeTag(t)}`).join(', ');
}

function sanitizeCreatedAt(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return undefined;
  return trimmed;
}

export function formatCreatedAtDisplay(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function sanitizeProject(
  raw: Partial<GanttProject>,
  fallbackIndex = 0
): GanttProject {
  const palette: TaskColor[] = ['indigo', 'violet', 'emerald', 'blue', 'amber', 'rose', 'cyan'];
  const color: TaskColor =
    raw.color && VALID_COLORS.has(raw.color)
      ? raw.color
      : palette[fallbackIndex % palette.length];

  const rawId = raw.id != null ? String(raw.id).trim() : '';
  const rawName = raw.name != null ? String(raw.name).trim() : '';
  const id = rawId || `proj-${fallbackIndex + 1}-${Date.now()}`;
  const platform = normalizePlatform(raw.platform as string | undefined) || detectPlatformFromName(rawName);

  const alertLevel = normalizeAlertLevel(raw.alertLevel);
  const tags = sanitizeTags(raw.tags);
  const statusComments = sanitizeStatusComments(raw.statusComments);
  const linkedNoteId =
    typeof raw.linkedNoteId === 'string' && raw.linkedNoteId.trim()
      ? raw.linkedNoteId.trim()
      : undefined;
  const ticketType =
    typeof raw.ticketType === 'string' && raw.ticketType.trim()
      ? raw.ticketType.trim().toUpperCase().slice(0, 16)
      : undefined;
  const tempCode =
    isTempTicketCode(raw.tempCode) && !extractDefinitiveTicketCode(rawName)
      ? String(raw.tempCode).trim().toUpperCase()
      : undefined;
  const developerIds = Array.isArray(raw.developerIds)
    ? Array.from(
        new Set(
          raw.developerIds
            .map((idVal) => (idVal != null ? String(idVal).trim() : ''))
            .filter(Boolean)
        )
      )
    : undefined;
  const createdAt = sanitizeCreatedAt(raw.createdAt);

  let projectIndex: number | undefined;
  if (
    typeof raw.projectIndex === 'number' &&
    Number.isFinite(raw.projectIndex) &&
    raw.projectIndex >= 1
  ) {
    projectIndex = Math.round(raw.projectIndex);
  } else {
    const idMatch = rawId.match(/^(?:proj-|p)(\d+)$/i);
    if (idMatch) {
      const parsedIdx = Number(idMatch[1]);
      if (Number.isFinite(parsedIdx) && parsedIdx >= 1 && parsedIdx <= 9999) {
        projectIndex = parsedIdx;
      }
    }
  }

  return {
    id,
    ...(projectIndex ? { projectIndex } : {}),
    name: rawName || `Proyecto ${fallbackIndex + 1}`,
    color,
    description: raw.description != null ? String(raw.description).trim() : undefined,
    releaseId: raw.releaseId != null ? String(raw.releaseId).trim() || undefined : undefined,
    platform,
    ...(alertLevel !== undefined ? { alertLevel } : {}),
    ...(raw.locked ? { locked: true } : {}),
    ...(raw.updated ? { updated: true } : {}),
    ...(tags ? { tags } : {}),
    ...(statusComments ? { statusComments } : {}),
    ...(linkedNoteId ? { linkedNoteId } : {}),
    ...(ticketType ? { ticketType } : {}),
    ...(tempCode ? { tempCode } : {}),
    ...(developerIds && developerIds.length > 0 ? { developerIds } : {}),
    ...(createdAt ? { createdAt } : {}),
    collapsed: Boolean(raw.collapsed),
    isDemo: isDemoProject({ ...raw, id }),
  };
}

/**
 * Returns true if a task is of type DIGI or SCR (by task name or assignee),
 * meaning it is associated with a release and aligns with its release dates.
 */
export function isReleaseAssociatedTask(
  item: { name?: string; assignee?: string } | null | undefined
): boolean {
  if (!item) return false;
  const normName = String(item.name || '').trim().toUpperCase();
  const normAssignee = String(item.assignee || '').trim().toUpperCase();
  return (
    normName === 'DIGI' ||
    normName === 'SCR' ||
    normAssignee === 'DIGI' ||
    normAssignee === 'SCR'
  );
}

/**
 * Propagates releaseId and/or platform changes from a parent project to its child tasks.
 * Child tasks can subsequently override their own releaseId or platform independently.
 */
export function propagateProjectChangesToItems(
  prevProject: GanttProject | undefined,
  updatedProject: GanttProject,
  items: GanttItem[],
  releases: Release[] = [],
  forcePropagate?: { release?: boolean; platform?: boolean }
): GanttItem[] {
  const prevReleaseId = prevProject?.releaseId || undefined;
  const nextReleaseId = updatedProject.releaseId || undefined;
  const prevPlatform = prevProject?.platform || undefined;
  const nextPlatform = updatedProject.platform || undefined;

  const releaseChanged = forcePropagate?.release ?? prevReleaseId !== nextReleaseId;
  const platformChanged = forcePropagate?.platform ?? prevPlatform !== nextPlatform;

  if (!releaseChanged && !platformChanged) {
    return items;
  }

  const targetRel = nextReleaseId
    ? releases.find((r) => r.id === nextReleaseId)
    : undefined;
  const relSpan = targetRel ? getReleaseDateSpan(targetRel) : null;

  let anyModified = false;
  const nextItems = items.map((it) => {
    if (it.projectId !== updatedProject.id) return it;
    let updated: GanttItem = { ...it };
    let changed = false;

    if (releaseChanged) {
      updated.releaseId = nextReleaseId;
      changed = true;
      if (relSpan && isReleaseAssociatedTask(updated)) {
        updated.startDate = relSpan.startDate;
        updated.endDate = relSpan.endDate;
        updated.duration = Math.max(
          1,
          calculateDurationFromDates(relSpan.startDate, relSpan.endDate, 'task')
        );
      }
    }

    if (platformChanged) {
      updated.platform = nextPlatform;
      changed = true;
    }

    if (changed) {
      anyModified = true;
      return updated;
    }
    return it;
  });

  return anyModified ? nextItems : items;
}

/**
 * Reorders a project up or down within its release group while keeping every project's
 * unique ID and fixed projectIndex completely invariant.
 */
export function reorderProject(
  projects: GanttProject[],
  projectId: string,
  direction: 'up' | 'down'
): GanttProject[] {
  const usedIndices = new Set<number>();
  for (const p of projects) {
    if (typeof p.projectIndex === 'number' && p.projectIndex >= 1) {
      usedIndices.add(Math.round(p.projectIndex));
    }
  }
  let nextIdx = 1;
  const stamped = projects.map((p) => {
    if (typeof p.projectIndex === 'number' && p.projectIndex >= 1) {
      return p;
    }
    while (usedIndices.has(nextIdx)) {
      nextIdx++;
    }
    usedIndices.add(nextIdx);
    return { ...p, projectIndex: nextIdx };
  });

  const idx = stamped.findIndex((p) => p.id === projectId);
  if (idx === -1) return stamped;

  const targetProj = stamped[idx];
  const targetRelId = targetProj.releaseId || '';

  const sameReleaseIndices: number[] = [];
  stamped.forEach((p, i) => {
    if ((p.releaseId || '') === targetRelId) {
      sameReleaseIndices.push(i);
    }
  });

  const posInRel = sameReleaseIndices.indexOf(idx);
  if (posInRel === -1) return stamped;

  const swapPosInRel = direction === 'up' ? posInRel - 1 : posInRel + 1;
  if (swapPosInRel < 0 || swapPosInRel >= sameReleaseIndices.length) return stamped;

  const swapGlobalIdx = sameReleaseIndices[swapPosInRel];
  const next = [...stamped];
  const temp = next[idx];
  next[idx] = next[swapGlobalIdx];
  next[swapGlobalIdx] = temp;
  return next;
}

/**
 * Moves a project before or after a target project within the same release,
 * preserving invariant projectIndex badges.
 */
export function moveProject(
  projects: GanttProject[],
  sourceProjectId: string,
  targetProjectId: string,
  position: 'before' | 'after' = 'after'
): GanttProject[] {
  if (!sourceProjectId || !targetProjectId || sourceProjectId === targetProjectId) {
    return projects;
  }

  const usedIndices = new Set<number>();
  for (const p of projects) {
    if (typeof p.projectIndex === 'number' && p.projectIndex >= 1) {
      usedIndices.add(Math.round(p.projectIndex));
    }
  }
  let nextIdx = 1;
  const stamped = projects.map((p) => {
    if (typeof p.projectIndex === 'number' && p.projectIndex >= 1) {
      return p;
    }
    while (usedIndices.has(nextIdx)) {
      nextIdx++;
    }
    usedIndices.add(nextIdx);
    return { ...p, projectIndex: nextIdx };
  });

  const sourceIdx = stamped.findIndex((p) => p.id === sourceProjectId);
  const targetIdx = stamped.findIndex((p) => p.id === targetProjectId);
  if (sourceIdx === -1 || targetIdx === -1) return stamped;

  const sourceProj = stamped[sourceIdx];
  const targetProj = stamped[targetIdx];
  if ((sourceProj.releaseId || '') !== (targetProj.releaseId || '')) {
    return stamped;
  }

  const remaining = stamped.filter((p) => p.id !== sourceProjectId);
  const adjustedTargetIdx = remaining.findIndex((p) => p.id === targetProjectId);
  if (adjustedTargetIdx === -1) return stamped;

  const insertIdx = position === 'before' ? adjustedTargetIdx : adjustedTargetIdx + 1;
  const next = [...remaining];
  next.splice(insertIdx, 0, sourceProj);
  return next;
}

export const JIRA_BROWSE_BASE_URL = 'https://hdev.bancsabadell.com/browse/';

/**
 * Generates an automatic Jira browse URL if the element name starts with
 * DIGI-<digits>, HDEV-<digits>, or HUAT-<digits>.
 */
export function generateElementUrlFromName(name?: string | null): string | undefined {
  if (!name) return undefined;
  const match = String(name)
    .trim()
    .match(/^(DIGI-\d+|HDEV-\d+|HUAT-\d+)(?=$|[^0-9A-Za-z])/i);
  if (!match) return undefined;
  return `${JIRA_BROWSE_BASE_URL}${match[1].toUpperCase()}`;
}

/**
 * Resolves the effective URL for a project or task, prioritizing the
 * auto-generated Jira URL when its name begins with DIGI-/HDEV-/HUAT-.
 */
export function resolveElementUrl(element?: {
  name?: string | null;
  url?: string | null;
} | null): string | undefined {
  if (!element) return undefined;
  const autoUrl = generateElementUrlFromName(element.name);
  if (autoUrl) return autoUrl;
  const rawUrl = element.url?.trim();
  if (rawUrl && !rawUrl.startsWith(JIRA_BROWSE_BASE_URL)) {
    return rawUrl;
  }
  return undefined;
}

/**
 * Normalizes a partial or computed Gantt item into a clean GanttItem with
 * consistent startDate, endDate, duration, slack, and deep-cloned dependencies.
 */
export function sanitizeGanttItem(
  raw: Partial<GanttItem>,
  fallbackIndex = 0
): GanttItem {
  const type = raw.type === 'milestone' ? 'milestone' : 'task';
  const startDate = formatDateISO(
    parseDateSafe(raw.startDate || formatDateISO(new Date()))
  );

  let duration = 0;
  let endDate = startDate;

  if (type === 'task') {
    const rawDur: unknown = raw.duration;
    let parsedDuration: number | null = null;
    if (rawDur !== undefined && rawDur !== null) {
      const num =
        typeof rawDur === 'string'
          ? Number(rawDur.replace(/[^\d.]/g, ''))
          : Number(rawDur);
      if (Number.isFinite(num) && num >= 1) {
        parsedDuration = Math.max(1, Math.round(num));
      }
    }

    if (parsedDuration !== null && !raw.endDate) {
      duration = parsedDuration;
      endDate = calculateEndDateFromDuration(startDate, duration, 'task');
    } else if (raw.endDate) {
      const expectedFromDur =
        parsedDuration !== null
          ? calculateEndDateFromDuration(startDate, parsedDuration, 'task')
          : null;
      if (parsedDuration !== null && expectedFromDur === raw.endDate) {
        duration = parsedDuration;
        endDate = expectedFromDur;
      } else if (parsedDuration !== null) {
        duration = parsedDuration;
        endDate = calculateEndDateFromDuration(startDate, duration, 'task');
      } else {
        duration = calculateDurationFromDates(startDate, raw.endDate, 'task');
        endDate = calculateEndDateFromDuration(startDate, duration, 'task');
      }
    } else {
      duration = 1;
      endDate = startDate;
    }
  }

  const rawColor = raw.color && VALID_COLORS.has(raw.color) ? raw.color : undefined;
  const rawAssignee = raw.assignee != null ? String(raw.assignee).trim() : undefined;
  const isCustomColor = Boolean(raw.customColor);

  let color: TaskColor;
  if (type === 'milestone') {
    color = rawColor || 'amber';
  } else if (isCustomColor && rawColor) {
    color = rawColor;
  } else if (rawColor && rawColor !== 'indigo') {
    // Custom non-default color explicitly chosen
    color = rawColor;
  } else if (rawAssignee) {
    // Default distinct color assigned per team
    color = getTeamColor(rawAssignee);
  } else {
    color = rawColor || 'indigo';
  }

  const rawId = raw.id != null ? String(raw.id).trim() : '';
  const id =
    rawId || `${type === 'milestone' ? 'm' : 't'}-${fallbackIndex + 1}-${Date.now()}`;

  let rawProgress = raw.progress;
  if (typeof rawProgress === 'string') {
    rawProgress = Number(String(rawProgress).replace('%', ''));
  }
  if (typeof rawProgress === 'number' && !isNaN(rawProgress)) {
    if (rawProgress > 0 && rawProgress <= 1 && !Number.isInteger(rawProgress)) {
      rawProgress = Math.round(rawProgress * 100);
    }
  } else {
    rawProgress = 0;
  }
  const progress = Math.min(100, Math.max(0, Math.round(rawProgress)));

  const dependencies = Array.isArray(raw.dependencies)
    ? raw.dependencies
        .map((d) => (d != null ? String(d).trim() : ''))
        .filter((d) => d.length > 0 && d !== id)
    : [];

  const resolvedName =
    raw.name != null
      ? String(raw.name)
      : fallbackIndex >= 0
      ? `Elemento ${fallbackIndex + 1}`
      : 'Tarea';
  const resolvedUrl = resolveElementUrl({
    name: resolvedName,
    url: raw.url != null ? String(raw.url) : undefined,
  });

  const isExternalMilestone = type === 'milestone' && Boolean(raw.isExternal);
  const tags = sanitizeTags(raw.tags);
  const statusComments = sanitizeStatusComments(raw.statusComments);
  const linkedNoteId =
    typeof raw.linkedNoteId === 'string' && raw.linkedNoteId.trim()
      ? raw.linkedNoteId.trim()
      : undefined;
  const ticketType =
    typeof raw.ticketType === 'string' && raw.ticketType.trim()
      ? raw.ticketType.trim().toUpperCase().slice(0, 16)
      : undefined;
  const tempCode =
    isTempTicketCode(raw.tempCode) && !extractDefinitiveTicketCode(resolvedName)
      ? String(raw.tempCode).trim().toUpperCase()
      : undefined;
  const createdAt = sanitizeCreatedAt(raw.createdAt);
  const result: GanttItem = {
    id,
    name: resolvedName,
    type,
    startDate,
    endDate,
    duration,
    slack: Math.max(0, Math.round(Number(raw.slack) || 0)),
    dependencies,
    dependencyTypes:
      raw.dependencyTypes && typeof raw.dependencyTypes === 'object'
        ? { ...raw.dependencyTypes }
        : undefined,
    progress,
    color,
    ...(isCustomColor ? { customColor: true } : {}),
    assignee: raw.assignee != null ? String(raw.assignee).trim() : undefined,
    notes: raw.notes != null ? String(raw.notes).trim() : undefined,
    hidden: Boolean(raw.hidden),
    ...(isExternalMilestone ? { isExternal: true } : {}),
    platform: normalizePlatform(raw.platform as string | undefined) || detectPlatformFromName(resolvedName),
    releaseId: isExternalMilestone
      ? undefined
      : raw.releaseId != null && String(raw.releaseId).trim()
      ? String(raw.releaseId).trim()
      : undefined,
    ...(normalizeAlertLevel(raw.alertLevel) !== undefined
      ? { alertLevel: normalizeAlertLevel(raw.alertLevel) }
      : {}),
    ...(typeof raw.taskIndex === 'number' && Number.isFinite(raw.taskIndex) && raw.taskIndex >= 1
      ? { taskIndex: Math.round(raw.taskIndex) }
      : {}),
    ...(resolvedUrl ? { url: resolvedUrl } : {}),
    ...(tags ? { tags } : {}),
    ...(statusComments ? { statusComments } : {}),
    ...(linkedNoteId ? { linkedNoteId } : {}),
    ...(ticketType ? { ticketType } : {}),
    ...(tempCode ? { tempCode } : {}),
    ...(raw.updated ? { updated: true } : {}),
    ...(createdAt ? { createdAt } : {}),
  };

  if (!isExternalMilestone && raw.projectId != null && String(raw.projectId).trim()) {
    result.projectId = String(raw.projectId).trim();
  }

  return result;
}


/**
 * Detects if adding `candidatePredecessorId` as a dependency of `taskId`
 * would create a cycle in the dependency graph.
 */
export function wouldCreateCycle(
  items: GanttItem[],
  taskId: string,
  candidatePredecessorId: string
): boolean {
  if (taskId === candidatePredecessorId) return true;
  const itemMap = new Map(items.map((it) => [it.id, it]));
  const visited = new Set<string>();

  function dfs(currentId: string): boolean {
    if (currentId === taskId) return true;
    if (visited.has(currentId)) return false;
    visited.add(currentId);
    const item = itemMap.get(currentId);
    if (!item) return false;
    for (const predId of item.dependencies) {
      if (dfs(predId)) return true;
    }
    return false;
  }

  return dfs(candidatePredecessorId);
}

/**
 * Calculates the earliest allowed start date for a task based on its predecessors
 * and dependency types (FS, SS, FF, SF).
 */
export function getEarliestStartFromPredecessors(
  item: GanttItem,
  itemMap: Map<string, GanttItem>
): Date | null {
  if (!item.dependencies || item.dependencies.length === 0) return null;

  let maxRequiredStart: Date | null = null;

  for (const predId of item.dependencies) {
    const pred = itemMap.get(predId);
    if (!pred) continue;

    const depType: DependencyType = item.dependencyTypes?.[predId] || 'FS';
    const predStart = parseDateSafe(pred.startDate);
    const predEnd = parseDateSafe(pred.endDate);

    let requiredStart: Date;
    switch (depType) {
      case 'FS':
        // Finish-to-Start: successor starts the day after predecessor finishes
        requiredStart = addDays(predEnd, 1);
        break;
      case 'SS':
        requiredStart = predStart;
        break;
      case 'FF': {
        const offset = item.type === 'milestone' ? 0 : Math.max(0, item.duration - 1);
        requiredStart = addDays(predEnd, -offset);
        break;
      }
      case 'SF': {
        const offset = item.type === 'milestone' ? 0 : Math.max(0, item.duration - 1);
        requiredStart = addDays(predStart, -offset);
        break;
      }
      default:
        requiredStart = addDays(predEnd, 1);
    }

    if (!maxRequiredStart || requiredStart > maxRequiredStart) {
      maxRequiredStart = requiredStart;
    }
  }

  return maxRequiredStart;
}

/**
 * Resolves the set of locked project IDs from a project array or explicit ID set.
 */
function resolveLockedProjectIdSet(
  lockedProjects?: GanttProject[] | Set<string>
): Set<string> {
  if (!lockedProjects) return new Set();
  if (lockedProjects instanceof Set) return lockedProjects;
  const set = new Set<string>();
  for (const proj of lockedProjects) {
    if (proj?.locked) {
      set.add(proj.id);
    }
  }
  return set;
}

/**
 * Returns the parent GanttProject if the item belongs to a currently locked project.
 */
export function getLockedProjectForItem(
  item: Pick<GanttItem, 'projectId'> | undefined,
  projects?: GanttProject[]
): GanttProject | undefined {
  if (!item || !projects || projects.length === 0) return undefined;
  const pid = item.projectId || projects[0]?.id;
  if (!pid) return undefined;
  const proj = projects.find((p) => p.id === pid);
  return proj?.locked ? proj : undefined;
}

/**
 * Automatically cascades and shifts successor start/end dates when a predecessor finishes later
 * or when the user clicks "Auto-Ajustar Dependencias". Items belonging to locked projects are preserved untouched.
 */
export function cascadeDependencies(
  items: GanttItem[],
  lockedProjects?: GanttProject[] | Set<string>
): GanttItem[] {
  const lockedIds = resolveLockedProjectIdSet(lockedProjects);
  const cloned: GanttItem[] = items.map((it) => ({
    ...it,
    dependencies: [...it.dependencies],
    dependencyTypes: it.dependencyTypes ? { ...it.dependencyTypes } : undefined,
  }));
  const itemMap = new Map(cloned.map((it) => [it.id, it]));

  // Topological relaxation passes (up to N passes to propagate through chain)
  for (let pass = 0; pass < cloned.length; pass++) {
    let changed = false;
    for (const item of cloned) {
      if (item.projectId && lockedIds.has(item.projectId)) {
        continue;
      }
      const requiredStart = getEarliestStartFromPredecessors(item, itemMap);
      if (requiredStart) {
        const currentStart = parseDateSafe(item.startDate);
        if (currentStart < requiredStart) {
          const newStartStr = formatDateISO(requiredStart);
          item.startDate = newStartStr;
          item.endDate = calculateEndDateFromDuration(newStartStr, item.duration, item.type);
          changed = true;
        }
      }
    }
    if (!changed) break;
  }

  return cloned;
}

/**
 * One-click Auto-Schedule: resolves all dependency conflicts across the plan by shifting
 * conflicting successors forward to their earliest valid start date (respecting locked projects).
 */
export function autoScheduleConflicts(
  items: GanttItem[],
  projects: GanttProject[] = [],
  calendar?: WorkCalendarConfig
): {
  updatedItems: GanttItem[];
  movedCount: number;
  blockedProjects: GanttProject[];
} {
  const working = items.map((it) => ({ ...it }));
  const itemMap = new Map<string, GanttItem>(working.map((it) => [it.id, it]));
  const movedIds = new Set<string>();
  const blockedMap = new Map<string, GanttProject>();

  const maxPasses = Math.max(1, working.length);
  for (let pass = 0; pass < maxPasses; pass++) {
    let changedInPass = false;
    for (let i = 0; i < working.length; i++) {
      const it = working[i];
      if (!it.dependencies || it.dependencies.length === 0) continue;

      const earliest = getEarliestStartFromPredecessors(it, itemMap);
      if (!earliest) continue;

      const snapped = snapToNextWorkingDay(earliest, calendar);
      const currentStart = parseDateSafe(it.startDate);
      if (currentStart < snapped) {
        const lockedProj = getLockedProjectForItem(it, projects);
        if (lockedProj) {
          blockedMap.set(lockedProj.id, lockedProj);
          continue;
        }
        const nextStartStr = formatDateISO(snapped);
        const nextEndStr =
          it.type === 'milestone'
            ? nextStartStr
            : calculateEndDateFromDuration(nextStartStr, it.duration, 'task', calendar);
        const updated: GanttItem = {
          ...it,
          startDate: nextStartStr,
          endDate: nextEndStr,
        };
        working[i] = updated;
        itemMap.set(updated.id, updated);
        movedIds.add(updated.id);
        changedInPass = true;
      }
    }
    if (!changedInPass) break;
  }

  return {
    updatedItems: working,
    movedCount: movedIds.size,
    blockedProjects: Array.from(blockedMap.values()),
  };
}

export type DependencyMutationError = 'self' | 'duplicate' | 'cycle' | 'not_found' | 'would_shift';

export type DependencyPortSide = 'start' | 'end';

/**
 * Maps a visual drag/connect gesture from a predecessor port (start/end)
 * to a successor port (start/end) into the corresponding Gantt dependency type.
 * - end -> start: FS (Finish-to-Start)
 * - end -> end:   FF (Finish-to-Finish)
 * - start -> start: SS (Start-to-Start)
 * - start -> end:   SF (Start-to-Finish)
 */
export function resolveDependencyTypeFromPorts(
  sourcePort: DependencyPortSide,
  targetPort: DependencyPortSide
): DependencyType {
  if (sourcePort === 'end' && targetPort === 'start') return 'FS';
  if (sourcePort === 'end' && targetPort === 'end') return 'FF';
  if (sourcePort === 'start' && targetPort === 'start') return 'SS';
  return 'SF';
}

/**
 * Validates whether adding a dependency (predId -> succId, depType) can be created
 * visually on the timeline WITHOUT shifting the successor's current dates or creating
 * a cycle/duplicate. When blocked by `would_shift`, also checks whether connecting to
 * the opposite port on the successor (same source port) would be valid without shifting.
 */
export function canCreateNonDisplacingDependency(
  items: GanttItem[],
  predId: string,
  succId: string,
  depType: DependencyType = 'FS'
): {
  allowed: boolean;
  reason?: DependencyMutationError;
  requiredStartDate?: string;
  suggestedAlternative?: DependencyType;
} {
  const cleanPredId = (predId || '').trim();
  const cleanSuccId = (succId || '').trim();
  if (!cleanPredId || !cleanSuccId) {
    return { allowed: false, reason: 'not_found' };
  }
  if (cleanPredId === cleanSuccId) {
    return { allowed: false, reason: 'self' };
  }
  const pred = items.find((it) => it.id === cleanPredId);
  const succ = items.find((it) => it.id === cleanSuccId);
  if (!pred || !succ) {
    return { allowed: false, reason: 'not_found' };
  }
  if ((succ.dependencies || []).includes(cleanPredId)) {
    return { allowed: false, reason: 'duplicate' };
  }
  if (wouldCreateCycle(items, cleanSuccId, cleanPredId)) {
    return { allowed: false, reason: 'cycle' };
  }

  const checkType = (candidateType: DependencyType): Date | null => {
    const candidateSucc: GanttItem = {
      ...succ,
      dependencies: [cleanPredId],
      dependencyTypes: { [cleanPredId]: candidateType },
    };
    return getEarliestStartFromPredecessors(candidateSucc, new Map([[cleanPredId, pred]]));
  };

  const succStart = parseDateSafe(succ.startDate);
  const requiredStart = checkType(depType);
  if (requiredStart && succStart < requiredStart) {
    const altMap: Record<DependencyType, DependencyType> = {
      FS: 'FF',
      FF: 'FS',
      SS: 'SF',
      SF: 'SS',
    };
    const altType = altMap[depType];
    const altReq = checkType(altType);
    const suggestedAlternative =
      !altReq || succStart >= altReq ? altType : undefined;
    return {
      allowed: false,
      reason: 'would_shift',
      requiredStartDate: formatDateISO(requiredStart),
      suggestedAlternative,
    };
  }

  return { allowed: true };
}

/**
 * Adds a dependency link (predId -> succId) with cycle detection and optional date cascading.
 */
export function addDependencyLink(
  items: GanttItem[],
  predId: string,
  succId: string,
  depType: DependencyType = 'FS',
  cascade = false,
  lockedProjects?: GanttProject[] | Set<string>
): { items: GanttItem[]; added: boolean; error?: DependencyMutationError } {
  const cleanPredId = (predId || '').trim();
  const cleanSuccId = (succId || '').trim();
  if (!cleanPredId || !cleanSuccId) {
    return { items, added: false, error: 'not_found' };
  }
  if (cleanPredId === cleanSuccId) {
    return { items, added: false, error: 'self' };
  }

  const predExists = items.some((it) => it.id === cleanPredId);
  const succItem = items.find((it) => it.id === cleanSuccId);
  if (!predExists || !succItem) {
    return { items, added: false, error: 'not_found' };
  }

  if (succItem.dependencies.includes(cleanPredId)) {
    return { items, added: false, error: 'duplicate' };
  }

  if (wouldCreateCycle(items, cleanSuccId, cleanPredId)) {
    return { items, added: false, error: 'cycle' };
  }

  const nextTypes: Record<string, DependencyType> = {
    ...(succItem.dependencyTypes || {}),
  };
  if (depType && depType !== 'FS') {
    nextTypes[cleanPredId] = depType;
  } else {
    delete nextTypes[cleanPredId];
  }

  const updatedSucc = sanitizeGanttItem({
    ...succItem,
    dependencies: [...succItem.dependencies, cleanPredId],
    dependencyTypes: Object.keys(nextTypes).length > 0 ? nextTypes : undefined,
  });

  const nextItems = items.map((it) =>
    it.id === cleanSuccId ? updatedSucc : sanitizeGanttItem(it)
  );
  return {
    items: cascade ? cascadeDependencies(nextItems, lockedProjects) : nextItems,
    added: true,
  };
}

/**
 * Removes an existing dependency link (predId -> succId) and optionally cascades dates.
 */
export function removeDependencyLink(
  items: GanttItem[],
  predId: string,
  succId: string,
  cascade = false,
  lockedProjects?: GanttProject[] | Set<string>
): { items: GanttItem[]; removed: boolean } {
  const cleanPredId = (predId || '').trim();
  const cleanSuccId = (succId || '').trim();
  if (!cleanPredId || !cleanSuccId) {
    return { items, removed: false };
  }

  const succItem = items.find((it) => it.id === cleanSuccId);
  if (!succItem || !succItem.dependencies.includes(cleanPredId)) {
    return { items, removed: false };
  }

  const nextDeps = succItem.dependencies.filter((d) => d !== cleanPredId);
  const nextTypes: Record<string, DependencyType> = {
    ...(succItem.dependencyTypes || {}),
  };
  delete nextTypes[cleanPredId];

  const updatedSucc = sanitizeGanttItem({
    ...succItem,
    dependencies: nextDeps,
    dependencyTypes: Object.keys(nextTypes).length > 0 ? nextTypes : undefined,
  });

  const nextItems = items.map((it) =>
    it.id === cleanSuccId ? updatedSucc : sanitizeGanttItem(it)
  );
  return {
    items: cascade ? cascadeDependencies(nextItems, lockedProjects) : nextItems,
    removed: true,
  };
}

/**
 * Updates the dependency type (FS, SS, FF, SF) of an existing dependency link (predId -> succId).
 */
export function updateDependencyLinkType(
  items: GanttItem[],
  predId: string,
  succId: string,
  depType: DependencyType,
  cascade = false,
  lockedProjects?: GanttProject[] | Set<string>
): { items: GanttItem[]; updated: boolean } {
  const cleanPredId = (predId || '').trim();
  const cleanSuccId = (succId || '').trim();
  const succItem = items.find((it) => it.id === cleanSuccId);
  if (!succItem || !succItem.dependencies.includes(cleanPredId)) {
    return { items, updated: false };
  }

  const nextTypes: Record<string, DependencyType> = {
    ...(succItem.dependencyTypes || {}),
  };
  if (depType && depType !== 'FS') {
    nextTypes[cleanPredId] = depType;
  } else {
    delete nextTypes[cleanPredId];
  }

  const updatedSucc = sanitizeGanttItem({
    ...succItem,
    dependencyTypes: Object.keys(nextTypes).length > 0 ? nextTypes : undefined,
  });

  const nextItems = items.map((it) =>
    it.id === cleanSuccId ? updatedSucc : sanitizeGanttItem(it)
  );
  return {
    items: cascade ? cascadeDependencies(nextItems, lockedProjects) : nextItems,
    updated: true,
  };
}

/**
 * Moves / reconnects an existing dependency link from (oldPredId -> oldSuccId)
 * to (newPredId -> newSuccId), preserving its dependency type (or applying depType)
 * and validating against self-dependencies, duplicates, and cycles.
 */
export function moveDependencyLink(
  items: GanttItem[],
  oldPredId: string,
  oldSuccId: string,
  newPredId: string,
  newSuccId: string,
  depType?: DependencyType,
  cascade = false,
  lockedProjects?: GanttProject[] | Set<string>
): { items: GanttItem[]; moved: boolean; error?: DependencyMutationError } {
  const cOldPred = (oldPredId || '').trim();
  const cOldSucc = (oldSuccId || '').trim();
  const cNewPred = (newPredId || '').trim();
  const cNewSucc = (newSuccId || '').trim();

  if (!cOldPred || !cOldSucc || !cNewPred || !cNewSucc) {
    return { items, moved: false, error: 'not_found' };
  }
  if (cNewPred === cNewSucc) {
    return { items, moved: false, error: 'self' };
  }

  const oldSuccItem = items.find((it) => it.id === cOldSucc);
  const newPredExists = items.some((it) => it.id === cNewPred);
  const newSuccExists = items.some((it) => it.id === cNewSucc);

  if (
    !oldSuccItem ||
    !oldSuccItem.dependencies.includes(cOldPred) ||
    !newPredExists ||
    !newSuccExists
  ) {
    return { items, moved: false, error: 'not_found' };
  }

  const resolvedDepType: DependencyType =
    depType || oldSuccItem.dependencyTypes?.[cOldPred] || 'FS';

  if (cOldPred === cNewPred && cOldSucc === cNewSucc) {
    const currentType = oldSuccItem.dependencyTypes?.[cOldPred] || 'FS';
    if (depType && depType !== currentType) {
      const updated = updateDependencyLinkType(
        items,
        cOldPred,
        cOldSucc,
        depType,
        cascade,
        lockedProjects
      );
      return { items: updated.items, moved: updated.updated };
    }
    return { items, moved: false };
  }

  // 1. Remove old link first so cycle detection evaluates the resulting graph accurately
  const removedStep = removeDependencyLink(items, cOldPred, cOldSucc, false);
  if (!removedStep.removed) {
    return { items, moved: false, error: 'not_found' };
  }

  // 2. Add new link on the intermediate graph
  const addedStep = addDependencyLink(
    removedStep.items,
    cNewPred,
    cNewSucc,
    resolvedDepType,
    cascade,
    lockedProjects
  );
  if (!addedStep.added) {
    return { items, moved: false, error: addedStep.error };
  }

  return { items: addedStep.items, moved: true };
}

/**
 * Computes Critical Path Method (CPM), Slack End Date, WBS numbers, and dependency conflicts.
 */
export function computeGanttMetrics(items: GanttItem[]): ComputedGanttItem[] {
  if (items.length === 0) return [];

  const itemMap = new Map(items.map((it) => [it.id, it]));

  // Project bounds
  let minStart = parseDateSafe(items[0].startDate);
  let maxEnd = parseDateSafe(items[0].endDate);

  for (const it of items) {
    const s = parseDateSafe(it.startDate);
    const e = parseDateSafe(it.endDate);
    if (s < minStart) minStart = s;
    if (e > maxEnd) maxEnd = e;
  }

  const projectTotalSpan = differenceInCalendarDays(maxEnd, minStart) + 1;

  // Build adjacency list for successors
  const successorsMap = new Map<string, string[]>();
  for (const it of items) {
    successorsMap.set(it.id, []);
  }
  for (const it of items) {
    for (const predId of it.dependencies) {
      if (successorsMap.has(predId)) {
        successorsMap.get(predId)!.push(it.id);
      }
    }
  }

  // Calculate CPM Total Float using backward pass from project end date
  const lateFinishMap = new Map<string, Date>();

  // Initialize all items with maxEnd
  for (const it of items) {
    lateFinishMap.set(it.id, maxEnd);
  }

  // Backward relaxation passes
  for (let pass = 0; pass < items.length; pass++) {
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      const itDur = it.type === 'milestone' ? 0 : Math.max(1, it.duration);
      const succIds = successorsMap.get(it.id) || [];
      if (succIds.length === 0) {
        lateFinishMap.set(it.id, maxEnd);
      } else {
        let minAllowedPredFinish: Date | null = null;
        for (const sId of succIds) {
          const succ = itemMap.get(sId);
          if (!succ) continue;
          const succLateFinish = lateFinishMap.get(sId) || maxEnd;
          const succDur = succ.type === 'milestone' ? 0 : Math.max(1, succ.duration);
          const succLateStart =
            succ.type === 'milestone'
              ? succLateFinish
              : addDays(succLateFinish, -(succDur - 1));
          const depType: DependencyType = succ.dependencyTypes?.[it.id] || 'FS';

          let allowedPredFinish: Date;
          switch (depType) {
            case 'FS':
              allowedPredFinish = addDays(succLateStart, -1);
              break;
            case 'SS':
              allowedPredFinish =
                it.type === 'milestone'
                  ? succLateStart
                  : addDays(succLateStart, itDur - 1);
              break;
            case 'FF':
              allowedPredFinish = succLateFinish;
              break;
            case 'SF':
              allowedPredFinish =
                it.type === 'milestone'
                  ? succLateFinish
                  : addDays(succLateFinish, itDur - 1);
              break;
            default:
              allowedPredFinish = addDays(succLateStart, -1);
          }

          if (!minAllowedPredFinish || allowedPredFinish < minAllowedPredFinish) {
            minAllowedPredFinish = allowedPredFinish;
          }
        }
        if (minAllowedPredFinish) {
          lateFinishMap.set(it.id, minAllowedPredFinish);
        }
      }
    }
  }

  return items.map((item, idx) => {
    const start = parseDateSafe(item.startDate);
    const end = parseDateSafe(item.endDate);
    const safeSlack = Math.max(0, Number(item.slack) || 0);

    // Compute automatic free slack (holgura libre) given successor tasks
    const succIds = successorsMap.get(item.id) || [];
    let minGap: number | null = null;
    let drivingId: string | undefined = undefined;
    let drivingName: string | undefined = undefined;

    if (succIds.length > 0) {
      for (const sId of succIds) {
        const succ = itemMap.get(sId);
        if (!succ) continue;
        const depType: DependencyType = succ.dependencyTypes?.[item.id] || 'FS';
        // Automatic free slack applies only when a successor depends on this task with FS (Finish-to-Start)
        if (depType !== 'FS') continue;

        const predEnd = parseDateSafe(item.endDate);
        const succStart = parseDateSafe(succ.startDate);
        const gap = differenceInCalendarDays(succStart, predEnd) - 1;

        if (minGap === null || gap < minGap) {
          minGap = gap;
          drivingId = succ.id;
          drivingName = succ.name;
        }
      }
    }

    const hasSuccessors = succIds.length > 0;
    const freeSlack = minGap !== null ? minGap : 0;

    // Visual slack extension: manual buffer if specified > 0, otherwise non-negative freeSlack
    const visualSlack = safeSlack > 0 ? safeSlack : Math.max(0, freeSlack);
    const slackEnd = addDays(end, visualSlack);

    const lateFinish = lateFinishMap.get(item.id) || maxEnd;
    const cpmTotalFloat = Math.max(0, differenceInCalendarDays(lateFinish, end));

    // Check dependency conflict
    const earliestAllowed = getEarliestStartFromPredecessors(item, itemMap);
    const hasPredecessorConflict = earliestAllowed !== null && start < earliestAllowed;
    let hasConflict = hasPredecessorConflict;
    let conflictMessage =
      hasPredecessorConflict && earliestAllowed
        ? `Inicia antes que finalice su predecesora (debería iniciar el ${formatDateDisplay(
            formatDateISO(earliestAllowed),
            'dd MMM'
          )} o después)`
        : undefined;

    if (!hasConflict && freeSlack < 0 && drivingName) {
      hasConflict = true;
      conflictMessage = `Inicia solapándose en ${Math.abs(freeSlack)} día(s) con su tarea siguiente «${drivingName}»`;
    }

    // A task is on the critical path if its user-configured slack is 0 AND its free slack / CPM float is 0
    // (either it reaches the end of the project or drives a chain that reaches the end of the project)
    const isCritical =
      safeSlack === 0 && freeSlack <= 0 && cpmTotalFloat <= 0 && projectTotalSpan > 0;

    return {
      ...item,
      wbs: idx + 1,
      slack: safeSlack,
      slackEndDate: formatDateISO(slackEnd),
      cpmTotalFloat,
      freeSlack,
      hasSuccessors,
      successorIds: succIds,
      drivingSuccessorId: drivingId,
      drivingSuccessorName: drivingName,
      isCritical,
      hasConflict,
      conflictMessage,
      earliestAllowedStart: earliestAllowed ? formatDateISO(earliestAllowed) : undefined,
    };
  });
}

/**
 * Groups computed Gantt items by project, computing rolled-up summary dates,
 * durations, progress percentages, slack totals, and hierarchical WBS codes (e.g. 1.1, 1.2, 2.1).
 */
export const EXTERNAL_MILESTONES_GROUP_ID = '__external_milestones__';

export function buildExternalMilestonesGroup(
  externalMilestones: ComputedGanttItem[]
): ComputedProjectGroup | null {
  if (!externalMilestones || externalMilestones.length === 0) return null;
  const enrichedItems: ComputedGanttItem[] = externalMilestones.map((it, idx) => ({
    ...it,
    projectId: undefined,
    releaseId: undefined,
    isExternal: true,
    taskIndex: idx + 1,
    wbsCode: `EXT.${idx + 1}`,
    displayId: `EXT${idx + 1}`,
  }));

  let minStart = parseDateSafe(enrichedItems[0].startDate);
  let maxEnd = parseDateSafe(enrichedItems[0].endDate);
  let maxSlackEnd = parseDateSafe(enrichedItems[0].slackEndDate || enrichedItems[0].endDate);
  let criticalCount = 0;
  let milestoneProgressSum = 0;
  let hasConflict = false;

  for (const it of enrichedItems) {
    const s = parseDateSafe(it.startDate);
    const e = parseDateSafe(it.endDate);
    const se = parseDateSafe(it.slackEndDate || it.endDate);
    if (s < minStart) minStart = s;
    if (e > maxEnd) maxEnd = e;
    if (se > maxSlackEnd) maxSlackEnd = se;
    milestoneProgressSum += it.progress || 0;
    if (it.isCritical) criticalCount++;
    if (it.hasConflict) hasConflict = true;
  }

  const startDate = formatDateISO(minStart);
  const endDate = formatDateISO(maxEnd);
  const slackEndDate = formatDateISO(maxSlackEnd);
  const rawSpanDays = differenceInCalendarDays(maxEnd, minStart);
  const duration = rawSpanDays === 0 ? 0 : Math.max(1, rawSpanDays + 1);
  const progress = Math.round(milestoneProgressSum / enrichedItems.length);

  return {
    project: {
      id: EXTERNAL_MILESTONES_GROUP_ID,
      name: 'Hitos Externos',
      color: 'amber',
      collapsed: false,
    },
    projectIndex: 0,
    items: enrichedItems,
    startDate,
    endDate,
    slackEndDate,
    duration,
    progress,
    tasksCount: 0,
    milestonesCount: enrichedItems.length,
    criticalCount,
    totalSlack: 0,
    totalFreeSlack: 0,
    hasConflict,
  };
}

export function groupItemsByProject(
  items: ComputedGanttItem[],
  projects: GanttProject[] = []
): ComputedProjectGroup[] {
  const externalMilestones = items.filter(
    (it) => it.type === 'milestone' && Boolean(it.isExternal)
  );
  const regularItems = items.filter(
    (it) => !(it.type === 'milestone' && Boolean(it.isExternal))
  );

  const seenProjIds = new Set<string>();
  const effectiveProjects: GanttProject[] = [];
  for (let i = 0; i < (projects || []).length; i++) {
    const p = sanitizeProject(projects[i], effectiveProjects.length);
    if (p.id === EXTERNAL_MILESTONES_GROUP_ID || seenProjIds.has(p.id)) {
      continue;
    }
    seenProjIds.add(p.id);
    effectiveProjects.push(p);
  }

  const projectMap = new Map<string, GanttProject>();
  for (const p of effectiveProjects) {
    projectMap.set(p.id, p);
  }

  // Ensure any orphan projectId referenced by regular items has a project entry,
  // or create a default project if no projects were provided
  for (const item of regularItems) {
    if (item.projectId && !projectMap.has(item.projectId)) {
      const extraProj = sanitizeProject(
        { id: item.projectId, name: `Proyecto ${effectiveProjects.length + 1}` },
        effectiveProjects.length
      );
      effectiveProjects.push(extraProj);
      projectMap.set(extraProj.id, extraProj);
    } else if (!item.projectId && effectiveProjects.length === 0) {
      const defProj: GanttProject = {
        id: 'proj-default',
        name: 'Proyecto General',
        color: 'indigo',
        collapsed: false,
      };
      effectiveProjects.push(defProj);
      projectMap.set(defProj.id, defProj);
    }
  }

  if (effectiveProjects.length === 0 && regularItems.length > 0) {
    const defProj: GanttProject = {
      id: 'proj-default',
      name: 'Proyecto General',
      color: 'indigo',
      collapsed: false,
    };
    effectiveProjects.push(defProj);
    projectMap.set(defProj.id, defProj);
  }

  const fallbackProjectId = effectiveProjects[0]?.id;

  const bucketMap = new Map<string, ComputedGanttItem[]>();
  for (const p of effectiveProjects) {
    bucketMap.set(p.id, []);
  }

  for (const item of regularItems) {
    const targetPid =
      item.projectId && bucketMap.has(item.projectId)
        ? item.projectId
        : fallbackProjectId;
    if (targetPid) {
      bucketMap.get(targetPid)!.push(item);
    }
  }

  const usedIndices = new Set<number>();
  for (const p of effectiveProjects) {
    if (typeof p.projectIndex === 'number' && p.projectIndex >= 1) {
      usedIndices.add(Math.round(p.projectIndex));
    }
  }
  let nextAvailableIdx = 1;
  for (const p of effectiveProjects) {
    if (typeof p.projectIndex === 'number' && p.projectIndex >= 1) {
      p.projectIndex = Math.round(p.projectIndex);
    } else {
      while (usedIndices.has(nextAvailableIdx)) {
        nextAvailableIdx++;
      }
      p.projectIndex = nextAvailableIdx;
      usedIndices.add(nextAvailableIdx);
    }
  }

  const todayStr = formatDateISO(new Date());

  const isFallbackOnly = projects.length === 0;
  const knownProjectIds = new Set(projects.map((p) => p.id));

  const regularGroups: ComputedProjectGroup[] = effectiveProjects.map((project, pIdx) => {
    const projectIndex = project.projectIndex || pIdx + 1;
    const rawGroupItems = bucketMap.get(project.id) || [];

    const usedTaskIndices = new Set<number>();
    for (const it of rawGroupItems) {
      if (typeof it.taskIndex === 'number' && Number.isFinite(it.taskIndex) && it.taskIndex >= 1) {
        usedTaskIndices.add(Math.round(it.taskIndex));
      }
    }
    let nextTaskIdx = 1;
    const enrichedItems: ComputedGanttItem[] = rawGroupItems.map((it, itemIdx) => {
      let resolvedTaskIndex: number;
      if (typeof it.taskIndex === 'number' && Number.isFinite(it.taskIndex) && it.taskIndex >= 1) {
        resolvedTaskIndex = Math.round(it.taskIndex);
      } else {
        while (usedTaskIndices.has(nextTaskIdx)) {
          nextTaskIdx++;
        }
        resolvedTaskIndex = nextTaskIdx;
        usedTaskIndices.add(nextTaskIdx);
      }
      const isStandalone = isFallbackOnly || !it.projectId || !knownProjectIds.has(it.projectId);
      return {
        ...it,
        projectId: project.id,
        taskIndex: resolvedTaskIndex,
        wbsCode: `${projectIndex}.${itemIdx + 1}`,
        displayId: formatTaskDisplayId(projectIndex, resolvedTaskIndex, isStandalone),
      };
    });

    if (enrichedItems.length === 0) {
      return {
        project,
        projectIndex,
        items: [],
        startDate: todayStr,
        endDate: todayStr,
        slackEndDate: todayStr,
        duration: 0,
        progress: 0,
        tasksCount: 0,
        milestonesCount: 0,
        criticalCount: 0,
        totalSlack: 0,
        totalFreeSlack: 0,
        hasConflict: false,
      };
    }

    let minStart = parseDateSafe(enrichedItems[0].startDate);
    let maxEnd = parseDateSafe(enrichedItems[0].endDate);
    let maxSlackEnd = parseDateSafe(
      enrichedItems[0].slackEndDate || enrichedItems[0].endDate
    );

    let tasksCount = 0;
    let milestonesCount = 0;
    let criticalCount = 0;
    let totalSlack = 0;
    let totalFreeSlack = 0;
    let taskProgressSum = 0;
    let milestoneProgressSum = 0;
    let hasConflict = false;

    for (const it of enrichedItems) {
      const s = parseDateSafe(it.startDate);
      const e = parseDateSafe(it.endDate);
      const se = parseDateSafe(it.slackEndDate || it.endDate);
      if (s < minStart) minStart = s;
      if (e > maxEnd) maxEnd = e;
      if (se > maxSlackEnd) maxSlackEnd = se;

      if (it.type === 'milestone') {
        milestonesCount++;
        milestoneProgressSum += it.progress || 0;
      } else {
        tasksCount++;
        totalSlack += it.slack || 0;
        totalFreeSlack += Math.max(0, it.freeSlack || 0);
        taskProgressSum += it.progress || 0;
      }

      if (it.isCritical) criticalCount++;
      if (it.hasConflict) hasConflict = true;
    }

    const startDate = formatDateISO(minStart);
    const endDate = formatDateISO(maxEnd);
    const slackEndDate = formatDateISO(maxSlackEnd);
    const rawSpanDays = differenceInCalendarDays(maxEnd, minStart);
    const duration =
      tasksCount === 0 && rawSpanDays === 0 ? 0 : Math.max(1, rawSpanDays + 1);
    const progress =
      tasksCount > 0
        ? Math.round(taskProgressSum / tasksCount)
        : milestonesCount > 0
        ? Math.round(milestoneProgressSum / milestonesCount)
        : 0;

    return {
      project,
      projectIndex,
      items: enrichedItems,
      startDate,
      endDate,
      slackEndDate,
      duration,
      progress,
      tasksCount,
      milestonesCount,
      criticalCount,
      totalSlack,
      totalFreeSlack,
      hasConflict,
    };
  });

  const externalGroup = buildExternalMilestonesGroup(externalMilestones);
  return externalGroup ? [externalGroup, ...regularGroups] : regularGroups;
}

/**
 * Groups projects and items hierarchically by Release (Release > Project > Tasks).
 */
export function groupItemsByReleaseAndProject(
  items: ComputedGanttItem[],
  projects: GanttProject[] = [],
  releases: Release[] = []
): ComputedReleaseGroup[] {
  const projectGroups = groupItemsByProject(items, projects).filter(
    (pg) => pg.project.id !== EXTERNAL_MILESTONES_GROUP_ID
  );
  const releaseMap = new Map<string, Release>();
  for (const r of releases) {
    releaseMap.set(r.id, r);
  }

  const releaseBuckets = new Map<string, ComputedProjectGroup[]>();
  for (const rel of releases) {
    releaseBuckets.set(rel.id, []);
  }
  const unassignedKey = '__unassigned__';
  releaseBuckets.set(unassignedKey, []);

  for (const pg of projectGroups) {
    const relId =
      pg.project.releaseId && releaseMap.has(pg.project.releaseId)
        ? pg.project.releaseId
        : unassignedKey;
    releaseBuckets.get(relId)!.push(pg);
  }

  const result: ComputedReleaseGroup[] = [];

  for (const rel of releases) {
    const pgs = releaseBuckets.get(rel.id) || [];
    if (pgs.length === 0) continue;

    const hasMilestones = Boolean(rel.milestones && rel.milestones.some((m) => Boolean(m.date)));
    const relSpan = getReleaseDateSpan(rel);

    // A release is always indicated with its full duration, spanning from its first milestone to its last milestone
    let minStart = hasMilestones ? relSpan.startDate : (pgs[0]?.startDate || relSpan.startDate);
    let maxEnd = hasMilestones ? relSpan.endDate : (pgs[0]?.endDate || relSpan.endDate);
    let totalItems = 0;
    let totalProgressSum = 0;
    let tasksCount = 0;
    let milestonesCount = 0;
    let violationsCount = 0;

    for (const pg of pgs) {
      if (pg.startDate && pg.startDate < minStart) minStart = pg.startDate;
      if (pg.endDate && pg.endDate > maxEnd) maxEnd = pg.endDate;
      tasksCount += pg.tasksCount;
      milestonesCount += pg.milestonesCount;
      totalItems += pg.items.length;
      totalProgressSum += pg.progress * (pg.items.length || 1);

      for (const it of pg.items) {
        const violations = checkTaskReleaseCompliance(it, pg.project, rel);
        if (violations.length > 0) violationsCount++;
      }
    }

    const duration = Math.max(
      hasMilestones ? relSpan.duration : 1,
      differenceInCalendarDays(parseDateSafe(maxEnd), parseDateSafe(minStart)) + 1
    );
    const progress = totalItems > 0 ? Math.round(totalProgressSum / totalItems) : 0;

    result.push({
      release: rel,
      projectGroups: pgs,
      startDate: minStart,
      endDate: maxEnd,
      duration,
      progress,
      tasksCount,
      milestonesCount,
      violationsCount,
    });
  }

  const unassignedPgs = releaseBuckets.get(unassignedKey) || [];
  if (unassignedPgs.length > 0) {
    let minStart = unassignedPgs[0].startDate;
    let maxEnd = unassignedPgs[0].endDate;
    let totalItems = 0;
    let totalProgressSum = 0;
    let tasksCount = 0;
    let milestonesCount = 0;

    for (const pg of unassignedPgs) {
      if (pg.startDate < minStart) minStart = pg.startDate;
      if (pg.endDate > maxEnd) maxEnd = pg.endDate;
      tasksCount += pg.tasksCount;
      milestonesCount += pg.milestonesCount;
      totalItems += pg.items.length;
      totalProgressSum += pg.progress * (pg.items.length || 1);
    }

    const duration = Math.max(
      1,
      differenceInCalendarDays(parseDateSafe(maxEnd), parseDateSafe(minStart)) + 1
    );
    const progress = totalItems > 0 ? Math.round(totalProgressSum / totalItems) : 0;

    const unassignedRelease: Release = {
      id: unassignedKey,
      code: 'SIN RELEASE',
      name: 'Proyectos sin Release asignada',
      color: 'slate',
      milestones: [],
      projectIds: unassignedPgs.map((pg) => pg.project.id),
    };

    result.push({
      release: unassignedRelease,
      projectGroups: unassignedPgs,
      startDate: minStart,
      endDate: maxEnd,
      duration,
      progress,
      tasksCount,
      milestonesCount,
      violationsCount: 0,
    });
  }

  return result;
}


/**
 * Generates default realistic project templates shifted around the current date
 * so the user immediately sees an impressive, rich Gantt chart with tasks grouped into projects,
 * slack, dependencies, and milestones.
 */
export function getProjectTemplates(): ProjectTemplate[] {
  const base = startOfDay(new Date());
  const d = (offset: number) => formatDateISO(addDays(base, offset));

  return [
    {
      id: 'saas-launch',
      name: 'Lanzamiento Plataforma SaaS v2.0',
      description:
        'Portafolio completo agrupado en 3 proyectos (Discovery & Diseño, Ingeniería Core y QA & Lanzamiento) con ruta crítica, holguras (slack) e hitos.',
      isDemo: true,
      projects: [
        {
          id: 'proj-discovery',
          name: 'Proyecto 1: Discovery & Diseño de Producto',
          color: 'violet',
          description: 'Investigación UX, diseño de interfaz y congelación de alcance.',
          collapsed: false,
          isDemo: true,
          releaseId: 'rel-t-26-12-1',
        },
        {
          id: 'proj-core',
          name: 'Proyecto 2: Ingeniería Core & Pagos',
          color: 'indigo',
          description: 'Arquitectura backend, motor Gantt interactivo e integración Stripe.',
          collapsed: false,
          isDemo: true,
          releaseId: 'rel-t-26-12-1',
        },
        {
          id: 'proj-release',
          name: 'Proyecto 3: QA, Cloud CI/CD & Go-Live',
          color: 'emerald',
          description: 'Pruebas automatizadas, pipeline GitHub Actions + Vercel y salida a producción.',
          collapsed: false,
          isDemo: true,
          releaseId: 'rel-t-27-01-1',
        },
      ],
      items: [
        {
          id: 't-1',
          name: 'Investigación de Usuarios & Alcance Técnico',
          type: 'task',
          projectId: 'proj-discovery',
          startDate: d(-7),
          endDate: d(-4),
          duration: 4,
          slack: 0,
          dependencies: [],
          progress: 100,
          color: 'indigo',
          assignee: 'Ana M. (PM)',
          notes: 'Definición de requerimientos funcionales y métricas de éxito.',
        },
        {
          id: 't-2',
          name: 'Diseño de Sistema UI/UX & Prototipo Figma',
          type: 'task',
          projectId: 'proj-discovery',
          startDate: d(-3),
          endDate: d(1),
          duration: 5,
          slack: 1,
          dependencies: ['t-1'],
          progress: 85,
          color: 'violet',
          assignee: 'Carlos R. (UX)',
          notes: 'Incluye 1 día de holgura (slack) para iteración con stakeholders.',
        },
        {
          id: 't-3',
          name: 'Arquitectura de Base de Datos & API GraphQL',
          type: 'task',
          projectId: 'proj-core',
          startDate: d(-3),
          endDate: d(2),
          duration: 6,
          slack: 0,
          dependencies: ['t-1'],
          progress: 70,
          color: 'blue',
          assignee: 'Diego L. (Backend)',
          notes: 'Tarea en ruta crítica sin margen de retraso.',
        },
        {
          id: 'm-1',
          name: 'Hito: Congelación de Diseño & Esquema API',
          type: 'milestone',
          projectId: 'proj-discovery',
          startDate: d(3),
          endDate: d(3),
          duration: 0,
          slack: 0,
          dependencies: ['t-2', 't-3'],
          progress: 100,
          color: 'amber',
          assignee: 'Equipo Core',
          notes: 'Gate de aprobación técnica antes del desarrollo intensivo.',
        },
        {
          id: 't-4',
          name: 'Desarrollo Motor Gantt Interactivo (Frontend)',
          type: 'task',
          projectId: 'proj-core',
          startDate: d(4),
          endDate: d(10),
          duration: 7,
          slack: 0,
          dependencies: ['m-1'],
          progress: 35,
          color: 'indigo',
          assignee: 'Elena V. (Frontend)',
          notes: 'Renderizado de barras, líneas de dependencias ortogonales y zoom.',
        },
        {
          id: 't-5',
          name: 'Integración Pasarela de Pagos Stripe & Webhooks',
          type: 'task',
          projectId: 'proj-core',
          startDate: d(4),
          endDate: d(7),
          duration: 4,
          slack: 3,
          dependencies: ['m-1'],
          progress: 50,
          color: 'emerald',
          assignee: 'Diego L. (Backend)',
          notes: 'Cuenta con 3 días de slack (holgura) antes de las pruebas E2E.',
        },
        {
          id: 't-6',
          name: 'Pruebas QA Automatizadas, Seguridad & Load Testing',
          type: 'task',
          projectId: 'proj-release',
          startDate: d(11),
          endDate: d(14),
          duration: 4,
          slack: 1,
          dependencies: ['t-4', 't-5'],
          progress: 0,
          color: 'cyan',
          assignee: 'Sofía P. (QA)',
          notes: 'Pruebas de regresión y rendimiento en entorno staging.',
        },
        {
          id: 't-7',
          name: 'Configuración CI/CD GitHub Actions & Deploy Vercel',
          type: 'task',
          projectId: 'proj-release',
          startDate: d(11),
          endDate: d(15),
          duration: 5,
          slack: 0,
          dependencies: ['t-4'],
          progress: 20,
          color: 'rose',
          assignee: 'Marco T. (DevOps)',
          notes: 'Pipeline automatizada con preview y producción.',
        },
        {
          id: 'm-2',
          name: 'Hito: Go-Live Producción & Lanzamiento Oficial',
          type: 'milestone',
          projectId: 'proj-release',
          startDate: d(16),
          endDate: d(16),
          duration: 0,
          slack: 0,
          dependencies: ['t-6', 't-7'],
          progress: 0,
          color: 'emerald',
          assignee: 'Dirección',
          notes: 'Lanzamiento público en producción.',
        },
      ],
    },
    {
      id: 'cloud-migration',
      name: 'Migración de Infraestructura Cloud & IA',
      description:
        'Planificación de modernización de servidores, contenedores Kubernetes y despliegue zero-downtime.',
      isDemo: true,
      projects: [
        {
          id: 'proj-cloud-foundation',
          name: 'Proyecto 1: Auditoría & Fundación Cloud EKS',
          color: 'blue',
          description: 'Preparación de clústeres, Terraform y replicación de datos.',
          collapsed: false,
          isDemo: true,
          releaseId: 'rel-t-27-02-1',
        },
        {
          id: 'proj-cloud-cutover',
          name: 'Proyecto 2: Cutover DNS & Decomisión Legacy',
          color: 'emerald',
          description: 'Cambio de tráfico en vivo y cierre de servidores antiguos.',
          collapsed: false,
          isDemo: true,
          releaseId: 'rel-t-27-02-1',
        },
      ],
      items: [
        {
          id: 'cm-1',
          name: 'Auditoría de Servicios Legacy & Dependencias',
          type: 'task',
          projectId: 'proj-cloud-foundation',
          startDate: d(-4),
          endDate: d(-1),
          duration: 4,
          slack: 0,
          dependencies: [],
          progress: 100,
          color: 'blue',
          assignee: 'Infra Team',
        },
        {
          id: 'cm-2',
          name: 'Provisionamiento Terraform & Cluster EKS',
          type: 'task',
          projectId: 'proj-cloud-foundation',
          startDate: d(0),
          endDate: d(4),
          duration: 5,
          slack: 0,
          dependencies: ['cm-1'],
          progress: 60,
          color: 'indigo',
          assignee: 'DevOps',
        },
        {
          id: 'cm-3',
          name: 'Replicación de Base de Datos en Tiempo Real',
          type: 'task',
          projectId: 'proj-cloud-foundation',
          startDate: d(0),
          endDate: d(2),
          duration: 3,
          slack: 2,
          dependencies: ['cm-1'],
          progress: 40,
          color: 'cyan',
          assignee: 'DBA',
        },
        {
          id: 'cm-m1',
          name: 'Hito: Entorno Staging Validado',
          type: 'milestone',
          projectId: 'proj-cloud-foundation',
          startDate: d(5),
          endDate: d(5),
          duration: 0,
          slack: 0,
          dependencies: ['cm-2', 'cm-3'],
          progress: 0,
          color: 'amber',
          assignee: 'SRE Lead',
        },
        {
          id: 'cm-4',
          name: 'Switch de DNS & Monitoreo Post-Migración',
          type: 'task',
          projectId: 'proj-cloud-cutover',
          startDate: d(6),
          endDate: d(8),
          duration: 3,
          slack: 0,
          dependencies: ['cm-m1'],
          progress: 0,
          color: 'emerald',
          assignee: 'Todo el Equipo',
        },
        {
          id: 'cm-m2',
          name: 'Hito: Cierre Data Center Legacy',
          type: 'milestone',
          projectId: 'proj-cloud-cutover',
          startDate: d(9),
          endDate: d(9),
          duration: 0,
          slack: 0,
          dependencies: ['cm-4'],
          progress: 0,
          color: 'rose',
          assignee: 'CTO',
        },
      ],
    },
    {
      id: 'blank-project',
      name: 'Proyecto Nuevo (Plantilla Mínima)',
      description: 'Comienza desde una estructura limpia con 2 proyectos, tareas y 1 hito de ejemplo.',
      isDemo: true,
      projects: [
        {
          id: 'proj-init',
          name: 'Proyecto 1: Fase de Planificación',
          color: 'indigo',
          collapsed: false,
          isDemo: true,
        },
        {
          id: 'proj-exec',
          name: 'Proyecto 2: Ejecución & Entrega',
          color: 'emerald',
          collapsed: false,
          isDemo: true,
        },
      ],
      items: [
        {
          id: 'b-1',
          name: 'Fase 1: Planificación Inicial',
          type: 'task',
          projectId: 'proj-init',
          startDate: d(0),
          endDate: d(3),
          duration: 4,
          slack: 0,
          dependencies: [],
          progress: 50,
          color: 'indigo',
          assignee: 'Responsable',
        },
        {
          id: 'b-2',
          name: 'Fase 2: Ejecución & Desarrollo',
          type: 'task',
          projectId: 'proj-exec',
          startDate: d(4),
          endDate: d(8),
          duration: 5,
          slack: 2,
          dependencies: ['b-1'],
          progress: 0,
          color: 'emerald',
          assignee: 'Equipo',
        },
        {
          id: 'b-m1',
          name: 'Hito: Entrega Final del Proyecto',
          type: 'milestone',
          projectId: 'proj-exec',
          startDate: d(9),
          endDate: d(9),
          duration: 0,
          slack: 0,
          dependencies: ['b-2'],
          progress: 0,
          color: 'amber',
          assignee: 'Cliente',
        },
      ],
    },
  ];
}

/**
 * Sanitizes a SavedScenario object, ensuring valid projects, items, and metadata.
 */
export function sanitizeScenario(
  raw: Partial<SavedScenario>,
  fallbackIndex = 0
): SavedScenario {
  const id =
    raw.id?.trim() ||
    `scen-${fallbackIndex + 1}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const name = (raw.name || '').trim() || `Escenario ${fallbackIndex + 1}`;
  const seenIds = new Set<string>();
  const cleanItems = Array.isArray(raw.items)
    ? raw.items.map((it, idx) => {
        const sanitized = sanitizeGanttItem(it, idx);
        let finalId = sanitized.id;
        if (seenIds.has(finalId)) {
          finalId = `${finalId}-dup-${idx + 1}`;
        }
        seenIds.add(finalId);
        return { ...sanitized, id: finalId };
      })
    : [];

  const scenarioIsDemo = isDemoScenario({ ...raw, id });

  const fallbackProjName =
    name && !/^Escenario\s+\d+$/i.test(name) && name !== 'Tareas Importadas'
      ? name
      : 'Proyecto 1: General';
  const fallbackProjSlug =
    fallbackProjName !== 'Proyecto 1: General'
      ? `proj-${fallbackProjName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'default'}`
      : 'proj-default';

  const rawRealProjects = Array.isArray(raw.projects)
    ? (() => {
        const seen = new Set<string>();
        const out: GanttProject[] = [];
        for (const p of raw.projects) {
          const clean = sanitizeProject(p, out.length);
          if (clean.id === EXTERNAL_MILESTONES_GROUP_ID || seen.has(clean.id)) continue;
          seen.add(clean.id);
          out.push(clean);
        }
        return out;
      })()
    : [];

  const baseProjects =
    rawRealProjects.length > 0
      ? rawRealProjects
      : [
          sanitizeProject(
            {
              id: fallbackProjSlug,
              name: fallbackProjName,
              color: 'indigo',
              collapsed: false,
              isDemo: scenarioIsDemo,
            },
            0
          ),
        ];

  const syncedGroups = groupItemsByProject(
    computeGanttMetrics(cleanItems),
    baseProjects
  );

  const realSyncedProjects = syncedGroups
    .filter((g) => g.project.id !== EXTERNAL_MILESTONES_GROUP_ID)
    .map((g) => g.project);

  const fallbackProjId = realSyncedProjects[0]?.id || 'proj-default';
  const resolvedItems = cleanItems.map((it) => ({
    ...it,
    projectId:
      it.projectId && it.projectId !== EXTERNAL_MILESTONES_GROUP_ID
        ? it.projectId
        : fallbackProjId,
  }));

  return {
    id,
    name,
    projects: realSyncedProjects,
    items: resolvedItems,
    updatedAt: raw.updatedAt || new Date().toISOString(),
    sourceTemplateId: raw.sourceTemplateId,
    isDemo: scenarioIsDemo,
  };
}

/**
 * Upserts a scenario into a list of saved scenarios without losing existing scenarios.
 */
export function upsertScenarioInList(
  scenarios: SavedScenario[],
  scenario: Partial<SavedScenario>
): SavedScenario[] {
  const cleanList = Array.isArray(scenarios)
    ? scenarios.map((s, idx) => sanitizeScenario(s, idx))
    : [];
  const cleanTarget = sanitizeScenario(scenario, cleanList.length);
  const existsIdx = cleanList.findIndex((s) => s.id === cleanTarget.id);
  if (existsIdx >= 0) {
    const next = [...cleanList];
    next[existsIdx] = cleanTarget;
    return next;
  }
  return [...cleanList, cleanTarget];
}

/**
 * Creates a brand-new user scenario (either clean with starter structure or duplicated from current workspace).
 */
export function createNewScenario(
  name?: string,
  mode: 'blank' | 'duplicate' = 'blank',
  source?: { projects: GanttProject[]; items: GanttItem[] }
): SavedScenario {
  const uid = `scen-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const trimmedName = (name || '').trim() || 'Nuevo Escenario';
  const todayStr = formatDateISO(startOfDay(new Date()));

  if (mode === 'duplicate' && source) {
    return sanitizeScenario({
      id: uid,
      name: trimmedName,
      projects: source.projects.map((p, idx) => sanitizeProject({ ...p, isDemo: false }, idx)),
      items: source.items.map((it, idx) => sanitizeGanttItem(it, idx)),
      updatedAt: new Date().toISOString(),
      isDemo: false,
    });
  }

  const starterProjectId = `proj-${Date.now()}-1`;
  return sanitizeScenario({
    id: uid,
    name: trimmedName,
    projects: [
      {
        id: starterProjectId,
        name: 'Proyecto 1: Principal',
        color: 'indigo',
        collapsed: false,
        isDemo: false,
      },
    ],
    items: [
      sanitizeGanttItem({
        id: `t-${Date.now()}-1`,
        name: 'Fase 1: Planificación Inicial',
        type: 'task',
        projectId: starterProjectId,
        startDate: todayStr,
        duration: 4,
        slack: 0,
        progress: 0,
        color: 'indigo',
      }),
    ],
    updatedAt: new Date().toISOString(),
    isDemo: false,
  });
}

/**
 * Checks whether the current workspace has unsaved modifications relative to a template,
 * or belongs to a saved user scenario, and upserts it into `savedScenarios`.
 */
export function preserveActiveWorkspaceInScenarios(
  current: {
    activeScenarioId: string;
    projectName: string;
    projects: GanttProject[];
    items: GanttItem[];
  },
  savedScenarios: SavedScenario[],
  templatesList?: ProjectTemplate[]
): SavedScenario[] {
  let nextScenarios = [...savedScenarios];
  if (!current.activeScenarioId) return nextScenarios;

  if (!current.activeScenarioId.startsWith('template:')) {
    return upsertScenarioInList(nextScenarios, {
      id: current.activeScenarioId,
      name: current.projectName,
      projects: current.projects,
      items: current.items,
      updatedAt: new Date().toISOString(),
    });
  }

  // If currently viewing a template, check if the user modified its name, projects, or items
  const tplId = current.activeScenarioId.replace('template:', '');
  const templates = templatesList || getProjectTemplates();
  const baseTpl = templates.find((t) => t.id === tplId);
  if (!baseTpl) return nextScenarios;

  const cleanCurrentProjects = current.projects.map((p, idx) => sanitizeProject(p, idx));
  const cleanBaseProjects = baseTpl.projects.map((p, idx) => sanitizeProject(p, idx));
  const cleanCurrentItems = current.items.map((it, idx) => sanitizeGanttItem(it, idx));
  const cleanBaseItems = baseTpl.items.map((it, idx) => sanitizeGanttItem(it, idx));

  const isModified =
    current.projectName.trim() !== baseTpl.name.trim() ||
    JSON.stringify(cleanCurrentProjects) !== JSON.stringify(cleanBaseProjects) ||
    JSON.stringify(cleanCurrentItems) !== JSON.stringify(cleanBaseItems);

  if (isModified) {
    const promotedName =
      current.projectName.trim() === baseTpl.name.trim()
        ? `${baseTpl.name} (Editado)`
        : current.projectName.trim();
    nextScenarios = upsertScenarioInList(nextScenarios, {
      id: `scen-${tplId}-${Date.now()}`,
      name: promotedName,
      projects: cleanCurrentProjects,
      items: cleanCurrentItems,
      updatedAt: new Date().toISOString(),
      sourceTemplateId: tplId,
      isDemo: false,
    });
  }

  return nextScenarios;
}

/**
 * Preserves the current active user scenario (or modified template) in `savedScenarios` and loads
 * a template into the active workspace so the user can inspect or work with a template and switch back
 * to their saved scenario anytime without losing data.
 */
export function switchWorkspaceToTemplate(
  current: {
    activeScenarioId: string;
    projectName: string;
    projects: GanttProject[];
    items: GanttItem[];
  },
  savedScenarios: SavedScenario[],
  templateId: string,
  templatesList?: ProjectTemplate[]
): {
  activeScenarioId: string;
  projectName: string;
  projects: GanttProject[];
  items: GanttItem[];
  savedScenarios: SavedScenario[];
} {
  const templates = templatesList || getProjectTemplates();
  const found = templates.find((t) => t.id === templateId);
  if (!found) {
    return {
      ...current,
      savedScenarios,
    };
  }

  const nextScenarios = preserveActiveWorkspaceInScenarios(
    current,
    savedScenarios,
    templates
  );

  return {
    activeScenarioId: `template:${found.id}`,
    projectName: found.name,
    projects: found.projects.map((p, idx) => sanitizeProject(p, idx)),
    items: found.items.map((it, idx) => sanitizeGanttItem(it, idx)),
    savedScenarios: nextScenarios,
  };
}

/**
 * Preserves the current user scenario (or modified template) and restores a saved scenario by ID.
 */
export function switchWorkspaceToScenario(
  current: {
    activeScenarioId: string;
    projectName: string;
    projects: GanttProject[];
    items: GanttItem[];
  },
  savedScenarios: SavedScenario[],
  targetScenarioId: string,
  templatesList?: ProjectTemplate[]
): {
  activeScenarioId: string;
  projectName: string;
  projects: GanttProject[];
  items: GanttItem[];
  savedScenarios: SavedScenario[];
} {
  const nextScenarios = preserveActiveWorkspaceInScenarios(
    current,
    savedScenarios,
    templatesList
  );

  const target = nextScenarios.find((s) => s.id === targetScenarioId);
  if (!target) {
    return {
      ...current,
      savedScenarios: nextScenarios,
    };
  }

  return {
    activeScenarioId: target.id,
    projectName: target.name,
    projects: target.projects.map((p, idx) => sanitizeProject(p, idx)),
    items: target.items.map((it, idx) => sanitizeGanttItem(it, idx)),
    savedScenarios: nextScenarios,
  };
}

/**
 * Returns the initial list of saved scenarios loading the clean SaaS v2.0 portfolio template.
 */
export function getDefaultSavedScenarios(): SavedScenario[] {
  const templates = getProjectTemplates();
  const saasTpl = templates[0];
  const saasScenario = sanitizeScenario({
    id: 'scen-saas-v2',
    name: saasTpl.name,
    projects: saasTpl.projects,
    items: saasTpl.items,
    updatedAt: new Date().toISOString(),
    sourceTemplateId: saasTpl.id,
    isDemo: true,
  });

  return [saasScenario];
}

/**
 * Moves a task/milestone (`sourceId`) before or after another task (`targetId`)
 * or into a target project header (`project:<projectId>`), updating its `projectId` if moved across projects.
 */
export function moveTaskItem(
  items: GanttItem[],
  sourceId: string,
  targetId: string,
  position: 'before' | 'after' = 'after',
  projects: GanttProject[] = []
): GanttItem[] {
  if (!sourceId || !targetId || sourceId === targetId) return items;
  const sourceItem = items.find((it) => it.id === sourceId);
  if (!sourceItem) return items;

  const fallbackProjectId = projects[0]?.id;
  const resolvePid = (it: GanttItem) =>
    it.projectId && (projects.length === 0 || projects.some((p) => p.id === it.projectId))
      ? it.projectId
      : it.projectId || fallbackProjectId;

  // Dropping directly onto a project group header row (targetId = 'project:<projectId>')
  if (targetId.startsWith('project:')) {
    const targetProjectId = targetId.slice('project:'.length);
    if (!targetProjectId) return items;
    const updatedSource: GanttItem = {
      ...sourceItem,
      projectId: targetProjectId,
    };
    const withoutSource = items.filter((it) => it.id !== sourceId);
    const firstInTargetIdx = withoutSource.findIndex(
      (it) => resolvePid(it) === targetProjectId
    );
    const next = [...withoutSource];
    if (firstInTargetIdx >= 0) {
      next.splice(firstInTargetIdx, 0, updatedSource);
    } else {
      next.push(updatedSource);
    }
    return next;
  }

  const targetItem = items.find((it) => it.id === targetId);
  if (!targetItem) return items;

  const sourcePid = resolvePid(sourceItem);
  const resolvedTargetPid = resolvePid(targetItem) || sourcePid;
  let effectivePosition = position;

  // If moving onto an immediately adjacent sibling within the same project,
  // ensure dropping on the next sibling moves after it and dropping on the previous sibling moves before it
  if (sourcePid === resolvedTargetPid) {
    const sameProjItems = items.filter((it) => resolvePid(it) === resolvedTargetPid);
    const sIdx = sameProjItems.findIndex((it) => it.id === sourceId);
    const tIdx = sameProjItems.findIndex((it) => it.id === targetId);
    if (sIdx !== -1 && tIdx !== -1) {
      if (tIdx === sIdx + 1 && effectivePosition === 'before') {
        effectivePosition = 'after';
      } else if (tIdx === sIdx - 1 && effectivePosition === 'after') {
        effectivePosition = 'before';
      }
    }
  }

  const updatedSource: GanttItem = {
    ...sourceItem,
    ...(resolvedTargetPid ? { projectId: resolvedTargetPid } : {}),
  };

  const withoutSource = items.filter((it) => it.id !== sourceId);
  const targetIdxInFiltered = withoutSource.findIndex((it) => it.id === targetId);
  if (targetIdxInFiltered === -1) return items;

  const insertIdx =
    effectivePosition === 'before' ? targetIdxInFiltered : targetIdxInFiltered + 1;
  const next = [...withoutSource];
  next.splice(insertIdx, 0, updatedSource);
  return next;
}

/**
 * Moves multiple selected tasks/milestones (`sourceIds`) together as a contiguous block
 * (preserving their relative order) before or after `targetId`, or into a target project header (`project:<projectId>`).
 */
export function moveMultipleTaskItems(
  items: GanttItem[],
  sourceIds: string[],
  targetId: string,
  position: 'before' | 'after' = 'after',
  projects: GanttProject[] = []
): GanttItem[] {
  if (!sourceIds || sourceIds.length === 0 || !targetId) return items;
  if (sourceIds.length === 1) {
    return moveTaskItem(items, sourceIds[0], targetId, position, projects);
  }

  const sourceSet = new Set(sourceIds);
  const movingItems = items.filter((it) => sourceSet.has(it.id));
  if (movingItems.length === 0) return items;

  const fallbackProjectId = projects[0]?.id;
  const resolvePid = (it: GanttItem) =>
    it.projectId && (projects.length === 0 || projects.some((p) => p.id === it.projectId))
      ? it.projectId
      : it.projectId || fallbackProjectId;

  if (targetId.startsWith('project:')) {
    const targetProjectId = targetId.slice('project:'.length);
    if (!targetProjectId) return items;
    const updatedMoving = movingItems.map((it) => ({
      ...it,
      projectId: targetProjectId,
    }));
    const withoutMoving = items.filter((it) => !sourceSet.has(it.id));
    const firstInTargetIdx = withoutMoving.findIndex(
      (it) => resolvePid(it) === targetProjectId
    );
    const next = [...withoutMoving];
    if (firstInTargetIdx >= 0) {
      next.splice(firstInTargetIdx, 0, ...updatedMoving);
    } else {
      next.push(...updatedMoving);
    }
    return next;
  }

  if (sourceSet.has(targetId)) return items;
  const targetItem = items.find((it) => it.id === targetId);
  if (!targetItem) return items;

  const resolvedTargetPid = resolvePid(targetItem);
  const updatedMoving = movingItems.map((it) => ({
    ...it,
    ...(resolvedTargetPid ? { projectId: resolvedTargetPid } : {}),
  }));

  const withoutMoving = items.filter((it) => !sourceSet.has(it.id));
  const targetIdxInFiltered = withoutMoving.findIndex((it) => it.id === targetId);
  if (targetIdxInFiltered === -1) return items;

  const insertIdx =
    position === 'before' ? targetIdxInFiltered : targetIdxInFiltered + 1;
  const next = [...withoutMoving];
  next.splice(insertIdx, 0, ...updatedMoving);
  return next;
}

/**
 * Reorders a task/milestone one step up or down within its project group (when `groupByProject` is true)
 * or globally in the items list (when `groupByProject` is false).
 */
export function reorderTaskItem(
  items: GanttItem[],
  itemId: string,
  direction: 'up' | 'down',
  groupByProject = true,
  projects: GanttProject[] = []
): GanttItem[] {
  const targetItem = items.find((it) => it.id === itemId);
  if (!targetItem) return items;

  const fallbackProjectId = projects[0]?.id;
  const resolvePid = (it: GanttItem) =>
    it.projectId && (projects.length === 0 || projects.some((p) => p.id === it.projectId))
      ? it.projectId
      : it.projectId || fallbackProjectId;

  const targetPid = resolvePid(targetItem);

  if (groupByProject && targetPid) {
    const projectItems = items.filter((it) => resolvePid(it) === targetPid);
    const curProjIdx = projectItems.findIndex((it) => it.id === itemId);
    if (curProjIdx === -1) return items;

    const targetProjIdx = direction === 'up' ? curProjIdx - 1 : curProjIdx + 1;
    if (targetProjIdx < 0 || targetProjIdx >= projectItems.length) return items;

    const swapSibling = projectItems[targetProjIdx];
    const prevIdx = items.findIndex((it) => it.id === itemId);
    const siblingIdx = items.findIndex((it) => it.id === swapSibling.id);

    const next = [...items];
    next[prevIdx] = swapSibling;
    next[siblingIdx] = targetItem;
    return next;
  }

  const curIdx = items.findIndex((it) => it.id === itemId);
  if (curIdx === -1) return items;
  const targetIdx = direction === 'up' ? curIdx - 1 : curIdx + 1;
  if (targetIdx < 0 || targetIdx >= items.length) return items;

  const next = [...items];
  const [moved] = next.splice(curIdx, 1);
  next.splice(targetIdx, 0, moved);
  return next;
}

/**
 * Filters project groups so that ONLY the selected projects appear in the Gantt diagram.
 * Supports multi-selection (`selectedProjectIds: string[]`) as well as legacy single-project filter (`selectedProjectId`).
 */
export function filterGroupsBySelectedProjects(
  groups: ComputedProjectGroup[],
  selectedProjectIds?: string[] | null,
  legacySelectedProjectId?: string
): ComputedProjectGroup[] {
  if (Array.isArray(selectedProjectIds)) {
    const selectedSet = new Set(selectedProjectIds);
    return groups.filter((g) => selectedSet.has(g.project.id));
  }
  if (!legacySelectedProjectId || legacySelectedProjectId === 'all') {
    return groups;
  }
  return groups.filter((g) => g.project.id === legacySelectedProjectId);
}

export const MIN_DAY_WIDTH = 3;
export const MAX_DAY_WIDTH = 96;
export const DEFAULT_DAY_WIDTH = 44;

export const ZOOM_PRESET_WIDTHS: Record<ZoomLevel, number> = {
  day: 44,
  week: 24,
  month: 12,
  quarter: 5,
};

/**
 * Clamps a continuous dayWidth (pixels per day) into the supported range [MIN_DAY_WIDTH, MAX_DAY_WIDTH],
 * rounded to 1 decimal place for crisp layout rendering.
 */
export function clampDayWidth(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_DAY_WIDTH;
  const clamped = Math.min(MAX_DAY_WIDTH, Math.max(MIN_DAY_WIDTH, num));
  return Math.round(clamped * 10) / 10;
}

/**
 * Returns the nominal dayWidth (pixels per day) for a discrete zoom preset.
 */
export function getDayWidthForPreset(zoom: ZoomLevel): number {
  return ZOOM_PRESET_WIDTHS[zoom] ?? DEFAULT_DAY_WIDTH;
}

/**
 * Checks whether a continuous dayWidth matches one of the named presets or is a custom scale.
 */
export function resolveZoomPresetFromDayWidth(dayWidth: number): ZoomLevel | 'custom' {
  const safe = clampDayWidth(dayWidth);
  const presets: ZoomLevel[] = ['day', 'week', 'month', 'quarter'];
  for (const preset of presets) {
    if (Math.abs(safe - ZOOM_PRESET_WIDTHS[preset]) <= 0.6) {
      return preset;
    }
  }
  return 'custom';
}

/**
 * Computes the next dayWidth when zooming via mouse wheel or trackpad gesture.
 * Negative deltaY (wheel up) zooms in (increases dayWidth); positive deltaY (wheel down) zooms out.
 */
export function computeWheelZoomDayWidth(currentDayWidth: number, deltaY: number): number {
  const base = clampDayWidth(currentDayWidth);
  if (!Number.isFinite(deltaY) || deltaY === 0) return base;

  const clampedDelta = Math.max(-120, Math.min(120, deltaY));
  const factor = Math.pow(1.0022, -clampedDelta);
  let next = clampDayWidth(base * factor);

  // Guarantee a minimum 0.2px step on small scales so wheel zoom never stalls due to rounding
  if (next === base && Math.abs(deltaY) >= 4) {
    next = clampDayWidth(base + (deltaY < 0 ? 0.3 : -0.3));
  }

  return next;
}

/**
 * Collects all start, end, and milestone anchor dates from visible projects, releases, and tasks
 * so that the calendar header and grid columns cover the full span of every visible release bar
 * and empty-project release window on the diagram.
 */
export function collectTimelineAnchorDates(options: {
  projects?: GanttProject[];
  releases?: Release[];
  items?: Array<GanttItem | ComputedGanttItem>;
  hiddenReleaseIds?: string[];
}): string[] {
  const releaseMap = new Map<string, Release>();
  for (const rel of options.releases || []) {
    if (rel && rel.id) {
      releaseMap.set(rel.id, rel);
    }
  }
  const hiddenSet = new Set<string>(options.hiddenReleaseIds || []);
  const dates = new Set<string>();

  const addReleaseDates = (relId?: string | null) => {
    if (!relId || hiddenSet.has(relId)) return;
    const rel = releaseMap.get(relId);
    if (!rel) return;
    const span = getReleaseDateSpan(rel);
    if (span.startDate) dates.add(span.startDate);
    if (span.endDate) dates.add(span.endDate);
    for (const m of rel.milestones || []) {
      if (m && m.date) dates.add(m.date);
    }
  };

  for (const p of options.projects || []) {
    if (p && p.releaseId) {
      addReleaseDates(p.releaseId);
    }
  }

  for (const it of options.items || []) {
    if (!it || it.hidden) continue;
    if (it.releaseId) {
      addReleaseDates(it.releaseId);
    }
  }

  return Array.from(dates);
}

/**
 * Computes the overall timeline start and end dates (including padding around all items, releases, and today)
 * so timeline rendering and scroll-to-fit calculations share the exact same coordinate origin.
 */
export function computeTimelineBounds(
  items: Array<GanttItem | ComputedGanttItem>,
  referenceToday?: Date,
  extraDates?: Array<string | Date | null | undefined>
): { timelineStart: Date; timelineEnd: Date; totalDays: number } {
  const today = startOfDay(referenceToday || new Date());
  const validExtraDates = (extraDates || []).filter(
    (d): d is string | Date => d != null && d !== ''
  );

  if ((!items || items.length === 0) && validExtraDates.length === 0) {
    const start = addDays(today, -5);
    const end = addDays(today, 25);
    return {
      timelineStart: start,
      timelineEnd: end,
      totalDays: differenceInCalendarDays(end, start) + 1,
    };
  }

  const firstExtraParsed =
    validExtraDates.length > 0
      ? typeof validExtraDates[0] === 'string'
        ? parseDateSafe(validExtraDates[0])
        : startOfDay(validExtraDates[0])
      : today;

  let minDate =
    items && items.length > 0 ? parseDateSafe(items[0].startDate) : firstExtraParsed;
  let maxDate =
    items && items.length > 0
      ? parseDateSafe(
          ('slackEndDate' in items[0] && items[0].slackEndDate) || items[0].endDate
        )
      : firstExtraParsed;

  if (items && items.length > 0) {
    for (const it of items) {
      const s = parseDateSafe(it.startDate);
      const baseEnd = parseDateSafe(it.endDate);
      const slackEnd =
        'slackEndDate' in it && it.slackEndDate
          ? parseDateSafe(it.slackEndDate)
          : addDays(baseEnd, Math.max(0, Number(it.slack) || 0));
      const cpmFloat =
        'cpmTotalFloat' in it && typeof it.cpmTotalFloat === 'number'
          ? it.cpmTotalFloat
          : 0;
      const cpmEnd = addDays(baseEnd, Math.max(0, cpmFloat));

      if (s < minDate) minDate = s;
      if (slackEnd > maxDate) maxDate = slackEnd;
      if (cpmEnd > maxDate) maxDate = cpmEnd;
    }
  }

  if (validExtraDates.length > 0) {
    for (const d of validExtraDates) {
      const parsed = typeof d === 'string' ? parseDateSafe(d) : startOfDay(d);
      if (parsed < minDate) minDate = parsed;
      if (parsed > maxDate) maxDate = parsed;
    }
  }

  if (today < minDate) minDate = today;
  if (today > maxDate) maxDate = today;

  const timelineStart = addDays(minDate, -4);
  const timelineEnd = addDays(maxDate, 12);
  const totalDays = Math.max(1, differenceInCalendarDays(timelineEnd, timelineStart) + 1);

  return { timelineStart, timelineEnd, totalDays };
}

/**
 * Automatically finds the optimal scale (`dayWidth` in px/day) and horizontal scroll position (`scrollLeft`)
 * so that all tasks of a project (or the entire portfolio when `projectId` is 'all' or omitted)
 * fit comfortably inside the visible timeline viewport width.
 */
export function computeFitToProjectScale(
  items: Array<GanttItem | ComputedGanttItem>,
  viewportWidth: number,
  options?: {
    projectId?: string;
    focusEntity?: FocusEntity | null;
    projects?: GanttProject[];
    releases?: Release[];
    referenceToday?: Date;
    horizontalPaddingPx?: number;
    extraDates?: Array<string | Date | null | undefined>;
    timelineItems?: Array<GanttItem | ComputedGanttItem>;
    timelineExtraDates?: Array<string | Date | null | undefined>;
    timelineStart?: Date;
  }
): FitToProjectResult {
  const todayStr = formatDateISO(startOfDay(options?.referenceToday || new Date()));
  const requestedProjectId = options?.projectId || 'all';
  const focusEntity = requestedProjectId === 'all' ? options?.focusEntity || null : null;
  const validExtraDates = (options?.extraDates || []).filter(
    (d): d is string | Date => d != null && d !== ''
  );

  const collectReleaseDates = (releaseId?: string | null): string[] => {
    if (!releaseId || !options?.releases) return [];
    const rel = options.releases.find((r) => r.id === releaseId);
    if (!rel) return [];
    const dates = new Set<string>();
    const span = getReleaseDateSpan(rel);
    if (rel.startDate) dates.add(rel.startDate);
    if (rel.endDate) dates.add(rel.endDate);
    if (span.startDate) dates.add(span.startDate);
    if (span.endDate) dates.add(span.endDate);
    for (const m of rel.milestones || []) {
      if (m && m.date) dates.add(m.date);
    }
    return Array.from(dates);
  };

  let targetItems: Array<GanttItem | ComputedGanttItem> = [];
  let targetExtraDates: Array<string | Date> = [];
  let resolvedTargetId = requestedProjectId;

  if (focusEntity) {
    resolvedTargetId = focusEntity.id;
    if (focusEntity.type === 'project') {
      const projItems = (items || []).filter((it) => it.projectId === focusEntity.id);
      if (projItems.length > 0) {
        targetItems = projItems;
      } else {
        const proj = (options?.projects || []).find((p) => p.id === focusEntity.id);
        const relDates = collectReleaseDates(proj?.releaseId);
        if (relDates.length > 0) {
          targetExtraDates = relDates;
        } else {
          targetItems = items || [];
          targetExtraDates = validExtraDates;
          resolvedTargetId = 'all';
        }
      }
    } else if (focusEntity.type === 'release') {
      const releaseProjectIds = new Set(
        (options?.projects || [])
          .filter((p) => p.releaseId === focusEntity.id)
          .map((p) => p.id)
      );
      const relItems = (items || []).filter(
        (it) =>
          (it.projectId && releaseProjectIds.has(it.projectId)) ||
          it.releaseId === focusEntity.id
      );
      const relDates = collectReleaseDates(focusEntity.id);
      if (relItems.length > 0 || relDates.length > 0) {
        targetItems = relItems;
        targetExtraDates = relDates;
      } else {
        targetItems = items || [];
        targetExtraDates = validExtraDates;
        resolvedTargetId = 'all';
      }
    } else if (focusEntity.type === 'task') {
      const related = getRelatedFocusEntityIds(
        focusEntity,
        items || [],
        options?.projects || []
      );
      const relatedSet = new Set(related.itemIds);
      const taskItems = (items || []).filter((it) => relatedSet.has(it.id));
      if (taskItems.length > 0) {
        targetItems = taskItems;
      } else {
        targetItems = items || [];
        targetExtraDates = validExtraDates;
        resolvedTargetId = 'all';
      }
    }
  } else {
    const filtered =
      requestedProjectId !== 'all'
        ? (items || []).filter((it) => it.projectId === requestedProjectId)
        : items || [];
    targetItems = filtered.length > 0 ? filtered : items || [];
    targetExtraDates = validExtraDates;
    resolvedTargetId = filtered.length > 0 ? requestedProjectId : 'all';
  }

  if (targetItems.length === 0 && targetExtraDates.length === 0) {
    return {
      dayWidth: DEFAULT_DAY_WIDTH,
      scrollLeft: 0,
      spanDays: 1,
      startDate: todayStr,
      endDate: todayStr,
      targetProjectId: resolvedTargetId,
    };
  }

  const firstExtraParsed =
    targetExtraDates.length > 0
      ? typeof targetExtraDates[0] === 'string'
        ? parseDateSafe(targetExtraDates[0])
        : startOfDay(targetExtraDates[0])
      : parseDateSafe(todayStr);

  let minStart =
    targetItems.length > 0 ? parseDateSafe(targetItems[0].startDate) : firstExtraParsed;
  let maxEnd =
    targetItems.length > 0 ? parseDateSafe(targetItems[0].endDate) : firstExtraParsed;

  for (const it of targetItems) {
    const s = parseDateSafe(it.startDate);
    const baseEnd = parseDateSafe(it.endDate);
    const withSlack = addDays(baseEnd, Math.max(0, Number(it.slack) || 0));
    if (s < minStart) minStart = s;
    if (withSlack > maxEnd) maxEnd = withSlack;
  }

  if (targetExtraDates.length > 0) {
    for (const d of targetExtraDates) {
      const parsed = typeof d === 'string' ? parseDateSafe(d) : startOfDay(d);
      if (parsed < minStart) minStart = parsed;
      if (parsed > maxEnd) maxEnd = parsed;
    }
  }

  const spanDays = Math.max(1, differenceInCalendarDays(maxEnd, minStart) + 1);
  const safeViewport = Math.max(240, Number(viewportWidth) || 960);
  const paddingPx =
    options?.horizontalPaddingPx ??
    Math.min(140, Math.max(56, Math.round(safeViewport * 0.1)));
  const usableWidth = Math.max(180, safeViewport - paddingPx);

  // Add 2 buffer days (1 before start, 1 after end) so bars and labels don't touch the viewport edges
  const rawDayWidth = usableWidth / Math.max(2, spanDays + 2);
  const dayWidth = clampDayWidth(rawDayWidth);

  const resolvedTimelineStart =
    options?.timelineStart ??
    computeTimelineBounds(
      options?.timelineItems ?? items,
      options?.referenceToday,
      options?.timelineExtraDates ?? options?.extraDates
    ).timelineStart;
  const startOffsetDays = differenceInCalendarDays(minStart, resolvedTimelineStart);
  const targetStartX = startOffsetDays * dayWidth;
  const leftMarginPx = Math.max(16, Math.min(48, dayWidth * 1.5));
  const scrollLeft = Math.max(0, Math.round(targetStartX - leftMarginPx));

  return {
    dayWidth,
    scrollLeft,
    spanDays,
    startDate: formatDateISO(minStart),
    endDate: formatDateISO(maxEnd),
    targetProjectId: resolvedTargetId,
  };
}

export interface OrthogonalPoint {
  x: number;
  y: number;
}

/**
 * Converts a sequence of orthogonal waypoints into an SVG path string ('M ... L ... Q ...')
 * with smooth rounded fillet curves (quadratic bezier 'Q') at every 90-degree corner.
 * If segment lengths are short, the fillet radius is dynamically clamped to prevent overshoot.
 */
export function createRoundedOrthogonalPath(
  rawPoints: OrthogonalPoint[],
  radius = 6
): string {
  if (!rawPoints || rawPoints.length < 2) return '';

  // 1. Filter out duplicate adjacent points
  const points: OrthogonalPoint[] = [rawPoints[0]];
  for (let i = 1; i < rawPoints.length; i++) {
    const prev = points[points.length - 1];
    const curr = rawPoints[i];
    if (Math.abs(curr.x - prev.x) > 0.05 || Math.abs(curr.y - prev.y) > 0.05) {
      points.push(curr);
    }
  }

  if (points.length < 2) return '';

  // 2. Collapse collinear segments (e.g. A -> B -> C in a straight horizontal or vertical line)
  const collapsed: OrthogonalPoint[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = collapsed[collapsed.length - 1];
    const curr = points[i];
    const next = points[i + 1];

    const isCollinearX =
      Math.abs(prev.x - curr.x) < 0.05 &&
      Math.abs(curr.x - next.x) < 0.05 &&
      (curr.y - prev.y) * (next.y - curr.y) > 0;
    const isCollinearY =
      Math.abs(prev.y - curr.y) < 0.05 &&
      Math.abs(curr.y - next.y) < 0.05 &&
      (curr.x - prev.x) * (next.x - curr.x) > 0;

    if (!isCollinearX && !isCollinearY) {
      collapsed.push(curr);
    }
  }
  collapsed.push(points[points.length - 1]);

  if (collapsed.length < 2) return '';
  if (collapsed.length === 2) {
    return `M ${collapsed[0].x.toFixed(1)} ${collapsed[0].y.toFixed(1)} L ${collapsed[1].x.toFixed(1)} ${collapsed[1].y.toFixed(1)}`;
  }

  // 3. Build SVG path with quadratic bezier fillet curves at interior vertices
  let d = `M ${collapsed[0].x.toFixed(1)} ${collapsed[0].y.toFixed(1)}`;

  for (let i = 1; i < collapsed.length - 1; i++) {
    const prev = collapsed[i - 1];
    const curr = collapsed[i];
    const next = collapsed[i + 1];

    const vIn = { x: curr.x - prev.x, y: curr.y - prev.y };
    const dIn = Math.hypot(vIn.x, vIn.y);
    const vOut = { x: next.x - curr.x, y: next.y - curr.y };
    const dOut = Math.hypot(vOut.x, vOut.y);

    if (dIn < 0.1 || dOut < 0.1) {
      d += ` L ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
      continue;
    }

    const uIn = { x: vIn.x / dIn, y: vIn.y / dIn };
    const uOut = { x: vOut.x / dOut, y: vOut.y / dOut };

    // Max fillet radius cannot exceed half of incoming or outgoing segment length
    const isOrthogonal = Math.abs(uIn.x * uOut.x + uIn.y * uOut.y) < 0.05;
    const r = Math.min(radius, dIn / 2, dOut / 2);

    if (r <= 0.8 || !isOrthogonal) {
      d += ` L ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
    } else {
      const pBefore = {
        x: curr.x - uIn.x * r,
        y: curr.y - uIn.y * r,
      };
      const pAfter = {
        x: curr.x + uOut.x * r,
        y: curr.y + uOut.y * r,
      };
      d += ` L ${pBefore.x.toFixed(1)} ${pBefore.y.toFixed(1)}`;
      d += ` Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}, ${pAfter.x.toFixed(1)} ${pAfter.y.toFixed(1)}`;
    }
  }

  const last = collapsed[collapsed.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;

  return d;
}

/**
 * Imports and normalizes JSON payloads of various formats:
 * 1. GanttFlow Scenario export ({ id, name, projectName, projects, items })
 * 2. GanttFlow Workspace backup ({ activeScenarioId, savedScenarios: [...] })
 * 3. Array of scenarios ([ { name, items }, ... ])
 * 4. Array of items/tasks ([ { name, startDate, duration }, ... ])
 * 5. Scenario with `tasks` instead of `items` ({ name, tasks: [...] })
 * 6. Wrapped payload ({ data: ... } or { project: { tasks: [...] } })
 */
export function importGanttData(rawJson: unknown): GanttImportResult {
  let parsedJson = rawJson;
  if (typeof parsedJson === 'string') {
    const cleanStr = parsedJson.replace(/^\uFEFF/, '').trim();
    if (!cleanStr) {
      throw new Error('El archivo está vacío.');
    }
    parsedJson = JSON.parse(cleanStr);
  }

  if (!parsedJson || (typeof parsedJson !== 'object' && !Array.isArray(parsedJson))) {
    throw new Error('El archivo no contiene un objeto o arreglo JSON válido.');
  }

  let payload = parsedJson as Record<string, unknown>;

  // Unwrap { data: ... } if applicable
  if (
    !Array.isArray(payload) &&
    payload.data &&
    (typeof payload.data === 'object' || Array.isArray(payload.data)) &&
    !payload.items &&
    !payload.tasks &&
    !payload.savedScenarios &&
    !payload.scenarios
  ) {
    payload = payload.data as Record<string, unknown>;
  }

  // Case 1: Workspace backup with savedScenarios / scenarios
  const potentialScenarios =
    !Array.isArray(payload) &&
    (Array.isArray(payload.savedScenarios)
      ? payload.savedScenarios
      : Array.isArray(payload.scenarios)
      ? payload.scenarios
      : null);

  if (potentialScenarios) {
    if (potentialScenarios.length === 0) {
      throw new Error('El archivo de respaldo no contiene escenarios guardados.');
    }

    const sanitizedScenarios = potentialScenarios
      .filter((s): s is Record<string, unknown> => typeof s === 'object' && s !== null)
      .map((s, idx) => {
        const sItems = (s.items || s.tasks || []) as Partial<GanttItem>[];
        const sProjects = (s.projects || []) as Partial<GanttProject>[];
        const cleanProjects = sProjects.map((p, pIdx) => sanitizeProject(p, pIdx));
        const cleanItems = sItems.map((it, itIdx) => sanitizeGanttItem(it, itIdx));
        return sanitizeScenario(
          {
            ...s,
            name:
              typeof s.name === 'string' && s.name.trim()
                ? s.name.trim()
                : typeof s.projectName === 'string' && s.projectName.trim()
                ? s.projectName.trim()
                : `Escenario ${idx + 1}`,
            projects: cleanProjects,
            items: cleanItems,
          },
          idx
        );
      });

    if (sanitizedScenarios.length === 0) {
      throw new Error('El archivo no contiene ningún escenario con tareas válidas.');
    }

    const activeId =
      typeof payload.activeScenarioId === 'string' && payload.activeScenarioId
        ? payload.activeScenarioId
        : sanitizedScenarios[0].id;
    const primary =
      sanitizedScenarios.find((s) => s.id === activeId) || sanitizedScenarios[0];

    return {
      primaryScenario: primary,
      allScenarios: sanitizedScenarios,
    };
  }

  // Case 2: Array of scenarios
  if (
    Array.isArray(payload) &&
    payload.length > 0 &&
    payload.every(
      (s) =>
        typeof s === 'object' &&
        s !== null &&
        (Array.isArray(s.items) || Array.isArray(s.tasks))
    )
  ) {
    const sanitizedScenarios = payload.map((s, idx) => {
      const sItems = (s.items || s.tasks || []) as Partial<GanttItem>[];
      const sProjects = (s.projects || []) as Partial<GanttProject>[];
      const cleanProjects = sProjects.map((p, pIdx) => sanitizeProject(p, pIdx));
      const cleanItems = sItems.map((it, itIdx) => sanitizeGanttItem(it, itIdx));
      return sanitizeScenario(
        {
          ...s,
          name:
            typeof s.name === 'string' && s.name.trim()
              ? s.name.trim()
              : typeof s.projectName === 'string' && s.projectName.trim()
              ? s.projectName.trim()
              : `Escenario ${idx + 1}`,
          projects: cleanProjects,
          items: cleanItems,
        },
        idx
      );
    });

    return {
      primaryScenario: sanitizedScenarios[0],
      allScenarios: sanitizedScenarios,
    };
  }

  // Case 3: Direct array of tasks/items
  if (Array.isArray(payload)) {
    if (payload.length === 0) {
      throw new Error('El archivo contiene una lista vacía de tareas.');
    }

    const cleanItems = payload.map((it, idx) =>
      sanitizeGanttItem(it as Partial<GanttItem>, idx)
    );

    const importedScenario = sanitizeScenario({
      id: `scen-${Date.now()}-imp`,
      name: 'Tareas Importadas',
      items: cleanItems,
      updatedAt: new Date().toISOString(),
    });

    return { primaryScenario: importedScenario };
  }

  // Case 4: Single scenario object
  // Unwrap project sub-object if present: { project: { name: "...", tasks: [...] } }
  if (
    payload.project &&
    typeof payload.project === 'object' &&
    !payload.items &&
    !payload.tasks
  ) {
    payload = {
      ...(payload.project as Record<string, unknown>),
      ...payload,
    };
  }

  const rawItems = payload.items || payload.tasks;
  if (Array.isArray(rawItems)) {
    const importedName =
      String(payload.projectName || payload.name || 'Escenario Importado').trim() ||
      'Escenario Importado';
    const cleanItems = (rawItems as Partial<GanttItem>[]).map((raw, idx) =>
      sanitizeGanttItem(raw, idx)
    );
    const baseProjects =
      Array.isArray(payload.projects) && payload.projects.length > 0
        ? (payload.projects as Partial<GanttProject>[]).map((p, idx) =>
            sanitizeProject(p, idx)
          )
        : undefined;

    const customId =
      typeof payload.id === 'string' &&
      payload.id.trim() &&
      !payload.id.startsWith('template:')
        ? payload.id.trim()
        : `scen-${Date.now()}-imp`;

    const importedScenario = sanitizeScenario({
      id: customId,
      name: importedName,
      projects: baseProjects,
      items: cleanItems,
      updatedAt: new Date().toISOString(),
    });

    return { primaryScenario: importedScenario };
  }

  throw new Error(
    'Formato JSON no compatible. El archivo debe contener una lista de tareas, proyectos o un escenario de GanttFlow.'
  );
}

/**
 * Parses and normalizes CSV/TSV text into a Gantt scenario.
 * Supports standard GanttFlow CSV export format, European semicolon CSVs,
 * tab-delimited files, MS Project exports, and generic task spreadsheets.
 */
export function parseCSVToGanttData(csvText: string, fileName?: string): GanttImportResult {
  const cleanText = csvText.replace(/^\uFEFF/, '').trim();
  const lines = cleanText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length <= 1) {
    throw new Error('El archivo CSV está vacío o solo contiene encabezados.');
  }

  // Detect delimiter (, or ; or \t)
  function detectDelimiter(headerLine: string): string {
    let inQuotes = false;
    let commas = 0;
    let semicolons = 0;
    let tabs = 0;
    for (let i = 0; i < headerLine.length; i++) {
      const ch = headerLine[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (!inQuotes) {
        if (ch === ',') commas++;
        else if (ch === ';') semicolons++;
        else if (ch === '\t') tabs++;
      }
    }
    if (tabs > commas && tabs > semicolons) return '\t';
    if (semicolons > commas) return ';';
    return ',';
  }

  const delimiter = detectDelimiter(lines[0]);

  function parseCSVLine(line: string): string[] {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === delimiter && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    result.push(current.trim());
    return result;
  }

  const rawHeaders = parseCSVLine(lines[0]).map((h) => h.toLowerCase());

  const wbsIdx = rawHeaders.findIndex(
    (h) => h.includes('wbs') || h.includes('edt') || h.includes('código') || h.includes('codigo')
  );
  const idIdx = rawHeaders.findIndex(
    (h) =>
      h === 'id' ||
      h.startsWith('id ') ||
      h.endsWith(' id') ||
      h.includes('task_id') ||
      h.includes('task id') ||
      h.includes('identificador')
  );
  const nameIdx = rawHeaders.findIndex(
    (h) =>
      h.includes('nom') ||
      h.includes('name') ||
      h.includes('tarea') ||
      h.includes('task') ||
      h.includes('actividad') ||
      h.includes('concepto')
  );
  const projIdx = rawHeaders.findIndex(
    (h) =>
      h.includes('proy') ||
      h.includes('proj') ||
      h.includes('fase') ||
      h.includes('etapa') ||
      h.includes('grupo')
  );
  const typeIdx = rawHeaders.findIndex((h) => h.includes('tip') || h.includes('type'));
  const startIdx = rawHeaders.findIndex(
    (h) =>
      h.includes('ini') ||
      h.includes('start') ||
      h.includes('comienz') ||
      h.includes('begin') ||
      h.includes('desde')
  );
  const endIdx = rawHeaders.findIndex(
    (h) =>
      h.includes('fin') ||
      h.includes('end') ||
      h.includes('termin') ||
      h.includes('venc') ||
      h.includes('hasta')
  );
  const durIdx = rawHeaders.findIndex(
    (h) => h.includes('dur') || h.includes('dias') || h.includes('days')
  );
  const slackIdx = rawHeaders.findIndex(
    (h) => h.includes('slack') || h.includes('holgura') || h.includes('buffer')
  );
  const depIdx = rawHeaders.findIndex(
    (h) => h.includes('dep') || h.includes('pred') || h.includes('ant')
  );
  const progIdx = rawHeaders.findIndex(
    (h) => h.includes('prog') || h.includes('%') || h.includes('complet')
  );
  const assigneeIdx = rawHeaders.findIndex(
    (h) =>
      h.includes('resp') ||
      h.includes('assign') ||
      h.includes('owner') ||
      h.includes('recurso')
  );
  const notesIdx = rawHeaders.findIndex(
    (h) =>
      h.includes('not') ||
      h.includes('desc') ||
      h.includes('coment') ||
      h.includes('observ')
  );

  interface RawCsvRow {
    assignedId: string;
    originalId?: string;
    wbsCode?: string;
    name: string;
    type: 'task' | 'milestone';
    startDate: string;
    endDate?: string;
    duration: number;
    slack: number;
    rawDeps: string[];
    progress: number;
    assignee?: string;
    notes?: string;
    projectId: string;
    rowIndex: number;
  }

  const projectMap = new Map<string, GanttProject>();
  const rawRows: RawCsvRow[] = [];
  const aliasToId = new Map<string, string>();
  const nowStamp = Date.now();
  const scenarioName = fileName
    ? fileName.replace(/\.[^/.]+$/, '').replace(/-gantt$/i, '').trim() || 'CSV Importado'
    : 'CSV Importado';
  const defaultCsvProjectName = fileName ? scenarioName : 'General';

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCSVLine(lines[i]);
    if (cols.length === 0 || cols.every((c) => !c)) continue;

    const projName = (projIdx >= 0 ? cols[projIdx].trim() : '') || defaultCsvProjectName;
    let projId = 'proj-default';
    if (projName) {
      projId = `proj-${projName.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
      if (!projId || projId === 'proj-') {
        projId = `proj-${projectMap.size + 1}`;
      }
      if (!projectMap.has(projId)) {
        projectMap.set(
          projId,
          sanitizeProject({ id: projId, name: projName }, projectMap.size)
        );
      }
    }

    const rawType = (typeIdx >= 0 ? cols[typeIdx] : '').toLowerCase();
    const rawDurStr = durIdx >= 0 && cols[durIdx] ? cols[durIdx].replace(/[^\d.]/g, '') : '';
    const parsedDur = rawDurStr ? Number(rawDurStr) : undefined;
    const isExplicitMilestone = rawType.includes('hito') || rawType.includes('milestone');
    const isMilestone = isExplicitMilestone || parsedDur === 0;

    const originalId = idIdx >= 0 && cols[idIdx] ? cols[idIdx].trim() : undefined;
    const wbsCode = wbsIdx >= 0 && cols[wbsIdx] ? cols[wbsIdx].trim() : undefined;
    const name = (nameIdx >= 0 ? cols[nameIdx].trim() : '') || `Tarea ${i}`;
    const startDate = (startIdx >= 0 ? cols[startIdx].trim() : '') || formatDateISO(new Date());
    const endDate = endIdx >= 0 && cols[endIdx] ? cols[endIdx].trim() : undefined;
    const duration = isMilestone ? 0 : parsedDur !== undefined ? parsedDur : 1;
    const slack = slackIdx >= 0 && cols[slackIdx] ? Number(cols[slackIdx]) || 0 : 0;
    const rawProg = progIdx >= 0 ? cols[progIdx] : '0';
    const progress = Number(rawProg.replace('%', '')) || 0;
    const assignee = assigneeIdx >= 0 && cols[assigneeIdx] ? cols[assigneeIdx].trim() : undefined;
    const notes = notesIdx >= 0 && cols[notesIdx] ? cols[notesIdx].trim() : undefined;

    const rawDeps =
      depIdx >= 0 && cols[depIdx]
        ? cols[depIdx]
            .split(/[,;]/)
            .map((s) => s.trim())
            .filter(Boolean)
        : [];

    const assignedId =
      originalId || `${isMilestone ? 'm' : 't'}-${i}-${nowStamp}`;

    const itemRowIdx = rawRows.length + 1;

    // Register lookup aliases for dependency resolution
    aliasToId.set(assignedId.toLowerCase(), assignedId);
    if (originalId) {
      aliasToId.set(originalId.toLowerCase(), assignedId);
    }
    if (wbsCode) {
      aliasToId.set(wbsCode.toLowerCase(), assignedId);
      aliasToId.set(wbsCode.toLowerCase().replace(/\.$/, ''), assignedId);
    }
    aliasToId.set(String(itemRowIdx), assignedId);
    if (name) {
      aliasToId.set(name.toLowerCase(), assignedId);
    }

    rawRows.push({
      assignedId,
      originalId,
      wbsCode,
      name,
      type: isMilestone ? 'milestone' : 'task',
      startDate,
      endDate,
      duration,
      slack,
      rawDeps,
      progress,
      assignee,
      notes,
      projectId: projId,
      rowIndex: rawRows.length,
    });
  }

  if (rawRows.length === 0) {
    throw new Error('No se encontraron filas de tareas válidas en el CSV.');
  }

  // Second pass: resolve dependencies and dependency types
  const items: GanttItem[] = [];

  for (const row of rawRows) {
    const resolvedDeps: string[] = [];
    const depTypes: Record<string, DependencyType> = {};

    for (const rawDep of row.rawDeps) {
      const depToken = rawDep.trim();
      if (!depToken) continue;

      let depType: DependencyType = 'FS';
      const typeMatch = depToken.match(/\b(FS|SS|FF|SF)\b/i);
      if (typeMatch) {
        depType = typeMatch[1].toUpperCase() as DependencyType;
      }

      const cleanToken = depToken
        .replace(/\s*\((FS|SS|FF|SF)\)/i, '')
        .replace(/\s*(FS|SS|FF|SF)$/i, '')
        .replace(/\+[0-9]+[a-z]?$/i, '')
        .trim()
        .toLowerCase();

      const targetId = aliasToId.get(cleanToken);
      if (targetId && targetId !== row.assignedId && !resolvedDeps.includes(targetId)) {
        resolvedDeps.push(targetId);
        if (depType !== 'FS') {
          depTypes[targetId] = depType;
        }
      }
    }

    const item = sanitizeGanttItem(
      {
        id: row.assignedId,
        name: row.name,
        type: row.type,
        startDate: row.startDate,
        endDate: row.endDate,
        duration: row.duration,
        slack: row.slack,
        dependencies: resolvedDeps,
        dependencyTypes: Object.keys(depTypes).length > 0 ? depTypes : undefined,
        progress: row.progress,
        assignee: row.assignee,
        notes: row.notes,
        projectId: row.projectId,
      },
      row.rowIndex
    );
    items.push(item);
  }

  const importedScenario = sanitizeScenario({
    id: `scen-${nowStamp}-imp`,
    name: scenarioName,
    projects: Array.from(projectMap.values()),
    items,
    updatedAt: new Date().toISOString(),
    isDemo: false,
  });

  return { primaryScenario: importedScenario };
}

export interface MergeGanttWorkspaceResult {
  projects: GanttProject[];
  items: GanttItem[];
  mergedProjectIds: string[];
  addedProjectsCount: number;
  updatedProjectsCount: number;
  addedItemsCount: number;
  updatedItemsCount: number;
}

/**
 * Merges imported Gantt data (projects and tasks from JSON or CSV) into the
 * currently loaded projects and items without deleting existing data.
 */
export const DEVELOPER_COLORS: TaskColor[] = [
  'indigo',
  'violet',
  'emerald',
  'blue',
  'amber',
  'rose',
  'cyan',
];

export function sanitizeDeveloper(raw: unknown, fallbackIdx = 0): Developer | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!name) return null;
  const id =
    typeof obj.id === 'string' && obj.id.trim()
      ? obj.id.trim()
      : `dev-${Date.now()}-${fallbackIdx}`;
  const role = typeof obj.role === 'string' && obj.role.trim() ? obj.role.trim() : undefined;
  const team = typeof obj.team === 'string' && obj.team.trim() ? obj.team.trim() : undefined;
  const email = typeof obj.email === 'string' && obj.email.trim() ? obj.email.trim() : undefined;
  const color =
    typeof obj.color === 'string' && DEVELOPER_COLORS.includes(obj.color as TaskColor)
      ? (obj.color as TaskColor)
      : DEVELOPER_COLORS[fallbackIdx % DEVELOPER_COLORS.length];
  return {
    id,
    name,
    ...(role ? { role } : {}),
    ...(team ? { team } : {}),
    ...(email ? { email } : {}),
    color,
  };
}

export function sanitizeDevelopersList(raw: unknown): Developer[] {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set<string>();
  const result: Developer[] = [];
  raw.forEach((item, idx) => {
    const dev = sanitizeDeveloper(item, idx);
    if (dev && !seenIds.has(dev.id)) {
      seenIds.add(dev.id);
      result.push(dev);
    }
  });
  return result;
}

export interface MergeDevelopersResult {
  developers: Developer[];
  idMap: Map<string, string>;
  addedCount: number;
  updatedCount: number;
}

/**
 * Merges incoming developers into the current catalog by ID or case-insensitive name,
 * returning an idMap so project.developerIds can be remapped cleanly without duplicates or orphans.
 */
export function mergeImportedDevelopers(
  currentDevelopers: readonly Developer[],
  incomingDevelopers: readonly Developer[]
): MergeDevelopersResult {
  const merged = sanitizeDevelopersList([...currentDevelopers]);
  const incoming = sanitizeDevelopersList([...incomingDevelopers]);
  const idMap = new Map<string, string>();
  let addedCount = 0;
  let updatedCount = 0;

  for (const dev of incoming) {
    const normName = dev.name.trim().toLowerCase();
    const byIdIdx = merged.findIndex((d) => d.id === dev.id);
    const byNameIdx =
      byIdIdx !== -1
        ? byIdIdx
        : merged.findIndex((d) => d.name.trim().toLowerCase() === normName);

    if (byNameIdx !== -1) {
      const existing = merged[byNameIdx];
      const nextDev: Developer = {
        ...existing,
        name: dev.name || existing.name,
        role: dev.role ?? existing.role,
        team: dev.team ?? existing.team,
        email: dev.email ?? existing.email,
        color: dev.color ?? existing.color,
      };
      const changed =
        nextDev.name !== existing.name ||
        nextDev.role !== existing.role ||
        nextDev.team !== existing.team ||
        nextDev.email !== existing.email ||
        nextDev.color !== existing.color;
      merged[byNameIdx] = nextDev;
      idMap.set(dev.id, existing.id);
      if (changed) updatedCount += 1;
      continue;
    }

    let finalId = dev.id;
    if (merged.some((d) => d.id === finalId)) {
      finalId = `dev-merged-${Date.now()}-${merged.length + 1}`;
    }
    merged.push({ ...dev, id: finalId });
    idMap.set(dev.id, finalId);
    addedCount += 1;
  }

  return { developers: merged, idMap, addedCount, updatedCount };
}

export function mergeImportedGanttData(
  currentProjects: GanttProject[],
  currentItems: GanttItem[],
  importResult: GanttImportResult | { projects: GanttProject[]; items: GanttItem[] },
  options?: { developerIdMap?: Map<string, string> }
): MergeGanttWorkspaceResult {
  const remapDeveloperIds = (ids?: string[]): string[] | undefined => {
    if (!ids || ids.length === 0) return undefined;
    const mapped = Array.from(
      new Set(
        ids
          .map((id) => options?.developerIdMap?.get(id) ?? id)
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      )
    );
    return mapped.length > 0 ? mapped : undefined;
  };
  const sourceScenarios: Array<{ projects: GanttProject[]; items: GanttItem[] }> =
    'primaryScenario' in importResult
      ? importResult.allScenarios && importResult.allScenarios.length > 0
        ? importResult.allScenarios
        : [importResult.primaryScenario]
      : [importResult];

  const mergedProjects: GanttProject[] = currentProjects.map((p, idx) =>
    sanitizeProject(p, idx)
  );
  const mergedItems: GanttItem[] = currentItems.map((it, idx) =>
    sanitizeGanttItem(it, idx)
  );

  const importTimestamp = new Date().toISOString();
  const mergedProjectIds: string[] = [];
  let addedProjectsCount = 0;
  let updatedProjectsCount = 0;
  let addedItemsCount = 0;
  let updatedItemsCount = 0;

  for (const sc of sourceScenarios) {
    const incomingProjects = Array.isArray(sc.projects) ? sc.projects : [];
    const incomingItems = Array.isArray(sc.items) ? sc.items : [];
    const projectIdMap = new Map<string, string>();

    for (let i = 0; i < incomingProjects.length; i++) {
      const rawProj = incomingProjects[i];
      const cleanProj = sanitizeProject(rawProj, mergedProjects.length + i);
      const normIncomingName = cleanProj.name.trim().toLowerCase();

      // 1. Match existing project ONLY by normalized project name so differently named projects
      //    sharing a generic ID (e.g. "p1" or "proj-1") never overwrite each other
      const byNameIdx = mergedProjects.findIndex(
        (p) => p.name.trim().toLowerCase() === normIncomingName
      );
      if (byNameIdx !== -1) {
        const existing = mergedProjects[byNameIdx];
        const incomingDevIds = remapDeveloperIds(cleanProj.developerIds);
        const mergedDevIds = incomingDevIds
          ? Array.from(new Set([...(existing.developerIds || []), ...incomingDevIds]))
          : existing.developerIds;
        mergedProjects[byNameIdx] = {
          ...existing,
          color: rawProj.color ? cleanProj.color : existing.color,
          ...(mergedDevIds && mergedDevIds.length > 0 ? { developerIds: mergedDevIds } : {}),
        };
        projectIdMap.set(rawProj.id || cleanProj.id, existing.id);
        projectIdMap.set(cleanProj.id, existing.id);
        if (!mergedProjectIds.includes(existing.id)) {
          mergedProjectIds.push(existing.id);
        }
        updatedProjectsCount += 1;
        continue;
      }

      // 2. New project to append: ensure unique ID and mark as non-demo (unless built-in demo)
      let finalProjId = cleanProj.id;
      if (mergedProjects.some((p) => p.id === finalProjId)) {
        finalProjId = `proj-merged-${Date.now()}-${mergedProjects.length + 1}`;
      }
      const remappedNewDevIds = remapDeveloperIds(cleanProj.developerIds);
      const finalProject: GanttProject = {
        ...cleanProj,
        id: finalProjId,
        ...(remappedNewDevIds ? { developerIds: remappedNewDevIds } : {}),
        createdAt: cleanProj.createdAt || importTimestamp,
        isDemo: isDemoProject({ ...cleanProj, id: finalProjId }),
      };
      mergedProjects.push(finalProject);
      projectIdMap.set(rawProj.id || cleanProj.id, finalProjId);
      projectIdMap.set(cleanProj.id, finalProjId);
      if (!mergedProjectIds.includes(finalProjId)) {
        mergedProjectIds.push(finalProjId);
      }
      addedProjectsCount += 1;
    }

    // Ensure there is at least one target project if incomingProjects was empty
    if (mergedProjects.length === 0) {
      const fallbackProj: GanttProject = {
        id: 'proj-imported-1',
        name: 'Proyecto Importado',
        color: 'indigo',
        collapsed: false,
        isDemo: false,
        createdAt: importTimestamp,
      };
      mergedProjects.push(fallbackProj);
      mergedProjectIds.push(fallbackProj.id);
      addedProjectsCount += 1;
    }

    const defaultTargetProjId =
      mergedProjectIds[0] || mergedProjects[mergedProjects.length - 1].id;

    // First pass over incoming items: decide final item ID and whether each item updates an existing one or is appended
    const itemIdMap = new Map<string, string>();
    const usedExistingItemIndices = new Set<number>();
    const stagedIncoming: Array<{
      item: GanttItem;
      existingIdx: number;
    }> = [];

    for (let i = 0; i < incomingItems.length; i++) {
      const rawItem = incomingItems[i];
      const cleanItem = sanitizeGanttItem(rawItem, mergedItems.length + i);
      const resolvedProjId =
        (cleanItem.projectId && projectIdMap.get(cleanItem.projectId)) ||
        (cleanItem.projectId &&
        mergedProjects.some((p) => p.id === cleanItem.projectId)
          ? cleanItem.projectId
          : defaultTargetProjId);

      const normItemName = cleanItem.name.trim().toLowerCase();

      // Match existing item within the same project by normalized task name
      // (ensuring differently named tasks that happen to share generic IDs like "t-1" or "1" never overwrite each other,
      // and ensuring two identically named tasks in the same import batch don't overwrite the same existing slot)
      const existingInSameProjIdx = mergedItems.findIndex(
        (existing, idx) =>
          !usedExistingItemIndices.has(idx) &&
          existing.projectId === resolvedProjId &&
          existing.name.trim().toLowerCase() === normItemName
      );

      if (existingInSameProjIdx !== -1) {
        usedExistingItemIndices.add(existingInSameProjIdx);
        const existing = mergedItems[existingInSameProjIdx];
        itemIdMap.set(rawItem.id || cleanItem.id, existing.id);
        itemIdMap.set(cleanItem.id, existing.id);
        stagedIncoming.push({
          item: {
            ...existing,
            ...cleanItem,
            id: existing.id,
            projectId: resolvedProjId,
            createdAt: existing.createdAt || cleanItem.createdAt,
          },
          existingIdx: existingInSameProjIdx,
        });
      } else {
        // New item in target project: ensure its ID doesn't collide with any item in mergedItems or stagedIncoming
        let finalItemId = cleanItem.id;
        if (
          mergedItems.some((x) => x.id === finalItemId) ||
          stagedIncoming.some((s) => s.item.id === finalItemId)
        ) {
          finalItemId = `${cleanItem.id}-m${mergedItems.length + stagedIncoming.length + 1}`;
        }
        itemIdMap.set(rawItem.id || cleanItem.id, finalItemId);
        itemIdMap.set(cleanItem.id, finalItemId);
        stagedIncoming.push({
          item: {
            ...cleanItem,
            id: finalItemId,
            projectId: resolvedProjId,
            createdAt: cleanItem.createdAt || importTimestamp,
          },
          existingIdx: -1,
        });
      }
    }

    // Second pass: remap dependencies among imported items and commit into mergedItems
    for (const staged of stagedIncoming) {
      const { item, existingIdx } = staged;
      const remappedDeps = (item.dependencies || [])
        .map((depId) => itemIdMap.get(depId) || depId)
        .filter((depId, idx, arr) => depId !== item.id && arr.indexOf(depId) === idx);

      let remappedDepTypes: Record<string, DependencyType> | undefined = undefined;
      if (item.dependencyTypes) {
        remappedDepTypes = {};
        for (const [depKey, depVal] of Object.entries(item.dependencyTypes)) {
          const mappedKey = itemIdMap.get(depKey) || depKey;
          if (mappedKey !== item.id) {
            remappedDepTypes[mappedKey] = depVal;
          }
        }
      }

      const finalizedItem: GanttItem = {
        ...item,
        dependencies: remappedDeps,
        dependencyTypes:
          remappedDepTypes && Object.keys(remappedDepTypes).length > 0
            ? remappedDepTypes
            : undefined,
      };

      if (existingIdx !== -1) {
        mergedItems[existingIdx] = finalizedItem;
        updatedItemsCount += 1;
      } else {
        mergedItems.push(finalizedItem);
        addedItemsCount += 1;
      }
    }
  }

  return {
    projects: mergedProjects,
    items: mergedItems,
    mergedProjectIds,
    addedProjectsCount,
    updatedProjectsCount,
    addedItemsCount,
    updatedItemsCount,
  };
}

/**
 * Resolves all items, projects, and releases directly or transitively related to a given FocusEntity.
 * - If focus is a task/milestone: traverses upstream predecessors and downstream successors recursively,
 *   collecting all connected tasks, their projects, and their releases.
 * - If focus is a project: collects all its tasks, their dependencies, connected projects, and release.
 * - If focus is a release: collects all assigned projects and their tasks.
 */
export function getRelatedFocusEntityIds(
  focus: FocusEntity,
  items: GanttItem[],
  projects: GanttProject[]
): { itemIds: string[]; projectIds: string[]; releaseIds: string[] } {
  const itemMap = new Map<string, GanttItem>();
  for (const it of items) itemMap.set(it.id, it);
  const projectMap = new Map<string, GanttProject>();
  for (const p of projects) projectMap.set(p.id, p);

  // Successor map: depId -> array of itemIds that depend on depId
  const successorMap = new Map<string, string[]>();
  for (const it of items) {
    if (it.dependencies) {
      for (const depId of it.dependencies) {
        if (!successorMap.has(depId)) successorMap.set(depId, []);
        successorMap.get(depId)!.push(it.id);
      }
    }
  }

  const relatedItemIds = new Set<string>();
  const relatedProjectIds = new Set<string>();
  const relatedReleaseIds = new Set<string>();

  if (focus.type === 'task') {
    const queue = [focus.id];
    relatedItemIds.add(focus.id);

    while (queue.length > 0) {
      const currentId = queue.shift()!;
      const it = itemMap.get(currentId);
      if (it) {
        if (it.projectId) {
          relatedProjectIds.add(it.projectId);
          const p = projectMap.get(it.projectId);
          if (p?.releaseId) relatedReleaseIds.add(p.releaseId);
        }

        // Predecessors
        if (it.dependencies) {
          for (const predId of it.dependencies) {
            if (!relatedItemIds.has(predId)) {
              relatedItemIds.add(predId);
              queue.push(predId);
            }
          }
        }
      }

      // Successors
      const succs = successorMap.get(currentId);
      if (succs) {
        for (const succId of succs) {
          if (!relatedItemIds.has(succId)) {
            relatedItemIds.add(succId);
            queue.push(succId);
          }
        }
      }
    }
  } else if (focus.type === 'project') {
    relatedProjectIds.add(focus.id);
    const proj = projectMap.get(focus.id);
    if (proj?.releaseId) relatedReleaseIds.add(proj.releaseId);

    // All items in this project
    const projectItems = items.filter((it) => it.projectId === focus.id);
    for (const it of projectItems) {
      relatedItemIds.add(it.id);
    }

    // Direct dependencies connected to these items (predecessors and successors)
    for (const it of projectItems) {
      if (it.dependencies) {
        for (const predId of it.dependencies) {
          relatedItemIds.add(predId);
          const pred = itemMap.get(predId);
          if (pred?.projectId) {
            relatedProjectIds.add(pred.projectId);
            const p = projectMap.get(pred.projectId);
            if (p?.releaseId) relatedReleaseIds.add(p.releaseId);
          }
        }
      }
      const succs = successorMap.get(it.id);
      if (succs) {
        for (const succId of succs) {
          relatedItemIds.add(succId);
          const succ = itemMap.get(succId);
          if (succ?.projectId) {
            relatedProjectIds.add(succ.projectId);
            const p = projectMap.get(succ.projectId);
            if (p?.releaseId) relatedReleaseIds.add(p.releaseId);
          }
        }
      }
    }
  } else if (focus.type === 'release') {
    relatedReleaseIds.add(focus.id);
    for (const p of projects) {
      if (p.releaseId === focus.id) {
        relatedProjectIds.add(p.id);
      }
    }
    for (const it of items) {
      if (it.projectId && relatedProjectIds.has(it.projectId)) {
        relatedItemIds.add(it.id);
      }
    }
  }

  return {
    itemIds: Array.from(relatedItemIds),
    projectIds: Array.from(relatedProjectIds),
    releaseIds: Array.from(relatedReleaseIds),
  };
}

export interface HistoryFieldDiff {
  field: string;
  before: string;
  after: string;
}

export interface HistoryEntityChange {
  entityType: 'project' | 'task' | 'milestone';
  changeType: 'created' | 'updated' | 'deleted' | 'reordered';
  id: string;
  name: string;
  projectName?: string;
  changes: HistoryFieldDiff[];
}

export function resolveReleaseCodeLabel(
  releaseId?: string,
  releases?: Release[]
): string {
  if (!releaseId) return 'Sin release';
  const catalog = releases && releases.length > 0 ? releases : DEFAULT_PREDEFINED_RELEASES;
  const found = catalog.find((r) => r.id === releaseId);
  if (found) return found.code;
  return releaseId;
}

export function describeProjectStateChanges(
  prevProj: GanttProject | undefined,
  nextProj: GanttProject,
  releases?: Release[]
): HistoryFieldDiff[] {
  if (!prevProj) {
    const initDiffs: HistoryFieldDiff[] = [
      { field: 'Release', before: '—', after: resolveReleaseCodeLabel(nextProj.releaseId, releases) },
      { field: 'Plataforma', before: '—', after: normalizePlatform(nextProj.platform) || 'iOS/Android' },
      { field: 'Alerta', before: '—', after: `Nivel ${nextProj.alertLevel ?? 0}` },
      { field: 'Color', before: '—', after: nextProj.color || 'indigo' },
    ];
    if (nextProj.locked) {
      initDiffs.push({ field: 'Bloqueo', before: '—', after: 'Bloqueado' });
    }
    return initDiffs;
  }
  const diffs: HistoryFieldDiff[] = [];
  if ((prevProj.name || '') !== (nextProj.name || '')) {
    diffs.push({
      field: 'Nombre',
      before: prevProj.name || '—',
      after: nextProj.name || '—',
    });
  }
  if ((prevProj.releaseId || '') !== (nextProj.releaseId || '')) {
    diffs.push({
      field: 'Release',
      before: resolveReleaseCodeLabel(prevProj.releaseId, releases),
      after: resolveReleaseCodeLabel(nextProj.releaseId, releases),
    });
  }
  const prevPlatRaw = prevProj.platform;
  const nextPlatRaw = nextProj.platform;
  const prevPlat = normalizePlatform(prevPlatRaw) || 'iOS/Android';
  const nextPlat = normalizePlatform(nextPlatRaw) || 'iOS/Android';
  if (prevPlat !== nextPlat) {
    diffs.push({
      field: 'Plataforma',
      before: prevPlat,
      after: nextPlat,
    });
  } else if (!prevPlatRaw && nextPlatRaw) {
    diffs.push({
      field: 'Plataforma',
      before: 'Sin definir',
      after: nextPlat,
    });
  }
  const prevAlert = prevProj.alertLevel ?? 0;
  const nextAlert = nextProj.alertLevel ?? 0;
  if (prevAlert !== nextAlert) {
    diffs.push({
      field: 'Alerta',
      before: `Nivel ${prevAlert}`,
      after: `Nivel ${nextAlert}`,
    });
  }
  const prevColor = prevProj.color || 'indigo';
  const nextColor = nextProj.color || 'indigo';
  if (prevColor !== nextColor) {
    diffs.push({
      field: 'Color',
      before: prevColor,
      after: nextColor,
    });
  }
  const prevDesc = (prevProj.description || '').trim();
  const nextDesc = (nextProj.description || '').trim();
  if (prevDesc !== nextDesc) {
    diffs.push({
      field: 'Descripción',
      before: prevDesc || 'Vacía',
      after: nextDesc || 'Vacía',
    });
  }
  const prevMerged = prevProj.mergedFromProjects || [];
  const nextMerged = nextProj.mergedFromProjects || [];
  if (prevMerged.join('\0') !== nextMerged.join('\0')) {
    diffs.push({
      field: 'Fusión',
      before: prevMerged.length > 0 ? prevMerged.join(', ') : '—',
      after: nextMerged.length > 0 ? nextMerged.join(', ') : '—',
    });
  }
  if (Boolean(prevProj.collapsed) !== Boolean(nextProj.collapsed)) {
    diffs.push({
      field: 'Vista',
      before: prevProj.collapsed ? 'Colapsado' : 'Expandido',
      after: nextProj.collapsed ? 'Colapsado' : 'Expandido',
    });
  }
  if (Boolean(prevProj.locked) !== Boolean(nextProj.locked)) {
    diffs.push({
      field: 'Bloqueo',
      before: prevProj.locked ? 'Bloqueado' : 'Desbloqueado',
      after: nextProj.locked ? 'Bloqueado' : 'Desbloqueado',
    });
  }
  const prevTagsLabel = formatTagsForExport(prevProj.tags);
  const nextTagsLabel = formatTagsForExport(nextProj.tags);
  if (prevTagsLabel !== nextTagsLabel) {
    diffs.push({
      field: 'Etiquetas',
      before: prevTagsLabel,
      after: nextTagsLabel,
    });
  }
  const prevCommentsCount = prevProj.statusComments?.length ?? 0;
  const nextCommentsCount = nextProj.statusComments?.length ?? 0;
  const prevLatestId = prevProj.statusComments?.[0]?.id;
  const nextLatest = nextProj.statusComments?.[0];
  if (prevCommentsCount !== nextCommentsCount || prevLatestId !== nextLatest?.id) {
    diffs.push({
      field: 'Seguimiento',
      before: `${prevCommentsCount} ${prevCommentsCount === 1 ? 'comentario' : 'comentarios'}`,
      after:
        nextCommentsCount > prevCommentsCount && nextLatest
          ? `+1: "${nextLatest.text.slice(0, 60)}${nextLatest.text.length > 60 ? '…' : ''}"`
          : `${nextCommentsCount} ${nextCommentsCount === 1 ? 'comentario' : 'comentarios'}`,
    });
  }
  return diffs;
}

function formatItemDependenciesLabel(
  item: GanttItem,
  allItems: GanttItem[]
): string {
  if (!Array.isArray(item.dependencies) || item.dependencies.length === 0) {
    return 'Ninguna';
  }
  return item.dependencies
    .map((depId) => {
      const pred = allItems.find((x) => x.id === depId);
      const depType = item.dependencyTypes?.[depId] || 'FS';
      return `${pred?.name || depId} (${depType})`;
    })
    .join(', ');
}

export function describeItemStateChanges(
  prevItem: GanttItem | undefined,
  nextItem: GanttItem,
  projects?: GanttProject[],
  allItems?: GanttItem[],
  releases?: Release[]
): HistoryFieldDiff[] {
  const resolveProjName = (pid?: string) =>
    projects?.find((p) => p.id === pid)?.name || projects?.[0]?.name || 'General';

  if (!prevItem) {
    const diffs: HistoryFieldDiff[] = [
      {
        field: 'Proyecto',
        before: '—',
        after: resolveProjName(nextItem.projectId),
      },
      {
        field: nextItem.type === 'milestone' ? 'Fecha' : 'Fechas',
        before: '—',
        after:
          nextItem.type === 'milestone'
            ? nextItem.startDate
            : `${nextItem.startDate} → ${nextItem.endDate} (${nextItem.duration}d)`,
      },
    ];
    if (nextItem.platform) {
      diffs.push({ field: 'Plataforma', before: '—', after: nextItem.platform });
    }
    if (nextItem.releaseId) {
      diffs.push({
        field: 'Release',
        before: '—',
        after: resolveReleaseCodeLabel(nextItem.releaseId, releases),
      });
    }
    if (nextItem.assignee) {
      diffs.push({ field: 'Equipo', before: '—', after: nextItem.assignee });
    }
    return diffs;
  }

  const diffs: HistoryFieldDiff[] = [];
  if (prevItem.name !== nextItem.name) {
    diffs.push({ field: 'Nombre', before: prevItem.name, after: nextItem.name });
  }
  if ((prevItem.projectId || '') !== (nextItem.projectId || '')) {
    diffs.push({
      field: 'Proyecto',
      before: resolveProjName(prevItem.projectId),
      after: resolveProjName(nextItem.projectId),
    });
  }
  if (prevItem.startDate !== nextItem.startDate) {
    diffs.push({
      field: nextItem.type === 'milestone' ? 'Fecha' : 'Inicio',
      before: prevItem.startDate,
      after: nextItem.startDate,
    });
  }
  if (nextItem.type !== 'milestone' && prevItem.endDate !== nextItem.endDate) {
    diffs.push({
      field: 'Fin',
      before: prevItem.endDate,
      after: nextItem.endDate,
    });
  }
  if (nextItem.type !== 'milestone' && prevItem.duration !== nextItem.duration) {
    diffs.push({
      field: 'Duración',
      before: `${prevItem.duration}d`,
      after: `${nextItem.duration}d`,
    });
  }
  if ((prevItem.progress || 0) !== (nextItem.progress || 0)) {
    diffs.push({
      field: 'Progreso',
      before: `${prevItem.progress || 0}%`,
      after: `${nextItem.progress || 0}%`,
    });
  }
  if ((prevItem.assignee || '') !== (nextItem.assignee || '')) {
    diffs.push({
      field: 'Equipo',
      before: prevItem.assignee || 'Sin asignar',
      after: nextItem.assignee || 'Sin asignar',
    });
  }
  if ((prevItem.platform || '') !== (nextItem.platform || '')) {
    diffs.push({
      field: 'Plataforma',
      before: prevItem.platform || 'Heredada',
      after: nextItem.platform || 'Heredada',
    });
  }
  if ((prevItem.releaseId || '') !== (nextItem.releaseId || '')) {
    diffs.push({
      field: 'Release',
      before: prevItem.releaseId ? resolveReleaseCodeLabel(prevItem.releaseId, releases) : 'Heredada',
      after: nextItem.releaseId ? resolveReleaseCodeLabel(nextItem.releaseId, releases) : 'Heredada',
    });
  }
  if ((prevItem.color || 'indigo') !== (nextItem.color || 'indigo')) {
    diffs.push({
      field: 'Color',
      before: prevItem.color || 'indigo',
      after: nextItem.color || 'indigo',
    });
  }
  if ((prevItem.slack || 0) !== (nextItem.slack || 0)) {
    diffs.push({
      field: 'Holgura',
      before: `${prevItem.slack || 0}d`,
      after: `${nextItem.slack || 0}d`,
    });
  }
  if (Boolean(prevItem.hidden) !== Boolean(nextItem.hidden)) {
    diffs.push({
      field: 'Visibilidad',
      before: prevItem.hidden ? 'Oculta' : 'Visible',
      after: nextItem.hidden ? 'Oculta' : 'Visible',
    });
  }
  if (Boolean(prevItem.isExternal) !== Boolean(nextItem.isExternal)) {
    diffs.push({
      field: 'Externo',
      before: prevItem.isExternal ? 'Sí' : 'No',
      after: nextItem.isExternal ? 'Sí' : 'No',
    });
  }
  const itemsLookup = allItems || [prevItem, nextItem];
  const prevDepsLabel = formatItemDependenciesLabel(prevItem, itemsLookup);
  const nextDepsLabel = formatItemDependenciesLabel(nextItem, itemsLookup);
  if (prevDepsLabel !== nextDepsLabel) {
    diffs.push({
      field: 'Dependencias',
      before: prevDepsLabel,
      after: nextDepsLabel,
    });
  }
  const prevNotes = (prevItem.notes || '').trim();
  const nextNotes = (nextItem.notes || '').trim();
  if (prevNotes !== nextNotes) {
    diffs.push({
      field: 'Notas',
      before: prevNotes || 'Vacías',
      after: nextNotes || 'Vacías',
    });
  }
  const prevTagsLabel = formatTagsForExport(prevItem.tags);
  const nextTagsLabel = formatTagsForExport(nextItem.tags);
  if (prevTagsLabel !== nextTagsLabel) {
    diffs.push({
      field: 'Etiquetas',
      before: prevTagsLabel,
      after: nextTagsLabel,
    });
  }
  const prevCommentsCount = prevItem.statusComments?.length ?? 0;
  const nextCommentsCount = nextItem.statusComments?.length ?? 0;
  const prevLatestId = prevItem.statusComments?.[0]?.id;
  const nextLatest = nextItem.statusComments?.[0];
  if (prevCommentsCount !== nextCommentsCount || prevLatestId !== nextLatest?.id) {
    diffs.push({
      field: 'Seguimiento',
      before: `${prevCommentsCount} ${prevCommentsCount === 1 ? 'comentario' : 'comentarios'}`,
      after:
        nextCommentsCount > prevCommentsCount && nextLatest
          ? `+1: "${nextLatest.text.slice(0, 60)}${nextLatest.text.length > 60 ? '…' : ''}"`
          : `${nextCommentsCount} ${nextCommentsCount === 1 ? 'comentario' : 'comentarios'}`,
    });
  }
  return diffs;
}

export function formatFieldDiffsInline(changes: HistoryFieldDiff[]): string {
  if (!changes || changes.length === 0) return '';
  return changes.map((c) => `${c.field}: ${c.before} → ${c.after}`).join(' · ');
}

export function computeHistoryEntryDiff(
  prevSnapshot: { items: GanttItem[]; projects: GanttProject[] } | undefined,
  currentSnapshot: { items: GanttItem[]; projects: GanttProject[] },
  releases?: Release[],
  entryMeta?: { actionType?: string; description?: string }
): HistoryEntityChange[] {
  if (!prevSnapshot) return [];

  const result: HistoryEntityChange[] = [];
  const prevProjMap = new Map(prevSnapshot.projects.map((p) => [p.id, p]));
  const currProjMap = new Map(currentSnapshot.projects.map((p) => [p.id, p]));

  // 1. Created or updated projects
  for (const currP of currentSnapshot.projects) {
    const prevP = prevProjMap.get(currP.id);
    if (!prevP) {
      result.push({
        entityType: 'project',
        changeType: 'created',
        id: currP.id,
        name: currP.name,
        changes: describeProjectStateChanges(undefined, currP, releases),
      });
    } else {
      const pDiffs = describeProjectStateChanges(prevP, currP, releases);
      if (pDiffs.length > 0) {
        result.push({
          entityType: 'project',
          changeType: 'updated',
          id: currP.id,
          name: currP.name,
          changes: pDiffs,
        });
      }
    }
  }

  // 2. Deleted or merged projects
  for (const prevP of prevSnapshot.projects) {
    if (!currProjMap.has(prevP.id)) {
      const mergedInto = currentSnapshot.projects.find((currP) => {
        const prevMergedSet = new Set(prevProjMap.get(currP.id)?.mergedFromProjects || []);
        return (currP.mergedFromProjects || []).some(
          (name) => name === prevP.name && !prevMergedSet.has(name)
        );
      });
      result.push({
        entityType: 'project',
        changeType: 'deleted',
        id: prevP.id,
        name: prevP.name,
        changes: [
          mergedInto
            ? {
                field: 'Estado',
                before: 'Activo',
                after: `Fusionado en «${mergedInto.name}»`,
              }
            : { field: 'Estado', before: 'Activo', after: 'Eliminado' },
        ],
      });
    }
  }

  // 3. Reordered projects (when set of project IDs is identical)
  if (
    prevSnapshot.projects.length === currentSnapshot.projects.length &&
    prevSnapshot.projects.every((p) => currProjMap.has(p.id))
  ) {
    const prevIds = prevSnapshot.projects.map((p) => p.id);
    const currIds = currentSnapshot.projects.map((p) => p.id);
    if (prevIds.join(',') !== currIds.join(',')) {
      for (let i = 0; i < currentSnapshot.projects.length; i++) {
        const p = currentSnapshot.projects[i];
        const prevIdx = prevIds.indexOf(p.id);
        if (prevIdx !== i) {
          result.push({
            entityType: 'project',
            changeType: 'reordered',
            id: p.id,
            name: p.name,
            changes: [
              {
                field: 'Posición',
                before: `#${prevIdx + 1}`,
                after: `#${i + 1}`,
              },
            ],
          });
        }
      }
    }
  }

  const prevItemMap = new Map(prevSnapshot.items.map((it) => [it.id, it]));
  const currItemMap = new Map(currentSnapshot.items.map((it) => [it.id, it]));
  const combinedItems = [...prevSnapshot.items, ...currentSnapshot.items];
  const combinedProjects = [...currentSnapshot.projects, ...prevSnapshot.projects];
  const resolveProjName = (pid?: string) =>
    combinedProjects.find((p) => p.id === pid)?.name ||
    currentSnapshot.projects[0]?.name ||
    'General';

  // 4. Created or updated items
  for (const currIt of currentSnapshot.items) {
    const prevIt = prevItemMap.get(currIt.id);
    const eType = currIt.type === 'milestone' ? 'milestone' : 'task';
    if (!prevIt) {
      result.push({
        entityType: eType,
        changeType: 'created',
        id: currIt.id,
        name: currIt.name,
        projectName: resolveProjName(currIt.projectId),
        changes: describeItemStateChanges(
          undefined,
          currIt,
          combinedProjects,
          combinedItems,
          releases
        ),
      });
    } else {
      const iDiffs = describeItemStateChanges(
        prevIt,
        currIt,
        combinedProjects,
        combinedItems,
        releases
      );
      if (iDiffs.length > 0) {
        result.push({
          entityType: eType,
          changeType: 'updated',
          id: currIt.id,
          name: currIt.name,
          projectName: resolveProjName(currIt.projectId),
          changes: iDiffs,
        });
      }
    }
  }

  // 5. Deleted items
  for (const prevIt of prevSnapshot.items) {
    if (!currItemMap.has(prevIt.id)) {
      const eType = prevIt.type === 'milestone' ? 'milestone' : 'task';
      result.push({
        entityType: eType,
        changeType: 'deleted',
        id: prevIt.id,
        name: prevIt.name,
        projectName: resolveProjName(prevIt.projectId),
        changes: [
          {
            field: 'Estado',
            before:
              prevIt.type === 'milestone'
                ? prevIt.startDate
                : `${prevIt.startDate} → ${prevIt.endDate} (${prevIt.duration}d)`,
            after: 'Eliminado',
          },
        ],
      });
    }
  }

  // 6. Reordered items (if no other item changes were detected and order changed)
  if (
    result.length === 0 &&
    prevSnapshot.items.length === currentSnapshot.items.length &&
    prevSnapshot.items.every((it) => currItemMap.has(it.id))
  ) {
    const prevIds = prevSnapshot.items.map((it) => it.id);
    const currIds = currentSnapshot.items.map((it) => it.id);
    if (prevIds.join(',') !== currIds.join(',')) {
      for (let i = 0; i < currentSnapshot.items.length; i++) {
        const it = currentSnapshot.items[i];
        const prevIdx = prevIds.indexOf(it.id);
        if (prevIdx !== i) {
          result.push({
            entityType: it.type === 'milestone' ? 'milestone' : 'task',
            changeType: 'reordered',
            id: it.id,
            name: it.name,
            projectName: resolveProjName(it.projectId),
            changes: [
              {
                field: 'Posición',
                before: `#${prevIdx + 1}`,
                after: `#${i + 1}`,
              },
            ],
          });
        }
      }
    }
  }

  // 7. Fallback for legacy project/item edit entries where snapshots had no field delta
  if (result.length === 0 && entryMeta) {
    const desc = entryMeta.description || '';
    const projMatch = desc.match(/proyecto\s+'([^']+)'/i);
    if (
      projMatch ||
      entryMeta.actionType === 'edit_project' ||
      entryMeta.actionType === 'update_project'
    ) {
      const targetName = projMatch ? projMatch[1] : undefined;
      const targetProj =
        (targetName && currentSnapshot.projects.find((p) => p.name === targetName)) ||
        currentSnapshot.projects[currentSnapshot.projects.length - 1];
      if (targetProj) {
        const relLabel = resolveReleaseCodeLabel(targetProj.releaseId, releases);
        const platLabel = normalizePlatform(targetProj.platform) || 'iOS/Android';
        const colorLabel = targetProj.color || 'indigo';
        result.push({
          entityType: 'project',
          changeType: 'updated',
          id: targetProj.id,
          name: targetProj.name,
          changes: [
            { field: 'Release', before: relLabel, after: relLabel },
            { field: 'Plataforma', before: platLabel, after: platLabel },
            { field: 'Color', before: colorLabel, after: colorLabel },
          ],
        });
      }
    }
  }

  return result;
}

export interface GroupedHistoryTimelineEvent {
  entryId: string;
  entryIndex: number;
  timestamp: string;
  formattedDate: string;
  actionType: PlanHistoryActionType;
  actionLabel: string;
  description: string;
  changeType: HistoryEntityChange['changeType'];
  changes: HistoryFieldDiff[];
}

export interface GroupedEntityHistorySummary {
  id: string;
  entityType: 'project' | 'task' | 'milestone';
  name: string;
  projectId?: string;
  projectName?: string;
  releaseId: string;
  releaseCode: string;
  isExternalMilestone?: boolean;
  isDeleted?: boolean;
  netChanges: HistoryFieldDiff[];
  events: GroupedHistoryTimelineEvent[];
  lastFormattedDate: string;
  lastTimestamp: string;
}

export interface GroupedProjectHistoryNode {
  projectId: string;
  projectName: string;
  releaseId: string;
  releaseCode: string;
  isExternalGroup?: boolean;
  projectChanges: GroupedEntityHistorySummary | null;
  itemChanges: GroupedEntityHistorySummary[];
  totalEventsCount: number;
}

export interface GroupedReleaseHistoryNode {
  releaseId: string;
  releaseCode: string;
  releaseName: string;
  isExternalGroup?: boolean;
  projects: GroupedProjectHistoryNode[];
  totalEventsCount: number;
}

/**
 * Aggregates step-by-step PlanHistoryEntry diffs into a 3-level hierarchy:
 * Release (or External Milestones / Sin Release) -> Project -> Task / Milestone.
 * For each entity, computes both `netChanges` (earliest before -> latest after per field)
 * and `events` (chronological newest-first list of every individual change).
 */
export function groupHistoryChangesByHierarchy(
  history: PlanHistoryEntry[],
  releases?: Release[],
  options?: {
    currentItems?: GanttItem[];
    currentProjects?: GanttProject[];
    allowedEntryIndices?: Set<number>;
  }
): GroupedReleaseHistoryNode[] {
  if (!history || history.length <= 1) return [];

  const latestSnapshot = history[history.length - 1]?.snapshot;
  const currentItems = options?.currentItems ?? latestSnapshot?.items ?? [];
  const currentProjects = options?.currentProjects ?? latestSnapshot?.projects ?? [];
  const allowedEntryIndices = options?.allowedEntryIndices;

  const currentItemMap = new Map(currentItems.map((it) => [it.id, it]));
  const currentProjMap = new Map(currentProjects.map((p) => [p.id, p]));
  const releaseCatalog = releases && releases.length > 0 ? releases : DEFAULT_PREDEFINED_RELEASES;
  const releaseMap = new Map(releaseCatalog.map((r) => [r.id, r]));

  interface Accumulator {
    id: string;
    entityType: 'project' | 'task' | 'milestone';
    name: string;
    projectId?: string;
    projectName?: string;
    releaseId: string;
    releaseCode: string;
    isExternalMilestone: boolean;
    isDeleted: boolean;
    eventsChronological: GroupedHistoryTimelineEvent[];
  }

  const entityAccMap = new Map<string, Accumulator>();

  for (let i = 1; i < history.length; i++) {
    if (allowedEntryIndices && !allowedEntryIndices.has(i)) continue;
    const entry = history[i];
    const prevSnapshot = history[i - 1]?.snapshot;
    if (!prevSnapshot || !entry?.snapshot) continue;

    const entityChanges = computeHistoryEntryDiff(prevSnapshot, entry.snapshot, releases, {
      actionType: entry.actionType,
      description: entry.description,
    });

    const snapProjMap = new Map(entry.snapshot.projects.map((p) => [p.id, p]));
    const prevProjMap = new Map(prevSnapshot.projects.map((p) => [p.id, p]));
    const snapItemMap = new Map(entry.snapshot.items.map((it) => [it.id, it]));
    const prevItemMap = new Map(prevSnapshot.items.map((it) => [it.id, it]));

    for (const ec of entityChanges) {
      const key = `${ec.entityType === 'project' ? 'project' : 'item'}:${ec.id}`;
      let resolvedProjectId: string | undefined;
      let resolvedProjectName: string | undefined;
      let resolvedReleaseId = '__unassigned__';
      let isExternalMilestone = false;
      let isDeleted = false;
      let resolvedName = ec.name;

      if (ec.entityType === 'project') {
        const liveP = currentProjMap.get(ec.id);
        const refP = liveP || snapProjMap.get(ec.id) || prevProjMap.get(ec.id);
        resolvedProjectId = ec.id;
        resolvedProjectName = liveP?.name || refP?.name || ec.name;
        resolvedName = resolvedProjectName;
        resolvedReleaseId =
          refP?.releaseId && releaseMap.has(refP.releaseId)
            ? refP.releaseId
            : refP?.releaseId || '__unassigned__';
        isDeleted = !liveP;
      } else {
        const liveIt = currentItemMap.get(ec.id);
        const refIt = liveIt || snapItemMap.get(ec.id) || prevItemMap.get(ec.id);
        resolvedName = liveIt?.name || refIt?.name || ec.name;
        isDeleted = !liveIt;
        isExternalMilestone =
          (refIt?.type === 'milestone' || ec.entityType === 'milestone') &&
          Boolean(refIt?.isExternal);

        if (isExternalMilestone) {
          resolvedProjectId = EXTERNAL_MILESTONES_GROUP_ID;
          resolvedProjectName = 'Hitos Externos';
          resolvedReleaseId = EXTERNAL_MILESTONES_GROUP_ID;
        } else {
          const pid = refIt?.projectId;
          const refP = pid
            ? currentProjMap.get(pid) || snapProjMap.get(pid) || prevProjMap.get(pid)
            : undefined;
          resolvedProjectId = pid || '__unassigned_project__';
          resolvedProjectName =
            refP?.name || ec.projectName || (pid ? `Proyecto (${pid})` : 'Sin proyecto');
          const rawRelId = refIt?.releaseId || refP?.releaseId;
          resolvedReleaseId = rawRelId || '__unassigned__';
        }
      }

      const resolvedReleaseCode =
        resolvedReleaseId === EXTERNAL_MILESTONES_GROUP_ID
          ? 'HITOS EXTERNOS'
          : resolvedReleaseId === '__unassigned__'
          ? 'SIN RELEASE'
          : resolveReleaseCodeLabel(resolvedReleaseId, releases);

      let acc = entityAccMap.get(key);
      if (!acc) {
        acc = {
          id: ec.id,
          entityType: ec.entityType,
          name: resolvedName,
          projectId: resolvedProjectId,
          projectName: resolvedProjectName,
          releaseId: resolvedReleaseId,
          releaseCode: resolvedReleaseCode,
          isExternalMilestone,
          isDeleted,
          eventsChronological: [],
        };
        entityAccMap.set(key, acc);
      } else {
        acc.name = resolvedName;
        acc.entityType = ec.entityType;
        acc.projectId = resolvedProjectId;
        acc.projectName = resolvedProjectName;
        acc.releaseId = resolvedReleaseId;
        acc.releaseCode = resolvedReleaseCode;
        acc.isExternalMilestone = isExternalMilestone;
        acc.isDeleted = isDeleted;
      }

      acc.eventsChronological.push({
        entryId: entry.id,
        entryIndex: i,
        timestamp: entry.timestamp,
        formattedDate: entry.formattedDate,
        actionType: entry.actionType,
        actionLabel: entry.actionLabel,
        description: entry.description,
        changeType: ec.changeType,
        changes: ec.changes,
      });
    }
  }

  const releaseNodeMap = new Map<string, GroupedReleaseHistoryNode>();

  const getOrCreateReleaseNode = (
    releaseId: string,
    releaseCode: string
  ): GroupedReleaseHistoryNode => {
    let node = releaseNodeMap.get(releaseId);
    if (!node) {
      const rel = releaseMap.get(releaseId);
      const isExt = releaseId === EXTERNAL_MILESTONES_GROUP_ID;
      node = {
        releaseId,
        releaseCode,
        releaseName: isExt
          ? 'Hitos externos independientes'
          : rel?.name || (releaseId === '__unassigned__' ? 'Sin release asignada' : releaseCode),
        isExternalGroup: isExt || undefined,
        projects: [],
        totalEventsCount: 0,
      };
      releaseNodeMap.set(releaseId, node);
    }
    return node;
  };

  for (const acc of entityAccMap.values()) {
    const fieldTracker = new Map<string, { before: string; after: string }>();
    for (const ev of acc.eventsChronological) {
      for (const ch of ev.changes) {
        const existing = fieldTracker.get(ch.field);
        if (!existing) {
          fieldTracker.set(ch.field, { before: ch.before, after: ch.after });
        } else {
          existing.after = ch.after;
        }
      }
    }
    const netChanges: HistoryFieldDiff[] = [];
    for (const [field, { before, after }] of fieldTracker.entries()) {
      if (before !== after) {
        netChanges.push({ field, before, after });
      }
    }

    const eventsNewestFirst = [...acc.eventsChronological].reverse();
    const latestEv = eventsNewestFirst[0];

    const summary: GroupedEntityHistorySummary = {
      id: acc.id,
      entityType: acc.entityType,
      name: acc.name,
      projectId: acc.projectId,
      projectName: acc.projectName,
      releaseId: acc.releaseId,
      releaseCode: acc.releaseCode,
      isExternalMilestone: acc.isExternalMilestone || undefined,
      isDeleted: acc.isDeleted || undefined,
      netChanges,
      events: eventsNewestFirst,
      lastFormattedDate: latestEv?.formattedDate || '',
      lastTimestamp: latestEv?.timestamp || '',
    };

    const relNode = getOrCreateReleaseNode(acc.releaseId, acc.releaseCode);
    const pid = acc.projectId || '__unassigned_project__';
    let projNode = relNode.projects.find((p) => p.projectId === pid);
    if (!projNode) {
      projNode = {
        projectId: pid,
        projectName: acc.projectName || 'Sin proyecto',
        releaseId: acc.releaseId,
        releaseCode: acc.releaseCode,
        isExternalGroup: pid === EXTERNAL_MILESTONES_GROUP_ID || undefined,
        projectChanges: null,
        itemChanges: [],
        totalEventsCount: 0,
      };
      relNode.projects.push(projNode);
    }

    if (acc.entityType === 'project') {
      projNode.projectChanges = summary;
    } else {
      projNode.itemChanges.push(summary);
    }
    projNode.totalEventsCount += summary.events.length;
    relNode.totalEventsCount += summary.events.length;
  }

  const relOrderMap = new Map<string, number>();
  releaseCatalog.forEach((r, idx) => relOrderMap.set(r.id, idx));

  const sortedReleases = Array.from(releaseNodeMap.values()).sort((a, b) => {
    if (a.isExternalGroup && !b.isExternalGroup) return -1;
    if (!a.isExternalGroup && b.isExternalGroup) return 1;
    if (a.releaseId === '__unassigned__' && b.releaseId !== '__unassigned__') return 1;
    if (b.releaseId === '__unassigned__' && a.releaseId !== '__unassigned__') return -1;
    const idxA = relOrderMap.has(a.releaseId) ? relOrderMap.get(a.releaseId)! : 9999;
    const idxB = relOrderMap.has(b.releaseId) ? relOrderMap.get(b.releaseId)! : 9999;
    if (idxA !== idxB) return idxA - idxB;
    return a.releaseCode.localeCompare(b.releaseCode, 'es');
  });

  for (const rNode of sortedReleases) {
    for (const pNode of rNode.projects) {
      pNode.itemChanges.sort((a, b) => b.lastTimestamp.localeCompare(a.lastTimestamp));
    }
    rNode.projects.sort((a, b) => b.totalEventsCount - a.totalEventsCount);
  }

  return sortedReleases;
}

/**
 * Toggles a commit ID inside the compared commits list, enforcing a strict maximum
 * (default 2) so at most two commits can be compared simultaneously.
 */
export function toggleComparedCommitId(
  currentIds: string[],
  commitId: string,
  maxSelected = 2
): string[] {
  if (currentIds.includes(commitId)) {
    return currentIds.filter((id) => id !== commitId);
  }
  if (currentIds.length >= maxSelected) {
    return currentIds;
  }
  return [...currentIds, commitId];
}

/**
 * Computes the diff between two selected commits, automatically ordering them
 * chronologically (older commit as base -> newer commit as target).
 */
export function compareTwoCommits(
  commits: PlanCommit[],
  comparedIds: string[],
  releases?: Release[]
): {
  baseCommit: PlanCommit;
  targetCommit: PlanCommit;
  changes: HistoryEntityChange[];
} | null {
  if (!comparedIds || comparedIds.length !== 2) return null;
  const idxA = commits.findIndex((c) => c.id === comparedIds[0]);
  const idxB = commits.findIndex((c) => c.id === comparedIds[1]);
  if (idxA === -1 || idxB === -1 || idxA === idxB) return null;

  const commitA = commits[idxA];
  const commitB = commits[idxB];

  // Order chronologically: older commit is base, newer commit is target.
  // If timestamps are equal, commits[] is newest-first so higher index is older.
  const isAOlder =
    commitA.timestamp !== commitB.timestamp
      ? commitA.timestamp < commitB.timestamp
      : idxA > idxB;

  const baseCommit = isAOlder ? commitA : commitB;
  const targetCommit = isAOlder ? commitB : commitA;

  const changes = computeHistoryEntryDiff(
    baseCommit.snapshot,
    targetCommit.snapshot,
    releases
  );

  return { baseCommit, targetCommit, changes };
}

export interface RevertHistoryEntryResult {
  items: GanttItem[];
  projects: GanttProject[];
  releases?: Release[];
  reportsLayout?: import('../types/gantt').ReportsLayoutSnapshot;
  dismissedDuplicateKeys?: string[];
  revertedCount: number;
}

const ITEM_REVERTABLE_KEYS: (keyof GanttItem)[] = [
  'name',
  'type',
  'projectId',
  'startDate',
  'endDate',
  'duration',
  'slack',
  'dependencies',
  'dependencyTypes',
  'progress',
  'color',
  'customColor',
  'assignee',
  'notes',
  'hidden',
  'isExternal',
  'platform',
  'releaseId',
  'alertLevel',
  'taskIndex',
  'url',
  'tags',
  'statusComments',
];

const PROJECT_REVERTABLE_KEYS: (keyof GanttProject)[] = [
  'name',
  'color',
  'description',
  'releaseId',
  'collapsed',
  'platform',
  'projectIndex',
  'alertLevel',
  'locked',
  'url',
  'tags',
  'statusComments',
];

function jsonEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/**
 * Selectively reverts ONLY the changes introduced by a specific history entry
 * (diff between prevSnapshot and entrySnapshot) onto the current workspace state,
 * preserving all other subsequent edits.
 */
export function revertHistoryEntry(params: {
  prevSnapshot: PlanHistoryEntry['snapshot'];
  entrySnapshot: PlanHistoryEntry['snapshot'];
  currentItems: GanttItem[];
  currentProjects: GanttProject[];
  currentReleases?: Release[];
  currentDismissedDuplicateKeys?: string[];
  actionType?: PlanHistoryEntry['actionType'];
}): RevertHistoryEntryResult {
  const {
    prevSnapshot,
    entrySnapshot,
    currentItems,
    currentProjects,
    currentReleases,
    currentDismissedDuplicateKeys,
    actionType,
  } = params;

  let revertedCount = 0;

  // 1. Revert project changes
  const prevProjMap = new Map((prevSnapshot.projects || []).map((p) => [p.id, p]));
  const entryProjMap = new Map((entrySnapshot.projects || []).map((p) => [p.id, p]));
  let nextProjects = currentProjects.map((p) => ({ ...p }));

  // Projects created in this entry -> remove from current
  for (const [id] of entryProjMap) {
    if (!prevProjMap.has(id)) {
      const beforeLen = nextProjects.length;
      nextProjects = nextProjects.filter((p) => p.id !== id);
      if (nextProjects.length !== beforeLen) revertedCount += 1;
    }
  }

  // Projects deleted in this entry -> restore into current if missing
  for (const [id, prevProj] of prevProjMap) {
    if (!entryProjMap.has(id) && !nextProjects.some((p) => p.id === id)) {
      const prevIdx = (prevSnapshot.projects || []).findIndex((p) => p.id === id);
      const restored = { ...prevProj };
      if (prevIdx >= 0 && prevIdx <= nextProjects.length) {
        nextProjects.splice(prevIdx, 0, restored);
      } else {
        nextProjects.push(restored);
      }
      revertedCount += 1;
    }
  }

  // Projects modified in this entry -> revert only changed fields
  nextProjects = nextProjects.map((currProj) => {
    const prevProj = prevProjMap.get(currProj.id);
    const entryProj = entryProjMap.get(currProj.id);
    if (!prevProj || !entryProj) return currProj;

    let mutated = false;
    const patched: GanttProject = { ...currProj };
    for (const key of PROJECT_REVERTABLE_KEYS) {
      if (!jsonEqual(prevProj[key], entryProj[key])) {
        if (!jsonEqual(patched[key], prevProj[key])) {
          (patched as unknown as Record<string, unknown>)[key] =
            prevProj[key] !== undefined ? JSON.parse(JSON.stringify(prevProj[key])) : undefined;
          mutated = true;
        }
      }
    }
    if (mutated) revertedCount += 1;
    return patched;
  });

  // Project reorder revert
  if (actionType === 'reorder_project') {
    const prevOrder = (prevSnapshot.projects || []).map((p) => p.id);
    const rank = new Map(prevOrder.map((id, i) => [id, i]));
    const beforeIds = nextProjects.map((p) => p.id).join(',');
    nextProjects = [...nextProjects].sort((a, b) => {
      const ra = rank.has(a.id) ? rank.get(a.id)! : Number.MAX_SAFE_INTEGER;
      const rb = rank.has(b.id) ? rank.get(b.id)! : Number.MAX_SAFE_INTEGER;
      return ra - rb;
    });
    if (nextProjects.map((p) => p.id).join(',') !== beforeIds) {
      revertedCount += 1;
    }
  }

  // 2. Revert item (task/milestone) changes
  const prevItemMap = new Map((prevSnapshot.items || []).map((it) => [it.id, it]));
  const entryItemMap = new Map((entrySnapshot.items || []).map((it) => [it.id, it]));
  let nextItems = currentItems.map((it) => sanitizeGanttItem(it));

  // Items created in this entry -> remove from current
  for (const [id] of entryItemMap) {
    if (!prevItemMap.has(id)) {
      const beforeLen = nextItems.length;
      nextItems = nextItems.filter((it) => it.id !== id);
      if (nextItems.length !== beforeLen) revertedCount += 1;
    }
  }

  // Items deleted in this entry -> restore into current if missing
  for (const [id, prevItem] of prevItemMap) {
    if (!entryItemMap.has(id) && !nextItems.some((it) => it.id === id)) {
      const prevIdx = (prevSnapshot.items || []).findIndex((it) => it.id === id);
      const restored = sanitizeGanttItem(prevItem);
      if (prevIdx >= 0 && prevIdx <= nextItems.length) {
        nextItems.splice(prevIdx, 0, restored);
      } else {
        nextItems.push(restored);
      }
      revertedCount += 1;
    }
  }

  // Items modified in this entry -> revert only changed fields
  nextItems = nextItems.map((currItem) => {
    const prevItem = prevItemMap.get(currItem.id);
    const entryItem = entryItemMap.get(currItem.id);
    if (!prevItem || !entryItem) return currItem;

    let mutated = false;
    const patched: GanttItem = { ...currItem };
    for (const key of ITEM_REVERTABLE_KEYS) {
      if (!jsonEqual(prevItem[key], entryItem[key])) {
        if (!jsonEqual(patched[key], prevItem[key])) {
          (patched as unknown as Record<string, unknown>)[key] =
            prevItem[key] !== undefined ? JSON.parse(JSON.stringify(prevItem[key])) : undefined;
          mutated = true;
        }
      }
    }
    if (mutated) {
      revertedCount += 1;
      return sanitizeGanttItem(patched);
    }
    return currItem;
  });

  // Item reorder revert
  if (actionType === 'reorder_item') {
    const prevOrder = (prevSnapshot.items || []).map((it) => it.id);
    const rank = new Map(prevOrder.map((id, i) => [id, i]));
    const beforeIds = nextItems.map((it) => it.id).join(',');
    nextItems = [...nextItems].sort((a, b) => {
      const ra = rank.has(a.id) ? rank.get(a.id)! : Number.MAX_SAFE_INTEGER;
      const rb = rank.has(b.id) ? rank.get(b.id)! : Number.MAX_SAFE_INTEGER;
      return ra - rb;
    });
    if (nextItems.map((it) => it.id).join(',') !== beforeIds) {
      revertedCount += 1;
    }
  }

  // 3. Revert release changes if applicable
  let nextReleases: Release[] | undefined;
  if (
    actionType === 'edit_release' &&
    Array.isArray(prevSnapshot.releases) &&
    Array.isArray(entrySnapshot.releases) &&
    Array.isArray(currentReleases)
  ) {
    const prevRelMap = new Map(prevSnapshot.releases.map((r) => [r.id, r]));
    const entryRelMap = new Map(entrySnapshot.releases.map((r) => [r.id, r]));
    let working = currentReleases.map((r) => JSON.parse(JSON.stringify(r)) as Release);
    let relChanged = false;

    for (const [id] of entryRelMap) {
      if (!prevRelMap.has(id)) {
        const before = working.length;
        working = working.filter((r) => r.id !== id);
        if (working.length !== before) relChanged = true;
      }
    }
    for (const [id, prevRel] of prevRelMap) {
      if (!entryRelMap.has(id) && !working.some((r) => r.id === id)) {
        working.push(JSON.parse(JSON.stringify(prevRel)) as Release);
        relChanged = true;
      }
    }
    working = working.map((currRel) => {
      const prevRel = prevRelMap.get(currRel.id);
      const entryRel = entryRelMap.get(currRel.id);
      if (prevRel && entryRel && !jsonEqual(prevRel, entryRel) && !jsonEqual(currRel, prevRel)) {
        relChanged = true;
        return JSON.parse(JSON.stringify(prevRel)) as Release;
      }
      return currRel;
    });
    if (relChanged) {
      nextReleases = working;
      revertedCount += 1;
    }
  }

  // 4. Revert reports column layout if applicable
  let nextReportsLayout: import('../types/gantt').ReportsLayoutSnapshot | undefined;
  if (actionType === 'layout_columns' && prevSnapshot.reportsLayout) {
    nextReportsLayout = JSON.parse(JSON.stringify(prevSnapshot.reportsLayout));
    revertedCount += 1;
  }

  // 5. Revert dismissed duplicate alert keys if applicable
  let nextDismissedDuplicateKeys: string[] | undefined;
  if (
    actionType === 'dismiss_duplicate' &&
    Array.isArray(prevSnapshot.dismissedDuplicateKeys) &&
    Array.isArray(entrySnapshot.dismissedDuplicateKeys)
  ) {
    const prevSet = new Set(prevSnapshot.dismissedDuplicateKeys);
    const entrySet = new Set(entrySnapshot.dismissedDuplicateKeys);
    const added = entrySnapshot.dismissedDuplicateKeys.filter((k) => !prevSet.has(k));
    const removed = prevSnapshot.dismissedDuplicateKeys.filter((k) => !entrySet.has(k));
    const addedSet = new Set(added);
    const baseKeys = currentDismissedDuplicateKeys ?? entrySnapshot.dismissedDuplicateKeys;
    const nextList = baseKeys.filter((k) => !addedSet.has(k));
    for (const k of removed) {
      if (!nextList.includes(k)) nextList.push(k);
    }
    if (!jsonEqual(baseKeys, nextList)) {
      nextDismissedDuplicateKeys = nextList;
      revertedCount += 1;
    }
  }

  return {
    items: nextItems,
    projects: nextProjects,
    ...(nextReleases ? { releases: nextReleases } : {}),
    ...(nextReportsLayout ? { reportsLayout: nextReportsLayout } : {}),
    ...(nextDismissedDuplicateKeys ? { dismissedDuplicateKeys: nextDismissedDuplicateKeys } : {}),
    revertedCount,
  };
}

export interface DuplicateMatch {
  id: string;
  name: string;
  subtitle?: string;
  score: number;
  reason: 'exact' | 'ticket' | 'words';
  matchedWords: string[];
}

const DUPLICATE_STOPWORDS = new Set([
  'de', 'la', 'el', 'en', 'para', 'con', 'por', 'sin', 'sobre', 'entre',
  'y', 'o', 'a', 'del', 'al', 'los', 'las', 'un', 'una', 'unos', 'unas',
  'the', 'and', 'for', 'with', 'of', 'to', 'in', 'on', 'new',
  'nuevo', 'nueva', 'proyecto', 'tarea', 'subtarea',
]);

/** Lowercases, strips diacritics, replaces punctuation with spaces, and collapses whitespace. */
export function normalizeDuplicateText(text: string): string {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Extracts Jira-like ticket codes (e.g. DIGI-123, HDEV-456, HUAT-12). */
export function extractTicketCodes(text: string): string[] {
  const matches = String(text || '').toUpperCase().match(/\b[A-Z]{2,8}-\d{1,8}\b/g);
  if (!matches) return [];
  return Array.from(new Set(matches));
}

/** Tokenizes a name into meaningful non-stopword terms. */
export function tokenizeForDuplicateCheck(text: string): string[] {
  const norm = normalizeDuplicateText(text);
  if (!norm) return [];
  return Array.from(
    new Set(
      norm
        .split(' ')
        .filter((w) => w.length > 0 && !DUPLICATE_STOPWORDS.has(w) && (w.length >= 2 || /^\d+$/.test(w)))
    )
  );
}

function wordsMatch(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length >= 4 && b.length >= 4) {
    if (a.startsWith(b) || b.startsWith(a)) {
      const minLen = Math.min(a.length, b.length);
      const maxLen = Math.max(a.length, b.length);
      return maxLen - minLen <= 2;
    }
  }
  return false;
}

/**
 * Analyzes `candidateName` against existing items/projects and returns potential duplicates
 * ranked by similarity score (exact match, ticket code match, or meaningful word overlap).
 */
export function findPotentialDuplicates(
  candidateName: string,
  candidates: Array<{ id: string; name: string; subtitle?: string }>,
  options?: { excludeId?: string; minScore?: number; maxResults?: number }
): DuplicateMatch[] {
  const minScore = options?.minScore ?? 0.5;
  const maxResults = options?.maxResults ?? 3;
  const excludeId = options?.excludeId;

  const normA = normalizeDuplicateText(candidateName);
  if (!normA) return [];

  const ticketsA = extractTicketCodes(candidateName);
  const tokensA = tokenizeForDuplicateCheck(candidateName);

  const results: DuplicateMatch[] = [];

  for (const cand of candidates) {
    if (!cand || cand.id === excludeId) continue;
    const normB = normalizeDuplicateText(cand.name);
    if (!normB) continue;

    if (normA === normB && tokensA.length > 0) {
      results.push({
        id: cand.id,
        name: cand.name,
        subtitle: cand.subtitle,
        score: 1,
        reason: 'exact',
        matchedWords: tokensA,
      });
      continue;
    }

    const ticketsB = extractTicketCodes(cand.name);
    const sharedTickets = ticketsA.filter((t) => ticketsB.includes(t));
    if (sharedTickets.length > 0) {
      results.push({
        id: cand.id,
        name: cand.name,
        subtitle: cand.subtitle,
        score: 0.95,
        reason: 'ticket',
        matchedWords: sharedTickets,
      });
      continue;
    }

    if (tokensA.length === 0) continue;
    const tokensB = tokenizeForDuplicateCheck(cand.name);
    if (tokensB.length === 0) continue;

    const matchedWords: string[] = [];
    for (const ta of tokensA) {
      if (tokensB.some((tb) => wordsMatch(ta, tb))) {
        matchedWords.push(ta);
      }
    }

    if (matchedWords.length === 0) continue;

    const unionSize = new Set([...tokensA, ...tokensB]).size;
    const jaccard = unionSize > 0 ? matchedWords.length / unionSize : 0;
    const containment = matchedWords.length / Math.min(tokensA.length, tokensB.length);
    const score = Number((0.6 * jaccard + 0.4 * containment).toFixed(3));

    if (score >= minScore) {
      results.push({
        id: cand.id,
        name: cand.name,
        subtitle: cand.subtitle,
        score,
        reason: 'words',
        matchedWords,
      });
    }
  }

  results.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return results.slice(0, maxResults);
}

export interface PotentialDuplicateAlert {
  pairKey: string;
  kind: 'project' | 'task';
  sourceId: string;
  sourceName: string;
  sourceSubtitle?: string;
  targetId: string;
  targetName: string;
  targetSubtitle?: string;
  projectId?: string;
  score: number;
  reason: 'exact' | 'ticket' | 'words';
  matchedWords: string[];
}

const GENERIC_DUPLICATE_IGNORE_RE =
  /^(nuevo proyecto|proyecto\s*\d+|nueva tarea|digi|scr|nuevo hito(\s+externo)?)$/i;

/**
 * Scans all projects and tasks for potential duplicates according to `config`,
 * deduplicating symmetric pairs and excluding any `dismissedKeys`.
 */
export function detectAllPotentialDuplicates(
  projects: GanttProject[],
  items: GanttItem[],
  releases: Release[],
  config: AntiDuplicateConfig,
  dismissedKeys?: Set<string> | string[]
): PotentialDuplicateAlert[] {
  if (!config.enabled) return [];

  const dismissed =
    dismissedKeys instanceof Set ? dismissedKeys : new Set(dismissedKeys || []);
  const seenPairs = new Set<string>();
  const alerts: PotentialDuplicateAlert[] = [];

  if (config.checkProjects) {
    const releaseMap = new Map(releases.map((r) => [r.id, r.code]));
    const pool = projects
      .filter((p) => p.name && !GENERIC_DUPLICATE_IGNORE_RE.test(p.name.trim()))
      .map((p) => ({
        id: p.id,
        name: p.name.trim(),
        subtitle: (p.releaseId ? releaseMap.get(p.releaseId) : undefined) || 'Sin release',
      }));

    for (const src of pool) {
      const matches = findPotentialDuplicates(src.name, pool, {
        excludeId: src.id,
        minScore: config.sensitivity,
        maxResults: 2,
      });
      for (const m of matches) {
        const pairKey = `project:${[src.id, m.id].sort().join('::')}`;
        if (seenPairs.has(pairKey) || dismissed.has(pairKey)) continue;
        seenPairs.add(pairKey);
        alerts.push({
          pairKey,
          kind: 'project',
          sourceId: src.id,
          sourceName: src.name,
          sourceSubtitle: src.subtitle,
          targetId: m.id,
          targetName: m.name,
          targetSubtitle: m.subtitle,
          score: m.score,
          reason: m.reason,
          matchedWords: m.matchedWords,
        });
      }
    }
  }

  if (config.checkTasks) {
    const projectMap = new Map(projects.map((p) => [p.id, p.name]));
    const itemsByProject = new Map<string, Array<{ id: string; name: string; subtitle?: string }>>();
    for (const it of items) {
      if (!it.projectId || !it.name || GENERIC_DUPLICATE_IGNORE_RE.test(it.name.trim())) continue;
      const list = itemsByProject.get(it.projectId) || [];
      list.push({
        id: it.id,
        name: it.name.trim(),
        subtitle: projectMap.get(it.projectId),
      });
      itemsByProject.set(it.projectId, list);
    }

    for (const [projId, pool] of itemsByProject.entries()) {
      if (pool.length < 2) continue;
      for (const src of pool) {
        const matches = findPotentialDuplicates(src.name, pool, {
          excludeId: src.id,
          minScore: config.sensitivity,
          maxResults: 2,
        });
        for (const m of matches) {
          const pairKey = `task:${[src.id, m.id].sort().join('::')}`;
          if (seenPairs.has(pairKey) || dismissed.has(pairKey)) continue;
          seenPairs.add(pairKey);
          alerts.push({
            pairKey,
            kind: 'task',
            sourceId: src.id,
            sourceName: src.name,
            sourceSubtitle: src.subtitle,
            targetId: m.id,
            targetName: m.name,
            targetSubtitle: m.subtitle,
            projectId: projId,
            score: m.score,
            reason: m.reason,
            matchedWords: m.matchedWords,
          });
        }
      }
    }
  }

  alerts.sort((a, b) => b.score - a.score || a.sourceName.localeCompare(b.sourceName));
  return alerts;
}






export interface ProjectMergeConflicts {
  releaseDiffers: boolean;
  platformDiffers: boolean;
  alertDiffers: boolean;
  hasDuplicateGenericTasks: boolean;
}

export function detectProjectMergeConflicts(
  source: GanttProject,
  target: GanttProject,
  items: GanttItem[]
): ProjectMergeConflicts {
  const releaseDiffers = (source.releaseId || '') !== (target.releaseId || '');
  const platformDiffers =
    (normalizePlatform(source.platform) || 'iOS/Android') !==
    (normalizePlatform(target.platform) || 'iOS/Android');
  const alertDiffers = (source.alertLevel ?? 0) !== (target.alertLevel ?? 0);

  const sourceGeneric = items.some(
    (it) => it.projectId === source.id && isReleaseAssociatedTask(it)
  );
  const targetGeneric = items.some(
    (it) => it.projectId === target.id && isReleaseAssociatedTask(it)
  );

  return {
    releaseDiffers,
    platformDiffers,
    alertDiffers,
    hasDuplicateGenericTasks: sourceGeneric && targetGeneric,
  };
}

export interface MergeProjectsOverrides {
  name?: string;
  releaseId?: string;
  platform?: ProjectPlatform;
  alertLevel?: ProjectAlertLevel;
  color?: TaskColor;
  description?: string;
  skipDuplicateGenericTasks?: boolean;
}

/**
 * Merges `sourceProjectId` into `targetProjectId` without losing tracking data:
 * - Combines `statusComments` chronologically (deduplicated by id).
 * - Unions `tags` without duplicates.
 * - Concatenates differing non-empty `description` values (unless overridden).
 * - Moves all tasks/milestones from `sourceProjectId` into `targetProjectId`.
 */
export function mergeProjectsIntoTarget(
  projects: GanttProject[],
  items: GanttItem[],
  sourceProjectId: string,
  targetProjectId: string,
  overrides?: MergeProjectsOverrides,
  releases: Release[] = []
): { projects: GanttProject[]; items: GanttItem[]; mergedProject: GanttProject | null } {
  if (!sourceProjectId || !targetProjectId || sourceProjectId === targetProjectId) {
    return { projects, items, mergedProject: null };
  }
  const source = projects.find((p) => p.id === sourceProjectId);
  const target = projects.find((p) => p.id === targetProjectId);
  if (!source || !target) {
    return { projects, items, mergedProject: null };
  }

  // Merge statusComments chronologically (newest first), deduplicated by id
  const commentMap = new Map<string, StatusComment>();
  for (const c of [...(target.statusComments || []), ...(source.statusComments || [])]) {
    if (c && c.id && !commentMap.has(c.id)) {
      commentMap.set(c.id, c);
    }
  }
  const mergedComments = Array.from(commentMap.values()).sort((a, b) =>
    (b.createdAt || '').localeCompare(a.createdAt || '')
  );

  // Merge tags without duplicates
  const mergedTags = sanitizeTags([...(target.tags || []), ...(source.tags || [])]);

  // Merge descriptions without losing content
  const targetDesc = (target.description || '').trim();
  const sourceDesc = (source.description || '').trim();
  let mergedDesc: string | undefined;
  if (overrides?.description !== undefined) {
    mergedDesc = overrides.description.trim() || undefined;
  } else if (targetDesc && sourceDesc && targetDesc !== sourceDesc) {
    mergedDesc = `${targetDesc}\n\n--- Fusionado desde «${source.name}» ---\n${sourceDesc}`;
  } else {
    mergedDesc = targetDesc || sourceDesc || undefined;
  }

  const nextReleaseId =
    overrides && 'releaseId' in overrides ? overrides.releaseId : target.releaseId;
  const nextPlatform =
    overrides?.platform ?? normalizePlatform(target.platform) ?? normalizePlatform(source.platform);
  const nextAlertLevel =
    overrides?.alertLevel !== undefined ? overrides.alertLevel : target.alertLevel;

  const mergedFromProjects = Array.from(
    new Set([
      ...(target.mergedFromProjects || []),
      ...(source.mergedFromProjects || []),
      source.name,
    ].filter((name) => Boolean(name && name.trim())))
  );

  const mergedProject: GanttProject = {
    ...target,
    name: overrides?.name?.trim() || target.name,
    releaseId: nextReleaseId || undefined,
    platform: nextPlatform,
    alertLevel: nextAlertLevel,
    color: overrides?.color || target.color,
    url: target.url || source.url,
    description: mergedDesc,
    tags: mergedTags,
    statusComments: mergedComments.length > 0 ? mergedComments : undefined,
    updated: Boolean(target.updated || source.updated) || undefined,
    mergedFromProjects: mergedFromProjects.length > 0 ? mergedFromProjects : undefined,
  };

  const targetHasGeneric = items.some(
    (it) => it.projectId === targetProjectId && isReleaseAssociatedTask(it)
  );
  const removedItemIds = new Set<string>();
  const targetRel = nextReleaseId ? releases.find((r) => r.id === nextReleaseId) : undefined;

  const nextItemsRaw: GanttItem[] = [];
  for (const it of items) {
    if (it.projectId === sourceProjectId) {
      const isGeneric = isReleaseAssociatedTask(it);
      const hasCustomData =
        (it.statusComments && it.statusComments.length > 0) ||
        (it.dependencies && it.dependencies.length > 0);
      if (overrides?.skipDuplicateGenericTasks && targetHasGeneric && isGeneric && !hasCustomData) {
        removedItemIds.add(it.id);
        continue;
      }
      const movedItem: GanttItem = {
        ...it,
        projectId: targetProjectId,
        releaseId: isGeneric ? nextReleaseId || undefined : it.releaseId,
      };
      if (isGeneric && targetRel && targetRel.startDate && targetRel.endDate) {
        movedItem.startDate = targetRel.startDate;
        movedItem.endDate = targetRel.endDate;
        movedItem.duration = Math.max(
          1,
          differenceInCalendarDays(parseDateSafe(targetRel.endDate), parseDateSafe(targetRel.startDate)) + 1
        );
      }
      nextItemsRaw.push(movedItem);
    } else {
      nextItemsRaw.push(it);
    }
  }

  const nextItems =
    removedItemIds.size > 0
      ? nextItemsRaw.map((it) => ({
          ...it,
          dependencies: it.dependencies.filter((d) => !removedItemIds.has(d)),
        }))
      : nextItemsRaw;

  const nextProjects = projects
    .filter((p) => p.id !== sourceProjectId)
    .map((p) => (p.id === targetProjectId ? mergedProject : p));

  return { projects: nextProjects, items: nextItems, mergedProject };
}
