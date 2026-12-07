import { ComputedGanttItem, GanttItem, GanttProject, TaskColor } from '../types/gantt';
import { getUnifiedStatusNote } from './ganttEngine';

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

export interface DetectedHashtagMatch {
  rawText: string; // includes '#'
  tag: string;     // without '#'
  startIndex: number;
  endIndex: number;
}

export interface CalendarDateEntry {
  id: string;
  isoDate: string;
  rawText: string;
  entityType: 'project' | 'task' | 'milestone';
  entityId: string;
  entityCode: string;
  entityName: string;
  projectId: string;
  projectName: string;
  projectColor: TaskColor;
  source: 'Seguimiento' | 'Notas';
  contextText: string;
  hashtags?: string[];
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

  // Sort by startIndex ascending (longer match wins on tie) and drop overlaps
  candidates.sort((a, b) => a.startIndex - b.startIndex || b.endIndex - a.endIndex);
  const nonOverlapping: DetectedDateMatch[] = [];
  let cursor = 0;
  for (const c of candidates) {
    if (c.startIndex < cursor) continue;
    nonOverlapping.push(c);
    cursor = c.endIndex;
  }
  return nonOverlapping;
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

export function stripStatusMarkdownTokens(raw: string): string {
  return raw
    .replace(/\{c:#[0-9a-fA-F]{6}\}/g, '')
    .replace(/\{\/c\}/g, '')
    .replace(/\*\*|~~|`/g, '')
    .replace(/(^|\s)\*([^*\n]+)\*(?=\s|$)/g, '$1$2');
}

export function extractCalendarEntriesFromPlan(
  projects: GanttProject[],
  items: Array<GanttItem | ComputedGanttItem>,
  referenceDate: Date = new Date()
): CalendarDateEntry[] {
  const entries: CalendarDateEntry[] = [];
  const seen = new Set<string>();
  const projectMap = new Map<string, GanttProject>();

  projects.forEach((p, idx) => {
    projectMap.set(p.id, p);
    const pCode = `P${idx + 1}`;
    const unified = getUnifiedStatusNote(p.statusComments);
    const sources: Array<{ source: 'Seguimiento' | 'Notas'; text: string }> = [];
    if (unified.text) {
      sources.push({ source: 'Seguimiento', text: stripStatusMarkdownTokens(unified.text) });
    }
    if (p.description) {
      sources.push({ source: 'Notas', text: p.description });
    }

    for (const src of sources) {
      const matches = detectDatesInText(src.text, referenceDate);
      const hashtags = Array.from(new Set(detectHashtagsInText(src.text).map((h) => h.tag)));
      for (const match of matches) {
        const dedupKey = `project:${p.id}:${match.isoDate}:${stripAccentsLower(match.rawText)}`;
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);
        const snippetStart = Math.max(0, match.startIndex - 40);
        const snippetEnd = Math.min(src.text.length, match.endIndex + 45);
        entries.push({
          id: `cal-${dedupKey}`,
          isoDate: match.isoDate,
          rawText: match.rawText,
          entityType: 'project',
          entityId: p.id,
          entityCode: pCode,
          entityName: p.name,
          projectId: p.id,
          projectName: p.name,
          projectColor: p.color || 'indigo',
          source: src.source,
          contextText: src.text.slice(snippetStart, snippetEnd).replace(/\s+/g, ' ').trim(),
          ...(hashtags.length > 0 ? { hashtags } : {}),
        });
      }
    }
  });

  items.forEach((it, idx) => {
    const parentProj = it.projectId ? projectMap.get(it.projectId) : undefined;
    const computed = it as Partial<ComputedGanttItem>;
    const entityCode = computed.displayId || computed.wbsCode || (computed.wbs ? `T${computed.wbs}` : `T${idx + 1}`);
    const unified = getUnifiedStatusNote(it.statusComments);
    const sources: Array<{ source: 'Seguimiento' | 'Notas'; text: string }> = [];
    if (unified.text) {
      sources.push({ source: 'Seguimiento', text: stripStatusMarkdownTokens(unified.text) });
    }
    if (it.notes) {
      sources.push({ source: 'Notas', text: it.notes });
    }

    for (const src of sources) {
      const matches = detectDatesInText(src.text, referenceDate);
      const hashtags = Array.from(new Set(detectHashtagsInText(src.text).map((h) => h.tag)));
      for (const match of matches) {
        const dedupKey = `${it.type}:${it.id}:${match.isoDate}:${stripAccentsLower(match.rawText)}`;
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);
        const snippetStart = Math.max(0, match.startIndex - 40);
        const snippetEnd = Math.min(src.text.length, match.endIndex + 45);
        entries.push({
          id: `cal-${dedupKey}`,
          isoDate: match.isoDate,
          rawText: match.rawText,
          entityType: it.type === 'milestone' ? 'milestone' : 'task',
          entityId: it.id,
          entityCode,
          entityName: it.name,
          projectId: it.projectId || '',
          projectName: parentProj?.name || 'Sin proyecto',
          projectColor: it.color || parentProj?.color || 'indigo',
          source: src.source,
          contextText: src.text.slice(snippetStart, snippetEnd).replace(/\s+/g, ' ').trim(),
          ...(hashtags.length > 0 ? { hashtags } : {}),
        });
      }
    }
  });

  return entries.sort((a, b) => a.isoDate.localeCompare(b.isoDate));
}
