import {
  ComputedGanttItem,
  GanttItem,
  GanttProject,
  Release,
  ReleaseMilestone,
  TaskColor,
} from '../types/gantt';
import { extractTicketCode, getUnifiedStatusNote } from './ganttEngine';
import type { FreeNote } from '../types/notes';
import {
  buildLinkedNoteLookupMap,
  extractPlainTextFromNoteHtml,
  resolveLinkedNoteForEntity,
} from './notesEngine';
import { RELEASE_MILESTONE_DEFINITIONS } from './releaseEngine';

export interface DetectedDateMatch {
  rawText: string;
  isoDate: string; // YYYY-MM-DD
  day: number;
  month: number; // 1..12
  year: number;
  yearInferred: boolean;
  startIndex: number;
  endIndex: number;
}

export interface DetectedQualityGateMatch {
  rawText: string;
  canonicalCode: string;
  definitionId: string;
  label: string;
  color: TaskColor;
  startIndex: number;
  endIndex: number;
}

export interface DetectedHashtagMatch {
  rawText: string; // includes '#'
  tag: string;     // without '#'
  startIndex: number;
  endIndex: number;
}

export interface DetectedReleaseMatch {
  rawText: string;
  canonicalCode: string; // e.g. '27/3' or 'T_27.3.1'
  year: number;          // e.g. 2027
  month: number;         // 1..12
  startIndex: number;
  endIndex: number;
}

export type InlineRichToken =
  | { kind: 'date'; match: DetectedDateMatch }
  | { kind: 'release'; match: DetectedReleaseMatch }
  | { kind: 'qg'; match: DetectedQualityGateMatch }
  | { kind: 'hashtag'; match: DetectedHashtagMatch };

export interface CalendarDateEntry {
  id: string;
  kind: 'date' | 'qg';
  isoDate: string;
  rawText: string;
  entityType: 'release' | 'project' | 'task' | 'milestone';
  entityId: string;
  entityCode: string;
  entityName: string;
  projectId: string;
  projectName: string;
  projectColor: TaskColor;
  source: 'Seguimiento' | 'Notas';
  contextText: string;
  hashtags?: string[];
  qgCode?: string;
  qgLabel?: string;
  releaseCode?: string;
  driftWarning?: string;
}

const WEEKDAY_PATTERN =
  '(?:lunes|lun|martes|mar|miercoles|mierc|mie|jueves|juev|jue|viernes|vier|vie|sabado|sab|domingo|dom)';

const MONTH_MAP: Record<string, number> = {
  enero: 1,
  ene: 1,
  febrero: 2,
  feb: 2,
  marzo: 3,
  mar: 3,
  abril: 4,
  abr: 4,
  mayo: 5,
  may: 5,
  junio: 6,
  jun: 6,
  julio: 7,
  jul: 7,
  agosto: 8,
  ago: 8,
  septiembre: 9,
  setiembre: 9,
  sept: 9,
  sep: 9,
  set: 9,
  octubre: 10,
  oct: 10,
  noviembre: 11,
  nov: 11,
  diciembre: 12,
  dic: 12,
};

const MONTH_PATTERN = Object.keys(MONTH_MAP).join('|');

function stripAccentsLower(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Builds a mapping from normalized (accent-stripped) string indices back to
 * original string indices so regex matches on accent-stripped text slice the
 * exact original substring.
 */
function buildAccentStrippedWithIndexMap(input: string): {
  normalized: string;
  toOrigStart: number[];
  toOrigEnd: number[];
} {
  let normalized = '';
  const toOrigStart: number[] = [];
  const toOrigEnd: number[] = [];

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const base = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (!base) continue;
    for (let j = 0; j < base.length; j++) {
      normalized += base[j].toLowerCase();
      toOrigStart.push(i);
      toOrigEnd.push(i + 1);
    }
  }

  return { normalized, toOrigStart, toOrigEnd };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1900 || year > 2199) return false;
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(year, month - 1, day);
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
}

function resolveTwoDigitYear(yy: number): number {
  return yy >= 70 ? 1900 + yy : 2000 + yy;
}

