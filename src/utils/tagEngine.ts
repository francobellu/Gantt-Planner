import type { Developer, GanttItem, GanttProject, Release } from '../types/gantt';
import type { FreeNote } from '../types/notes';
import {
  buildLinkedNoteLookupMap,
  extractPlainTextFromNoteHtml,
  resolveLinkedNoteForEntity,
} from './notesEngine';
import {
  type InlineRichToken,
  normalizeReleaseTagToCanonical,
  tokenizeRichInlineText,
} from './dateDetector';

export type TagOrigin = 'system' | 'structured' | 'inline';
export type AutoDetectedTagKind = InlineRichToken['kind'];

export interface AutoDetectedTagItem {
  tag: string;
  kind: AutoDetectedTagKind;
  rawText: string;
}

export interface TagCatalogUsage {
  kind: 'release' | 'project' | 'task' | 'milestone' | 'note';
  id: string;
  label: string;
  isHidden?: boolean;
  origins: TagOrigin[];
}

export interface TagCatalogEntry {
  tag: string;
  key: string;
  isSystem: boolean;
  isDeveloperTag?: boolean;
  developerId?: string;
  autoKind?: AutoDetectedTagKind;
  origins: TagOrigin[];
  usageCount: number;
  usages: TagCatalogUsage[];
}

/**
 * Converts a developer's display name into a valid, canonical system #hashtag label (without `#`).
 * Spaces become `_`, disallowed punctuation is stripped, and leading non-letters get a `dev_` prefix.
 * Examples: "Ana López" -> "Ana_López", "Franco" -> "Franco".
 */
export function formatDeveloperSystemTag(name?: string | null): string {
  const cleaned = String(name || '')
    .trim()
    .replace(/^#+/, '')
    .replace(/\s+/g, '_')
    .replace(/[^A-Za-zÀ-ÿ0-9_-]/g, '')
    .replace(/_+/g, '_')
    .replace(/^[_-]+|[_-]+$/g, '');
  if (!cleaned) return '';
  return /^[A-Za-zÀ-ÿ]/.test(cleaned) ? cleaned : `dev_${cleaned}`;
}

/** Resolves deduplicated system tag labels for a project's assigned developerIds. */
export function resolveProjectDeveloperTags(
  developerIds?: readonly string[],
  developers?: readonly Developer[]
): string[] {
  if (!developerIds?.length || !developers?.length) return [];
  const devById = new Map(developers.map((d) => [d.id, d]));
  const tags: string[] = [];
  const seen = new Set<string>();
  for (const id of developerIds) {
    const dev = devById.get(id);
    if (!dev) continue;
    const tag = formatDeveloperSystemTag(dev.name);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      tags.push(tag);
    }
  }
  return tags;
}

