import type { ComputedGanttItem, GanttProject, Release } from '../types/gantt';
import type { FreeNote } from '../types/notes';
import type { CalendarDateEntry } from './dateDetector';
import {
  detectElementTicketType,
  extractTicketCode,
  getItemEffectiveColor,
  resolveEntityTicketCode,
} from './ganttEngine';
import {
  buildLinkedNoteLookupMap,
  extractPlainTextFromNoteHtml,
  resolveLinkedNoteForEntity,
} from './notesEngine';

export type UniversalSearchSource =
  | 'release'
  | 'project'
  | 'task'
  | 'milestone'
  | 'note'
  | 'calendar';

export type UniversalSearchCategory = 'all' | 'planning' | 'notes' | 'calendar';
export type UniversalSearchSourceCategory = Exclude<UniversalSearchCategory, 'all'>;

export const ALL_UNIVERSAL_SEARCH_CATEGORIES: readonly UniversalSearchSourceCategory[] = [
  'planning',
  'notes',
  'calendar',
];

/**
 * Pure toggle transition for the Notes category pills (Todos + Planif. / Notas / Calend.).
 * - Clicking "all" (Todos) acts as a true switch:
 *   - When all 3 categories are active -> turns all off ([]).
 *   - When 0, 1, or 2 categories are active -> turns all 3 on.
 * - Clicking an individual category toggles only that category independently,
 *   allowing 0 active categories ([]) without silently resetting to all 3.
 */
export function toggleUniversalSearchCategory(
  current: readonly UniversalSearchSourceCategory[],
  target: UniversalSearchCategory
): UniversalSearchSourceCategory[] {
  const uniqueCurrent = ALL_UNIVERSAL_SEARCH_CATEGORIES.filter((c) => current.includes(c));
  if (target === 'all') {
    const allEnabled = uniqueCurrent.length === ALL_UNIVERSAL_SEARCH_CATEGORIES.length;
    return allEnabled ? [] : [...ALL_UNIVERSAL_SEARCH_CATEGORIES];
  }
  if (uniqueCurrent.includes(target)) {
    return uniqueCurrent.filter((c) => c !== target);
  }
  return ALL_UNIVERSAL_SEARCH_CATEGORIES.filter((c) => c === target || uniqueCurrent.includes(c));
}

export interface UniversalSearchMetadataField {
  label: string;
  value: string;
}

export interface UniversalSearchDocument {
  id: string;
  source: UniversalSearchSource;
  category: Exclude<UniversalSearchCategory, 'all'>;
  entityId: string;
  linkedNoteId?: string;
  title: string;
  code?: string;
  subtitle?: string;
  color?: string;
  updatedAt?: string;
  /** Plain text body (description + linked note / note body / calendar context) */
  bodyPlainText: string;
  /** Full searchable concatenation (title + code + metadata + body) */
  searchableText: string;
  /** Accent-stripped lowercase searchableText with 1:1 index mapping to searchableText */
  normalizedSearchable: string;
  /** Accent-stripped lowercase title */
  normalizedTitle: string;
  /** Rich HTML for AST-highlighted preview (for notes & linked Seguimiento) */
  previewHtml?: string;
  /** Structured metadata chips/rows for the detail preview header */
  metadataFields: UniversalSearchMetadataField[];
  /** Present when source === 'calendar' */
  calendarEntry?: CalendarDateEntry;
}

export interface SearchPositiveTerm {
  raw: string;
  normalized: string;
  exactPhrase: boolean;
}

export type BooleanQueryNode =
  | { type: 'term'; raw: string; normalized: string; exactPhrase: boolean }
  | { type: 'and'; left: BooleanQueryNode; right: BooleanQueryNode }
  | { type: 'or'; left: BooleanQueryNode; right: BooleanQueryNode }
  | { type: 'not'; operand: BooleanQueryNode };