/**
 * Detects numeric dates (dd/mm/yyyy, d/m/yy, d/m, dd-mm-yyyy, dd.mm, etc.)
 * and Spanish natural dates (with optional weekday, optional "de", full or
 * abbreviated month/weekday names, optional year) inside plain text.
 */
export function detectDatesInText(
  text: string,
  referenceDate: Date = new Date()
): DetectedDateMatch[] {
  if (!text || typeof text !== 'string') return [];

  const defaultYear = referenceDate.getFullYear();
  const { normalized, toOrigStart, toOrigEnd } = buildAccentStrippedWithIndexMap(text);
  const candidates: DetectedDateMatch[] = [];

  // 1. Spanish natural dates:
  //    [weekday[.,]? ] <1-31> [de|del] <month[.]> [[de|del] <yyyy|yy>]
  const spanishRe = new RegExp(
    `(?<![a-z0-9])(?:${WEEKDAY_PATTERN}\\.?\\s*,?\\s+)?(\\d{1,2})\\s+(?:(?:de|del)\\s+)?(${MONTH_PATTERN})\\.?(?:\\s+(?:(?:de|del)\\s+)?(\\d{4}|\\d{2}))?(?![a-z0-9])`,
    'g'
  );

  let m: RegExpExecArray | null;
  while ((m = spanishRe.exec(normalized)) !== null) {
    const day = Number(m[1]);
    const monthName = m[2];
    const month = MONTH_MAP[monthName];
    if (!month) continue;

    let year = defaultYear;
    let yearInferred = true;
    if (m[3]) {
      const rawY = Number(m[3]);
      year = m[3].length === 2 ? resolveTwoDigitYear(rawY) : rawY;
      yearInferred = false;
    }

    if (!isValidCalendarDate(year, month, day)) continue;

    const normStart = m.index;
    const normEnd = m.index + m[0].length;
    const origStart = toOrigStart[normStart];
    const origEnd = toOrigEnd[normEnd - 1];
    candidates.push({
      rawText: text.slice(origStart, origEnd),
      isoDate: `${year}-${pad2(month)}-${pad2(day)}`,
      day,
      month,
      year,
      yearInferred,
      startIndex: origStart,
      endIndex: origEnd,
    });
  }

  // 2. Numeric dates:
  //    dd/mm/aaaa, d/m/aaaa, dd/mm/aa, d/m, dd-mm-aaaa, d-m, dd.mm.aaaa, d.m
  //    Guards prevent matching version strings like v1.52.3 or 1.2.3.
  const numericRe =
    /(?<![a-z0-9./-])(\d{1,2})([/.-])(\d{1,2})(?:\2(\d{4}|\d{2}))?(?![a-z0-9/-]|\.\d)/g;

  while ((m = numericRe.exec(normalized)) !== null) {
    const day = Number(m[1]);
    const sep = m[2];
    const month = Number(m[3]);
    const rawYear = m[4];

    // If dot-separated without year (e.g. "1.2" or "27.3"), still allow valid day/month
    // since users write e.g. "27.3" for 27 de marzo, while 3-part versions like "1.52.3"
    // are excluded by the lookbehind/lookahead.
    let year = defaultYear;
    let yearInferred = true;
    if (rawYear) {
      const yNum = Number(rawYear);
      year = rawYear.length === 2 ? resolveTwoDigitYear(yNum) : yNum;
      yearInferred = false;
    } else if (sep === '-' && day > 12 && month > 12) {
      continue;
    }

    if (!isValidCalendarDate(year, month, day)) continue;

    const normStart = m.index;
    const normEnd = m.index + m[0].length;
    const origStart = toOrigStart[normStart];
    const origEnd = toOrigEnd[normEnd - 1];

    candidates.push({
      rawText: text.slice(origStart, origEnd),
      isoDate: `${year}-${pad2(month)}-${pad2(day)}`,
      day,
      month,
      year,
      yearInferred,
      startIndex: origStart,
      endIndex: origEnd,
    });
  }

  // Exclude spans that match Release format (aa/m, aa/mm, aa/m/, aa.m where aa is 24..39)
  const releaseSpans = detectReleasesInText(text);
  const overlapsRelease = (start: number, end: number) =>
    releaseSpans.some((r) => start < r.endIndex && end > r.startIndex);

  // Sort by startIndex ascending (longer match wins on tie) and drop overlaps
  candidates.sort((a, b) => a.startIndex - b.startIndex || b.endIndex - a.endIndex);
  const nonOverlapping: DetectedDateMatch[] = [];
  let cursor = 0;
  for (const c of candidates) {
    if (overlapsRelease(c.startIndex, c.endIndex)) continue;
    if (c.startIndex < cursor) continue;
    nonOverlapping.push(c);
    cursor = c.endIndex;
  }
  return nonOverlapping;
}