/** Strips leading # chars and whitespace while preserving original casing. */
export function cleanTagLabel(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .replace(/^#+/, '')
    .trim();
}

/** Canonical case-insensitive key for deduplicating and comparing tags. */
export function normalizeTagKey(raw?: string | null): string {
  return cleanTagLabel(raw).toLowerCase();
}

const INLINE_HASHTAG_RE = /(^|[\s([{"'«,:;])#([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9_-]*)/g;

/**
 * Extracts inline #hashtags from plain text.
 * Ignores bare hex colors (#0C0C09, #fff), numbers-only (#123), and mid-word hashes (URLs/anchors).
 */
export function extractInlineHashtagsFromText(text?: string | null): string[] {
  if (!text) return [];
  const seen = new Map<string, string>();
  INLINE_HASHTAG_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = INLINE_HASHTAG_RE.exec(text)) !== null) {
    const label = match[2];
    if (!label) continue;
    const key = label.toLowerCase();
    if (!seen.has(key)) {
      seen.set(key, label);
    }
  }
  return Array.from(seen.values());
}

/** Extracts inline #hashtags from a note's HTML content safely via plain-text stripping. */
export function extractInlineHashtagsFromHtml(html?: string | null): string[] {
  if (!html) return [];
  const plain = extractPlainTextFromNoteHtml(html);
  return extractInlineHashtagsFromText(plain);
}

/**
 * Extracts all auto-detected inline tokens (release, qg, date, hashtag) from plain text
 * using the exact same tokenizer as the editor (`tokenizeRichInlineText`).
 */
export function extractAutoDetectedTagsFromText(text?: string | null): AutoDetectedTagItem[] {
  if (!text) return [];
  const seen = new Set<string>();
  const out: AutoDetectedTagItem[] = [];
  for (const tok of tokenizeRichInlineText(text)) {
    const label =
      tok.kind === 'date'
        ? tok.match.isoDate
        : tok.kind === 'hashtag'
        ? tok.match.tag
        : tok.match.canonicalCode;
    const cleaned = cleanTagLabel(label);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ tag: cleaned, kind: tok.kind, rawText: tok.match.rawText });
  }
  return out;
}

/** Extracts all auto-detected inline tokens (release, qg, date, hashtag) from note HTML. */
export function extractAutoDetectedTagsFromHtml(html?: string | null): AutoDetectedTagItem[] {
  if (!html) return [];
  const plain = extractPlainTextFromNoteHtml(html);
  return extractAutoDetectedTagsFromText(plain);
}

/** Deduplicates a list of tags case-insensitively while preserving the first-seen casing. */
export function mergeTagsPreservingCase(
  ...lists: Array<readonly (string | undefined | null)[] | undefined>
): string[] {
  const seen = new Map<string, string>();
  for (const list of lists) {
    if (!list) continue;
    for (const raw of list) {
      const cleaned = cleanTagLabel(raw);
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (!seen.has(key)) {
        seen.set(key, cleaned);
      }
    }
  }
  return Array.from(seen.values());
}

/** Returns all effective tags (structured + auto-detected inline tokens from body HTML) for a FreeNote. */
export function getEffectiveNoteTags(note?: FreeNote | null): string[] {
  if (!note) return [];
  return mergeTagsPreservingCase(
    note.tags,
    extractAutoDetectedTagsFromHtml(note.contentHtml).map((t) => t.tag),
    extractInlineHashtagsFromHtml(note.contentHtml)
  );
}

/**
 * Returns unified effective tags for a Release / Project / Task:
 * system default tag + developer system tags + structured tags + linked note tags +
 * auto-detected inline tokens (release, qg, date, hashtag) from note/description HTML.
 */
export function getUnifiedEntityTags(params: {
  entityType: 'release' | 'project' | 'task';
  structuredTags?: string[];
  descriptionOrNotes?: string;
  linkedNote?: FreeNote | null;
  developerIds?: readonly string[];
  developers?: readonly Developer[];
  releaseCode?: string | null;
}): string[] {
  const systemTag =
    params.entityType === 'release'
      ? 'release'
      : params.entityType === 'project'
      ? 'proyecto'
      : 'tarea';
  const releaseSystemTags = params.releaseCode
    ? [cleanTagLabel(params.releaseCode)].filter(Boolean)
    : [];
  const devSystemTags =
    params.entityType === 'project'
      ? resolveProjectDeveloperTags(params.developerIds, params.developers)
      : [];
  const descAuto = extractAutoDetectedTagsFromText(params.descriptionOrNotes).map((t) => t.tag);
  const descInline = extractInlineHashtagsFromText(params.descriptionOrNotes);
  const noteStructured = params.linkedNote?.tags;
  const noteAuto = extractAutoDetectedTagsFromHtml(params.linkedNote?.contentHtml).map((t) => t.tag);
  const noteInline = extractInlineHashtagsFromHtml(params.linkedNote?.contentHtml);
  return mergeTagsPreservingCase(
    [systemTag],
    releaseSystemTags,
    devSystemTags,
    params.structuredTags,
    descAuto,
    descInline,
    noteStructured,
    noteAuto,
    noteInline
  );
}

/**
 * Builds the full unified tag catalog across Releases, Projects, Tasks/Milestones, Free Notes, and Developers,
 * tracking each tag's origin(s) (system / structured / inline) and sorting by usage frequency descending.
 */
export function collectUnifiedTagCatalog(params: {
  releases: readonly Release[];
  projects: readonly GanttProject[];
  items: readonly GanttItem[];
  notes: readonly FreeNote[];
  developers?: readonly Developer[];
  selectedProjectIds?: readonly string[];
  hiddenReleaseIds?: readonly string[];
}): TagCatalogEntry[] {
  const { releases, projects, items, notes, developers = [], selectedProjectIds, hiddenReleaseIds } = params;
  const linkedMap = buildLinkedNoteLookupMap(notes);
  const devById = new Map(developers.map((d) => [d.id, d]));
  const selectedProjSet = new Set(
    selectedProjectIds && selectedProjectIds.length > 0
      ? selectedProjectIds
      : projects.map((p) => p.id)
  );
  const hiddenRelSet = new Set(hiddenReleaseIds || []);
  const projNameById = new Map(projects.map((p) => [p.id, p.name]));
  const projReleaseIdById = new Map(projects.map((p) => [p.id, p.releaseId]));
  const relCodeById = new Map(releases.map((r) => [r.id, r.code]));
  const consumedNoteIds = new Set<string>();

  const catalog = new Map<string, TagCatalogEntry>();

  const ensureDeveloperSystemTag = (dev: Developer): TagCatalogEntry | null => {
    const label = formatDeveloperSystemTag(dev.name);
    if (!label) return null;
    const key = label.toLowerCase();
    let entry = catalog.get(key);
    if (!entry) {
      entry = {
        tag: label,
        key,
        isSystem: true,
        isDeveloperTag: true,
        developerId: dev.id,
        origins: ['system'],
        usageCount: 0,
        usages: [],
      };
      catalog.set(key, entry);
    } else {
      entry.isSystem = true;
      entry.isDeveloperTag = true;
      if (!entry.developerId) entry.developerId = dev.id;
      if (!entry.origins.includes('system')) entry.origins.unshift('system');
    }
    return entry;
  };

  // Register every catalog developer as a first-class system tag (even before assigned to a project)
  for (const dev of developers) {
    ensureDeveloperSystemTag(dev);
  }

  const addEntry = (
    rawTag: string,
    origin: TagOrigin,
    usage: Omit<TagCatalogUsage, 'origins'>,
    autoKind?: AutoDetectedTagKind
  ) => {
    const cleaned = cleanTagLabel(rawTag);
    const label = normalizeReleaseTagToCanonical(cleaned) || cleaned;
    if (!label) return;
    const key = label.toLowerCase();
    let entry = catalog.get(key);
    if (!entry) {
      entry = {
        tag: label,
        key,
        isSystem: origin === 'system',
        ...(autoKind ? { autoKind } : {}),
        origins: [origin],
        usageCount: 0,
        usages: [],
      };
      catalog.set(key, entry);
    } else {
      if (origin === 'system') entry.isSystem = true;
      if (autoKind && !entry.autoKind) entry.autoKind = autoKind;
      if (!entry.origins.includes(origin)) entry.origins.push(origin);
    }
    const existingUsage = entry.usages.find(
      (u) => u.kind === usage.kind && u.id === usage.id
    );
    if (existingUsage) {
      if (!existingUsage.origins.includes(origin)) {
        existingUsage.origins.push(origin);
      }
    } else {
      entry.usages.push({ ...usage, origins: [origin] });
      entry.usageCount = entry.usages.length;
    }
  };

  for (const rel of releases) {
    const isHidden = hiddenRelSet.has(rel.id);
    const label = `${rel.code}${rel.name ? ` · ${rel.name}` : ''}`;
    addEntry('release', 'system', { kind: 'release', id: rel.id, label, isHidden });
    if (!isHidden && rel.code) {
      addEntry(rel.code, 'system', { kind: 'release', id: rel.id, label, isHidden }, 'release');
    }
    for (const t of rel.tags || []) {
      addEntry(t, 'structured', { kind: 'release', id: rel.id, label, isHidden });
    }
    const linked = resolveLinkedNoteForEntity(linkedMap, 'release', rel.id, rel.linkedNoteId);
    if (linked) {
      consumedNoteIds.add(linked.id);
      for (const t of linked.tags || []) {
        addEntry(t, 'structured', { kind: 'release', id: rel.id, label, isHidden });
      }
      for (const tok of extractAutoDetectedTagsFromHtml(linked.contentHtml)) {
        addEntry(tok.tag, 'inline', { kind: 'release', id: rel.id, label, isHidden }, tok.kind);
      }
      for (const t of extractInlineHashtagsFromHtml(linked.contentHtml)) {
        addEntry(t, 'inline', { kind: 'release', id: rel.id, label, isHidden }, 'hashtag');
      }
    }
  }

  for (const proj of projects) {
    const isHidden =
      !selectedProjSet.has(proj.id) || (proj.releaseId ? hiddenRelSet.has(proj.releaseId) : false);
    addEntry('proyecto', 'system', { kind: 'project', id: proj.id, label: proj.name, isHidden });
    const projRelCode =
      proj.releaseId && !hiddenRelSet.has(proj.releaseId)
        ? relCodeById.get(proj.releaseId)
        : undefined;
    if (projRelCode) {
      addEntry(
        projRelCode,
        'system',
        { kind: 'project', id: proj.id, label: proj.name, isHidden },
        'release'
      );
    }
    for (const devId of proj.developerIds || []) {
      const dev = devById.get(devId);
      if (!dev) continue;
      const devTag = formatDeveloperSystemTag(dev.name);
      if (devTag) {
        ensureDeveloperSystemTag(dev);
        addEntry(devTag, 'system', { kind: 'project', id: proj.id, label: proj.name, isHidden });
      }
    }
    for (const t of proj.tags || []) {
      addEntry(t, 'structured', { kind: 'project', id: proj.id, label: proj.name, isHidden });
    }
    for (const tok of extractAutoDetectedTagsFromText(proj.description)) {
      addEntry(tok.tag, 'inline', { kind: 'project', id: proj.id, label: proj.name, isHidden }, tok.kind);
    }
    for (const t of extractInlineHashtagsFromText(proj.description)) {
      addEntry(t, 'inline', { kind: 'project', id: proj.id, label: proj.name, isHidden }, 'hashtag');
    }
    const linked = resolveLinkedNoteForEntity(linkedMap, 'project', proj.id, proj.linkedNoteId);
    if (linked) {
      consumedNoteIds.add(linked.id);
      for (const t of linked.tags || []) {
        addEntry(t, 'structured', { kind: 'project', id: proj.id, label: proj.name, isHidden });
      }
      for (const tok of extractAutoDetectedTagsFromHtml(linked.contentHtml)) {
        addEntry(tok.tag, 'inline', { kind: 'project', id: proj.id, label: proj.name, isHidden }, tok.kind);
      }
      for (const t of extractInlineHashtagsFromHtml(linked.contentHtml)) {
        addEntry(t, 'inline', { kind: 'project', id: proj.id, label: proj.name, isHidden }, 'hashtag');
      }
    }
  }

  for (const it of items) {
    const projName = it.projectId ? projNameById.get(it.projectId) : undefined;
    const isHidden = Boolean(it.hidden || (it.projectId && !selectedProjSet.has(it.projectId)));
    const label = projName ? `${projName} › ${it.name}` : it.name;
    const kind = it.type === 'milestone' ? 'milestone' : 'task';
    addEntry('tarea', 'system', { kind, id: it.id, label, isHidden });
    const itemRelId = it.releaseId || (it.projectId ? projReleaseIdById.get(it.projectId) : undefined);
    const itemRelCode =
      itemRelId && !hiddenRelSet.has(itemRelId) ? relCodeById.get(itemRelId) : undefined;
    if (itemRelCode) {
      addEntry(itemRelCode, 'system', { kind, id: it.id, label, isHidden }, 'release');
    }
    for (const t of it.tags || []) {
      addEntry(t, 'structured', { kind, id: it.id, label, isHidden });
    }
    for (const tok of extractAutoDetectedTagsFromText(it.notes)) {
      addEntry(tok.tag, 'inline', { kind, id: it.id, label, isHidden }, tok.kind);
    }
    for (const t of extractInlineHashtagsFromText(it.notes)) {
      addEntry(t, 'inline', { kind, id: it.id, label, isHidden }, 'hashtag');
    }
    const linked = resolveLinkedNoteForEntity(linkedMap, 'task', it.id, it.linkedNoteId);
    if (linked) {
      consumedNoteIds.add(linked.id);
      for (const t of linked.tags || []) {
        addEntry(t, 'structured', { kind, id: it.id, label, isHidden });
      }
      for (const tok of extractAutoDetectedTagsFromHtml(linked.contentHtml)) {
        addEntry(tok.tag, 'inline', { kind, id: it.id, label, isHidden }, tok.kind);
      }
      for (const t of extractInlineHashtagsFromHtml(linked.contentHtml)) {
        addEntry(t, 'inline', { kind, id: it.id, label, isHidden }, 'hashtag');
      }
    }
  }

  for (const note of notes) {
    if (consumedNoteIds.has(note.id) || note.linkedEntity) continue;
    const label = note.title.trim() || 'Nota sin título';
    for (const t of note.tags || []) {
      addEntry(t, 'structured', { kind: 'note', id: note.id, label });
    }
    for (const tok of extractAutoDetectedTagsFromHtml(note.contentHtml)) {
      addEntry(tok.tag, 'inline', { kind: 'note', id: note.id, label }, tok.kind);
    }
    for (const t of extractInlineHashtagsFromHtml(note.contentHtml)) {
      addEntry(t, 'inline', { kind: 'note', id: note.id, label }, 'hashtag');
    }
  }

  return Array.from(catalog.values()).sort((a, b) => {
    if (a.isSystem !== b.isSystem) return a.isSystem ? -1 : 1;
    if (b.usageCount !== a.usageCount) return b.usageCount - a.usageCount;
    return a.tag.localeCompare(b.tag, 'es');
  });
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Renames or removes inline #tag occurrences strictly inside HTML text nodes
 * (never touching HTML tag attributes, URLs, or hex colors).
 */
export function transformInlineTagInHtml(
  html: string,
  oldTag: string,
  newTag: string | null
): { html: string; changed: boolean } {
  if (!html) return { html, changed: false };
  const target = cleanTagLabel(oldTag);
  if (!target) return { html, changed: false };
  const replacementLabel = newTag !== null ? cleanTagLabel(newTag) : null;
  if (newTag !== null && !replacementLabel) return { html, changed: false };

  const pattern = new RegExp(
    `(^|[\\s([{"'«,:;])#${escapeRegex(target)}(?=$|[\\s)\\]}"'».,;:!?<])`,
    'gi'
  );
  let changed = false;
  // Split into alternating text and <tag> segments so HTML attributes are untouched
  const parts = html.split(/(<[^>]+>)/g);
  const nextParts = parts.map((part, idx) => {
    if (idx % 2 === 1) return part; // HTML tag
    return part.replace(pattern, (full, prefix) => {
      changed = true;
      if (replacementLabel === null) {
        return prefix;
      }
      return `${prefix}#${replacementLabel}`;
    });
  });

  return { html: changed ? nextParts.join('') : html, changed };
}

/**
 * Splits a search query into exact #tag tokens (outside double quotes), the remaining free-text query,
 * and an inferred tag match mode (`'or'` when #tag tokens are joined with boolean OR and no AND).
 * Example: `#testTagX OR #testTagY` -> `{ tagTokens: ['testTagX', 'testTagY'], textQuery: '', queryTagMode: 'or' }`
 * Example: `#proyecto #iOS login` -> `{ tagTokens: ['proyecto', 'iOS'], textQuery: 'login', queryTagMode: 'and' }`
 */
export function splitQueryHashtags(rawQuery?: string | null): {
  tagTokens: string[];
  textQuery: string;
  queryTagMode: 'and' | 'or';
} {
  if (!rawQuery) return { tagTokens: [], textQuery: '', queryTagMode: 'and' };
  const tagMap = new Map<string, string>();
  let inQuotes = false;
  let out = '';
  let i = 0;
  const s = rawQuery;
  while (i < s.length) {
    const ch = s[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      out += ch;
      i += 1;
      continue;
    }
    const prev = i > 0 ? s[i - 1] : '';
    const isStart = i === 0 || /[\s([{"'«,:;]/.test(prev);
    if (!inQuotes && isStart && ch === '#') {
      const rest = s.slice(i + 1);
      const m = rest.match(
        /^([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9_-]*(?:[./][A-Za-zÀ-ÿ0-9_-]+)*|\d+(?:[./]\d+)+)/
      );
      if (m) {
        const label = m[1];
        const key = label.toLowerCase();
        if (!tagMap.has(key)) {
          tagMap.set(key, label);
        }
        i += 1 + label.length;
        // Keep a single separator space
        if (s[i] === ' ' && out.endsWith(' ')) {
          i += 1;
        }
        continue;
      }
    }
    out += ch;
    i += 1;
  }

  const tagTokens = Array.from(tagMap.values());
  let textQuery = out.replace(/\s{2,}/g, ' ').trim();
  let queryTagMode: 'and' | 'or' = 'and';

  if (tagTokens.length > 0) {
    const strippedUpper = textQuery.replace(/\([^)]*\)/g, ' ');
    const hasOr = /\bOR\b/i.test(strippedUpper);
    const hasAnd = /\bAND\b/i.test(strippedUpper);
    if (tagTokens.length >= 2 && hasOr && !hasAnd) {
      queryTagMode = 'or';
    }
    // Remove dangling boolean operators left behind after stripping #tag tokens
    textQuery = textQuery
      .replace(/^(?:\s*\b(?:AND|OR)\b\s*)+/i, '')
      .replace(/(?:\s*\b(?:AND|OR)\b\s*)+$/i, '')
      .replace(/\s*\b(?:OR|AND)\b\s*(?=\b(?:OR|AND)\b)/gi, ' ')
      .replace(/\(\s*\)/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  return {
    tagTokens,
    textQuery,
    queryTagMode,
  };
}

/** Returns lowercase keys of standalone #tag tokens present in a query outside quotes. */
export function extractQueryHashtagKeys(rawQuery?: string | null): Set<string> {
  const { tagTokens } = splitQueryHashtags(rawQuery);
  return new Set(tagTokens.map((t) => t.toLowerCase()));
}

/**
 * Checks whether an entity's unified tag list matches one or more selected tags
 * under AND (all must match) or OR (at least one must match) semantics.
 */
export function matchesTagFilters(
  entityTags: readonly string[] | undefined,
  selectedTags: readonly string[],
  mode: 'and' | 'or' = 'and'
): boolean {
  const required = selectedTags
    .map((t) => normalizeTagKey(t))
    .filter((t) => t && t !== 'all');
  if (required.length === 0) return true;
  const entitySet = new Set((entityTags || []).map((t) => normalizeTagKey(t)).filter(Boolean));
  const entityVariantSet = new Set(Array.from(entitySet, (t) => normalizeTagMatchVariant(t)));
  const matchesOne = (req: string) =>
    entitySet.has(req) || entityVariantSet.has(normalizeTagMatchVariant(req));
  if (mode === 'or') {
    return required.some(matchesOne);
  }
  return required.every(matchesOne);
}

/** Generic system tags excluded from bare-word (no-#) auto-detection so normal prose stays clean. */
export const GENERIC_SYSTEM_TAG_KEYS = new Set<string>(['proyecto', 'tarea', 'release']);

/** Boolean search operators excluded from bare-word auto-detection. */
const BOOLEAN_OPERATOR_KEYS = new Set<string>(['and', 'or', 'not']);

export interface TrailingTagToken {
  hasHash: boolean;
  query: string;
  /** Length of the matched token including leading `#` when present */
  rawLength: number;
}

/**
 * Extracts the trailing tag token immediately before the caret:
 * - `#...` (0+ chars, always triggers)
 * - bare word (`>= minBareWordLength` chars, defaults to 3)
 * - dotted or slash-separated numeric release codes (e.g. `27.2`, `27/2`, `26.12.1`)
 * Returns null after whitespace/punctuation or for boolean operators (AND/OR/NOT).
 */
export function extractTrailingTagToken(
  textBefore: string,
  minBareWordLength = 3
): TrailingTagToken | null {
  if (!textBefore) return null;
  const hashMatch = textBefore.match(/(?:^|[\s([{"'«,:;])#([A-Za-zÀ-ÿ0-9_./-]*)$/);
  if (hashMatch) {
    const query = hashMatch[1] || '';
    return {
      hasHash: true,
      query,
      rawLength: query.length + 1,
    };
  }
  const bareMatch = textBefore.match(
    /(?:^|[\s([{"'«,:;])([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9_./-]*|\d+(?:[./]\d+)+)$/
  );
  if (bareMatch) {
    const query = bareMatch[1] || '';
    if (query.length < minBareWordLength) return null;
    if (BOOLEAN_OPERATOR_KEYS.has(query.toLowerCase())) return null;
    return {
      hasHash: false,
      query,
      rawLength: query.length,
    };
  }
  return null;
}

export interface TagSuggestionLike {
  tag: string;
  isSystem?: boolean;
  isDeveloperTag?: boolean;
  origins?: TagOrigin[];
  usageCount?: number;
}

function normalizeTagMatchVariant(raw: string): string {
  // Normalize release shorthand (`27.2`, `27/2`, `T_27.2`) and canonical (`T_27.2.1`) to one key.
  const canonicalRel = normalizeReleaseTagToCanonical(raw);
  if (canonicalRel) return canonicalRel.toLowerCase();
  return raw.toLowerCase().replace(/\./g, '/');
}

/**
 * Filters & ranks tag suggestions for a trailing token (Option 1):
 * - With `#`: matches all tags (including generic system tags).
 * - Without `#`: requires >= 3 chars and skips generic system tags (#proyecto, #tarea, #release).
 * - Release codes written with `.` or `/` match each other (`27.2` <-> `27/2`).
 */
export function filterTagSuggestionsForToken<T extends TagSuggestionLike>(
  suggestions: readonly T[],
  token: TrailingTagToken | null,
  excludeKeys?: ReadonlySet<string>,
  limit = 8
): T[] {
  if (!token) return [];
  const partial = token.query.toLowerCase();
  const partialVariant = normalizeTagMatchVariant(partial);
  const list = suggestions.filter((item) => {
    const lower = item.tag.trim().replace(/^#+/, '').toLowerCase();
    if (!lower) return false;
    if (excludeKeys?.has(lower)) return false;
    if (!token.hasHash && GENERIC_SYSTEM_TAG_KEYS.has(lower)) return false;
    if (!partial) return true;
    return lower.includes(partial) || normalizeTagMatchVariant(lower).includes(partialVariant);
  });
  list.sort((a, b) => {
    const aLow = a.tag.toLowerCase();
    const bLow = b.tag.toLowerCase();
    const aStarts =
      partial &&
      (aLow.startsWith(partial) || normalizeTagMatchVariant(aLow).startsWith(partialVariant))
        ? 1
        : 0;
    const bStarts =
      partial &&
      (bLow.startsWith(partial) || normalizeTagMatchVariant(bLow).startsWith(partialVariant))
        ? 1
        : 0;
    if (aStarts !== bStarts) return bStarts - aStarts;
    const aCount = a.usageCount ?? 0;
    const bCount = b.usageCount ?? 0;
    if (bCount !== aCount) return bCount - aCount;
    return a.tag.localeCompare(b.tag, 'es');
  });
  return list.slice(0, limit);
}