export interface ParsedBooleanQuery {
  raw: string;
  ast: BooleanQueryNode | null;
  positiveTerms: SearchPositiveTerm[];
  hasBooleanOperators: boolean;
  hasExactPhrase: boolean;
  hasNegation: boolean;
  warning?: string;
}

export interface TextMatchRange {
  start: number;
  end: number;
  term: string;
}

export interface UniversalSearchResult {
  doc: UniversalSearchDocument;
  matchCount: number;
  firstMatch: TextMatchRange | null;
  matches: TextMatchRange[];
  snippetBefore: string;
  snippetMatch: string;
  snippetAfter: string;
  score: number;
}

/**
 * Strips combining diacritics and lowercases a string while preserving a 1:1 index map
 * back to original UTF-16 code units so highlight ranges align accurately with accented text.
 */
export function normalizeWithIndexMap(input: string): {
  normalized: string;
  origIndexForNorm: number[];
} {
  let normalized = '';
  const origIndexForNorm: number[] = [];

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    const stripped = ch
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    for (let j = 0; j < stripped.length; j += 1) {
      normalized += stripped[j];
      origIndexForNorm.push(i);
    }
  }

  return { normalized, origIndexForNorm };
}

export function normalizeSearchText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

type QueryToken =
  | { kind: 'LPAREN' }
  | { kind: 'RPAREN' }
  | { kind: 'AND' }
  | { kind: 'OR' }
  | { kind: 'NOT' }
  | { kind: 'TERM'; raw: string; exactPhrase: boolean };