/**
 * Formats a release tuple into the canonical catalog code `T_<yy>.<month>.<patch>`
 * (e.g. `(27, 2, 1)` -> `'T_27.2.1'`, `(26, 12, 1)` -> `'T_26.12.1'`).
 */
export function formatCanonicalReleaseTag(yy: number, month: number, patch = 1): string {
  return `T_${yy}.${month}.${patch}`;
}

/**
 * Converts release shorthand tags (`27.2`, `27/2`, `27/02`, `27/2/`, `T_27.2`, `t_27.2.1`)
 * into canonical catalog format `T_27.2.1`. Returns `null` for non-release strings.
 */
export function normalizeReleaseTagToCanonical(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/^#+/, '').trim();
  if (!cleaned) return null;

  const explicit = cleaned.match(/^T_(\d{2})\.(\d{1,2})(?:\.(\d{1,2}))?$/i);
  if (explicit) {
    const yy = Number(explicit[1]);
    const month = Number(explicit[2]);
    if (month < 1 || month > 12) return null;
    const patch = explicit[3] ? Number(explicit[3]) : 1;
    return formatCanonicalReleaseTag(yy, month, patch);
  }

  const short = cleaned.match(/^(2[4-9]|3[0-9])([/.])(0?[1-9]|1[0-2])(\/)?$/);
  if (short) {
    const sep = short[2];
    const trailingSlash = short[4];
    if (sep === '.' && trailingSlash) return null;
    const yy = Number(short[1]);
    const month = Number(short[3]);
    return formatCanonicalReleaseTag(yy, month, 1);
  }

  return null;
}

/**
 * Detects Release shorthand expressions like `27/3`, `27/03`, `27/3/`, `26/12`, `27.3`,
 * or catalog codes like `T_27.3.1` (year yy in 24..39, month 1..12, no 3rd year component).
 * Normalizes `canonicalCode` to `T_<yy>.<month>.<patch>` (default patch `1`).
 */
export function detectReleasesInText(text: string): DetectedReleaseMatch[] {
  if (!text || typeof text !== 'string') return [];
  const matches: DetectedReleaseMatch[] = [];

  // 1. Explicit T_aa.m or T_aa.m.n catalog codes
  const explicitRe = /(?<![A-Za-z0-9/.-])T_(\d{2})\.(\d{1,2})(?:\.(\d{1,2}))?(?![A-Za-z0-9.])/gi;
  let m: RegExpExecArray | null;
  while ((m = explicitRe.exec(text)) !== null) {
    const yy = Number(m[1]);
    const month = Number(m[2]);
    if (month < 1 || month > 12) continue;
    const patch = m[3] ? Number(m[3]) : 1;
    matches.push({
      rawText: m[0],
      canonicalCode: formatCanonicalReleaseTag(yy, month, patch),
      year: resolveTwoDigitYear(yy),
      month,
      startIndex: m.index,
      endIndex: m.index + m[0].length,
    });
  }

  // 2. Shorthand aa/m, aa/mm, aa/m/, aa/mm/, aa.m, aa.mm (aa in 24..39)
  //    Must not be followed by a 3rd numeric year segment (e.g. 27/03/2027 is a date, not release)
  const shortRe =
    /(?<![A-Za-z0-9/.-])(2[4-9]|3[0-9])([/.])(0?[1-9]|1[0-2])(\/)?(?![0-9/-]|\.\d)/g;
  while ((m = shortRe.exec(text)) !== null) {
    const yy = Number(m[1]);
    const sep = m[2];
    const month = Number(m[3]);
    const trailingSlash = m[4];
    if (sep === '.' && trailingSlash) continue;
    matches.push({
      rawText: m[0],
      canonicalCode: formatCanonicalReleaseTag(yy, month, 1),
      year: resolveTwoDigitYear(yy),
      month,
      startIndex: m.index,
      endIndex: m.index + m[0].length,
    });
  }

  matches.sort((a, b) => a.startIndex - b.startIndex || b.endIndex - a.endIndex);
  const nonOverlapping: DetectedReleaseMatch[] = [];
  let cursor = 0;
  for (const item of matches) {
    if (item.startIndex < cursor) continue;
    nonOverlapping.push(item);
    cursor = item.endIndex;
  }
  return nonOverlapping;
}

