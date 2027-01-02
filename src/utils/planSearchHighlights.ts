import type { ComputedGanttItem, Developer, GanttProject, Release } from '../types/gantt';
import type { FreeNote } from '../types/notes';
import type { GanttSearchFieldsConfig } from '../components/SearchFilterBar';
import {
  findTextMatchesForTerms,
  normalizeSearchText,
  parseBooleanSearchQuery,
  type SearchPositiveTerm,
} from './universalSearchEngine';
import {
  extractPlainTextFromNoteHtml,
  resolveLinkedNoteForEntity,
} from './notesEngine';
import {
  cleanTagLabel,
  getUnifiedEntityTags,
  mergeTagsPreservingCase,
  splitQueryHashtags,
} from './tagEngine';
import { getUnifiedStatusNote, resolveEntityTicketCode } from './ganttEngine';

export type PlanSearchMatchField =
  | 'name'
  | 'displayId'
  | 'assignee'
  | 'description'
  | 'statusComments'
  | 'tags';

export interface PlanSearchOccurrenceItem {
  field: PlanSearchMatchField;
  fieldLabel: string;
  snippet: string;
  matchText: string;
  /** 0-based index of this occurrence inside the linked note's plain text (for jumping in Detalle) */
  matchIndexInNote?: number;
}

export interface EntitySearchMatchSummary {
  totalCount: number;
  seguimientoMatchCount: number;
  bestSeguimientoSnippet?: string;
  matchedFields: PlanSearchMatchField[];
  occurrences: PlanSearchOccurrenceItem[];
}

const FIELD_LABELS: Record<PlanSearchMatchField, string> = {
  name: 'Nombre',
  displayId: 'Código',
  assignee: 'Equipo',
  description: 'Descripción',
  statusComments: 'Seguimiento',
  tags: 'Etiqueta',
};

/**
 * Builds the unified list of highlightable terms from Planificación's search bar:
 * - Positive free-text terms/phrases from `searchQuery`
 * - Exact `#tag` tokens typed in `searchQuery`
 * - Selected multi-tag chips (`selectedTags`) and legacy `singleTag`
 */
export function buildPlanHighlightTerms(
  searchQuery?: string | null,
  selectedTags?: readonly string[],
  singleTag?: string | null
): SearchPositiveTerm[] {
  const { tagTokens, textQuery } = splitQueryHashtags(searchQuery);
  const terms: SearchPositiveTerm[] = [];
  const seen = new Set<string>();

  const pushTerm = (raw: string, exactPhrase = false) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const normalized = normalizeSearchText(trimmed);
    if (!normalized || seen.has(normalized)) return;
    seen.add(normalized);
    terms.push({ raw: trimmed, normalized, exactPhrase });
  };

  if (textQuery) {
    const parsed = parseBooleanSearchQuery(textQuery);
    for (const t of parsed.positiveTerms) {
      pushTerm(t.raw, t.exactPhrase);
    }
  }

  const allTags = mergeTagsPreservingCase(
    singleTag && singleTag !== 'all' ? [singleTag] : undefined,
    selectedTags,
    tagTokens
  );
  for (const tag of allTags) {
    const clean = cleanTagLabel(tag);
    if (!clean) continue;
    pushTerm(`#${clean}`, true);
  }

  return terms;
}

/**
 * Builds a single-line snippet centered around `[matchStart, matchEnd]` in `text`.
 */
export function buildCenteredSnippetAroundRange(
  text: string,
  matchStart: number,
  matchEnd: number,
  radius = 56
): string {
  const normalizedSpaces = text.replace(/\s+/g, ' ');
  if (normalizedSpaces.length <= radius * 2 + 20) return normalizedSpaces.trim();

  // Map original indices cleanly if whitespace collapsed, or use raw slicing when similar
  const safeStart = Math.max(0, Math.min(matchStart, text.length));
  const safeEnd = Math.max(safeStart, Math.min(matchEnd, text.length));
  const sliceStart = Math.max(0, safeStart - radius);
  const sliceEnd = Math.min(text.length, safeEnd + radius);
  const raw = text.slice(sliceStart, sliceEnd).replace(/\s+/g, ' ').trim();
  const prefix = sliceStart > 0 ? '…' : '';
  const suffix = sliceEnd < text.length ? '…' : '';
  return `${prefix}${raw}${suffix}`;
}