function tokenizeBooleanQuery(rawQuery: string): {
  tokens: QueryToken[];
  unclosedQuote: boolean;
} {
  const tokens: QueryToken[] = [];
  let i = 0;
  let unclosedQuote = false;
  const len = rawQuery.length;

  while (i < len) {
    const ch = rawQuery[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === '(') {
      tokens.push({ kind: 'LPAREN' });
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({ kind: 'RPAREN' });
      i += 1;
      continue;
    }
    if (ch === '"') {
      i += 1;
      let phrase = '';
      while (i < len && rawQuery[i] !== '"') {
        phrase += rawQuery[i];
        i += 1;
      }
      if (i < len && rawQuery[i] === '"') {
        i += 1;
      } else {
        unclosedQuote = true;
      }
      const trimmed = phrase.trim();
      if (trimmed) {
        tokens.push({ kind: 'TERM', raw: trimmed, exactPhrase: true });
      }
      continue;
    }
    if (ch === '-' && i + 1 < len && !/\s/.test(rawQuery[i + 1])) {
      tokens.push({ kind: 'NOT' });
      i += 1;
      continue;
    }

    let word = '';
    while (i < len && !/[\s()"]/.test(rawQuery[i])) {
      word += rawQuery[i];
      i += 1;
    }
    if (!word) continue;

    // Uppercase boolean keywords avoid false positives on Spanish/English words like "or"/"and"
    if (word === 'AND' || word === '&&') {
      tokens.push({ kind: 'AND' });
    } else if (word === 'OR' || word === '||') {
      tokens.push({ kind: 'OR' });
    } else if (word === 'NOT') {
      tokens.push({ kind: 'NOT' });
    } else {
      tokens.push({ kind: 'TERM', raw: word, exactPhrase: false });
    }
  }

  return { tokens, unclosedQuote };
}

/**
 * Recursive-descent parser supporting:
 * - Exact phrases in double quotes: "quality gate"
 * - Uppercase boolean operators: AND, OR, NOT (and &&, ||, -negation)
 * - Implicit AND between adjacent terms: xcode 27.2 === xcode AND 27.2
 * - Parentheses grouping: ("QG1" OR "QG2") AND xcode
 */
export function parseBooleanSearchQuery(rawQuery: string): ParsedBooleanQuery {
  const raw = rawQuery || '';
  const { tokens, unclosedQuote } = tokenizeBooleanQuery(raw);
  if (tokens.length === 0) {
    return {
      raw,
      ast: null,
      positiveTerms: [],
      hasBooleanOperators: false,
      hasExactPhrase: false,
      hasNegation: false,
      ...(unclosedQuote ? { warning: 'Comillas sin cerrar' } : {}),
    };
  }

  let pos = 0;
  let unclosedParen = false;
  let hasBooleanOperators = false;
  let hasExactPhrase = false;
  let hasNegation = false;

  const peek = (): QueryToken | undefined => tokens[pos];
  const consume = (): QueryToken | undefined => tokens[pos++];

  const parseOr = (): BooleanQueryNode | null => {
    let left = parseAnd();
    while (peek()?.kind === 'OR') {
      consume();
      hasBooleanOperators = true;
      const right = parseAnd();
      if (left && right) {
        left = { type: 'or', left, right };
      } else if (right) {
        left = right;
      }
    }
    return left;
  };

  const canStartPrimary = (tok: QueryToken | undefined): boolean =>
    Boolean(tok && (tok.kind === 'TERM' || tok.kind === 'NOT' || tok.kind === 'LPAREN'));

  const parseAnd = (): BooleanQueryNode | null => {
    let left = parseNot();
    while (true) {
      if (peek()?.kind === 'AND') {
        consume();
        hasBooleanOperators = true;
        const right = parseNot();
        if (left && right) {
          left = { type: 'and', left, right };
        } else if (right) {
          left = right;
        }
      } else if (canStartPrimary(peek())) {
        // Implicit AND between adjacent terms
        const right = parseNot();
        if (left && right) {
          left = { type: 'and', left, right };
        } else if (right) {
          left = right;
        }
      } else {
        break;
      }
    }
    return left;
  };

  const parseNot = (): BooleanQueryNode | null => {
    if (peek()?.kind === 'NOT') {
      consume();
      hasNegation = true;
      const operand = parseNot();
      if (!operand) return null;
      return { type: 'not', operand };
    }
    return parsePrimary();
  };

  const parsePrimary = (): BooleanQueryNode | null => {
    const tok = peek();
    if (!tok) return null;
    if (tok.kind === 'LPAREN') {
      consume();
      const inner = parseOr();
      if (peek()?.kind === 'RPAREN') {
        consume();
      } else {
        unclosedParen = true;
      }
      return inner;
    }
    if (tok.kind === 'TERM') {
      consume();
      const normalized = normalizeSearchText(tok.raw);
      if (!normalized) return null;
      if (tok.exactPhrase) hasExactPhrase = true;
      return {
        type: 'term',
        raw: tok.raw,
        normalized,
        exactPhrase: tok.exactPhrase,
      };
    }
    // Stray RPAREN or dangling operator — skip safely
    consume();
    return null;
  };

  const ast = parseOr();

  // Collect deduplicated positive terms (excluding terms inside NOT branches)
  const seen = new Set<string>();
  const positiveTerms: SearchPositiveTerm[] = [];
  const collectPositive = (node: BooleanQueryNode | null, negated: boolean) => {
    if (!node) return;
    if (node.type === 'not') {
      collectPositive(node.operand, !negated);
      return;
    }
    if (node.type === 'and' || node.type === 'or') {
      collectPositive(node.left, negated);
      collectPositive(node.right, negated);
      return;
    }
    if (!negated) {
      const key = `${node.exactPhrase ? 'P:' : 'T:'}${node.normalized}`;
      if (!seen.has(key)) {
        seen.add(key);
        positiveTerms.push({
          raw: node.raw,
          normalized: node.normalized,
          exactPhrase: node.exactPhrase,
        });
      }
    }
  };
  collectPositive(ast, false);

  const warning = unclosedQuote
    ? 'Comillas sin cerrar'
    : unclosedParen
    ? 'Paréntesis sin cerrar'
    : undefined;

  return {
    raw,
    ast,
    positiveTerms,
    hasBooleanOperators,
    hasExactPhrase,
    hasNegation,
    ...(warning ? { warning } : {}),
  };
}

export function evaluateAstOnText(node: BooleanQueryNode, normalizedText: string): boolean {
  switch (node.type) {
    case 'term':
      return normalizedText.includes(node.normalized);
    case 'and':
      return (
        evaluateAstOnText(node.left, normalizedText) &&
        evaluateAstOnText(node.right, normalizedText)
      );
    case 'or':
      return (
        evaluateAstOnText(node.left, normalizedText) ||
        evaluateAstOnText(node.right, normalizedText)
      );
    case 'not':
      return !evaluateAstOnText(node.operand, normalizedText);
  }
}

/**
 * Unified boolean + accent-insensitive text matcher shared by both
 * Notas (Universal Search) and Planificación/Cronograma (Table Hierarchy Filter).
 * Supports AND (implicit/explicit), OR, NOT / -term, "exact phrases", and (parentheses).
 */
export function matchesBooleanSearchQuery(rawText: string, rawQuery: string): boolean {
  const trimmed = rawQuery.trim();
  if (!trimmed) return false;
  const parsed = parseBooleanSearchQuery(trimmed);
  if (!parsed.ast) return false;
  return evaluateAstOnText(parsed.ast, normalizeSearchText(rawText));
}

/**
 * Finds all non-overlapping occurrences of positive terms in `text` (accent & case insensitive),
 * returning exact character ranges `[start, end]` in the original `text` sorted in document order.
 */
export function findTextMatchesForTerms(
  text: string,
  positiveTerms: readonly SearchPositiveTerm[]
): TextMatchRange[] {
  if (!text || positiveTerms.length === 0) return [];
  const { normalized, origIndexForNorm } = normalizeWithIndexMap(text);
  if (!normalized) return [];

  // Sort longer phrases first so exact phrases win over shorter overlapping sub-terms
  const sortedTerms = [...positiveTerms].sort(
    (a, b) => b.normalized.length - a.normalized.length
  );

  const rawRanges: TextMatchRange[] = [];
  for (const term of sortedTerms) {
    const needle = term.normalized;
    if (!needle) continue;
    let searchFrom = 0;
    while (searchFrom <= normalized.length - needle.length) {
      const idx = normalized.indexOf(needle, searchFrom);
      if (idx === -1) break;
      const origStart = origIndexForNorm[idx];
      const lastNormIdx = idx + needle.length - 1;
      const origEnd =
        lastNormIdx + 1 < origIndexForNorm.length
          ? origIndexForNorm[lastNormIdx + 1]
          : text.length;
      if (origEnd > origStart) {
        rawRanges.push({ start: origStart, end: origEnd, term: term.raw });
      }
      searchFrom = idx + needle.length;
    }
  }

  if (rawRanges.length === 0) return [];
  rawRanges.sort((a, b) => a.start - b.start || b.end - a.end);

  // Merge/deduplicate overlapping matches keeping earliest/longest first
  const merged: TextMatchRange[] = [];
  for (const r of rawRanges) {
    const prev = merged[merged.length - 1];
    if (!prev || r.start >= prev.end) {
      merged.push(r);
    }
  }
  return merged;
}

/**
 * Builds a unified, deduplicated in-memory search index across:
 * 1. Planning entities (Releases, Projects, Tasks, Milestones) — merging each entity's
 *    linked FreeNote directly into its document (zero duplication).
 * 2. Standalone Free Notes (unlinked notes).
 * 3. Calendar entries (detected dates, QGs, releases, #tags).
 */
export function buildUniversalSearchIndex(params: {
  releases: readonly Release[];
  projects: readonly GanttProject[];
  items: readonly ComputedGanttItem[];
  notes: readonly FreeNote[];
  calendarEntries: readonly CalendarDateEntry[];
}): UniversalSearchDocument[] {
  const { releases, projects, items, notes, calendarEntries } = params;
  const linkedMap = buildLinkedNoteLookupMap(notes);
  const releaseById = new Map(releases.map((r) => [r.id, r]));
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const consumedNoteIds = new Set<string>();
  const docs: UniversalSearchDocument[] = [];

  const makeDoc = (
    partial: Omit<
      UniversalSearchDocument,
      'searchableText' | 'normalizedSearchable' | 'normalizedTitle'
    >
  ): UniversalSearchDocument => {
    const hashTagsMeta = (partial.metadataFields || [])
      .filter((m) => m.label === 'Tags' && m.value.trim().length > 0)
      .map((m) => m.value)
      .join(' ');
    const searchableText = [
      partial.code || '',
      partial.title,
      partial.bodyPlainText,
      hashTagsMeta,
    ]
      .filter(Boolean)
      .join('\n');
    return {
      ...partial,
      searchableText,
      normalizedSearchable: normalizeSearchText(searchableText),
      normalizedTitle: normalizeSearchText(`${partial.code || ''} ${partial.title}`),
    };
  };

  // 1. Releases
  for (const rel of releases) {
    const linkedNote = resolveLinkedNoteForEntity(linkedMap, 'release', rel.id, rel.linkedNoteId);
    if (linkedNote) consumedNoteIds.add(linkedNote.id);
    const notePlain = linkedNote ? extractPlainTextFromNoteHtml(linkedNote.contentHtml) : '';
    const meta: UniversalSearchMetadataField[] = [{ label: 'Código', value: rel.code }];
    if (rel.milestones?.length) {
      meta.push({
        label: 'Hitos',
        value: rel.milestones.map((m) => `${m.code || m.name} (${m.date})`).join(', '),
      });
    }
    if (linkedNote?.tags?.length) {
      meta.push({ label: 'Tags', value: linkedNote.tags.map((t) => `#${t}`).join(' ') });
    }
    docs.push(
      makeDoc({
        id: `rel:${rel.id}`,
        source: 'release',
        category: 'planning',
        entityId: rel.id,
        linkedNoteId: linkedNote?.id,
        title: rel.name || rel.code,
        code: rel.code,
        subtitle: linkedNote ? 'Release · Con nota de seguimiento' : 'Release',
        color: rel.color,
        updatedAt: linkedNote?.updatedAt,
        bodyPlainText: notePlain,
        previewHtml: linkedNote?.contentHtml,
        metadataFields: meta,
      })
    );
  }

  // 2. Projects
  projects.forEach((proj, idx) => {
    const linkedNote = resolveLinkedNoteForEntity(linkedMap, 'project', proj.id, proj.linkedNoteId);
    if (linkedNote) consumedNoteIds.add(linkedNote.id);
    const notePlain = linkedNote ? extractPlainTextFromNoteHtml(linkedNote.contentHtml) : '';
    const ticket = resolveEntityTicketCode(proj);
    const code = ticket || `P${proj.projectIndex ?? idx + 1}`;
    const rel = proj.releaseId ? releaseById.get(proj.releaseId) : undefined;
    const meta: UniversalSearchMetadataField[] = [];
    const projTicketType = detectElementTicketType(proj.name);
    if (projTicketType) meta.push({ label: 'Tipo Ticket', value: projTicketType });
    if (rel) meta.push({ label: 'Release', value: rel.code });
    if (proj.platform) meta.push({ label: 'Plataforma', value: proj.platform });
    if (typeof proj.alertLevel === 'number' && proj.alertLevel > 0) {
      meta.push({ label: 'Alerta', value: `Nivel ${proj.alertLevel}` });
    }
    if (proj.tags?.length) {
      meta.push({ label: 'Etiquetas', value: proj.tags.join(', ') });
    }
    if (linkedNote?.tags?.length) {
      meta.push({ label: 'Tags', value: linkedNote.tags.map((t) => `#${t}`).join(' ') });
    }
    const bodyPlainText = [proj.description || '', notePlain].filter(Boolean).join('\n');
    const previewHtml =
      linkedNote?.contentHtml ||
      (proj.description ? `<p>${proj.description.replace(/</g, '&lt;')}</p>` : undefined);

    docs.push(
      makeDoc({
        id: `proj:${proj.id}`,
        source: 'project',
        category: 'planning',
        entityId: proj.id,
        linkedNoteId: linkedNote?.id,
        title: proj.name,
        code,
        subtitle: rel ? `Proyecto · ${rel.code}` : 'Proyecto',
        color: proj.color,
        updatedAt: linkedNote?.updatedAt,
        bodyPlainText,
        previewHtml,
        metadataFields: meta,
      })
    );
  });

  // 3. Tasks & Milestones
  for (const item of items) {
    const linkedNote = resolveLinkedNoteForEntity(linkedMap, 'task', item.id, item.linkedNoteId);
    if (linkedNote) consumedNoteIds.add(linkedNote.id);
    const notePlain = linkedNote ? extractPlainTextFromNoteHtml(linkedNote.contentHtml) : '';
    const ticket = resolveEntityTicketCode(item);
    const code = ticket || item.displayId || (item.taskIndex ? `T${item.taskIndex}` : undefined);
    const parentProj = item.projectId ? projectById.get(item.projectId) : undefined;
    const rel = item.releaseId
      ? releaseById.get(item.releaseId)
      : parentProj?.releaseId
      ? releaseById.get(parentProj.releaseId)
      : undefined;

    const meta: UniversalSearchMetadataField[] = [];
    const itemTicketType = detectElementTicketType(item.name);
    if (itemTicketType) meta.push({ label: 'Tipo Ticket', value: itemTicketType });
    if (parentProj) meta.push({ label: 'Proyecto', value: parentProj.name });
    if (rel) meta.push({ label: 'Release', value: rel.code });
    if (item.startDate || item.endDate) {
      meta.push({
        label: 'Fechas',
        value:
          item.type === 'milestone'
            ? item.startDate
            : `${item.startDate} → ${item.endDate}`,
      });
    }
    if (item.assignee) meta.push({ label: 'Equipo / Asignado', value: item.assignee });
    if (item.platform) meta.push({ label: 'Plataforma', value: item.platform });
    if (item.tags?.length) meta.push({ label: 'Etiquetas', value: item.tags.join(', ') });
    if (linkedNote?.tags?.length) {
      meta.push({ label: 'Tags', value: linkedNote.tags.map((t) => `#${t}`).join(' ') });
    }

    const bodyPlainText = [item.notes || '', notePlain].filter(Boolean).join('\n');
    const previewHtml =
      linkedNote?.contentHtml ||
      (item.notes ? `<p>${item.notes.replace(/</g, '&lt;')}</p>` : undefined);

    docs.push(
      makeDoc({
        id: `item:${item.id}`,
        source: item.type === 'milestone' ? 'milestone' : 'task',
        category: 'planning',
        entityId: item.id,
        linkedNoteId: linkedNote?.id,
        title: item.name,
        code,
        subtitle: parentProj
          ? `${item.type === 'milestone' ? 'Hito' : 'Tarea'} · ${parentProj.name}`
          : item.type === 'milestone'
          ? 'Hito'
          : 'Tarea',
        color: getItemEffectiveColor(item),
        updatedAt: linkedNote?.updatedAt,
        bodyPlainText,
        previewHtml,
        metadataFields: meta,
      })
    );
  }

  // 4. Standalone Free Notes (unlinked notes, or linked notes whose entity no longer exists)
  for (const note of notes) {
    if (consumedNoteIds.has(note.id)) continue;
    const plain = extractPlainTextFromNoteHtml(note.contentHtml);
    const meta: UniversalSearchMetadataField[] = [{ label: 'Carpeta', value: note.folder }];
    if (note.tags.length > 0) {
      meta.push({ label: 'Tags', value: note.tags.map((t) => `#${t}`).join(' ') });
    }
    docs.push(
      makeDoc({
        id: `note:${note.id}`,
        source: 'note',
        category: 'notes',
        entityId: note.id,
        linkedNoteId: note.id,
        title: note.title.trim() || 'Nota sin título',
        subtitle: `Nota · ${note.folder}`,
        updatedAt: note.updatedAt,
        bodyPlainText: plain,
        previewHtml: note.contentHtml,
        metadataFields: meta,
      })
    );
  }

  // 5. Calendar entries (dates, QGs, releases, #tags)
  const notesById = new Map<string, FreeNote>(notes.map((n) => [n.id, n]));
  for (const entry of calendarEntries) {
    const calEntityType = entry.entityType === 'milestone' ? 'task' : entry.entityType;
    const calLinkedNote =
      notesById.get(entry.entityId) ??
      resolveLinkedNoteForEntity(linkedMap, calEntityType, entry.entityId) ??
      (entry.projectId
        ? resolveLinkedNoteForEntity(linkedMap, 'project', entry.projectId)
        : undefined);
    const meta: UniversalSearchMetadataField[] = [
      { label: 'Fecha', value: entry.isoDate },
      { label: 'Elemento', value: `${entry.entityCode} · ${entry.entityName}` },
      { label: 'Origen', value: entry.source },
    ];
    if (entry.qgCode) meta.push({ label: 'Quality Gate', value: `${entry.qgCode} ${entry.qgLabel || ''}`.trim() });
    if (entry.releaseCode) meta.push({ label: 'Release', value: entry.releaseCode });
    if (entry.hashtags?.length) {
      meta.push({ label: 'Tags', value: entry.hashtags.map((t) => `#${t}`).join(' ') });
    }
    docs.push(
      makeDoc({
        id: `cal:${entry.id}`,
        source: 'calendar',
        category: 'calendar',
        entityId: entry.entityId,
        linkedNoteId: calLinkedNote?.id,
        title: entry.qgCode
          ? `${entry.qgCode} · ${entry.entityName}`
          : `${entry.rawText} · ${entry.entityName}`,
        code: entry.isoDate,
        subtitle: `Calendario · ${entry.entityCode}`,
        color: entry.projectColor,
        bodyPlainText: entry.contextText,
        metadataFields: meta,
        calendarEntry: entry,
      })
    );
  }

  return docs;
}

function buildSnippetAroundRange(
  text: string,
  range: TextMatchRange | null,
  contextChars = 48
): { snippetBefore: string; snippetMatch: string; snippetAfter: string } {
  const cleanText = text.replace(/\s+/g, ' ').trim();
  if (!cleanText) {
    return { snippetBefore: '', snippetMatch: '', snippetAfter: '' };
  }
  if (!range) {
    return {
      snippetBefore: cleanText.slice(0, 120) + (cleanText.length > 120 ? '…' : ''),
      snippetMatch: '',
      snippetAfter: '',
    };
  }
  const start = Math.max(0, Math.min(range.start, text.length));
  const end = Math.max(start, Math.min(range.end, text.length));
  const leftStart = Math.max(0, start - contextChars);
  const rightEnd = Math.min(text.length, end + contextChars);

  const before = (leftStart > 0 ? '…' : '') + text.slice(leftStart, start).replace(/\s+/g, ' ');
  const match = text.slice(start, end).replace(/\s+/g, ' ');
  const after = text.slice(end, rightEnd).replace(/\s+/g, ' ') + (rightEnd < text.length ? '…' : '');
  return { snippetBefore: before, snippetMatch: match, snippetAfter: after };
}

/**
 * Executes a universal boolean search over the pre-built index.
 * When `rawQuery` is empty, returns all documents in the selected category (Notational Velocity style).
 */
export function executeUniversalSearch(
  index: readonly UniversalSearchDocument[],
  rawQuery: string,
  category:
    | UniversalSearchCategory
    | readonly UniversalSearchSourceCategory[]
    | ReadonlySet<UniversalSearchSourceCategory> = 'all'
): {
  parsed: ParsedBooleanQuery;
  results: UniversalSearchResult[];
  totalOccurrences: number;
  countsByCategory: Record<UniversalSearchCategory, number>;
} {
  const parsed = parseBooleanSearchQuery(rawQuery);
  const countsByCategory: Record<UniversalSearchCategory, number> = {
    all: 0,
    planning: 0,
    notes: 0,
    calendar: 0,
  };

  const matchedAll: UniversalSearchResult[] = [];

  for (const doc of index) {
    if (!parsed.ast) {
      countsByCategory.all += 1;
      countsByCategory[doc.category] += 1;
      const previewSource = doc.bodyPlainText || doc.subtitle || '';
      const snippet = buildSnippetAroundRange(previewSource, null);
      matchedAll.push({
        doc,
        matchCount: 0,
        firstMatch: null,
        matches: [],
        ...snippet,
        score: doc.updatedAt ? Date.parse(doc.updatedAt) || 0 : 0,
      });
      continue;
    }

    if (!evaluateAstOnText(parsed.ast, doc.normalizedSearchable)) {
      continue;
    }

    countsByCategory.all += 1;
    countsByCategory[doc.category] += 1;

    const matches = findTextMatchesForTerms(doc.searchableText, parsed.positiveTerms);
    const firstMatch = matches[0] ?? null;

    // Snippet priority:
    // 1. Body text match -> snippet strictly from bodyPlainText
    // 2. Title/code match (without body match) -> no redundant snippet mixing title + metadata
    // 3. Metadata match (when neither body nor title matched) -> snippet strictly from metadataFields
    const bodyMatches = findTextMatchesForTerms(doc.bodyPlainText, parsed.positiveTerms);
    const titleMatches = findTextMatchesForTerms(
      `${doc.code ? `${doc.code} ` : ''}${doc.title}`,
      parsed.positiveTerms
    );
    let snippet: { snippetBefore: string; snippetMatch: string; snippetAfter: string };
    if (bodyMatches.length > 0) {
      snippet = buildSnippetAroundRange(doc.bodyPlainText, bodyMatches[0]);
    } else if (titleMatches.length > 0) {
      snippet = { snippetBefore: '', snippetMatch: '', snippetAfter: '' };
    } else {
      const metaText = doc.metadataFields.map((f) => `${f.label}: ${f.value}`).join(' · ');
      const metaMatches = findTextMatchesForTerms(metaText, parsed.positiveTerms);
      snippet =
        metaMatches.length > 0
          ? buildSnippetAroundRange(metaText, metaMatches[0])
          : { snippetBefore: '', snippetMatch: '', snippetAfter: '' };
    }

    // Notational Velocity-inspired ranking: exact title/code match > prefix > body match count
    let score = matches.length * 10;
    for (const t of parsed.positiveTerms) {
      if (doc.normalizedTitle === t.normalized) score += 200;
      else if (doc.normalizedTitle.startsWith(t.normalized)) score += 120;
      else if (doc.normalizedTitle.includes(t.normalized)) score += 60;
    }
    if (doc.source === 'note' || doc.linkedNoteId) score += 5;

    matchedAll.push({
      doc,
      matchCount: matches.length,
      firstMatch,
      matches,
      ...snippet,
      score,
    });
  }

  let filtered: UniversalSearchResult[];
  if (category === 'all') {
    filtered = matchedAll;
  } else if (typeof category === 'string') {
    filtered = matchedAll.filter((r) => r.doc.category === category);
  } else {
    const allowedSet =
      category instanceof Set ? category : new Set<UniversalSearchSourceCategory>(category);
    filtered =
      allowedSet.size === 0
        ? []
        : allowedSet.size >= ALL_UNIVERSAL_SEARCH_CATEGORIES.length
        ? matchedAll
        : matchedAll.filter((r) => allowedSet.has(r.doc.category));
  }

  if (parsed.ast) {
    filtered.sort((a, b) => b.score - a.score || a.doc.title.localeCompare(b.doc.title));
  }

  const totalOccurrences = filtered.reduce((sum, r) => sum + r.matchCount, 0);

  return {
    parsed,
    results: filtered,
    totalOccurrences,
    countsByCategory,
  };
}