export function resolveReleaseMatch(
  match: DetectedReleaseMatch,
  releases?: Release[]
): Release | undefined {
  if (!Array.isArray(releases) || releases.length === 0) return undefined;
  const upperCode = match.canonicalCode.toUpperCase();
  const exact = releases.find((r) => r.code.toUpperCase() === upperCode);
  if (exact) return exact;

  const yy = String(match.year).slice(-2);
  const prefix = `T_${yy}.${match.month}.`;
  return releases.find(
    (r) =>
      r.code.toUpperCase().startsWith(prefix) ||
      (r.year === match.year &&
        typeof r.code === 'string' &&
        r.code.toUpperCase().includes(`.${match.month}.`))
  );
}

export function detectHashtagsInText(text: string): DetectedHashtagMatch[] {
  if (!text || typeof text !== 'string') return [];
  const re = /(?<![A-Za-z0-9À-ÿ_-])#([A-Za-zÀ-ÿ_][A-Za-z0-9À-ÿ_-]{0,39})/g;
  const out: DetectedHashtagMatch[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    out.push({
      rawText: m[0],
      tag: m[1],
      startIndex: m.index,
      endIndex: m.index + m[0].length,
    });
  }
  return out;
}

const DEFINITION_BY_ID = new Map(RELEASE_MILESTONE_DEFINITIONS.map((d) => [d.id, d]));

function resolveQgDefinition(rawCode: string): {
  definitionId: string;
  canonicalCode: string;
} | null {
  const upper = rawCode.toUpperCase().replace(/\s+/g, ' ').trim();
  const qgMatch = upper.match(/^QG[\s-]*(5\.1,6|5\.1|[1-9])$/);
  if (qgMatch) {
    const suffix = qgMatch[1];
    if (suffix === '5.1,6' || suffix === '5.1' || suffix === '6') {
      return { definitionId: 'qg5_1_6', canonicalCode: `QG${suffix}` };
    }
    return { definitionId: `qg${suffix}`, canonicalCode: `QG${suffix}` };
  }
  if (upper === 'RC INI') return { definitionId: 'rc_ini', canonicalCode: 'RC INI' };
  if (upper === 'RC FIN') return { definitionId: 'rc_fin', canonicalCode: 'RC FIN' };
  if (upper === 'UAT INI') return { definitionId: 'uat_ini', canonicalCode: 'UAT INI' };
  if (upper === 'PREPRO INI') return { definitionId: 'pre_ini', canonicalCode: 'PREPRO INI' };
  if (upper === 'PREPRO FIN') return { definitionId: 'pre_fin', canonicalCode: 'PREPRO FIN' };
  if (upper === '1L') return { definitionId: 'prod_1l', canonicalCode: '1L' };
  if (upper === 'IOP') return { definitionId: 'iop', canonicalCode: 'IOP' };
  return null;
}

/**
 * Detects Quality Gates (QG1..QG9, QG5.1, QG6, QG5.1,6) and Release milestone
 * codes (RC INI, RC FIN, UAT INI, PREPRO INI, PREPRO FIN, 1L, IOP).
 */