/**
 * Splits `text` into highlighted and non-highlighted segments for rendering `<mark>`.
 */
export function splitHighlightedSegments(
  text: string,
  terms: readonly SearchPositiveTerm[]
): Array<{ text: string; highlight: boolean }> {
  if (!text || terms.length === 0) return [{ text: text || '', highlight: false }];
  const ranges = findTextMatchesForTerms(text, terms);
  if (ranges.length === 0) return [{ text, highlight: false }];
  const out: Array<{ text: string; highlight: boolean }> = [];
  let cursor = 0;
  for (const r of ranges) {
    if (r.start > cursor) {
      out.push({ text: text.slice(cursor, r.start), highlight: false });
    }
    out.push({ text: text.slice(r.start, r.end), highlight: true });
    cursor = r.end;
  }
  if (cursor < text.length) {
    out.push({ text: text.slice(cursor), highlight: false });
  }
  return out;
}

/**
 * Collects all searchable occurrences for a Release, Project, or Task/Milestone so Planificación
 * can highlight visible cells, show a hybrid chip when matches live in hidden columns (e.g. Seguimiento
 * in Dividida/Gantt mode), and populate the occurrences popover with 1-click jump to Detalle.
 */
export function collectEntitySearchMatches(params: {
  entityType: 'release' | 'project' | 'task';
  release?: Release;
  project?: GanttProject;
  item?: ComputedGanttItem;
  displayId?: string;
  linkedNotesMap?: Map<string, FreeNote>;
  developers?: readonly Developer[];
  highlightTerms: readonly SearchPositiveTerm[];
  searchFields?: GanttSearchFieldsConfig;
  maxNoteOccurrences?: number;
}): EntitySearchMatchSummary {
  const {
    entityType,
    release,
    project,
    item,
    displayId,
    linkedNotesMap,
    developers,
    highlightTerms,
    searchFields,
    maxNoteOccurrences = 6,
  } = params;

  const empty: EntitySearchMatchSummary = {
    totalCount: 0,
    seguimientoMatchCount: 0,
    matchedFields: [],
    occurrences: [],
  };
  if (highlightTerms.length === 0) return empty;

  const occurrences: PlanSearchOccurrenceItem[] = [];
  const matchedFieldSet = new Set<PlanSearchMatchField>();
  let totalCount = 0;
  let seguimientoMatchCount = 0;
  let bestSeguimientoSnippet: string | undefined;

  const inspectField = (
    field: PlanSearchMatchField,
    rawText?: string | null,
    isNoteBody = false
  ) => {
    const text = (rawText || '').trim();
    if (!text) return;
    const ranges = findTextMatchesForTerms(text, highlightTerms);
    if (ranges.length === 0) return;

    matchedFieldSet.add(field);
    totalCount += ranges.length;

    if (isNoteBody) {
      seguimientoMatchCount += ranges.length;
      if (!bestSeguimientoSnippet) {
        bestSeguimientoSnippet = buildCenteredSnippetAroundRange(
          text,
          ranges[0].start,
          ranges[0].end,
          58
        );
      }
      ranges.slice(0, maxNoteOccurrences).forEach((r, idx) => {
        occurrences.push({
          field,
          fieldLabel: FIELD_LABELS[field],
          snippet: buildCenteredSnippetAroundRange(text, r.start, r.end, 52),
          matchText: text.slice(r.start, r.end),
          matchIndexInNote: idx,
        });
      });
    } else {
      const r = ranges[0];
      occurrences.push({
        field,
        fieldLabel: FIELD_LABELS[field],
        snippet: buildCenteredSnippetAroundRange(text, r.start, r.end, 48),
        matchText: text.slice(r.start, r.end),
      });
    }
  };

  if (entityType === 'release' && release) {
    if (!searchFields || searchFields.name) inspectField('name', release.name);
    if (!searchFields || searchFields.displayId || searchFields.name) {
      inspectField('displayId', release.code);
    }
    const linked = resolveLinkedNoteForEntity(linkedNotesMap, 'release', release.id, release.linkedNoteId);
    const plainNote = linked ? extractPlainTextFromNoteHtml(linked.contentHtml) : '';
    if (!searchFields || searchFields.statusComments) {
      inspectField('statusComments', plainNote, true);
    }
    const unifiedTags = getUnifiedEntityTags({
      entityType: 'release',
      structuredTags: release.tags,
      linkedNote: linked,
    });
    const tagLine = unifiedTags.map((t) => `#${t}`).join(' ');
    if (tagLine) {
      const tagMatches = findTextMatchesForTerms(tagLine, highlightTerms);
      if (tagMatches.length > 0 && !matchedFieldSet.has('statusComments')) {
        inspectField('tags', tagLine);
      }
    }
  } else if (entityType === 'project' && project) {
    if (!searchFields || searchFields.name) inspectField('name', project.name);
    const code = resolveEntityTicketCode(project) || displayId;
    if (!searchFields || searchFields.displayId || searchFields.name) {
      inspectField('displayId', code);
    }
    if (!searchFields || searchFields.description) {
      inspectField('description', project.description);
    }
    const linked = resolveLinkedNoteForEntity(linkedNotesMap, 'project', project.id, project.linkedNoteId);
    const plainNote = linked
      ? extractPlainTextFromNoteHtml(linked.contentHtml)
      : getUnifiedStatusNote(project.statusComments).text;
    if (!searchFields || searchFields.statusComments) {
      inspectField('statusComments', plainNote, true);
    }
    const unifiedTags = getUnifiedEntityTags({
      entityType: 'project',
      structuredTags: project.tags,
      descriptionOrNotes: project.description,
      linkedNote: linked,
      developerIds: project.developerIds,
      developers,
    });
    const tagLine = unifiedTags.map((t) => `#${t}`).join(' ');
    if (tagLine && !matchedFieldSet.has('statusComments') && !matchedFieldSet.has('description')) {
      inspectField('tags', tagLine);
    }
  } else if (entityType === 'task' && item) {
    if (!searchFields || searchFields.name) inspectField('name', item.name);
    const code = resolveEntityTicketCode(item) || displayId || item.displayId;
    if (!searchFields || searchFields.displayId || searchFields.name) {
      inspectField('displayId', code);
    }
    if (!searchFields || searchFields.assignee) {
      inspectField('assignee', item.assignee);
    }
    if (!searchFields || searchFields.description) {
      inspectField('description', item.notes);
    }
    const linked = resolveLinkedNoteForEntity(linkedNotesMap, 'task', item.id, item.linkedNoteId);
    const plainNote = linked
      ? extractPlainTextFromNoteHtml(linked.contentHtml)
      : getUnifiedStatusNote(item.statusComments).text;
    if (!searchFields || searchFields.statusComments) {
      inspectField('statusComments', plainNote, true);
    }
    const unifiedTags = getUnifiedEntityTags({
      entityType: 'task',
      structuredTags: item.tags,
      descriptionOrNotes: item.notes,
      linkedNote: linked,
    });
    const tagLine = unifiedTags.map((t) => `#${t}`).join(' ');
    if (tagLine && !matchedFieldSet.has('statusComments') && !matchedFieldSet.has('description')) {
      inspectField('tags', tagLine);
    }
  }

  return {
    totalCount,
    seguimientoMatchCount,
    bestSeguimientoSnippet,
    matchedFields: Array.from(matchedFieldSet),
    occurrences,
  };
}