export function detectQualityGatesInText(text: string): DetectedQualityGateMatch[] {
  if (!text || typeof text !== 'string') return [];
  const matches: DetectedQualityGateMatch[] = [];

  const ciRe =
    /(?<![A-Za-z0-9À-ÿ_])(QG[\s-]*(?:5\.1,6|5\.1|[1-9])|RC\s+(?:INI|FIN)|UAT\s+INI|PREPRO\s+(?:INI|FIN))(?![A-Za-z0-9À-ÿ_.])/gi;
  let m: RegExpExecArray | null;
  while ((m = ciRe.exec(text)) !== null) {
    const resolved = resolveQgDefinition(m[1]);
    if (!resolved) continue;
    const def = DEFINITION_BY_ID.get(resolved.definitionId);
    matches.push({
      rawText: m[0],
      canonicalCode: resolved.canonicalCode,
      definitionId: resolved.definitionId,
      label: def?.name || resolved.canonicalCode,
      color: def?.color || 'amber',
      startIndex: m.index,
      endIndex: m.index + m[0].length,
    });
  }

  // Case-sensitive uppercase-only milestones ("1L", "IOP")
  const csRe = /(?<![A-Za-z0-9À-ÿ_])(1L|IOP)(?![A-Za-z0-9À-ÿ_])/g;
  while ((m = csRe.exec(text)) !== null) {
    const resolved = resolveQgDefinition(m[1]);
    if (!resolved) continue;
    const def = DEFINITION_BY_ID.get(resolved.definitionId);
    matches.push({
      rawText: m[0],
      canonicalCode: resolved.canonicalCode,
      definitionId: resolved.definitionId,
      label: def?.name || resolved.canonicalCode,
      color: def?.color || 'emerald',
      startIndex: m.index,
      endIndex: m.index + m[0].length,
    });
  }

  matches.sort((a, b) => a.startIndex - b.startIndex || b.endIndex - a.endIndex);
  const nonOverlapping: DetectedQualityGateMatch[] = [];
  let cursor = 0;
  for (const item of matches) {
    if (item.startIndex < cursor) continue;
    nonOverlapping.push(item);
    cursor = item.endIndex;
  }
  return nonOverlapping;
}

export function resolveQualityGateMilestoneForRelease(
  definitionId: string,
  release?: Release
): ReleaseMilestone | undefined {
  if (!release || !Array.isArray(release.milestones)) return undefined;
  return release.milestones.find(
    (ms) =>
      ms.key === definitionId ||
      ms.id === definitionId ||
      ms.code?.toUpperCase().replace(/\s+/g, ' ').trim() ===
        DEFINITION_BY_ID.get(definitionId)?.code
  );
}

const TOKEN_KIND_PRIORITY: Record<InlineRichToken['kind'], number> = {
  release: 0,
  qg: 1,
  date: 2,
  hashtag: 3,
};

/**
 * Tokenizes plain text into non-overlapping date, Release, Quality Gate, and hashtag tokens
 * sorted by start index (longer spans win on ties).
 */
export function tokenizeRichInlineText(
  text: string,
  referenceDate: Date = new Date()
): InlineRichToken[] {
  if (!text || typeof text !== 'string') return [];

  const all: InlineRichToken[] = [
    ...detectReleasesInText(text).map(
      (match): InlineRichToken => ({ kind: 'release', match })
    ),
    ...detectDatesInText(text, referenceDate).map(
      (match): InlineRichToken => ({ kind: 'date', match })
    ),
    ...detectQualityGatesInText(text).map(
      (match): InlineRichToken => ({ kind: 'qg', match })
    ),
    ...detectHashtagsInText(text).map(
      (match): InlineRichToken => ({ kind: 'hashtag', match })
    ),
  ];

  all.sort(
    (a, b) =>
      a.match.startIndex - b.match.startIndex ||
      b.match.endIndex - a.match.endIndex ||
      TOKEN_KIND_PRIORITY[a.kind] - TOKEN_KIND_PRIORITY[b.kind]
  );

  const result: InlineRichToken[] = [];
  let cursor = 0;
  for (const tok of all) {
    if (tok.match.startIndex < cursor) continue;
    result.push(tok);
    cursor = tok.match.endIndex;
  }
  return result;
}

export function stripStatusMarkdownTokens(raw: string): string {
  return raw
    .replace(/\{c:#[0-9a-fA-F]{6}\}/g, '')
    .replace(/\{\/c\}/g, '')
    .replace(/\*\*|~~|`/g, '')
    .replace(/(^|\s)\*([^*\n]+)\*(?=\s|$)/g, '$1$2');
}

function collectEntityEntries(params: {
  entries: CalendarDateEntry[];
  seen: Set<string>;
  entityType: 'release' | 'project' | 'task' | 'milestone';
  entityId: string;
  entityCode: string;
  entityName: string;
  projectId: string;
  projectName: string;
  projectColor: TaskColor;
  release?: Release;
  sources: Array<{ source: 'Seguimiento' | 'Notas'; text: string }>;
  referenceDate: Date;
}) {
  const {
    entries,
    seen,
    entityType,
    entityId,
    entityCode,
    entityName,
    projectId,
    projectName,
    projectColor,
    release,
    sources,
    referenceDate,
  } = params;

  for (const src of sources) {
    const dateMatches = detectDatesInText(src.text, referenceDate);
    const qgMatches = detectQualityGatesInText(src.text);
    const hashtags = Array.from(new Set(detectHashtagsInText(src.text).map((h) => h.tag)));

    for (const match of dateMatches) {
      const dedupKey = `date:${entityType}:${entityId}:${match.isoDate}:${stripAccentsLower(match.rawText)}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);
      const snippetStart = Math.max(0, match.startIndex - 40);
      const snippetEnd = Math.min(src.text.length, match.endIndex + 45);
      entries.push({
        id: `cal-${dedupKey}`,
        kind: 'date',
        isoDate: match.isoDate,
        rawText: match.rawText,
        entityType,
        entityId,
        entityCode,
        entityName,
        projectId,
        projectName,
        projectColor,
        source: src.source,
        contextText: src.text.slice(snippetStart, snippetEnd).replace(/\s+/g, ' ').trim(),
        ...(hashtags.length > 0 ? { hashtags } : {}),
      });
    }

    for (const qg of qgMatches) {
      const milestone = resolveQualityGateMilestoneForRelease(qg.definitionId, release);
      if (!milestone?.date) continue;
      const dedupKey = `qg:${entityType}:${entityId}:${qg.definitionId}:${milestone.date}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);

      // Option 2.1: Detect adjacent explicit date differing from official Release milestone date
      const adjacentDate = dateMatches.find((dm) => {
        const dist =
          dm.startIndex >= qg.endIndex
            ? dm.startIndex - qg.endIndex
            : qg.startIndex - dm.endIndex;
        return dist >= 0 && dist <= 25 && dm.isoDate !== milestone.date;
      });

      const snippetStart = Math.max(0, qg.startIndex - 40);
      const snippetEnd = Math.min(src.text.length, qg.endIndex + 45);
      entries.push({
        id: `cal-${dedupKey}`,
        kind: 'qg',
        isoDate: milestone.date,
        rawText: qg.canonicalCode,
        qgCode: qg.canonicalCode,
        qgLabel: milestone.name || qg.label,
        releaseCode: release?.code,
        ...(adjacentDate
          ? {
              driftWarning: `En texto dice "${adjacentDate.rawText}" (${adjacentDate.isoDate}), fecha oficial ${release?.code || 'Release'}: ${milestone.date}`,
            }
          : {}),
        entityType,
        entityId,
        entityCode,
        entityName,
        projectId,
        projectName,
        projectColor,
        source: src.source,
        contextText: src.text.slice(snippetStart, snippetEnd).replace(/\s+/g, ' ').trim(),
        ...(hashtags.length > 0 ? { hashtags } : {}),
      });
    }
  }
}

export function extractCalendarEntriesFromPlan(
  projects: GanttProject[],
  items: Array<GanttItem | ComputedGanttItem>,
  releases: Release[] = [],
  referenceDate: Date = new Date(),
  freeNotes?: readonly FreeNote[]
): CalendarDateEntry[] {
  const entries: CalendarDateEntry[] = [];
  const seen = new Set<string>();
  const projectMap = new Map<string, GanttProject>();
  const releaseMap = new Map<string, Release>();
  const linkedNoteMap = freeNotes ? buildLinkedNoteLookupMap(freeNotes) : undefined;
  releases.forEach((r) => {
    releaseMap.set(r.id, r);
    const relNote = resolveLinkedNoteForEntity(linkedNoteMap, 'release', r.id, r.linkedNoteId);
    const relPlain = relNote ? extractPlainTextFromNoteHtml(relNote.contentHtml) : '';
    if (relPlain) {
      collectEntityEntries({
        entries,
        seen,
        entityType: 'release',
        entityId: r.id,
        entityCode: r.code,
        entityName: r.name,
        projectId: '',
        projectName: r.name,
        projectColor: r.color || 'indigo',
        release: r,
        sources: [{ source: 'Seguimiento', text: relPlain }],
        referenceDate,
      });
    }
  });

  projects.forEach((p, idx) => {
    projectMap.set(p.id, p);
    const pCode = extractTicketCode(p.name) || `P${idx + 1}`;
    const linkedNote = resolveLinkedNoteForEntity(linkedNoteMap, 'project', p.id, p.linkedNoteId);
    const linkedPlain = linkedNote ? extractPlainTextFromNoteHtml(linkedNote.contentHtml) : '';
    const unified = !linkedPlain ? getUnifiedStatusNote(p.statusComments) : { text: '' };
    const sources: Array<{ source: 'Seguimiento' | 'Notas'; text: string }> = [];
    if (linkedPlain) {
      sources.push({ source: 'Seguimiento', text: linkedPlain });
    } else if (unified.text) {
      sources.push({ source: 'Seguimiento', text: stripStatusMarkdownTokens(unified.text) });
    }
    if (p.description) {
      sources.push({ source: 'Notas', text: p.description });
    }

    collectEntityEntries({
      entries,
      seen,
      entityType: 'project',
      entityId: p.id,
      entityCode: pCode,
      entityName: p.name,
      projectId: p.id,
      projectName: p.name,
      projectColor: p.color || 'indigo',
      release: p.releaseId ? releaseMap.get(p.releaseId) : undefined,
      sources,
      referenceDate,
    });
  });

  items.forEach((it, idx) => {
    const parentProj = it.projectId ? projectMap.get(it.projectId) : undefined;
    const computed = it as Partial<ComputedGanttItem>;
    const entityCode =
      extractTicketCode(it.name) ||
      computed.displayId ||
      computed.wbsCode ||
      (computed.wbs ? `T${computed.wbs}` : `T${idx + 1}`);
    const linkedNote = resolveLinkedNoteForEntity(linkedNoteMap, 'task', it.id, it.linkedNoteId);
    const linkedPlain = linkedNote ? extractPlainTextFromNoteHtml(linkedNote.contentHtml) : '';
    const unified = !linkedPlain ? getUnifiedStatusNote(it.statusComments) : { text: '' };
    const sources: Array<{ source: 'Seguimiento' | 'Notas'; text: string }> = [];
    if (linkedPlain) {
      sources.push({ source: 'Seguimiento', text: linkedPlain });
    } else if (unified.text) {
      sources.push({ source: 'Seguimiento', text: stripStatusMarkdownTokens(unified.text) });
    }
    if (it.notes) {
      sources.push({ source: 'Notas', text: it.notes });
    }
    const effRelId = it.releaseId || parentProj?.releaseId;

    collectEntityEntries({
      entries,
      seen,
      entityType: it.type === 'milestone' ? 'milestone' : 'task',
      entityId: it.id,
      entityCode,
      entityName: it.name,
      projectId: it.projectId || '',
      projectName: parentProj?.name || 'Sin proyecto',
      projectColor: it.color || parentProj?.color || 'indigo',
      release: effRelId ? releaseMap.get(effRelId) : undefined,
      sources,
      referenceDate,
    });
  });

  return entries.sort((a, b) => a.isoDate.localeCompare(b.isoDate));
}
